import { describe, expect, it } from 'vitest';
import {
  anchoredToSlice,
  childBoxes,
  groupWheelOptions,
  leaderLine,
  menuBridge,
  optionBoxes,
  packWheelSlices,
  wedgeMidAngle,
  wedgePolygon,
  wheelPlacement,
  wheelRadii,
  type MenuSpace,
  type OptionBox,
  type WheelOption,
  type WheelSlice,
} from '../../lib/pipeline/wheelSlices';

const slice = (id: string): WheelSlice => ({
  id,
  label: id,
  icon: 'image',
  color: '#fff',
  options: [{ id: `${id}-a`, label: id, icon: 'image', color: '#fff' }],
});

describe('packWheelSlices', () => {
  it('keeps a short wheel on the ring', () => {
    const packed = packWheelSlices([slice('a'), slice('b'), slice('c')]);
    expect(packed.ring.map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(packed.overflow).toEqual([]);
  });

  it('keeps every workshop group on the ring', () => {
    const packed = packWheelSlices(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map(slice));
    expect(packed.ring).toHaveLength(9);
    expect(packed.overflow).toEqual([]);
  });

  it('leaves the last place for More when there are more groups than slices', () => {
    const packed = packWheelSlices(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map(slice));
    expect(packed.ring.map((item) => item.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
    expect(packed.overflow.map((item) => item.id)).toEqual(['i', 'j']);
  });

  it('draws a closed pie slice', () => {
    const polygon = wedgePolygon(0, 6);
    expect(polygon.startsWith('polygon(')).toBe(true);
    expect(polygon.endsWith(')')).toBe(true);
  });
});

// ── P-ux-2 / P-ux-3 acceptance (A1-A7) on the pure layout ─────────────────────────────────────────────────────
const SIZES = [200, 280, 420];
const SLICE_COUNTS = [7, 9];
const COUNTS = [1, 2, 3, 5, 8];

const centreOf = (box: OptionBox, size: number) => ({
  x: box.left + box.width / 2 - size / 2,
  y: box.top + box.height / 2 - size / 2,
});
const nearestDist = (box: OptionBox, size: number) => {
  const x = box.left - size / 2;
  const y = box.top - size / 2;
  const qx = Math.min(Math.max(0, x), x + box.width);
  const qy = Math.min(Math.max(0, y), y + box.height);
  return Math.hypot(qx, qy);
};
const gapBetween = (a: OptionBox, b: OptionBox) => {
  const dx = Math.max(0, Math.max(a.left, b.left) - Math.min(a.left + a.width, b.left + b.width));
  const dy = Math.max(0, Math.max(a.top, b.top) - Math.min(a.top + a.height, b.top + b.height));
  return Math.hypot(dx, dy);
};
const separated = (a: OptionBox, b: OptionBox) => (
  a.left + a.width + 5.9 <= b.left || b.left + b.width + 5.9 <= a.left
  || a.top + a.height + 5.9 <= b.top || b.top + b.height + 5.9 <= a.top
);
const turn = (angle: number, mid: number) => {
  let d = angle - mid;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};

function eachCase(fn: (size: number, k: number, i: number, n: number, mid: number, span: number) => void) {
  for (const size of SIZES) for (const k of SLICE_COUNTS) for (let i = 0; i < k; i += 1) for (const n of COUNTS) {
    fn(size, k, i, n, wedgeMidAngle(i, k), (Math.PI * 2) / k);
  }
}

describe('wheel submenu geometry (nose-docked column)', () => {
  it('A1: the chip nearest the wheel sits inside its slice band (± span/2 + 12°) — 240 cases', () => {
    let cases = 0;
    eachCase((size, _k, _i, n, mid, span) => {
      const boxes = optionBoxes(mid, n, undefined, span, size);
      expect(boxes).toHaveLength(n);
      expect(anchoredToSlice(boxes, mid, span, size)).toBe(true);
      cases += 1;
    });
    expect(cases).toBe(240);
  });

  it('the submenu centroid stays within half a slice of its parent (n ≤ 6; longer slices fold families)', () => {
    eachCase((size, _k, _i, n, mid, span) => {
      if (n > 6) return;
      const boxes = optionBoxes(mid, n, undefined, span, size);
      const sx = boxes.reduce((sum, box) => sum + centreOf(box, size).x, 0);
      const sy = boxes.reduce((sum, box) => sum + centreOf(box, size).y, 0);
      expect(Math.abs(turn(Math.atan2(sy, sx), mid))).toBeLessThanOrEqual(span / 2 + 1e-6);
    });
  });

  it('A2 + A5: one connected group, chips never overlap (gap ≥ 6)', () => {
    eachCase((size, _k, _i, n, mid, span) => {
      const boxes = optionBoxes(mid, n, undefined, span, size);
      for (let a = 0; a < boxes.length; a += 1) {
        if (n > 1) expect(Math.min(...boxes.filter((_, b) => b !== a).map((other) => gapBetween(boxes[a], other)))).toBeLessThanOrEqual(8);
        for (let b = a + 1; b < boxes.length; b += 1) expect(separated(boxes[a], boxes[b])).toBe(true);
      }
    });
  });

  it('A3: no chip comes closer than r + 4 to the centre at the rendered size (P-ux-3)', () => {
    eachCase((size, _k, _i, n, mid, span) => {
      const { rim } = wheelRadii(size);
      for (const box of optionBoxes(mid, n, undefined, span, size)) expect(nearestDist(box, size)).toBeGreaterThanOrEqual(rim + 4);
    });
  });

  it('A6: for n ≤ 6 every chip centre is ≤ ρ + 250 px from the centre', () => {
    eachCase((size, _k, _i, n, mid, span) => {
      if (n > 6) return;
      const { nose } = wheelRadii(size);
      for (const box of optionBoxes(mid, n, undefined, span, size)) {
        const c = centreOf(box, size);
        expect(Math.hypot(c.x, c.y)).toBeLessThanOrEqual(nose + 250);
      }
    });
  });

  it('critic ≤ 300 px: submenus of up to 3 chips stay within 300 px of the centre at 200 and 280 px', () => {
    eachCase((size, _k, _i, n, mid, span) => {
      if (n > 3 || size > 280) return;
      for (const box of optionBoxes(mid, n, undefined, span, size)) {
        const c = centreOf(box, size);
        expect(Math.hypot(c.x, c.y)).toBeLessThanOrEqual(300);
      }
    });
  });

  it('matches the P-ux-2 reference table at 280 px, 7 slices, 3 chips (wheel-local, ±1 px)', () => {
    const local = (i: number) => optionBoxes(wedgeMidAngle(i, 7), 3, undefined, (Math.PI * 2) / 7, 280)
      .map((box) => [Math.round(box.left - 140), Math.round(box.top - 140)]);
    expect(local(1)).toEqual([[144, -90], [148, -50], [148, -10]]);
    expect(local(2)).toEqual([[115, 92], [115, 132], [115, 172]]);
    expect(local(4)).toEqual([[-255, 92], [-255, 132], [-255, 172]]);
  });
});

describe('A4 / A7: the wheel and its submenus stay on the usable canvas', () => {
  // 1440×900 page: canvas 1176×772 (inspector docked beside it), film strip from y = 690.
  const canvas = { width: 1176, height: 772, usableBottom: 690 };
  const drops = [
    { x: 10, y: 10 }, { x: 1170, y: 10 }, { x: 10, y: 765 }, { x: 1170, y: 765 }, { x: 588, y: 345 },
  ];

  it('A7: the disc never enters the film strip and stays 28 px inside the canvas', () => {
    for (const size of SIZES) for (const drop of drops) {
      const at = wheelPlacement(drop, canvas, size);
      expect(at.y + size / 2).toBeLessThanOrEqual(canvas.usableBottom - 28 + 0.01);
      expect(at.y - size / 2).toBeGreaterThanOrEqual(28 - 0.01);
      expect(at.x - size / 2).toBeGreaterThanOrEqual(28 - 0.01);
      expect(at.x + size / 2).toBeLessThanOrEqual(canvas.width - 28 + 0.01);
    }
  });

  it('A4: every chip of every slice (n ≤ 3) stays inside the space at the 4 corners + centre, and A1 still holds', () => {
    let checked = 0;
    for (const size of [200, 280]) for (const drop of drops) {
      const { space } = wheelPlacement(drop, canvas, size);
      for (const k of SLICE_COUNTS) for (let i = 0; i < k; i += 1) for (const n of [1, 2, 3]) {
        const mid = wedgeMidAngle(i, k);
        const span = (Math.PI * 2) / k;
        const boxes = optionBoxes(mid, n, space, span, size);
        for (const box of boxes) {
          expect(box.left).toBeGreaterThanOrEqual(space.minX - 0.5);
          expect(box.top).toBeGreaterThanOrEqual(space.minY - 0.5);
          expect(box.left + box.width).toBeLessThanOrEqual(space.maxX + 0.5);
          expect(box.top + box.height).toBeLessThanOrEqual(space.maxY + 0.5);
        }
        expect(anchoredToSlice(boxes, mid, span, size)).toBe(true);
        checked += 1;
      }
    }
    expect(checked).toBe(2 * drops.length * 16 * 3);
  });

  it('A4 at 420 px on a 690 px usable canvas: chips stay on screen even where the band cannot hold', () => {
    let unanchored = 0;
    for (const drop of drops) {
      const { space } = wheelPlacement(drop, canvas, 420);
      for (const k of SLICE_COUNTS) for (let i = 0; i < k; i += 1) for (const n of [1, 2, 3, 5]) {
        const mid = wedgeMidAngle(i, k);
        const boxes = optionBoxes(mid, n, space, (Math.PI * 2) / k, 420);
        for (const box of boxes) {
          expect(box.left).toBeGreaterThanOrEqual(space.minX - 0.5);
          expect(box.left + box.width).toBeLessThanOrEqual(space.maxX + 0.5);
          expect(box.top).toBeGreaterThanOrEqual(space.minY - 0.5);
          expect(box.top + box.height).toBeLessThanOrEqual(space.maxY + 0.5);
        }
        if (!anchoredToSlice(boxes, mid, (Math.PI * 2) / k, 420)) unanchored += 1;
      }
    }
    expect(unanchored).toBeLessThanOrEqual(40); // measured; reported on the canvas board
  });

  it('slides a side column along its own axis only — never rotates it onto another slice', () => {
    const size = 280;
    const mid = 0;
    const free = optionBoxes(mid, 5, undefined, Math.PI / 4, size);
    const space: MenuSpace = { minX: -500, minY: 0, maxX: 900, maxY: 900 };
    const fit = optionBoxes(mid, 5, space, Math.PI / 4, size);
    fit.forEach((box, index) => expect(box.top).toBeGreaterThanOrEqual(free[index].top));
    expect(Math.min(...fit.map((box) => box.top))).toBeGreaterThanOrEqual(0);
    expect(anchoredToSlice(fit, mid, Math.PI / 4, size)).toBe(true);
  });
});

describe('drill-down, bridge and leader', () => {
  it('a child column docks beside its parent chip, top-aligned, overlapping nothing', () => {
    for (const size of SIZES) for (const mid of [0, Math.PI, Math.PI / 4, (3 * Math.PI) / 4]) {
      const family = optionBoxes(mid, 3, undefined, Math.PI / 4, size);
      const parent = family[1];
      const kids = childBoxes(parent, mid, 4, undefined, family, size);
      expect(kids).toHaveLength(4);
      expect(Math.abs(kids[0].top - parent.top)).toBeLessThan(1);
      expect(Math.abs(kids[0].left - parent.left)).toBeGreaterThanOrEqual(148 - 0.5);
      for (const kid of kids) for (const other of family) expect(separated(kid, other)).toBe(true);
    }
  });

  it('the hover bridge is a closed polygon; the leader starts on the rim and is short', () => {
    const size = 420;
    const mid = wedgeMidAngle(2, 7);
    const boxes = optionBoxes(mid, 3, undefined, (Math.PI * 2) / 7, size);
    const bridge = menuBridge(mid, boxes, size, (Math.PI * 2) / 7);
    expect(bridge.startsWith('polygon(')).toBe(true);
    const leader = leaderLine(mid, boxes, size)!;
    expect(Math.hypot(leader.x1 - size / 2, leader.y1 - size / 2)).toBeCloseTo(wheelRadii(size).rim, 3);
    expect(Math.hypot(leader.x2 - leader.x1, leader.y2 - leader.y1)).toBeLessThan(40);
  });
});

describe('groupWheelOptions (Visuals families)', () => {
  const opt = (id: string): WheelOption => ({ id, label: id, icon: 'image', color: '#fff' });

  it('keeps a short submenu flat', () => {
    const options = ['a', 'nb3-edit', 'nb3-layers', 'light-room'].map(opt);
    expect(groupWheelOptions(options)).toEqual(options);
  });

  it('W9: folds the 12 picture-edit nodes into ONE "Edit" drill row (Banana 3 + Light & cam merged)', () => {
    const ids = ['image-gen', 'image-edit', 'nb3-edit', 'nb3-layers', 'nb3-cutout', 'nb3-svg', 'nb3-depth', 'upscale', 'light-room', 'camera-angle'];
    const grouped = groupWheelOptions(ids.map(opt));
    expect(grouped.map((item) => item.id)).toEqual(['image-gen', 'image-edit', 'family:edit']);
    expect(grouped[2].label).toBe('Edit');
    expect(grouped[2].children?.map((item) => item.id)).toEqual(ids.slice(2));
  });

  it('W9: the real Visuals slice for a picture wire folds to 4 rows, Edit holding all 12 in family order', () => {
    // catalog order of the Visuals link candidates after W9 (image-import / sketch-gen take no picture)
    const family = ['nb3-edit', 'light-room', 'camera-angle', 'color-grade', 'upscale', 'nb3-cutout', 'nb3-depth',
      'edit-time-weather', 'edit-character', 'edit-restyle', 'nb3-layers', 'nb3-svg'];
    const ids = ['keyframe-gen', 'image-edit', 'image-expand', ...family];
    const grouped = groupWheelOptions(ids.map(opt));
    expect(grouped.map((item) => item.id)).toEqual(['keyframe-gen', 'image-edit', 'image-expand', 'family:edit']);
    expect(grouped[3].children?.map((item) => item.id)).toEqual(family);
    expect(grouped[3].hint).toBe('12 choices');
  });

  it('leaves a lone family member flat', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'light-room'];
    expect(groupWheelOptions(ids.map(opt)).map((item) => item.id)).toEqual(ids);
  });
});
