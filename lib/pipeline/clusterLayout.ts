import { rectsOverlap } from './lanes';
import { NODE_H, NODE_W } from '@/stores/pipelineStore';

/**
 * Default gap is wide enough to grab the wire between two cards.
 * The frame can shrink until the gap hits the minimum.
 */
export const CLUSTER_GAP_X = 72;
export const CLUSTER_GAP_Y = 46;
export const CLUSTER_GAP_MIN_X = 28;
export const CLUSTER_GAP_MIN_Y = 20;
/** Inset from the side of the plate to the cards. */
export const CLUSTER_PAD_X = 16;
export const CLUSTER_PAD_BOTTOM = 14;
/** Title band. The cards start just under its bottom rule. */
export const CLUSTER_HEADER = 36;
export const CLUSTER_PAD_TOP = CLUSTER_HEADER + 18;

export interface ClusterRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ClusterEdgeName = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export interface PackedCluster {
  /** Node positions inside the plate, already inset by the padding. */
  positions: Map<string, { x: number; y: number }>;
  width: number;
  height: number;
}

/** Left-to-right columns from the links. Unlinked cards share the first column. */
export function clusterColumns(
  ids: string[],
  edges: readonly { from: string; to: string }[],
): string[][] {
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) return [];
  const indeg = new Map(uniqueIds.map((id) => [id, 0]));
  const outs = new Map(uniqueIds.map((id) => [id, [] as string[]]));
  for (const edge of edges) {
    if (edge.from === edge.to || !indeg.has(edge.from) || !indeg.has(edge.to)) continue;
    indeg.set(edge.to, (indeg.get(edge.to) ?? 0) + 1);
    outs.get(edge.from)?.push(edge.to);
  }

  const layer = new Map<string, number>();
  const processed = new Set<string>();
  const queue = uniqueIds.filter((id) => (indeg.get(id) ?? 0) === 0);
  if (queue.length === 0) queue.push(uniqueIds[0]);
  for (const id of queue) layer.set(id, 0);
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (processed.has(id)) continue;
    processed.add(id);
    for (const next of outs.get(id) ?? []) {
      if (processed.has(next)) continue;
      layer.set(next, Math.max(layer.get(next) ?? 0, (layer.get(id) ?? 0) + 1));
      indeg.set(next, (indeg.get(next) ?? 1) - 1);
      if ((indeg.get(next) ?? 0) === 0) queue.push(next);
    }
  }
  for (const id of uniqueIds) if (!layer.has(id)) layer.set(id, 0);

  const columns = new Map<number, string[]>();
  for (const id of uniqueIds) {
    const column = layer.get(id) ?? 0;
    const members = columns.get(column) ?? [];
    members.push(id);
    columns.set(column, members);
  }
  return [...columns.keys()].sort((a, b) => a - b).map((column) => columns.get(column) ?? []);
}

export type ClusterSizeOf = (id: string) => { w: number; h: number };

const defaultSizeOf: ClusterSizeOf = () => ({ w: NODE_W, h: NODE_H });

function columnWidths(columns: readonly string[][], sizeOf: ClusterSizeOf): number[] {
  return columns.map((members) => Math.max(NODE_W, ...members.map((id) => sizeOf(id).w)));
}

function columnHeights(columns: readonly string[][], sizeOf: ClusterSizeOf, gapY: number): number[] {
  return columns.map((members) => {
    let h = 0;
    members.forEach((id, row) => {
      h += sizeOf(id).h + (row > 0 ? gapY : 0);
    });
    return Math.max(NODE_H, h);
  });
}

/**
 * Lay a workflow out left to right along its links, with room to grab the
 * wire and a tight margin inside the colored group.
 */
export function packCluster(
  ids: string[],
  edges: readonly { from: string; to: string }[],
  sizeOf: ClusterSizeOf = defaultSizeOf,
): PackedCluster {
  const positions = new Map<string, { x: number; y: number }>();
  const columns = clusterColumns(ids, edges);
  if (columns.length === 0) {
    return { positions, width: CLUSTER_PAD_X * 2, height: CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM };
  }
  const widths = columnWidths(columns, sizeOf);
  let xCursor = CLUSTER_PAD_X;
  let maxColH = NODE_H;
  columns.forEach((members, columnIndex) => {
    let yCursor = CLUSTER_PAD_TOP;
    members.forEach((id, row) => {
      const size = sizeOf(id);
      positions.set(id, { x: xCursor, y: yCursor });
      yCursor += size.h + (row < members.length - 1 ? CLUSTER_GAP_Y : 0);
    });
    maxColH = Math.max(maxColH, yCursor - CLUSTER_PAD_TOP);
    xCursor += widths[columnIndex] + (columnIndex < columns.length - 1 ? CLUSTER_GAP_X : 0);
  });
  return {
    positions,
    width: xCursor + CLUSTER_PAD_X,
    height: CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM + maxColH,
  };
}

