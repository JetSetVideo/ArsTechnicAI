import type { PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { nodePorts } from '@/lib/pipeline/nodePorts';
import { inputRowCount, inputRows } from '@/lib/pipeline/adaptivePorts';
import { isTextOnlyNode } from '@/lib/pipeline/scriptComposition';

export const DEFAULT_NODE_W = 292;
export const DEFAULT_NODE_H = 200;
export const DEFAULT_FREE_SCRIPT_H = 256;
export const MAX_NODE_W = 860;
export const MAX_NODE_H = 820;

const PORT_TOP = 52;
const PORT_SPACING = 22;

export type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export interface NodeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NodeSize {
  w: number;
  h: number;
}

export interface OptimalMeasure {
  /** Longest line / preferred inner width in px for text/script nodes. */
  textMaxLinePx?: number;
  /** Rendered scrollHeight of the text/script body in px at the target width. */
  textScrollHeight?: number;
  /** Natural dimensions of an active image asset, if any. */
  imageNaturalW?: number;
  imageNaturalH?: number;
  /** True when the node has non-empty content (text, tags, or image). */
  hasContent?: boolean;
}

/**
 * R17 GX-4 (GEO): a folded card is drawn as its header only — `.nodeHeader` = 8 + 6 px padding + icon/title/subtitle
 * (~36 px) ≈ 50 px. The stored `width`/`height` are untouched, so unfolding returns the exact open size.
 */
export const FOLDED_CARD_H = 50;
/** R17 GX-4: every input shares ONE socket on the left edge and every output ONE on the right, at header mid-height. */
export const FOLDED_SOCKET_Y = Math.round(FOLDED_CARD_H / 2);

type SizedNode = Pick<PipelineNode, 'type' | 'inLane' | 'width' | 'height'> & {
  params?: PipelineNode['params'];
  /** R17 GX-4, read duck-typed so callers with partial nodes keep compiling. */
  cardFolded?: boolean;
};

/** Canonical rendered width & height of a node on the Workshop canvas. */
export function nodeSize(node: SizedNode): NodeSize {
  const open = openNodeSize(node);
  // R17 GX-4: folded = header height, same width (fit, overlap, view fit, groups, minimap all follow).
  return node.cardFolded ? { w: open.w, h: FOLDED_CARD_H } : open;
}

/** R17 GX-4: the size a card has (or gets back) when open — ignores `cardFolded`. */
export function openNodeSize(node: SizedNode): NodeSize {
  // W10: a card with many ports (Generate: 9 inputs, Prompt variables) defaults tall enough to keep them on the card.
  const defaultH = Math.max(node.type === 'script-gen' && node.inLane === false
    ? DEFAULT_FREE_SCRIPT_H
    : DEFAULT_NODE_H, portFloor(node));
  return {
    w: typeof node.width === 'number' && Number.isFinite(node.width) && node.width > 0
      ? Math.round(node.width)
      : DEFAULT_NODE_W,
    h: typeof node.height === 'number' && Number.isFinite(node.height) && node.height > 0
      ? Math.round(node.height)
      : defaultH,
  };
}

/** R17 GX-4 contract: drawn size of a card folded to its header (whatever its fold flag says now). */
export function foldedSize(node: SizedNode): NodeSize {
  return { w: openNodeSize(node).w, h: FOLDED_CARD_H };
}

/** R17 GX-4 contract: the single socket of a folded card, relative to its top-left (in = left edge, out = right edge). */
export function foldedSocketOffset(node: SizedNode, side: 'in' | 'out'): { x: number; y: number } {
  return { x: side === 'out' ? foldedSize(node).w : 0, y: FOLDED_SOCKET_Y };
}

/** R17 GX-4: how many wires meet a folded card's socket on one side (the "3 in" count). */
export function foldedSocketCount(
  nodeId: string,
  edges: ReadonlyArray<{ from: string; to: string }>,
  side: 'in' | 'out',
): number {
  return edges.reduce((n, e) => n + ((side === 'in' ? e.to : e.from) === nodeId ? 1 : 0), 0);
}

// ── R17 GX-3 (GEO): the card's picture box keeps the picture's natural ratio ──────────────────────────────

/**
 * What surrounds the picture box on a card: `chromeH` = card h − picture box h (header + face band + margins),
 * `chromeW` = card w − picture box w. Measured from the DOM by the card (FRAME); pure here.
 */
export interface PictureLock {
  natural: { w: number; h: number };
  chromeH: number;
  chromeW: number;
}

interface PictureLimits { min: NodeSize; max: NodeSize }

function pictureLimits(min?: Partial<NodeSize>, max?: Partial<NodeSize>): PictureLimits {
  const pos = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : d);
  const maxW = Math.min(MAX_NODE_W, pos(max?.w, MAX_NODE_W));
  const maxH = Math.min(MAX_NODE_H, pos(max?.h, MAX_NODE_H));
  return { min: { w: Math.min(maxW, pos(min?.w, 1)), h: Math.min(maxH, pos(min?.h, 1)) }, max: { w: maxW, h: maxH } };
}

