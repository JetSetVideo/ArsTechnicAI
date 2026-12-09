// ─────────────────────────────────────────────────────────────────────────────
// W10 Annotate regions (lane `authoring`). Pure except `paintRegionMask` (draws into a ctx you pass).
//
// A region is an AssetLayer of kind 'mask' on the Annotate node's version (contract §Annotate):
//   • `prompt`  = the instruction ("make her cry"),
//   • `region`  = { n, kind: change | keep | move, strength, shape: box | lasso | brush, target? },
//   • x/y/w/h   = the region's bounding box (0..1) — so the EXISTING readers keep working unchanged:
//                 layerDirectives (lib/pipeline/layers.ts), paintMaskLayers (lib/nb3/client.ts), LayerOverlay;
//   • maskMode  = 'exclude' for keep, else 'include';
//   • strokes   = the lasso outline (one closed polyline, size 0) or the brush strokes (size = fraction of width).
// Notes NEVER become pixels: compositeVariant / pictureForGenerator skip mask layers.
// Signatures are frozen on artifacts/w10-generate/b-authoring.md (lane generate reads them).
// ─────────────────────────────────────────────────────────────────────────────

import type { AnnotateRegion, AssetLayer, DrawPoint, DrawStroke, NodeVariant } from '@/types/pipeline';
import { createLayer } from '@/lib/pipeline/layers';

export type RegionKind = AnnotateRegion['kind'];
export type RegionShape = NonNullable<AnnotateRegion['shape']>;
export interface Box { x: number; y: number; w: number; h: number }

export interface RegionNote {
  /** Layer id. */
  id: string;
  n: number;
  kind: RegionKind;
  /** 0..1 (1 = full). */
  strength: number;
  shape: RegionShape;
  instruction: string;
  /** Bounding box, 0..1 picture coordinates. */
  box: Box;
  /** kind 'move': where the subject should end up. */
  target?: Box;
  /** lasso: the closed outline. */
  points?: DrawPoint[];
  /** brush: every stroke. */
  strokes?: DrawStroke[];
}

export const REGION_KIND_LABEL: Record<RegionKind, string> = {
  change: 'Change here',
  keep: 'Keep exactly',
  move: 'Move / scale to box',
};

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

export function clampBox(b: Box): Box {
  const x = clamp01(Math.min(b.x, b.x + b.w));
  const y = clamp01(Math.min(b.y, b.y + b.h));
  const x2 = clamp01(Math.max(b.x, b.x + b.w));
  const y2 = clamp01(Math.max(b.y, b.y + b.h));
  return { x, y, w: x2 - x, h: y2 - y };
}

/** Bounding box of points (+ half a brush width around them). */
export function boundsOf(points: DrawPoint[], pad = 0): Box {
  if (!points.length) return { x: 0, y: 0, w: 0, h: 0 };
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const p of points) { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); }
  return clampBox({ x: x1 - pad, y: y1 - pad, w: x2 - x1 + 2 * pad, h: y2 - y1 + 2 * pad });
}

/** Is this layer an Annotate region? */
export function isRegionLayer(l: AssetLayer): boolean {
  return l.kind === 'mask' && !!l.region && typeof l.region.n === 'number';
}

/** Where a region's number pin sits (0..1): box → top-left corner, lasso → its topmost point, brush → stroke start. */
export function pinAt(r: Pick<RegionNote, 'shape' | 'box' | 'points' | 'strokes'>): DrawPoint {
  if (r.shape === 'lasso' && r.points?.length) return r.points.reduce((a, b) => (b.y < a.y ? b : a));
  if (r.shape === 'brush' && r.strokes?.[0]?.points[0]) return r.strokes[0].points[0];
  return { x: r.box.x, y: r.box.y };
}

/** Regions of a version, sorted by number. */
export function regionNotes(variant?: NodeVariant): RegionNote[] {
  const out: RegionNote[] = [];
  for (const l of variant?.layers ?? []) {
    if (!isRegionLayer(l) || l.visible === false) continue;
    const r = l.region!;
    const shape: RegionShape = r.shape ?? 'box';
    const note: RegionNote = {
      id: l.id, n: r.n, kind: r.kind, strength: r.strength ?? 1, shape,
      instruction: (l.prompt ?? '').trim(),
      box: { x: l.x, y: l.y, w: l.w, h: l.h },
    };
    if (r.target) note.target = { ...r.target };
    if (shape === 'lasso' && l.strokes?.[0]) note.points = l.strokes[0].points;
    if (shape === 'brush' && l.strokes?.length) note.strokes = l.strokes;
    out.push(note);
  }
  return out.sort((a, b) => a.n - b.n);
}

