import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FREE_SCRIPT_H,
  DEFAULT_NODE_H,
  DEFAULT_NODE_W,
  computeOptimalNodeSize,
  computeResizedRect,
  minNodeSize,
  nodeSize,
} from '@/lib/pipeline/nodeSizing';

describe('nodeSizing', () => {
  it('returns default dimensions when width/height are unset', () => {
    expect(nodeSize({ type: 'script-gen', inLane: true })).toEqual({ w: DEFAULT_NODE_W, h: DEFAULT_NODE_H });
    expect(nodeSize({ type: 'script-gen', inLane: false })).toEqual({ w: DEFAULT_NODE_W, h: DEFAULT_FREE_SCRIPT_H });
    expect(nodeSize({ type: 'key-visual', inLane: false, width: 420, height: 310 })).toEqual({ w: 420, h: 310 });
  });

  it('enforces minimum size preserving icon, title text, and port clearance', () => {
    const shortMin = minNodeSize({ type: 'script-gen', title: 'Act I' });
    const longMin = minNodeSize({ type: 'script-gen', title: 'Master Screenplay Cut' });
    expect(shortMin.w).toBeGreaterThanOrEqual(176);
    expect(longMin.w).toBeGreaterThan(shortMin.w);
    // Write Script has 3 inputs (PORT_TOP=52 + 2*22 + 20 = 116)
    expect(shortMin.h).toBeGreaterThanOrEqual(116);
  });

  it('anchors opposite edge when shrinking from west or north handles past minimum', () => {
    const orig = { x: 100, y: 200, w: 300, h: 220 };
    const min = { w: 200, h: 140 };

    // Dragging west handle 250px right tries to shrink width to 50 -> clamps to 200 and shifts x by +100
    const resW = computeResizedRect(orig, 'w', 250, 0, min);
    expect(resW).toEqual({ x: 200, y: 200, w: 200, h: 220 });
    expect(resW.x + resW.w).toBe(orig.x + orig.w);

    // Dragging north handle 200px down clamps height to 140 and shifts y by +80
    const resN = computeResizedRect(orig, 'n', 0, 200, min);
    expect(resN).toEqual({ x: 100, y: 280, w: 300, h: 140 });
    expect(resN.y + resN.h).toBe(orig.y + orig.h);
  });

  it('preserves aspect ratio on corner resize when lockAspect is true', () => {
    const orig = { x: 0, y: 0, w: 400, h: 200 }; // 2:1 aspect
    const min = { w: 180, h: 120 };
    const res = computeResizedRect(orig, 'se', 100, 10, min, true);
    expect(res.w).toBe(500);
    expect(res.h).toBe(250);
  });

  it('computes optimal fit-to-content sizes for script, image, and empty nodes', () => {
    const scriptFit = computeOptimalNodeSize(
      { type: 'script-gen', title: 'Write Script', inLane: false },
      { hasContent: true, textMaxLinePx: 380, textScrollHeight: 290 },
    );
    expect(scriptFit.w).toBeGreaterThanOrEqual(400);
    expect(scriptFit.h).toBeGreaterThanOrEqual(330);

    const imageFit = computeOptimalNodeSize(
      { type: 'key-visual', title: 'Key Visual', inLane: false },
      { hasContent: true, imageNaturalW: 1600, imageNaturalH: 900 },
    );
    expect(imageFit.w).toBeGreaterThan(imageFit.h);

    const emptyFit = computeOptimalNodeSize(
      { type: 'script-gen', title: 'Write Script', inLane: false },
      { hasContent: false },
    );
    expect(emptyFit).toEqual({ w: DEFAULT_NODE_W, h: DEFAULT_FREE_SCRIPT_H });
  });
});
