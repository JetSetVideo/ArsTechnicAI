// ─────────────────────────────────────────────────────────────────────────────
// R15 lane CARD — "Expand to fit content" for face cards + no-overlap rule. PURE.
//
// Blind judges (A11): ⤢ on a Character card fitted it to its hero picture's portrait ratio → a tall narrow card that
// cut off its own text ("Unnamed c…", "Not appr…") and grew over the Style DNA card beside it. Two rules:
//  1. A FACE card (registry `Card` face, no card Run) fits its face, not its picture: at least FACE_FIT_W wide and
//     FACE_FIT_H tall, so the face's name / chips / counts read in full.
//  2. A fit never grows the card over a neighbour: growth to the right / down stops a gap before the first card in
//     the way (never below the card's minimum). If even that would overlap, the card keeps its current size.
// ─────────────────────────────────────────────────────────────────────────────

export interface Rect { x: number; y: number; w: number; h: number }
export interface Size { w: number; h: number }

/** Width / height at which the Character Bible face shows its name, chips and the 2-column counts in full. */
export const FACE_FIT_W = 320;
export const FACE_FIT_H = 232;
/** Air kept between a fitted card and its neighbours (scene px). */
export const FIT_GAP = 16;

/** The size a face card fits to: the face's own floor, never below the card's minimum, never shrinking it. */
export function faceFitSize(current: Size, min: Size): Size {
  return {
    w: Math.max(FACE_FIT_W, min.w, Math.min(current.w, 480)),
    h: Math.max(FACE_FIT_H, min.h, Math.min(current.h, 420)),
  };
}

/** Does the face card need a fit at all (the ⤢ button shows only then)? */
export function faceNeedsFit(current: Size): boolean {
  return current.w < FACE_FIT_W - 1 || current.h < FACE_FIT_H - 1;
}

/**
 * A face card that NEEDS its full face size (A11: a clamped fit still cut "Unnamed c…") takes it and nudges the cards in
 * the way: a card to the right of the original card moves right, any other moves down, just past the fitted card + gap.
 * Moved cards push the cards they now cover the same way (cascade). Cards the original card already overlapped stay.
 * Returns the moves only (id → new top-left); empty when nothing is in the way.
 */
export function nudgeNeighbours(
  card: Rect, fitted: Rect, others: readonly (Rect & { id: string })[], gap = FIT_GAP,
): { id: string; x: number; y: number }[] {
  const pos = new Map<string, Rect & { id: string }>();
  others.forEach((o) => pos.set(o.id, { ...o }));
  const fixed = new Set(others.filter((o) => hits(card, o)).map((o) => o.id));
  const moved = new Map<string, { x: number; y: number }>();
  const pushers: Rect[] = [fitted];
  for (let pass = 0; pass < 12 && pushers.length; pass += 1) {
    const by = pushers.shift()!;
    for (const o of pos.values()) {
      if (fixed.has(o.id) || o === by) continue;
      if (!hits({ x: by.x - gap, y: by.y - gap, w: by.w + gap * 2, h: by.h + gap * 2 }, o)) continue;
      const right = o.x >= card.x + card.w - 1;
      if (right) o.x = by.x + by.w + gap; else o.y = by.y + by.h + gap;
      moved.set(o.id, { x: o.x, y: o.y });
      pushers.push(o);
    }
  }
  return [...moved].map(([id, p]) => ({ id, ...p }));
}

const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Grow (or shrink) `card` toward `want` from its top-left corner without covering any of `others`. Cards the card
 * ALREADY overlaps are ignored (not ours to fix here). Returns the rect to apply — `card` itself when no size fits.
 */
export function fitWithoutOverlap(card: Rect, want: Size, others: readonly Rect[], min: Size, gap = FIT_GAP): Rect {
  // A neighbour already closer than `gap` keeps its present distance (a fit never makes the card smaller for it).
  const blockers = others.filter((o) => !hits(card, o)).map((o) => {
    const dist = Math.max(o.x - (card.x + card.w), card.x - (o.x + o.w), o.y - (card.y + card.h), card.y - (o.y + o.h), 0);
    return { ...o, g: Math.min(gap, dist) };
  });
  const near = (r: Rect, o: Rect & { g: number }) => hits(r, { x: o.x - o.g, y: o.y - o.g, w: o.w + o.g * 2, h: o.h + o.g * 2 });
  let w = Math.max(min.w, want.w);
  let h = Math.max(min.h, want.h);
  for (let pass = 0; pass < 4; pass += 1) {
    const grown = { x: card.x, y: card.y, w, h };
    const inWay = blockers.filter((o) => near(grown, o));
    if (!inWay.length) return grown;
    for (const o of inWay) {
      const maxW = o.x - o.g - card.x; // stop before a card on the right
      const maxH = o.y - o.g - card.y; // stop before a card below
      const rightOk = maxW >= min.w && o.x >= card.x + Math.min(card.w, w) - 1;
      const downOk = maxH >= min.h && o.y >= card.y + Math.min(card.h, h) - 1;
      // Cut the side that loses the least area.
      if (rightOk && downOk) {
        if ((w - maxW) * h <= (h - maxH) * w) w = Math.min(w, maxW); else h = Math.min(h, maxH);
      } else if (rightOk) w = Math.min(w, maxW);
      else if (downOk) h = Math.min(h, maxH);
      else return card;
    }
  }
  const last = { x: card.x, y: card.y, w, h };
  return blockers.some((o) => near(last, o)) ? card : last;
}
