import { describe, it, expect } from 'vitest';
import { normalizeShapeBox, shapeBounds } from '@/lib/draw/doc/shapes';

describe('drawing studio shapes (round 9)', () => {
  it('Shift makes a perfect square/circle in every drag direction', () => {
    const up = normalizeShapeBox('ellipse', { x: 100, y: 100 }, { x: 40, y: 70 }, true);
    expect(up.w).toBe(up.h);
    expect(up).toEqual({ x: 40, y: 40, w: 60, h: 60 });
    const down = normalizeShapeBox('rectangle', { x: 10, y: 10 }, { x: 30, y: 90 }, true);
    expect(down).toEqual({ x: 10, y: 10, w: 80, h: 80 });
  });

  it('without Shift the box follows the drag', () => {
    expect(normalizeShapeBox('rectangle', { x: 50, y: 20 }, { x: 10, y: 60 })).toEqual({ x: 10, y: 20, w: 40, h: 40 });
  });

  it('arrows keep signed deltas (start → tip)', () => {
    expect(normalizeShapeBox('arrow', { x: 50, y: 50 }, { x: 10, y: 80 })).toEqual({ x: 50, y: 50, w: -40, h: 30 });
  });

  it('bounds pad for the stroke and the arrow head', () => {
    const b = shapeBounds({ form: 'arrow', box: { x: 50, y: 50, w: -40, h: 30 }, fill: 'transparent', stroke: '#fff', strokeWidth: 4 });
    expect(b.x).toBeLessThan(10);
    expect(b.y).toBeLessThan(50);
    expect(b.x + b.w).toBeGreaterThan(50);
    expect(b.y + b.h).toBeGreaterThan(80);
  });
});
