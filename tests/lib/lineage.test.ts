import { describe, expect, it } from 'vitest';
import type { NodeVariant, PipelineEdge, PipelineNode } from '../../types/pipeline';
import { linkedAssets, metaFromOf, versionLabel, viaText } from '../../lib/pipeline/lineage';

const v = (id: string, extra: Partial<NodeVariant> = {}): NodeVariant => ({ id, label: id, createdAt: 1, ...extra });
const n = (id: string, variants: NodeVariant[] = [], extra: Partial<PipelineNode> = {}): PipelineNode => ({
  id, type: 'image-gen', stage: 'visuals' as PipelineNode['stage'], title: id.toUpperCase(), slot: 0, params: {},
  status: 'idle' as PipelineNode['status'], variants, ...extra,
});
const e = (id: string, from: string, to: string, toPort = 'image', fromPort = 'image'): PipelineEdge => ({
  id, from, fromPort, to, toPort, type: 'image' as PipelineEdge['type'],
});

describe('linkedAssets — wires both ways', () => {
  const parent = n('imp', [v('p1')]);
  const a = n('resize');
  const b = n('edit');
  const edges = [e('e1', 'imp', 'resize'), e('e2', 'imp', 'edit', 'base')];

  it('parent with 2 outgoing wires lists both under Used by', () => {
    const r = linkedAssets('imp', [parent, a, b], edges);
    expect(r.usedBy.map((x) => x.nodeId)).toEqual(['resize', 'edit']);
    expect(r.usedBy.every((x) => x.via.includes('edge') && x.edgeId)).toBe(true);
    expect(r.madeFrom).toEqual([]);
  });

  it('child lists the parent under Made from, pointing at its active version', () => {
    const r = linkedAssets('resize', [parent, a, b], edges);
    expect(r.madeFrom).toHaveLength(1);
    expect(r.madeFrom[0]).toMatchObject({ nodeId: 'imp', variantId: 'p1', port: 'image', via: ['edge'], edgeId: 'e1' });
    expect(r.usedBy).toEqual([]);
  });
});

describe('linkedAssets — meta.from survives wire deletion', () => {
  const parent = n('imp', [v('p2'), v('p1')], { activeVariantId: 'p2' });
  const child = n('gen', [v('c1', { meta: { from: [{ nodeId: 'imp', variantId: 'p1', port: 'image' }] } })]);

  it('no wire: child still says Made from imp v-p1, parent still says Used by gen', () => {
    const r = linkedAssets('gen', [parent, child], []);
    expect(r.madeFrom).toEqual([{ nodeId: 'imp', variantId: 'p1', port: 'image', via: ['meta'] }]);
    const up = linkedAssets('imp', [parent, child], []);
    expect(up.usedBy).toEqual([{ nodeId: 'gen', variantId: 'c1', port: 'image', ownVariantId: 'p1', via: ['meta'] }]);
  });

  it('wire + meta on the same port merge into one row; meta keeps the exact version', () => {
    const r = linkedAssets('gen', [parent, child], [e('e1', 'imp', 'gen')]);
    expect(r.madeFrom).toHaveLength(1);
    expect(r.madeFrom[0]).toMatchObject({ nodeId: 'imp', variantId: 'p1', via: ['meta', 'edge'], edgeId: 'e1' });
    const up = linkedAssets('imp', [parent, child], [e('e1', 'imp', 'gen')]);
    expect(up.usedBy).toHaveLength(1);
    expect(up.usedBy[0].via).toEqual(['edge', 'meta']);
  });

  it('a port-less meta ref (NB3 stamp) merges with the wire instead of duplicating', () => {
    const c = n('gen', [v('c1', { meta: { from: [{ nodeId: 'imp', variantId: 'p1' }] } })]);
    const r = linkedAssets('gen', [parent, c], [e('e1', 'imp', 'gen')]);
    expect(r.madeFrom).toHaveLength(1);
  });

  it('two wires from one node into two ports stay two rows', () => {
    const r = linkedAssets('gen', [parent, n('gen')], [e('e1', 'imp', 'gen', 'image'), e('e2', 'imp', 'gen', 'refs')]);
    expect(r.madeFrom.map((x) => x.port)).toEqual(['image', 'refs']);
  });

  it('evicted parent version and deleted parent node are flagged, not raw ids', () => {
    const c = n('gen', [v('c1', { meta: { from: [{ nodeId: 'imp', variantId: 'gone' }, { nodeId: 'deleted', variantId: 'x' }] } })]);
    const r = linkedAssets('gen', [parent, c], []);
    expect(r.madeFrom[0]).toMatchObject({ nodeId: 'imp', variantMissing: true });
    expect(r.madeFrom[1]).toMatchObject({ nodeId: 'deleted', nodeMissing: true });
    expect(versionLabel(parent, 'gone')).toBe('removed version');
  });

  it('reads the asked version, not only the active one', () => {
    const c = n('gen', [v('c2'), v('c1', { meta: { from: [{ nodeId: 'imp', variantId: 'p1' }] } })], { activeVariantId: 'c2' });
    expect(linkedAssets('gen', [parent, c], []).madeFrom).toEqual([]);
    expect(linkedAssets('gen', [parent, c], [], 'c1').madeFrom).toHaveLength(1);
  });
});

