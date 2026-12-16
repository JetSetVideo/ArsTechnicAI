// R13 lane EXPORT — client side of Film export: request body from the live layout, POST /api/video/create, and the
// Film version that holds the MP4. Pure helpers (exportRequest, exportVersion) are unit-tested; nothing here spends.
import type { FilmLayout } from '@/lib/film/model';
import { formatDuration } from '@/lib/film/timecode';
import { clipsLabel } from '@/lib/film/header';
import { sizeForFormat, type FilmDegraded } from '@/lib/media/filmRender';
import { filmVersionMeta, type FilmVersionMeta } from '@/lib/pipeline/runners/film';
import { layoutKey } from '@/lib/film/layout';
import type { NodeVariant } from '@/types/pipeline';

export interface FilmExportRequest {
  name: string; fps: number; size: { width: number; height: number }; format?: string;
  clips: { src: string; kind: 'image' | 'video'; sec: number; inSec?: number; outSec?: number; transition?: string; transitionSec?: number; label: string }[];
}

export interface FilmExportResult {
  url: string; name: string; width: number; height: number; fps: number; frames: number;
  durationSec: number; probedSec?: number; degraded: FilmDegraded[];
}

/** Body for /api/video/create from the film as drawn (CONTRACT §1.4 `meta.film` shape → D9 `clips`). */
export function exportRequest(title: string, layout: FilmLayout, format?: string): { body: FilmExportRequest; meta: FilmVersionMeta } {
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
