// R16 lane PERF: plan / key memo (planCache), @tag answers with stable identity (useParentScripts), Explorer scope.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { generatePlan, runInputsFromGraph } from '@/lib/pipeline/generatePlan';
import { memoBatchKey, memoItemKey, planCacheStats, planDeps, planFromGraph, shortIdOf } from '@/lib/pipeline/planCache';
import { shortCardId } from '@/lib/pipeline/nodeDisplay';
import { expandText, missingTagIds } from '@/lib/pipeline/promptTags';
import { parentScriptsOf } from '@/components/workshop/useParentScripts';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

let seq = 0;
const variant = (p: Partial<NodeVariant> = {}): NodeVariant => ({ id: `v${++seq}`, label: `v${seq}`, createdAt: 1, ...p });
const mk = (type: string, id: string, p: Partial<PipelineNode> = {}): PipelineNode => ({
  id, type, stage: 'visual', title: p.title ?? id, slot: 0, status: 'idle', variants: [],
  params: { ...(PIPELINE_NODE_DEFS[type] ? defaultParams(PIPELINE_NODE_DEFS[type]) : {}), ...(p.params ?? {}) }, ...p,
} as PipelineNode);
const edge = (id: string, from: string, fromPort: string, to: string, toPort: string, type = 'text'): PipelineEdge =>
  ({ id, from, fromPort, to, toPort, type }) as PipelineEdge;

/** Prompt → N Generates + Import (k pictures) → each Generate: the audit scene. */
function scene(n: number, k = 3) {
  const pr = mk('prompt', 'p1', { title: 'Background', params: { text: 'a quiet harbour' }, variants: [variant({ text: 'a quiet harbour' })] });
  const im = mk('import', 'imp1', {
    title: 'Products', params: { kind: 'pictures' },
    variants: Array.from({ length: k }, (_, i) => variant({ image: `/generated/imp-${i}.webp`, label: `SKU${i}.png`, meta: { name: `SKU${i}.png` } })),
  });
  const gens = Array.from({ length: n }, (_, i) => mk('generate', `gen${i}`, { title: `Gen ${i}`, params: { instruction: 'x' } }));
  const edges = gens.flatMap((g) => [edge(`ep-${g.id}`, 'p1', 'text', g.id, 'prompt'), edge(`ei-${g.id}`, 'imp1', 'out', g.id, 'pictures', 'image-set')]);
  return { nodes: [pr, im, ...gens], edges, pr, im, gens };
}

const typeIn = (nodes: PipelineNode[], id: string, text: string) => nodes.map((n) => (n.id === id
  ? { ...n, params: { ...n.params, text }, variants: n.variants.map((v, i) => (i === 0 ? { ...v, text } : v)) } : n));

describe('planFromGraph (PERF-02/05)', () => {
  it('equals generatePlan from the graph', () => {
    const { nodes, edges, gens } = scene(2);
    const cached = planFromGraph(gens[0], nodes, edges, { project: 'Shop', hasKey: true });
    const direct = generatePlan(gens[0], runInputsFromGraph(gens[0].id, nodes, edges), { project: 'Shop', hasKey: true, graph: { nodes, edges } });
    expect(JSON.stringify(cached)).toBe(JSON.stringify(direct));
  });

  it('one plan per card per write; a move or a selection-like write re-plans nothing', () => {
    const { nodes, edges, gens } = scene(50);
    const a = gens.map((g) => planFromGraph(g, nodes, edges, { project: 'P' }));
    const before = planCacheStats().plans;
    // 3 surfaces ask in the same write (note, pricing, quote) → 0 new plans.
    for (let r = 0; r < 3; r += 1) gens.forEach((g, i) => expect(planFromGraph(g, nodes, edges, { project: 'P' })).toBe(a[i]));
    // Drag: every node object is new, positions differ, params/variants keep identity.
    const moved = nodes.map((n) => ({ ...n, x: 10 } as PipelineNode));
    moved.filter((n) => n.type === 'generate').forEach((g, i) => expect(planFromGraph(g, moved, edges, { project: 'P' })).toBe(a[i]));
    expect(planCacheStats().plans).toBe(before);
  });

  it('a keystroke in the wired Prompt re-plans each Generate exactly once, with the new words', () => {
    const { nodes, edges, gens } = scene(10);
    gens.forEach((g) => planFromGraph(g, nodes, edges));
    const typed = typeIn(nodes, 'p1', 'a quiet harbour at dawn');
    const before = planCacheStats().plans;
    const plans = gens.map((g) => planFromGraph(g, typed, edges));
    gens.forEach((g) => planFromGraph(g, typed, edges));
    expect(planCacheStats().plans - before).toBe(10);
    expect(plans[0].items[0].prompt).toContain('at dawn');
  });

  it('re-plans when a second-level input changes (a card wired into the Prompt)', () => {
    const { nodes, edges, gens } = scene(1);
    const notes = mk('prompt', 'p0', { title: 'Mood', params: { text: 'misty' }, variants: [variant({ text: 'misty' })] });
    const all = [notes, ...nodes];
    const e2 = [...edges, edge('e-tag', 'p0', 'text', 'p1', 'context')];
    const a = planFromGraph(gens[0], all, e2);
    const deps = planDeps(gens[0], all, e2);
    expect(deps).toContain(notes.variants); // the grand-parent's versions are part of the key
    const b = planFromGraph(gens[0], typeIn(all, 'p0', 'foggy'), e2);
    expect(b).not.toBe(a);
  });

  it('hasKey true and unset share one plan (generatePlan only reads hasKey === false); false is its own entry', () => {
    const { nodes, edges, gens } = scene(1);
    const ins = runInputsFromGraph(gens[0].id, nodes, edges);
    const graph = { nodes, edges };
    // The pin: if generatePlan ever reads hasKey: true, this fails and planCache must key on it again.
    expect(JSON.stringify(generatePlan(gens[0], ins, { hasKey: true, graph }))).toBe(JSON.stringify(generatePlan(gens[0], ins, { graph })));
    const a = planFromGraph(gens[0], nodes, edges, { hasKey: true });
    expect(planFromGraph(gens[0], nodes, edges)).toBe(a);
    const noKey = planFromGraph(gens[0], nodes, edges, { hasKey: false });
    expect(noKey).not.toBe(a);
    expect(noKey.blockers.length).toBeGreaterThan(a.blockers.length);
    expect(planFromGraph(gens[0], nodes.filter((n) => n.id !== 'imp1'), edges, { hasKey: true })).not.toBe(a);
    expect(planFromGraph(gens[0], nodes.filter((n) => n.id !== 'imp1'), edges, { hasKey: true })).not.toBe(a);
  });
});