describe('linkedAssets — same-node versions, paths, safety', () => {
  it('parentVariantId gives versionOf / versions', () => {
    const node = n('x', [v('v2', { parentVariantId: 'v1' }), v('v1')], { activeVariantId: 'v1' });
    expect(linkedAssets('x', [node], []).versions).toEqual(['v2']);
    expect(linkedAssets('x', [node], [], 'v2').versionOf).toEqual({ variantId: 'v1', missing: false });
  });

  it('a same-node meta.from (NB3 tab) is a version, not a Made-from row', () => {
    const node = n('x', [v('v2', { meta: { from: [{ nodeId: 'x', variantId: 'v1' }] } }), v('v1')]);
    const r = linkedAssets('x', [node], [], 'v2');
    expect(r.madeFrom).toEqual([]);
    expect(r.versionOf).toEqual({ variantId: 'v1', missing: false });
    expect(linkedAssets('x', [node], [], 'v1').versions).toEqual(['v2']);
  });

  it('Expand output links to the import whose file it was made from (meta.source = meta.path)', () => {
    const imp = n('imp', [v('p1', { meta: { path: '/pics/a.png' } })]);
    const exp = n('exp', [v('o1', { meta: { source: '/pics/a.png', outputPath: '/pics/a_expanded.png' } })]);
    expect(linkedAssets('exp', [imp, exp], []).madeFrom).toEqual([{ nodeId: 'imp', variantId: 'p1', via: ['path'] }]);
    expect(linkedAssets('imp', [imp, exp], []).usedBy).toEqual([{ nodeId: 'exp', variantId: 'o1', via: ['path'] }]);
  });

  it('cycles (A→B→A) and self-wires are safe and one hop', () => {
    const A = n('a', [v('a1', { meta: { from: [{ nodeId: 'b', variantId: 'b1' }] } })]);
    const B = n('b', [v('b1', { meta: { from: [{ nodeId: 'a', variantId: 'a1' }] } })]);
    const r = linkedAssets('a', [A, B], [e('e1', 'a', 'b'), e('e2', 'b', 'a'), e('e3', 'a', 'a')]);
    expect(r.madeFrom.map((x) => x.nodeId)).toEqual(['b']);
    expect(r.usedBy.map((x) => x.nodeId)).toEqual(['b']);
  });

  it('ignores malformed meta.from and unknown nodes; empty node is empty', () => {
    expect(metaFromOf(v('z', { meta: { from: 'nope' } }))).toEqual([]);
    expect(metaFromOf(v('z', { meta: { from: [null, 3, { nodeId: '' }, { nodeId: 'ok', variantId: 7 }] } }))).toEqual([{ nodeId: 'ok', variantId: undefined, port: undefined }]);
    expect(linkedAssets('nope', [], [])).toEqual({ madeFrom: [], usedBy: [], versionOf: undefined, versions: [] });
  });

  it('labels', () => {
    const node = n('x', [v('v2', { version: 2, label: 'v2' }), v('v1', { version: 1, label: 'portrait.png' })]);
    expect(versionLabel(node, 'v2')).toBe('v2');
    expect(versionLabel(node, 'v1')).toBe('v1 · portrait.png');
    expect(viaText({ nodeId: 'a', via: ['meta', 'edge'] })).toBe('wired · recorded on the version');
  });
});
