// W10 FIX lane `safety` — money & data safety (J-critic D1–D5, D8, D9; filmshop defect 3).
// No network: every fetch is a fake that records the call; paid calls are COUNTED.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { useUserStore } from '../../stores/userStore';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { generatePlan } from '@/lib/pipeline/generatePlan';
import {
  approveGenerateRun, clearGenerateApprovals, pendingRun, runGenerate, saveFolderProblem, type GenerateDeps,
} from '@/lib/pipeline/runners/generate';
import { quoteRun, projectLimit, nodeFingerprint, isUpToDate, RUN_KEY_META } from '@/lib/pipeline/runQuote';
import { checkSaveFolder, isBlockedFolder, fullPathOf } from '@/lib/files/saveFolder';
import { resolveOutputFolder } from '@/lib/files/saveOutput';
import { extractPdfText, PDF_TOTAL_MAX_BYTES } from '@/lib/import/pdfText';
import type { RunContext, RunInput } from '@/lib/pipeline/runners';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

// ── Fakes ────────────────────────────────────────────────────────────────────

interface Call { url: string; body: any }
interface FakeOpts { failGenerateAt?: number[]; failSaveAt?: number[]; delayMs?: number }
function fakeFetch(calls: Call[], opts: FakeOpts = {}) {
  return (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ url: String(url), body });
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
    const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data }) as Response;
    const bad = (status: number, error: string) => ({ ok: false, status, json: async () => ({ error }) }) as Response;
    if (url === '/api/pipeline/generate') {
      const n = calls.filter((c) => c.url === url).length;
      if (opts.failGenerateAt?.includes(n)) return bad(500, 'The model hiccuped');
      return ok(body.kind === 'text' ? { text: 'alt', model: 'gemini-3.8-flash' } : { dataUrl: PNG, model: 'gemini-3.1-flash-image' });
    }
    if (url === '/api/pipeline/save-output') {
      const n = calls.filter((c) => c.url === url).length;
      if (opts.failSaveAt?.includes(n)) return bad(400, 'Use a full path (starting with / or ~): shop');
      return ok({ fileName: `${body.stem}.${body.format}`, outputPath: `/lib/${body.stem}.${body.format}`, folder: '/lib', url: `/generated/${body.stem}.${body.format}` });
    }
    return bad(404, 'nope');
  }) as unknown as typeof fetch;
}
const paid = (calls: Call[]) => calls.filter((c) => c.url === '/api/pipeline/generate').length;
const saves = (calls: Call[]) => calls.filter((c) => c.url === '/api/pipeline/save-output').length;

let seq = 0;
const variant = (p: Partial<NodeVariant> = {}): NodeVariant => ({ id: `v${++seq}`, label: `v${seq}`, createdAt: 1, ...p });
const mk = (type: string, id: string, p: Partial<PipelineNode> = {}): PipelineNode => ({
  id, type, stage: 'visual', title: p.title ?? id, slot: 0, status: 'idle', variants: [],
  params: { ...(PIPELINE_NODE_DEFS[type] ? defaultParams(PIPELINE_NODE_DEFS[type]) : {}), ...(p.params ?? {}) }, ...p,
} as PipelineNode);
const importOf = (n: number, id = 'imp1') => mk('import', id, {
  title: 'Products', params: { kind: 'pictures' },
  variants: Array.from({ length: n }, (_, i) => variant({ image: PNG, label: `SKU10${i + 1}_front.png`, meta: { name: `SKU10${i + 1}_front.png` } })),
});
const wire = (from: PipelineNode, toPort: string, to = 'gen1'): RunInput => {
  const edge = { id: `e-${from.id}-${to}`, from: from.id, fromPort: 'out', to, toPort, type: 'image-set' } as PipelineEdge;
  return { edge, port: toPort, type: 'image-set', source: from, variant: from.variants[0], variants: from.variants };
};
function ctxFor(node: PipelineNode, inputs: RunInput[], versions: any[], warns: string[] = []): RunContext {
  return {
    node, apiKey: 'test-key', pictures: [], texts: {}, inputs, progress: () => {}, stopped: () => false, warn: (m) => warns.push(m),
    addVersion: (v) => { versions.push(v); return { id: `nv${versions.length}`, createdAt: 0, ...v, label: v.label ?? '' } as NodeVariant; },
  };
}
const deps = (calls: Call[], opts?: FakeOpts): GenerateDeps => ({
  fetch: fakeFetch(calls, opts), toDataUrl: async (src) => (src.startsWith('data:') ? src : PNG), project: () => ({ id: 'proj-1', name: 'Shop' }),
});
/** Versions the runner made → node.variants (newest first), as the store keeps them. */
const asVariants = (versions: any[]): NodeVariant[] => versions.map((v, i) => ({ id: `nv${i + 1}`, createdAt: i, ...v })).reverse();

