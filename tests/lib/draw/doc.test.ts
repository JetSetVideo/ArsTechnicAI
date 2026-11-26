import { describe, it, expect } from 'vitest';
import {
  createDoc, addLayer, updateLayer, removeLayers, moveLayer, groupLayers, ungroup, duplicateLayer, setActive,
  childrenOf, isEffectivelyVisible, isEffectivelyLocked, depthOf, assertDocInvariants, subtreeIds, siblingBelow,
} from '@/lib/draw/doc/doc';
import type { DrawDoc, Layer } from '@/lib/draw/types';

const names = (doc: DrawDoc) => doc.layers.map((l) => l.name);
const byName = (doc: DrawDoc, n: string): Layer => {
  const l = doc.layers.find((x) => x.name === n);
  if (!l) throw new Error(`no layer ${n}`);
  return l;
};

/** bg, A, G{ g1, g2 }, B — built with the public ops. */
function sample() {
  let doc = createDoc({ width: 100, height: 80, name: 'T' });
  doc = updateLayer(doc, doc.layers[0].id, { name: 'bg' });
  doc = addLayer(doc, 'raster', { name: 'A' }).doc;
  const g = addLayer(doc, 'group', { name: 'G' });
  doc = g.doc;
  doc = addLayer(doc, 'raster', { name: 'g1' }, { into: g.layer.id }).doc;
  doc = addLayer(doc, 'raster', { name: 'g2' }, { into: g.layer.id }).doc;
  doc = addLayer(doc, 'raster', { name: 'B' }, { above: g.layer.id }).doc;
  return doc;
}

describe('createDoc', () => {
  it('has one empty active raster layer of doc size', () => {
    const d = createDoc({ width: 640.4, height: 480, background: null, source: { kind: 'new' } });
    expect(d.v).toBe(1);
    expect(d.width).toBe(640);
    expect(d.layers).toHaveLength(1);
    const l = d.layers[0];
    expect(l.kind).toBe('raster');
    expect(d.activeLayerId).toBe(l.id);
    if (l.kind === 'raster') expect([l.width, l.height]).toEqual([640, 480]);
    expect(d.background).toBeNull();
    expect(d.source).toEqual({ kind: 'new' });
    assertDocInvariants(d);
  });
  it('defaults to white paper', () => {
    expect(createDoc({ width: 1, height: 1 }).background).toBe('#ffffff');
  });
});

describe('addLayer', () => {
  it('builds the sample in pre-order with contiguous children', () => {
    const d = sample();
    expect(names(d)).toEqual(['bg', 'A', 'G', 'g1', 'g2', 'B']);
    expect(byName(d, 'g1').parentId).toBe(byName(d, 'G').id);
    expect(byName(d, 'B').parentId).toBeNull();
    assertDocInvariants(d);
  });
  it('defaults above the active layer and makes the new one active', () => {
    let d = sample();
    d = setActive(d, byName(d, 'A').id);
    const r = addLayer(d, 'raster');
    expect(names(r.doc)).toEqual(['bg', 'A', 'Layer 1', 'G', 'g1', 'g2', 'B']);
    expect(r.doc.activeLayerId).toBe(r.layer.id);
  });
  it('active group → new layer goes on top inside it (Photoshop)', () => {
    let d = sample();
    d = setActive(d, byName(d, 'G').id);
    const r = addLayer(d, 'text', { text: 'Bonjour « monde »' });
    expect(names(r.doc).slice(2, 6)).toEqual(['G', 'g1', 'g2', 'Bonjour « monde »']);
    expect(r.layer.parentId).toBe(byName(d, 'G').id);
    expect(r.layer.kind).toBe('text');
  });
  it('active inside a group → sibling inside that group', () => {
    let d = sample();
    d = setActive(d, byName(d, 'g1').id);
    const r = addLayer(d, 'raster', { name: 'n' });
    expect(names(r.doc)).toEqual(['bg', 'A', 'G', 'g1', 'n', 'g2', 'B']);
    expect(r.layer.parentId).toBe(byName(d, 'G').id);
  });
  it('increments default names and never reuses an existing id', () => {
    let d = createDoc({ width: 10, height: 10 });
    const first = d.layers[0].id;
    const r = addLayer(d, 'raster', { id: first });
    expect(r.layer.id).not.toBe(first);
    d = r.doc;
    expect(r.layer.name).toBe('Layer 2');
    expect(addLayer(d, 'group').layer.name).toBe('Group 1');
    expect(addLayer(d, 'group').layer.kind).toBe('group');
  });
  it('does not mutate the input (structural sharing)', () => {
    const d = sample();
    const snapshot = JSON.stringify(d);
    const r = addLayer(d, 'raster');
    expect(JSON.stringify(d)).toBe(snapshot);
    expect(r.doc.layers.filter((l) => d.layers.includes(l)).length).toBe(d.layers.length);
    expect(r.doc.updatedAt).toBeGreaterThan(d.updatedAt);
  });
});

