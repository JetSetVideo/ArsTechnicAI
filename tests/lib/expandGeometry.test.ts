import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NAME_TEMPLATE, MAX_SIDE, autoImageSize, baseScale, coverage, fitPlacement, makeOutputMatcher,
  modelFrame, nativePlacement, normalizePlacement, outputExtension, placementFromRect, placementRect,
  ratioLabel, renderName, resolveCanvas, sanitizeStem, snapPlacement, uniqueName, visiblePart,
} from '@/lib/expand/geometry';
import { buildExpandPrompt } from '@/lib/expand/prompt';

const SRC = { w: 1600, h: 1200 }; // 4:3

describe('resolveCanvas', () => {
  it('ratio presets only add space and keep the original pixel size', () => {
    expect(resolveCanvas(SRC, 'ratio-16-9')).toEqual({ w: 2133, h: 1200 });
    expect(resolveCanvas(SRC, 'ratio-9-16')).toEqual({ w: 1600, h: 2844 });
    expect(resolveCanvas(SRC, 'ratio-1-1')).toEqual({ w: 1600, h: 1600 });
    expect(resolveCanvas({ w: 1000, h: 1000 }, 'ratio-1-1')).toEqual({ w: 1000, h: 1000 });
  });
  it('exact sizes are taken as given, scale presets multiply', () => {
    expect(resolveCanvas(SRC, 'px-3840x2160')).toEqual({ w: 3840, h: 2160 });
    expect(resolveCanvas(SRC, 'scale-150')).toEqual({ w: 2400, h: 1800 });
  });
  it('custom size is clamped and unknown presets fall back to 16:9', () => {
    expect(resolveCanvas(SRC, 'custom', { w: 99999, h: 10 })).toEqual({ w: MAX_SIDE, h: 64 });
    expect(resolveCanvas(SRC, 'custom', { w: 2000, h: 1000 })).toEqual({ w: 2000, h: 1000 });
    expect(resolveCanvas(SRC, 'nope')).toEqual(resolveCanvas(SRC, 'ratio-16-9'));
  });
  it('huge originals are bounded to MAX_SIDE without changing the shape', () => {
    const c = resolveCanvas({ w: 8000, h: 6000 }, 'ratio-21-9');
    expect(Math.max(c.w, c.h)).toBe(MAX_SIDE);
    expect(c.w / c.h).toBeCloseTo(21 / 9, 2);
  });
});

describe('placement', () => {
  it('defaults to the middle at the original pixel size', () => {
    const canvas = { w: 3840, h: 2160 };
    const r = placementRect(canvas, SRC, normalizePlacement(undefined));
    expect(r).toEqual({ x: 1120, y: 480, w: 1600, h: 1200 });
  });
  it('shrinks the original to fit when the canvas is smaller', () => {
    const canvas = { w: 1080, h: 1920 };
    expect(baseScale(canvas, SRC)).toBeCloseTo(1080 / 1600);
    const r = placementRect(canvas, SRC, { x: 0.5, y: 0.5, scale: 1 });
    expect(r.w).toBe(1080);
    expect(r.x).toBe(0);
  });
  it('rect → placement → rect round-trips (move + resize in the editor)', () => {
    const canvas = { w: 3000, h: 2000 };
    const rect = { x: 200, y: 300, w: 800, h: 600 };
    const back = placementRect(canvas, SRC, placementFromRect(canvas, SRC, rect));
    expect(back).toEqual(rect);
  });
  it('fit and native presets', () => {
    const canvas = { w: 3840, h: 2160 };
    expect(placementRect(canvas, SRC, fitPlacement(canvas, SRC)).h).toBe(2160);
    expect(placementRect(canvas, SRC, nativePlacement(canvas, SRC)).w).toBe(1600);
  });
  it('snaps the centre and the edges', () => {
    const canvas = { w: 2000, h: 1000 };
    const src = { w: 1000, h: 1000 };
    const p = snapPlacement(canvas, src, { x: 0.505, y: 0.5, scale: 0.5 }, 12);
    expect(p.x).toBe(0.5);
    const left = snapPlacement(canvas, src, { x: (250 + 8) / 2000, y: 0.5, scale: 0.5 }, 12);
    expect(placementRect(canvas, src, left).x).toBe(0);
  });
  it('coverage reports added space per side and whether anything is new', () => {
    const canvas = { w: 2133, h: 1200 };
    const r = placementRect(canvas, SRC, { x: 0.5, y: 0.5, scale: 1 });
    const c = coverage(canvas, r);
    expect(c.pads.left + c.pads.right).toBe(533);
    expect(c.pads.top).toBe(0);
    expect(c.covered).toBe(false);
    expect(coverage({ w: 100, h: 100 }, { x: -5, y: 0, w: 110, h: 100 }).covered).toBe(true);
    expect(visiblePart({ w: 100, h: 100 }, { x: -20, y: 50, w: 60, h: 80 })).toEqual({ x: 0, y: 50, w: 40, h: 50 });
  });
});

