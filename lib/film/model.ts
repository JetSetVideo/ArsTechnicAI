// ─────────────────────────────────────────────────────────────────────────────
// R13 Film node — data model (lane CORE). Binding shapes: docs/r13-film/CONTRACT.md §1.
//
// The film lives in `node.params.film` (FilmDoc) of a node of type `film`. It is persisted, synced and undone with the
// node for free. Times are INTEGER FRAMES at `doc.fps` (SPEC D5); seconds are only for display / export.
// Entries are the ORDER (SPEC D6); clips are resolved LIVE from the graph (lib/film/entries.ts), never stored —
// except per-clip times of a `manual` block and video in/out trims, keyed by clip key.
// Pure types + constants: no imports beyond types (catalog/node builders may import it).
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineNode } from '@/types/pipeline';

export const FILM_TYPE = 'film';
/** `node.params[FILM_PARAM]` holds the FilmDoc. */
export const FILM_PARAM = 'film';
/** Film input port that takes pictures, picture sets and videos (port type 'media'). */
export const FILM_MEDIA_PORT = 'media';
export const FILM_MIX_PORT = 'mix';
export const FILM_OUT_PORT = 'timeline';

export const DEFAULT_FPS = 24;
export const DEFAULT_STILL_SEC = 3;
/** Shortest clip (SPEC D5): 0.2 s → 5 frames at 24 fps. */
export const MIN_CLIP_SEC = 0.2;
/** Default card width: wide enough for a band (SPEC D1). */
export const FILM_CARD_W = 560;

/** Film frame (DF3). Every value `sizeForFormat` renders; list + helpers in lib/film/format.ts. */
export type FilmFormat = '16:9' | '9:16' | '1:1' | '4:5' | '4:3' | '2.35:1';

/** What an entry links: a wired card, or a group (no group→node edges exist, SPEC D3). */
export type FilmSource =
  | { kind: 'node'; id: string }
  | { kind: 'group'; id: string };

/** auto = N × still default; equal = user length kept, stills share it; manual = per-clip times (SPEC D5). */
export type BlockTiming = 'auto' | 'equal' | 'manual';

/** Stored per clip key: `frames` (stills, manual blocks only) and/or a video trim `inF`/`outF` (source frames). */
export interface FilmClipTiming {
  frames?: number;
  inF?: number;
  outF?: number;
}

export interface FilmEntry {
  id: string;
  source: FilmSource;
  timing: BlockTiming;
  /** `equal` only: block length in frames (videos included). */
  frames?: number;
  /** Keyed by clip key (`clipKey(nodeId, variantId)`). Stills: frames (manual). Videos: in/out (any timing). */
  clips?: Record<string, FilmClipTiming>;
  /** Pin ONE exact version (migrated scenes): the block shows only it. */
  variantId?: string;
  /** Clip keys removed from the block (Delete on a clip of a multi-clip block). */
  hidden?: string[];
  /** Kept out of Fit to target. */
  locked?: boolean;
  /** Transition INTO the next block (catalog TRANSITIONS values; export renders cut/dissolve/fade-*). */
  transition: string;
  transitionSec?: number;
  note?: string;
  /** Migrated scene whose card has no media output: never removed by wire sync. */
  unwired?: boolean;
}

export interface FilmDoc {
  v: 1;
  fps: number;
  /** Still default length in seconds (auto blocks: N × this). */
  stillSec: number;
  entries: FilmEntry[];
  /** Export / preview frame (DF3: seeded from the project at creation, then owned by the Film; unset = 16:9). */
  format?: FilmFormat;
  /** Target runtime in seconds (header total / target, Fit to target); seeded from the project runtime; unset = none. */
  targetSec?: number;
}

export type ClipMedia = 'image' | 'video';

/** One resolved clip (never stored): an asset on the band with its frame span. */
export interface FilmClip {
  /** `${nodeId}:${variantId}` — stable key for timing/trim storage and React keys. */
  key: string;
  entryId: string;
  nodeId: string;
  variantId: string;
  media: ClipMedia;
  /** Picture URL (still) or video file URL (`meta.url`). */
  src: string;
  /** Thumbnail: the picture, or the video poster (may be undefined for a video without poster). */
  thumb?: string;
  /** File / picture label (never "v3"). */
  label: string;
  /** Subgroup titles between the linked group and this clip's card (bracket labels), outermost first. */
  groupPath: string[];
  /** Video: source length in frames (undefined for stills or unprobed videos — those count as stills). */
  sourceFrames?: number;
  /** Video trim (source frames). */
  inF?: number;
  outF?: number;
  /** Length on the band. */
  frames: number;
  /** Absolute start / end on the film (frames). */
  startF: number;
  endF: number;
  /** Index in `layout.clips`. */
  index: number;
}

/** A subgroup run inside a group block (drawn as a bracket label). Indices into `block.clips`. */
export interface FilmBracket {
  label: string;
  from: number;
  to: number;
}

export interface FilmBlock {
  entryId: string;
  entry: FilmEntry;
  index: number;
  /** Card title or group title. */
  label: string;
  timing: BlockTiming;
  clips: FilmClip[];
  brackets: FilmBracket[];
  startF: number;
  endF: number;
  /** The linked card/group no longer exists or has no picture/video: the block is empty (0 frames). */
  missing: boolean;
}

export interface FilmLayout {
  fps: number;
  totalF: number;
  totalSec: number;
  blocks: FilmBlock[];
  /** Every clip in play order (flat). Border `i` = the edge after `clips[i]`. */
  clips: FilmClip[];
  minF: number;
  stillF: number;
}

export function clipKey(nodeId: string, variantId: string): string {
  return `${nodeId}:${variantId}`;
}

export function emptyFilmDoc(): FilmDoc {
  return { v: 1, fps: DEFAULT_FPS, stillSec: DEFAULT_STILL_SEC, entries: [] };
}

function isDoc(x: unknown): x is FilmDoc {
  return !!x && typeof x === 'object' && Array.isArray((x as FilmDoc).entries);
}

/** The film doc of a node (a default empty doc when missing/garbled — never mutate it). */
export function filmDocOf(node: Pick<PipelineNode, 'params'> | undefined): FilmDoc {
  const raw = node?.params?.[FILM_PARAM];
  if (!isDoc(raw)) return EMPTY_DOC;
  return raw;
}

const EMPTY_DOC: FilmDoc = Object.freeze({ v: 1, fps: DEFAULT_FPS, stillSec: DEFAULT_STILL_SEC, entries: [] }) as FilmDoc;

/** Same node back when `doc` is already its film. */
export function withFilmDoc(node: PipelineNode, doc: FilmDoc): PipelineNode {
  if (node.params?.[FILM_PARAM] === doc) return node;
  return { ...node, params: { ...node.params, [FILM_PARAM]: doc } };
}

export function isFilmNode(node: Pick<PipelineNode, 'type'> | undefined): boolean {
  return node?.type === FILM_TYPE;
}

export function minFrames(fps: number): number {
  return Math.max(1, Math.ceil(MIN_CLIP_SEC * fps - 1e-9));
}

export function stillFrames(doc: Pick<FilmDoc, 'fps' | 'stillSec'>): number {
  return Math.max(minFrames(doc.fps), Math.round(doc.stillSec * doc.fps));
}

let seq = 0;
/** Entry id (unique enough per session; tests may pass their own). */
export function newEntryId(): string {
  seq += 1;
  return `fe-${Date.now().toString(36)}-${seq.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