describe('updateLayer', () => {
  it('patches, clamps opacity, ignores id/kind/parentId', () => {
    const d = sample();
    const a = byName(d, 'A');
    const d2 = updateLayer(d, a.id, { opacity: 1.7, blend: 'multiply', id: 'x', parentId: 'nope', kind: 'group' } as Partial<Layer>);
    const a2 = d2.layers.find((l) => l.id === a.id)!;
    expect(a2.opacity).toBe(1);
    expect(a2.blend).toBe('multiply');
    expect(a2.kind).toBe('raster');
    expect(a2.parentId).toBeNull();
    assertDocInvariants(d2);
  });
  it('returns the same doc when nothing changes or the id is unknown', () => {
    const d = sample();
    expect(updateLayer(d, byName(d, 'A').id, { name: 'A' })).toBe(d);
    expect(updateLayer(d, 'missing', { name: 'z' })).toBe(d);
  });
});

describe('removeLayers', () => {
  it('removes a group with its subtree', () => {
    const s = sample();
    const d = removeLayers(s, [byName(s, 'G').id]);
    expect(names(d)).toEqual(['bg', 'A', 'B']);
  });
  it('a group removes its subtree; active falls to the survivor below', () => {
    let d = sample();
    d = setActive(d, byName(d, 'g2').id);
    d = removeLayers(d, [byName(d, 'G').id]);
    expect(names(d)).toEqual(['bg', 'A', 'B']);
    expect(d.activeLayerId).toBe(byName(d, 'A').id);
    assertDocInvariants(d);
  });
  it('removing everything leaves no active layer; unknown ids are a no-op', () => {
    const d = sample();
    expect(removeLayers(d, ['nope'])).toBe(d);
    const e = removeLayers(d, d.layers.map((l) => l.id));
    expect(e.layers).toEqual([]);
    expect(e.activeLayerId).toBeNull();
  });
});

describe('moveLayer', () => {
  it('above / below / into / toTop', () => {
    const d = sample();
    const id = (n: string) => byName(d, n).id;
    expect(names(moveLayer(d, id('bg'), { above: id('B') }))).toEqual(['A', 'G', 'g1', 'g2', 'B', 'bg']);
    expect(names(moveLayer(d, id('B'), { below: id('A') }))).toEqual(['bg', 'B', 'A', 'G', 'g1', 'g2']);
    const into = moveLayer(d, id('A'), { into: id('G') });
    expect(names(into)).toEqual(['bg', 'G', 'g1', 'g2', 'A', 'B']);
    expect(byName(into, 'A').parentId).toBe(id('G'));
    const out = moveLayer(d, id('g1'), { toTop: true });
    expect(names(out)).toEqual(['bg', 'A', 'G', 'g2', 'B', 'g1']);
    expect(byName(out, 'g1').parentId).toBeNull();
    // beside a layer inside a group joins that group
    const beside = moveLayer(d, id('B'), { below: id('g1') });
    expect(names(beside)).toEqual(['bg', 'A', 'G', 'B', 'g1', 'g2']);
    expect(byName(beside, 'B').parentId).toBe(id('G'));
    for (const x of [into, out, beside]) assertDocInvariants(x);
  });
  it('moves a group with its whole subtree', () => {
    const d = sample();
    const m = moveLayer(d, byName(d, 'G').id, { below: byName(d, 'A').id });
    expect(names(m)).toEqual(['bg', 'G', 'g1', 'g2', 'A', 'B']);
    assertDocInvariants(m);
  });
  it('refuses self, own descendant, non-group into, unknown ids and no-op moves', () => {
    let d = sample();
    const inner = addLayer(d, 'group', { name: 'H' }, { into: byName(d, 'G').id });
    d = inner.doc;
    const G = byName(d, 'G').id;
    expect(moveLayer(d, G, { into: G })).toBe(d);
    expect(moveLayer(d, G, { into: inner.layer.id })).toBe(d);
    expect(moveLayer(d, G, { above: byName(d, 'g1').id })).toBe(d);
    expect(moveLayer(d, byName(d, 'A').id, { into: byName(d, 'B').id })).toBe(d);
    expect(moveLayer(d, 'nope', { toTop: true })).toBe(d);
    expect(moveLayer(d, byName(d, 'A').id, { above: 'nope' })).toBe(d);
    expect(moveLayer(d, byName(d, 'A').id, {})).toBe(d);
    expect(moveLayer(d, byName(d, 'B').id, { toTop: true })).toBe(d);
    expect(moveLayer(d, byName(d, 'A').id, { above: byName(d, 'bg').id })).toBe(d);
  });
});

