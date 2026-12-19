// R19 FIX lane CUT-UI — Q8 (large-view Undo/Redo, number-field ⌘Z), ADV-07..11 editor polish, ADV-10 short warnings.
// Each `before` comment names what the R19 code did (these cases fail on 575376b: the helpers did not exist and the
// old rules gave the observed bug).
import { describe, expect, it } from 'vitest';
import {
  CUT_TOOLS, LEVEL_DEG, closesOnRelease, dragHandle, edgeBandAt, edgeLineAxis, fieldUndo, isCircleBox, levelPlumb, lineAngle,
  linePts, makeLine, makeShape, shapeBox,
} from '@/components/workshop/cut/editorRules';
import { shortWarning, shortWarnings } from '@/components/workshop/cut/faceWords';
import { cutFacts, cutPlan, specFromParams } from '@/lib/cut/plan';
import { cutSourcesOf } from '@/components/workshop/cut/cutSources';
import type { PipelineNode } from '@/types/pipeline';


const S = { w: 800, h: 600 };

describe('Q8 / ADV-02 — ⌘Z in a cut number field = field text only', () => {
  const z = { z: true, shift: false, mod: true };
  const sz = { z: true, shift: true, mod: true };
  it('typed but not committed: ⌘Z puts the saved value back (no store write)', () => {
    expect(fieldUndo(z, '7', '3', null)).toEqual({ act: 'revert', text: '3', typed: '7' });
  });
  it('committed (text = saved): ⌘Z is blocked — the browser never reverts the text to an older value that blur would save', () => {
    // before: native text undo turned "3" back into "2" and the next blur committed "Changed the grid to 2 × 2"
    expect(fieldUndo(z, '3', '3', null)).toEqual({ act: 'block' });
  });
  it('⇧⌘Z after a field undo brings the typed text back; otherwise blocked', () => {
    expect(fieldUndo(sz, '3', '3', '7')).toEqual({ act: 'redo', text: '7' });
    expect(fieldUndo(sz, '3', '3', null)).toEqual({ act: 'block' });
  });
  it('other keys pass', () => {
    expect(fieldUndo({ z: false, shift: false, mod: true }, '3', '3', null)).toEqual({ act: 'none' });
    expect(fieldUndo({ z: true, shift: false, mod: false }, '3', '3', null)).toEqual({ act: 'none' });
  });
});

describe('ADV-07 — lines within 1° snap level / plumb', () => {
  it('the walk line (15 %, 34.5 %) → (85 %, 35 %) becomes level at the pressed y', () => {
    const a = { x: 0.15 * 800, y: 0.345 * 600 }; const b = { x: 0.85 * 800, y: 0.351 * 600 };
    expect(lineAngle(a, b)).toBeGreaterThan(0); // before: stayed 0.3°
    const lp = levelPlumb(a, b);
    expect(lp.lock).toBe('h');
    const l = makeLine(a, lp.b, S)!;
    const [p, q] = linePts(l, S);
    expect(lineAngle(p, q)).toBe(0);
    expect(p.y).toBeCloseTo(a.y, 6);
  });
  it('near-plumb → plumb; 2° stays slanted; tolerance is 1°', () => {
    expect(LEVEL_DEG).toBe(1);
    const a = { x: 400, y: 0 };
    const b1 = { x: 400 + Math.tan((0.9 * Math.PI) / 180) * 600, y: 600 };
    expect(levelPlumb(a, b1).lock).toBe('v');
    const b2 = { x: 400 + Math.tan((2 * Math.PI) / 180) * 600, y: 600 };
    expect(levelPlumb(a, b2).lock).toBeUndefined();
    // right-to-left drags too
    expect(levelPlumb({ x: 700, y: 300 }, { x: 100, y: 305 }).lock).toBe('h');
  });
  it('re-angling a line by its end handle levels it too (snap on)', () => {
    const l = makeLine({ x: 0, y: 100 }, { x: 800, y: 300 }, S)!;
    const t = dragHandle(l, 'b', { x: 800, y: 105 }, S, false, true);
    const [p, q] = linePts(t as typeof l, S);
    expect(lineAngle(p, q)).toBe(0);
    const free = dragHandle(l, 'b', { x: 800, y: 105 }, S, false, false);
    const [p2, q2] = linePts(free as typeof l, S);
    expect(lineAngle(p2, q2)).not.toBe(0);
  });
});

describe('ADV-08 — a line dragged in from the left edge is horizontal', () => {
  it('left / right edge start → horizontal; top / bottom → vertical; corner follows the drag', () => {
    expect(edgeBandAt(3, 0.8 * 600, 800, 600, 12)).toBe('lr'); // the walk: 3 px in at y 80 %
    expect(edgeLineAxis({ x: 3, y: 480 }, { x: 320, y: 480 }, 'lr')).toBe('h'); // before: a vertical line at x 40 %
    expect(edgeBandAt(400, 5, 800, 600, 12)).toBe('tb');
    expect(edgeLineAxis({ x: 400, y: 5 }, { x: 400, y: 300 }, 'tb')).toBe('v');
    expect(edgeBandAt(4, 4, 800, 600, 12)).toBe('corner');
    expect(edgeLineAxis({ x: 4, y: 4 }, { x: 200, y: 30 }, 'corner')).toBe('h');
    expect(edgeLineAxis({ x: 4, y: 4 }, { x: 30, y: 200 }, 'corner')).toBe('v');
    expect(edgeBandAt(400, 300, 800, 600, 12)).toBeNull();
  });
  it('the Line hint says what an edge start does', () => {
    expect(CUT_TOOLS.find((t) => t.id === 'line')!.help).toMatch(/Start at an edge = straight across the way you drag/);
  });
});

