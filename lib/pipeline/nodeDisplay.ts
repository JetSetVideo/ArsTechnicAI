// ─────────────────────────────────────────────────────────────────────────────
// W10 — how node types are SHOWN and FOUND (lane core). Pure: catalog values only, never the store.
//
//   • Legacy import nodes (6 old types) stay loadable but are hidden from Add node / the link wheel and read
//     "Import · <kind>" on the card (`displayTitle`).
//   • Renamed types keep their id; saved cards that still carry the OLD default title show the new one.
//   • Add-node search: title + subtitle + tags + W10 synonyms (`searchText`, `matchesNodeSearch`).
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineNode, PipelineNodeDef } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';

/** The one W10 Import node's kinds (Import lane fills detection; core fixes the vocabulary). */
export type ImportKind = 'picture' | 'pictures' | 'video' | 'audio' | 'document' | '3d';

/** Old import node type → the Import kind it stands for. */
export const LEGACY_IMPORT_KIND: Readonly<Record<string, ImportKind>> = {
  'image-import': 'picture',
  'moodboard-import': 'pictures',
  'video-import': 'video',
  'audio-import': 'audio',
  'script-import': 'document',
  'model3d-import': '3d',
};

/** Words shown after "Import · " for each kind. */
export const IMPORT_KIND_LABEL: Readonly<Record<ImportKind, string>> = {
  picture: 'picture',
  pictures: 'pictures',
  video: 'video',
  audio: 'audio',
  document: 'document',
  '3d': '3D model',
};

/** Titles the old import nodes were created with (saved cards carry them). */
const LEGACY_IMPORT_TITLES: Readonly<Record<string, string>> = {
  'image-import': 'Import Image',
  'moodboard-import': 'Import References',
  'video-import': 'Import Video',
  'audio-import': 'Import Audio',
  'script-import': 'Import Script',
  'model3d-import': 'Import 3D Model',
};

/** W10 item 7: renamed types (id unchanged) → the OLD default titles still stored on saved cards. */
export const RENAMED_TITLES: Readonly<Record<string, readonly string[]>> = {
  'sketch-gen': ['Rough Sketch'],
  'prompt-craft': ['Prompt Lab'],
};

export function isLegacyImportType(type: string): boolean {
  return Object.prototype.hasOwnProperty.call(LEGACY_IMPORT_KIND, type);
}

/** Shown in Add node, the link wheel and link candidates (legacy types are not). */
export function isAddable(def: PipelineNodeDef | undefined): boolean {
  return !!def && !def.legacy;
}

/**
 * Card / inspector title. A user rename always wins. Default titles: legacy imports read "Import · <kind>",
 * renamed types read their new catalog title.
 */
export function displayTitle(node: Pick<PipelineNode, 'type' | 'title'>): string {
  const def = PIPELINE_NODE_DEFS[node.type];
  const title = (node.title ?? '').trim();
  const kind = LEGACY_IMPORT_KIND[node.type];
  if (kind) {
    const legacyTitle = LEGACY_IMPORT_TITLES[node.type];
    if (!title || title === legacyTitle || title === def?.title) return `Import · ${IMPORT_KIND_LABEL[kind]}`;
    return title;
  }
  if (!title) return def?.title ?? node.type;
  if (def && RENAMED_TITLES[node.type]?.includes(title)) return def.title;
  return title;
}

// ── Add-node search (W10 item 7) ────────────────────────────────────────────

/**
 * Synonym → node types it should find. A query matching a synonym (or a prefix of it) finds the listed types even
 * when their title/tags do not contain the word.
 */
export const SEARCH_SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  restore: ['generate', 'annotate', 'edit-restyle', 'upscale'],
  'old photo': ['generate', 'annotate', 'import', 'upscale'],
  scratch: ['generate', 'annotate'],
  faded: ['generate', 'color-grade', 'upscale'],
  film: ['import', 'generate', 'image-to-video'],
  product: ['generate', 'nb3-cutout', 'import'],
  background: ['nb3-cutout', 'generate', 'edit-time-weather'],
  'alt text': ['generate'],
  pdf: ['import'],
  folder: ['import', 'image-expand'],
  batch: ['import', 'generate', 'image-expand'],
  describe: ['generate'],
  pose: ['sketch', 'edit-character', 'camera-angle'],
  face: ['edit-character', 'annotate', 'character-sheet-gen'],
  emotion: ['edit-character', 'dialogue-tts'],
  character: ['edit-character', 'character-profile', 'character-sheet-gen', 'generate'],
  generate: ['generate', 'keyframe-gen'],
};

/** Lower-case text a node type is searched by: title, subtitle, tags and every synonym that lists it. */
export function searchText(def: PipelineNodeDef): string {
  const synonyms = Object.entries(SEARCH_SYNONYMS)
    .filter(([, types]) => types.includes(def.type))
    .map(([word]) => word);
  return [def.title, def.subtitle, ...(def.tags ?? []), ...synonyms].join(' ').toLowerCase();
}

/** True when the (trimmed, lower-cased) query is found in the type's search text. Empty query = true. */
export function matchesNodeSearch(def: PipelineNodeDef, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return searchText(def).includes(q);
}
