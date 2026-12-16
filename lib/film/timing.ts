// ─────────────────────────────────────────────────────────────────────────────
// R13 Film — frame layout + timing edits (SPEC D5, F-04). Pure; every op returns a NEW FilmDoc (same doc back when
// nothing changes) so the store's `filmEdit` can make it ONE undo step.
//
// Layout: a block's stills are `auto` (each = still default), `equal` (block length L kept; stills share L − videos)
// or `manual` (per-clip frames in entry.clips[key].frames). Videos never stretch: length = outF − inF of the source.
// Min clip = 0.2 s (minFrames). Unprobed videos (no durationSec) count as stills.
//
// Borders: border `i` is the edge after `layout.clips[i]`.
//   • inner border (both clips in one block): roll by default (block length kept) → block becomes manual.
//   • outer border (end of a block): ripple resizes the block (auto/equal → equal L; manual → stills scaled);
//     roll resizes this block and the next one oppositely (total kept).
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineNode } from '@/types/pipeline';
import { formatDuration, formatTime } from './timecode';
import { groupCards } from './groupAssets';
import type { FilmAsset, ResolvedEntry } from './entries';
import {
  minFrames, stillFrames,
  type FilmBlock, type FilmClip, type FilmClipTiming, type FilmDoc, type FilmEntry, type FilmLayout,
} from './model';

export type BorderMode = 'ripple' | 'roll';

/** A video with a known source length: fixed (never part of the equal split). */
function isFixed(clip: Pick<FilmClip, 'media' | 'sourceFrames'>): boolean {
  return clip.media === 'video' && typeof clip.sourceFrames === 'number';
}

/** Lay the resolved entries out on the frame grid. */
export function layoutFilm(doc: FilmDoc, resolved: readonly ResolvedEntry[]): FilmLayout {
  const fps = doc.fps;
  const minF = minFrames(fps);
  const stillF = stillFrames(doc);
  const blocks: FilmBlock[] = [];
  const all: FilmClip[] = [];
  let at = 0;
  resolved.forEach((r, bi) => {
    const t = r.entry.clips ?? {};
    const clips: FilmClip[] = r.assets.map((a) => {
      const base = { ...a, entryId: r.entry.id, frames: 0, startF: 0, endF: 0, index: 0 } as FilmClip;
      delete (base as { durationSec?: number }).durationSec;
      if (a.media === 'video' && a.durationSec) {
        const src = Math.max(1, Math.round(a.durationSec * fps));
        const lo = Math.min(minF, src);
        const inF = Math.max(0, Math.min(t[a.key]?.inF ?? 0, src - lo));
        const outF = Math.max(inF + lo, Math.min(t[a.key]?.outF ?? src, src));
        return { ...base, sourceFrames: src, inF, outF, frames: outF - inF };
      }
      return base;
    });
    const stills = clips.filter((c) => !isFixed(c));
    const fixedSum = clips.reduce((s, c) => s + (isFixed(c) ? c.frames : 0), 0);
    if (r.entry.timing === 'manual') {
      for (const c of stills) c.frames = Math.max(minF, Math.round(t[c.key]?.frames ?? stillF));
    } else if (r.entry.timing === 'equal' && stills.length > 0) {
      const length = r.entry.frames ?? fixedSum + stills.length * stillF;
      const avail = Math.max(stills.length * minF, length - fixedSum);
      const each = Math.floor(avail / stills.length);
      const rem = avail - each * stills.length;
      stills.forEach((c, i) => { c.frames = each + (i < rem ? 1 : 0); });
    } else {
      for (const c of stills) c.frames = stillF;
    }
    const startF = at;
    for (const c of clips) {
      c.startF = at;
      at += c.frames;
      c.endF = at;
      c.index = all.length;
      all.push(c);
    }
    blocks.push({
      entryId: r.entry.id, entry: r.entry, index: bi, label: r.label, timing: r.entry.timing,
      clips, brackets: r.brackets, startF, endF: at, missing: r.missing,
    });
  });
  return { fps, totalF: at, totalSec: at / fps, blocks, clips: all, minF, stillF };
}

// ── helpers ─────────────────────────────────────────────────────────────────

