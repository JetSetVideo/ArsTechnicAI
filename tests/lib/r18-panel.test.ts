// R18 lane PANEL (N6 panel order + frame editor + Output block + no Expand & save, N7 Last saved in Versions).
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { resizeLayout, resizeSettings } from '../../lib/expand/resize';
import { resizePlan } from '../../lib/expand/plan';
import { focusFromRect } from '../../lib/expand/plan';
import {
  anchorFromPicture, clampFrame, dragKindOf, dragLabel, frameInPicture, frameSummary, HIDDEN_PARAMS, moveFrame,
  placementOf, rectFromFrame, resizeFrame, resizeModeOf, resizeModePatch, resizeOutputSummary, resizePicture,
  RESIZE_SECTION_OPEN, RESIZE_SECTIONS, saveToWord, sectionOfResizeField, stepAnchor, swapRatioPatch, viewBox,
  requestResizeField, currentResizeField,
} from '../../components/workshop/expand/frameRules';
import { commitPatch } from '../../components/workshop/expand/frameCommit';
import { lastSavedLine } from '../../components/workshop/expand/ResizeVersionsHead';

const read = (p: string) => readFileSync(p, 'utf8');
const close = (a: number, b: number, eps = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe('N2/N6 · modes come from PLAN, one patch per switch', () => {
  it('stored fit → mode; new cards (crop) = Fit; legacy (no fit) = Extend', () => {
    expect(resizeModeOf({ fit: 'extend' })).toBe('extend');
    expect(resizeModeOf({ fit: 'crop' })).toBe('fit');
    expect(resizeModeOf({ fit: 'fit' })).toBe('fit');
    expect(resizeModeOf({ fit: 'zoom' })).toBe('zoom');
    expect(resizeModeOf({ fit: 'scale' })).toBe('scale');
    expect(resizeModeOf({})).toBe('extend');
  });
  it('switching mode = ONE patch; Fit keeps bands; a drag patch never carries `fit`', () => {
    expect(resizeModePatch('zoom', { fit: 'crop', outputSize: '2K' })).toEqual({ fit: 'zoom' });
    expect(resizeModePatch('fit', { fit: 'fit', outputSize: '2K' })).toEqual({ fit: 'fit' });
    expect(resizeModePatch('fit', { fit: 'zoom', outputSize: '2K' })).toEqual({ fit: 'crop' });
  });
});

describe('N6 · shape swap (landscape ↔ portrait)', () => {
  it('turns listed ratios, keeps 2.39:1 exact through Custom, refuses square/keep', () => {
    expect(swapRatioPatch({ ratio: '16:9' })).toEqual({ ratio: '9:16' });
    expect(swapRatioPatch({ ratio: '4:1' })).toEqual({ ratio: '1:4' });
    expect(swapRatioPatch({ ratio: '2.39:1' })).toEqual({ ratio: 'custom', customRatioW: 1, customRatioH: 2.39 });
    expect(swapRatioPatch({ ratio: 'custom', customRatioW: 3, customRatioH: 4 })).toEqual({ customRatioW: 4, customRatioH: 3 });
    expect(swapRatioPatch({ ratio: '1:1' })).toBeNull();
    expect(swapRatioPatch({ ratio: 'keep' })).toBeNull();
  });
});

describe('N6 · frame editor geometry', () => {
  const canvas = { w: 2048, h: 1152 };
  const src = { w: 1344, h: 756 };
  it('what the mouse drags per mode', () => {
    const coverRect = { x: -100, y: 0, w: 2248, h: 1152 };
    expect(dragKindOf('extend', canvas, { x: 100, y: 100, w: 800, h: 450 })).toEqual({ kind: 'picture', handles: true });
    expect(dragKindOf('zoom', canvas, coverRect)).toEqual({ kind: 'frame', handles: true });
    expect(dragKindOf('fit', canvas, coverRect)).toEqual({ kind: 'frame', handles: false });
    expect(dragKindOf('fit', canvas, { x: 200, y: 0, w: 1648, h: 1152 })).toEqual({ kind: 'picture', handles: false });
    expect(dragKindOf('scale', canvas, { x: 0, y: 0, ...canvas })).toEqual({ kind: 'none', handles: false });
  });
  it('frame ↔ picture rect round-trips; moves clamp inside the picture', () => {
    const r = { x: -300, y: -200, w: 3000, h: 3000 * 756 / 1344 };
    const f = frameInPicture(canvas, r);
    const back = rectFromFrame(canvas, src, f);
    close(back.x, r.x, 1e-6); close(back.y, r.y, 1e-6); close(back.w, r.w, 1e-6);
    const m = moveFrame(f, 5, -5);
    expect(m.x).toBeCloseTo(1 - f.w, 9); expect(m.y).toBe(0);
  });
  it('corner resize keeps the frame ratio, the opposite corner, and stays inside', () => {
    const f = { x: 0.2, y: 0.2, w: 0.5, h: 0.5 };
    const g = resizeFrame(f, 'se', 0.1, 0);
    close(g.w / g.h, 1); expect(g.x).toBe(0.2); expect(g.y).toBe(0.2);
    const huge = resizeFrame(f, 'se', 5, 5);
    expect(huge.x + huge.w).toBeLessThanOrEqual(1 + 1e-9); expect(huge.y + huge.h).toBeLessThanOrEqual(1 + 1e-9);
    const p = resizePicture({ x: 0, y: 0, w: 400, h: 300 }, 'nw', -40, 0);
    close(p.w / p.h, 4 / 3); close(p.x + p.w, 400); close(p.y + p.h, 300);
    expect(clampFrame({ x: -1, y: 2, w: 1.5, h: 0.5 }).w).toBeLessThanOrEqual(1);
  });
  it('Extend: a dragged picture → placement → the SAME rect from the shared layout (server geometry)', () => {
    const params = { fit: 'extend', ratio: '16:9', outputSize: '2K', anchor: 'free', placement: { x: 0.5, y: 0.5, scale: 1 } };
    const lay = resizeLayout(src, resizeSettings(params));
    const base = lay.enlarge / 1;
    const moved = { ...lay.rect, x: lay.rect.x + 200, y: lay.rect.y - 50 };
    const p = placementOf(lay.canvas, src, moved, base);
    const lay2 = resizeLayout(src, resizeSettings({ ...params, placement: p }));
    expect(Math.abs(lay2.rect.x - moved.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(lay2.rect.y - moved.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(lay2.rect.w - moved.w)).toBeLessThanOrEqual(1);
  });
  it('Zoom: a dragged focus area → PLAN focus params → the plan keeps that area', () => {
    const params = { fit: 'zoom', ratio: '16:9', outputSize: '2K', zoom: 1, focusX: 0.5, focusY: 0.5 };
    const plan = resizePlan(src, params);
    const f0 = frameInPicture(plan.canvas, plan.rect);
    const f1 = resizeFrame(moveFrame(f0, -0.2, 0), 'se', -0.3, 0); // smaller, to the left
    const area = { x: f1.x * src.w, y: f1.y * src.h, w: f1.w * src.w, h: f1.h * src.h };
    const z = focusFromRect(src, params, area);
    const after = resizePlan(src, { ...params, ...z });
    expect(after.focus).not.toBeNull();
    expect(Math.abs(after.focus!.x - area.x)).toBeLessThan(2);
    expect(Math.abs(after.focus!.w - area.w)).toBeLessThan(2);
    expect(z.zoom).toBeGreaterThan(1);
  });
  it('Fit bands: nearest anchor; arrows step one cell', () => {
    expect(anchorFromPicture({ w: 2048, h: 1152 }, { x: 0, y: 0, w: 1000, h: 1152 })).toBe('l');
    expect(anchorFromPicture({ w: 2048, h: 1152 }, { x: 1048, y: 0, w: 1000, h: 1152 })).toBe('r');
    expect(stepAnchor('c', 1, 0)).toBe('r');
    expect(stepAnchor('r', 1, 0)).toBe('r');
    expect(stepAnchor('c', 0, -1)).toBe('t');
  });
  it('the stage shows frame ∪ picture', () => {
    expect(viewBox({ w: 100, h: 50 }, { x: -10, y: 5, w: 50, h: 60 })).toEqual({ x: -10, y: 0, w: 110, h: 65 });
  });
  it('labels say what moved', () => {
    expect(dragLabel('extend', 'move', 'Resize')).toBe('Moved the picture on Resize');
    expect(dragLabel('zoom', 'resize', 'Banner')).toBe('Resized the focus area on Banner');
    expect(dragLabel('fit', 'move', 'Resize')).toBe('Moved the frame on Resize');
  });
});

describe('N6 · each gesture = ONE labelled undo step (store)', () => {
  const S = () => usePipelineStore.getState();
  const settle = () => vi.advanceTimersByTime(1000);
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); });
  it('a drag commit (placement + anchor) = +1 step with its label; ⌘Z restores both; no-op = 0 steps', () => {
    const n = S().addNode('image-expand')!;
    S().setParam(n.id, 'fit', 'extend');
    settle();
    const before = S().nodes.find((x) => x.id === n.id)!.params;
    const depth = S().undoDepth;
    expect(commitPatch(n.id, { placement: { x: 0.3, y: 0.6, scale: 0.8 }, anchor: 'free' }, 'Moved the picture on Resize')).toBe(true);
    settle();
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().undoLabel).toBe('Moved the picture on Resize');
    expect(commitPatch(n.id, { anchor: 'free' }, 'nothing')).toBe(false);
    settle();
    expect(S().undoDepth).toBe(depth + 1);
    S().undo();
    const p = S().nodes.find((x) => x.id === n.id)!.params;
    expect(p.anchor).toEqual(before.anchor);
    expect(p.placement).toEqual(before.placement);
  });
  it('mode switch through the panel path = 1 step \"Switched Resize to Zoom\"', () => {
    const n = S().addNode('image-expand')!;
    settle();
    const depth = S().undoDepth;
    const node = S().nodes.find((x) => x.id === n.id)!;
    commitPatch(n.id, resizeModePatch('zoom', node.params), 'Switched Resize to Zoom');
    settle();
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().undoLabel).toBe('Switched Resize to Zoom');
    expect(resizeModeOf(S().nodes.find((x) => x.id === n.id)!.params)).toBe('zoom');
  });
});

