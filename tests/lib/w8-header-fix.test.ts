import { describe, it, expect } from 'vitest';
import {
  fitGroup, foldGroupAndRefit, foldedPlateSize, groupInfo, groupTree, isSnug, nestIntoGroup, patchGroup, setGroupCollapsed,
} from '@/lib/pipeline/groupTree';
import { cornerScale, headerCompact, headerScale } from '@/components/workshop/flow/GroupPlates';
import { toolsNudgeX } from '@/components/workshop/flow/GroupToolbar';
import {
  deleteConfirmText, deleteNeedsConfirm, isCanvasDeleteKey, type DeleteKeyEvent, type DeleteTarget,
} from '@/components/workshop/flow/useCanvasSelection';
import type { PipelineNode } from '@/types/pipeline';

const card = (id: string, x: number, y: number): PipelineNode => ({
  id, type: 'image-edit', stage: 'visual', title: id, params: {}, status: 'idle', variants: [], inLane: false, x, y,
} as unknown as PipelineNode);

/** G(Sub(a,b), c) — both plates fitted snug. */
function snugNested(): PipelineNode[] {
  let nodes = nestIntoGroup([card('a', 0, 0), card('b', 0, 400), card('c', 500, 0)], ['a', 'b', 'c'], { id: 'G', title: 'G' });
  nodes = nestIntoGroup(nodes, ['a', 'b'], { id: 'Sub', title: 'Sub' });
  return fitGroup(nodes, 'G');
}
const frameOf = (nodes: PipelineNode[], id: string) => groupTree(nodes).find((e) => e.id === id)!.frame;

describe('fix 1 — corner targets counter-scaled', () => {
  it('max(1, 1/zoom), capped at 3', () => {
    expect(cornerScale(1)).toBe(1);
    expect(cornerScale(2)).toBe(1);
    expect(cornerScale(0.5)).toBe(2);
    expect(cornerScale(0.45)).toBeCloseTo(2.222, 3);
    expect(cornerScale(0.25)).toBe(3);
    expect(cornerScale(0.1)).toBe(3);
  });
  it('the drawn target is ≥ 16 screen px down to zoom 1/3', () => {
    for (const z of [0.34, 0.35, 0.45, 0.5, 0.6, 0.8, 1, 1.5, 2]) expect(16 * cornerScale(z) * z).toBeGreaterThanOrEqual(15.99);
  });
});

describe('fix 2 — toolbar always inside the canvas', () => {
  const canvas = { left: 264, right: 1440 };
  it('a toolbar wider than its plate near the left edge is clamped, not cut (j-ux: tools.x 242 < canvas 264)', () => {
    const tools = { left: 242, right: 242 + 534 };
    const plate = { left: 380, right: 380 + 259 };
    const x = toolsNudgeX(tools, plate, canvas);
    expect(tools.left + x).toBe(272);
  });
  it('… and near the right edge', () => {
    const x = toolsNudgeX({ left: 1200, right: 1700 }, { left: 1300, right: 1600 }, canvas);
    expect(1700 + x).toBe(1432);
  });
  it('a centred toolbar wider than the plate stays centred when it fits', () => {
    expect(toolsNudgeX({ left: 500, right: 900 }, { left: 600, right: 800 }, canvas)).toBe(0);
  });
  it('wide plate partly off-screen: still slides into the visible part', () => {
    const x = toolsNudgeX({ left: 100, right: 500 }, { left: -900, right: 1700 }, canvas);
    expect(100 + x).toBeGreaterThanOrEqual(272);
  });
  it('canvas narrower than the tools: the left edge wins (Rename stays reachable)', () => {
    const x = toolsNudgeX({ left: 0, right: 2000 }, { left: 0, right: 3000 }, canvas);
    expect(0 + x).toBe(272);
  });
});

describe('fix 3 — header counter-scaled, fold hit box', () => {
  it('max(1, 0.9/zoom), capped at 3', () => {
    expect(headerScale(1)).toBe(1);
    expect(headerScale(0.9)).toBe(1);
    expect(headerScale(0.5)).toBeCloseTo(1.8);
    expect(headerScale(0.2)).toBe(3);
  });
  it('title (0.72 rem = 11.52 px) ≥ 10 screen px and fold button (36 px box) ≥ 28 screen px from 35 % to 200 %', () => {
    for (const z of [0.3, 0.35, 0.4, 0.45, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.5, 2]) {
      expect(11.52 * headerScale(z) * z).toBeGreaterThanOrEqual(10.36);
      expect(36 * headerScale(z) * z).toBeGreaterThanOrEqual(32.39);
    }
  });
});

