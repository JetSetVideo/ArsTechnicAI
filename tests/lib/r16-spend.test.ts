// R16 lane SPEND — H6 (no re-pay for naming), H7 money + safety rows, runner side of H1.
// Every fetch is faked and COUNTED (no network, no key). Each block names the audit row it pins; the repro it came
// from is ~/.hermes/cache/scratch/r16/security/sec.test.ts (SEC-*) or the perf / strength walks (STAB-*, STR-*).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';

const usage: any[] = [];
vi.mock('@/lib/usage/ledger', () => ({ recordUsage: async (e: any) => { usage.push(e); return null; } }));
vi.mock('@/lib/auth/requestAuth', async (orig) => {
  const real = await orig<any>();
  return { ...real, withPrincipal: (h: any) => (req: any, res: any) => h(req, res, req.__principal ?? { kind: 'local' }) };
});

import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { generatePlan } from '@/lib/pipeline/generatePlan';
import { approveGenerateRun, batchKeyOf, clearGenerateApprovals, itemKey, pendingRun, runGenerate, type GenerateDeps } from '@/lib/pipeline/runners/generate';
import { quoteRun } from '@/lib/pipeline/runQuote';
import { checkSaveTarget, forgetSavedFiles, resolveOutputFolder, saveOutput } from '@/lib/files/saveOutput';
import { checkSaveFolder, isBlockedFolder } from '@/lib/files/saveFolder';
import { canUseLocalPaths } from '@/lib/expand/api';
import { handleSaveOutput } from '@/pages/api/pipeline/save-output';
import generateHandler from '@/pages/api/pipeline/generate';
import type { RunContext, RunInput } from '@/lib/pipeline/runners';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
interface Call { url: string; body: any }
const paid = (c: Call[]) => c.filter((x) => x.url === '/api/pipeline/generate' || x.url === '/api/nb3/run').length;

function fakeFetch(calls: Call[], o: { save?: (body: any) => { status: number; body: any } | null; nb3?: () => { status: number; body: any } } = {}) {
  return (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ url: String(url), body });
    const reply = (status: number, d: unknown) => ({ ok: status < 300, status, json: async () => d }) as Response;
    if (url === '/api/pipeline/generate') return reply(200, { dataUrl: PNG, model: 'gemini-3.1-flash-image' });
    if (url === '/api/nb3/run') { const r = o.nb3?.(); return r ? reply(r.status, r.body) : reply(200, { images: [{ url: '/generated/nb3-x-edit-0.png' }], model: 'gemini-nano-banana-3' }); }
    if (url === '/api/pipeline/save-output') {
      const custom = o.save?.(body);
      if (custom) return reply(custom.status, custom.body);
      if (body.checkOnly) return reply(200, { ok: true, folder: body.folder, library: false });
      const lib = body.saveTo === 'project';
      return reply(200, { fileName: `${body.stem}.${body.format}`, outputPath: `/lib/${body.stem}.${body.format}`, folder: lib ? '/lib' : body.folder, ...(lib ? { url: `/generated/${body.stem}.${body.format}` } : {}), library: lib });
    }
    return reply(404, {});
  }) as unknown as typeof fetch;
}

const mk = (p: Partial<PipelineNode> & { params?: any } = {}): PipelineNode => ({
  id: 'gen1', type: 'generate', stage: 'visual', title: 'Hero', slot: 0, status: 'idle', variants: [],
  ...p, params: { ...defaultParams(PIPELINE_NODE_DEFS.generate), instruction: 'a red kite', variantCount: 4, ...(p.params ?? {}) },
} as PipelineNode);
const ctxFor = (node: PipelineNode, versions: any[], inputs: RunInput[] = []): RunContext => ({
  node, apiKey: 'k', pictures: [], texts: {}, inputs, progress: () => {}, stopped: () => false, warn: () => {},
  addVersion: (v: any) => { versions.push(v); return { id: `nv${versions.length}`, createdAt: 0, ...v } as NodeVariant; },
} as unknown as RunContext);
const deps = (calls: Call[], project = 'Shop', extra: Partial<GenerateDeps> = {}, o: Parameters<typeof fakeFetch>[1] = {}): GenerateDeps => ({
  fetch: fakeFetch(calls, o), toDataUrl: async () => PNG, project: () => ({ id: 'p1', name: project }), ...extra,
});
/** The store prepends and keeps 24 (variantCap) — the same here. */
const asVariants = (vs: any[], cap = 24): NodeVariant[] => vs.map((v, i) => ({ id: `nv${i + 1}`, createdAt: i, ...v })).reverse().slice(0, cap);