describe('N6 · panel words, order, first open', () => {
  it('sections in SPEC order; first open = What will be made + Frame & mode only', () => {
    expect(RESIZE_SECTIONS.map((x) => x.title)).toEqual(['What will be made', 'Source', 'Frame & mode', 'Model', 'Output']);
    expect(Object.entries(RESIZE_SECTION_OPEN).filter(([, v]) => v).map(([k]) => k)).toEqual(['made', 'frame']);
  });
  it('stored library/project = "Project folder" (never rewritten); summaries', () => {
    expect(saveToWord('library')).toBe('Project folder');
    expect(saveToWord('project')).toBe('Project folder');
    expect(resizeOutputSummary({ format: 'png', where: 'Project folder', next: 'a.png' })).toBe('PNG · Project folder · next a.png');
    expect(frameSummary('fit', { ratio: '16:9', outputSize: '2K' })).toBe('Fit · 16:9 · 2K');
    expect(frameSummary('scale', { ratio: '16:9', outputSize: '4K' })).toBe('Scale · 4K');
  });
  it('Creativity and Seed are never drawn', () => {
    expect([...HIDDEN_PARAMS]).toEqual(expect.arrayContaining(['temperature', 'seed']));
  });
  it('a face word reveals its section', () => {
    expect(sectionOfResizeField('model')).toBe('model');
    expect(sectionOfResizeField('ratio')).toBe('frame');
    expect(sectionOfResizeField('sources')).toBe('source');
    requestResizeField('n1', 'model');
    expect(currentResizeField()).toMatchObject({ nodeId: 'n1', field: 'model' });
  });
});