/**
 * Card size whose picture box (card − chrome) has exactly the picture's ratio, starting from a wanted picture-box
 * width. Clamped so the card stays in [min, max]; when the ratio is so extreme that no size in range shows it
 * whole (e.g. 1:8 needs a card narrower than the title), the box is as close as the limits allow and `exact` is false.
 */
function sizeForBoxWidth(boxW: number, lock: PictureLock, lim: PictureLimits): NodeSize & { exact: boolean } {
  const r = lock.natural.h / lock.natural.w; // box h per box w
  const cW = Math.max(0, lock.chromeW);
  const cH = Math.max(0, lock.chromeH);
  const lo = Math.max(lim.min.w - cW, (lim.min.h - cH) / r, 1);
  const hi = Math.min(lim.max.w - cW, (lim.max.h - cH) / r);
  const exact = lo <= hi;
  const bw = exact ? Math.max(lo, Math.min(hi, boxW)) : Math.max(1, hi);
  const w = Math.round(Math.max(lim.min.w, Math.min(lim.max.w, bw + cW)));
  const h = Math.round(Math.max(lim.min.h, Math.min(lim.max.h, bw * r + cH)));
  return { w, h, exact };
}

function validLock(lock: PictureLock | null | undefined): lock is PictureLock {
  return !!lock && Number.isFinite(lock.natural?.w) && Number.isFinite(lock.natural?.h)
    && lock.natural.w > 0 && lock.natural.h > 0 && Number.isFinite(lock.chromeW) && Number.isFinite(lock.chromeH);
}

/**
 * R17 GX-3 contract (L4 corner double-click): the card size that shows the WHOLE picture with no bands.
 * Keeps the current width when that gives a height within [min.h, max.h]; otherwise solves from the nearest
 * allowed height. `exact` = the picture box ratio equals the picture's (± rounding).
 */
export function pictureFitSize(opts: {
  natural: { w: number; h: number };
  chromeH: number;
  chromeW: number;
  current: NodeSize;
  min?: Partial<NodeSize>;
  max?: Partial<NodeSize>;
}): NodeSize & { exact: boolean } {
  const lim = pictureLimits(opts.min, opts.max);
  const lock: PictureLock = { natural: opts.natural, chromeH: opts.chromeH, chromeW: opts.chromeW };
  if (!validLock(lock)) {
    return { w: Math.round(opts.current.w), h: Math.round(opts.current.h), exact: false };
  }
  return sizeForBoxWidth(opts.current.w - Math.max(0, opts.chromeW), lock, lim);
}

/**
 * R17 GX-3 contract (L4 hand resize): like `computeResizedRect`, but a CORNER drag keeps the picture box at the
 * picture's ratio (the picture scales, never gets bands); the dominant axis of the drag wins and the opposite
 * corner stays anchored. Edge handles (n/s/e/w) and a missing/invalid lock fall back to the free resize.
 */
export function resizeKeepingPicture(
  orig: NodeRect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  minSize: NodeSize,
  lock: PictureLock | null | undefined,
): NodeRect {
  const hasE = handle.includes('e');
  const hasW = handle.includes('w');
  const hasS = handle.includes('s');
  const hasN = handle.includes('n');
  if (!((hasE || hasW) && (hasS || hasN)) || !validLock(lock)) {
    return computeResizedRect(orig, handle, dx, dy, minSize, false);
  }
  const lim = pictureLimits(minSize);
  const safeDx = Number.isFinite(dx) ? dx : 0;
  const safeDy = Number.isFinite(dy) ? dy : 0;
  const origX = Number.isFinite(orig?.x) ? orig.x : 0;
  const origY = Number.isFinite(orig?.y) ? orig.y : 0;
  const origW = Number.isFinite(orig?.w) && orig.w > 0 ? orig.w : lim.min.w;
  const origH = Number.isFinite(orig?.h) && orig.h > 0 ? orig.h : lim.min.h;
  const cW = Math.max(0, lock.chromeW);
  const cH = Math.max(0, lock.chromeH);
  const r = lock.natural.h / lock.natural.w;
  const rawW = origW + (hasE ? safeDx : -safeDx);
  const rawH = origH + (hasS ? safeDy : -safeDy);
  const boxFromW = rawW - cW;
  const boxFromH = (rawH - cH) / r;
  const scaleW = Math.abs(rawW - origW) / Math.max(1, origW);
  const scaleH = Math.abs(rawH - origH) / Math.max(1, origH);
  const size = sizeForBoxWidth(scaleW >= scaleH ? boxFromW : boxFromH, lock, lim);
  return {
    x: Math.round(hasW ? origX + (origW - size.w) : origX),
    y: Math.round(hasN ? origY + (origH - size.h) : origY),
    w: size.w,
    h: size.h,
  };
}