/** Smallest plate that still keeps the minimum gap and the header. */
export function minClusterSize(
  ids: string[],
  edges: readonly { from: string; to: string }[],
  sizeOf: ClusterSizeOf = defaultSizeOf,
): { w: number; h: number } {
  const columns = clusterColumns(ids, edges);
  if (columns.length === 0) {
    return { w: CLUSTER_PAD_X * 2, h: CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM };
  }
  const widths = columnWidths(columns, sizeOf);
  const heights = columnHeights(columns, sizeOf, CLUSTER_GAP_MIN_Y);
  const totalW = widths.reduce((sum, w, i) => sum + w + (i > 0 ? CLUSTER_GAP_MIN_X : 0), 0);
  return {
    w: CLUSTER_PAD_X * 2 + totalW,
    h: CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM + Math.max(...heights, NODE_H),
  };
}

/**
 * Place cards inside a plate. Extra width and height become space between
 * cards. The gap never drops below the minimum, so the plate cannot shrink
 * past {@link minClusterSize}.
 */
export function placeCluster(
  ids: string[],
  edges: readonly { from: string; to: string }[],
  frame: ClusterRect,
  sizeOf: ClusterSizeOf = defaultSizeOf,
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  const columns = clusterColumns(ids, edges);
  if (columns.length === 0) return positions;
  const widths = columnWidths(columns, sizeOf);
  const fx = Number.isFinite(frame?.x) ? frame.x : 0;
  const fy = Number.isFinite(frame?.y) ? frame.y : 0;
  const fw = Number.isFinite(frame?.w) ? frame.w : 0;
  const fh = Number.isFinite(frame?.h) ? frame.h : 0;
  const innerW = fw - CLUSTER_PAD_X * 2;
  const innerH = fh - CLUSTER_PAD_TOP - CLUSTER_PAD_BOTTOM;
  const usedW = widths.reduce((sum, w) => sum + w, 0);
  const gapX = columns.length <= 1
    ? 0
    : Math.max(CLUSTER_GAP_MIN_X, (innerW - usedW) / (columns.length - 1));
  let xCursor = fx + CLUSTER_PAD_X;
  columns.forEach((members, columnIndex) => {
    const colInner = members.reduce((sum, id) => sum + sizeOf(id).h, 0);
    const colGap = members.length <= 1
      ? 0
      : Math.max(CLUSTER_GAP_MIN_Y, (innerH - colInner) / (members.length - 1));
    let yCursor = fy + CLUSTER_PAD_TOP;
    members.forEach((id) => {
      positions.set(id, { x: xCursor, y: yCursor });
      yCursor += sizeOf(id).h + colGap;
    });
    xCursor += widths[columnIndex] + (columnIndex < columns.length - 1 ? gapX : 0);
  });
  return positions;
}

/** Drag one side or corner. The plate stops at `min`. */
export function resizeClusterFrame(
  start: ClusterRect,
  edge: ClusterEdgeName,
  dx: number,
  dy: number,
  min: { w: number; h: number },
): ClusterRect {
  const safeDx = Number.isFinite(dx) ? dx : 0;
  const safeDy = Number.isFinite(dy) ? dy : 0;
  const minW = Number.isFinite(min?.w) && min.w > 0 ? min.w : 0;
  const minH = Number.isFinite(min?.h) && min.h > 0 ? min.h : 0;
  let { x, y, w, h } = start;
  if (edge.includes('e')) w = Math.max(minW, start.w + safeDx);
  if (edge.includes('s')) h = Math.max(minH, start.h + safeDy);
  if (edge.includes('w')) {
    w = Math.max(minW, start.w - safeDx);
    x = start.x + start.w - w;
  }
  if (edge.includes('n')) {
    h = Math.max(minH, start.h - safeDy);
    y = start.y + start.h - h;
  }
  return { x, y, w, h };
}