function patchEntry(doc: FilmDoc, entryId: string, fn: (e: FilmEntry) => FilmEntry): FilmDoc {
  let changed = false;
  const entries = doc.entries.map((e) => {
    if (e.id !== entryId) return e;
    const next = fn(e);
    if (next !== e) changed = true;
    return next;
  });
  return changed ? { ...doc, entries } : doc;
}

function blockOf(layout: FilmLayout, entryId: string): FilmBlock | undefined {
  return layout.blocks.find((b) => b.entryId === entryId);
}

/** Entry with every still's current length frozen (timing manual), video trims kept. */
function manualized(entry: FilmEntry, block: FilmBlock): FilmEntry {
  if (entry.timing === 'manual') return entry;
  const clips: Record<string, FilmClipTiming> = { ...(entry.clips ?? {}) };
  for (const c of block.clips) if (!isFixed(c)) clips[c.key] = { ...clips[c.key], frames: c.frames };
  const { frames: _len, ...rest } = entry;
  return { ...rest, timing: 'manual', clips };
}

function setTiming(entry: FilmEntry, key: string, patch: FilmClipTiming): FilmEntry {
  return { ...entry, clips: { ...(entry.clips ?? {}), [key]: { ...(entry.clips?.[key] ?? {}), ...patch } } };
}

/** Change one clip by `delta` frames (already clamped). Stills make their block manual; videos move outF. */
function growClip(doc: FilmDoc, layout: FilmLayout, clip: FilmClip, delta: number, side: 'end' | 'start' = 'end'): FilmDoc {
  if (delta === 0) return doc;
  const block = blockOf(layout, clip.entryId);
  if (!block) return doc;
  return patchEntry(doc, clip.entryId, (entry) => {
    if (isFixed(clip)) {
      return side === 'end'
        ? setTiming(entry, clip.key, { outF: (clip.outF as number) + delta })
        : setTiming(entry, clip.key, { inF: (clip.inF as number) - delta });
    }
    return setTiming(manualized(entry, block), clip.key, { frames: clip.frames + delta });
  });
}

/** Clamp a change of `clip` by `delta` (min length; a video cannot grow past its source). */
function clampGrow(layout: FilmLayout, clip: FilmClip, delta: number, side: 'end' | 'start' = 'end'): number {
  let d = Math.max(delta, layout.minF - clip.frames);
  if (isFixed(clip)) {
    const room = side === 'end' ? (clip.sourceFrames as number) - (clip.outF as number) : (clip.inF as number);
    d = Math.min(d, room);
    d = Math.max(d, Math.min(0, layout.minF - clip.frames));
  }
  return d;
}

// ── ops ─────────────────────────────────────────────────────────────────────

/** Inner border (both sides in one block)? Inner borders roll by default, outer ones ripple. */
export function isInnerBorder(layout: FilmLayout, border: number): boolean {
  const a = layout.clips[border];
  const b = layout.clips[border + 1];
  return !!a && !!b && a.entryId === b.entryId;
}

export function defaultBorderMode(layout: FilmLayout, border: number): BorderMode {
  return isInnerBorder(layout, border) ? 'roll' : 'ripple';
}

/** Resize a whole block to `frames` (ripple). auto/equal → equal L; manual → stills scaled; videos keep length. */
export function resizeBlock(doc: FilmDoc, layout: FilmLayout, entryId: string, frames: number): FilmDoc {
  const block = blockOf(layout, entryId);
  if (!block || block.clips.length === 0) return doc;
  const stills = block.clips.filter((c) => !isFixed(c));
  const fixedSum = block.clips.reduce((s, c) => s + (isFixed(c) ? c.frames : 0), 0);
  const current = block.endF - block.startF;
  if (stills.length === 0) {
    const last = block.clips[block.clips.length - 1];
    return growClip(doc, layout, last, clampGrow(layout, last, Math.round(frames) - current));
  }
  const target = Math.max(fixedSum + stills.length * layout.minF, Math.round(frames));
  if (target === current) return doc;
  return patchEntry(doc, entryId, (entry) => {
    if (entry.timing !== 'manual') {
      const { clips } = entry;
      return { ...entry, timing: 'equal', frames: target, ...(clips ? { clips } : {}) };
    }
    const oldSum = stills.reduce((s, c) => s + c.frames, 0);
    const avail = target - fixedSum;
    const next: Record<string, FilmClipTiming> = { ...(entry.clips ?? {}) };
    let used = 0;
    stills.forEach((c, i) => {
      const f = i === stills.length - 1
        ? Math.max(layout.minF, avail - used)
        : Math.max(layout.minF, Math.round((c.frames * avail) / oldSum));
      used += f;
      next[c.key] = { ...next[c.key], frames: f };
    });
    return { ...entry, clips: next };
  });
}

