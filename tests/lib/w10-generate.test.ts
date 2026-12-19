// W10 lane `generate` — generatePlan (pure) + the runner with a mocked fetch + the Run-all spending guard.
// No network: every call goes to a fake fetch that records it.
import { beforeEach, describe, expect, it } from 'vitest';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import {
  combinations, generatePlan, listsOf, lockedSeed, pictureUse, pictureUseText, regionInstructions, runInputsFromGraph, runUsd,
  type GeneratePlan,
} from '@/lib/pipeline/generatePlan';
import { renderOutputStem, skuOf, finalStem } from '@/lib/files/outputName';
import {
  approveGenerateRun, clampAlt, clearGenerateApprovals, needsConfirm, parseJsonReply, runGenerate, scopeUsd, type GenerateDeps,
} from '@/lib/pipeline/runners/generate';
import { runnerFor, runnerOptions, type RunContext, type RunInput } from '@/lib/pipeline/runners';
import type { AssetLayer, NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
let seq = 0;
const variant = (p: Partial<NodeVariant> = {}): NodeVariant => ({ id: `v${++seq}`, label: `v${seq}`, createdAt: 1, ...p });
const mk = (type: string, id: string, p: Partial<PipelineNode> = {}): PipelineNode => ({
  id, type, stage: 'visual', title: p.title ?? id, slot: 0, status: 'idle', variants: [], params: { ...(PIPELINE_NODE_DEFS[type] ? defaultParams(PIPELINE_NODE_DEFS[type]) : {}), ...(p.params ?? {}) }, ...p,
} as PipelineNode);
const gen = (params: Record<string, unknown> = {}) => mk('generate', 'gen1', { title: 'Shop pack', params });

let eid = 0;
const wire = (from: PipelineNode, fromPort: string, toPort: string, all = false): RunInput => {
  const edge: PipelineEdge = { id: `e${++eid}`, from: from.id, fromPort, to: 'gen1', toPort, type: 'image' } as PipelineEdge;
  const v = from.variants[0];
  return { edge, port: toPort, type: 'image', source: from, variant: v, variants: all ? from.variants : v ? [v] : [] };
};

/** A folder Import of N product pictures (SKU101.png …). */
const importOf = (n: number, id = 'imp1') => mk('import', id, {
  title: 'Products', params: { kind: 'pictures' },
  variants: Array.from({ length: n }, (_, i) => variant({ image: `/generated/imp-${i}.webp`, label: `SKU10${i + 1}_front.png`, meta: { name: `SKU10${i + 1}_front.png` } })),
});
const promptOf = (text: string, lists?: Record<string, string[]>, negative?: string) => mk('prompt', 'p1', {
  title: 'Background', variants: [variant({ text, meta: { ...(lists ? { lists } : {}), ...(negative ? { negative } : {}) } })],
});

describe('generatePlan — batch = sets × list values × count', () => {
  it('40 pictures × 5 backgrounds × 1 = 200 runs, names {sku}_{bg}, {bg} filled per run', () => {
    const imp = importOf(40);
    const p = promptOf('Same product on a {bg} background, soft studio light.', { bg: ['white', 'marble', 'oak', 'linen', 'slate'] }, 'changing the label');
    const node = gen({ nameTemplate: '{sku}_{bg}', instruction: '' });
    const plan = generatePlan(node, [wire(p, 'text', 'prompt'), wire(imp, 'out', 'pictures', true)], { project: 'Shop' });
    expect(plan.counts).toEqual({ sets: 40, lists: 5, count: 1, runs: 200 });
    expect(plan.formula).toBe('40 × 5 × 1 = 200 runs');
    expect(plan.items).toHaveLength(200);
    expect(plan.names.first).toBe('SKU101_white.png'); // R17 OPTIONS (L6/GX-6): unstored format = the new default, PNG
    expect(plan.names.last).toBe('SKU1040_slate.png');
    expect(plan.items[1].prompt).toContain('on a marble background');
    expect(plan.items[0].prompt).toContain('Avoid: changing the label.');
    expect(plan.items[0].pictures[0]).toMatchObject({ role: 'subject', label: 'SKU101_front.png', src: '/generated/imp-0.webp' });
    expect(plan.items[5].pictures[0].label).toBe('SKU102_front.png');
    expect(plan.call).toMatchObject({ route: 'generate', kind: 'image-edit', model: 'gemini-3.1-flash-image' });
    expect(plan.usdTotal).toBeCloseTo(plan.usdPerRun * 200, 6);
    expect(plan.ok).toBe(true);
  });

  // R16 H5 (DIG-01/STR-06): no Generate model takes a seed — stored seed / seed lock are ignored, never planned or sent.
  it('count multiplies; stored seed values are ignored (no fake option)', () => {
    const p = promptOf('a red kite');
    const locked = generatePlan(gen({ variantCount: 3, seedLock: true }), [wire(p, 'text', 'prompt')]);
    expect(locked.formula).toBe('1 × 1 × 3 = 3 runs');
    expect(locked.items.map((i) => i.seed)).toEqual([undefined, undefined, undefined]);
    expect(lockedSeed('gen1')).toBeGreaterThan(0);
    const stepped = generatePlan(gen({ variantCount: 3, seed: 10 }), [wire(p, 'text', 'prompt')]);
    expect(stepped.items.map((i) => i.seed)).toEqual([undefined, undefined, undefined]);
    const random = generatePlan(gen({ variantCount: 2 }), [wire(p, 'text', 'prompt')]);
    expect(random.items.map((i) => i.seed)).toEqual([undefined, undefined]);
    expect(random.call.kind).toBe('image'); // no picture → text → picture
  });

  it('lists: meta.lists or params.lists ("a | b"), combinations in order', () => {
    const p = mk('prompt', 'p9', { params: { lists: { bg: 'white | oak', angle: ['front', 'back'] } }, variants: [variant({ text: '{bg} {angle}' })] });
    expect(listsOf({ source: p, variant: p.variants[0] })).toEqual({ bg: ['white', 'oak'], angle: ['front', 'back'] });
    expect(combinations({ bg: ['w', 'o'], a: ['f', 'b'] })).toEqual([{ bg: 'w', a: 'f' }, { bg: 'w', a: 'b' }, { bg: 'o', a: 'f' }, { bg: 'o', a: 'b' }]);
  });

  // R16 H1: Nano Banana 3 makes pictures from words too (was: "needs a picture").
  it('Nano Banana 3 runs from words alone and edits a wired Subject', () => {
    const p = promptOf('a lighthouse at dawn');
    const nb3 = generatePlan(gen({ model: 'nb3' }), [wire(p, 'text', 'prompt')]);
    expect(nb3.ok).toBe(true);
    expect(nb3.items[0].editsBase).toBe(false);
    expect(nb3.call).toMatchObject({ route: 'nb3', kind: 'edit' });
    const nb3pic = generatePlan(gen({ model: 'nb3' }), [wire(p, 'text', 'prompt'), wire(importOf(1), 'out', 'pictures', true)]);
    expect(nb3pic.ok).toBe(true);
    expect(nb3pic.call).toMatchObject({ route: 'nb3', kind: 'edit', model: 'gemini-nano-banana-3' });
  });

  it('wired-but-empty inputs block with a message naming the port and the node', () => {
    const emptySketch = mk('sketch', 's1', { title: 'Pose sketch' });
    const emptyPrompt = mk('prompt', 'p2', { title: 'Shot text' });
    const plan = generatePlan(gen({ instruction: 'a hero shot' }), [wire(emptySketch, 'sketch', 'sketch'), wire(emptyPrompt, 'text', 'prompt')]);
    expect(plan.ok).toBe(false);
    expect(plan.blockers.join('\n')).toContain('Sketch: “Pose sketch” is wired but empty');
    expect(plan.blockers.join('\n')).toContain('Prompt: “Shot text” is wired but empty');
  });

  it('no key → blocker; nothing to make → blocker; folder save without folder → blocker', () => {
    expect(generatePlan(gen({ instruction: 'x' }), [], { hasKey: false }).blockers.join()).toMatch(/API key/);
    expect(generatePlan(gen({}), []).blockers.join()).toMatch(/Nothing to make/);
    expect(generatePlan(gen({ instruction: 'x', saveTo: 'folder' }), []).blockers.join()).toMatch(/choose a folder/);
  });

  it('roles: subject batches, reference/style/location attach every picture with its role', () => {
    const imp = importOf(3);
    const look = importOf(2, 'look');
    look.title = 'Look';
    const node = gen({ instruction: 'catalogue shot', roles: { look: 'style' } });
    const plan = generatePlan(node, [wire(imp, 'out', 'pictures', true), wire(look, 'out', 'pictures', true)]);
    expect(plan.counts.sets).toBe(3);
    expect(plan.items[0].pictures.map((p) => p.role)).toEqual(['subject', 'style', 'style']);
    expect(plan.items[0].prompt).toMatch(/Pictures attached, in order: 1\) SKU101_front\.png \(subject — keep its identity/);
    expect(plan.items[0].prompt).toContain('style reference — borrow the look');
    // Two subject sets: the second is NOT a batch → "uses 1 of N" warning.
    const twoSubjects = generatePlan(gen({ instruction: 'x', roles: { look: 'subject' } }), [wire(imp, 'out', 'pictures', true), wire(look, 'out', 'pictures', true)]);
    expect(twoSubjects.warnings.join()).toMatch(/uses 1 of 2 pictures/);
  });

  it('annotate regions → numbered instructions, outside kept; Nano Banana 3 gets a hard mask', () => {
    const layers: AssetLayer[] = [
      { id: 'r1', name: '1', kind: 'mask', visible: true, locked: false, opacity: 1, blendMode: 'normal', x: 0.1, y: 0.2, w: 0.3, h: 0.3, createdAt: 0, updatedAt: 0, prompt: 'make her cry', region: { n: 1, kind: 'change', strength: 1, shape: 'box' } },
      { id: 'r2', name: '2', kind: 'mask', visible: true, locked: false, opacity: 1, blendMode: 'normal', x: 0.6, y: 0, w: 0.4, h: 0.2, createdAt: 0, updatedAt: 0, region: { n: 2, kind: 'keep' } },
      { id: 'r3', name: '3', kind: 'mask', visible: true, locked: false, opacity: 1, blendMode: 'normal', x: 0.5, y: 0.5, w: 0.2, h: 0.2, createdAt: 0, updatedAt: 0, prompt: 'the cat', region: { n: 3, kind: 'move', target: { x: 0.1, y: 0.7, w: 0.1, h: 0.1 } } },
    ];
    const r = regionInstructions(layers);
    expect(r.lines[0]).toBe('Region 1 (10–40% across, 20–50% down): make her cry.');
    expect(r.lines[1]).toMatch(/^Region 2 .*keep exactly as it is/);
    expect(r.lines[2]).toMatch(/^Region 3 .*move and scale what is there into the box 10–20% across, 70–80% down — the cat/);
    const ann = mk('annotate', 'a1', { title: 'Panel 12', variants: [variant({ image: PNG, layers })] });
    const plan = generatePlan(gen({ model: 'nb3' }), [wire(ann, 'image', 'annotated')]);
    expect(plan.ok).toBe(true);
    expect(plan.call.masked).toBe(true);
    expect(plan.items[0].prompt).toContain('Everything outside the numbered regions stays exactly as it is.');
    expect(plan.items[0].pictures[0]).toMatchObject({ role: 'notes', src: PNG });
    expect(plan.items[0].pictures[0].layers).toHaveLength(3); // notes ride as layers, never pixels
  });

  it('sketch, characters, documents and style text all reach the prompt', () => {
    const sk = mk('sketch', 's1', { title: 'Pose', variants: [variant({ image: PNG })] });
    const ch = mk('character-profile', 'c1', { title: 'Nia', variants: [variant({ text: 'Nia, 30, red scarf', image: PNG })] });
    const doc = mk('import', 'd1', { title: 'SKU101_spec.txt', params: { kind: 'document' }, variants: [variant({ text: 'Material: oak. 40 cm.' })] });
    const plan = generatePlan(gen({ instruction: 'Nia at the window', sketchStrength: 0.9 }), [wire(sk, 'sketch', 'sketch'), wire(ch, 'character', 'characters'), wire(doc, 'out', 'documents')]);
    const pr = plan.items[0].prompt;
    expect(pr).toContain('Characters: Nia, 30, red scarf.');
    expect(pr).toContain('composition sketch — follow its composition, framing and poses closely; do not copy its lines as ink');
    expect(pr).toContain('character — keep this face, hair and costume');
    expect(plan.items[0].pictures.map((p) => p.role)).toEqual(['sketch', 'character']);
    const text = generatePlan(gen({ mode: 'text', textPreset: 'product', textFormat: 'json' }), [wire(doc, 'out', 'documents')]);
    expect(text.items[0].prompt).toContain('Material: oak. 40 cm.');
    expect(text.items[0].prompt).toContain('Reply with ONLY a JSON object with exactly these keys: title, description.');
    expect(text.items[0].ext).toBe('json');
    expect(text.call).toMatchObject({ route: 'generate', kind: 'text', model: 'gemini-3.8-flash' });
  });

  it('text presets: alt text ≤125 + JSON fields from the user', () => {
    const imp = importOf(2);
    const alt = generatePlan(gen({ mode: 'text', textPreset: 'alt' }), [wire(imp, 'out', 'pictures', true)]);
    expect(alt.items[0].prompt).toMatch(/at most 125 characters/);
    expect(alt.formula).toBe('2 × 1 × 1 = 2 runs');
    expect(alt.names.first).toMatch(/\.txt$/);
    const js = generatePlan(gen({ mode: 'text', textPreset: 'defects', textFormat: 'json', jsonFields: 'defects, where, severity' }), [wire(imp, 'out', 'pictures', true)]);
    expect(js.jsonFields).toEqual(['defects', 'where', 'severity']);
    expect(clampAlt('x'.repeat(10) + ' ' + 'word '.repeat(40)).length).toBeLessThanOrEqual(125);
    expect(parseJsonReply('```json\n{"a":1}\n```')).toBe('{\n  "a": 1\n}');
    expect(parseJsonReply('no json here')).toBeNull();
  });

  it('price = per-run estimate × runs (Nano Banana 2 1K ≈ $0.07, 2K/4K and Nano Banana 3 cost more)', () => {
    const nb2 = runUsd({ route: 'generate', kind: 'image', model: 'gemini-3.1-flash-image', imageSize: '1K', masked: false }, 200, 0);
    expect(nb2).toBeGreaterThan(0.06);
    expect(nb2).toBeLessThan(0.08);
    expect(runUsd({ route: 'generate', kind: 'image', model: '', imageSize: '2K', masked: false }, 200, 0)).toBeGreaterThan(nb2);
    expect(runUsd({ route: 'nb3', kind: 'edit', model: '', imageSize: '1K', masked: true }, 200, 1))
      .toBeGreaterThan(runUsd({ route: 'nb3', kind: 'edit', model: '', imageSize: '1K', masked: false }, 200, 1));
    expect(runUsd({ route: 'generate', kind: 'text', model: '', masked: false }, 400, 1)).toBeLessThan(0.01);
  });
});

describe('file names', () => {
  it('tokens {project} {node} {name} {n} {var} {date} {sku} + list names; library names are ASCII', () => {
    const now = new Date(2026, 11, 9, 10, 0, 0);
    expect(renderOutputStem('{project}_{node}_{n}', { project: 'Ep 04', node: 'Key Visual', n: 3, now })).toBe('Ep-04_key-visual_3');
    expect(renderOutputStem('{sku}_{bg}_{date}', { name: 'SKU101_back.png', n: 1, vars: { bg: 'white marble' }, now })).toBe('SKU101_white-marble_20261209');
    expect(renderOutputStem('{name}_{var}', { name: 'IMG_1.jpg', n: 1, vars: {} })).toBe('IMG_1');
    expect(skuOf('SKU101_back.png')).toBe('SKU101');
    expect(finalStem('Café_1', 'project', 'shop/')).toBe('shop-Cafe_1');
    expect(finalStem('Café_1', 'folder', 'shop/')).toBe('Café_1');
  });
});

describe('graph helpers', () => {
  it('runInputsFromGraph: import sends every version; others the front one', () => {
    const imp = importOf(4);
    const g = gen({});
    const edges = [{ id: 'e1', from: imp.id, fromPort: 'out', to: g.id, toPort: 'pictures', type: 'image-set' }] as PipelineEdge[];
    const ins = runInputsFromGraph(g.id, [imp, g], edges);
    expect(ins[0].variants).toHaveLength(4);
    expect(generatePlan(g, ins, {}).counts.sets).toBe(4);
  });

  it('pictureUse: an Edit node fed 4 pictures says "Uses 1 of 4"; with outputAll it runs each', () => {
    const imp = importOf(4);
    const edit = mk('nb3-cutout', 'cut1');
    const edges = [{ id: 'e1', from: imp.id, fromPort: 'out', to: edit.id, toPort: 'image', type: 'image' }] as PipelineEdge[];
    const one = pictureUse(edit.id, [imp, edit], edges)!;
    expect(pictureUseText(one)).toBe('Uses 1 of 4 pictures');
    const all = pictureUse(edit.id, [{ ...imp, outputAll: true }, edit], edges)!;
    expect(pictureUseText(all)).toBe('Runs once per picture · 4 runs');
    expect(pictureUse(edit.id, [importOf(1), edit], edges)).toBeNull();
  });
});

// ── Runner ───────────────────────────────────────────────────────────────────

interface Call { url: string; body: any }
function fakeFetch(calls: Call[], opts: { failGenerate?: number } = {}) {
  return (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ url, body });
    const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data }) as Response;
    if (url === '/api/pipeline/generate') {
      if (opts.failGenerate && calls.filter((c) => c.url === url).length === opts.failGenerate) return { ok: false, status: 429, json: async () => ({ error: 'Quota exceeded' }) } as Response;
      return ok(body.kind === 'text' ? { text: '{"title":"Oak stool","description":"Solid oak."}', model: 'gemini-3.8-flash' } : { dataUrl: PNG, model: 'gemini-3.1-flash-image' });
    }
    if (url === '/api/nb3/run') return ok({ images: [{ url: '/generated/nb3-abc-edit-0.webp' }], model: 'gemini-nano-banana-3' });
    if (url === '/api/pipeline/save-output') {
      const ext = body.kind === 'text' ? body.format : body.format;
      return ok({ fileName: `${body.stem}.${ext}`, outputPath: `/lib/${body.stem}.${ext}`, folder: '/lib', url: `/generated/${body.stem}.${ext}`, width: 8, height: 8 });
    }
    return { ok: false, status: 404, json: async () => ({ error: 'nope' }) } as Response;
  }) as unknown as typeof fetch;
}

