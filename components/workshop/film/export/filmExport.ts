// R13 lane EXPORT — client side of Film export: request body from the live layout, POST /api/video/create, and the
// Film version that holds the MP4. Pure helpers (exportRequest, exportVersion) are unit-tested; nothing here spends.
import type { FilmLayout } from '@/lib/film/model';
import { formatDuration } from '@/lib/film/timecode';
import { clipsLabel } from '@/lib/film/header';
import { MAX_FILM_MIXES, placeFilmAudio, placedAudioEnd, sizeForFormat, type FilmAudioRole, type FilmDegraded } from '@/lib/media/filmRender';
import { filmVersionMeta, type FilmVersionMeta } from '@/lib/pipeline/runners/film';
import { layoutKey } from '@/lib/film/layout';
import { FILM_MIX_PORT } from '@/lib/film/model';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

export interface FilmExportRequest {
  name: string; fps: number; size: { width: number; height: number }; format?: string;
  clips: { src: string; kind: 'image' | 'video'; sec: number; inSec?: number; outSec?: number; transition?: string; transitionSec?: number; label: string }[];
  /** R14 (lane VOICE): soundtrack = every audio track wired into the Film's `mix` input (mixed + muxed by the route). */
  mixes?: FilmMix[];
  /** R14 FIX (ADVOCATE-22): hold the last picture until the audio ends instead of cutting it. */
  holdForAudio?: boolean;
}

/** `role` (BRK-11): Dialogue / VO = `line` (one after another), everything else = `bed` (under, from 0 s). */
export interface FilmMix { src: string; label: string; gainDb?: number; role: FilmAudioRole }

/** The rule the export applies, shown next to Export (BRK-11). */
export const FILM_AUDIO_RULE = 'Dialogue lines play one after another in wire order; music and imported audio play under them from 0 s.';

const audioOf = (v: NodeVariant): { src: string; name?: string; durationSec?: number } | null => {
  const m = (v.meta ?? {}) as Record<string, unknown>;
  const d = Number(m.durationSec);
  return m.kind === 'audio' && typeof m.url === 'string' && m.url.startsWith('/generated/')
    ? { src: m.url, ...(typeof m.name === 'string' ? { name: m.name } : {}), ...(Number.isFinite(d) && d > 0 ? { durationSec: d } : {}) } : null;
};

/**
 * R14: the audio tracks a Film export mixes, in wire order. An Import gives EVERY audio file it holds (like its
 * pictures give every picture); any other card (Dialogue / VO…) gives its front version. Same file twice → once.
 */
export function filmMixes(filmId: string, nodes: PipelineNode[], edges: PipelineEdge[]): FilmMix[] {
  return filmAudioPlan(filmId, nodes, edges).mixes;
}

export interface FilmAudioPlan {
  /** What the export sends (first MAX_FILM_MIXES tracks). */
  mixes: FilmMix[];
  /** Labels of the tracks left out above MAX_FILM_MIXES (BRK-12) — said in the UI, never dropped silently. */
  dropped: string[];
  /** End of the placed audio from the cards' known durations (s); 0 when unknown. */
  audioSec: number;
}

/** Every wired audio track (all of them, with their known duration) — `filmAudioPlan` caps and places them. */
function filmAudio(filmId: string, nodes: PipelineNode[], edges: PipelineEdge[]): { all: (FilmMix & { durationSec?: number })[] } {
  const out: (FilmMix & { durationSec?: number })[] = [];
  const seen = new Set<string>();
  for (const e of edges) {
    if (e.to !== filmId || e.toPort !== FILM_MIX_PORT) continue;
    const src = nodes.find((n) => n.id === e.from);
    if (!src) continue;
    const front = src.variants.find((v) => v.id === src.activeVariantId) ?? src.variants[0];
    const picked = src.type === 'import' ? src.variants : front ? [front] : [];
    for (const v of picked) {
      const a = audioOf(v);
      if (!a || seen.has(a.src)) continue;
      seen.add(a.src);
      out.push({
        src: a.src, label: src.type === 'import' ? a.name ?? v.label ?? src.title : `${src.title} · ${v.label ?? ''}`.replace(/ · $/, ''),
        role: src.type === 'dialogue-tts' ? 'line' : 'bed', ...(a.durationSec ? { durationSec: a.durationSec } : {}),
      });
    }
  }
  return { all: out };
}

/** R14 FIX: the soundtrack an export will send — capped at MAX_FILM_MIXES (the rest named), placed like the route. */
export function filmAudioPlan(filmId: string, nodes: PipelineNode[], edges: PipelineEdge[]): FilmAudioPlan {
  const { all } = filmAudio(filmId, nodes, edges);
  const kept = all.slice(0, MAX_FILM_MIXES);
  return {
    mixes: kept.map(({ durationSec: _d, ...mix }) => mix),
    dropped: all.slice(MAX_FILM_MIXES).map((m) => m.label),
    audioSec: placedAudioEnd(kept, placeFilmAudio(kept)),
  };
}