describe('ADV-09 — a circle reads as one diameter', () => {
  it('a Shift circle on 800 × 600 is a circle box (w = h px) — 45 % of the width', () => {
    const c = makeShape('ellipse', { x: 100, y: 100, w: 360, h: 360 }, S);
    const b = shapeBox(c, S);
    expect(isCircleBox(b)).toBe(true);
    expect(Math.round((b.w / S.w) * 1000) / 10).toBe(45); // "⌀ 45 %"
    expect(isCircleBox(shapeBox(makeShape('ellipse', { x: 0, y: 0, w: 360, h: 200 }, S), S))).toBe(false);
  });
});

describe('ADV-11 — freehand closes on release', () => {
  it('one fluid drag from a fresh start closes even when it ends away from the start dot', () => {
    // before: 38 points, released 20 px from the start → stayed open
    expect(closesOnRelease({ fluid: true, points: 38, startedFresh: true, nearStart: false })).toBe(true);
  });
  it('after click corners it closes only on the start dot; clicks alone never close', () => {
    expect(closesOnRelease({ fluid: true, points: 8, startedFresh: false, nearStart: false })).toBe(false);
    expect(closesOnRelease({ fluid: true, points: 8, startedFresh: false, nearStart: true })).toBe(true);
    expect(closesOnRelease({ fluid: false, points: 8, startedFresh: true, nearStart: true })).toBe(false);
    expect(closesOnRelease({ fluid: true, points: 2, startedFresh: true, nearStart: false })).toBe(false);
  });
  it('the Freehand hint says it closes when you let go', () => {
    expect(CUT_TOOLS.find((t) => t.id === 'freehand')!.help).toMatch(/closes when you let go/);
  });
});

describe('ADV-10 — card subtitle warnings in short form', () => {
  it('the 800 ÷ 3 warning reads "pieces ±1 px" and the full facts keep the long sentence', () => {
    const spec = specFromParams({ cuts: [{ id: 'g', kind: 'grid', rows: 3, cols: 3 }] });
    const plan = cutPlan(spec, [{ w: 800, h: 600 }]);
    const w = plan.warnings.find((x) => /differ by 1 px/.test(x));
    expect(w).toBeTruthy();
    expect(shortWarning(w!)).toBe('pieces ±1 px');
    expect(cutFacts(plan)).toContain(w!);
    expect(cutFacts({ ...plan, warnings: [] })).not.toContain('differ');
  });
  it('known and unknown warnings', () => {
    expect(shortWarning('JPG has no transparency — filled with white')).toBe('JPG: no transparency');
    expect(shortWarning('3 pieces are empty — skipped')).toBe('3 empty skipped');
    expect(shortWarning('1 piece is empty — skipped')).toBe('1 empty skipped');
    expect(shortWarning('lines are not used for one picture')).toBe('lines unused');
    expect(shortWarning('300 pieces · the next card gets the latest 256 — all 300 are saved')).toBe('next card gets 256');
    // P-CUT-1 (integrate): every piece goes on — the card only SHOWS the latest 256.
    expect(shortWarning('300 pieces · the card shows the latest 256 — all 300 are saved and go on')).toBe('card shows 256');
    expect(shortWarning('a brand new warning (with detail)')).toBe('a brand new warning');
    expect(shortWarning('x'.repeat(40)).length).toBeLessThanOrEqual(28);
    expect(shortWarnings(['lines are not used for one picture', '1 piece is empty — skipped'])).toBe('lines unused +1');
    expect(shortWarnings([])).toBeNull();
  });
});

describe('Q4 (CUT lane API) — the editor sizes an import by its ORIGINAL, shows the working copy', () => {
  it('meta.masterUrl + originalWidth/Height → w/h of the original; src stays the working copy', () => {
    const imp = { id: 'i', type: 'import', title: 'Import', params: {}, variants: [
      { id: 'v1', image: '/generated/imp-1-v1.webp', meta: { width: 2048, height: 1536, masterUrl: '/generated/imp-1.png', originalWidth: 4000, originalHeight: 3000 } },
    ], activeVariantId: 'v1' } as unknown as PipelineNode;
    const cut = { id: 'c', type: 'cut', title: 'Cut', params: {}, variants: [] } as unknown as PipelineNode;
    const [s] = cutSourcesOf(cut, [imp, cut], [{ id: 'e', from: 'i', fromPort: 'out', to: 'c', toPort: 'image', type: 'image' } as never]);
    expect(s.src).toBe('/generated/imp-1-v1.webp'); // before: w/h 2048 × 1536 (the working copy)
    expect([s.w, s.h]).toEqual([4000, 3000]);
    expect(s.measure).toBe('/generated/imp-1.png');
  });
});
