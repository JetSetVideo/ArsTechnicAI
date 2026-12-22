// W10 FIX lane `fidelity` — Generate's correctness: prompts in params, regions per batch item, documents paired by
// file name, `{v}` next free version, sub-folder honesty, names along lineage, master pictures + lossless saves,
// one Explorer row per saved file, whole pictures on cards. No network: fetch is a recording fake; disk writes go to
// a temp library (ARS_GENERATED_DIR).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import type { NextApiRequest, NextApiResponse } from 'next';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { generatePlan, isLossless, modelSrc, namesPair, runInputsFromGraph } from '@/lib/pipeline/generatePlan';
import { nextVersion, renderOutputStem, finalStem, withVersion, libraryStem } from '@/lib/files/outputName';
import { saveOutput } from '@/lib/files/saveOutput';
import { approveGenerateRun, clearGenerateApprovals, runGenerate, type GenerateDeps } from '@/lib/pipeline/runners/generate';
import type { RunContext, RunInput } from '@/lib/pipeline/runners';
import { STARTER_BLUEPRINTS, compileBlueprint, specToBlueprint } from '@/lib/pipeline/blueprintBridge';
import { canvasPictureFiles, picturesFromNodes } from '@/lib/pipeline/canvasPictures';
import { handleImportPicture } from '../../pages/api/import/picture';
import { annotateCarry } from '@/components/workshop/nodePanels/AnnotatePanel';
import { pictureFormats, pictureSizes } from '@/components/workshop/nodePanels/ImportNodePanel';
import { pictureVariantMeta } from '@/components/workshop/nodePanels/importFlow';
import type { AssetLayer, NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
let seq = 0;
const variant = (p: Partial<NodeVariant> = {}): NodeVariant => ({ id: `v${++seq}`, label: `v${seq}`, createdAt: 1, ...p });
const mk = (type: string, id: string, p: Partial<PipelineNode> = {}): PipelineNode => ({
  id, type, stage: 'visual', title: p.title ?? id, slot: 0, status: 'idle', variants: [],
  params: { ...(PIPELINE_NODE_DEFS[type] ? defaultParams(PIPELINE_NODE_DEFS[type]) : {}), ...(p.params ?? {}) }, ...p,
} as PipelineNode);
let eid = 0;
const edge = (from: string, fromPort: string, to: string, toPort: string): PipelineEdge =>
  ({ id: `e${++eid}`, from, fromPort, to, toPort, type: 'image' } as PipelineEdge);
const pic = (name: string, w: number, h: number, extra: Record<string, unknown> = {}) =>
  variant({ label: name, image: `/generated/imp-${name}.webp`, meta: { name, width: w, height: h, ...extra } });

/** Annotate regions as the authoring lane stores them (mask layers + region, 0..1 coords). */
const region = (n: number, kind: 'change' | 'keep' | 'move', box: [number, number, number, number], prompt = ''): AssetLayer => ({
  id: `r${n}`, kind: 'mask', name: `Region ${n}`, x: box[0], y: box[1], w: box[2], h: box[3], visible: true, prompt,
  maskMode: kind === 'keep' ? 'exclude' : 'include', region: { n, kind, shape: 'box' },
} as unknown as AssetLayer);

type Call = { url: string; body: any };
function fakeFetch(calls: Call[]) {
  return (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ url, body });
    const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data }) as Response;
    if (url === '/api/pipeline/generate') return ok(body.kind === 'text' ? { text: 'Alt text.', model: 't' } : { dataUrl: PNG, model: 'm' });
    if (url === '/api/nb3/run') return ok({ images: [{ url: '/generated/nb3-x-edit-0.png' }], model: 'nb3' });
    if (url === '/api/pipeline/save-output') {
      const name = `${String(body.stem).replace('{v}', '1')}.${body.format}`;
      return ok({ fileName: name, outputPath: `/lib/${name}`, folder: '/lib', url: `/generated/${name}` });
    }
    return { ok: false, status: 404, json: async () => ({ error: 'nope' }) } as Response;
  }) as unknown as typeof fetch;
}
const ctxFor = (node: PipelineNode, inputs: RunInput[], graph: { nodes: PipelineNode[]; edges: PipelineEdge[] }, versions: any[]): RunContext => ({
  node, apiKey: 'k', pictures: [], texts: {}, inputs, graph, progress: () => {}, stopped: () => false, warn: () => {},
  addVersion: (v) => { versions.push(v); return { id: `nv${versions.length}`, createdAt: 0, ...v, label: v.label ?? '' } as NodeVariant; },
} as RunContext);
const deps = (calls: Call[], masks?: string[]): GenerateDeps => ({
  fetch: fakeFetch(calls), toDataUrl: async (src) => (src.startsWith('data:') ? src : PNG), project: () => ({ id: 'proj-fid', name: 'Fid' }),
  buildMask: async (src, layers) => { masks?.push(`${src}:${layers.filter((l) => l.kind === 'mask').length}`); return { base: PNG, mask: PNG }; },
});