/**
 * Set clip `index` to `frames` long. ripple: later clips shift (total changes). roll: the next clip absorbs the
 * change (total kept; at the film end it falls back to ripple). Clamped to the 0.2 s minimum and video source length.
 */
export function setClipFrames(doc: FilmDoc, layout: FilmLayout, index: number, frames: number, mode: BorderMode = 'ripple'): FilmDoc {
  const clip = layout.clips[index];
  if (!clip) return doc;
  let delta = clampGrow(layout, clip, Math.round(frames) - clip.frames);
  const next = layout.clips[index + 1];
  if (mode === 'roll' && next) {
    delta = -clampGrow(layout, next, -delta, 'start');
    delta = clampGrow(layout, clip, delta);
    if (delta === 0) return doc;
    return growClip(growClip(doc, layout, clip, delta), layout, next, -delta, 'start');
  }
  return growClip(doc, layout, clip, delta);
}

/** Drag border `border` by `deltaF` frames (see header for inner/outer rules). One call per gesture end. */
export function dragBorder(doc: FilmDoc, layout: FilmLayout, border: number, deltaF: number, mode: BorderMode = defaultBorderMode(layout, border)): FilmDoc {
  const clip = layout.clips[border];
  if (!clip || Math.round(deltaF) === 0) return doc;
  const delta = Math.round(deltaF);
  if (isInnerBorder(layout, border)) return setClipFrames(doc, layout, border, clip.frames + delta, mode);
  const a = blockOf(layout, clip.entryId) as FilmBlock;
  const lenA = a.endF - a.startF;
  const nextClip = layout.clips[border + 1];
  if (mode === 'ripple' || !nextClip) return resizeBlock(doc, layout, a.entryId, lenA + delta);
  const b = blockOf(layout, nextClip.entryId) as FilmBlock;
  const lenB = b.endF - b.startF;
  const minLen = (blk: FilmBlock) => blk.clips.reduce((s, c) => s + (isFixed(c) ? c.frames : layout.minF), 0);
  const d = Math.max(minLen(a) - lenA, Math.min(delta, lenB - minLen(b)));
  if (d === 0) return doc;
  return resizeBlock(resizeBlock(doc, layout, a.entryId, lenA + d), layout, b.entryId, lenB - d);
}

/** A typed timestamp: move border `border` (end of clip `border`) to `timeF`. */
export function setBorderTime(doc: FilmDoc, layout: FilmLayout, border: number, timeF: number, mode?: BorderMode): FilmDoc {
  const clip = layout.clips[border];
  if (!clip) return doc;
  return dragBorder(doc, layout, border, Math.round(timeF) - clip.endF, mode);
}

/** "Even out": stills share the block's current length equally again (video trims kept). */
export function evenOut(doc: FilmDoc, layout: FilmLayout, entryId: string): FilmDoc {
  const block = blockOf(layout, entryId);
  if (!block) return doc;
  const length = block.endF - block.startF;
  return patchEntry(doc, entryId, (entry) => {
    if (entry.timing === 'equal' && entry.frames === length) return entry;
    const trims: Record<string, FilmClipTiming> = {};
    for (const [k, v] of Object.entries(entry.clips ?? {})) {
      if (v.inF !== undefined || v.outF !== undefined) trims[k] = { inF: v.inF, outF: v.outF };
    }
    const { clips: _old, ...rest } = entry;
    return { ...rest, timing: 'equal', frames: length, ...(Object.keys(trims).length ? { clips: trims } : {}) };
  });
}

