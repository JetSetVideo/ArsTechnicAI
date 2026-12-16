// ─────────────────────────────────────────────────────────────────────────────
// R13 Film band — pure helpers for the band UI (lane BAND). No React, no store.
//   • previews lay the doc out with lib/film relayoutFilm (never a store write per move, CONTRACT §5).
//   • px ↔ frames at a band scale, snapping, block drop index, timestamp thinning.
//   • every accessible name and history label the band writes (SPEC D12 / CONTRACT §3 wording).
// ─────────────────────────────────────────────────────────────────────────────

import type { FilmBlock, FilmClip, FilmDoc, FilmLayout } from '@/lib/film/model';
import { formatDuration } from '@/lib/film/timecode';
import { dragBorder, isInnerBorder, relayoutFilm, type BorderMode } from '@/lib/film/timing';

/** Visual border width / hit width (SPEC D12: 8 px drawn, ≥ 24 px target — 28 px so it stays ≥ 24 at 0.86 zoom, SB-J8). */
export const BORDER_VISUAL_PX = 8;
export const BORDER_HIT_PX = 28;
/** Snap radius on screen (editor-expert §2.2). */
export const SNAP_PX = 8;
/** Pointer travel before a press on a clip becomes a block drag. */
export const DRAG_SLOP_PX = 4;

export function framesToPx(frames: number, fps: number, pxPerSec: number): number {
  return (frames / fps) * pxPerSec;
}

/** Screen px → whole frames at this band scale. */
export function pxToFrames(px: number, fps: number, pxPerSec: number): number {
  if (!(pxPerSec > 0)) return 0;
  return Math.round((px / pxPerSec) * fps);
}

/** Nearest snap point within `radiusF` frames of `f`, else `f`. */
export function snapFrame(f: number, points: readonly number[], radiusF: number): number {
  let best = f;
  let dist = radiusF + 1e-9;
  for (const p of points) {
    const d = Math.abs(p - f);
    if (d <= dist) { best = p; dist = d; }
  }
  return best;
}

export interface BorderPreview {
  doc: FilmDoc;
  layout: FilmLayout;
  deltaF: number;
}

/**
 * The film while border `border` is dragged by `dxPx` (band px). `snapPoints` (frames) pull the moved edge when
 * within SNAP_PX. Returns the frames moved (what the gesture end commits through `dragBorder`).
 */
export function previewBorderDrag(
  doc: FilmDoc, layout: FilmLayout, border: number, dxPx: number, pxPerSec: number, mode: BorderMode,
  snapPoints: readonly number[] = [],
): BorderPreview {
  const clip = layout.clips[border];
  if (!clip) return { doc, layout, deltaF: 0 };
  let deltaF = pxToFrames(dxPx, layout.fps, pxPerSec);
  if (snapPoints.length > 0) {
    const radiusF = pxToFrames(SNAP_PX, layout.fps, pxPerSec);
    deltaF = snapFrame(clip.endF + deltaF, snapPoints, radiusF) - clip.endF;
  }
  const next = dragBorder(doc, layout, border, deltaF, mode);
  return { doc: next, layout: next === doc ? layout : relayoutFilm(layout, next), deltaF };
}

/** Drag mode: inner borders roll by default (⌥ ripples the block), outer borders ripple (⌥ rolls). */
export function borderModeFor(layout: FilmLayout, border: number, alt: boolean): BorderMode {
  const inner = isInnerBorder(layout, border);
  return inner !== alt ? 'roll' : 'ripple';
}

/** Index in `doc.entries` where a block dragged to band x `xPx` lands (insert-and-shift). */
export function dropIndex(layout: FilmLayout, entryId: string, xPx: number, pxPerSec: number): number {
  const others = layout.blocks.filter((b) => b.entryId !== entryId);
  let index = 0;
  for (const b of others) {
    const mid = framesToPx((b.startF + b.endF) / 2, layout.fps, pxPerSec);
    if (xPx > mid) index += 1;
  }
  return index;
}

/** Border indices whose timestamp fits without overlapping the previous drawn one (`labelPx` wide). */
export function visibleTimestamps(layout: FilmLayout, pxPerSec: number, labelPx: number): number[] {
  const out: number[] = [];
  let lastX = -Infinity;
  const end = layout.clips.length - 1;
  layout.clips.forEach((c, i) => {
    const x = framesToPx(c.endF, layout.fps, pxPerSec);
    // The film end always shows; a crowded label before it gives way.
    if (i === end && out.length > 0 && x - lastX < labelPx) out.pop();
    if (i === end || x - lastX >= labelPx) { out.push(i); lastX = x; }
  });
  return out;
}

