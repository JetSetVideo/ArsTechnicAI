import { describe, it, expect } from 'vitest';
import {
  chainOf, dissolveGroup, groupMembers, groupTree, layoutGroup, leaveInnermost, moveGroup, nestIntoGroup, setGroupCollapsed, foldedGroupOf,
} from '@/lib/pipeline/groupTree';
import type { PipelineNode } from '@/types/pipeline';

const card = (id: string, x: number, y: number): PipelineNode => ({
  id, type: 'image-edit', stage: 'visual', title: id, params: {}, status: 'idle', variants: [], inLane: false, x, y,
} as unknown as PipelineNode);

const four = () => [card('a', 0, 0), card('b', 400, 0), card('c', 0, 400), card('d', 400, 400)];

describe('nested groups', () => {
  it('a part of a group becomes a SUBGROUP inside it; the parent plate contains the child plate', () => {
    let nodes = nestIntoGroup(four(), ['a', 'b', 'c', 'd'], { id: 'G', title: 'Group 1' });
    nodes = nestIntoGroup(nodes, ['a', 'b'], { id: 'S', title: 'Sub' });
    expect(chainOf(nodes.find((n) => n.id === 'a')!).map((g) => g.id)).toEqual(['G', 'S']);
    expect(chainOf(nodes.find((n) => n.id === 'c')!).map((g) => g.id)).toEqual(['G']);
    const tree = groupTree(nodes);
    const G = tree.find((e) => e.id === 'G')!; const S = tree.find((e) => e.id === 'S')!;
    expect(S.parentId).toBe('G');
    expect(G.childIds).toEqual(['S']);
    expect(G.memberIds.sort()).toEqual(['a', 'b', 'c', 'd']);
    // parent drawn first, child inside it (no plate "over" a sibling plate)
    expect(tree.indexOf(G)).toBeLessThan(tree.indexOf(S));
    expect(S.frame.x).toBeGreaterThanOrEqual(G.frame.x);
    expect(S.frame.y).toBeGreaterThanOrEqual(G.frame.y);
    expect(S.frame.x + S.frame.w).toBeLessThanOrEqual(G.frame.x + G.frame.w);
    expect(S.frame.y + S.frame.h).toBeLessThanOrEqual(G.frame.y + G.frame.h);
  });

  it('picking a whole group plus other cards wraps it (the old group comes along intact)', () => {
    let nodes = nestIntoGroup(four(), ['a', 'b'], { id: 'S', title: 'Sub' });
    nodes = nestIntoGroup(nodes, ['a', 'b', 'c'], { id: 'G', title: 'Outer' });
    expect(chainOf(nodes.find((n) => n.id === 'a')!).map((g) => g.id)).toEqual(['G', 'S']);
    expect(chainOf(nodes.find((n) => n.id === 'c')!).map((g) => g.id)).toEqual(['G']);
  });

  it('ungrouping a parent keeps the subgroup; leaving takes a card out of its innermost group only', () => {
    let nodes = nestIntoGroup(four(), ['a', 'b', 'c', 'd'], { id: 'G', title: 'G' });
    nodes = nestIntoGroup(nodes, ['a', 'b'], { id: 'S', title: 'S' });
    const left = leaveInnermost(nodes, ['a']);
    expect(chainOf(left.find((n) => n.id === 'a')!).map((g) => g.id)).toEqual(['G']);
    const dissolved = dissolveGroup(nodes, 'G');
    expect(chainOf(dissolved.find((n) => n.id === 'a')!).map((g) => g.id)).toEqual(['S']);
    expect(chainOf(dissolved.find((n) => n.id === 'c')!)).toEqual([]);
  });
});

describe('moving a whole group', () => {
  it('moves every card and plate inside by the same offset, nothing else', () => {
    let nodes = [...four(), card('x', 2000, 2000)];
    nodes = nestIntoGroup(nodes, ['a', 'b', 'c', 'd'], { id: 'G', title: 'G' });
    nodes = nestIntoGroup(nodes, ['a', 'b'], { id: 'S', title: 'S' });
    const before = groupTree(nodes);
    const moved = moveGroup(nodes, 'G', 100, 50);
    for (const id of ['a', 'b', 'c', 'd']) {
      const n0 = nodes.find((n) => n.id === id)!; const n1 = moved.find((n) => n.id === id)!;
      expect([n1.x! - n0.x!, n1.y! - n0.y!]).toEqual([100, 50]);
    }
    expect(moved.find((n) => n.id === 'x')).toBe(nodes.find((n) => n.id === 'x'));
    const after = groupTree(moved);
    for (const id of ['G', 'S']) {
      const f0 = before.find((e) => e.id === id)!.frame; const f1 = after.find((e) => e.id === id)!.frame;
      expect([f1.x - f0.x, f1.y - f0.y, f1.w, f1.h]).toEqual([100, 50, f0.w, f0.h]);
    }
  });
});

describe('layouts', () => {
  const sizes = (nodes: PipelineNode[], ids: string[]) => ids.map((id) => nodes.find((n) => n.id === id)!).map((n) => [n.x, n.y]);

  it('row: same top, left to right; column: same left, top to bottom; grid: 2×2', () => {
    const base = nestIntoGroup(four(), ['a', 'b', 'c', 'd'], { id: 'G', title: 'G' });
    const row = layoutGroup(base, 'G', 'row');
    const r = sizes(row, ['a', 'b', 'c', 'd']);
    expect(new Set(r.map((p) => p[1])).size).toBe(1);
    expect(r.map((p) => p[0])).toEqual([...r.map((p) => p[0] as number)].sort((p, q) => p - q));
    const col = layoutGroup(base, 'G', 'column');
    const c = sizes(col, ['a', 'b', 'c', 'd']);
    expect(new Set(c.map((p) => p[0])).size).toBe(1);
    const grid = layoutGroup(base, 'G', 'grid');
    const g = sizes(grid, ['a', 'b', 'c', 'd']);
    expect(new Set(g.map((p) => p[0])).size).toBe(2);
    expect(new Set(g.map((p) => p[1])).size).toBe(2);
    expect(groupTree(grid).find((e) => e.id === 'G')!.info.layout).toBe('grid');
  });

  it('a subgroup is arranged as one block with the cards', () => {
    let nodes = nestIntoGroup(four(), ['a', 'b', 'c', 'd'], { id: 'G', title: 'G' });
    nodes = nestIntoGroup(nodes, ['a', 'b'], { id: 'S', title: 'S' });
    const col = layoutGroup(nodes, 'G', 'column');
    const tree = groupTree(col);
    const S = tree.find((e) => e.id === 'S')!.frame;
    // c and d sit below or above the subgroup plate, never inside it
    for (const id of ['c', 'd']) {
      const n = col.find((x) => x.id === id)!;
      const inside = n.x! >= S.x && n.x! < S.x + S.w && n.y! >= S.y && n.y! < S.y + S.h;
      expect(inside).toBe(false);
    }
  });
});

describe('folding', () => {
  it('folding a parent hides its subgroup plates and routes wires to the outer plate', () => {
    let nodes = nestIntoGroup(four(), ['a', 'b', 'c', 'd'], { id: 'G', title: 'G' });
    nodes = nestIntoGroup(nodes, ['a', 'b'], { id: 'S', title: 'S' });
    nodes = setGroupCollapsed(nodes, 'G', true);
    const S = groupTree(nodes).find((e) => e.id === 'S')!;
    expect(S.hiddenByParent).toBe(true);
    expect(foldedGroupOf(nodes.find((n) => n.id === 'a')!)).toBe('G');
    expect(groupMembers(nodes, 'G').length).toBe(4);
  });
});
