// Which Cut piece sits under a point on the source picture. A point in a gutter belongs to the
// nearest piece, so moving the cursor across a piece edge hands off to the next piece.
import type { Box } from './types';

export interface HitPiece {
  piece: number;
  box: Box;
}

/** Distance from a point to a box (0 when the point is inside). */
function boxDistance(x: number, y: number, box: Box): number {
  const dx = x < box.x ? box.x - x : x > box.x + box.w ? x - (box.x + box.w) : 0;
  const dy = y < box.y ? box.y - y : y > box.y + box.h ? y - (box.y + box.h) : 0;
  return Math.hypot(dx, dy);
}

/**
 * Source-pixel point → piece number. Inside a box, that piece. In a gutter, the nearest piece
 * (a tie keeps the lower number, so the hand-off happens once the cursor is closer to the next
 * piece). Farther than `gutter` px from every piece, null.
 */
export function pieceAt(x: number, y: number, pieces: readonly HitPiece[], gutter = 48): number | null {
  let best: { piece: number; d: number } | null = null;
  for (const p of pieces) {
    const b = p.box;
    if (!(b.w > 0) || !(b.h > 0)) continue;
    const d = boxDistance(x, y, b);
    if (!best || d < best.d || (d === best.d && p.piece < best.piece)) best = { piece: p.piece, d };
  }
  if (!best || best.d > gutter) return null;
  return best.piece;
}