/** "Fit to target": scale unlocked stills so the film lasts `targetF` frames; videos and locked blocks keep length. */
export function fitToTarget(doc: FilmDoc, layout: FilmLayout, targetF: number): FilmDoc {
  const free = layout.blocks.filter((b) => !b.entry.locked && b.clips.some((c) => !isFixed(c)));
  if (free.length === 0) return doc;
  const stillsOf = (b: FilmBlock) => b.clips.filter((c) => !isFixed(c)).reduce((s, c) => s + c.frames, 0);
  const fixed = layout.totalF - free.reduce((s, b) => s + stillsOf(b), 0);
  const stillTotal = layout.totalF - fixed;
  const avail = Math.max(0, Math.round(targetF) - fixed);
  let next = doc;
  let used = 0;
  free.forEach((b, i) => {
    const videos = (b.endF - b.startF) - stillsOf(b);
    const share = i === free.length - 1 ? avail - used : Math.round((stillsOf(b) * avail) / stillTotal);
    used += share;
    next = resizeBlock(next, layout, b.entryId, videos + share);
  });
  return next;
}

export function moveEntry(doc: FilmDoc, entryId: string, toIndex: number): FilmDoc {
  const from = doc.entries.findIndex((e) => e.id === entryId);
  if (from < 0) return doc;
  const to = Math.max(0, Math.min(doc.entries.length - 1, Math.floor(toIndex)));
  if (from === to) return doc;
  const entries = [...doc.entries];
  const [item] = entries.splice(from, 1);
  entries.splice(to, 0, item);
  return { ...doc, entries };
}

export function removeEntry(doc: FilmDoc, entryId: string): FilmDoc {
  const entries = doc.entries.filter((e) => e.id !== entryId);
  return entries.length === doc.entries.length ? doc : { ...doc, entries };
}

/** Delete one clip of a multi-clip block (kept out until the entry is re-added). */
export function hideClip(doc: FilmDoc, entryId: string, key: string): FilmDoc {
  return patchEntry(doc, entryId, (e) => (e.hidden?.includes(key) ? e : { ...e, hidden: [...(e.hidden ?? []), key] }));
}

export function setEntryTransition(doc: FilmDoc, entryId: string, transition: string, transitionSec?: number): FilmDoc {
  return patchEntry(doc, entryId, (e) => (e.transition === transition && e.transitionSec === transitionSec
    ? e
    : { ...e, transition, ...(transitionSec !== undefined ? { transitionSec } : {}) }));
}

export function setEntryLocked(doc: FilmDoc, entryId: string, locked: boolean): FilmDoc {
  return patchEntry(doc, entryId, (e) => (!!e.locked === locked ? e : { ...e, locked: locked || undefined }));
}

export function setStillSec(doc: FilmDoc, sec: number): FilmDoc {
  return sec > 0 && sec !== doc.stillSec ? { ...doc, stillSec: sec } : doc;
}

/** Set / clear (undefined or ≤ 0) the Film's target. A cleared target is stored as 0 so a reload never re-seeds the
 *  project runtime (DF3); read it with `filmTargetSecOf` (≤ 0 = no target). */
export function setTargetSec(doc: FilmDoc, sec: number | undefined): FilmDoc {
  const next = sec !== undefined && sec > 0 ? sec : 0;
  return next === doc.targetSec ? doc : { ...doc, targetSec: next };
}

/** "Reorder from canvas": blocks follow the canvas reading order of their card / group plate (stable). */
export function reorderFromCanvas(doc: FilmDoc, nodes: readonly PipelineNode[], positionOf: (n: PipelineNode) => { x: number; y: number } = (n) => ({ x: n.x ?? 0, y: n.y ?? 0 })): FilmDoc {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const pos = (e: FilmEntry): { x: number; y: number } => {
    if (e.source.kind === 'node') {
      const n = byId.get(e.source.id);
      return n ? positionOf(n) : { x: Infinity, y: Infinity };
    }
    const first = groupCards(nodes, e.source.id, { positionOf })[0];
    return first ? positionOf(first.node) : { x: Infinity, y: Infinity };
  };
  const ranked = doc.entries.map((e, i) => ({ e, i, p: pos(e) }));
  ranked.sort((a, b) => a.p.y - b.p.y || a.p.x - b.p.x || a.i - b.i);
  const entries = ranked.map((r) => r.e);
  return entries.every((e, i) => e === doc.entries[i]) ? doc : { ...doc, entries };
}

/** Frame positions of every edit point (0, each clip end), for ↑/↓ and snapping. */
export function editPoints(layout: FilmLayout): number[] {
  return [0, ...layout.clips.map((c) => c.endF)].filter((f, i, a) => i === 0 || f !== a[i - 1]);
}

// ── R13 FIX (FX-CORE): checked ops — DF1 refuse, never clamp; DF2 clip length; DF9 video in point ──────────────

