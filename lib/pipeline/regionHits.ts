// W10 fix (lane reuse) — which Annotate regions lie under a point (Malik: "the face box inside the figure box could
// not be grabbed — the drag always moved the outer region"). Pure geometry in 0..1 picture coordinates.
//   regionsAt(notes, p)          → every region under p, SMALLEST first (the inner one wins a plain click)
//   pickRegion(hits, selected)   → which one a press picks: the selected one if it is under the pointer (so a nested
//                                  region picked in the list can be dragged), else the smallest
//   cycleRegion(hits, current)   → the next one under the same point (a second click on the same spot goes outward)

export interface HitPoint { x: number; y: number }
export interface HitRegion {
  id: string;
  shape: 'box' | 'lasso' | 'brush';
  box: { x: number; y: number; w: number; h: number };
  points?: HitPoint[];
  strokes?: { size: number; points: HitPoint[] }[];
}

function inPolygon(p: HitPoint, poly: HitPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]; const b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-9) + a.x) inside = !inside;
  }
  return inside;
}

function nearStroke(p: HitPoint, s: { size: number; points: HitPoint[] }): boolean {
  const r = Math.max(0.01, s.size / 2);
  for (let i = 0; i < s.points.length; i++) {
    const a = s.points[i]; const b = s.points[Math.min(i + 1, s.points.length - 1)];
    const dx = b.x - a.x; const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
    const qx = a.x + t * dx - p.x; const qy = a.y + t * dy - p.y;
    if (qx * qx + qy * qy <= r * r) return true;
  }
  return false;
}

export function regionContains(r: HitRegion, p: HitPoint): boolean {
  const b = r.box;
  const inBox = p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
  if (r.shape === 'lasso' && r.points && r.points.length > 2) return inBox && inPolygon(p, r.points);
  if (r.shape === 'brush' && r.strokes?.length) return r.strokes.some((s) => nearStroke(p, s));
  return inBox;
}

const area = (r: HitRegion) => Math.max(0, r.box.w) * Math.max(0, r.box.h);

/** Regions under `p`, smallest area first (ties: the later-drawn one first). */
export function regionsAt<T extends HitRegion>(regions: readonly T[], p: HitPoint): T[] {
  return regions
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => regionContains(r, p))
    .sort((a, b) => area(a.r) - area(b.r) || b.i - a.i)
    .map(({ r }) => r);
}

export function pickRegion(hits: readonly HitRegion[], selected: string | null): string | null {
  if (!hits.length) return null;
  if (selected && hits.some((h) => h.id === selected)) return selected;
  return hits[0].id;
}

export function cycleRegion(hits: readonly HitRegion[], current: string | null): string | null {
  if (!hits.length) return null;
  const at = hits.findIndex((h) => h.id === current);
  return hits[(at + 1) % hits.length].id;
}

// ── Annotate card face layout ───────────────────────────────────────────────

type R = { x: number; y: number; w: number; h: number };

/** Height a default-sized Annotate card grows to for a portrait picture (one time; a user size always wins). */
export const ANNOTATE_PORTRAIT_CARD_H = 360;

/**
 * Where the Annotate card face draws the picture and its region list. Portrait pictures (comic panels) leave most
 * of the card width empty, so the list moves BESIDE the picture (one region per line, never cut to one strip);
 * otherwise the picture fills the face (contain) and the list is a strip along the bottom.
 */
export function annotateFaceLayout(box: { w: number; h: number }, nat: { w: number; h: number }, regions: number): { art: R; side: R | null } {
  const pad = 6;
  const contain = (b: R): R => {
    const k = Math.min(b.w / nat.w, b.h / nat.h);
    const w = nat.w * k; const h = nat.h * k;
    return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h };
  };
  if (box.w <= 0 || box.h <= 0 || nat.w <= 0 || nat.h <= 0) return { art: { x: 0, y: 0, w: 0, h: 0 }, side: null };
  const full = contain({ x: 0, y: 0, w: box.w, h: box.h });
  const room = box.w - full.w;
  if (regions > 0 && room >= 96 + pad * 2) {
    const h = box.h - pad * 2;
    const w = Math.min(h * (nat.w / nat.h), box.w * 0.6);
    const art = contain({ x: pad, y: pad, w, h });
    const sx = art.x + art.w + pad;
    return { art, side: { x: sx, y: pad, w: box.w - sx - pad, h: box.h - pad * 2 } };
  }
  return { art: full, side: null };
}