function overlapRatio(frame: ClusterRect, view: ClusterRect): number {
  const x = Math.max(0, Math.min(frame.x + frame.w, view.x + view.w) - Math.max(frame.x, view.x));
  const y = Math.max(0, Math.min(frame.y + frame.h, view.y + view.h) - Math.max(frame.y, view.y));
  const area = frame.w * frame.h;
  if (!Number.isFinite(area) || area <= 0) return 0;
  return (x * y) / area;
}

export type PlatePoint = { x: number; y: number; w?: number; h?: number };

/** Plate that wraps cards already placed in scene space, using the same padding as the packer. */
export function plateAround(points: readonly PlatePoint[]): ClusterRect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const w = Number.isFinite(point.w) && (point.w as number) > 0 ? (point.w as number) : NODE_W;
    const h = Number.isFinite(point.h) && (point.h as number) > 0 ? (point.h as number) : NODE_H;
    if (point.x < minX) minX = point.x;
    if (point.y < minY) minY = point.y;
    if (point.x + w > maxX) maxX = point.x + w;
    if (point.y + h > maxY) maxY = point.y + h;
    count += 1;
  }
  if (count === 0) {
    return {
      x: 0,
      y: 0,
      w: CLUSTER_PAD_X * 2,
      h: CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM,
    };
  }
  return {
    x: minX - CLUSTER_PAD_X,
    y: minY - CLUSTER_PAD_TOP,
    w: maxX - minX + CLUSTER_PAD_X * 2,
    h: maxY - minY + CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM,
  };
}

/** Grow `frame` so it fully contains the children plate (never shrinks). */
export function ensureFrameContains(frame: ClusterRect, children: ClusterRect): ClusterRect {
  const fx = Number.isFinite(frame?.x) ? frame.x : children.x;
  const fy = Number.isFinite(frame?.y) ? frame.y : children.y;
  const fw = Number.isFinite(frame?.w) ? frame.w : 0;
  const fh = Number.isFinite(frame?.h) ? frame.h : 0;
  const x = Math.min(fx, children.x);
  const y = Math.min(fy, children.y);
  const right = Math.max(fx + fw, children.x + children.w);
  const bottom = Math.max(fy + fh, children.y + children.h);
  return { x, y, w: right - x, h: bottom - y };
}

/**
 * Put the plate on the point the screen is looking at. If that rectangle
 * crosses nodes already there, step outward and keep the nearest clear spot
 * that still sits in the view.
 */
export function findClusterOrigin(
  center: { x: number; y: number },
  width: number,
  height: number,
  obstacles: readonly ClusterRect[],
  view?: ClusterRect,
): { x: number; y: number } {
  const cx = Number.isFinite(center?.x) ? center.x : 0;
  const cy = Number.isFinite(center?.y) ? center.y : 0;
  const w = Number.isFinite(width) && width > 0 ? width : 0;
  const h = Number.isFinite(height) && height > 0 ? height : 0;
  const preferred = { x: cx - w / 2, y: cy - h / 2 };
  const clear = (origin: { x: number; y: number }) => !obstacles.some((obstacle) => (
    rectsOverlap({ x: origin.x, y: origin.y, w, h }, obstacle)
  ));
  if (clear(preferred)) return preferred;

  const step = Math.max(56, Math.round(Math.min(w, h) / 4));
  let best: { x: number; y: number; dist: number; seen: number } | undefined;
  for (let ring = 1; ring <= 18; ring += 1) {
    for (let i = -ring; i <= ring; i += 1) {
      for (let j = -ring; j <= ring; j += 1) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        const origin = { x: preferred.x + i * step, y: preferred.y + j * step };
        if (!clear(origin)) continue;
        const seen = view ? overlapRatio({ ...origin, w, h }, view) : 1;
        const dist = i * i + j * j;
        const better = !best
          || (seen >= 0.6 && best.seen < 0.6)
          || ((seen >= 0.6) === (best.seen >= 0.6) && dist < best.dist);
        if (better) best = { x: origin.x, y: origin.y, dist, seen };
      }
    }
    if (best && best.seen >= 0.6) return { x: best.x, y: best.y };
  }
  return best ? { x: best.x, y: best.y } : { x: preferred.x + 19 * step, y: preferred.y };
}