/** Result of a typed / stepped edit: the new doc, or the reason shown in the field (no filmEdit, no undo step). */
export type FilmEditResult = { ok: true; doc: FilmDoc } | { ok: false; error: string };

/** A video with a known source length (it has In/Out and never stretches). */
export function isVideoClip(clip: FilmClip): boolean {
  return isFixed(clip);
}

/** Lay `doc` out again with the clips `prev` already shows (no graph read) — to check an op's exact result. */
export function relayoutFilm(prev: FilmLayout, doc: FilmDoc): FilmLayout {
  const byId = new Map(prev.blocks.map((b) => [b.entryId, b]));
  const resolved: ResolvedEntry[] = [];
  for (const entry of doc.entries) {
    const b = byId.get(entry.id);
    if (!b) continue;
    const hidden = new Set(entry.hidden ?? []);
    resolved.push({
      entry, label: b.label, brackets: b.brackets, missing: b.missing,
      assets: b.clips.filter((c) => !hidden.has(c.key)).map((c): FilmAsset => ({
        key: c.key, nodeId: c.nodeId, variantId: c.variantId, media: c.media, src: c.src,
        ...(c.thumb ? { thumb: c.thumb } : {}), label: c.label, groupPath: c.groupPath,
        ...(c.sourceFrames !== undefined ? { durationSec: c.sourceFrames / prev.fps } : {}),
      })),
    });
  }
  return layoutFilm({ ...doc, fps: prev.fps }, resolved);
}

const tooShort = (clip: FilmClip, layout: FilmLayout) => `${clip.label} must last at least ${formatDuration(layout.minF, layout.fps)}`;
const noMoreVideo = (clip: FilmClip, availF: number, fps: number) => `${clip.label} has only ${formatDuration(availF, fps)} of video`;

/** First clip of `after` that breaks a rule (< min, video past its source), as a field reason. */
function brokenRule(before: FilmLayout, after: FilmLayout): string | null {
  for (const c of after.clips) {
    if (c.frames < after.minF) return tooShort(c, after);
  }
  return before.clips.length === after.clips.length ? null : 'This edit would drop a clip';
}

/**
 * DF2 "Length" field / `[`/`]` steps: clip `index` lasts exactly `frames`. ripple (default): later clips shift;
 * roll: the next clip absorbs the change. Refused — never clamped — when a clip would last < 0.2 s or a video would
 * need more than its source.
 */
export function trySetLength(doc: FilmDoc, layout: FilmLayout, index: number, frames: number, mode: BorderMode = 'ripple'): FilmEditResult {
  const clip = layout.clips[index];
  if (!clip) return { ok: false, error: 'That clip is gone' };
  const want = Math.round(frames);
  if (!(want >= layout.minF)) return { ok: false, error: tooShort(clip, layout) };
  if (isFixed(clip) && want > (clip.sourceFrames as number) - (clip.inF as number)) {
    return { ok: false, error: noMoreVideo(clip, (clip.sourceFrames as number) - (clip.inF as number), layout.fps) };
  }
  const next = layout.clips[index + 1];
  if (mode === 'roll' && next) {
    const nextLen = next.frames - (want - clip.frames);
    if (nextLen < layout.minF) return { ok: false, error: tooShort(next, layout) };
    if (isFixed(next) && want < clip.frames && clip.frames - want > (next.inF as number)) {
      return { ok: false, error: noMoreVideo(next, next.outF as number, layout.fps) };
    }
  }
  if (want === clip.frames) return { ok: true, doc };
  const out = setClipFrames(doc, layout, index, want, mode);
  const after = relayoutFilm(layout, out);
  const broken = brokenRule(layout, after);
  if (broken) return { ok: false, error: broken };
  if (after.clips[index]?.frames !== want) return { ok: false, error: tooShort(clip, layout) };
  return { ok: true, doc: out };
}

/** DF2 ripple op (drags, clamped). The typed field uses `trySetLength`. */
export function setClipLength(doc: FilmDoc, layout: FilmLayout, index: number, frames: number): FilmDoc {
  return setClipFrames(doc, layout, index, frames, 'ripple');
}

/**
 * DF1/DF2 typed "Ends at" timestamp: border `border` (end of clip `border`) moves to film frame `timeF` exactly.
 * ("Starts at" of clip i is border i − 1.) Refused when any clip would last < 0.2 s or a video would need more than
 * its source; the reason names the earliest time that works.
 */
