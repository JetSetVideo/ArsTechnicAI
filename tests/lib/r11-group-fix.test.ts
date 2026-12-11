import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  arrangeGroupAndRefit, fitGroup, foldGroupAndRefit, groupTree, moveGroup, nestIntoGroup, patchGroup, dissolveGroup, layoutGroup,
} from '@/lib/pipeline/groupTree';
import {
  arrangementEditLabel, arrangementOrder, cardCount, describeGroupEdit, fitGroupAndRefit, groupContentsLabel, toolbarKeyTarget,
} from '@/lib/pipeline/groupHeader';
import type { PipelineNode } from '@/types/pipeline';

const card = (id: string, x: number, y: number): PipelineNode => ({
  id, type: 'image-edit', stage: 'visual', title: `Card ${id}`, params: {}, status: 'idle', variants: [], inLane: false, x, y,
} as unknown as PipelineNode);

const drawnFrame = (nodes: PipelineNode[], id: string) => groupTree(nodes).find((entry) => entry.id === id)!.frame;

/** Outer(Inner(a, b, c), d): Inner's cards in a tall column, both plates fitted snug. */
function snugNested(): PipelineNode[] {
  let nodes = nestIntoGroup(
    [card('a', 0, 0), card('b', 0, 300), card('c', 0, 600), card('d', 500, 0)],
    ['a', 'b', 'c', 'd'],
    { id: 'Outer', title: 'Group 2' },
  );
  nodes = nestIntoGroup(nodes, ['a', 'b', 'c'], { id: 'Inner', title: 'Group 1' });
  return fitGroup(nodes, 'Outer');
}

describe('B8 — the arrange segment never moves the option under the pointer', () => {
  it('lists the active arrangement first, the others after it in their usual order', () => {
    expect(arrangementOrder('grid')).toEqual(['grid', 'free', 'row', 'column']);
    expect(arrangementOrder('free')).toEqual(['free', 'row', 'column', 'grid']);
    expect(arrangementOrder('row')[0]).toBe('row');
  });
});

describe('A7 — group tools roving focus', () => {
  it('←/→ wrap, Home / End jump to the ends, ↑/↓ are left to the arrange segment', () => {
    expect(toolbarKeyTarget('ArrowRight', 6, 7)).toBe(0);
    expect(toolbarKeyTarget('ArrowLeft', 0, 7)).toBe(6);
    expect(toolbarKeyTarget('Home', 4, 7)).toBe(0);
    expect(toolbarKeyTarget('End', 1, 7)).toBe(6);
    expect(toolbarKeyTarget('ArrowDown', 1, 7)).toBeNull();
    expect(toolbarKeyTarget('Tab', 1, 7)).toBeNull();
  });
});

describe('A11 — header contents chip in words', () => {
  it('reads "5 cards · 1 subgroup", never a bare number or "SUB"', () => {
    expect(groupContentsLabel({ cards: 5, subgroups: 1 })).toBe('5 cards · 1 subgroup');
    expect(groupContentsLabel({ cards: 1, subgroups: 0 })).toBe('1 card');
    expect(groupContentsLabel({ cards: 4, subgroups: 2 })).toBe('4 cards · 2 subgroups');
    expect(cardCount(2)).toBe('2 cards');
  });
});

describe('B7 — Arrange refits a snug parent in the same write', () => {
  it('reproduces the gap with the plain layout, then closes it', () => {
    const nodes = snugNested();
    const outerBefore = drawnFrame(nodes, 'Outer');
    const plain = layoutGroup(nodes, 'Inner', 'row');
    expect(drawnFrame(plain, 'Outer').h).toBe(outerBefore.h); // the column became a row: the parent kept its old height
    const arranged = arrangeGroupAndRefit(nodes, 'Inner', 'row');
    const inner = drawnFrame(arranged, 'Inner');
    const outer = drawnFrame(arranged, 'Outer');
    expect(inner.h).toBeLessThan(drawnFrame(nodes, 'Inner').h);
    expect(outer.h).toBeLessThan(outerBefore.h);
    // The parent hugs its contents again: its bottom sits the usual padding below the subgroup.
    expect(outer.y + outer.h - (inner.y + inner.h)).toBeLessThan(80);
  });
  it('free on a free group changes nothing (no undo step)', () => {
    const nodes = snugNested();
    expect(arrangeGroupAndRefit(nodes, 'Inner', 'free')).toBe(nodes);
  });
  it('a loosely framed parent keeps the user\'s frame', () => {
    let nodes = snugNested();
    nodes = patchGroup(nodes, 'Outer', (group) => ({ ...group, frame: { ...group.frame!, w: group.frame!.w + 400 } }));
    const outerBefore = drawnFrame(nodes, 'Outer');
    expect(drawnFrame(arrangeGroupAndRefit(nodes, 'Inner', 'row'), 'Outer')).toEqual(outerBefore);
  });
});

