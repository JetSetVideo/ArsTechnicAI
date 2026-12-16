import { PICTURE_EDIT_FAMILY } from '@/lib/pipeline/nodes/editNodes';
import { wirePortFor, type CustomWorkflowSummary } from '@/lib/pipeline/customWorkflow';

/** One slice per workshop group. A tenth group would open from More. */
export const WHEEL_MAX_SLICES = 9;

export interface WheelOption {
  id: string;
  label: string;
  hint?: string;
  icon: string;
  color: string;
  /** A family row: picking it opens these choices beside it (drill-down). */
  children?: WheelOption[];
}

export interface WheelSlice {
  id: string;
  label: string;
  icon: string;
  color: string;
  options: WheelOption[];
}

export function packWheelSlices(
  slices: WheelSlice[],
  max = WHEEL_MAX_SLICES,
): { ring: WheelSlice[]; overflow: WheelSlice[] } {
  if (slices.length <= max) return { ring: slices, overflow: [] };
  return { ring: slices.slice(0, max - 1), overflow: slices.slice(max - 1) };
}

/** A family of node types that folds into one drill-down row when a slice gets long. */
export interface WheelFamily {
  id: string;
  label: string;
  icon: string;
  match: (optionId: string) => boolean;
}

/**
 * W9: the 12 picture-edit nodes (Edit a part … Layered SVG, docs/w9-edit/BRIEF.md) fold under Visuals as ONE
 * "Edit ▸" row — it replaced W7's "Banana 3 ▸" and absorbed "Light & cam": measured at 1440×900, the 12-row child
 * column (474 px) fits beside the wheel, and Visuals drops to 5 rows (no second column).
 */
export const WHEEL_FAMILIES: WheelFamily[] = [
  { id: 'family:edit', label: 'Edit', icon: 'wand', match: (id) => (PICTURE_EDIT_FAMILY as readonly string[]).includes(id) },
];

/** Longest submenu that stays flat; beyond it families with ≥ 2 members fold into one row each. */
export const WHEEL_FLAT_MAX = 6;

export function groupWheelOptions(
  options: WheelOption[],
  families: WheelFamily[] = WHEEL_FAMILIES,
  flatMax = WHEEL_FLAT_MAX,
): WheelOption[] {
  if (options.length <= flatMax) return options;
  const out: WheelOption[] = [];
  const folded = new Set<string>();
  for (const option of options) {
    if (folded.has(option.id)) continue;
    const family = families.find((item) => item.match(option.id));
    const members = family ? options.filter((item) => family.match(item.id)) : [];
    if (!family || members.length < 2) {
      out.push(option);
      continue;
    }
    members.forEach((item) => folded.add(item.id));
    out.push({
      id: family.id,
      label: family.label,
      hint: `${members.length} choices`,
      icon: family.icon,
      color: option.color,
      children: members,
    });
  }
  return out;
}