export function trySetBorderTime(doc: FilmDoc, layout: FilmLayout, border: number, timeF: number, mode?: BorderMode): FilmEditResult {
  const clip = layout.clips[border];
  if (!clip) return { ok: false, error: 'That clip is gone' };
  const want = Math.round(timeF);
  const m = mode ?? defaultBorderMode(layout, border);
  if (isInnerBorder(layout, border) || !layout.clips[border + 1] && blockOf(layout, clip.entryId)?.clips.length === 1) {
    const res = trySetLength(doc, layout, border, want - clip.startF, m);
    if (!res.ok && want - clip.startF < layout.minF) {
      return { ok: false, error: `${res.error} — type ${formatTime(clip.startF + layout.minF, layout.fps)} or more` };
    }
    return res;
  }
  const block = blockOf(layout, clip.entryId) as FilmBlock;
  const blockMin = block.clips.reduce((sum, c) => sum + (isFixed(c) ? c.frames : layout.minF), 0);
  const earliest = block.startF + (block.clips.every(isFixed) ? block.endF - block.startF - clip.frames + layout.minF : blockMin);
  if (want < earliest) {
    return { ok: false, error: `${tooShort(clip, layout)} — type ${formatTime(earliest, layout.fps)} or more` };
  }
  if (want === clip.endF) return { ok: true, doc };
  const out = dragBorder(doc, layout, border, want - clip.endF, m);
  const after = relayoutFilm(layout, out);
  const broken = brokenRule(layout, after);
  if (broken) return { ok: false, error: broken };
  if (after.clips[border]?.endF !== want) {
    const next = layout.clips[border + 1];
    if (isFixed(clip) && want > clip.endF) return { ok: false, error: noMoreVideo(clip, (clip.sourceFrames as number) - (clip.inF as number), layout.fps) };
    if (m === 'roll' && next && want > clip.endF) return { ok: false, error: tooShort(next, layout) };
    return { ok: false, error: `Can't end ${clip.label} at ${formatTime(want, layout.fps)} — a clip would last less than ${formatDuration(layout.minF, layout.fps)}` };
  }
  return { ok: true, doc: out };
}

/**
 * DF9 ⌥-drag on a video clip's START border: +deltaF moves its in point later (the clip gets shorter, later clips
 * shift — ripple), −deltaF earlier. Clamped to the source start and to 0.2 s before the out point (a drag).
 */
export function trimVideoIn(doc: FilmDoc, layout: FilmLayout, index: number, deltaF: number): FilmDoc {
  const clip = layout.clips[index];
  if (!clip || !isFixed(clip)) return doc;
  const inF = clip.inF as number;
  const outF = clip.outF as number;
  const next = Math.max(0, Math.min(outF - Math.min(layout.minF, outF), inF + Math.round(deltaF)));
  if (next === inF) return doc;
  return patchEntry(doc, clip.entryId, (entry) => setTiming(entry, clip.key, { inF: next }));
}

/** DF9 inspector In/Out (SOURCE frames of the video). Refused when out of the source, In ≥ Out, or < 0.2 s. */
export function trySetVideoTrim(doc: FilmDoc, layout: FilmLayout, index: number, trim: { inF?: number; outF?: number }): FilmEditResult {
  const clip = layout.clips[index];
  if (!clip) return { ok: false, error: 'That clip is gone' };
  if (!isFixed(clip)) return { ok: false, error: `${clip.label} is not a video — type its length instead` };
  const src = clip.sourceFrames as number;
  const inF = Math.round(trim.inF ?? (clip.inF as number));
  const outF = Math.round(trim.outF ?? (clip.outF as number));
  if (inF < 0) return { ok: false, error: 'In must be 0 or later' };
  if (outF > src) return { ok: false, error: noMoreVideo(clip, src, layout.fps) };
  if (inF >= outF) return { ok: false, error: 'In must be before Out' };
  if (outF - inF < layout.minF) return { ok: false, error: tooShort(clip, layout) };
  if (inF === clip.inF && outF === clip.outF) return { ok: true, doc };
  return { ok: true, doc: patchEntry(doc, clip.entryId, (entry) => setTiming(entry, clip.key, { inF, outF })) };
}