const pct = (v: number) => Math.round(v * 100);
/** "left 10–40 %, top 20–60 %" */
export function boxWords(b: Box): string {
  return `left ${pct(b.x)}–${pct(b.x + b.w)} %, top ${pct(b.y)}–${pct(b.y + b.h)} %`;
}

function strengthWords(s: number): string {
  if (s >= 0.95) return '';
  if (s >= 0.6) return ` Apply this at about ${pct(s)} % strength.`;
  if (s >= 0.3) return ` Apply this gently (about ${pct(s)} % strength): stay close to the original.`;
  return ` Apply only a subtle touch (about ${pct(s)} % strength).`;
}

/** One region as a sentence for the model. */
export function regionSentence(r: RegionNote): string {
  const shape = r.shape === 'box' ? '' : r.shape === 'lasso' ? ', drawn as a freehand outline' : ', painted with a brush';
  const where = `Region ${r.n} (${boxWords(r.box)}${shape})`;
  const instr = r.instruction.replace(/[.\s]+$/, '');
  if (r.kind === 'keep') {
    return `${where}: keep exactly as it is — pixel-identical${instr ? ` (${instr})` : ''}.`;
  }
  if (r.kind === 'move') {
    const to = r.target ? `the target box (${boxWords(r.target)})` : 'its target box';
    return `${where}: move and scale this subject so it fills ${to}; fill the background it leaves behind so it matches the surroundings.${instr ? ` ${instr}.` : ''}${strengthWords(r.strength)}`;
  }
  return `${where}: ${instr || 'change this area'}.${strengthWords(r.strength)}`;
}

/**
 * The words Generate adds for an annotated picture: every region in number order, then the rule that the rest
 * stays unchanged. '' when there is no region.
 */
export function regionDirectives(variant?: NodeVariant): string {
  const notes = regionNotes(variant);
  if (!notes.length) return '';
  const lines = notes.map(regionSentence);
  const edits = notes.some((r) => r.kind !== 'keep');
  lines.push(edits
    ? 'Keep everything outside the numbered regions unchanged. The region numbers and outlines are notes, not part of the picture: never draw them.'
    : 'Do not change the marked regions. The region numbers and outlines are notes, not part of the picture: never draw them.');
  return lines.join('\n');
}

/**
 * Paint the regions as a mask at w×h: white = may change (change/move, incl. a move's target box), then keep
 * regions in black on top. Returns how many regions were painted. Leaves the ctx state as found.
 */
export function paintRegionMask(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  notes: RegionNote[],
  w: number,
  h: number,
  opts: { kinds?: RegionKind[] } = {},
): number {
  const kinds = opts.kinds ?? ['change', 'move', 'keep'];
  const draw = (r: RegionNote, colour: string) => {
    ctx.save();
    ctx.fillStyle = colour; ctx.strokeStyle = colour;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (r.shape === 'lasso' && r.points && r.points.length > 2) {
      ctx.beginPath();
      r.points.forEach((p, i) => (i ? ctx.lineTo(p.x * w, p.y * h) : ctx.moveTo(p.x * w, p.y * h)));
      ctx.closePath(); ctx.fill();
    } else if (r.shape === 'brush' && r.strokes?.length) {
      for (const s of r.strokes) {
        const lw = Math.max(1, s.size * w);
        if (s.points.length === 1) {
          ctx.beginPath(); ctx.arc(s.points[0].x * w, s.points[0].y * h, lw / 2, 0, Math.PI * 2); ctx.fill();
          continue;
        }
        ctx.lineWidth = lw; ctx.beginPath();
        s.points.forEach((p, i) => (i ? ctx.lineTo(p.x * w, p.y * h) : ctx.moveTo(p.x * w, p.y * h)));
        ctx.stroke();
      }
    } else {
      ctx.fillRect(r.box.x * w, r.box.y * h, r.box.w * w, r.box.h * h);
    }
    if (r.kind === 'move' && r.target) ctx.fillRect(r.target.x * w, r.target.y * h, r.target.w * w, r.target.h * h);
    ctx.restore();
  };
  let n = 0;
  for (const r of notes) if (r.kind !== 'keep' && kinds.includes(r.kind)) { draw(r, '#fff'); n++; }
  if (kinds.includes('keep')) for (const r of notes) if (r.kind === 'keep') { draw(r, '#000'); n++; }
  return n;
}