/** Compile a starter and give it real nodes; `fill` adds versions to the Import cards. */
function starter(id: string) {
  const spec = STARTER_BLUEPRINTS.find((s) => s.id === id)!;
  const compiled = compileBlueprint(specToBlueprint(spec));
  const byKey = new Map(Object.entries(compiled.sourceIds ?? {}).map(([nid, key]) => [key, compiled.nodes.find((n) => n.id === nid)!]));
  return { nodes: compiled.nodes, edges: compiled.edges, key: (k: string) => byKey.get(k)! };
}

beforeEach(() => clearGenerateApprovals());

// ── 1. Prompt text in params (starters) ─────────────────────────────────────
describe('1 · a Prompt with text only in params runs (starters out of the box)', () => {
  it('Shop pack: no blocker, prompt text + list from params, 4 × 3 runs, runner sends + saves', async () => {
    const s = starter('bp-shop-pack');
    const scene = s.key('scene');
    expect(scene.variants).toHaveLength(0); // starters copy params, never versions
    s.key('products').variants = ['SKU101', 'SKU102', 'SKU103', 'SKU104'].map((n) => pic(`${n}.png`, 1024, 1024));
    const shots = s.key('shots');
    const inputs = runInputsFromGraph(shots.id, s.nodes, s.edges);
    const plan = generatePlan(shots, inputs, { project: 'Shop', graph: { nodes: s.nodes, edges: s.edges } });
    expect(plan.blockers).toEqual([]);
    expect(plan.counts).toMatchObject({ sets: 4, lists: 3, runs: 12 });
    expect(plan.items[0].prompt).toContain('The product on a clean white surface');
    expect(plan.items[1].prompt).toContain('clean marble surface');
    // {sku}_{bg}_v{v} under shop/ → library prefix, {v} kept for the server, preview predicts v1
    expect(plan.items[0].stem).toBe('shop-SKU101_white_v{v}');
    expect(plan.names.first).toBe('shop-SKU101_white_v1.png'); // R17 OPTIONS (L6/GX-6): unstored format = the new default, PNG
    // R16 H9: the library is flat — "Library", the sub-folder is a name prefix (no internal "W11" jargon).
    // R17 FIX M7: the project's own folder is "Project folder" (the shared Library is another place).
    expect(plan.folderLabel).toBe('Project folder · names start with shop-');
    const calls: Call[] = [];
    approveGenerateRun(shots.id, 'first', 1);
    await runGenerate(ctxFor(shots, inputs, { nodes: s.nodes, edges: s.edges }, []), deps(calls));
    expect(calls.filter((c) => c.url === '/api/nb3/run')).toHaveLength(1);
    expect(calls.find((c) => c.url === '/api/nb3/run')!.body.op.prompt).toContain('clean white surface');
    expect(calls.find((c) => c.url === '/api/pipeline/save-output')!.body.stem).toBe('shop-SKU101_white_v{v}');
    // the alt-text Generate also saves under shop- with {v}
    const alt = s.key('alt');
    const altPlan = generatePlan(alt, runInputsFromGraph(alt.id, s.nodes, s.edges), { project: 'Shop', graph: { nodes: s.nodes, edges: s.edges } });
    expect(altPlan.ok).toBe(true);
    expect(altPlan.names.first).toBe('shop-SKU101_alt_v1.txt');
  });

  it('Fix a character in panels: empty Character warns (never blocks), Prompt text from params, runs per panel', async () => {
    const s = starter('bp-fix-character-panels');
    s.key('panels').variants = ['ep04_p11', 'ep04_p12'].map((n) => pic(`${n}.png`, 1080, 1920));
    s.key('ref').variants = [pic('nia_model_sheet.png', 1200, 800)];
    const fix = s.key('fix');
    const inputs = runInputsFromGraph(fix.id, s.nodes, s.edges);
    const plan = generatePlan(fix, inputs, { project: 'Comic', graph: { nodes: s.nodes, edges: s.edges } });
    expect(plan.blockers).toEqual([]);
    expect(plan.warnings.join(' ')).toMatch(/Characters: .* is empty — not sent/);
    expect(plan.counts.runs).toBe(2);
    expect(plan.items[0].prompt).toContain('Redraw the character so they match the reference');
    expect(plan.items[0].pictures.map((p) => p.role)).toEqual(['subject', 'reference']);
    expect(plan.names.first).toBe('ep04_p11_fixed_v1.png'); // R17 OPTIONS (L6/GX-6): unstored format = the new default, PNG
    expect(plan.names.last).toBe('ep04_p12_fixed_v1.png'); // {v} is per file name, not the batch counter
    // A Character filled in but never applied: its params are read (name + look).
    const who = s.key('who');
    who.params = { ...who.params, name: 'Nia', appearance: 'short black hair' };
    const filled = generatePlan(fix, runInputsFromGraph(fix.id, s.nodes, s.edges), { graph: { nodes: s.nodes, edges: s.edges } });
    expect(filled.items[0].prompt).toContain('Characters: Nia — short black hair.');
    const calls: Call[] = [];
    approveGenerateRun(fix.id, 'all', 1);
    await runGenerate(ctxFor(fix, inputs, { nodes: s.nodes, edges: s.edges }, []), deps(calls));
    expect(calls.filter((c) => c.url === '/api/nb3/run')).toHaveLength(2);
  });
});

