/**
 * R12 fix NB-06: a backward wire (its input sits left of its output) is routed AROUND the two cards it joins,
 * instead of an S-curve drawn straight through them that reads in the wrong direction.
 * Pure (scene coordinates); EdgeLayer draws the result.
 */

export interface RoutePoint { x: number; y: number }
export interface RouteBox { x: number; y: number; w: number; h: number }

/** Horizontal run out of an output / into an input before the wire turns. */
export const WIRE_STUB = 28;
/** Clearance between a routed wire and the cards it goes around. */
export const WIRE_CLEARANCE = 24;
const CORNER = 14;

/** True when the wire runs right → left (or too short to curve forward), so a plain curve would cross its cards. */
export function isBackwardWire(from: RoutePoint, to: RoutePoint): boolean {
  return to.x < from.x + WIRE_STUB * 2;
}

/**
 * The y of the horizontal run: in the gap between the two cards when one sits clearly above the other, else
 * below or above both (whichever needs the shorter detour).
 */
export function backwardLaneY(from: RoutePoint, to: RoutePoint, fromBox: RouteBox, toBox: RouteBox): number {
  const gap = WIRE_CLEARANCE * 2;
  if (fromBox.y > toBox.y + toBox.h + gap) return (toBox.y + toBox.h + fromBox.y) / 2;
  if (toBox.y > fromBox.y + fromBox.h + gap) return (fromBox.y + fromBox.h + toBox.y) / 2;
  const below = Math.max(fromBox.y + fromBox.h, toBox.y + toBox.h) + WIRE_CLEARANCE;
  const above = Math.min(fromBox.y, toBox.y) - WIRE_CLEARANCE;
  const cost = (y: number) => Math.abs(from.y - y) + Math.abs(to.y - y);
  return cost(below) <= cost(above) ? below : above;
}

/** Corner points of the route: out of the output, round both cards, into the input from its left. */
export function backwardRoute(from: RoutePoint, to: RoutePoint, fromBox: RouteBox, toBox: RouteBox): RoutePoint[] {
  const laneY = backwardLaneY(from, to, fromBox, toBox);
  const outX = Math.max(from.x, fromBox.x + fromBox.w) + WIRE_STUB;
  const inX = Math.min(to.x, toBox.x) - WIRE_STUB;
  return [
    from,
    { x: outX, y: from.y },
    { x: outX, y: laneY },
    { x: inX, y: laneY },
    { x: inX, y: to.y },
    to,
  ];
}

/** An orthogonal polyline as an SVG path with rounded corners. */
export function roundedOrthoPath(points: readonly RoutePoint[], radius = CORNER): string {
  if (points.length === 0) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1];
    const at = points[i];
    const next = points[i + 1];
    const inLen = Math.hypot(at.x - prev.x, at.y - prev.y);
    const outLen = Math.hypot(next.x - at.x, next.y - at.y);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    if (r <= 0.5) { d += ` L ${at.x} ${at.y}`; continue; }
    const ax = at.x - ((at.x - prev.x) / inLen) * r;
    const ay = at.y - ((at.y - prev.y) / inLen) * r;
    const bx = at.x + ((next.x - at.x) / outLen) * r;
    const by = at.y + ((next.y - at.y) / outLen) * r;
    d += ` L ${ax} ${ay} Q ${at.x} ${at.y}, ${bx} ${by}`;
  }
  const last = points[points.length - 1];
  return `${d} L ${last.x} ${last.y}`;
}

/** SVG path of a backward wire, routed around both cards. */
export function backwardWirePath(from: RoutePoint, to: RoutePoint, fromBox: RouteBox, toBox: RouteBox): string {
  return roundedOrthoPath(backwardRoute(from, to, fromBox, toBox));
}