describe('fix 3 — compact header on narrow plates at overview zoom', () => {
  it('never at k = 1; compact / very compact by the pre-scale room', () => {
    expect(headerCompact(200, 1)).toBeNull();
    expect(headerCompact(720, headerScale(0.5))).toBeNull(); // 400 px of room
    expect(headerCompact(720, headerScale(0.35))).toBe('1'); // 280
    expect(headerCompact(324, headerScale(0.5))).toBe('1'); // 180
    expect(headerCompact(324, headerScale(0.35))).toBe('2'); // 126
  });
});

describe('fix 5/6 — delete confirm and Delete key', () => {
  const group1: DeleteTarget = { kind: 'group', ids: ['a'], label: 'Solo' };
  it('a ONE-card group delete always confirms (critic D5)', () => {
    expect(deleteNeedsConfirm(group1)).toBe(true);
    expect(deleteNeedsConfirm({ kind: 'lane', ids: ['a'], label: 'Visual' })).toBe(true);
  });
  it('cards: several confirm; one card only from the keyboard', () => {
    expect(deleteNeedsConfirm({ kind: 'nodes', ids: ['a', 'b'], label: '2 nodes' })).toBe(true);
    expect(deleteNeedsConfirm({ kind: 'nodes', ids: ['a'], label: 'a' })).toBe(false);
    expect(deleteNeedsConfirm({ kind: 'nodes', ids: ['a'], label: 'a' }, true)).toBe(true);
  });
  it('the wording says the pictures stay (G2)', () => {
    expect(deleteConfirmText({ kind: 'group', ids: ['a', 'b'], label: 'Outer' }))
      .toBe("Delete Outer from the canvas?\n\nIts pictures stay in this project's folder in the Explorer. Undo brings the cards back.");
    expect(deleteConfirmText(group1)).toContain("Its pictures stay in this project's folder in the Explorer");
    expect(deleteConfirmText(group1)).toContain('Undo brings the card back.');
  });

  const el = (tagName: string, inside: string[] = [], extra: Partial<DeleteKeyEvent['target']> = {}) => ({
    tagName, isContentEditable: false, closest: (sel: string) => (inside.some((s) => sel.includes(s)) ? {} : null), ...extra,
  });
  const ev = (key: string, target: DeleteKeyEvent['target'], mods: Partial<DeleteKeyEvent> = {}): DeleteKeyEvent => ({ key, target, ...mods });
  const inCanvas = () => true;
  it('Delete and Backspace on the canvas / a group header / body fire', () => {
    expect(isCanvasDeleteKey(ev('Delete', el('DIV')), inCanvas)).toBe(true);
    expect(isCanvasDeleteKey(ev('Backspace', el('DIV')), inCanvas)).toBe(true);
    expect(isCanvasDeleteKey(ev('Backspace', el('BODY')), () => false)).toBe(true);
    expect(isCanvasDeleteKey(ev('Delete', el('BUTTON', ['data-canvas-overlay', 'data-group-tools'])), inCanvas)).toBe(true);
  });
  it('text fields, contentEditable, layers list, panels, outside the canvas, modifiers: ignored', () => {
    expect(isCanvasDeleteKey(ev('Backspace', el('INPUT')), inCanvas)).toBe(false);
    expect(isCanvasDeleteKey(ev('Backspace', el('TEXTAREA')), inCanvas)).toBe(false);
    expect(isCanvasDeleteKey(ev('Backspace', el('SELECT')), inCanvas)).toBe(false);
    expect(isCanvasDeleteKey(ev('Backspace', el('DIV', [], { isContentEditable: true })), inCanvas)).toBe(false);
    expect(isCanvasDeleteKey(ev('Delete', el('LI', ['data-layer-tree'])), inCanvas)).toBe(false);
    expect(isCanvasDeleteKey(ev('Delete', el('BUTTON', ['data-canvas-overlay'])), inCanvas)).toBe(false);
    expect(isCanvasDeleteKey(ev('Delete', el('BUTTON')), () => false)).toBe(false);
    expect(isCanvasDeleteKey(ev('Backspace', el('DIV'), { metaKey: true }), inCanvas)).toBe(false);
    expect(isCanvasDeleteKey(ev('Delete', el('DIV'), { defaultPrevented: true }), inCanvas)).toBe(false);
    expect(isCanvasDeleteKey(ev('x', el('DIV')), inCanvas)).toBe(false);
  });
});