// ── 3. Save folder checked BEFORE paying; stop at the first save error ─────────

describe('save folder — one rule set, checked before paying (D1, D12)', () => {
  it('checkSaveFolder: relative / system / Library / private refused; own folders accepted', () => {
    const bad = ['shop', './out', 'out/shop', '/etc/critic', '/System/x', '/usr/local/x', '/private/tmp/x', '/Library/x',
      '~/Library/Caches/x', '/Users/someone/Library/x', '~/.ssh', '/Users/me/.config/x', '/', '/var/x', 'C:\\Windows\\x'];
    for (const folder of bad) expect(checkSaveFolder({ saveTo: 'folder', folder }), folder).toMatch(/Nothing was sent\.$/);
    expect(checkSaveFolder({ saveTo: 'folder', folder: '' })).toMatch(/choose a folder/);
    expect(checkSaveFolder({ saveTo: 'folder', folder: 'shop' })).toMatch(/not a full path/);
    expect(checkSaveFolder({ saveTo: 'folder', folder: '/etc/critic' })).toMatch(/system folder/);
    const good = ['/Users/me/Desktop/shop', '~/Pictures/out', '"/Volumes/Disk/My Photos"', 'file:///Users/me/Out', '/Users/me/My\\ Photos', '/tmp/x'];
    for (const folder of good) expect(checkSaveFolder({ saveTo: 'folder', folder }), folder).toBeNull();
    // Traversal is normalised before the check.
    expect(checkSaveFolder({ saveTo: 'folder', folder: '/Users/me/../../etc' })).toMatch(/system folder/);
    expect(fullPathOf('~/a/../b')).toBe('~/b');
    // Project folder never fails; Same folder checks the picture's folder.
    expect(checkSaveFolder({ saveTo: 'project' })).toBeNull();
    expect(checkSaveFolder({ saveTo: 'same', originPath: '/etc/x.png' })).toMatch(/system folder/);
    expect(checkSaveFolder({ saveTo: 'subfolder', originPath: '/Users/me/shots/a.png', subfolder: 'gen' })).toBeNull();
    // The server's home-aware check catches the same folders by absolute path.
    expect(isBlockedFolder(path.join(os.homedir(), 'Library', 'Caches', 'x'), os.homedir())).toBe(true);
    expect(isBlockedFolder(path.join(os.homedir(), 'Desktop', 'x'), os.homedir())).toBe(false);
  });

  it('server save-output refuses the folders the critic got through (~/Library, /private/tmp)', () => {
    for (const folder of ['~/Library/Caches/critic-w10', '/private/tmp/critic-w10', path.join(os.homedir(), '.ssh')]) {
      expect(() => resolveOutputFolder({ saveTo: 'folder', folder }), folder).toThrow(/System folders are off limits/);
    }
    expect(resolveOutputFolder({ saveTo: 'folder', folder: '~/Desktop/w10-safety-ok' }).library).toBe(false);
  });

  it('runner: a bad folder refuses the run with ZERO paid calls (relative, /etc, ~/Library)', async () => {
    for (const folder of ['shop', '/etc/critic', '~/Library/Caches/x']) {
      clearGenerateApprovals();
      const calls: Call[] = [];
      const node = mk('generate', 'gen1', { params: { instruction: 'a kite', saveTo: 'folder', folder } });
      approveGenerateRun('gen1', 'all', 5);
      await expect(runGenerate(ctxFor(node, [], []), deps(calls)), folder).rejects.toThrow(/Nothing was sent/);
      expect(calls, folder).toHaveLength(0);
    }
  });

  it('runner: Same folder with a picture in a system folder is refused before paying', async () => {
    const imp = importOf(2);
    imp.variants[1] = { ...imp.variants[1], meta: { ...imp.variants[1].meta, path: '/etc/evil/x.png' } };
    const node = mk('generate', 'gen1', { params: { instruction: 'x', saveTo: 'same' } });
    const plan = generatePlan(node, [wire(imp, 'pictures')]);
    expect(saveFolderProblem(plan, node.params)).toMatch(/system folder/);
    const calls: Call[] = [];
    approveGenerateRun('gen1', 'all', 5);
    await expect(runGenerate(ctxFor(node, [wire(imp, 'pictures')], []), deps(calls))).rejects.toThrow(/system folder/);
    expect(calls).toHaveLength(0);
  });

  it('a refused save stops the batch: 1 paid call, not 6 (the server said no after the first)', async () => {
    clearGenerateApprovals();
    const calls: Call[] = [];
    const node = mk('generate', 'gen1', { params: { instruction: 'x' } });
    approveGenerateRun('gen1', 'all', 5);
    await expect(runGenerate(ctxFor(node, [wire(importOf(6), 'pictures')], []), deps(calls, { failSaveAt: [1] })))
      .rejects.toThrow(/could not be saved, so nothing more was sent \(5 not run\)/);
    expect(paid(calls)).toBe(1);
    expect(saves(calls)).toBe(1);
  });
});