describe('key memo (PERF-02)', () => {
  it('memoBatchKey computes once per (plan, scope, params identity)', () => {
    const { nodes, edges, gens } = scene(1);
    const plan = planFromGraph(gens[0], nodes, edges);
    let n = 0;
    const f = () => { n += 1; return `k${n}`; };
    const params = gens[0].params;
    expect(memoBatchKey(plan, 'all', params, f)).toBe('k1');
    expect(memoBatchKey(plan, 'all', params, f)).toBe('k1');
    expect(memoBatchKey(plan, 'first', params, f)).toBe('k2');
    expect(memoBatchKey(plan, 'all', { ...params }, f)).toBe('k3');
    const item = plan.items[0];
    expect(memoItemKey(item, () => 'i1')).toBe('i1');
    expect(memoItemKey(item, () => 'i2')).toBe('i1');
  });
});

describe('shortIdOf (PERF-04)', () => {
  it('same answers as shortCardId; one map per id set', () => {
    const nodes = ['ebe7a1', 'ebe7b2', 'ab12cd', 'x'].map((id) => mk('prompt', id));
    for (const n of nodes) expect(shortIdOf(n.id, nodes)).toBe(shortCardId(n.id, nodes.map((m) => m.id)));
    const moved = nodes.map((n) => ({ ...n }));
    expect(shortIdOf('ebe7a1', moved)).toBe('#EBE7A');
  });
});

describe('parentScriptsOf (PERF-01)', () => {
  const tagged = () => {
    const a = mk('prompt', 'pa', { title: 'Mood', params: { text: 'misty' }, variants: [variant({ text: 'misty' })] });
    const b = mk('prompt', 'pb', { title: 'Shot', params: { text: 'harbour @{script:pa} @{script:gone}' }, variants: [variant({ text: 'harbour @{script:pa} @{script:gone}' })] });
    const g = mk('generate', 'g1');
    return { nodes: [a, b, g], edges: [edge('t1', 'pa', 'text', 'pb', 'context'), edge('t2', 'pb', 'text', 'g1', 'prompt')] };
  };

  it('same words as the old expansion (expandText / missingTagIds)', () => {
    const { nodes, edges } = tagged();
    const r = parentScriptsOf('pb', nodes, edges);
    expect(r.expandedText).toBe(expandText(r.rawText, nodes, 'pb').text);
    expect(r.missingIds).toEqual(missingTagIds(r.rawText, nodes));
    expect(r.missingIds).toEqual(['gone']);
    expect(r.parents.map((p) => [p.nodeId, p.text])).toEqual([['pa', 'misty']]);
  });

  it('keeps its identity across writes that do not change it; changes for the typed card only', () => {
    const { nodes, edges } = tagged();
    const gen0 = parentScriptsOf('g1', nodes, edges);
    const pa0 = parentScriptsOf('pa', nodes, edges);
    const pb0 = parentScriptsOf('pb', nodes, edges);
    const moved = nodes.map((n) => ({ ...n }));
    expect(parentScriptsOf('g1', moved, edges)).toBe(gen0);
    expect(parentScriptsOf('pb', moved, edges)).toBe(pb0);
    const typed = typeIn(moved, 'pa', 'foggy');
    expect(parentScriptsOf('g1', typed, edges)).toBe(gen0);
    expect(parentScriptsOf('pa', typed, edges)).not.toBe(pa0);
    const pb1 = parentScriptsOf('pb', typed, edges); // its tag parent's words changed
    expect(pb1).not.toBe(pb0);
    expect(pb1.expandedText).toContain('foggy');
  });
});

describe('render scope source gates (PERF-01/03)', () => {
  const src = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');
  it('useParentScripts never subscribes to the whole nodes/edges', () => {
    expect(src('components/workshop/useParentScripts.ts')).not.toMatch(/usePipelineStore\(\(s\) => s\.(nodes|edges)\)/);
  });
  it('ExplorerPanel subscribes to pictures, not to the whole nodes; rows are memoised', () => {
    const s = src('components/layout/ExplorerPanel.tsx');
    expect(s).not.toMatch(/usePipelineStore\(\(s\) => s\.nodes\)/);
    expect(s).toMatch(/const FileTreeItemWrapper = React\.memo\(/);
    expect(s).toMatch(/const filteredNodes = useMemo\(/);
  });
});
