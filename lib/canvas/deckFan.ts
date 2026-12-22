/** Collapsed version stack: every buried picture keeps a visible border strip above the card. */

/** Px between neighbouring border strips. Shrinks when many pictures share the fan, never below 8. */
export function collapsedDeckStep(count: number): number {
  if (count <= 0) return 0;
  return Math.max(8, Math.min(12, Math.round(72 / count)));
}

/** How far the fan rises above the card, including the front card's own edge. */
export function collapsedDeckRise(count: number): number {
  return count <= 0 ? 0 : count * collapsedDeckStep(count);
}

/** Offset of buried card `index` (0 = nearest the front). Borders fan upward. */
export function collapsedDeckOffset(index: number, count: number): { x: number; y: number } {
  return { x: 0, y: -(index + 1) * collapsedDeckStep(count) };
}