// ── 2. Regions per batch item ───────────────────────────────────────────────
describe('2 · Annotate regions go to batch items of the same size; "pixel for pixel" only with a mask', () => {
  const scene = (sizes: [number, number][], model: 'nb3' | 'nb2' = 'nb3') => {
    const panels = mk('import', 'panels', { title: 'Panels', params: { kind: 'pictures' }, variants: sizes.map(([w, h], k) => pic(`ep04_p1${k + 1}.png`, w, h)) });
    const first = panels.variants[0];
    const ann = mk('annotate', 'ann', { title: 'Annotate', variants: [variant({
      label: 'ep04_p11.png', image: first.image,
      meta: { name: 'ep04_p11.png', width: sizes[0][0], height: sizes[0][1], from: [{ nodeId: 'panels', variantId: first.id, port: 'image' }] },
      layers: [region(1, 'keep', [0, 0.8, 1, 0.2]), region(2, 'change', [0.3, 0.2, 0.3, 0.3], 'Nia cries')],
    })] });
    const g = mk('generate', 'g', { title: 'Fix', params: { model, nameTemplate: '{name}_fixed_v{v}' } });
    const edges = [edge('panels', 'out', 'g', 'pictures'), edge('ann', 'image', 'g', 'annotated')];
    const nodes = [panels, ann, g];
    return { nodes, edges, g, inputs: runInputsFromGraph('g', nodes, edges) };
  };

  it('3 panels of one size → "Same regions for all 3", a mask on every item', () => {
    const s = scene([[1080, 1920], [1080, 1920], [1080, 1920]]);
    const plan = generatePlan(s.g, s.inputs, { graph: s });
    expect(plan.cardNotes).toContain('Same regions for all 3');
    expect(plan.items.map((i) => i.masked)).toEqual([true, true, true]);
    expect(plan.items[2].pictures[0].layers?.filter((l) => l.kind === 'mask')).toHaveLength(2);
    expect(plan.items[2].prompt).toContain('pixel for pixel');
  });

  it('only the first panel has that size → "Regions only on item 1"; the others get no regions, no mask, no pixel promise', async () => {
    const s = scene([[1080, 1920], [1024, 1024], [900, 1600]]);
    const plan = generatePlan(s.g, s.inputs, { graph: s });
    expect(plan.cardNotes).toContain('Regions only on item 1');
    expect(plan.items.map((i) => i.masked)).toEqual([true, false, false]);
    expect(plan.items[1].prompt).not.toMatch(/Region 1|pixel for pixel|stays exactly/);
    expect(plan.items[1].pictures[0].layers).toBeUndefined();
    // runner: a mask is built (and sent) only for item 1
    const calls: Call[] = [];
    const masks: string[] = [];
    approveGenerateRun('g', 'all', 1);
    await runGenerate(ctxFor(s.g, s.inputs, s, []), deps(calls, masks));
    const runs = calls.filter((c) => c.url === '/api/nb3/run');
    expect(runs).toHaveLength(3);
    expect(runs.map((r) => 'mask' in r.body)).toEqual([true, false, false]);
    expect(masks).toHaveLength(1);
  });

  it('2 of 3 same size → "Regions on 2 of 3 (same size only)"', () => {
    const plan = generatePlan(scene([[1080, 1920], [1080, 1920], [1024, 1024]]).g, scene([[1080, 1920], [1080, 1920], [1024, 1024]]).inputs, {});
    expect(plan.cardNotes).toContain('Regions on 2 of 3 (same size only)');
  });

  it('Nano Banana 2 sends no mask → never "pixel for pixel" / "stays exactly", says "as words"', () => {
    const s = scene([[1080, 1920], [1080, 1920]], 'nb2');
    const plan = generatePlan(s.g, s.inputs, { graph: s });
    expect(plan.call.masked).toBe(false);
    expect(plan.items.every((i) => !i.masked)).toBe(true);
    const all = plan.items.map((i) => i.prompt).join('\n');
    expect(all).toContain('Region 2');
    expect(all).not.toMatch(/pixel for pixel|stays exactly as it is/);
    expect(all).toContain('keep this part as it is');
    expect(plan.warnings.join(' ')).toMatch(/as words only — no mask is sent/);
  });
});