// ── 4. Retry resumes: items already saved are not paid again ──────────────────

describe('retry after an error resumes (D8)', () => {
  beforeEach(() => clearGenerateApprovals());

  it('6 runs, run 3 fails → 5 saved; Run all again = 1 paid call (the failed one), then up to date', async () => {
    const imp = importOf(6);
    const node = mk('generate', 'gen1', { params: { instruction: 'x' } });
    const inputs = [wire(imp, 'pictures')];
    const calls: Call[] = [];
    const versions: any[] = [];
    const warns: string[] = [];
    await runGenerate(ctxFor(node, inputs, versions, warns), deps(calls, { failGenerateAt: [3] }));
    expect(paid(calls)).toBe(6);
    expect(versions).toHaveLength(5);
    expect(warns[0]).toMatch(/^5 of 6 saved/);

    const after = { ...node, variants: asVariants(versions) };
    const plan = generatePlan(after, inputs, { project: 'Shop' });
    const p = pendingRun(after, plan, 'all');
    expect(p).toMatchObject({ resuming: true, saved: 5, upToDate: false });
    expect(p.items.map((i) => i.n)).toEqual([3]);
    expect(p.usd).toBeCloseTo(plan.items[2].usd, 6);

    const calls2: Call[] = [];
    const versions2: any[] = [];
    await runGenerate(ctxFor(after, inputs, versions2), deps(calls2));
    expect(paid(calls2)).toBe(1);
    expect(calls2[0].body.prompt).toBe(plan.items[2].prompt);
    expect(versions2[0].meta.batchRun).toBe(versions[0].meta.batchRun); // same batch, finished

    const done = { ...after, variants: [...asVariants(versions2), ...after.variants] };
    expect(pendingRun(done, generatePlan(done, inputs, { project: 'Shop' }), 'all')).toMatchObject({ upToDate: true, resuming: false });
    // A change (one more picture) is a new batch: everything runs again.
    const grown = [wire(importOf(7), 'pictures')];
    expect(pendingRun(done, generatePlan(done, grown, { project: 'Shop' }), 'all')).toMatchObject({ resuming: false, upToDate: false });
  });

  it('a Stop half-way also resumes; the spend limit is not part of the batch', async () => {
    const node = mk('generate', 'gen1', { params: { instruction: 'x' } });
    const inputs = [wire(importOf(4), 'pictures')];
    const versions: any[] = [];
    const calls: Call[] = [];
    let n = 0;
    const ctx = ctxFor(node, inputs, versions);
    ctx.stopped = () => n++ >= 2;
    await runGenerate(ctx, deps(calls));
    expect(paid(calls)).toBe(2);
    const after = { ...node, params: { ...node.params, confirmAbove: 5 }, variants: asVariants(versions) };
    expect(pendingRun(after, generatePlan(after, inputs, { project: 'Shop' }), 'all')).toMatchObject({ resuming: true, saved: 2 });
  });
});