describe('fix 7 — folding a subgroup refits a snug parent (one write)', () => {
  it('snug parent shrinks around the deck; unfolding grows it back to the same tight frame', () => {
    const start = snugNested();
    expect(isSnug(start, 'G')).toBe(true);
    const before = frameOf(start, 'G');
    const folded = foldGroupAndRefit(start, 'Sub', true);
    expect(groupInfo(folded, 'Sub')!.collapsed).toBe(true);
    const after = frameOf(folded, 'G');
    expect(after.h).toBeLessThan(before.h);
    // tight around the deck (+ card c): margins equal to a fresh fit
    expect(after).toEqual(frameOf(fitGroup(setGroupCollapsed(start, 'Sub', true), 'G'), 'G'));
    expect(groupInfo(folded, 'G')!.frame).toEqual(after);
    expect(isSnug(folded, 'G')).toBe(true);
    const deck = foldedPlateSize(2);
    expect(after.h).toBeGreaterThanOrEqual(deck.h);
    const reopened = foldGroupAndRefit(folded, 'Sub', false);
    expect(frameOf(reopened, 'G')).toEqual(before);
  });
  it('a LOOSE parent (user framed it) is left alone', () => {
    const loose = patchGroup(snugNested(), 'G', (g) => ({ ...g, frame: { ...g.frame!, w: g.frame!.w + 300 } }));
    expect(isSnug(loose, 'G')).toBe(false);
    const folded = foldGroupAndRefit(loose, 'Sub', true);
    expect(groupInfo(folded, 'G')!.frame).toEqual(groupInfo(loose, 'G')!.frame);
  });
  it('chains up through snug grandparents, stops at the first loose one', () => {
    let nodes = nestIntoGroup([card('a', 0, 0), card('b', 0, 400), card('c', 500, 0), card('d', 1000, 0)], ['a', 'b', 'c', 'd'], { id: 'Top', title: 'Top' });
    nodes = nestIntoGroup(nodes, ['a', 'b', 'c'], { id: 'G', title: 'G' });
    nodes = nestIntoGroup(nodes, ['a', 'b'], { id: 'Sub', title: 'Sub' });
    nodes = fitGroup(nodes, 'Top');
    const top0 = frameOf(nodes, 'Top');
    const folded = foldGroupAndRefit(nodes, 'Sub', true);
    expect(frameOf(folded, 'Top').h).toBeLessThan(top0.h);
    const looseTop = patchGroup(nodes, 'Top', (g) => ({ ...g, frame: { ...g.frame!, h: g.frame!.h + 200 } }));
    const folded2 = foldGroupAndRefit(looseTop, 'Sub', true);
    expect(groupInfo(folded2, 'Top')!.frame).toEqual(groupInfo(looseTop, 'Top')!.frame);
    expect(frameOf(folded2, 'G').h).toBeLessThan(frameOf(looseTop, 'G').h);
  });
  it('cards never move; sibling subgroup frames untouched; no-op returns the same array', () => {
    const start = snugNested();
    const folded = foldGroupAndRefit(start, 'Sub', true);
    expect(folded.map((n) => [n.x, n.y])).toEqual(start.map((n) => [n.x, n.y]));
    expect(foldGroupAndRefit(folded, 'Sub', true)).toBe(folded);
    expect(foldGroupAndRefit(start, 'nope', true)).toBe(start);
  });
  it('a top-level fold behaves like setGroupCollapsed', () => {
    const start = snugNested();
    expect(foldGroupAndRefit(start, 'G', true)).toEqual(setGroupCollapsed(start, 'G', true));
  });
});