async function doneNode(project = 'Shop', params: any = {}, inputs: RunInput[] = []) {
  clearGenerateApprovals();
  const n = mk({ params });
  const versions: any[] = []; const calls: Call[] = [];
  approveGenerateRun('gen1', 'all', 50);
  await runGenerate(ctxFor(n, versions, inputs), deps(calls, project));
  return { ...n, variants: asVariants(versions) };
}

/** STR-01 repro scene: a Prompt with a 5-value list × How many 6 = 30 runs. */
const kitePrompt = (): RunInput => {
  const p = { id: 'p1', type: 'prompt', stage: 'visual', title: 'Kite', slot: 0, status: 'done', params: {},
    variants: [{ id: 'pv1', label: 'v1', createdAt: 1, text: 'A kite on a {bg} sky', meta: { lists: { bg: ['red', 'blue', 'green', 'grey', 'gold'] } } }] } as unknown as PipelineNode;
  return { edge: { id: 'ep', from: 'p1', fromPort: 'text', to: 'gen1', toPort: 'prompt', type: 'text' } as PipelineEdge, port: 'prompt', type: 'text', source: p, variant: p.variants[0], variants: [p.variants[0]] };
};

// ── H6 / SEC-01 ──────────────────────────────────────────────────────────────
describe('H6 (SEC-01): renaming never re-pays', () => {
  beforeEach(() => clearGenerateApprovals());
  for (const [label, change, project] of [
    ['card title', (n: PipelineNode) => ({ ...n, title: 'Hero shot' }), 'Shop'],
    ['name template', (n: PipelineNode) => ({ ...n, params: { ...n.params, nameTemplate: '{project}_{n}' } }), 'Shop'],
    ['format', (n: PipelineNode) => ({ ...n, params: { ...n.params, format: 'png' } }), 'Shop'],
    ['Save to folder', (n: PipelineNode) => ({ ...n, params: { ...n.params, saveTo: 'folder', folder: '/tmp/r16' } }), 'Shop'],
    ['project name', (n: PipelineNode) => n, 'Shop 2026'],
    ['stored seed (H5: never sent)', (n: PipelineNode) => ({ ...n, params: { ...n.params, seed: 7, seedLock: true } }), 'Shop'],
  ] as const) {
    it(`${label}: still up to date, Run pipeline skips it (0 calls)`, async () => {
      const done = await doneNode();
      const after = change(done);
      expect(pendingRun(after, generatePlan(after, [], { project }), 'all').upToDate).toBe(true);
      expect(quoteRun([after], [], { project, hasKey: true }).nodes[after.id].action).toBe('skip');
    });
  }

  it('{date} in the name: still up to date the next day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-18T10:00:00Z'));
    const done = await doneNode('Shop', { nameTemplate: '{project}_{date}_{n}' });
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));
    expect(quoteRun([done], [], { project: 'Shop', hasKey: true }).nodes[done.id].action).toBe('skip');
    vi.useRealTimers();
  });

  it('what is SENT still counts: a new instruction is a new batch', async () => {
    const done = await doneNode();
    const after = { ...done, params: { ...done.params, instruction: 'a blue kite' } };
    expect(pendingRun(after, generatePlan(after, [], { project: 'Shop' }), 'all').upToDate).toBe(false);
  });

  it('a batch saved before R16 (old keys with the file name inside) is still done — no re-pay after the update', async () => {
    const done = await doneNode();
    const plan = generatePlan(done, [], { project: 'Shop' });
    // Rebuild the R15 stamps: same hash, old recipe (stem/ext/seed inside, every param but confirmAbove).
    const { hashKey } = await import('@/lib/pipeline/runners/generate');
    const oldItem = (it: any) => hashKey(JSON.stringify([it.n, it.setLabel ?? '', it.vars, it.copy, it.prompt,
      it.pictures.map((p: any) => `${p.nodeId}:${p.variantId}:${p.role}`), it.seed ?? null, it.stem, it.ext, plan.call]));
    const oldParams = JSON.stringify(Object.keys(done.params).sort().filter((k) => k !== 'confirmAbove' && !k.startsWith('__')).map((k) => [k, done.params[k]]));
    const oldBatch = hashKey(`all|${oldParams}|${plan.items.map(oldItem).join(',')}`);
    const legacy = { ...done, variants: done.variants.map((v, i) => ({ ...v, meta: { ...v.meta, batchKey: oldBatch, itemKey: oldItem(plan.items[plan.items.length - 1 - i]), doneItems: undefined } })) };
    expect(oldBatch).not.toBe(batchKeyOf(plan, 'all', done.params));
    expect(pendingRun(legacy, plan, 'all').upToDate).toBe(true);
  });
});