/** Pie slice from an inner radius to the rim, with a gap so the cuts stay visible. */
export function wedgePolygon(
  index: number,
  count: number,
  inner = 13,
  outer = 49,
  gap = 0.04,
): string {
  const start = -Math.PI / 2 + (index / count) * Math.PI * 2 + gap;
  const end = -Math.PI / 2 + ((index + 1) / count) * Math.PI * 2 - gap;
  const steps = 10;
  const arc = (radius: number, from: number, to: number) => {
    const pts: string[] = [];
    for (let step = 0; step <= steps; step += 1) {
      const angle = from + (to - from) * (step / steps);
      const x = 50 + Math.cos(angle) * radius;
      const y = 50 + Math.sin(angle) * radius;
      pts.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`);
    }
    return pts;
  };
  const outerArc = arc(outer, start, end);
  const innerArc = arc(inner, end, start);
  return `polygon(${[...outerArc, ...innerArc].join(', ')})`;
}

export function wedgeMidAngle(index: number, count: number): number {
  return -Math.PI / 2 + ((index + 0.5) / count) * Math.PI * 2;
}

/** Default Settings › Node wheel size. Every geometry function takes the rendered size (P-ux-3). */
export const WHEEL_SIZE = 280;
export const OPTION_W = 140;
export const OPTION_H = 34;
export const OPTION_GAP = 6;
const PITCH = OPTION_H + OPTION_GAP;
const COLUMN_STEP = OPTION_W + OPTION_GAP;

/** Rim radius `r` (wedges end here) and the nose radius `ρ = r + 10` where submenus dock. */
export function wheelRadii(size = WHEEL_SIZE): { rim: number; nose: number } {
  const rim = size * 0.49;
  return { rim, nose: rim + 10 };
}

export interface OptionBox { left: number; top: number; width: number; height: number }

/** Wheel-element bounds (origin = the wheel element's top-left, centre at size/2). */
export interface MenuSpace {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface Rect { x: number; y: number }

/** Distance from the wheel centre (0,0) to the nearest point of a centre-origin box. */
function nearestDistance(box: Rect): number {
  const qx = Math.min(Math.max(0, box.x), box.x + OPTION_W);
  const qy = Math.min(Math.max(0, box.y), box.y + OPTION_H);
  return Math.hypot(qx, qy);
}

function angleDelta(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

type Axis = 'x' | 'y';

/**
 * Columns are centred on the nose while |cos θ| is below this (top/bottom slices). P-ux-2 says 0.3; 0.45 also
 * centres the near-vertical slices of a 7- or 9-slice wheel (θ = −64°/−70°), whose left-docked columns otherwise
 * drift up to 8.6° past the slice edge (measured, tests/lib/wheelSlices.test.ts "centroid").
 */
const CENTRED_BELOW = 0.45;

interface SliceFrame {
  c: number;
  s: number;
  /** side slices (|s| ≤ 0.5) stack up to 6 rows; others 3. */
  side: boolean;
  /** rim clearance pushes horizontally (side + diagonal) or vertically (top/bottom). */
  push: Axis;
  /** the viewport fit slides the column along this axis only. */
  slide: Axis;
}

function frameOf(mid: number): SliceFrame {
  const c = Math.cos(mid);
  const s = Math.sin(mid);
  const side = Math.abs(s) <= 0.5;
  const push: Axis = side || Math.abs(c) >= CENTRED_BELOW ? 'x' : 'y';
  return { c, s, side, push, slide: push === 'x' ? 'y' : 'x' };
}

/** Push a chip outward in 2 px steps until no point of it is inside the nose circle. */
function clearRim(box: Rect, frame: SliceFrame, nose: number): Rect {
  const next = { ...box };
  for (let guard = 0; guard < 400 && nearestDistance(next) < nose - 0.01; guard += 1) {
    if (frame.push === 'x') next.x += frame.c >= 0 ? 2 : -2;
    else next.y += frame.s >= 0 ? 2 : -2;
  }
  return next;
}

/** Push a whole column outward (vertically) until none of its chips is inside the nose circle. */
function clearRimColumn(column: Rect[], frame: SliceFrame, nose: number): Rect[] {
  let shift = 0;
  const moved = () => column.map((box) => ({ x: box.x, y: box.y + shift }));
  for (let guard = 0; guard < 400 && moved().some((box) => nearestDistance(box) < nose - 0.01); guard += 1) {
    shift += frame.s >= 0 ? 2 : -2;
  }
  return moved();
}

/**
 * Nose-docked column(s), centre-origin, before any viewport fit (P-ux-2 rules 1-3). Side and diagonal columns bend
 * chip by chip around the rim (horizontal push); a second column starts 6 px past the widest chip of the first, so
 * the bend never makes them collide. Top/bottom columns sit side by side and clear the rim as rigid blocks.
 */
function dockedColumns(mid: number, count: number, size: number, perColumn?: number): Rect[] {
  const { nose } = wheelRadii(size);
  const frame = frameOf(mid);
  const nx = nose * frame.c;
  const ny = nose * frame.s;
  const per = perColumn ?? (frame.side ? 6 : 3);
  const columns: number[] = [];
  for (let left = count; left > 0; left -= per) columns.push(Math.min(per, left));
  const boxes: Rect[] = [];
  let edge = nx;
  columns.forEach((rows, col) => {
    const height = rows * PITCH - OPTION_GAP;
    let y: number;
    if (frame.side) y = ny - height / 2;
    else if (frame.s > 0) y = ny;
    else y = ny - height;
    const rowsAt = (x: number) => Array.from({ length: rows }, (_, row) => ({ x, y: y + row * PITCH }));
    if (frame.push === 'y') {
      // Pure top/bottom: columns side by side, centred. Near-vertical slices: first column centred on the nose,
      // extra columns continue on the slice's own side (a centred block there ties two chips for "nearest").
      const x = Math.abs(frame.c) < 0.15
        ? nx - OPTION_W / 2 + (col - (columns.length - 1) / 2) * COLUMN_STEP
        : nx - OPTION_W / 2 + col * COLUMN_STEP * (frame.c < 0 ? -1 : 1);
      boxes.push(...clearRimColumn(rowsAt(x), frame, nose));
      return;
    }
    const x = frame.c >= 0 ? edge : edge - OPTION_W;
    const column = rowsAt(x).map((box) => clearRim(box, frame, nose));
    boxes.push(...column);
    edge = frame.c >= 0
      ? Math.max(...column.map((box) => box.x + OPTION_W)) + OPTION_GAP
      : Math.min(...column.map((box) => box.x)) - OPTION_GAP;
  });
  return boxes;
}

function overflowAlong(boxes: Rect[], axis: Axis, space: MenuSpace, center: number): number {
  const lo = axis === 'x' ? space.minX - center : space.minY - center;
  const hi = axis === 'x' ? space.maxX - center : space.maxY - center;
  const extent = axis === 'x' ? OPTION_W : OPTION_H;
  const min = Math.min(...boxes.map((box) => box[axis]));
  const max = Math.max(...boxes.map((box) => box[axis] + extent));
  if (min < lo) return lo - min;
  if (max > hi) return hi - max;
  return 0;
}

function totalOverflow(boxes: Rect[], space: MenuSpace | undefined, center: number): number {
  if (!space) return 0;
  return boxes.reduce((sum, box) => (
    sum
    + Math.max(0, space.minX - center - box.x)
    + Math.max(0, box.x + OPTION_W - (space.maxX - center))
    + Math.max(0, space.minY - center - box.y)
    + Math.max(0, box.y + OPTION_H - (space.maxY - center))
  ), 0);
}

/** A1: the chip nearest the wheel keeps its centre inside the slice band (± span/2 + 12°). */
export function anchoredToSlice(boxes: OptionBox[], mid: number, span: number, size = WHEEL_SIZE): boolean {
  if (boxes.length === 0) return true;
  const c = size / 2;
  const rects = boxes.map((box) => ({ x: box.left - c, y: box.top - c }));
  const near = rects.reduce((best, box) => (nearestDistance(box) < nearestDistance(best) ? box : best), rects[0]);
  const angle = Math.atan2(near.y + OPTION_H / 2, near.x + OPTION_W / 2);
  return Math.abs(angleDelta(angle, mid)) <= span / 2 + (12 * Math.PI) / 180 + 1e-6;
}

function toBoxes(rects: Rect[], size: number): OptionBox[] {
  const c = size / 2;
  return rects.map((rect) => ({ left: rect.x + c, top: rect.y + c, width: OPTION_W, height: OPTION_H }));
}

/**
 * P-ux-2 "nose-docked column": the submenu docks on the open slice's nose (ρ = 0.49·size + 10), grows away from
 * the wheel, hugs the rim, and — when the canvas is short — slides only along its own axis, never so far that the
 * chip nearest the wheel leaves the slice band. Boxes are in wheel-element coordinates (centre at size/2).
 */
export function optionBoxes(
  mid: number,
  count: number,
  space?: MenuSpace,
  span = (Math.PI * 2) / WHEEL_MAX_SLICES,
  size = WHEEL_SIZE,
): OptionBox[] {
  if (count <= 0) return [];
  const center = size / 2;
  const docked = dockedColumns(mid, count, size);
  if (!space || totalOverflow(docked, space, center) === 0) return toBoxes(docked, size);
  // Same slice, other column splits (one tall column first): the first that fits after its slide wins.
  const frame = frameOf(mid);
  const preferred = frame.side ? 6 : 3;
  const splits = [preferred, count, ...Array.from({ length: count }, (_, index) => index + 1)]
    .filter((per, index, list) => per <= count && list.indexOf(per) === index);
  let best: Rect[] | null = null;
  let bestOverflow = Infinity;
  for (const per of splits) {
    const placed = slideIntoSpace(dockedColumns(mid, count, size, per), mid, span, size, space);
    const left = totalOverflow(placed, space, center);
    if (left === 0) return toBoxes(placed, size);
    if (left < bestOverflow) {
      best = placed;
      bestOverflow = left;
    }
  }
  // Nothing fits while anchored (a 420 px wheel on a short canvas): staying on screen beats staying in the band.
  // First the free slide; then dock on a nose turned toward the open side in 3° steps (≤ 60°).
  const free = slideIntoSpace(best ?? docked, mid, span, size, space, false);
  if (totalOverflow(free, space, center) < bestOverflow) {
    best = free;
    bestOverflow = totalOverflow(free, space, center);
  }
  for (let step = 1; step <= 20 && bestOverflow > 0; step += 1) {
    for (const sign of [1, -1]) {
      const turned = mid + sign * step * 3 * (Math.PI / 180);
      const placed = slideIntoSpace(dockedColumns(turned, count, size), turned, span, size, space, false);
      const left = totalOverflow(placed, space, center);
      if (left < bestOverflow) {
        best = placed;
        bestOverflow = left;
      }
    }
  }
  return toBoxes(best ?? docked, size);
}

/** Rule 4: slide along the column's own axis toward the canvas, stopping before A1 would break. */
function slideIntoSpace(docked: Rect[], mid: number, span: number, size: number, space: MenuSpace, anchored = true): Rect[] {
  const { nose } = wheelRadii(size);
  const frame = frameOf(mid);
  const want = overflowAlong(docked, frame.slide, space, size / 2);
  if (want === 0) return docked;
  const shifted = (t: number) => (frame.push === 'y'
    ? clearRimColumn(docked.map((box) => ({ x: box.x + t, y: box.y })), frame, nose)
    : docked.map((box) => clearRim({ x: box.x, y: box.y + t }, frame, nose)));
  let best = docked;
  const step = Math.sign(want) * 2;
  for (let t = step; Math.abs(t) < Math.abs(want) + Math.abs(step); t += step) {
    const next = shifted(Math.abs(t) > Math.abs(want) ? want : t);
    if (anchored && !anchoredToSlice(toBoxes(next, size), mid, span, size)) break;
    best = next;
  }
  return best;
}

export function optionBox(mid: number, index: number, count: number, space?: MenuSpace, span?: number, size = WHEEL_SIZE): OptionBox {
  return optionBoxes(mid, count, space, span, size)[index];
}

function overlaps(a: OptionBox, b: OptionBox): boolean {
  return a.left < b.left + b.width + OPTION_GAP - 0.01
    && a.left + a.width + OPTION_GAP - 0.01 > b.left
    && a.top < b.top + b.height + OPTION_GAP - 0.01
    && a.top + a.height + OPTION_GAP - 0.01 > b.top;
}

/**
 * Drill-down (rule 5): the child column docks to the parent chip's outer side (± 148 px), top aligned with the
 * parent, clear of the rim and of the submenu it came from, slid vertically into the canvas.
 */
export function childBoxes(
  parent: OptionBox,
  _mid: number,
  count: number,
  space?: MenuSpace,
  family: OptionBox[] = [parent],
  size = WHEEL_SIZE,
): OptionBox[] {
  if (count <= 0) return [];
  const center = size / 2;
  const { nose } = wheelRadii(size);
  const px = parent.left + parent.width / 2 - center;
  const side = px >= 0 ? 1 : -1;
  const frame: SliceFrame = { c: side, s: 0, side: true, push: 'x', slide: 'y' };
  const build = (offset: number) => {
    const x = side > 0 ? parent.left - center + offset : parent.left - center - offset;
    const rects: Rect[] = [];
    for (let row = 0; row < count; row += 1) {
      rects.push(clearRim({ x, y: parent.top - center + row * PITCH }, frame, nose));
    }
    return rects;
  };
  let offset = OPTION_W + 8;
  let rects = build(offset);
  for (let guard = 0; guard < 6 && toBoxes(rects, size).some((box) => family.some((other) => overlaps(box, other))); guard += 1) {
    offset += COLUMN_STEP;
    rects = build(offset);
  }
  if (space) {
    const want = overflowAlong(rects, 'y', space, center);
    if (want !== 0) rects = rects.map((rect) => clearRim({ x: rect.x, y: rect.y + want }, frame, nose));
  }
  return toBoxes(rects, size);
}

/** The bridge element extends this far past the wheel on every side (size-independent hit area). */
export const MENU_BRIDGE_PAD = 520;

function hull(points: [number, number][]): [number, number][] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/**
 * Hover bridge (rule 6): convex hull of the open wedge and its chips + 12 px, in the bridge element's own
 * coordinates (the element sits at −MENU_BRIDGE_PAD around the wheel). The pointer can travel wedge → chips
 * without the menu closing, and nothing outside that hull keeps it open.
 */
export function menuBridge(mid: number, boxes: OptionBox[], size = WHEEL_SIZE, span = (Math.PI * 2) / WHEEL_MAX_SLICES): string {
  if (boxes.length === 0) return '';
  const c = size / 2;
  const { rim } = wheelRadii(size);
  const pad = 12;
  const points: [number, number][] = [[c, c]];
  for (let step = 0; step <= 6; step += 1) {
    const angle = mid - span / 2 + (span * step) / 6;
    points.push([c + Math.cos(angle) * (rim + pad), c + Math.sin(angle) * (rim + pad)]);
  }
  for (const box of boxes) {
    points.push([box.left - pad, box.top - pad], [box.left + box.width + pad, box.top - pad]);
    points.push([box.left - pad, box.top + box.height + pad], [box.left + box.width + pad, box.top + box.height + pad]);
  }
  const shape = hull(points).map(([x, y]) => `${(x + MENU_BRIDGE_PAD).toFixed(1)}px ${(y + MENU_BRIDGE_PAD).toFixed(1)}px`);
  return `polygon(${shape.join(', ')})`;
}

/** Leader (rule 6): from the open wedge's outer-arc midpoint to the nearest point of the nearest chip. */
export function leaderLine(mid: number, boxes: OptionBox[], size = WHEEL_SIZE): { x1: number; y1: number; x2: number; y2: number } | null {
  if (boxes.length === 0) return null;
  const c = size / 2;
  const { rim } = wheelRadii(size);
  const x1 = c + Math.cos(mid) * rim;
  const y1 = c + Math.sin(mid) * rim;
  let best = { x2: x1, y2: y1, d: Infinity };
  for (const box of boxes) {
    const x2 = Math.min(Math.max(x1, box.left), box.left + box.width);
    const y2 = Math.min(Math.max(y1, box.top), box.top + box.height);
    const d = Math.hypot(x2 - x1, y2 - y1);
    if (d < best.d) best = { x2, y2, d };
  }
  return { x1, y1, x2: best.x2, y2: best.y2 };
}

/** Horizontal / vertical room the overlay reserves around the disc so a docked column fits (rule 4, A7). */
export const WHEEL_EDGE_ROOM = 28;
export const WHEEL_COLUMN_ROOM_X = COLUMN_STEP;
export const WHEEL_COLUMN_ROOM_Y = 120;
const SPACE_EDGE = 16;

export interface WheelPlacement {
  /** Wheel centre, canvas-local px. */
  x: number;
  y: number;
  /** Chip space in wheel-element coordinates. */
  space: MenuSpace;
  /** The disc had to move away from the drop point (draw a leader to it). */
  moved: boolean;
}

function clampCentre(value: number, padStart: number, limit: number, padEnd: number): number {
  const min = padStart;
  const max = Math.max(min, limit - padEnd);
  return Math.min(Math.max(value, min), max);
}

/**
 * Where the wheel sits for a drop at canvas-local (dropX, dropY): the disc stays `28` px inside the canvas and
 * above the open Film dock (`usableBottom`, P-critic-5 / A7), with room for a docked column beside and below it.
 * When the canvas is too small for that room the disc falls back to the plain 28 px clamp.
 */
export function wheelPlacement(
  drop: { x: number; y: number },
  canvas: { width: number; height: number; usableBottom?: number; usableRight?: number },
  size = WHEEL_SIZE,
): WheelPlacement {
  const bottom = Math.min(canvas.height, canvas.usableBottom ?? canvas.height);
  const right = Math.min(canvas.width, canvas.usableRight ?? canvas.width);
  const half = size / 2;
  const padX = half + WHEEL_EDGE_ROOM + WHEEL_COLUMN_ROOM_X;
  const padY = half + WHEEL_EDGE_ROOM + WHEEL_COLUMN_ROOM_Y;
  const roomyX = right >= padX * 2;
  const roomyY = bottom >= padY * 2;
  const x = clampCentre(drop.x, roomyX ? padX : half + WHEEL_EDGE_ROOM, right, roomyX ? padX : half + WHEEL_EDGE_ROOM);
  const y = clampCentre(drop.y, roomyY ? padY : half + WHEEL_EDGE_ROOM, bottom, roomyY ? padY : half + WHEEL_EDGE_ROOM);
  const originX = x - half;
  const originY = y - half;
  return {
    x,
    y,
    moved: Math.hypot(x - drop.x, y - drop.y) > 4,
    space: {
      minX: SPACE_EDGE - originX,
      minY: SPACE_EDGE - originY,
      maxX: right - SPACE_EDGE - originX,
      maxY: bottom - SPACE_EDGE - originY,
    },
  };
}

// ── W10: "My workflows" slice (lane workflows) ─────────────────────────────

export const MY_WORKFLOWS_SLICE = 'my-workflows';

/**
 * The link wheel's "My workflows" slice: saved workflows with an exposed border port the dropped wire fits
 * (`wireSide` = side of the port the wire was dragged from). Null when none fits. Picking one inserts the
 * workflow in free space and wires it (stores/customWorkflowStore.ts `insert(id, { wire })`).
 */
export function workflowWheelSlice(
  workflows: readonly CustomWorkflowSummary[],
  wire: { type: string; side: 'in' | 'out' },
  color = '#c084fc',
): WheelSlice | null {
  const options: WheelOption[] = [];
  for (const wf of workflows) {
    const port = wirePortFor(wf, wire.type, wire.side);
    if (!port) continue;
    options.push({
      id: wf.id,
      label: wf.name,
      hint: `${port.side === 'in' ? 'takes' : 'sends'} ${port.label} · ${wf.nodeCount} card${wf.nodeCount === 1 ? '' : 's'}`,
      icon: (wf.icon ?? 'boxes').toLowerCase(),
      color,
    });
  }
  if (options.length === 0) return null;
  return { id: MY_WORKFLOWS_SLICE, label: 'My workflows', icon: 'boxes', color, options };
}
