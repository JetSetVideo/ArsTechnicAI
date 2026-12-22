// R19 lane CUT-UI — pure editor rules (components/workshop/cut/editorRules.ts).
import { describe, expect, it } from 'vitest';
import {
  borderToBorder, boxFromDrag, closesAt, constrainAngle, cycleSelection, dragHandle, escapeStep, freehandFields, freehandPts,
  gestureLabel, hitMark, lineAngle, lineFields, linePts, makeFreehand, makeGrid, makeLine, makeShape, markName, moveMark,
  nudge, pickMark, shapeBox, shapeFields, snapBoxShift, snapPoint, snapTargets, toolForKey, toPct, fromPct,
} from '@/components/workshop/cut/editorRules';
import type { CutShape } from '@/lib/cut/types';

const S = { w: 600, h: 800 };

describe('tools and keys (CUT-DESIGN §3)', () => {
  it('V \\ G M L pick the five tools', () => {
    expect(['v', '\\', 'g', 'm', 'l'].map(toolForKey)).toEqual(['select', 'line', 'grid', 'shape', 'freehand']);
    expect(toolForKey('b')).toBeNull();
  });
  it('Esc drops drawing → tool → selection → closes', () => {
    expect(escapeStep({ drawing: true, tool: 'line', selected: 1 })).toBe('drawing');
    expect(escapeStep({ drawing: false, tool: 'line', selected: 1 })).toBe('tool');
    expect(escapeStep({ drawing: false, tool: 'select', selected: 1 })).toBe('selection');
    expect(escapeStep({ drawing: false, tool: 'select', selected: 0 })).toBe('close');
  });
});

describe('lines run border to border', () => {
  it('a short horizontal drag spans the whole width', () => {
    const e = borderToBorder({ x: 100, y: 200 }, { x: 150, y: 200 }, S)!;
    expect(e[0]).toEqual({ x: 0, y: 200 });
    expect(e[1]).toEqual({ x: 600, y: 200 });
  });
  it('a slanted drag ends on two borders', () => {
    const e = borderToBorder({ x: 300, y: 400 }, { x: 310, y: 410 }, S)!;
    for (const p of e) expect(p.x === 0 || p.x === 600 || p.y === 0 || p.y === 800).toBe(true);
  });
  it('Shift snaps to 0 / 45 / 90°', () => {
    expect(lineAngle({ x: 0, y: 0 }, constrainAngle({ x: 0, y: 0 }, { x: 100, y: 8 }))).toBe(0);
    expect(lineAngle({ x: 0, y: 0 }, constrainAngle({ x: 0, y: 0 }, { x: 100, y: 90 }))).toBe(45);
    expect(lineAngle({ x: 0, y: 0 }, constrainAngle({ x: 0, y: 0 }, { x: 5, y: 100 }))).toBe(90);
  });
  it('stored line is fractions of w / h and moves stay border to border', () => {
    const l = makeLine({ x: 10, y: 400 }, { x: 20, y: 400 }, S)!;
    expect(l.a).toEqual({ x: 0, y: 0.5 });
    expect(l.b).toEqual({ x: 1, y: 0.5 });
    const m = moveMark(l, 0, 80, S) as typeof l;
    expect(linePts(m, S)[0].y).toBeCloseTo(480);
    expect(m.a.x).toBe(0);
  });
  it('dragging an end re-angles the line', () => {
    const l = makeLine({ x: 0, y: 400 }, { x: 600, y: 400 }, S)!;
    const t = dragHandle(l, 'b', { x: 600, y: 0 }, S);
    const [a, b] = linePts(t as typeof l, S);
    expect(lineAngle(a, b)).not.toBe(0);
  });
});