// ── STAB-01 / STR-01 ─────────────────────────────────────────────────────────
describe('STAB-01 / STR-01: freshness does not depend on the 24 kept versions', () => {
  it('a 30-item batch is up to date after 30 saves (card keeps 24); Run pipeline = 0 calls', async () => {
    const inputs = [kitePrompt()];
    const done = await doneNode('Shop', { variantCount: 6, instruction: '' }, inputs);
    expect(done.variants).toHaveLength(24);
    const plan = generatePlan(done, inputs, { project: 'Shop' });
    expect(plan.items).toHaveLength(30);
    const p = pendingRun(done, plan, 'all');
    expect(p).toMatchObject({ upToDate: true, saved: 30 });
    expect(done.variants[0].meta?.doneItems).toHaveLength(30);
    const p1 = inputs[0].source;
    const e = inputs[0].edge;
    expect(quoteRun([p1, done], [e], { project: 'Shop', hasKey: true }).nodes[done.id].action).toBe('skip');
  });

  it('a stopped 30-item batch resumes with ONLY the unsaved items, even past the cap', async () => {
    clearGenerateApprovals();
    const inputs = [kitePrompt()];
    const n = mk({ params: { variantCount: 6, instruction: '' } });
    const versions: any[] = []; const calls: Call[] = [];
    let k = 0;
    approveGenerateRun('gen1', 'all', 50);
    await runGenerate({ ...ctxFor(n, versions, inputs), stopped: () => (k += 1) > 27 }, deps(calls));
    expect(paid(calls)).toBe(27);
    const after = { ...n, variants: asVariants(versions) };
    const p = pendingRun(after, generatePlan(after, inputs, { project: 'Shop' }), 'all');
    expect(p).toMatchObject({ resuming: true, saved: 27 });
    expect(p.items.map((i) => i.n)).toEqual([28, 29, 30]);
    const more: Call[] = [];
    approveGenerateRun('gen1', 'all', 5);
    await runGenerate(ctxFor(after, versions, inputs), deps(more));
    expect(paid(more)).toBe(3);
    const end = { ...n, variants: asVariants(versions) };
    expect(pendingRun(end, generatePlan(end, inputs, { project: 'Shop' }), 'all').upToDate).toBe(true);
  });
});

