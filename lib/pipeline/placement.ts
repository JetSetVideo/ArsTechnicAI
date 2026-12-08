// ─────────────────────────────────────────────────────────────────────────────
// Where a new node lands on the canvas. Pure (scene coordinates), client-safe.
//
// New nodes are free cards (not lane members): next to the node you are working
// on, inside the part of the canvas you can see, never on top of another card.
// ─────────────────────────────────────────────────────────────────────────────

export interface Box { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }

export const PLACE_GAP_X = 72;
export const PLACE_GAP_Y = 32;

function overlaps(a: Box, b: Box, pad = 12): boolean {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
}

function inside(box: Box, view: Box): boolean {
  return box.x >= view.x && box.y >= view.y && box.x + box.w <= view.x + view.w && box.y + box.h <= view.y + view.h;
}

/**
 * Nearest spot to `preferred` that does not cover an existing card: walks down,
 * then up, then one column further, in card-sized steps.
 */
export function freeSpot(preferred: Point, size: { w: number; h: number }, taken: Box[], direction: 1 | -1 = 1): Point {
  const stepY = size.h + PLACE_GAP_Y;
  const stepX = (size.w + PLACE_GAP_X) * direction;
  for (let col = 0; col < 8; col += 1) {
    for (const row of [0, 1, -1, 2, -2, 3, -3]) {
      const at = { x: preferred.x + col * stepX, y: preferred.y + row * stepY };
      if (!taken.some((box) => overlaps({ ...at, ...size }, box))) return at;
    }
  }
  return { x: preferred.x, y: preferred.y + stepY * 4 };
}

export interface NewNodeInput {
  /** Cards already on the canvas (as drawn). */
  taken: Box[];
  size: { w: number; h: number };
  /** Part of the canvas the user can see, in scene coordinates (inspector excluded). */
  view: Box | null;
  /** The card the user is working on (selected), if any. */
  anchor: Box | null;
}

/**
 * Right of the selected card, else left of it, else below it — whichever is
 * free and visible first (right of it when none is visible); without a selection,
 * the centre of the visible canvas. The caller pans when the result is off-screen.
 */
export function newNodeSpot({ taken, size, view, anchor }: NewNodeInput): Point {
  if (anchor) {
    const candidates: { at: Point; dir: 1 | -1 }[] = [
      { at: { x: anchor.x + anchor.w + PLACE_GAP_X, y: anchor.y }, dir: 1 },
      { at: { x: anchor.x - size.w - PLACE_GAP_X, y: anchor.y }, dir: -1 },
      { at: { x: anchor.x, y: anchor.y + anchor.h + PLACE_GAP_Y }, dir: 1 },
    ];
    for (const c of candidates) {
      const spot = freeSpot(c.at, size, taken, c.dir);
      if (!view || inside({ ...spot, ...size }, view)) return spot;
    }
    // No visible room (small window, zoomed in): keep the left → right flow; the caller pans to it.
    return freeSpot(candidates[0].at, size, taken);
  }
  if (view) {
    const centre = { x: view.x + view.w / 2 - size.w / 2, y: view.y + view.h / 2 - size.h / 2 };
    return freeSpot(centre, size, taken);
  }
  return freeSpot({ x: 80, y: 80 }, size, taken);
}