function ctxFor(node: PipelineNode, inputs: RunInput[], versions: any[], apiKey = 'test-key'): RunContext {
  return {
    node, apiKey, pictures: [], texts: {}, inputs, progress: () => {}, stopped: () => false, warn: () => {},
    addVersion: (v) => { versions.push(v); return { id: `nv${versions.length}`, createdAt: 0, ...v, label: v.label ?? '' } as NodeVariant; },
  };
}
const deps = (calls: Call[], opts?: { failGenerate?: number }): GenerateDeps => ({
  fetch: fakeFetch(calls, opts), toDataUrl: async (src) => (src.startsWith('data:') ? src : PNG), project: () => ({ id: 'proj-1', name: 'Shop' }),
});

describe('runner — ownsBatch, saves every run with its name, guarded spending', () => {
  beforeEach(() => clearGenerateApprovals());

  it('is registered with ownsBatch', () => {
    expect(runnerFor('generate')).toBeTypeOf('function');
    expect(runnerOptions('generate').ownsBatch).toBe(true);
    expect(PIPELINE_NODE_DEFS.generate.execution).toBe('banana-image');
  });

  it('3 pictures × 2 backgrounds = 6 calls, 6 saves with {sku}_{bg}, 6 versions with lineage', async () => {
    const calls: Call[] = [];
    const versions: any[] = [];
    const node = gen({ nameTemplate: '{sku}_{bg}', format: 'png' });
    const inputs = [wire(promptOf('on {bg}', { bg: ['white', 'oak'] }), 'text', 'prompt'), wire(importOf(3), 'out', 'pictures', true)];
    approveGenerateRun('gen1', 'all', 1);
    await runGenerate(ctxFor(node, inputs, versions), deps(calls));
    const genCalls = calls.filter((c) => c.url === '/api/pipeline/generate');
    const saves = calls.filter((c) => c.url === '/api/pipeline/save-output');
    expect(genCalls).toHaveLength(6);
    expect(genCalls[0].body).toMatchObject({ kind: 'image-edit', model: 'gemini-3.1-flash-image', apiKey: 'test-key', imageSize: '1K' });
    expect(genCalls[1].body.prompt).toContain('on oak');
    expect(saves.map((s) => s.body.stem)).toEqual(['SKU101_white', 'SKU101_oak', 'SKU102_white', 'SKU102_oak', 'SKU103_white', 'SKU103_oak']);
    expect(saves[0].body).toMatchObject({ kind: 'image', data: PNG, format: 'png', saveTo: 'project', projectId: 'proj-1' });
    expect(versions).toHaveLength(6);
    expect(versions[0].label).toBe('SKU101_white.png');
    expect(versions[0].meta).toMatchObject({ outputPath: '/lib/SKU101_white.png', vars: { bg: 'white' }, model: 'gemini-3.1-flash-image' });
    expect(versions[0].from[0]).toMatchObject({ nodeId: 'imp1', port: 'pictures' });
  });

  it('"Run first item" runs exactly one call', async () => {
    const calls: Call[] = [];
    const versions: any[] = [];
    approveGenerateRun('gen1', 'first', 0.07);
    await runGenerate(ctxFor(gen({}), [wire(importOf(5), 'out', 'pictures', true)], versions), deps(calls));
    expect(calls.filter((c) => c.url === '/api/pipeline/generate')).toHaveLength(1);
    expect(versions).toHaveLength(1);
  });

  it('Run all without the panel confirm: refuses above the limit, sends NOTHING', async () => {
    const calls: Call[] = [];
    const node = gen({ instruction: 'x' }); // 40 × $0.07 ≈ $2.70 > $1
    await expect(runGenerate(ctxFor(node, [wire(importOf(40), 'out', 'pictures', true)], []), deps(calls)))
      .rejects.toThrow(/Not run: 40 × 1 × 1 = 40 runs ≈ \$.* is over your \$1\.00 limit.*nothing was sent or spent/);
    expect(calls).toHaveLength(0);
  });

  it('Run all without confirm under the limit runs (same rule as the panel)', async () => {
    const calls: Call[] = [];
    await runGenerate(ctxFor(gen({ instruction: 'a kite' }), [], []), deps(calls));
    expect(calls.filter((c) => c.url === '/api/pipeline/generate')).toHaveLength(1);
  });

  it('an approval covers only what was confirmed: a grown batch is refused', async () => {
    const calls: Call[] = [];
    approveGenerateRun('gen1', 'all', 0.07 * 3);
    await expect(runGenerate(ctxFor(gen({}), [wire(importOf(40), 'out', 'pictures', true)], []), deps(calls))).rejects.toThrow(/batch grew/);
    expect(calls).toHaveLength(0);
  });

  it('blockers stop before any call (wired-but-empty)', async () => {
    const calls: Call[] = [];
    approveGenerateRun('gen1', 'all', 5);
    await expect(runGenerate(ctxFor(gen({ instruction: 'x' }), [wire(mk('sketch', 's1', { title: 'Pose' }), 'sketch', 'sketch')], []), deps(calls)))
      .rejects.toThrow(/Sketch: “Pose” is wired but empty/);
    expect(calls).toHaveLength(0);
  });

  it('a quota error stops the batch (no 200 failing calls) and reports partial success', async () => {
    const calls: Call[] = [];
    const warns: string[] = [];
    approveGenerateRun('gen1', 'all', 1);
    const ctx = ctxFor(gen({}), [wire(importOf(5), 'out', 'pictures', true)], []);
    ctx.warn = (m) => warns.push(m);
    await runGenerate(ctx, deps(calls, { failGenerate: 3 }));
    expect(calls.filter((c) => c.url === '/api/pipeline/generate')).toHaveLength(3);
    expect(warns[0]).toMatch(/^2 of 5 saved · Run 3 \(SKU103_front\.png\): Quota exceeded/);
  });

  it('text mode: JSON reply pretty-printed and saved as .json text', async () => {
    const calls: Call[] = [];
    const versions: any[] = [];
    await runGenerate(ctxFor(gen({ mode: 'text', textPreset: 'product', textFormat: 'json' }), [wire(importOf(1), 'out', 'pictures', true)], versions), deps(calls));
    const save = calls.find((c) => c.url === '/api/pipeline/save-output')!;
    expect(save.body).toMatchObject({ kind: 'text', format: 'json' });
    expect(JSON.parse(save.body.text)).toEqual({ title: 'Oak stool', description: 'Solid oak.' });
    expect(versions[0].text).toContain('"title": "Oak stool"');
    expect(versions[0].image).toBeUndefined();
  });

  it('Nano Banana 3: /api/nb3/run edit with refs, the library result is copied under the new name', async () => {
    const calls: Call[] = [];
    const look = mk('import', 'look', { title: 'Look', params: { kind: 'picture' }, variants: [variant({ image: PNG })] });
    await runGenerate(ctxFor(gen({ model: 'nb3', instruction: 'relight', roles: { look: 'style' } }), [wire(importOf(1), 'out', 'pictures', true), wire(look, 'out', 'pictures', true)], []), deps(calls));
    const nb3 = calls.find((c) => c.url === '/api/nb3/run')!;
    expect(nb3.body.op).toMatchObject({ kind: 'edit', size: '1K', thinking: 'minimal' });
    expect(nb3.body.refs).toHaveLength(1);
    const save = calls.find((c) => c.url === '/api/pipeline/save-output')!;
    expect(save.body.url).toBe('/generated/nb3-abc-edit-0.webp');
  });

  it('needsConfirm / scopeUsd follow confirmAbove', () => {
    const plan: GeneratePlan = generatePlan(gen({ confirmAbove: 0.5 }), [wire(importOf(10), 'out', 'pictures', true)]);
    expect(needsConfirm(plan, 'first', { confirmAbove: 0.5 })).toBe(false);
    expect(needsConfirm(plan, 'all', { confirmAbove: 0.5 })).toBe(true);
    expect(scopeUsd(plan, 'all')).toBeCloseTo(plan.usdTotal, 9);
  });
});