// ── Store: double-run guard, whole-run quote, one confirm, skip unchanged, legacy imports ─────────────────

function reset() {
  usePipelineStore.setState({
    nodes: [], edges: [], pendingEdge: null, selectedId: null, openStages: [], collapsedStages: [], runningNodeIds: [], isRunning: false,
  } as never);
  useToastStore.setState({ toasts: [] } as never);
  clearGenerateApprovals();
}
/** Two Generates, each ≈ $0.6 (6 runs at 2K): each under the $1 limit, together over it. */
function twoGenerates(): [string, string] {
  const st = usePipelineStore.getState();
  const a = st.addNode('generate')!.id;
  const b = usePipelineStore.getState().addNode('generate')!.id;
  for (const [id, what] of [[a, 'a red kite'], [b, 'a blue boat']] as const) {
    usePipelineStore.getState().setParam(id, 'model', 'nb2'); // R17 OPTIONS (GX-9/L6): new cards default to NB3; these prices are NB2's
    usePipelineStore.getState().setParam(id, 'instruction', what);
    usePipelineStore.getState().setParam(id, 'variantCount', 6);
    usePipelineStore.getState().setParam(id, 'imageSize', '2K');
  }
  return [a, b];
}
const node = (id: string) => usePipelineStore.getState().nodes.find((n) => n.id === id)!;
/** The quote the toolbar shows (same project name the runner uses for file names). */
const quoteNow = () => quoteRun(usePipelineStore.getState().nodes, usePipelineStore.getState().edges, { project: useUserStore.getState().currentProject?.name });

describe('store — one run at a time (D3)', () => {
  beforeEach(reset);
  afterEach(() => vi.unstubAllGlobals());

  it('runNode while the same node runs is ignored; Run pipeline is busy: 6 paid calls, not 12/18', async () => {
    const calls: Call[] = [];
    vi.stubGlobal('fetch', fakeFetch(calls, { delayMs: 5 }));
    const [a] = twoGenerates();
    usePipelineStore.getState().removeNodes?.([usePipelineStore.getState().nodes[1].id]);
    approveGenerateRun(a, 'all', 5);
    const first = usePipelineStore.getState().runNode(a, 'k');
    const second = usePipelineStore.getState().runNode(a, 'k');
    const pipeline = await usePipelineStore.getState().runAll('k');
    await Promise.all([first, second]);
    expect(pipeline).toEqual({ status: 'busy' });
    expect(paid(calls)).toBe(6);
    expect(node(a).variants).toHaveLength(6);
  });
});

