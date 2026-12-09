import { describe, it, expect } from 'vitest';
import {
  fitGroup, foldedDeck, foldedPlateSize, groupInfo, groupTree, nestIntoGroup, patchGroup, setGroupCollapsed,
  FOLD_MAX_PEEKS, FOLD_PEEK, FOLD_TILE_H,
} from '@/lib/pipeline/groupTree';
import { CLUSTER_HEADER, CLUSTER_PAD_BOTTOM, CLUSTER_PAD_TOP, CLUSTER_PAD_X } from '@/lib/pipeline/clusterLayout';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import type { PipelineNode } from '@/types/pipeline';

const card = (id: string, x: number, y: number): PipelineNode => ({
  id, type: 'image-edit', stage: 'visual', title: id, params: {}, status: 'idle', variants: [], inLane: false, x, y,
} as unknown as PipelineNode);

const S = nodeSize(card('z', 0, 0));
const four = () => [card('a', 0, 0), card('b', 400, 0), card('c', 0, 400), card('d', 400, 400)];

/** G with subgroup Sub(a,b) and loose cards c, d; both plates blown up by hand. */
function nested(): PipelineNode[] {
  let nodes = nestIntoGroup(four(), ['a', 'b', 'c', 'd'], { id: 'G', title: 'G' });
  nodes = nestIntoGroup(nodes, ['a', 'b'], { id: 'Sub', title: 'Sub' });
  nodes = patchGroup(nodes, 'Sub', (g) => ({ ...g, frame: { x: -300, y: -300, w: 1500, h: 900 } }));
  nodes = patchGroup(nodes, 'G', (g) => ({ ...g, frame: { x: -600, y: -600, w: 2400, h: 2000 } }));
  return nodes;
}

describe('G3 fitGroup — double-click a corner', () => {
  it('fits a plain group snugly around its cards (padding only)', () => {
    let nodes = nestIntoGroup(four(), ['a', 'b'], { id: 'G', title: 'G' });
    nodes = patchGroup(nodes, 'G', (g) => ({ ...g, frame: { x: -500, y: -500, w: 3000, h: 3000 } }));
    const fitted = fitGroup(nodes, 'G');
    const frame = groupInfo(fitted, 'G')!.frame!;
    expect(frame).toEqual({ x: -CLUSTER_PAD_X, y: -CLUSTER_PAD_TOP, w: 400 + S.w + CLUSTER_PAD_X * 2, h: S.h + CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM });
    // cards never move
    expect(fitted.map((n) => [n.x, n.y])).toEqual(nodes.map((n) => [n.x, n.y]));
  });

  it('fits subgroups FIRST, then the parent around the fitted subgroup plate', () => {
    const fitted = fitGroup(nested(), 'G');
    const tree = groupTree(fitted);
    const sub = tree.find((e) => e.id === 'Sub')!.frame;
    const g = tree.find((e) => e.id === 'G')!.frame;
    expect(sub).toEqual({ x: -CLUSTER_PAD_X, y: -CLUSTER_PAD_TOP, w: 400 + S.w + CLUSTER_PAD_X * 2, h: S.h + CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM });
    // parent wraps the fitted sub plate (top-left) and cards c,d (bottom row)
    expect(g.x).toBe(sub.x - CLUSTER_PAD_X);
    expect(g.y).toBe(sub.y - CLUSTER_PAD_TOP);
    // right edge: the sub plate (already padded) is the widest child → one more padding
    expect(g.x + g.w).toBe(sub.x + sub.w + CLUSTER_PAD_X);
    expect(g.y + g.h).toBe(400 + S.h + CLUSTER_PAD_BOTTOM);
    // and contains the sub plate
    expect(sub.x).toBeGreaterThanOrEqual(g.x);
    expect(sub.x + sub.w).toBeLessThanOrEqual(g.x + g.w);
  });

  it('fitting a subgroup leaves the group above untouched', () => {
    const before = nested();
    const fitted = fitGroup(before, 'Sub');
    expect(groupInfo(fitted, 'G')!.frame).toEqual(groupInfo(before, 'G')!.frame);
    expect(groupInfo(fitted, 'Sub')!.frame!.w).toBe(400 + S.w + CLUSTER_PAD_X * 2);
  });

  it('is one write (a new array) and idempotent (same array back the second time)', () => {
    const once = fitGroup(nested(), 'G');
    expect(fitGroup(once, 'G')).toBe(once);
    const missing = nested();
    expect(fitGroup(missing, 'nope')).toBe(missing);
  });

  it('keeps fold, layout and title on every member', () => {
    let nodes = setGroupCollapsed(nested(), 'Sub', true);
    nodes = patchGroup(nodes, 'G', (g) => ({ ...g, layout: 'row' }));
    const fitted = fitGroup(nodes, 'G');
    expect(groupInfo(fitted, 'Sub')!.collapsed).toBe(true);
    expect(groupInfo(fitted, 'G')!.layout).toBe('row');
    expect(groupInfo(fitted, 'G')!.title).toBe('G');
  });
});

describe('G4 folded deck', () => {
  it('lists direct children front-first (subgroups as one item) with counts', () => {
    const deck = foldedDeck(nested(), 'G');
    expect(deck.items).toEqual([{ kind: 'group', id: 'Sub' }, { kind: 'node', id: 'c' }, { kind: 'node', id: 'd' }]);
    expect(deck.direct).toBe(3);
    expect(deck.cards).toBe(4);
    expect(deck.subgroups).toBe(1);
    expect(foldedDeck(nested(), 'nope')).toEqual({ items: [], direct: 0, cards: 0, subgroups: 0 });
  });

  it('plate size: header keeps its open height; peeks capped', () => {
    const one = foldedPlateSize(1);
    expect(one.deckTop).toBeGreaterThan(CLUSTER_HEADER);
    expect(one.h).toBe(one.deckTop + FOLD_TILE_H + CLUSTER_PAD_BOTTOM);
    expect(foldedPlateSize(3).deckTop - one.deckTop).toBe(2 * FOLD_PEEK);
    expect(foldedPlateSize(50).h).toBe(foldedPlateSize(FOLD_MAX_PEEKS + 1).h);
    expect(foldedPlateSize(0).h).toBe(CLUSTER_HEADER + CLUSTER_PAD_BOTTOM);
    // width never depends on the count (no sideways jump)
    expect(foldedPlateSize(1).w).toBe(foldedPlateSize(9).w);
  });
});

describe('G4 folded subgroups inside an open parent', () => {
  it('a folded subgroup counts as its deck in the parent plate (and in a fit)', () => {
    const nodes = setGroupCollapsed(nested(), 'Sub', true);
    const tree = groupTree(nodes);
    const sub = tree.find((e) => e.id === 'Sub')!;
    expect(sub.frame.w).toBeGreaterThan(foldedPlateSize(2).w); // its open frame is still remembered
    const fitted = groupTree(fitGroup(nodes, 'G'));
    const g = fitted.find((e) => e.id === 'G')!.frame;
    const s = fitted.find((e) => e.id === 'Sub')!.frame;
    // the parent wraps the deck (332 wide at the sub's corner) and cards c, d — not the sub's open width
    expect(g.x).toBe(s.x - CLUSTER_PAD_X);
    expect(g.x + g.w).toBe(Math.max(s.x + foldedPlateSize(2).w, 400 + S.w) + CLUSTER_PAD_X);
  });
});
