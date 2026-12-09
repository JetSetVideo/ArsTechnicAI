// W10 fix (lane reuse) — Sketch editor framing (Ana: "the 16:9 frame was stretched while I drew").
// Pure: the canvas box is the doc ratio fitted INSIDE the stage (contain, never stretched), plus optional
// composition guides (rule of thirds, safe frames) drawn over the canvas — never into the sketch file.

export interface Size { w: number; h: number }

/** Largest box of the doc's ratio that fits in `avail` (CSS px, rounded down so it never overflows). */
export function fitBox(avail: Size, doc: Size): Size {
  if (avail.w <= 0 || avail.h <= 0 || doc.w <= 0 || doc.h <= 0) return { w: 0, h: 0 };
  const k = Math.min(avail.w / doc.w, avail.h / doc.h);
  return { w: Math.max(1, Math.floor(doc.w * k)), h: Math.max(1, Math.floor(doc.h * k)) };
}

/** Guide lines in 0..1 frame coordinates. */
export interface FrameGuides {
  thirds: { x: number[]; y: number[] };
  /** Inset rectangles: action safe (93 %), title safe (90 %). */
  safe: { label: string; x: number; y: number; w: number; h: number }[];
}

export function frameGuides(): FrameGuides {
  const inset = (pct: number, label: string) => {
    const m = (1 - pct) / 2;
    return { label, x: m, y: m, w: pct, h: pct };
  };
  return {
    thirds: { x: [1 / 3, 2 / 3], y: [1 / 3, 2 / 3] },
    safe: [inset(0.93, 'action safe'), inset(0.9, 'title safe')],
  };
}

export const SKETCH_GUIDES_KEY = 'ars-sketch-guides';

export function readGuidePrefs(raw: string | null): { thirds: boolean; safe: boolean } {
  try {
    const v = JSON.parse(raw ?? '{}') as { thirds?: unknown; safe?: unknown };
    return { thirds: v.thirds === true, safe: v.safe === true };
  } catch {
    return { thirds: false, safe: false };
  }
}