// ── STR-02 / STAB-02 (runner side) ───────────────────────────────────────────
describe('STR-02: a deleted card stops its batch before the next paid call', () => {
  it('deleted after 2 of 5 → 2 paid calls, a "card was deleted" note', async () => {
    clearGenerateApprovals();
    const n = mk({ params: { variantCount: 5 } });
    const calls: Call[] = []; const versions: any[] = [];
    const warn = vi.fn();
    approveGenerateRun('gen1', 'all', 5);
    await runGenerate({ ...ctxFor(n, versions), warn }, deps(calls, 'Shop', { alive: () => paid(calls) < 2 }));
    expect(paid(calls)).toBe(2);
    expect(versions).toHaveLength(2);
    expect(warn.mock.calls[0][0]).toMatch(/card was deleted/);
  });
});

// ── SEC-07 / STR-03 ─────────────────────────────────────────────────────────
describe('SEC-07 / STR-03: save preflight BEFORE paying; a paid picture is never dropped', () => {
  beforeEach(() => clearGenerateApprovals());
  it('refused folder (non-owner 403) → 0 paid calls, the check is the first call', async () => {
    const calls: Call[] = [];
    approveGenerateRun('gen1', 'all', 5);
    await expect(runGenerate(ctxFor(mk({ params: { saveTo: 'folder', folder: '/Users/me/Desktop/out' } }), []), deps(calls, 'Shop', {}, {
      save: (b) => (b.checkOnly ? { status: 403, body: { error: 'Local folders are available to the machine owner only' } } : null),
    }))).rejects.toThrow(/machine owner only — nothing was sent or spent/);
    expect(calls.map((c) => (c.body.checkOnly ? 'check' : c.url))).toEqual(['check']);
    expect(paid(calls)).toBe(0);
  });

  it('save fails AFTER the call (disk full…) → the picture is kept in the Library, the batch stops', async () => {
    const calls: Call[] = []; const versions: any[] = [];
    const warn = vi.fn();
    approveGenerateRun('gen1', 'all', 5);
    await runGenerate({ ...ctxFor(mk({ params: { saveTo: 'folder', folder: '/Users/me/Desktop/out' } }), versions), warn }, deps(calls, 'Shop', {}, {
      save: (b) => (!b.checkOnly && b.saveTo === 'folder' ? { status: 500, body: { error: 'Could not save the file' } } : null),
    }));
    expect(paid(calls)).toBe(1);
    expect(versions).toHaveLength(1);
    expect(versions[0].image).toMatch(/^\/generated\//);
    expect(warn.mock.calls[0][0]).toMatch(/kept in the Library instead.*Stopped: the file could not be saved/);
  });
});

// ── STR-07 ───────────────────────────────────────────────────────────────────
describe('STR-07: any "not found" model answer stops the batch', () => {
  it('Nano Banana 3 404 without a code → 1 call, not 3', async () => {
    clearGenerateApprovals();
    const calls: Call[] = [];
    approveGenerateRun('gen1', 'all', 5);
    const n = mk({ params: { model: 'nb3', variantCount: 3 } });
    await expect(runGenerate(ctxFor(n, []), deps(calls, 'Shop', {}, {
      nb3: () => ({ status: 404, body: { error: 'gemini-nano-banana-3: models/gemini-nano-banana-3 is not found' } }),
    }))).rejects.toThrow(/model is not available/);
    expect(paid(calls)).toBe(1);
  });
});

// ── H1 runner side ───────────────────────────────────────────────────────────
describe('H1: Nano Banana 3 makes pictures from words; Subject = edit base, other roles = labelled extras', () => {
  const imp = (id: string): PipelineNode => ({ id, type: 'import', stage: 'visual', title: id, slot: 0, status: 'done', params: { kind: 'picture' },
    variants: [{ id: `${id}-v`, label: `${id}.png`, createdAt: 1, image: `data:image/png;base64,${id}`, meta: { name: `${id}.png` } }] } as unknown as PipelineNode);
  const wire = (from: PipelineNode, toPort: string): RunInput => ({
    edge: { id: `e-${from.id}`, from: from.id, fromPort: 'out', to: 'gen1', toPort, type: 'image' } as PipelineEdge,
    port: toPort, type: 'image', source: from, variant: from.variants[0], variants: [from.variants[0]],
  });
  const run = async (inputs: RunInput[], params: any = {}) => {
    clearGenerateApprovals();
    const calls: Call[] = [];
    const n = mk({ params: { model: 'nb3', variantCount: 1, ...params } });
    approveGenerateRun('gen1', 'all', 5);
    await runGenerate(ctxFor(n, [], inputs), { ...deps(calls), toDataUrl: async (src) => src });
    return calls.filter((c) => c.url === '/api/nb3/run').map((c) => c.body);
  };
  it('prompt only → one call, no image, no refs', async () => {
    const [b] = await run([]);
    expect(b.image).toBeUndefined();
    expect(b.refs).toBeUndefined();
    expect(b.op).toMatchObject({ kind: 'edit', prompt: expect.stringContaining('red kite') });
  });
  it('a picture on Sketch → sent as a labelled extra, never as the picture to edit', async () => {
    const [b] = await run([wire(imp('sk'), 'sketch')]);
    expect(b.image).toBeUndefined();
    expect(b.refs).toHaveLength(1);
    expect(b.refs[0].src).toBe('data:image/png;base64,sk');
  });
  it('a Subject → it is the picture to edit', async () => {
    const [b] = await run([wire(imp('subj'), 'pictures')]);
    expect(b.image).toBe('data:image/png;base64,subj');
  });
});

// ── SEC-02 / SEC-03: /api/pipeline/generate ─────────────────────────────────
function fakeRes() {
  const r: any = { code: 0, body: undefined, status(c: number) { r.code = c; return r; }, json(b: any) { r.body = b; return r; }, setHeader() {} };
  return r;
}
const imageOk = (u: string) => ({ ok: true, status: 200, json: async () => ({ modelVersion: decodeURIComponent(u.split('/models/')[1].split(':')[0]), candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'iVBORw0KGgo=' } }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 1290, candidatesTokensDetails: [{ modality: 'IMAGE', tokenCount: 1290 }] } }) });
const notFound = (u: string) => ({ ok: false, status: 404, json: async () => ({ error: { message: `models/${decodeURIComponent(u.split('/models/')[1].split(':')[0])} is not found` } }) });
const listing = (ids: string[]) => ({ ok: true, status: 200, json: async () => ({ models: ids.map((m) => ({ name: `models/${m}`, supportedGenerationMethods: ['generateContent'] })) }) });
async function post(fetchImpl: (u: string) => any, model = 'gemini-3.1-flash-image') {
  const gl: string[] = [];
  vi.stubGlobal('fetch', async (url: any) => { const u = String(url); gl.push(u); return fetchImpl(u); });
  const res = fakeRes();
  await generateHandler({ method: 'POST', body: { kind: 'image', prompt: 'x', apiKey: 'k', model }, headers: {}, socket: {} } as any, res);
  return { res, calls: gl.filter((u) => u.includes(':generateContent')) };
}