describe('B12 — Fit that changes nothing on screen records nothing', () => {
  it('returns the same array when the drawn frames are already tight', () => {
    const nodes = snugNested();
    expect(fitGroupAndRefit(nodes, 'Inner')).toBe(nodes);
    expect(fitGroupAndRefit(nodes, 'Outer')).toBe(nodes);
  });
  it('a stored frame smaller than the drawn one (drawn grows to its cards) is not a visible change', () => {
    let nodes = snugNested();
    nodes = patchGroup(nodes, 'Inner', (group) => ({ ...group, frame: { ...group.frame!, h: 40 } }));
    const drawnBefore = drawnFrame(nodes, 'Inner');
    expect(fitGroup(nodes, 'Inner')).not.toBe(nodes); // the plain fit would write (an invisible undo step)
    expect(fitGroupAndRefit(nodes, 'Inner')).toBe(nodes);
    expect(drawnFrame(nodes, 'Inner')).toEqual(drawnBefore);
  });
});

describe('describeGroupEdit — History names what the user did, in cards', () => {
  it('Arrange: "Arranged Group 1 as a grid", not "Moved Card a"', () => {
    const nodes = snugNested();
    expect(describeGroupEdit(nodes, arrangeGroupAndRefit(nodes, 'Inner', 'grid'))).toBe('Arranged Group 1 as a grid');
    const arranged = arrangeGroupAndRefit(nodes, 'Inner', 'row');
    expect(describeGroupEdit(arranged, arrangeGroupAndRefit(arranged, 'Inner', 'free'))).toBe('Set Group 1 to free placement');
    expect(arrangementEditLabel('Group 3', 'column')).toBe('Arranged Group 3 as a column');
  });

  it('Fit names the group the user fitted, even when its subgroup or snug parent refits too', () => {
    let loose = snugNested();
    loose = patchGroup(loose, 'Inner', (group) => ({ ...group, frame: { ...group.frame!, h: group.frame!.h + 240 } }));
    loose = moveGroup(loose, 'Outer', 10, 0); // stores both drawn frames: both loose now
    const fitOuter = fitGroupAndRefit(loose, 'Outer');
    expect(fitOuter).not.toBe(loose);
    expect(describeGroupEdit(loose, fitOuter, { groupId: 'Outer', nodes: fitOuter })).toBe('Fitted the frame of Group 2 to its cards');
    const fitInner = fitGroupAndRefit(loose, 'Inner');
    expect(describeGroupEdit(loose, fitInner, { groupId: 'Inner', nodes: fitInner })).toBe('Fitted the frame of Group 1 to its cards');
    // A stale fit record (another write) never labels a resize as a fit.
    const resized = patchGroup(loose, 'Inner', (group) => ({ ...group, frame: { ...group.frame!, w: group.frame!.w + 50 } }));
    expect(describeGroupEdit(loose, resized, { groupId: 'Inner', nodes: fitInner })).toBe('Resized the frame of Group 1');
  });

  it('group, ungroup, fold, rename, header drag', () => {
    const cards = [card('a', 0, 0), card('b', 400, 0)];
    const grouped = nestIntoGroup(cards, ['a', 'b'], { id: 'G', title: 'Group 1' });
    expect(describeGroupEdit(cards, grouped)).toBe('Grouped 2 cards as Group 1');
    expect(describeGroupEdit(grouped, dissolveGroup(grouped, 'G'))).toBe('Ungrouped Group 1');
    const folded = foldGroupAndRefit(grouped, 'G', true);
    expect(describeGroupEdit(grouped, folded)).toBe('Collapsed Group 1 into a deck');
    expect(describeGroupEdit(folded, foldGroupAndRefit(folded, 'G', false))).toBe('Expanded Group 1');
    const renamed = patchGroup(grouped, 'G', (group) => ({ ...group, title: 'Portraits' }));
    expect(describeGroupEdit(grouped, renamed)).toBe('Renamed group Group 1 to Portraits');
    expect(describeGroupEdit(grouped, moveGroup(grouped, 'G', 120, 40))).toBe('Moved Group 1');
  });

  it('leaves card edits to describeEdit (null)', () => {
    const grouped = nestIntoGroup([card('a', 0, 0), card('b', 400, 0)], ['a', 'b'], { id: 'G', title: 'Group 1' });
    const cardMoved = grouped.map((node) => (node.id === 'a' ? { ...node, x: 30 } : node));
    expect(describeGroupEdit(grouped, cardMoved)).toBeNull();
    const cardEdited = grouped.map((node) => (node.id === 'a' ? { ...node, params: { prompt: 'x' } } : node));
    expect(describeGroupEdit(grouped, cardEdited)).toBeNull();
    expect(describeGroupEdit(grouped, grouped)).toBeNull();
  });
});

describe('B9 — groupHeader.ts reuses groupTree.ts geometry (no copies)', () => {
  it('has no private tight-fit / drawn-box / snug-walk copies', () => {
    const source = readFileSync(new URL('../../lib/pipeline/groupHeader.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/function (tightFrame|tightAround|drawnBox|roundRect)\b/);
    expect(source).not.toMatch(/isSnug\(/);
    expect(source).toMatch(/changeGroupAndRefitAncestors/);
  });
});