/** Height that keeps the last port row above the card's rounded bottom corner (resolved ports, W10). */
export function portFloor(node: { type: string; id?: string; params?: PipelineNode['params'] }): number {
  const ports = nodePorts(node);
  // R12 A2: an adaptive card (Generate) counts only the rows it draws — wired inputs + the add slot.
  const maxPorts = Math.max(inputRowCount(node), ports.outputs.length);
  return maxPorts > 0 ? PORT_TOP + (maxPorts - 1) * PORT_SPACING + 36 : 0;
}

/**
 * R15 PT-1: height the card WOULD need to hold its unrolled input rows (hover / focus on a collapsePorts card).
 * Never used for the card's own size (hover must not resize it); same formula as `portFloor`, rows from
 * `inputRows(..., { unrolled: true })` with the wired set the card renders with.
 */
export function unrolledFloor(
  node: { type: string; id?: string; params?: PipelineNode['params'] },
  wired: ReadonlySet<string>,
): number {
  const rows = Math.max(inputRows(node, wired, null, { unrolled: true }).length, nodePorts(node).outputs.length);
  return rows > 0 ? PORT_TOP + (rows - 1) * PORT_SPACING + 36 : 0;
}

/** R15 PT-1: px the unrolled rows hang below a card of height `cardH` (0 when they fit) — for overflow / backdrop. */
export function unrolledOverhang(
  node: { type: string; id?: string; params?: PipelineNode['params'] },
  cardH: number,
  wired: ReadonlySet<string>,
): number {
  return Math.max(0, unrolledFloor(node, wired) - cardH);
}

/**
 * Minimum readable dimensions for a node:
 *  - Width always preserves the node icon + title text + header controls.
 *  - Height always preserves the header, minimal body, optional footer,
 *    and enough vertical span so input/output ports never dangle off-card.
 */
export function minNodeSize(node: Pick<PipelineNode, 'type' | 'title'> & { params?: PipelineNode['params'] }): NodeSize {
  const def = PIPELINE_NODE_DEFS[node.type];
  const isScript = node.type === 'script-gen';
  const titleLen = Math.max(4, Math.min(20, (node.title || def?.title || 'Node').trim().length));
  const titlePx = Math.ceil(titleLen * 7.2);

  // Icon + gaps + right header action button(s) + horizontal padding
  const chromeW = isScript ? 116 : 86;
  const minW = Math.max(204, Math.min(DEFAULT_NODE_W, chromeW + titlePx));

  // Keep bottom port cleanly above the 16px corner radius and SW/SE resize handle
  const floor = portFloor(node);

  const headerH = isScript ? 36 : 46;
  const footerH = isScript ? 0 : 38;
  const minBodyH = isScript ? 68 : 48;
  const minH = Math.max(headerH + footerH + minBodyH, floor);

  return { w: Math.round(minW), h: Math.round(minH) };
}

/**
 * Pure 8-handle resize solver.
 * Anchors the opposite edge/corner so shrinking past `minSize` never slides the card.
 * When `lockAspect` is true on a corner handle, preserves `orig.w / orig.h`.
 */
