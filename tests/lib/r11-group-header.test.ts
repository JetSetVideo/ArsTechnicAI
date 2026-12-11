import { describe, it, expect } from 'vitest';
import { fitGroup, groupTree, moveGroup, nestIntoGroup, patchGroup } from '@/lib/pipeline/groupTree';
import { ARRANGEMENTS, arrangementKeyTarget, fitGroupAndRefit, foldToggleLabel } from '@/lib/pipeline/groupHeader';
import type { PipelineNode } from '@/types/pipeline';

const card = (id: string, x: number, y: number): PipelineNode => ({
  id, type: 'image-edit', stage: 'visual', title: id, params: {}, status: 'idle', variants: [], inLane: false, x, y,
} as unknown as PipelineNode);

const drawnFrame = (nodes: PipelineNode[], id: string) => groupTree(nodes).find((entry) => entry.id === id)!.frame;

/** Outer(Inner(a, b), c), both plates fitted snug. */
function snugNested(): PipelineNode[] {
  let nodes = nestIntoGroup([card('a', 0, 0), card('b', 0, 400), card('c', 500, 0)], ['a', 'b', 'c'], { id: 'Outer', title: 'Outer' });
  nodes = nestIntoGroup(nodes, ['a', 'b'], { id: 'Inner', title: 'Inner' });
  return fitGroup(nodes, 'Outer');
}

/** Inner stretched 240 px down (below every card), then Outer stored as drawn (a header drag stores drawn frames): both loose by 240. */
function looseInner(): PipelineNode[] {
  let nodes = snugNested();
  nodes = patchGroup(nodes, 'Inner', (group) => ({ ...group, frame: { ...group.frame!, h: group.frame!.h + 240 } }));
  return moveGroup(nodes, 'Outer', 10, 0);
}

describe('r11 — Fit frame to cards', () => {
  it('reproduces the bug: a subgroup fit left its snug parent 240 px too tall', () => {
    const nodes = looseInner();
    const outerBefore = drawnFrame(nodes, 'Outer');
    const plain = fitGroup(nodes, 'Inner');
    expect(drawnFrame(plain, 'Inner').h).toBe(drawnFrame(nodes, 'Inner').h - 240);
    expect(drawnFrame(plain, 'Outer').h).toBe(outerBefore.h); // the gap stays
  });

  it('fitGroupAndRefit shrinks the subgroup AND the parent that hugged it', () => {
    const nodes = looseInner();
    const outerBefore = drawnFrame(nodes, 'Outer');
    const fitted = fitGroupAndRefit(nodes, 'Inner');
    expect(drawnFrame(fitted, 'Inner').h).toBe(drawnFrame(nodes, 'Inner').h - 240);
    expect(drawnFrame(fitted, 'Outer').h).toBe(outerBefore.h - 240);
    expect(drawnFrame(fitted, 'Outer').y).toBe(outerBefore.y);
    // Same frames as fitting the whole tree from the top.
    expect(drawnFrame(fitted, 'Outer')).toEqual(drawnFrame(fitGroup(nodes, 'Outer'), 'Outer'));
  });

  it('a loosely framed parent (the user\'s own frame) is left alone', () => {
    let nodes = looseInner();
    nodes = patchGroup(nodes, 'Outer', (group) => ({ ...group, frame: { ...group.frame!, w: group.frame!.w + 300 } }));
    const outerBefore = drawnFrame(nodes, 'Outer');
    const fitted = fitGroupAndRefit(nodes, 'Inner');
    expect(drawnFrame(fitted, 'Outer')).toEqual(outerBefore);
  });

  it('the plate ends up around its cards: every card inside, no side looser than the padding', () => {
    const fitted = fitGroupAndRefit(looseInner(), 'Outer');
    const outer = drawnFrame(fitted, 'Outer');
    for (const node of fitted) {
      expect(node.x!).toBeGreaterThanOrEqual(outer.x);
      expect(node.y!).toBeGreaterThanOrEqual(outer.y);
    }
    expect(fitGroupAndRefit(fitted, 'Outer')).toBe(fitted); // idempotent: same array, no undo step
  });

  it('unknown group: same array back', () => {
    const nodes = snugNested();
    expect(fitGroupAndRefit(nodes, 'nope')).toBe(nodes);
  });
});

describe('r11 — header fold toggle wording', () => {
  it('names what a press does', () => {
    expect(foldToggleLabel('Group 1', false)).toBe('Collapse Group 1 into a deck');
    expect(foldToggleLabel('Group 1', true)).toBe('Expand Group 1');
  });
});

describe('r11 — expanding Arrange cards segment: roving focus', () => {
  it('arrows wrap, Home / End jump, other keys are ignored', () => {
    expect(ARRANGEMENTS).toEqual(['free', 'row', 'column', 'grid']);
    expect(arrangementKeyTarget('ArrowRight', 0)).toBe(1);
    expect(arrangementKeyTarget('ArrowDown', 3)).toBe(0);
    expect(arrangementKeyTarget('ArrowLeft', 0)).toBe(3);
    expect(arrangementKeyTarget('ArrowUp', 2)).toBe(1);
    expect(arrangementKeyTarget('Home', 2)).toBe(0);
    expect(arrangementKeyTarget('End', 0)).toBe(3);
    expect(arrangementKeyTarget('Enter', 1)).toBeNull();
    expect(arrangementKeyTarget('ArrowRight', 0, 0)).toBeNull();
  });
});