// ── 3. Documents paired by file name ────────────────────────────────────────
describe('3 · documents pair with pictures by file-name prefix; unpaired go to all with a warning', () => {
  it('SKU101.png ↔ SKU101_spec.txt; notes.txt goes to every run and the card says so', () => {
    expect(namesPair('SKU101.png', 'SKU101.txt')).toBe(true);
    expect(namesPair('SKU101.png', 'SKU101_spec.pdf')).toBe(true);
    expect(namesPair('SKU101.png', 'SKU1010.txt')).toBe(false);
    const products = mk('import', 'imp', { params: { kind: 'pictures' }, variants: ['SKU101', 'SKU102', 'SKU103', 'SKU104'].map((n) => pic(`${n}.png`, 800, 800)) });
    const docs = mk('import', 'docs', { title: 'Import · 3 documents', params: { kind: 'document' }, variants: [
      variant({ label: 'SKU101_spec.txt', text: 'SKU101 Desk lamp, brass', meta: { name: 'SKU101_spec.txt', kind: 'document' } }),
      variant({ label: 'SKU102_spec.pdf', text: 'SKU102 Oak stool', meta: { name: 'SKU102_spec.pdf', kind: 'document' } }),
      variant({ label: 'notes.txt', text: 'Brand voice: calm.', meta: { name: 'notes.txt', kind: 'document' } }),
    ] });
    const g = mk('generate', 'g', { params: { mode: 'text', textPreset: 'alt' } });
    const edges = [edge('imp', 'out', 'g', 'pictures'), edge('docs', 'out', 'g', 'documents')];
    const plan = generatePlan(g, runInputsFromGraph('g', [products, docs, g], edges), {});
    expect(plan.counts.runs).toBe(4);
    expect(plan.items[0].prompt).toContain('SKU101 Desk lamp');
    expect(plan.items[0].prompt).not.toContain('SKU102 Oak stool');
    expect(plan.items[1].prompt).toContain('SKU102 Oak stool');
    expect(plan.items[3].prompt).not.toMatch(/SKU101 Desk|SKU102 Oak/);
    for (const it of plan.items) expect(it.prompt).toContain('Brand voice: calm.');
    expect(plan.items[0].docs).toEqual(['SKU101_spec.txt', 'notes.txt']);
    expect(plan.cardNotes).toContain('1 document attached to all 4 runs (not matched by name)');
    expect(plan.warnings.join(' ')).toMatch(/Documents matched by file name: SKU101 ↔ SKU101_spec\.txt · SKU102 ↔ SKU102_spec\.pdf\. 2 of 4 pictures have no matching document/);
  });
});