export interface FilmExportResult {
  url: string; name: string; width: number; height: number; fps: number; frames: number;
  durationSec: number; probedSec?: number; degraded: FilmDegraded[];
  /** R14 FIX: end of the placed audio, seconds of it cut at the film end, seconds the last picture was held. */
  audioSec?: number; audioCutSec?: number; heldSec?: number;
}

/** Body for /api/video/create from the film as drawn (CONTRACT §1.4 `meta.film` shape → D9 `clips`). */
export function exportRequest(title: string, layout: FilmLayout, format?: string, mixes: FilmMix[] = [], holdForAudio = false): { body: FilmExportRequest; meta: FilmVersionMeta } {
  const meta = filmVersionMeta(layout, format);
  return {
    meta,
    body: {
      name: title, fps: layout.fps, size: sizeForFormat(format), ...(format ? { format } : {}),
      clips: meta.clips.map((c) => ({
        src: c.src, kind: c.media, sec: c.sec, label: c.label,
        ...(c.inSec !== undefined ? { inSec: c.inSec, outSec: c.outSec } : {}),
        ...(c.transition ? { transition: c.transition, ...(c.transitionSec ? { transitionSec: c.transitionSec } : {}) } : {}),
      })),
      ...(mixes.length ? { mixes, ...(holdForAudio ? { holdForAudio } : {}) } : {}),
    },
  };
}

/** The Film version for a finished export: a video version (meta.kind/url like imported clips) + the cut it renders. */
export function exportVersion(result: FilmExportResult, meta: FilmVersionMeta, layout: FilmLayout): Omit<NodeVariant, 'id' | 'createdAt'> {
  const frames = Math.round(result.durationSec * result.fps);
  return {
    label: `Export · ${formatDuration(frames, result.fps)} · ${result.width}×${result.height}`,
    text: `${result.name} — ${clipsLabel(layout.clips.length)}, ${formatDuration(frames, result.fps)}, ${result.width}×${result.height} @ ${result.fps} fps`,
    layers: [],
    meta: {
      kind: 'video', url: result.url, name: result.name, durationSec: result.probedSec ?? result.durationSec,
      width: result.width, height: result.height, fps: result.fps,
      film: meta, filmKey: layoutKey(layout), exported: true,
      ...(result.degraded.length ? { degraded: result.degraded } : {}),
    },
  };
}

/** "wipe after photo3 was rendered as a cut" lines for the response's degraded list. */
export function degradedLines(degraded: FilmDegraded[]): string[] {
  return degraded.map((d) => `${d.transition} after ${d.label ?? `clip ${d.index + 1}`} was rendered as a cut`);
}

/** A clip source that is not a library file yet (older cards keep their picture inline). */
export const isInlineSrc = (src: string): boolean => src.startsWith('data:');

/**
 * DF4: clips whose source is an inline `data:` picture are first saved to the library through `upload` (the
 * Import node's picture route, owned by the project); the body then names the returned `/generated/…` file.
 * Same inline source → one upload. Returns the same body when nothing is inline.
 */
export async function uploadInlineClips(
  body: FilmExportRequest,
  upload: (src: string, label: string) => Promise<string>,
): Promise<FilmExportRequest> {
  if (!body.clips.some((c) => isInlineSrc(c.src))) return body;
  const done = new Map<string, Promise<string>>();
  const clips = await Promise.all(body.clips.map(async (c) => {
    if (!isInlineSrc(c.src)) return c;
    if (!done.has(c.src)) done.set(c.src, upload(c.src, c.label));
    return { ...c, src: await done.get(c.src)! };
  }));
  return { ...body, clips };
}

/** `data:` URL → File named after the clip (`photo1.png`), for the import routes. */
export async function inlineFile(src: string, label: string): Promise<File> {
  const blob = await (await fetch(src)).blob();
  const ext = (blob.type.split('/')[1] ?? 'png').replace('jpeg', 'jpg').replace(/[^a-z0-9].*$/, '') || 'png';
  const stem = label.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'clip';
  return new File([blob], `${stem}.${ext}`, { type: blob.type });
}

export async function postFilmExport(body: FilmExportRequest, projectId: string | undefined, signal?: AbortSignal): Promise<FilmExportResult> {
  const resp = await fetch('/api/video/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(projectId ? { 'x-ars-project': encodeURIComponent(projectId) } : {}) },
    body: JSON.stringify(body),
    signal,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || `Export failed (${resp.status}).`);
  return data as FilmExportResult;
}
