import type { SelfTestResult } from '../selftests';
import type { DrawDoc, RasterLayer, Selection, SurfaceStore } from '../types';

/**
 * Browser self-checks for generative fill (lane `genfill`), run on /dev/draw-selftest.
 * window.fetch is replaced by a mock returning a solid magenta PNG for the provider routes — no real call is
 * ever made; the NO_KEY check runs with the mock removed and counts provider-route fetches (must stay 0).
 */

const PROVIDER_RE = /\/api\/(pipeline\/generate|draw\/edit|generate)\b|api\.openai\.com|generativelanguage\.googleapis\.com/;
const noText = () => {};

function solidPng(w: number, h: number, color: string): string {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  return c.toDataURL('image/png');
}

function urlOf(input: RequestInfo | URL): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
}

interface FetchLog { url: string; headers: Record<string, string>; body: string }

function installMock(reply: (url: string) => unknown, delayMs = 0): { calls: FetchLog[]; restore(): void } {
  const real = window.fetch;
  const calls: FetchLog[] = [];
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = urlOf(input);
    if (!PROVIDER_RE.test(url)) return real(input, init); // telemetry etc. pass through
    calls.push({ url, headers: { ...((init?.headers as Record<string, string>) ?? {}) }, body: typeof init?.body === 'string' ? init.body : '' });
    if (delayMs) {
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, delayMs);
        init?.signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('aborted', 'AbortError')); });
      });
    }
    return new Response(JSON.stringify(reply(url)), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof window.fetch;
  return { calls, restore: () => { window.fetch = real; } };
}

async function makeScene(): Promise<{ doc: DrawDoc; surfaces: SurfaceStore; baseId: string; sel: Selection }> {
  const { createDoc } = await import('../doc/doc');
  const { createSurfaceStore } = await import('../doc/surfaces');
  let doc = createDoc({ width: 256, height: 192, name: 'ai-selftest' });
  const surfaces = createSurfaceStore();
  const base = doc.layers.find((l) => l.kind === 'raster') as RasterLayer;
  const s = surfaces.ensure(base.id, base.width, base.height);
  const ctx = (s as HTMLCanvasElement).getContext('2d')!;
  ctx.fillStyle = '#3366aa';
  ctx.fillRect(0, 0, base.width, base.height);
  const sel: Selection = { kind: 'ellipse', bbox: { x: 80, y: 40, w: 96, h: 96 }, feather: 0, inverted: false };
  doc = { ...doc, selection: sel, activeLayerId: base.id };
  return { doc, surfaces, baseId: base.id, sel };
}

/** Count layer pixels by where they land relative to a circle (cx, cy, r) in doc space. */
function measureCircle(surfaces: SurfaceStore, layer: RasterLayer, cx: number, cy: number, r: number) {
  const data = surfaces.read(layer.id, { x: 0, y: 0, w: layer.width, h: layer.height })!;
  let magentaInside = 0, paintedOutside = 0, fringe = 0, total = 0;
  for (let y = 0; y < data.height; y++) {
    for (let x = 0; x < data.width; x++) {
      const i = (y * data.width + x) * 4;
      const a = data.data[i + 3];
      if (a === 0) continue;
      total++;
      const dx = layer.x + x + 0.5 - cx, dy = layer.y + y + 0.5 - cy;
      const d = Math.hypot(dx, dy);
      const magenta = data.data[i] > 200 && data.data[i + 1] < 60 && data.data[i + 2] > 200;
      if (d <= r - 1 && magenta && a > 250) magentaInside++;
      else if (d > r + 1) paintedOutside++;
      else if (d > r) fringe++;
    }
  }
  return { magentaInside, paintedOutside, fringe, total };
}

// React strict mode runs the page effect twice: serialise runs so two runs never stack window.fetch mocks
// (an interleaved restore could leave a mock installed) or share the key-resolver override.
let queue: Promise<unknown> = Promise.resolve();
export function selftest(): Promise<SelfTestResult[]> {
  const run = queue.then(runSelfTest);
  queue = run.catch(() => undefined);
  return run;
}