// ── 4. {v} = next free version per file name ────────────────────────────────
describe('4 · {v} continues from the highest number, per item', () => {
  let lib = '';
  const prev = process.env.ARS_GENERATED_DIR;
  beforeAll(async () => { lib = await fs.mkdtemp(path.join(os.tmpdir(), 'w10-fid-v-')); process.env.ARS_GENERATED_DIR = lib; });
  afterAll(async () => { if (prev === undefined) delete process.env.ARS_GENERATED_DIR; else process.env.ARS_GENERATED_DIR = prev; await fs.rm(lib, { recursive: true, force: true }); });

  it('names keep {v} through rendering and library cleaning; nextVersion reads the highest', () => {
    expect(renderOutputStem('{name}_restored_v{v}', { name: 'Pelletier scan.png', n: 3 })).toBe('Pelletier-scan_restored_v{v}');
    expect(finalStem('Pelletier scan_restored_v{v}', 'project', 'shop/')).toBe('shop-Pelletier-scan_restored_v{v}');
    expect(finalStem('{v}_x', 'folder', '')).toBe('{v}_x');
    expect(libraryStem('é_{v}')).toBe('e_{v}');
    expect(nextVersion('a_v{v}', ['a_v1.webp', 'a_v7.png', 'a_v3_2.webp', 'b_v9.webp', 'a_v12x.webp'])).toBe(8);
    expect(nextVersion('a_v{v}', [])).toBe(1);
    expect(withVersion('a_v{v}', 4)).toBe('a_v4');
  });

  it('the plan predicts per item from the node\'s saved versions (SKU101 → v4, SKU102 → v1)', () => {
    const products = mk('import', 'imp', { params: { kind: 'pictures' }, variants: ['SKU101', 'SKU102'].map((n) => pic(`${n}.png`, 64, 64)) });
    const g = mk('generate', 'g', { params: { nameTemplate: '{sku}_white_v{v}', instruction: 'x', variantCount: 2 }, variants: [
      variant({ label: 'SKU101_white_v3.webp', meta: { name: 'SKU101_white_v3.webp', generated: true } }),
    ] });
    const plan = generatePlan(g, runInputsFromGraph('g', [products, g], [edge('imp', 'out', 'g', 'pictures')]), {});
    expect(plan.items.map((i) => i.name)).toEqual(['SKU101_white_v4', 'SKU101_white_v5', 'SKU102_white_v1', 'SKU102_white_v2']);
    expect(plan.names).toMatchObject({ first: 'SKU101_white_v4.png', last: 'SKU102_white_v2.png', repeats: 0 }); // R17 OPTIONS (L6/GX-6): unstored format = the new default, PNG
  });

  it('save-output resolves {v} against the folder: v1, then after a v7 on disk → v8; never overwrites', async () => {
    const data = `data:image/png;base64,${(await sharp({ create: { width: 8, height: 8, channels: 3, background: '#c33' } }).png().toBuffer()).toString('base64')}`;
    const a = await saveOutput({ kind: 'image', data, stem: 'shop-SKU101_white_v{v}', format: 'webp', projectId: 'proj-fid' });
    expect(a).toMatchObject({ fileName: 'shop-SKU101_white_v1.webp', version: 1, library: true });
    const b = await saveOutput({ kind: 'image', data, stem: 'shop-SKU101_white_v{v}', format: 'webp' });
    expect(b.fileName).toBe('shop-SKU101_white_v2.webp');
    await fs.writeFile(path.join(lib, 'shop-SKU101_white_v7.png'), 'x');
    const c = await saveOutput({ kind: 'image', data, stem: 'shop-SKU101_white_v{v}', format: 'webp' });
    expect(c.fileName).toBe('shop-SKU101_white_v8.webp');
    const other = await saveOutput({ kind: 'text', text: 'hi', stem: 'shop-SKU102_alt_v{v}', format: 'txt' });
    expect(other.fileName).toBe('shop-SKU102_alt_v1.txt');
    expect(JSON.parse(await fs.readFile(path.join(lib, '.shop-SKU101_white_v1.webp.owner.json'), 'utf8')).projectId).toBe('proj-fid');
  });

  it('a lossless source is saved as lossless WebP (pixels identical)', async () => {
    const raw = await sharp({ create: { width: 32, height: 24, channels: 3, background: '#123456' } })
      .composite([{ input: Buffer.from('<svg width="32" height="24"><circle cx="16" cy="12" r="9" fill="#fe9"/></svg>'), top: 0, left: 0 }]).png().toBuffer();
    const data = `data:image/png;base64,${raw.toString('base64')}`;
    const r = await saveOutput({ kind: 'image', data, stem: 'scan_restored_v{v}', format: 'webp', lossless: true });
    expect(r.lossless).toBe(true);
    const out = await sharp(path.join(lib, r.fileName)).removeAlpha().raw().toBuffer();
    const inn = await sharp(raw).removeAlpha().raw().toBuffer();
    expect(out.equals(inn)).toBe(true);
    const lossy = await saveOutput({ kind: 'image', data, stem: 'scan_lossy', format: 'webp' });
    expect(lossy.lossless).toBeUndefined();
  });
});