describe('modelFrame', () => {
  it('picks the closest Gemini shape and never shrinks the canvas', () => {
    const f = modelFrame({ w: 1920, h: 1080 });
    expect(f.ratio).toBe('16:9');
    expect(f.frame).toEqual({ w: 1920, h: 1080 });
    const odd = modelFrame({ w: 1500, h: 500 }); // 3:1 → 21:9 frame, taller
    expect(odd.ratio).toBe('21:9');
    expect(odd.frame.w).toBe(1500);
    expect(odd.frame.h).toBeGreaterThanOrEqual(500);
    expect(odd.offset.y).toBe(Math.floor((odd.frame.h - 500) / 2));
  });
  it('chooses the output tier from the frame size', () => {
    expect(autoImageSize({ w: 1024, h: 768 })).toBe('1K');
    expect(autoImageSize({ w: 2133, h: 1200 })).toBe('2K');
    expect(autoImageSize({ w: 3840, h: 2160 })).toBe('4K');
  });
});

describe('naming', () => {
  const now = new Date(2026, 11, 1, 9, 5, 7);
  it('renders the template with tokens', () => {
    expect(renderName(DEFAULT_NAME_TEMPLATE, { name: 'beach', w: 1920, h: 1080 })).toBe('beach_expanded_1920x1080');
    expect(renderName('{name}-{ratio}-{date}-{time}-{n}', { name: 'a', w: 1920, h: 1080, n: 2, now })).toBe('a-16x9-20261201-090507-2');
    expect(renderName('{name}_{preset}', { name: 'a', w: 1, h: 1, preset: 'ratio-16-9' })).toBe('a_16-9');
  });
  it('strips characters that break file systems', () => {
    expect(sanitizeStem('a/b:c*?"<>|d')).toBe('a_b_c______d');
    expect(sanitizeStem('...hidden')).toBe('hidden');
    expect(sanitizeStem('')).toBe('image');
  });
  it('never reuses an existing name', () => {
    const taken = new Set(['x.png', 'x_2.png']);
    expect(uniqueName('x', 'png', (n) => taken.has(n))).toBe('x_3.png');
    expect(uniqueName('y', '.jpg', () => false)).toBe('y.jpg');
  });
  it('recognises its own outputs so a re-run skips them', () => {
    const isOut = makeOutputMatcher(DEFAULT_NAME_TEMPLATE);
    expect(isOut('beach_expanded_1920x1080')).toBe(true);
    expect(isOut('beach_expanded_1920x1080_2')).toBe(true);
    expect(isOut('beach')).toBe(false);
    expect(isOut('beach_expanded_notes')).toBe(false);
    expect(makeOutputMatcher('{name}')('anything')).toBe(false);
  });
  it('keeps the source format unless told otherwise', () => {
    expect(outputExtension('same', 'JPEG')).toBe('jpg');
    expect(outputExtension('same', 'gif')).toBe('png');
    expect(outputExtension('webp', 'jpg')).toBe('webp');
    expect(ratioLabel({ w: 2390, h: 1000 })).toBe('2.39x1');
  });
});

describe('buildExpandPrompt', () => {
  it('names the new sides, the fill mode and the user prompt', () => {
    const p = buildExpandPrompt({
      prompt: 'a busy harbour at dusk', negative: 'people', fillMode: 'landscape', lighting: 'golden-hour',
      coverage: { pads: { top: 0, right: 200, bottom: 0, left: 200 }, newArea: 0.2, covered: false },
    });
    expect(p).toContain('left and right sides');
    expect(p).toContain('sky, horizon');
    expect(p).toContain('golden hour');
    expect(p).toContain('a busy harbour at dusk');
    expect(p).toContain('Avoid: people.');
    expect(p).not.toContain('style that matches');
  });
});