// ── names + history labels ──────────────────────────────────────────────────

const dur = (frames: number, fps: number) => formatDuration(frames, fps);

/** "Seq 1 › Shot 2 › panel4.png" — the clip label with its group path (SPEC D4, SB-J5). */
export function clipPath(clip: Pick<FilmClip, 'label' | 'groupPath'>): string {
  return clip.groupPath.length > 0 ? `${clip.groupPath.join(' › ')} › ${clip.label}` : clip.label;
}

export function clipName(layout: FilmLayout, index: number): string {
  const c = layout.clips[index];
  if (!c) return '';
  return `Clip ${index + 1} of ${layout.clips.length}, ${clipPath(c)}, ${dur(c.frames, layout.fps)}`;
}

export function borderName(layout: FilmLayout, border: number): string {
  const a = layout.clips[border];
  if (!a) return '';
  const b = layout.clips[border + 1];
  const time = dur(a.frames, layout.fps);
  // ⌥ on the start border of a video trims its in point (DF9).
  if (b && b.inF !== undefined && b.sourceFrames !== undefined) {
    return `Trim end of ${a.label} (${time}) — drag ${isInnerBorder(layout, border) ? 'rolls' : 'ripples'}, ⌥-drag trims the start of ${b.label}`;
  }
  if (b && isInnerBorder(layout, border)) return `Move the cut between ${a.label} and ${b.label} (${time}) — drag rolls, ⌥-drag ripples`;
  return `Trim end of ${a.label} (${time}) — drag ripples, ⌥-drag rolls`;
}

export function timestampName(layout: FilmLayout, border: number): string {
  const a = layout.clips[border];
  return a ? `${a.label} ends at ${dur(a.endF, layout.fps)} — click to type the end time` : '';
}

/** Name of the start handle of video clip `index` (DF9). */
export function inPointName(layout: FilmLayout, index: number): string {
  const c = layout.clips[index];
  return c ? `Trim the start of ${c.label} (in point ${dur(c.inF ?? 0, layout.fps)}) — drag` : '';
}

/** History label of an in-point trim, read from the layout AFTER the edit. */
export function inPointLabel(after: FilmLayout, index: number): string {
  const c = after.clips[index];
  return c ? `Trimmed start of ${c.label} to ${dur(c.inF ?? 0, after.fps)}` : 'Trimmed a video start';
}

function blockOf(layout: FilmLayout, entryId: string): FilmBlock | undefined {
  return layout.blocks.find((b) => b.entryId === entryId);
}

/** History label of a border change, read from the layout BEFORE and AFTER the edit. */
export function borderEditLabel(before: FilmLayout, after: FilmLayout, border: number, mode: BorderMode): string {
  const a = before.clips[border];
  const b = before.clips[border + 1];
  if (!a) return 'Trimmed Film';
  const inner = isInnerBorder(before, border);
  const afterA = after.clips.find((c) => c.key === a.key && c.entryId === a.entryId);
  if (mode === 'roll' && b) {
    if (inner) return `Rolled ${a.label} / ${b.label}`;
    return `Rolled ${blockOf(before, a.entryId)?.label ?? a.label} / ${blockOf(before, b.entryId)?.label ?? b.label}`;
  }
  const block = blockOf(before, a.entryId);
  if (!inner && block && block.clips.length > 1) {
    const nb = blockOf(after, a.entryId);
    return `Resized ${block.label} to ${dur(nb ? nb.endF - nb.startF : block.endF - block.startF, after.fps)}`;
  }
  return `Trimmed ${a.label} to ${dur(afterA?.frames ?? a.frames, after.fps)}`;
}

/** History label of a clip LENGTH edit (Length field, `[`/`]`): the clip itself, never "Resized <block>" (DF2). */
export function lengthEditLabel(before: FilmLayout, after: FilmLayout, index: number, mode: BorderMode): string {
  const a = before.clips[index];
  const b = before.clips[index + 1];
  if (!a) return 'Trimmed Film';
  if (mode === 'roll' && b) return `Rolled ${a.label} / ${b.label}`;
  const now = after.clips.find((c) => c.key === a.key && c.entryId === a.entryId);
  return `Trimmed ${a.label} to ${dur(now?.frames ?? a.frames, after.fps)}`;
}

/** The announcement after an edit (canvas live region). */
export function trimAnnouncement(after: FilmLayout, label: string): string {
  return `${label}. Film is ${dur(after.totalF, after.fps)}.`;
}

