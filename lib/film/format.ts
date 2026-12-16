// R13 FIX (FX-CORE) — DF3: the Film owns its frame (`doc.format`) and target (`doc.targetSec`).
// Seeded ONCE from the project (create dialog preset / projectsStore) when a Film is created, migrated or first
// loaded; after that preview, header and export read ONLY the film doc, so a reload or a fresh browser shows the same
// frame and target. Pure (projectFields is React-free).

import { LENGTH_TIMECODE, splitLength } from '@/components/dashboard/create/projectFields';
import { parseTime } from './timecode';
import type { FilmDoc, FilmFormat } from './model';

/** Every frame the export can render (= `sizeForFormat` in lib/media/filmRender.ts). */
export const FILM_FORMATS: readonly FilmFormat[] = ['16:9', '9:16', '1:1', '4:5', '4:3', '2.35:1'];
export const DEFAULT_FILM_FORMAT: FilmFormat = '16:9';

export function toFilmFormat(aspect: string | undefined | null): FilmFormat | undefined {
  return FILM_FORMATS.find((f) => f === aspect);
}

/** Project `length` ("15s · 4 pages", "0:30", "3 min") → seconds, or undefined when it has no runtime. */
export function runtimeSecOf(length: string | undefined): number | undefined {
  const { runtime } = splitLength(length);
  if (!runtime) return undefined;
  const text = LENGTH_TIMECODE[runtime] ?? runtime.replace(/\s*min$/i, ':00');
  const parsed = parseTime(text, 1000);
  return parsed.ok ? parsed.frames / 1000 : undefined;
}

export interface FilmSeed { format?: FilmFormat; targetSec?: number }

/** What a new Film takes from its project: main frame (first of `aspectRatios`, else `aspectRatio`) + runtime. */
export function projectFilmSeed(p?: { aspectRatio?: string; aspectRatios?: string[]; length?: string } | null): FilmSeed {
  if (!p) return {};
  const format = toFilmFormat(p.aspectRatios?.[0] ?? p.aspectRatio);
  const targetSec = runtimeSecOf(p.length);
  return { ...(format ? { format } : {}), ...(targetSec ? { targetSec } : {}) };
}

/** Fill ONLY the unset fields (a Film that already has a frame/target keeps it). Same doc when nothing changes. */
export function seedFilmDoc(doc: FilmDoc, seed: FilmSeed): FilmDoc {
  const format = doc.format === undefined ? seed.format : undefined;
  const targetSec = doc.targetSec === undefined ? seed.targetSec : undefined;
  if (format === undefined && targetSec === undefined) return doc;
  return { ...doc, ...(format ? { format } : {}), ...(targetSec ? { targetSec } : {}) };
}

/** The frame preview, header and export use. */
export function filmFormatOf(doc: Pick<FilmDoc, 'format'>): FilmFormat {
  return toFilmFormat(doc.format) ?? DEFAULT_FILM_FORMAT;
}

export function filmTargetSecOf(doc: Pick<FilmDoc, 'targetSec'>): number | undefined {
  return typeof doc.targetSec === 'number' && doc.targetSec > 0 ? doc.targetSec : undefined;
}

/** CSS `aspect-ratio` of a frame: '9:16' → '9 / 16'. */
export function formatRatio(format: FilmFormat): string {
  const [w, h] = format.split(':');
  return `${w} / ${h}`;
}

/** filmEdit op: change the Film's frame. */
export function setFilmFormat(doc: FilmDoc, format: FilmFormat): FilmDoc {
  return doc.format === format ? doc : { ...doc, format };
}

export function setFilmFormatLabel(title: string, format: FilmFormat): string {
  return `Set ${title} frame to ${format}`;
}