describe('SEC-02 / SEC-03: one quoted item = at most one billed call, never a pricier model', () => {
  afterEach(() => { vi.unstubAllGlobals(); usage.length = 0; });

  it('a text-only (safety) answer is billed ONCE and returned — no other model is tried', async () => {
    const { res, calls } = await post((u) => (u.includes(':generateContent')
      ? { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'I cannot make that.' }] } }], usageMetadata: { promptTokenCount: 20000, candidatesTokenCount: 50 } }) }
      : listing(['gemini-3-pro-image', 'gemini-9-image'])));
    expect(calls).toHaveLength(1);
    expect(usage).toHaveLength(1);
    expect(res.code).toBe(422);
    expect(res.body).toMatchObject({ code: 'no-picture', billed: true });
    expect(res.body.error).toMatch(/I cannot make that/);
  });

  it('the requested model is missing: only a model at ≤ its price may answer, and the answer says so', async () => {
    const { res, calls } = await post((u) => (u.includes('gemini-3.1-flash-image:') ? notFound(u) : u.includes(':generateContent') ? imageOk(u) : listing([])));
    expect(res.code).toBe(200);
    expect(res.body.fellBackFrom).toBe('gemini-3.1-flash-image');
    expect(calls.some((u) => u.includes('gemini-3-pro-image'))).toBe(false);
    expect(typeof res.body.usd).toBe('number');
  });

  it('only pricier (Pro) or unpriced models left → none is called (502, nothing billed)', async () => {
    const { res, calls } = await post((u) => (u.includes('gemini-3-pro-image') || u.includes('gemini-9') ? imageOk(u) : u.includes(':generateContent') ? notFound(u) : listing(['gemini-9-image', 'gemini-3-pro-image'])), 'gemini-2.5-flash-image');
    expect(calls.some((u) => /gemini-3-pro-image|gemini-9/.test(u))).toBe(false);
    expect(usage).toHaveLength(0);
    expect(res.code).toBe(502);
  });

  it('every model missing → at most 3 models tried (was 10)', async () => {
    const { res, calls } = await post((u) => (u.includes(':generateContent') ? notFound(u) : listing(['gemini-nano-banana-9-image'])));
    expect(new Set(calls.map((u) => u.split('/models/')[1].split(':')[0])).size).toBeLessThanOrEqual(3);
    expect(res.body.code).toBe('model-unavailable');
  });
});