// ── 5/6. Sub-folder honesty + names along lineage ───────────────────────────
describe('5/6 · sub-folder label; output names follow lineage to the imported file', () => {
  it('Annotate "Notes" version → the Import file name, in the file name and in the prompt', () => {
    const scan = mk('import', 'scan', { title: 'Pelletier_scan.png', params: { kind: 'picture' }, variants: [pic('Pelletier_scan.png', 1521, 2048)] });
    const ann = mk('annotate', 'notes', { title: 'Annotate', variants: [variant({ label: 'Notes', image: scan.variants[0].image,
      meta: { width: 1521, height: 2048, from: [{ nodeId: 'scan', variantId: scan.variants[0].id, port: 'image' }] },
      layers: [region(1, 'change', [0.1, 0.1, 0.2, 0.2], 'remove the crease')] })] });
    const s = starter('bp-restore-old-photo');
    const fix = { ...s.key('fix'), id: 'fix' } as PipelineNode;
    const nodes = [scan, ann, fix];
    const edges = [edge('scan', 'out', 'notes', 'image'), edge('notes', 'image', 'fix', 'annotated')];
    const plan = generatePlan(fix, runInputsFromGraph('fix', nodes, edges), { graph: { nodes, edges } });
    expect(plan.names.first).toBe('Pelletier_scan_restored_v1.png'); // starter: PNG, {v}
    expect(plan.items[0].prompt).toContain('Pelletier_scan.png (the picture to change');
    expect(plan.items[0].prompt).not.toMatch(/Notes \(the picture/);
    expect(plan.call.imageSize).toBe('2K');
    expect(plan.items[0].lossless).toBe(true);
    // the Annotate version itself now carries the source name + master fields
    expect(annotateCarry({ title: 'Import', meta: { name: 'Pelletier_scan.png', width: 1521, height: 2048, modelUrl: '/generated/m.png', masterFormat: 'png' } }))
      .toEqual({ name: 'Pelletier_scan.png', meta: { name: 'Pelletier_scan.png', width: 1521, height: 2048, modelUrl: '/generated/m.png', masterFormat: 'png' } });
  });

  it('Same / Sub-folder for an import (no folder on disk) names it like the project folder and says so', () => {
    const products = mk('import', 'imp', { params: { kind: 'pictures' }, variants: [pic('SKU101.png', 64, 64)] });
    const g = mk('generate', 'g', { params: { nameTemplate: '{sku}', saveTo: 'subfolder', subfolder: 'shop/', instruction: 'x' } });
    const plan = generatePlan(g, runInputsFromGraph('g', [products, g], [edge('imp', 'out', 'g', 'pictures')]), { project: 'P' });
    expect(plan.items[0].stem).toBe('shop-SKU101');
    expect(plan.warnings.join(' ')).toMatch(/no folder on this machine .* saved to the project folder as shop-…/);
  });
});

// ── 7. Master picture kept; Generate sends it ───────────────────────────────
describe('7 · picture imports keep the original bytes as master; Generate gets it (≤ model max)', () => {
  let lib = '';
  const prev = process.env.ARS_GENERATED_DIR;
  beforeAll(async () => { lib = await fs.mkdtemp(path.join(os.tmpdir(), 'w10-fid-imp-')); process.env.ARS_GENERATED_DIR = lib; });
  afterAll(async () => { if (prev === undefined) delete process.env.ARS_GENERATED_DIR; else process.env.ARS_GENERATED_DIR = prev; await fs.rm(lib, { recursive: true, force: true }); });

  const post = async (name: string, buf: Buffer, master = true) => {
    const req = {
      method: 'POST',
      headers: { host: 'localhost:3010', 'content-length': String(buf.length), 'x-ars-name': encodeURIComponent(name), 'x-ars-project': 'proj-fid', ...(master ? { 'x-ars-master': '1' } : {}) },
      socket: { remoteAddress: '127.0.0.1' },
      async *[Symbol.asyncIterator]() { yield buf; },
    } as unknown as NextApiRequest;
    const out: { status: number; body: any } = { status: 0, body: {} };
    const res = { setHeader: () => res, status(c: number) { out.status = c; return res; }, json(b: any) { out.body = b; return res; } } as unknown as NextApiResponse;
    await handleImportPicture(req, res);
    return out;
  };

  it('a 3120 × 4200 PNG: working copy 1521 × 2048 WebP, master = the same bytes, model copy 3043 × 4096 PNG', async () => {
    const raw = await sharp({ create: { width: 3120, height: 4200, channels: 3, background: '#8a7a66' } }).png().toBuffer();
    const r = await post('Pelletier_scan_1200dpi.png', raw);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ width: 1521, height: 2048, originalWidth: 3120, originalHeight: 4200, masterFormat: 'png', masterBytes: raw.length, modelWidth: 3043, modelHeight: 4096 });
    const master = await fs.readFile(path.join(lib, path.basename(r.body.masterUrl)));
    expect(createHash('sha1').update(master).digest('hex')).toBe(createHash('sha1').update(raw).digest('hex'));
    expect(r.body.masterUrl).toMatch(/-original\.png$/);
    expect(r.body.modelUrl).toMatch(/-model\.png$/);
    expect((await sharp(path.join(lib, path.basename(r.body.modelUrl))).metadata()).format).toBe('png');
    expect(JSON.parse(await fs.readFile(path.join(lib, `.${path.basename(r.body.masterUrl)}.owner.json`), 'utf8')).projectId).toBe('proj-fid');
    // Generate sends the model copy; the card is honest about both
    const meta = pictureVariantMeta({ ...r.body, path: 'scans/Pelletier_scan_1200dpi.png' });
    const v = variant({ image: r.body.url, meta });
    expect(modelSrc(v)).toBe(r.body.modelUrl);
    expect(isLossless(v)).toBe(true);
    const sizes = pictureSizes(meta);
    expect(sizes.line).toBe('3120 × 4200 px · shown 1521 × 2048');
    expect(sizes.detail).toMatch(/PNG 3120 × 4200 px · .* kept unchanged · card copy WebP 1521 × 2048 · .* · AI gets 3043 × 4096/);
    expect(pictureFormats([v])).toBe('1 PNG');
    expect(pictureFormats([{ ...v, label: 'SB01_6p_raging_coal.png', meta: { ...meta, name: 'SB01_6p_raging_coal.png', masterFormat: 'webp' } }])).toBe('1 PNG');
  });

  it('a small JPEG is sent as-is (model url = master); without x-ars-master only the working copy is written', async () => {
    const raw = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#345' } }).jpeg().toBuffer();
    const r = await post('photo.jpg', raw);
    expect(r.body.modelUrl).toBe(r.body.masterUrl);
    expect(r.body.masterUrl).toMatch(/-original\.jpg$/);
    const plain = await post('other.jpg', await sharp({ create: { width: 30, height: 20, channels: 3, background: '#999' } }).jpeg().toBuffer(), false);
    expect(plain.body.masterUrl).toBeUndefined();
    // legacy import (no master) is described honestly
    expect(pictureSizes({ width: 1521, height: 2048, originalWidth: 3120, originalHeight: 4200 }).line).toBe('shown 1521 × 2048 of 3120 × 4200 px');
  });

  it('a picture with drawing marks keeps its working copy (marks are baked on that)', () => {
    const v = variant({ image: '/generated/a.webp', meta: { modelUrl: '/generated/a-model.png' }, layers: [{ id: 'm', kind: 'image', visible: true } as unknown as AssetLayer] });
    expect(modelSrc(v)).toBe('/generated/a.webp');
  });
});