export interface RegionInput {
  n: number;
  kind: RegionKind;
  strength?: number;
  shape: RegionShape;
  instruction?: string;
  /** box shape: the box. Ignored for lasso/brush (computed from points/strokes). */
  box?: Box;
  /** lasso outline. */
  points?: DrawPoint[];
  /** brush strokes. */
  strokes?: DrawStroke[];
  target?: Box;
}

/** A new region layer (AssetLayer kind 'mask' + region), compatible with layerDirectives / paintMaskLayers. */
export function makeRegionLayer(input: RegionInput): AssetLayer {
  let box: Box;
  let strokes: DrawStroke[] | undefined;
  if (input.shape === 'lasso' && input.points?.length) {
    box = boundsOf(input.points);
    strokes = [{ color: '#ffffff', size: 0, points: input.points }];
  } else if (input.shape === 'brush' && input.strokes?.length) {
    const pad = Math.max(...input.strokes.map((s) => s.size)) / 2;
    box = boundsOf(input.strokes.flatMap((s) => s.points), pad);
    strokes = input.strokes;
  } else {
    box = clampBox(input.box ?? { x: 0.3, y: 0.3, w: 0.4, h: 0.3 });
  }
  return createLayer('mask', {
    name: `Region ${input.n}`,
    maskMode: input.kind === 'keep' ? 'exclude' : 'include',
    prompt: input.instruction ?? '',
    shape: 'rectangle',
    ...box,
    ...(strokes ? { strokes } : {}),
    region: {
      n: input.n, kind: input.kind, strength: input.strength ?? 1, shape: input.shape,
      ...(input.kind === 'move' ? { target: input.target ? clampBox(input.target) : defaultTarget(box) } : {}),
    },
  });
}

/** Move target default: the same box, 30 % smaller, centred on it (Malik: "30 % smaller"). */
export function defaultTarget(b: Box): Box {
  const w = b.w * 0.7, h = b.h * 0.7;
  return clampBox({ x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h });
}

/** Change a region's kind and keep the layer coherent (maskMode, target). */
export function withRegionKind(l: AssetLayer, kind: RegionKind): AssetLayer {
  if (!l.region) return l;
  const region: AnnotateRegion = { ...l.region, kind };
  if (kind === 'move') region.target = l.region.target ?? defaultTarget({ x: l.x, y: l.y, w: l.w, h: l.h });
  else delete region.target;
  return { ...l, region, maskMode: kind === 'keep' ? 'exclude' : 'include', updatedAt: Date.now() };
}

/** Number regions 1..N in their current number order (after a delete); other layers untouched. Same array if unchanged. */
export function renumberRegions(layers: AssetLayer[]): AssetLayer[] {
  const regions = layers.filter(isRegionLayer).sort((a, b) => a.region!.n - b.region!.n);
  const want = new Map(regions.map((l, i) => [l.id, i + 1]));
  let changed = false;
  const out = layers.map((l) => {
    const n = want.get(l.id);
    if (n === undefined || l.region!.n === n) return l;
    changed = true;
    return { ...l, name: `Region ${n}`, region: { ...l.region!, n } };
  });
  return changed ? out : layers;
}

/** The next free region number. */
export function nextRegionNumber(layers: AssetLayer[] | undefined): number {
  return (layers ?? []).filter(isRegionLayer).reduce((m, l) => Math.max(m, l.region!.n), 0) + 1;
}

/** Card/panel line: "3 regions · 1 keep" */
export function regionSummary(variant?: NodeVariant): string {
  const notes = regionNotes(variant);
  if (!notes.length) return 'No regions yet';
  const keep = notes.filter((r) => r.kind === 'keep').length;
  const move = notes.filter((r) => r.kind === 'move').length;
  return [`${notes.length} region${notes.length === 1 ? '' : 's'}`, keep ? `${keep} keep` : '', move ? `${move} move` : ''].filter(Boolean).join(' · ');
}