describe('shapes (short-side units, Shift / ⌥)', () => {
  it('Shift makes a circle on a portrait picture, stored with w = h', () => {
    const b = boxFromDrag({ x: 100, y: 100 }, { x: 300, y: 220 }, { shift: true }, S);
    expect(b.w).toBe(b.h);
    const sh = makeShape('ellipse', b, S);
    expect(sh.w).toBe(sh.h);
    expect(sh.keep).toBe(true);
  });
  it('⌥ draws from the centre', () => {
    const b = boxFromDrag({ x: 300, y: 400 }, { x: 350, y: 450 }, { alt: true }, S);
    expect(b).toEqual({ x: 250, y: 350, w: 100, h: 100 });
  });
  it('px box ⇄ stored fields round-trip', () => {
    const f = shapeFields({ x: 60, y: 80, w: 120, h: 240 }, S);
    expect(f.cx).toBeCloseTo(0.2); expect(f.cy).toBeCloseTo(0.25); expect(f.w).toBeCloseTo(0.2); expect(f.h).toBeCloseTo(0.4);
    const sh = { id: 's', kind: 'rect', keep: true, ...f } as CutShape;
    const b = shapeBox(sh, S);
    expect(b.x).toBeCloseTo(60); expect(b.w).toBeCloseTo(120); expect(b.h).toBeCloseTo(240);
  });
  it('a corner drag resizes, Shift keeps the ratio', () => {
    const sh = makeShape('rect', { x: 100, y: 100, w: 200, h: 100 }, S);
    const r = dragHandle(sh, 'se', { x: 500, y: 150 }, S, true) as CutShape;
    const b = shapeBox(r, S);
    expect(b.w / b.h).toBeCloseTo(2);
  });
  it('freehand keeps its outline in px', () => {
    const pts = [{ x: 100, y: 100 }, { x: 300, y: 120 }, { x: 200, y: 400 }];
    const f = makeFreehand(pts, S)!;
    const back = freehandPts(f, S);
    back.forEach((p, i) => { expect(p.x).toBeCloseTo(pts[i].x, 0); expect(p.y).toBeCloseTo(pts[i].y, 0); });
    expect(freehandFields(pts, S).points).toHaveLength(3);
    expect(closesAt(pts, { x: 103, y: 98 }, 8)).toBe(true);
    expect(makeFreehand(pts.slice(0, 2), S)).toBeNull();
  });
});

describe('snapping', () => {
  it('snaps to the centre line and borders within tolerance', () => {
    const t = snapTargets([], S);
    expect(snapPoint({ x: 297, y: 5 }, t, 6).p).toEqual({ x: 300, y: 0 });
    expect(snapPoint({ x: 280, y: 50 }, t, 6).p).toEqual({ x: 280, y: 50 });
  });
  it('snaps to grid lines and shape edges, never to the mark being edited', () => {
    const g = makeGrid(3, 3);
    const sh = makeShape('rect', { x: 100, y: 100, w: 50, h: 50 }, S);
    const t = snapTargets([g, sh], S);
    expect(snapPoint({ x: 203, y: 267 }, t, 6).p).toEqual({ x: 200, y: 800 / 3 });
    expect(snapBoxShift({ x: 147, y: 500, w: 20, h: 20 }, t, 6).dx).toBeCloseTo(3, 1);
    expect(snapTargets([sh], S, [sh.id]).xs).toEqual([0, 300, 600]);
  });
});

describe('selection and words', () => {
  it('picks lines before shapes, the smallest shape first', () => {
    const big = makeShape('rect', { x: 0, y: 0, w: 400, h: 400 }, S);
    const small = makeShape('ellipse', { x: 100, y: 100, w: 100, h: 100 }, S);
    const l = makeLine({ x: 0, y: 150 }, { x: 600, y: 150 }, S)!;
    expect(pickMark([big, small], { x: 150, y: 150 }, S, 4)).toBe(small.id);
    expect(pickMark([big, small, l], { x: 150, y: 151 }, S, 4)).toBe(l.id);
    expect(pickMark([big], { x: 550, y: 700 }, S, 4)).toBeNull();
    expect(hitMark(makeGrid(2, 2), { x: 300, y: 10 }, S, 3)).toBe(true);
  });
  it('names marks by kind and order; one label per gesture', () => {
    const a = makeShape('ellipse', { x: 0, y: 0, w: 10, h: 10 }, S);
    const b = makeShape('ellipse', { x: 20, y: 0, w: 10, h: 10 }, S);
    expect(markName(b, [a, b])).toBe('ellipse 2');
    expect(markName(makeGrid(3, 3), [])).toBe('3 × 3 grid');
    expect(gestureLabel('add', 'line', 'Cut')).toBe('Added a line on Cut');
    expect(gestureLabel('add', 'ellipse', 'Cut')).toBe('Added an ellipse on Cut');
    expect(gestureLabel('move', 'ellipse 2', 'Cut')).toBe('Moved ellipse 2 on Cut');
    expect(gestureLabel('delete', 'x', 'Cut', 3)).toBe('Removed 3 cuts from Cut');
  });
  it('Tab cycles, arrows nudge 1 / 10 px', () => {
    const m = [makeGrid(2, 2), makeGrid(3, 3)];
    expect(cycleSelection(m, null, false)).toBe(m[0].id);
    expect(cycleSelection(m, m[0].id, true)).toBe(m[1].id);
    expect(nudge('ArrowLeft', true)).toEqual({ dx: -10, dy: 0 });
    expect(nudge('a', false)).toBeNull();
  });
  it('% ⇄ px', () => {
    expect(toPct(150, 600)).toBe(25);
    expect(fromPct(25, 800)).toBe(200);
    expect(lineFields({ x: 0, y: 200 }, { x: 600, y: 200 }, S).a.y).toBe(0.25);
  });
});