// ── 8. One Explorer row per saved Generate file ─────────────────────────────
describe('8 · the project folder lists every saved Generate output', () => {
  it('two saved runs of one Generate node = two rows (plus one row for the Import node)', () => {
    const nodes = [
      { id: 'imp', title: 'scan.png', variants: [{ id: 'a', label: 'scan.png', image: '/generated/imp-a.webp', createdAt: 1 }] },
      { id: 'gen', title: 'Generate', variants: [
        { id: 'g2', label: 'scan_restored_v2.png', image: '/generated/scan_restored_v2.png', createdAt: 3, meta: { generated: true, name: 'scan_restored_v2.png' } },
        { id: 'g1', label: 'scan_restored_v1.png', image: '/generated/scan_restored_v1.png', createdAt: 2, meta: { generated: true, name: 'scan_restored_v1.png' } },
      ] },
    ];
    const pics = picturesFromNodes(nodes);
    const rows = canvasPictureFiles('/projects/fid', 'proj-fid', 'Fid', pics);
    expect(rows.map((r) => r.name).sort()).toEqual(['imp-a.webp', 'scan_restored_v1.png', 'scan_restored_v2.png'].sort());
    expect(new Set(rows.map((r) => r.path)).size).toBe(3);
  });
});

// ── 9. Whole pictures on Import / Generate cards ────────────────────────────
describe('9 · Import and Generate cards show the whole picture', () => {
  it('the card applies object-fit: contain for import + generate', async () => {
    const src = await fs.readFile(path.join(process.cwd(), 'components/workshop/PipelineNodeCard.tsx'), 'utf8');
    // R18 FACE (N5): the Resize result is drawn whole too (its face picture drives the R17 picture fit).
    expect(src).toMatch(/WHOLE_PICTURE_TYPES = new Set\(\['import', 'generate', 'image-expand'\]\)/);
    expect(src).toMatch(/style=\{WHOLE_PICTURE_TYPES\.has\(node\.type\) \? \{ objectFit: 'contain' \}/);
  });
});