describe('groupLayers / ungroup', () => {
  it('keeps relative order and takes the topmost member slot', () => {
    const d = sample();
    const r = groupLayers(d, [byName(d, 'B').id, byName(d, 'bg').id], 'Pair');
    expect(names(r.doc)).toEqual(['A', 'G', 'g1', 'g2', 'Pair', 'bg', 'B']);
    expect(r.group.name).toBe('Pair');
    expect(r.doc.activeLayerId).toBe(r.group.id);
    assertDocInvariants(r.doc);
  });
  it('members across parents: group lands in the topmost member parent', () => {
    const d = sample();
    const r = groupLayers(d, [byName(d, 'A').id, byName(d, 'g2').id]);
    expect(names(r.doc)).toEqual(['bg', 'G', 'g1', r.group.name, 'A', 'g2', 'B']);
    expect(r.group.parentId).toBe(byName(d, 'G').id);
    assertDocInvariants(r.doc);
  });
  it('a member nested under another member travels with it', () => {
    const d = sample();
    const r = groupLayers(d, [byName(d, 'G').id, byName(d, 'g1').id]);
    expect(childrenOf(r.doc, r.group.id).map((l) => l.name)).toEqual(['G']);
    expect(childrenOf(r.doc, byName(d, 'G').id).map((l) => l.name)).toEqual(['g1', 'g2']);
  });
  it('group → ungroup round-trips the order', () => {
    const d = sample();
    const ids = ['A', 'G', 'B'].map((n) => byName(d, n).id);
    const r = groupLayers(d, ids);
    expect(depthOf(r.doc, byName(d, 'g1').id)).toBe(2);
    const back = ungroup(r.doc, r.group.id);
    expect(names(back)).toEqual(names(d));
    expect(back.layers.map((l) => l.parentId)).toEqual(d.layers.map((l) => l.parentId));
    expect(back.activeLayerId).toBe(byName(d, 'B').id);
    assertDocInvariants(back);
  });
  it('ungroup of a non-group is a no-op; empty selection makes an empty group', () => {
    const d = sample();
    expect(ungroup(d, byName(d, 'A').id)).toBe(d);
    const r = groupLayers(d, []);
    expect(r.group.kind).toBe('group');
    expect(childrenOf(r.doc, r.group.id)).toEqual([]);
  });
});

describe('duplicateLayer', () => {
  it('copies the subtree with fresh ids directly above the original', () => {
    const d = sample();
    const G = byName(d, 'G');
    const r = duplicateLayer(d, G.id);
    expect(names(r.doc)).toEqual(['bg', 'A', 'G', 'g1', 'g2', 'G copy', 'g1', 'g2', 'B']);
    expect(Object.keys(r.idMap).sort()).toEqual(subtreeIds(d, G.id).sort());
    const newIds = Object.values(r.idMap);
    expect(new Set(newIds).size).toBe(3);
    for (const n of newIds) expect(d.layers.some((l) => l.id === n)).toBe(false);
    expect(childrenOf(r.doc, r.layer.id).map((l) => l.id)).toEqual([r.idMap[byName(d, 'g1').id], r.idMap[byName(d, 'g2').id]]);
    expect(r.layer.origin).toMatchObject({ by: 'copy', fromLayerId: G.id });
    expect(r.doc.activeLayerId).toBe(r.layer.id);
    assertDocInvariants(r.doc);
  });
  it('throws for an unknown id', () => {
    expect(() => duplicateLayer(sample(), 'x')).toThrow();
  });
});

describe('queries', () => {
  it('visibility and lock inherit from ancestors; depth counts groups', () => {
    let d = sample();
    const G = byName(d, 'G').id, g1 = byName(d, 'g1').id;
    expect(isEffectivelyVisible(d, g1)).toBe(true);
    d = updateLayer(d, G, { visible: false, locked: true });
    expect(isEffectivelyVisible(d, g1)).toBe(false);
    expect(isEffectivelyLocked(d, g1)).toBe(true);
    expect(isEffectivelyLocked(d, byName(d, 'A').id)).toBe(false);
    expect(isEffectivelyVisible(d, 'nope')).toBe(false);
    expect(depthOf(d, G)).toBe(0);
    expect(depthOf(d, g1)).toBe(1);
    expect(depthOf(d, 'nope')).toBe(-1);
    expect(childrenOf(d, null).map((l) => l.name)).toEqual(['bg', 'A', 'G', 'B']);
    expect(siblingBelow(d, byName(d, 'B').id)?.name).toBe('G');
    expect(siblingBelow(d, g1)).toBeUndefined();
  });
  it('setActive ignores unknown ids and returns the same doc when unchanged', () => {
    const d = sample();
    expect(setActive(d, 'nope')).toBe(d);
    expect(setActive(d, d.activeLayerId)).toBe(d);
    expect(setActive(d, null).activeLayerId).toBeNull();
  });
});