export function computeResizedRect(
  orig: NodeRect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  minSize: NodeSize,
  lockAspect = false,
): NodeRect {
  const hasE = handle.includes('e');
  const hasW = handle.includes('w');
  const hasS = handle.includes('s');
  const hasN = handle.includes('n');
  const isCorner = (hasE || hasW) && (hasS || hasN);

  const safeDx = Number.isFinite(dx) ? dx : 0;
  const safeDy = Number.isFinite(dy) ? dy : 0;
  const minW = Math.min(MAX_NODE_W, Number.isFinite(minSize?.w) && minSize.w > 0 ? minSize.w : 1);
  const minH = Math.min(MAX_NODE_H, Number.isFinite(minSize?.h) && minSize.h > 0 ? minSize.h : 1);
  const origX = Number.isFinite(orig?.x) ? orig.x : 0;
  const origY = Number.isFinite(orig?.y) ? orig.y : 0;
  const origW = Number.isFinite(orig?.w) && orig.w > 0 ? orig.w : minW;
  const origH = Number.isFinite(orig?.h) && orig.h > 0 ? orig.h : minH;

  const clampW = (val: number) => Math.max(minW, Math.min(MAX_NODE_W, val));
  const clampH = (val: number) => Math.max(minH, Math.min(MAX_NODE_H, val));

  let rawW = origW + (hasE ? safeDx : hasW ? -safeDx : 0);
  let rawH = origH + (hasS ? safeDy : hasN ? -safeDy : 0);

  if (lockAspect && isCorner && origH > 0 && origW > 0) {
    const ar = origW / origH;
    const scaleW = Math.abs(rawW - origW) / Math.max(1, origW);
    const scaleH = Math.abs(rawH - origH) / Math.max(1, origH);
    if (scaleW >= scaleH) {
      rawW = clampW(rawW);
      rawH = rawW / ar;
      if (rawH < minH) {
        rawH = minH;
        rawW = clampW(rawH * ar);
      } else if (rawH > MAX_NODE_H) {
        rawH = MAX_NODE_H;
        rawW = clampW(rawH * ar);
      }
    } else {
      rawH = clampH(rawH);
      rawW = rawH * ar;
      if (rawW < minW) {
        rawW = minW;
        rawH = clampH(rawW / ar);
      } else if (rawW > MAX_NODE_W) {
        rawW = MAX_NODE_W;
        rawH = clampH(rawW / ar);
      }
    }
  }

  const w = Math.round(clampW(rawW));
  const h = Math.round(clampH(rawH));
  const x = Math.round(hasW ? origX + (origW - w) : origX);
  const y = Math.round(hasN ? origY + (origH - h) : origY);

  return { x, y, w, h };
}

/**
 * Optimal fit-to-content dimensions triggered by corner double-click or
 * the overflow expand button.
 */
export function computeOptimalNodeSize(
  node: Pick<PipelineNode, 'type' | 'title' | 'inLane'>,
  measure: OptimalMeasure,
): NodeSize {
  const min = minNodeSize(node);
  const def = PIPELINE_NODE_DEFS[node.type];
  const isScript = node.type === 'script-gen';
  const textOnly = isTextOnlyNode(def && { ...def, outputs: nodePorts(node).outputs });

  if (!measure || !measure.hasContent) {
    return {
      w: DEFAULT_NODE_W,
      h: isScript && node.inLane === false ? DEFAULT_FREE_SCRIPT_H : DEFAULT_NODE_H,
    };
  }

  // Image / visual nodes: preserve natural aspect ratio cleanly inside the preview frame.
  if (
    typeof measure.imageNaturalW === 'number' &&
    typeof measure.imageNaturalH === 'number' &&
    Number.isFinite(measure.imageNaturalW) &&
    Number.isFinite(measure.imageNaturalH) &&
    measure.imageNaturalW > 0 &&
    measure.imageNaturalH > 0
  ) {
    const ar = measure.imageNaturalW / measure.imageNaturalH;
    const chromeH = isScript ? 40 : 92; // header + padding + footer
    const chromeW = 24;
    const maxPreviewW = 480;
    const maxPreviewH = 440;
    let previewW = Math.max(min.w - chromeW, Math.min(maxPreviewW, measure.imageNaturalW));
    let previewH = previewW / ar;
    if (previewH > maxPreviewH) {
      previewH = maxPreviewH;
      previewW = previewH * ar;
    }
    if (previewW < min.w - chromeW) {
      previewW = min.w - chromeW;
      previewH = previewW / ar;
    }
    return {
      w: Math.round(Math.max(min.w, Math.min(MAX_NODE_W, previewW + chromeW))),
      h: Math.round(Math.max(min.h, Math.min(MAX_NODE_H, previewH + chromeH))),
    };
  }

  // Text / Script nodes: comfortable reading width + measured vertical content height.
  if (isScript || textOnly) {
    const targetW = typeof measure.textMaxLinePx === 'number' && Number.isFinite(measure.textMaxLinePx) && measure.textMaxLinePx > 0
      ? Math.max(DEFAULT_NODE_W, Math.min(520, Math.ceil(measure.textMaxLinePx + 38)))
      : DEFAULT_NODE_W;
    const headerH = isScript ? 36 : 48;
    const footerH = isScript ? 6 : 42;
    const bodyH = typeof measure.textScrollHeight === 'number' && Number.isFinite(measure.textScrollHeight) && measure.textScrollHeight > 0
      ? Math.ceil(measure.textScrollHeight + 14)
      : (isScript ? 210 : 120);
    return {
      w: Math.round(Math.max(min.w, Math.min(540, targetW))),
      h: Math.round(Math.max(min.h, Math.min(620, headerH + footerH + bodyH))),
    };
  }

  return { w: DEFAULT_NODE_W, h: DEFAULT_NODE_H };
}