// ── SEC-04 / SEC-05 / SEC-06 / SEC-07: folders, previews, owner ─────────────
describe('SEC-04..07: real paths, previews of saved files only, owner = this machine', () => {
  const owner = { kind: 'local' } as never;
  const admin = { kind: 'user', roles: ['ADMIN'], userId: 'a1', email: 'a@x' } as never;
  let root = ''; let lib = ''; let prevGen: string | undefined;
  beforeAll(async () => {
    // Not os.tmpdir(): on macOS it is /var/folders (a system folder, refused like typed /var).
    root = await fs.mkdtemp(path.join(os.homedir(), '.ars-r16-spend-'));
    lib = path.join(root, 'generated'); await fs.mkdir(lib, { recursive: true });
    prevGen = process.env.ARS_GENERATED_DIR; process.env.ARS_GENERATED_DIR = lib;
    forgetSavedFiles?.();
  });
  afterAll(async () => {
    if (prevGen === undefined) delete process.env.ARS_GENERATED_DIR; else process.env.ARS_GENERATED_DIR = prevGen;
    await fs.chmod(path.join(root, 'ro'), 0o755).catch(() => {});
    await fs.rm(root, { recursive: true, force: true });
  });
  function mockRes() {
    const res: any = { statusCode: 0, body: undefined, headers: {} };
    res.setHeader = (k: string, v: string) => { res.headers[k] = v; };
    res.status = (c: number) => { res.statusCode = c; return res; };
    res.json = (b: unknown) => { res.body = b; return res; };
    res.end = () => res;
    return res;
  }
  const call = async (req: any, who = owner) => { const res = mockRes(); await handleSaveOutput({ headers: {}, ...req } as never, res, who); return res; };

  it('SEC-04: /Volumes/Macintosh HD/… is the start disk — refused by the pure rules and the server', () => {
    for (const folder of ['/Volumes/Macintosh HD/Users/macmax/Library/LaunchAgents', '/Volumes/Macintosh HD/etc', '/Volumes/Data/Users/macmax/.ssh']) {
      expect(isBlockedFolder(folder), folder).toBe(true);
      expect(checkSaveFolder({ saveTo: 'folder', folder }), folder).toMatch(/system folder/);
      expect(() => resolveOutputFolder({ saveTo: 'folder', folder }), folder).toThrow(/off limits/);
    }
    expect(isBlockedFolder('/Volumes/Photos/2026')).toBe(false);
  });

  it('SEC-04: a folder that LINKS into ~/Library is refused on its real path (check and save)', async () => {
    const link = path.join(root, 'innocent');
    await fs.symlink(path.join(os.homedir(), 'Library'), link);
    await expect(checkSaveTarget({ saveTo: 'folder', folder: path.join(link, 'Caches') })).rejects.toThrow(/off limits/);
    const r = await call({ method: 'POST', body: { kind: 'image', data: PNG, stem: 'x', saveTo: 'folder', folder: path.join(link, 'Caches'), checkOnly: true } });
    expect(r.statusCode).toBe(400);
    await expect(saveOutput({ kind: 'image', data: PNG, stem: 'x', saveTo: 'folder', folder: path.join(link, 'Caches') })).rejects.toThrow(/off limits/);
  });

  it('SEC-07: checkOnly fails for a folder this process cannot write (was ok:true, then 500 after paying)', async () => {
    const ro = path.join(root, 'ro'); await fs.mkdir(ro); await fs.chmod(ro, 0o555);
    const r = await call({ method: 'POST', body: { kind: 'image', stem: 'check', format: 'png', saveTo: 'folder', folder: path.join(ro, 'new'), checkOnly: true } });
    expect(r.statusCode).toBe(403);
    expect(r.body.error).toMatch(/no permission to write/);
    const ok = await call({ method: 'POST', body: { kind: 'image', stem: 'check', format: 'png', saveTo: 'folder', folder: path.join(root, 'fresh', 'deep'), checkOnly: true } });
    expect(ok.statusCode).toBe(200);
  });

  it('SEC-05: the preview serves only pictures this app saved — no links, no hand-placed or misnamed files', async () => {
    const out = path.join(root, 'Out');
    const buf = await sharp({ create: { width: 4, height: 4, channels: 3, background: { r: 9, g: 9, b: 9 } } }).png().toBuffer();
    const saved = await call({ method: 'POST', body: { kind: 'image', data: `data:image/png;base64,${buf.toString('base64')}`, stem: 'kept', format: 'png', saveTo: 'folder', folder: out } });
    expect(saved.statusCode).toBe(200);
    expect((await call({ method: 'HEAD', query: { file: saved.body.outputPath } })).statusCode).toBe(200);
    await fs.writeFile(path.join(out, 'secret.txt'), 'SECRET-TEXT-NOT-AN-IMAGE');
    await fs.symlink(path.join(out, 'secret.txt'), path.join(out, 'leak.png'));
    expect((await call({ method: 'GET', query: { file: path.join(out, 'leak.png') } })).statusCode).toBe(400);
    await fs.writeFile(path.join(out, 'placed.png'), buf);
    expect((await call({ method: 'GET', query: { file: path.join(out, 'placed.png') } })).statusCode).toBe(404);
  });

  it('SEC-06: a signed-in ADMIN is not the machine owner (local folders, previews); loopback still is', async () => {
    expect(canUseLocalPaths(owner)).toBe(true);
    expect(canUseLocalPaths(admin)).toBe(false);
    expect((await call({ method: 'POST', body: { kind: 'image', data: PNG, stem: 'x', saveTo: 'folder', folder: path.join(root, 'A') } }, admin)).statusCode).toBe(403);
    expect((await call({ method: 'GET', query: { file: path.join(root, 'Out', 'kept.png') } }, admin)).statusCode).toBe(403);
    expect((await call({ method: 'POST', body: { kind: 'image', stem: 'c', saveTo: 'folder', folder: path.join(root, 'A'), checkOnly: true } })).statusCode).toBe(200);
  });

  it('itemKey ignores the file name (pure check)', () => {
    const a = generatePlan(mk(), [], { project: 'A' }); const b = generatePlan(mk({ title: 'Other' }), [], { project: 'B' });
    expect(a.items[0].stem).not.toBe(b.items[0].stem);
    expect(itemKey(a, a.items[0])).toBe(itemKey(b, b.items[0]));
  });
});