describe('assertDocInvariants', () => {
  it('catches duplicate ids, bad parents, non-contiguous children, missing active', () => {
    const d = sample();
    const G = byName(d, 'G');
    expect(() => assertDocInvariants({ ...d, layers: [...d.layers, d.layers[0]] })).toThrow(/duplicate/);
    expect(() => assertDocInvariants({ ...d, layers: d.layers.map((l) => (l.name === 'B' ? { ...l, parentId: 'ghost' } : l)) })).toThrow(/does not exist/);
    expect(() => assertDocInvariants({ ...d, layers: d.layers.map((l) => (l.name === 'B' ? { ...l, parentId: byName(d, 'A').id } : l)) })).toThrow(/not a group/);
    // g2 moved after B but still claims G as parent
    const broken = [...d.layers.filter((l) => l.name !== 'g2'), byName(d, 'g2')];
    expect(() => assertDocInvariants({ ...d, layers: broken })).toThrow(/contiguous/);
    // a child before its group
    const before = [byName(d, 'g1'), ...d.layers.filter((l) => l.name !== 'g1')];
    expect(() => assertDocInvariants({ ...d, layers: before })).toThrow();
    expect(() => assertDocInvariants({ ...d, activeLayerId: 'ghost' })).toThrow(/active/);
    expect(G.kind).toBe('group');
  });
});

// ───────────── property test: 500 random ops keep every invariant ─────────────

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('property: random op sequences', () => {
  for (const seed of [1, 42, 20261126]) {
    it(`seed ${seed}: 500 ops keep invariants, never mutate inputs`, () => {
      const rnd = mulberry32(seed);
      const pick = <T,>(xs: T[]): T | undefined => (xs.length ? xs[Math.floor(rnd() * xs.length)] : undefined);
      let doc = createDoc({ width: 64, height: 64 });
      const counts: Record<string, number> = {};
      for (let step = 0; step < 500; step++) {
        const ids = doc.layers.map((l) => l.id);
        const groups = doc.layers.filter((l) => l.kind === 'group').map((l) => l.id);
        const frozen = JSON.stringify(doc);
        const op = Math.floor(rnd() * 11);
        let next = doc;
        switch (op) {
          case 0: next = addLayer(doc, pick(['raster', 'text', 'group'] as const)!).doc; break;
          case 1: next = addLayer(doc, 'raster', {}, rnd() < 0.5 && groups.length ? { into: pick(groups) } : { above: pick(ids) }).doc; break;
          case 2: if (ids.length > 3) next = removeLayers(doc, [pick(ids)!]); break;
          case 3: {
            const id = pick(ids), t = pick(ids);
            if (id && t) {
              const r = rnd();
              next = moveLayer(doc, id, r < 0.3 ? { above: t } : r < 0.6 ? { below: t } : r < 0.9 ? { into: t } : { toTop: true });
              if (r < 0.9 && subtreeIds(doc, id).includes(t) && next !== doc) throw new Error('moved into own subtree');
            }
            break;
          }
          case 4: next = groupLayers(doc, ids.filter(() => rnd() < 0.25)).doc; break;
          case 5: if (groups.length) next = ungroup(doc, pick(groups)!); break;
          case 6: if (ids.length && doc.layers.length < 60) next = duplicateLayer(doc, pick(ids)!).doc; break;
          case 7: next = setActive(doc, rnd() < 0.1 ? null : pick(ids) ?? null); break;
          case 8: if (ids.length) next = updateLayer(doc, pick(ids)!, { visible: rnd() < 0.5, opacity: rnd() }); break;
          case 9: if (ids.length) next = moveLayer(doc, pick(ids)!, { toTop: true }); break;
          default: if (groups.length && ids.length) next = moveLayer(doc, pick(ids)!, { into: pick(groups)! });
        }
        expect(JSON.stringify(doc)).toBe(frozen);
        assertDocInvariants(next);
        // children of every group are exactly the contiguous block after it
        for (const g of next.layers.filter((l) => l.kind === 'group')) {
          const block = subtreeIds(next, g.id).slice(1);
          const direct = childrenOf(next, g.id).map((l) => l.id);
          expect(direct.every((c) => block.includes(c))).toBe(true);
        }
        counts[op] = (counts[op] ?? 0) + 1;
        doc = next;
      }
      expect(Object.keys(counts).length).toBe(11);
    });
  }
});
