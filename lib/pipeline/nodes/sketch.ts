// Sketch node ('sketch') — W10. OWNER: lane `authoring` (fills params/help); ports + execution are FINAL (lane core).
// Drawn by hand (DrawingStudio). execution 'author': no version from Run / Run all.
// Contract: artifacts/w10-generate/CONTRACT.md §Sketch.
//   • in `under` (image, optional): the underlay picture.
//   • out `sketch` (image): `variant.image` = transparent strokes PNG FILE (/generated/…, never a data URL).
//   • out `composite` (image): `variant.meta.ports.composite` = strokes over the underlay (file URL).
//     Port-specific pictures: `portPicture(variant, fromPort)` in lib/pipeline/nodePorts.ts.
import type { NodeDefBuilder } from './kit';

/** One-paragraph explanation shown at the top of the panel. */
export const SKETCH_HELP =
  'Draw by hand, over the wired picture if you like. Saved as picture files: the strokes alone (Sketch) and '
  + 'the strokes over the picture. Nothing is generated or spent.';

export const sketchNodeDefs: NodeDefBuilder = (kit) => ({
  sketch: {
    type: 'sketch', stage: 'visual',
    title: 'Sketch', subtitle: 'Draw by hand · pose, layout or ink', icon: 'brush',
    execution: 'author',
    tags: ['sketch', 'draw', 'drawing', 'hand', 'pen', 'brush', 'pose', 'layout', 'composition', 'scribble', 'ink', 'trace'],
    inputs: [{ id: 'under', label: 'Underlay', type: 'image', optional: true }],
    outputs: [
      { id: 'sketch', label: 'Sketch', type: 'image' },
      { id: 'composite', label: 'Sketch + picture', type: 'image' },
    ],
    params: [
      { id: 'role', label: 'Strokes are', widget: 'select', section: 'Sketch', default: 'guide',
        options: kit.opts(['guide', 'A guide (pose / layout — not drawn in the result)'], ['ink', 'Ink (keep the lines)']),
        help: 'Guide: the generator follows the pose and layout but never draws your lines. Ink: your lines stay in the picture.' },
      { id: 'ratio', label: 'Canvas shape', widget: 'select', section: 'Canvas', default: 'underlay',
        options: [{ value: 'underlay', label: 'Same as the underlay' }, ...kit.ASPECT_RATIOS] },
      { id: 'underlayOpacity', label: 'Underlay opacity', widget: 'slider', section: 'Canvas', default: 0.5, min: 0, max: 1, step: 0.05,
        help: 'How strongly the wired picture shows under your strokes while you draw. The saved sketch never contains it.' },
    ],
  },
});

/** Long side of a sketch canvas in pixels (the import route caps pictures at 2048). */
export const SKETCH_LONG_SIDE = 1600;

/** "16:9" → 16/9; null when not a ratio. */
export function ratioValue(ratio: string): number | null {
  const m = /^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/.exec(String(ratio ?? '').trim());
  if (!m) return null;
  const a = Number(m[1]), b = Number(m[2]);
  return a > 0 && b > 0 ? a / b : null;
}

/**
 * Canvas size for a sketch: the underlay's shape when `ratio` is 'underlay' (else 4:3 with no underlay), or the
 * chosen ratio. Long side = SKETCH_LONG_SIDE (never above the underlay's own long side when it is smaller than 512).
 */
export function sketchCanvasSize(ratio: string, underlay?: { w: number; h: number } | null, long = SKETCH_LONG_SIDE): { w: number; h: number } {
  const r = ratio === 'underlay' || !ratio
    ? (underlay && underlay.w > 0 && underlay.h > 0 ? underlay.w / underlay.h : 4 / 3)
    : ratioValue(ratio) ?? 4 / 3;
  return r >= 1 ? { w: long, h: Math.max(1, Math.round(long / r)) } : { w: Math.max(1, Math.round(long * r)), h: long };
}

/** Where a picture lands when it COVERS a canvas (centre crop), in canvas pixels. */
export function coverRect(src: { w: number; h: number }, dst: { w: number; h: number }): { x: number; y: number; w: number; h: number } {
  const k = Math.max(dst.w / src.w, dst.h / src.h);
  const w = src.w * k, h = src.h * k;
  return { x: (dst.w - w) / 2, y: (dst.h - h) / 2, w, h };
}