// ── card words + wired sources ──
import { faceWords } from '@/components/workshop/cut/faceWords';
import { cutSourcesOf } from '@/components/workshop/cut/cutSources';
import { sectionOfCutField } from '@/components/workshop/cut/cutFields';
import { cutPlan, cutSentence, specFromParams } from '@/lib/cut/plan';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';

describe('card sentence words (engine → SentenceFace)', () => {
  it('chips keep their field, plain words are plain, the colon sticks to the chip', () => {
    const spec = specFromParams({ cuts: [makeShape('ellipse', { x: 100, y: 100, w: 200, h: 200 }, S)] });
    const plan = cutPlan(spec, [S]);
    const w = faceWords(cutSentence(spec, plan, { name: 'Portrait', count: 1 }));
    const text = w.map((x) => x.text).join(' ');
    expect(text).toMatch(/^Cut Portrait: keep 1 ellipse → 1 piece/);
    expect(text).not.toContain(' : ');
    expect(w.find((x) => x.field === 'source')?.text).toBe('Portrait:');
    expect(w.filter((x) => x.plain).every((x) => x.field.startsWith('plain-'))).toBe(true);
    expect(w.find((x) => x.field === 'format')?.dim).toBe(true);
  });
  it('the empty card asks (dim), never errors', () => {
    const spec = specFromParams({});
    const w = faceWords(cutSentence(spec, cutPlan(spec, []), { count: 0 }));
    expect(w.find((x) => x.field === 'source')?.dim).toBe(true);
  });
  it('every face field opens a panel section', () => {
    for (const f of ['source', 'cuts', 'pieces', 'fit', 'background', 'format', 'large']) expect(sectionOfCutField(f)).toBeTruthy();
  });
});

describe('piece hover follows the piece boxes', () => {
  it('a point inside a piece is that piece, and a gutter hands off to the nearer piece', async () => {
    const { pieceAt } = await import('@/lib/cut/hit');
    const pieces = [
      { piece: 1, box: { x: 0, y: 0, w: 463, h: 384 } },
      { piece: 2, box: { x: 463, y: 0, w: 452, h: 384 } },
      { piece: 3, box: { x: 915, y: 0, w: 461, h: 384 } },
      { piece: 4, box: { x: 0, y: 384, w: 463, h: 384 } },
      { piece: 5, box: { x: 463, y: 384, w: 452, h: 384 } },
      { piece: 6, box: { x: 915, y: 384, w: 461, h: 384 } },
    ];
    expect(pieceAt(20, 20, pieces)).toBe(1);
    expect(pieceAt(470, 20, pieces)).toBe(2);
    expect(pieceAt(470, 400, pieces)).toBe(5);
    expect(pieceAt(1000, 400, pieces)).toBe(6);
    // Crossing the vertical edge between piece 1 and piece 2, and the horizontal edge between piece 2 and piece 5.
    expect(pieceAt(462, 100, pieces)).toBe(1);
    expect(pieceAt(464, 100, pieces)).toBe(2);
    expect(pieceAt(500, 383, pieces)).toBe(2);
    expect(pieceAt(500, 385, pieces)).toBe(5);
    expect(pieceAt(-80, -80, pieces)).toBeNull();
  });
});

describe('wired pictures', () => {
  const v = (id: string, w = 600, h = 800) => ({ id, label: id, image: `/generated/${id}.png`, meta: { width: w, height: h, name: `${id}.png` }, createdAt: 0 });
  it('an Import of N gives every picture (names without extension); another card gives its front version', () => {
    const imp = { id: 'i', type: 'import', title: 'Import', params: {}, variants: [v('a'), v('b'), v('c')], activeVariantId: 'a' } as unknown as PipelineNode;
    const gen = { id: 'g', type: 'generate', title: 'Gen', params: {}, variants: [v('x'), v('y')], activeVariantId: 'y' } as unknown as PipelineNode;
    const cut = { id: 'c', type: 'cut', title: 'Cut', params: {}, variants: [] } as unknown as PipelineNode;
    const e = (from: string) => ({ id: `e-${from}`, from, fromPort: 'out', to: 'c', toPort: 'image', type: 'image' }) as PipelineEdge;
    expect(cutSourcesOf(cut, [imp, cut], [e('i')]).map((s) => s.name)).toEqual(['a', 'b', 'c']);
    expect(cutSourcesOf(cut, [gen, cut], [e('g')]).map((s) => s.variantId)).toEqual(['y']);
    expect(cutSourcesOf(cut, [{ ...gen, outputAll: true } as PipelineNode, cut], [e('g')])).toHaveLength(2);
    expect(cutSourcesOf(cut, [imp, cut], [])).toEqual([]);
  });
});
