/**
 * Lane `genfill` — generative fill: region maths, mask polarity, adapter request bodies, key custody,
 * typed errors, abort, and the /api/draw/edit route. fetch is ALWAYS mocked: no real provider call.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Readable } from 'node:stream';

// Canvas helpers need a browser; replace them with recorders (node env has no canvas).
vi.mock('@/lib/draw/ai/canvas', () => ({
  whiteMaskPngToAlphaPng: vi.fn(async (_m: string, w?: number, h?: number) => `data:image/png;base64,QUxQSEE${w ?? ''}${h ?? ''}=`),
  resizeDataUrl: vi.fn(async (_d: string, w: number, h: number) => `data:image/png;base64,UkVTSVpFRA${w}x${h}=`),
  rasterizeDataUrl: vi.fn(), decodeDataUrl: vi.fn(), canvasToPng: vi.fn(), makeCanvas: vi.fn(), ctx2d: vi.fn(),
}));
vi.mock('@/lib/auth/requestAuth', () => ({ authenticate: vi.fn(async () => ({ kind: 'local' })) }));
vi.mock('@/lib/draw/doc/selection', () => ({ selectionBBox: vi.fn((s: { bbox: unknown }) => s.bbox), selectionMask: vi.fn() }));

import {
  planRegion, toMultipleOf8, clampRect, whiteMaskToAlphaMask, alphaToWhiteMask, alphaBBox,
  joinEndpoint, openAISize, nearestAspect, pngSize, dataUrlBytes,
} from '@/lib/draw/ai/math';
import {
  __setKeyResolver, getAdapter, listAdapters, listCustomModels, saveCustomModel, removeCustomModel,
  CUSTOM_MODELS_KEY, KEY_HEADER, GEMINI_ROUTE, EDIT_ROUTE,
} from '@/lib/draw/ai/adapters';
import { GenError, scrubSecret, toGenError, SETTINGS_PATH } from '@/lib/draw/ai/errors';
import { generateOnto } from '@/lib/draw/ai/run';
import { createDoc } from '@/lib/draw/doc/doc';
import handler, { buildUpstream, validateEditBody, MAX_BODY_BYTES } from '@/pages/api/draw/edit';
import { authenticate } from '@/lib/auth/requestAuth';
import type { GenRequest, SurfaceStore } from '@/lib/draw/types';

const PNG_1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
const GOOGLE_KEY = 'AIzaSyTESTKEYonlyForUnitTests_0123456789';
const OPENAI_KEY = 'sk-test-openai-key-do-not-leak-123456';
const CUSTOM_KEY = 'custom-secret-key-xyz-9876';

function bodyOf(v: ReturnType<typeof validateEditBody>) {
  if (!v.ok) throw new Error(v.error);
  return v.body;
}

function okJson(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function baseReq(patch: Partial<GenRequest> = {}): GenRequest {
  return {
    prompt: 'a red dragon',
    model: { provider: 'openai', model: 'gpt-image-1' },
    target: { mode: 'selection-fill' },
    sourcePng: PNG_1x1,
    maskPng: PNG_1x1,
    region: { x: 10, y: 20, w: 512, h: 512 },
    ...patch,
  };
}

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  localStorage.clear();
  __setKeyResolver((slot) => ({ GOOGLE_IMAGEN: GOOGLE_KEY, OPENAI_DALLE: OPENAI_KEY, mine: CUSTOM_KEY } as Record<string, string>)[slot]);
});
afterEach(() => {
  __setKeyResolver(null);
  vi.unstubAllGlobals();
});

// ───────────────────────────── region maths ─────────────────────────────

describe('region maths', () => {
  it('bbox + padding, multiples of 8, no scaling when small', () => {
    const p = planRegion({ x: 100, y: 100, w: 50, h: 50 }, 2000, 1000, { padding: 32 })!;
    expect(p.region).toEqual({ x: 68, y: 68, w: 114, h: 114 });
    expect(p.outW % 8).toBe(0);
    expect(p.outH % 8).toBe(0);
    expect(p.outW).toBe(112);
  });
  it('clamps padding to the document edges', () => {
    const p = planRegion({ x: 5, y: 990, w: 40, h: 8 }, 1000, 1000, { padding: 32 })!;
    expect(p.region).toEqual({ x: 0, y: 958, w: 77, h: 42 });
  });
  it('scales so the long side ≤ maxSide and keeps aspect within one 8-px step', () => {
    const p = planRegion({ x: 0, y: 0, w: 3000, h: 1500 }, 4000, 2000, { padding: 32, maxSide: 1024 })!;
    expect(p.region).toEqual({ x: 0, y: 0, w: 3032, h: 1532 });
    expect(Math.max(p.outW, p.outH)).toBeLessThanOrEqual(1024);
    expect(p.outW).toBe(1024);
    expect(p.outW % 8 + p.outH % 8).toBe(0);
    expect(Math.abs(p.outH - 1532 * (1024 / 3032))).toBeLessThanOrEqual(4);
  });
  it('custom maxSide and tall regions', () => {
    const p = planRegion({ x: 0, y: 0, w: 300, h: 2000 }, 3000, 3000, { padding: 0, maxSide: 512 })!;
    expect(p.outH).toBe(512);
    expect(p.outW).toBe(80); // 300·0.256 = 76.8 → 80
  });
  it('outside the doc → null; toMultipleOf8 never under 8 nor over the cap', () => {
    expect(planRegion({ x: 5000, y: 5000, w: 10, h: 10 }, 100, 100, { padding: 0 })).toBeNull();
    expect(toMultipleOf8(1)).toBe(8);
    expect(toMultipleOf8(1023.9, 1024)).toBe(1024);
    expect(toMultipleOf8(1030, 1024)).toBe(1024);
    expect(clampRect({ x: -5.5, y: 2.2, w: 10, h: 10 }, 100, 100)).toEqual({ x: 0, y: 2, w: 5, h: 11 });
  });
  it('alphaBBox finds the content bbox', () => {
    const w = 4, h = 3, d = new Uint8ClampedArray(w * h * 4);
    d[(1 * w + 2) * 4 + 3] = 255; d[(2 * w + 3) * 4 + 3] = 10;
    expect(alphaBBox(d, w, h)).toEqual({ x: 2, y: 1, w: 2, h: 2 });
    expect(alphaBBox(new Uint8ClampedArray(16), 2, 2)).toBeNull();
  });
});

describe('mask polarity (OpenAI: transparent = editable)', () => {
  it('white → transparent, black → opaque, transparent → opaque (keep), grey → half', () => {
    const src = new Uint8ClampedArray([
      255, 255, 255, 255, // white = edit
      0, 0, 0, 255,       // black = keep
      255, 255, 255, 0,   // transparent = keep
      128, 128, 128, 255, // half
    ]);
    const out = whiteMaskToAlphaMask(src);
    expect([out[3], out[7], out[11], out[15]]).toEqual([0, 255, 255, 127]);
    expect([out[0], out[1], out[2]]).toEqual([0, 0, 0]);
  });
  it('layer alpha → white mask', () => {
    const out = alphaToWhiteMask(new Uint8ClampedArray([9, 9, 9, 200, 9, 9, 9, 0]));
    expect(Array.from(out)).toEqual([200, 200, 200, 255, 0, 0, 0, 255]);
  });
});

describe('helpers', () => {
  it('joinEndpoint handles slashes, /v1 and full paths', () => {
    expect(joinEndpoint('https://api.example.com', '/images/edits')).toBe('https://api.example.com/v1/images/edits');
    expect(joinEndpoint('https://api.example.com/', '/images/edits')).toBe('https://api.example.com/v1/images/edits');
    expect(joinEndpoint('https://api.example.com/v1/', '/images/generations')).toBe('https://api.example.com/v1/images/generations');
    expect(joinEndpoint('http://127.0.0.1:8080/openai/v1', '/images/edits')).toBe('http://127.0.0.1:8080/openai/v1/images/edits');
    expect(joinEndpoint('https://x.io/v1/images/edits', '/images/generations')).toBe('https://x.io/v1/images/generations');
  });
  it('openAISize / nearestAspect / pngSize / dataUrlBytes', () => {
    expect(openAISize('gpt-image-1', 1024, 512)).toBe('1536x1024');
    expect(openAISize('gpt-image-1', 400, 800)).toBe('1024x1536');
    expect(openAISize('gpt-image-1', 500, 520)).toBe('1024x1024');
    expect(openAISize('dall-e-2', 400, 300)).toBe('512x512');
    expect(nearestAspect(1920, 1080)).toBe('16:9');
    expect(nearestAspect(100, 100)).toBe('1:1');
    expect(pngSize(PNG_1x1)).toEqual({ w: 1, h: 1 });
    expect(pngSize('data:image/jpeg;base64,/9j/4AAQ')).toBeNull();
    expect(dataUrlBytes('data:x;base64,QUJD')).toBe(3);
  });
  it('scrubSecret removes the key and key-shaped tokens', () => {
    const s = scrubSecret(`bad key ${OPENAI_KEY} Bearer abc.def ?key=${GOOGLE_KEY}&x=1 ${GOOGLE_KEY}`, OPENAI_KEY);
    expect(s).not.toContain(OPENAI_KEY);
    expect(s).not.toContain(GOOGLE_KEY);
    expect(s).not.toContain('abc.def');
  });
});

// ───────────────────────────── adapters ─────────────────────────────

describe('adapters registry', () => {
  it('lists gemini, openai and the not-wired stubs', () => {
    const ids = listAdapters().map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(['google-gemini', 'openai', 'stability', 'replicate', 'fal']));
    for (const id of ['stability', 'replicate', 'fal']) {
      expect(getAdapter(id)!.supports).toEqual({ textToImage: false, edit: false, inpaint: false });
    }
    expect(getAdapter('openai')!.supports.inpaint).toBe(true);
    expect(getAdapter('google-gemini')!.supports.inpaint).toBe(false);
  });
  it('keyStatus says set/missing, never returns the key', () => {
    const a = getAdapter('openai')!;
    expect(a.keyStatus()).toBe('set');
    __setKeyResolver(() => undefined);
    expect(a.keyStatus()).toBe('missing');
  });
  it('stubs throw UNSUPPORTED "not wired yet" without network', async () => {
    await expect(getAdapter('fal')!.run(baseReq())).rejects.toMatchObject({ code: 'UNSUPPORTED', message: expect.stringMatching(/not wired yet/) });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('gemini adapter → /api/pipeline/generate', () => {
  it('sends kind image, [source, mask], mask semantics in system, the key in the body', async () => {
    fetchMock.mockResolvedValue(okJson({ dataUrl: PNG_1x1, model: 'gemini-3.1-flash-image' }));
    const res = await getAdapter('google-gemini')!.run(baseReq({ model: { provider: 'google-gemini', model: 'gemini-3.1-flash-image' }, region: { x: 0, y: 0, w: 1600, h: 900 } }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(GEMINI_ROUTE);
    const body = JSON.parse(init.body);
    expect(body.kind).toBe('image');
    expect(body.images).toEqual([PNG_1x1, PNG_1x1]);
    expect(body.system).toMatch(/WHITE = change/);
    expect(body.system).toMatch(/BLACK = keep/);
    expect(body.system).toMatch(/FULL region/);
    expect(body.prompt).toBe('a red dragon');
    expect(body.aspectRatio).toBe('16:9');
    expect(body.model).toBe('gemini-3.1-flash-image');
    expect(body.apiKey).toBe(GOOGLE_KEY);
    expect(res).toMatchObject({ dataUrl: PNG_1x1, model: 'google-gemini/gemini-3.1-flash-image', clientMasked: true });
  });
  it('provider error text that echoes the key is scrubbed', async () => {
    fetchMock.mockResolvedValue(okJson({ error: `API key not valid: ${GOOGLE_KEY}` }, 403));
    const err = await getAdapter('google-gemini')!.run(baseReq()).catch((e) => e);
    expect(err).toBeInstanceOf(GenError);
    expect(err.code).toBe('PROVIDER');
    expect(err.message).not.toContain(GOOGLE_KEY);
    expect(err.settingsPath).toBe(SETTINGS_PATH);
  });
  it('413 → TOO_LARGE; fetch TypeError → NETWORK; no image → PROVIDER', async () => {
    fetchMock.mockResolvedValueOnce(okJson({ error: 'too big' }, 413));
    await expect(getAdapter('google-gemini')!.run(baseReq())).rejects.toMatchObject({ code: 'TOO_LARGE' });
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(getAdapter('google-gemini')!.run(baseReq())).rejects.toMatchObject({ code: 'NETWORK' });
    fetchMock.mockResolvedValueOnce(okJson({ text: 'I cannot draw that' }));
    await expect(getAdapter('google-gemini')!.run(baseReq())).rejects.toMatchObject({ code: 'PROVIDER', message: expect.stringMatching(/no image/) });
  });
});

describe('openai adapter → /api/draw/edit', () => {
  it('key ONLY in x-ars-model-key; mask converted to alpha; gpt-image-1 is client-masked', async () => {
    fetchMock.mockResolvedValue(okJson({ dataUrl: PNG_1x1, model: 'gpt-image-1' }));
    const res = await getAdapter('openai')!.run(baseReq());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(EDIT_ROUTE);
    expect(init.headers[KEY_HEADER]).toBe(OPENAI_KEY);
    expect(Object.keys(init.headers).map((k) => k.toLowerCase())).not.toContain('authorization');
    expect(init.body).not.toContain(OPENAI_KEY);
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ provider: 'openai', model: 'gpt-image-1', prompt: 'a red dragon', image: PNG_1x1, size: '1024x1024' });
    expect(body.mask).toBe('data:image/png;base64,QUxQSEE=');
    expect(body.apiKey).toBeUndefined();
    expect(res.clientMasked).toBe(true);
  });
  it('dall-e-2: square resize of image + mask, honours the mask natively', async () => {
    fetchMock.mockResolvedValue(okJson({ dataUrl: PNG_1x1, model: 'dall-e-2' }));
    const res = await getAdapter('openai')!.run(baseReq({ model: { provider: 'openai', model: 'dall-e-2' } }));
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.size).toBe('256x256');
    expect(body.image).toBe('data:image/png;base64,UkVTSVpFRA256x256=');
    expect(body.mask).toBe('data:image/png;base64,QUxQSEE256256=');
    expect(res.clientMasked).toBe(false);
  });
  it('negative prompt is appended as "Avoid:"', async () => {
    fetchMock.mockResolvedValue(okJson({ dataUrl: PNG_1x1 }));
    await getAdapter('openai')!.run(baseReq({ negativePrompt: 'text, watermark' }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).prompt).toBe('a red dragon\nAvoid: text, watermark');
  });
  it('abort → ABORTED', async () => {
    fetchMock.mockImplementation((_u: string, init: RequestInit) => new Promise((_r, reject) => {
      init.signal!.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    }));
    const ac = new AbortController();
    const p = getAdapter('openai')!.run(baseReq(), ac.signal);
    setTimeout(() => ac.abort(), 5);
    await expect(p).rejects.toMatchObject({ code: 'ABORTED' });
  });
});

describe('custom models (any OpenAI-compatible endpoint)', () => {
  const cfg = { id: 'mine', label: 'My SDXL', kind: 'openai-compatible-images' as const, baseUrl: 'https://img.example.com/v1/', model: 'sdxl-turbo', supportsMask: true };
  it('save/list/remove in localStorage, never storing a key', () => {
    saveCustomModel({ ...cfg, apiKey: CUSTOM_KEY } as unknown as typeof cfg);
    const raw = localStorage.getItem(CUSTOM_MODELS_KEY)!;
    expect(raw).not.toContain(CUSTOM_KEY);
    expect(raw).not.toContain('apiKey');
    expect(listCustomModels()).toEqual([cfg]);
    expect(getAdapter('custom:mine')!.supports.inpaint).toBe(true);
    removeCustomModel('mine');
    expect(listCustomModels()).toEqual([]);
    expect(getAdapter('custom:mine')).toBeUndefined();
  });
  it('rejects a non-http base URL', () => {
    expect(() => saveCustomModel({ ...cfg, baseUrl: 'file:///etc/passwd' })).toThrow(/http/);
  });
  it('routes through /api/draw/edit with baseUrl, key under the config id, free size', async () => {
    saveCustomModel(cfg);
    fetchMock.mockResolvedValue(okJson({ dataUrl: PNG_1x1, model: 'sdxl-turbo' }));
    const res = await getAdapter('custom:mine')!.run(baseReq({ model: { provider: 'custom', model: 'auto' } }));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(EDIT_ROUTE);
    expect(init.headers[KEY_HEADER]).toBe(CUSTOM_KEY);
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ provider: 'openai-compatible', baseUrl: cfg.baseUrl, model: 'sdxl-turbo', size: '1x1' });
    expect(body.mask).toBeDefined();
    expect(res.model).toBe('custom/sdxl-turbo');
    // the route joins the endpoint URL
    const up = buildUpstream(bodyOf(validateEditBody(body)), CUSTOM_KEY);
    expect(up.url).toBe('https://img.example.com/v1/images/edits');
  });
  it('supportsMask false → mask not sent', async () => {
    saveCustomModel({ ...cfg, supportsMask: false });
    fetchMock.mockResolvedValue(okJson({ dataUrl: PNG_1x1 }));
    const res = await getAdapter('custom:mine')!.run(baseReq());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).mask).toBeUndefined();
    expect(res.clientMasked).toBe(true);
  });
});

// ───────────────────────────── run.ts ─────────────────────────────

describe('generateOnto typed errors (no network)', () => {
  const surfaces = {} as SurfaceStore;
  const text = () => {};
  it('NO_KEY when the key is missing, with the settings path, zero fetch', async () => {
    __setKeyResolver(() => undefined);
    const doc = createDoc({ width: 64, height: 64 });
    const err = await generateOnto(doc, surfaces, { prompt: 'x', adapterId: 'openai', target: { mode: 'new-layer' }, text }).catch((e) => e);
    expect(err).toMatchObject({ code: 'NO_KEY', settingsPath: 'Settings › AI Models' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('UNSUPPORTED for stubs and unknown adapters; ABORTED when already aborted', async () => {
    const doc = createDoc({ width: 64, height: 64 });
    await expect(generateOnto(doc, surfaces, { prompt: 'x', adapterId: 'replicate', target: { mode: 'new-layer' }, text })).rejects.toMatchObject({ code: 'UNSUPPORTED' });
    await expect(generateOnto(doc, surfaces, { prompt: 'x', adapterId: 'nope', target: { mode: 'new-layer' }, text })).rejects.toMatchObject({ code: 'UNSUPPORTED' });
    const ac = new AbortController(); ac.abort();
    await expect(generateOnto(doc, surfaces, { prompt: 'x', adapterId: 'openai', target: { mode: 'new-layer' }, text, signal: ac.signal })).rejects.toMatchObject({ code: 'ABORTED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('toGenError maps AbortError / TypeError / unknown', () => {
    expect(toGenError(Object.assign(new Error('x'), { name: 'AbortError' })).code).toBe('ABORTED');
    expect(toGenError(new TypeError('net')).code).toBe('NETWORK');
    expect(toGenError(new Error(`boom ${OPENAI_KEY}`), OPENAI_KEY).message).not.toContain(OPENAI_KEY);
  });
});

// ───────────────────────────── /api/draw/edit ─────────────────────────────

function mockReq(o: { method?: string; body?: string | Buffer; headers?: Record<string, string> }) {
  const chunks = o.body === undefined ? [] : [typeof o.body === 'string' ? Buffer.from(o.body) : o.body];
  const r = Readable.from(chunks) as unknown as Record<string, unknown>;
  r.method = o.method ?? 'POST';
  r.headers = { host: '127.0.0.1:3010', ...(o.headers ?? {}) };
  r.socket = { remoteAddress: '127.0.0.1' };
  r.query = {};
  return r as never;
}
function mockRes() {
  const out: { status: number; body: unknown; headers: Record<string, string> } = { status: 0, body: undefined, headers: {} };
  const res = {
    setHeader: (k: string, v: string) => { out.headers[k] = v; return res; },
    status: (s: number) => { out.status = s; return res; },
    json: (b: unknown) => { out.body = b; return res; },
  };
  return { res: res as never, out };
}

describe('/api/draw/edit route', () => {
  const consoles = ['log', 'info', 'warn', 'error', 'debug'] as const;
  let spies: ReturnType<typeof vi.spyOn>[] = [];
  beforeEach(() => { spies = consoles.map((m) => vi.spyOn(console, m).mockImplementation(() => {})); });
  afterEach(() => {
    for (const s of spies) {
      for (const call of s.mock.calls) expect(JSON.stringify(call)).not.toContain(OPENAI_KEY);
      s.mockRestore();
    }
  });
  const good = { provider: 'openai', model: 'gpt-image-1', prompt: 'a cat', image: PNG_1x1, mask: PNG_1x1, size: '1024x1024' };

  it('405 on GET, 401 for a caller without principal', async () => {
    let { res, out } = mockRes();
    await handler(mockReq({ method: 'GET' }), res);
    expect(out.status).toBe(405);
    vi.mocked(authenticate).mockResolvedValueOnce(null);
    ({ res, out } = mockRes());
    await handler(mockReq({ body: JSON.stringify(good), headers: { [KEY_HEADER]: OPENAI_KEY } }), res);
    expect(out.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('413 over 8 MB (declared and streamed)', async () => {
    let { res, out } = mockRes();
    await handler(mockReq({ body: '{}', headers: { 'content-length': String(MAX_BODY_BYTES + 1), [KEY_HEADER]: OPENAI_KEY } }), res);
    expect(out.status).toBe(413);
    ({ res, out } = mockRes());
    await handler(mockReq({ body: Buffer.alloc(MAX_BODY_BYTES + 10, 0x61), headers: { [KEY_HEADER]: OPENAI_KEY } }), res);
    expect(out.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('400 on malformed JSON, missing fields, bad mask, bad baseUrl, missing key header', async () => {
    const cases: [string, Record<string, string>][] = [
      ['{not json', { [KEY_HEADER]: OPENAI_KEY }],
      [JSON.stringify({ ...good, prompt: '' }), { [KEY_HEADER]: OPENAI_KEY }],
      [JSON.stringify({ ...good, model: undefined }), { [KEY_HEADER]: OPENAI_KEY }],
      [JSON.stringify({ ...good, mask: 'data:image/jpeg;base64,AAAA' }), { [KEY_HEADER]: OPENAI_KEY }],
      [JSON.stringify({ ...good, provider: 'openai-compatible', baseUrl: 'ftp://x' }), { [KEY_HEADER]: OPENAI_KEY }],
      [JSON.stringify({ ...good, provider: 'evil' }), { [KEY_HEADER]: OPENAI_KEY }],
      [JSON.stringify(good), {}],
    ];
    for (const [body, headers] of cases) {
      const { res, out } = mockRes();
      await handler(mockReq({ body, headers }), res);
      expect(out.status, body.slice(0, 60)).toBe(400);
      expect(JSON.stringify(out.body)).not.toContain(OPENAI_KEY);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('forwards to OpenAI with Bearer key, multipart image+mask; key never in the response', async () => {
    fetchMock.mockResolvedValue(okJson({ data: [{ b64_json: 'QUJD' }] }));
    const { res, out } = mockRes();
    await handler(mockReq({ body: JSON.stringify(good), headers: { [KEY_HEADER]: OPENAI_KEY } }), res);
    expect(out.status).toBe(200);
    expect(out.body).toEqual({ dataUrl: 'data:image/png;base64,QUJD', model: 'gpt-image-1' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/images/edits');
    expect(init.headers.Authorization).toBe(`Bearer ${OPENAI_KEY}`);
    const form = init.body as FormData;
    expect(form.get('model')).toBe('gpt-image-1');
    expect(form.get('image')).toBeInstanceOf(Blob);
    expect(form.get('mask')).toBeInstanceOf(Blob);
    expect(form.get('response_format')).toBeNull(); // gpt-image-1 always returns b64 and rejects the param
    expect(JSON.stringify(out.body)).not.toContain(OPENAI_KEY);
    expect(JSON.stringify(out.headers)).not.toContain(OPENAI_KEY);
  });
  it('provider error echoing the key is scrubbed; status mirrored (401) or 502', async () => {
    fetchMock.mockResolvedValueOnce(okJson({ error: { message: `Incorrect API key provided: ${OPENAI_KEY}` } }, 401));
    let { res, out } = mockRes();
    await handler(mockReq({ body: JSON.stringify(good), headers: { [KEY_HEADER]: OPENAI_KEY } }), res);
    expect(out.status).toBe(401);
    expect(JSON.stringify(out.body)).not.toContain(OPENAI_KEY);
    fetchMock.mockRejectedValueOnce(new TypeError(`connect ECONNREFUSED Bearer ${OPENAI_KEY}`));
    ({ res, out } = mockRes());
    await handler(mockReq({ body: JSON.stringify(good), headers: { [KEY_HEADER]: OPENAI_KEY } }), res);
    expect(out.status).toBe(502);
    expect(JSON.stringify(out.body)).not.toContain(OPENAI_KEY);
  });
  it('text-to-image (no image) uses /images/generations JSON; compatible adds b64_json', () => {
    const v = validateEditBody({ provider: 'openai-compatible', baseUrl: 'http://localhost:7860', model: 'flux', prompt: 'p', size: '640x480', seed: 7 });
    expect(v.ok).toBe(true);
    const up = buildUpstream(bodyOf(v), CUSTOM_KEY);
    expect(up.url).toBe('http://localhost:7860/v1/images/generations');
    expect(JSON.parse(up.init.body as string)).toEqual({ model: 'flux', prompt: 'p', n: 1, size: '640x480', response_format: 'b64_json', seed: 7 });
    expect(up.init.body as string).not.toContain(CUSTOM_KEY);
  });
});