describe('store — Run pipeline prices the whole run and asks once (D2, filmshop #3)', () => {
  beforeEach(reset);
  afterEach(() => vi.unstubAllGlobals());

  it('2 Generates under their own limit but over it together: one confirm with the total, then exactly the quoted runs', async () => {
    const calls: Call[] = [];
    vi.stubGlobal('fetch', fakeFetch(calls));
    const [a, b] = twoGenerates();
    const q = quoteNow();
    expect(q.nodes[a].usd).toBeLessThan(1);
    expect(q.nodes[b].usd).toBeLessThan(1);
    expect(q.usd).toBeCloseTo(q.nodes[a].usd + q.nodes[b].usd, 9);
    expect({ runs: q.runs, paidRun: q.paidRun, limit: q.limit, needsConfirm: q.needsConfirm }).toEqual({ runs: 12, paidRun: 2, limit: 1, needsConfirm: true });

    const refused = await usePipelineStore.getState().runAll('k');
    expect(refused.status).toBe('needs-confirm');
    expect(paid(calls)).toBe(0);
    // A confirm for less than the total does not cover it.
    expect((await usePipelineStore.getState().runAll('k', { approvedUsd: q.usd / 2 })).status).toBe('needs-confirm');
    expect(paid(calls)).toBe(0);

    const ran = await usePipelineStore.getState().runAll('k', { approvedUsd: q.usd });
    expect(ran.status).toBe('ran');
    expect(paid(calls)).toBe(12);
    expect(node(a).variants).toHaveLength(6);
    expect(node(b).variants).toHaveLength(6);

    // Nothing changed: both are up to date → $0, no confirm, no call.
    const again = quoteNow();
    expect(again).toMatchObject({ usd: 0, runs: 0, paidRun: 0, paidSkipped: 2, needsConfirm: false });
    expect((await usePipelineStore.getState().runAll('k')).status).toBe('ran');
    expect(paid(calls)).toBe(12);

    // Change one: only that one runs (under the limit → no confirm).
    usePipelineStore.getState().setParam(b, 'instruction', 'a green boat');
    const one = quoteNow();
    expect(one).toMatchObject({ runs: 6, paidRun: 1, paidSkipped: 1, needsConfirm: false });
    expect((await usePipelineStore.getState().runAll('k')).status).toBe('ran');
    expect(paid(calls)).toBe(18);
    // The spend limit itself is not a change.
    usePipelineStore.getState().setParam(a, 'confirmAbove', 3);
    expect(quoteNow().runs).toBe(0);
  });

  it('project limit = the lowest Generate limit ($1 default); a canvas with no Generate uses $1', () => {
    expect(projectLimit([])).toBe(1);
    expect(projectLimit([mk('generate', 'a', { params: { confirmAbove: 3 } }), mk('generate', 'b', { params: { confirmAbove: 0.5 } })])).toBe(0.5);
  });

  it('other paid nodes are priced too (count × batch) and stamped up to date after a clean run', async () => {
    const calls: Call[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      calls.push({ url, body: {} });
      return { ok: true, status: 200, json: async () => ({ text: 'A logline.', model: 'gemini-3.8-flash' }) } as Response;
    }));
    const id = usePipelineStore.getState().addNode('logline-gen')!.id;
    usePipelineStore.getState().setParam(id, 'premise', 'a kite festival');
    const q = quoteNow();
    expect(q.nodes[id]).toMatchObject({ paid: true, action: 'run' });
    expect(q.nodes[id].usd).toBeGreaterThan(0);
    await usePipelineStore.getState().runAll('k');
    const n = node(id);
    expect(n.status).toBe('done');
    expect(n.variants[0].meta?.[RUN_KEY_META]).toBe(nodeFingerprint(n, usePipelineStore.getState().nodes, usePipelineStore.getState().edges));
    expect(isUpToDate(n, usePipelineStore.getState().nodes, usePipelineStore.getState().edges)).toBe(true);
    const before = calls.length;
    await usePipelineStore.getState().runAll('k');
    expect(calls.length).toBe(before); // done + unchanged → skipped
  });
});

describe('store — legacy empty imports never get a junk spec version (D9)', () => {
  beforeEach(reset);
  afterEach(() => vi.unstubAllGlobals());

  it('empty video / audio / script / 3D imports: Run pipeline adds nothing; a pasted script still makes its version', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const ids = ['video-import', 'audio-import', 'script-import', 'model3d-import'].map((t) => usePipelineStore.getState().addNode(t)!.id);
    await usePipelineStore.getState().runAll('k');
    for (const id of ids) {
      expect(node(id).variants, node(id).type).toHaveLength(0);
      expect(node(id).status).toBe('idle');
    }
    usePipelineStore.getState().setParam(ids[2], 'text', 'INT. KITCHEN — NIGHT');
    await usePipelineStore.getState().runNode(ids[2], 'k');
    expect(node(ids[2]).variants).toHaveLength(1);
    expect(node(ids[2]).variants[0].text).toContain('INT. KITCHEN');
  });
});