describe('N6/N7 · source gates', () => {
  const insp = read('components/workshop/NodeInspector.tsx');
  const panel = read('components/workshop/nodePanels/ResizePanel.tsx');
  it('no "Expand & save" and no stale "Nano Banana Pro by default" in the inspector; no Last saved in Params', () => {
    expect(insp).not.toMatch(/Expand & save/);
    expect(insp).not.toMatch(/Nano Banana Pro by default/);
    expect(insp).not.toMatch(/Last saved: \{/);
    expect(panel).not.toMatch(/Last saved: \{/);
    expect(panel).not.toMatch(/Nano Banana Pro by default/);
  });
  it('the Versions tab renders the card type head; Resize registers it with cardRun:false', () => {
    expect(insp).toMatch(/\{VersionsHead && <VersionsHead node=\{node\} \/>\}/);
    expect(panel).toMatch(/cardRun: false, versionsHead: ResizeVersionsHead/);
  });
  it('no price anywhere in the panel, editor or rules (R17 L1; free modes say "free")', () => {
    for (const f of ['components/workshop/nodePanels/ResizePanel.tsx', 'components/workshop/expand/FrameEditor.tsx', 'components/workshop/expand/frameRules.ts']) {
      const src = read(f);
      expect(src, f).not.toMatch(/\$\{?\s*(usd|price)/i);
      expect(src, f).not.toMatch(/\$0|≈ \$/);
    }
  });
  it('a version picture that cannot load is never a broken image (Versions list)', () => {
    expect(insp).toMatch(/<VersionThumb src=\{v\.image\}/);
    expect(insp).toMatch(/onError=\{\(\) => setFailed\(true\)\}/);
  });
  const store = read('stores/pipelineStore.ts');
  const applied = /stopRun: \(\) => \{[^]*?requestExpandStop/.test(store);
  it('toolbar Stop stops a Resize batch (stopRun → requestExpandStop; proposal P-PANEL-1)', () => {
    expect(applied).toBe(true);
  });
});

describe('N7 · Last saved line', () => {
  it('newest picture version, place word, null before any save', () => {
    expect(lastSavedLine({ variants: [], activeVariantId: undefined } as never)).toBeNull();
    const line = lastSavedLine({
      activeVariantId: 'a',
      variants: [
        { id: 'b', image: '/api/pipeline/save-output?file=x', createdAt: 2, meta: { outputPath: '/Users/u/Pictures/Out/car_v2.png' } },
        { id: 'a', image: '/generated/car_v1.png', createdAt: 1, meta: {} },
      ],
    } as never)!;
    expect(line.text).toBe('Last saved car_v2.png in /Users/u/Pictures/Out');
    const lib = lastSavedLine({ activeVariantId: 'a', variants: [{ id: 'a', image: '/generated/car_v1.png', createdAt: 1, meta: {} }] } as never)!;
    expect(lib.where).toBe('Project folder');
  });
});