async function runSelfTest(): Promise<SelfTestResult[]> {
  const fetchBefore = window.fetch; // may already be the app's auth wrapper (lib auth) — compare identity
  const out: SelfTestResult[] = [];
  const push = (name: string, ok: boolean, detail: string) => out.push({ area: 'ai', name, ok, detail });
  const { generateOnto } = await import('./run');
  const { __setKeyResolver, getAdapter } = await import('./adapters');
  const magenta = solidPng(64, 48, '#ff00ff');

  // 1 — Gemini path, circular selection, mocked fetch → magenta only inside the selection.
  {
    const { doc, surfaces, baseId } = await makeScene();
    const mock = installMock(() => ({ dataUrl: magenta, model: 'mock-gemini' }));
    __setKeyResolver(() => 'selftest-fake-key');
    try {
      const res = await generateOnto(doc, surfaces, { prompt: 'a magenta moon over the sea at dusk', adapterId: 'google-gemini', target: { mode: 'selection-fill' }, text: noText });
      const layer = res.doc.layers.find((l) => l.id === res.layerId) as RasterLayer;
      const m = measureCircle(surfaces, layer, 128, 88, 48);
      push('selection-fill: magenta only inside the circular selection', m.magentaInside > 6000 && m.paintedOutside === 0,
        `magentaInside=${m.magentaInside} (π·47²≈${Math.round(Math.PI * 47 * 47)}), paintedOutside(>r+1px)=${m.paintedOutside}, antialias fringe(r..r+1)=${m.fringe}, painted=${m.total}, layer ${layer.width}x${layer.height}@${layer.x},${layer.y}`);
      const iBase = res.doc.layers.findIndex((l) => l.id === baseId);
      const iNew = res.doc.layers.findIndex((l) => l.id === res.layerId);
      push('new layer above the active one, origin.by=ai', iNew === iBase + 1 && layer.origin?.by === 'ai' && layer.origin?.fromLayerId === baseId && layer.name.startsWith('AI · '),
        `index base=${iBase} new=${iNew}; origin=${JSON.stringify({ by: layer.origin?.by, model: layer.origin?.model, fromLayerId: layer.origin?.fromLayerId === baseId ? 'base' : layer.origin?.fromLayerId })}; name="${layer.name}"`);
      const body = JSON.parse(mock.calls[0]?.body || '{}');
      push('gemini request: route, [source, mask], clientMasked', mock.calls.length === 1 && mock.calls[0].url.endsWith('/api/pipeline/generate') && body.kind === 'image' && body.images?.length === 2 && res.result.clientMasked === true,
        `calls=${mock.calls.length} url=${mock.calls[0]?.url} kind=${body.kind} images=${body.images?.length} aspect=${body.aspectRatio} clientMasked=${res.result.clientMasked} pixels=${res.pixels?.length}`);
    } catch (e) {
      push('selection-fill (gemini mock)', false, `threw ${JSON.stringify(e)} ${String(e)}`);
    } finally {
      mock.restore();
      __setKeyResolver(null);
    }
  }

  // 2 — OpenAI path: key only in x-ars-model-key; mask polarity measured on the PNG actually sent.
  {
    const { doc, surfaces } = await makeScene();
    const mock = installMock(() => ({ dataUrl: magenta, model: 'gpt-image-1' }));
    __setKeyResolver(() => 'sk-selftest-not-a-real-key');
    try {
      const res = await generateOnto(doc, surfaces, { prompt: 'magenta', adapterId: 'openai', target: { mode: 'selection-fill' }, text: noText });
      const call = mock.calls[0];
      const body = JSON.parse(call?.body || '{}');
      const { decodeDataUrl } = await import('./canvas');
      const img = await decodeDataUrl(body.mask);
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const centre = ctx.getImageData(Math.floor(img.width / 2), Math.floor(img.height / 2), 1, 1).data[3];
      const corner = ctx.getImageData(1, 1, 1, 1).data[3];
      const keyInBody = call.body.includes('sk-selftest');
      push('openai: key only in header, white→transparent mask', call.url.endsWith('/api/draw/edit') && call.headers['x-ars-model-key'] === 'sk-selftest-not-a-real-key' && !keyInBody && centre === 0 && corner === 255 && !!res.layerId,
        `url=${call.url} header=${call.headers['x-ars-model-key'] ? 'set' : 'missing'} keyInBody=${keyInBody} mask ${img.width}x${img.height} alpha centre=${centre} corner=${corner} size=${body.size} clientMasked=${res.result.clientMasked}`);
    } catch (e) {
      push('openai mock', false, `threw ${JSON.stringify(e)} ${String(e)}`);
    } finally {
      mock.restore();
      __setKeyResolver(null);
    }
  }

  // 3 — replace-layer: only the layer's own pixels change; transparent stays transparent; PixelPatch returned.
  {
    const { addLayer } = await import('../doc/doc');
    const scene = await makeScene();
    const { doc: d2, layer } = addLayer({ ...scene.doc, selection: null }, 'raster', { name: 'square' });
    const s = scene.surfaces.ensure(layer.id, layer.width, layer.height);
    const sctx = (s as HTMLCanvasElement).getContext('2d')!;
    sctx.fillStyle = '#00ff00';
    sctx.fillRect(20, 30, 40, 40);
    const mock = installMock(() => ({ dataUrl: magenta, model: 'mock' }));
    __setKeyResolver(() => 'selftest-fake-key');
    try {
      const res = await generateOnto(d2, scene.surfaces, { prompt: 'make it magenta', adapterId: 'google-gemini', target: { mode: 'replace-layer', layerId: layer.id, selection: null }, text: noText });
      const data = scene.surfaces.read(layer.id, { x: 0, y: 0, w: layer.width, h: layer.height })!;
      let inMag = 0, outPainted = 0, green = 0;
      for (let y = 0; y < data.height; y++) for (let x = 0; x < data.width; x++) {
        const i = (y * data.width + x) * 4;
        const inside = x >= 20 && x < 60 && y >= 30 && y < 70;
        if (inside && data.data[i] > 200 && data.data[i + 1] < 60 && data.data[i + 2] > 200 && data.data[i + 3] > 250) inMag++;
        if (!inside && data.data[i + 3] > 0) outPainted++;
        if (data.data[i + 1] > 200 && data.data[i] < 60) green++;
      }
      push('replace-layer: pixels replaced inside the layer alpha only', inMag === 1600 && outPainted === 0 && green === 0 && res.layerId === layer.id && (res.pixels?.length ?? 0) === 1 && res.doc.layers.length === d2.layers.length,
        `magenta in square=${inMag}/1600, painted outside=${outPainted}, green left=${green}, same layer=${res.layerId === layer.id}, patches=${res.pixels?.length}, layers ${d2.layers.length}→${res.doc.layers.length}`);
    } catch (e) {
      push('replace-layer', false, `threw ${JSON.stringify(e)} ${String(e)}`);
    } finally {
      mock.restore();
      __setKeyResolver(null);
    }
  }

  // 4 — abort mid-request → ABORTED, doc unchanged.
  {
    const { doc, surfaces } = await makeScene();
    const mock = installMock(() => ({ dataUrl: magenta }), 2000);
    __setKeyResolver(() => 'selftest-fake-key');
    const ac = new AbortController();
    try {
      const p = generateOnto(doc, surfaces, { prompt: 'x', adapterId: 'google-gemini', target: { mode: 'selection-fill' }, text: noText, signal: ac.signal });
      setTimeout(() => ac.abort(), 50);
      const t0 = performance.now();
      const err = await p.then(() => null, (e) => e);
      const ms = Math.round(performance.now() - t0);
      push('abort → ABORTED fast', err?.code === 'ABORTED' && ms < 1500 && surfaces.ids().length === 1, `code=${err?.code} after ${ms} ms, surfaces=${surfaces.ids().length}`);
    } finally {
      mock.restore();
      __setKeyResolver(null);
    }
  }

  // 5 — NO_KEY with the mock removed: typed error, zero provider fetches (real fetch wrapped only to count).
  {
    const { doc, surfaces } = await makeScene();
    const real = window.fetch;
    let providerCalls = 0, allCalls = 0;
    window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      allCalls++;
      if (PROVIDER_RE.test(urlOf(input))) providerCalls++;
      return real(input, init);
    }) as typeof window.fetch;
    // This machine has no key; force "missing" in case the profile ever gains one.
    const keySet = getAdapter('openai')?.keyStatus() === 'set';
    if (keySet) __setKeyResolver(() => undefined);
    try {
      const err = await generateOnto(doc, surfaces, { prompt: 'x', adapterId: 'openai', target: { mode: 'selection-fill' }, text: noText }).then(() => null, (e) => e);
      push('NO_KEY: typed error, no provider call', err?.code === 'NO_KEY' && err?.settingsPath === 'Settings › AI Models' && providerCalls === 0,
        `code=${err?.code} settingsPath="${err?.settingsPath}" message="${err?.message}" providerFetches=${providerCalls} (all fetches incl. telemetry=${allCalls}) settingsKey=${keySet ? 'set→overridden' : 'missing'}`);
    } finally {
      window.fetch = real;
      __setKeyResolver(null);
    }
  }

  const same = window.fetch === fetchBefore;
  push('window.fetch restored after the self-test', same, `window.fetch ${same ? 'is the same function as before the run' : 'was NOT restored'}`);
  return out;
}