// ── 5. Confirm dialogs: Cancel focused, Enter never spends (source gate; the browser walk proves the behaviour) ──

describe('confirm dialogs (D4)', () => {
  const src = (f: string) => readFileSync(resolve(__dirname, '../../', f), 'utf8');
  // R16 H4: the Generate panel's run row (and its confirm) is gone — the toolbar runs, so the gate moved with the
  // confirm to RunTargetButton (runAll gives Generate its approveGenerateRun from that confirmed quote).
  it('Run selection / Run pipeline focuses Cancel and swallows Enter', () => {
    for (const f of ['components/workshop/flow/RunTargetButton.tsx']) {
      const s = src(f);
      expect(s, f).toMatch(/cancelRef\.current\?\.focus\(\)/);
      expect(s, f).toMatch(/ref=\{cancelRef\}[\s\S]{0,120}>Cancel</);
      expect(s, f).toMatch(/e\.key === 'Enter'\) \{ e\.preventDefault\(\)/);
      expect(s, f).not.toMatch(/confirmRef/);
    }
  });
});

// ── 6. PDF import: inflate capped, errors → "text not read" ─────────────────────

function pdfWith(streams: Buffer[]): Buffer {
  const parts: Buffer[] = [Buffer.from('%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n')];
  streams.forEach((data, i) => {
    parts.push(Buffer.from(`${i + 2} 0 obj << /Length ${data.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'), data, Buffer.from('\nendstream\nendobj\n'));
  });
  parts.push(Buffer.from('%%EOF\n'));
  return Buffer.concat(parts);
}
const textStream = (t: string) => zlib.deflateSync(Buffer.from(`BT /F1 12 Tf 72 712 Td (${t}) Tj ET`, 'latin1'));

describe('pdfText — bombs and broken files end as "text not read" (D5)', () => {
  it('a normal Flate PDF still reads — every stream (endstream is no longer taken for a new stream)', () => {
    expect(extractPdfText(pdfWith([textStream('Hello shop pack')]))).toMatchObject({ status: 'read', text: 'Hello shop pack' });
    const three = extractPdfText(pdfWith([textStream('Page one'), textStream('Page two'), textStream('Page three')]));
    expect(three.status).toBe('read');
    expect(three.text).toMatch(/Page one[\s\S]*Page two[\s\S]*Page three/);
  });

  it('one 64 MB stream (64 KB on disk) → unread, fast, no throw', () => {
    const bomb = zlib.deflateSync(Buffer.alloc(64 * 1024 * 1024, 0x20));
    expect(bomb.length).toBeLessThan(200_000);
    const t0 = Date.now();
    const r = extractPdfText(pdfWith([textStream('before'), bomb]));
    expect(r).toMatchObject({ status: 'unread', text: '' });
    expect(Date.now() - t0).toBeLessThan(3000);
  });

  it('many 6 MB streams (each under the per-stream cap) stop at the 20 MB total budget', () => {
    const six = zlib.deflateSync(Buffer.alloc(6 * 1024 * 1024, 0x20));
    expect(PDF_TOTAL_MAX_BYTES).toBe(20 * 1024 * 1024);
    expect(extractPdfText(pdfWith([six, six, six, six, textStream('late')]))).toMatchObject({ status: 'unread' });
    expect(extractPdfText(pdfWith([six, six, textStream('fits')]))).toMatchObject({ status: 'read', text: 'fits' });
  });

  it('garbage never throws', () => {
    const junk = [Buffer.from('%PDF-1.7\nstream\n'), Buffer.from('%PDF\n<< /Filter /FlateDecode /Length 99999999 >>\nstream\n\x78\x9c\xff\xff'), Buffer.alloc(0)];
    for (const b of junk) expect(() => extractPdfText(b)).not.toThrow();
  });
});
