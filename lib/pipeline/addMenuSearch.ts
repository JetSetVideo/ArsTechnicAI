/**
 * R12 fix (PWR-4, A8/A9, SF-4): Add node search — ranking and French words.
 * `matchesNodeSearch` (nodeDisplay.ts) still decides English matches; this module adds accent-insensitive
 * French terms and ranks results so the exact title comes first ("Prompt" before "Prompt Lab (AI)").
 */
import { searchText } from '@/lib/pipeline/nodeDisplay';
import type { PipelineNodeDef } from '@/types/pipeline';

/** Lower case, accents removed: "Générer" → "generer", "scénario" → "scenario". */
export function foldSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/**
 * French words (written without accents; queries are folded the same way) → node types they find.
 * The UI is English; these are the words a French user types into the search.
 */
export const FRENCH_SEARCH_TERMS: Readonly<Record<string, readonly string[]>> = {
  texte: ['prompt'],
  invite: ['prompt'],
  consigne: ['prompt'],
  scenario: ['prompt'],
  ecrire: ['prompt'],
  generer: ['generate'],
  creer: ['generate'],
  image: ['generate', 'import'],
  photo: ['import', 'generate'],
  importer: ['import'],
  fichier: ['import'],
  personnage: ['character-profile', 'edit-character'],
  lieu: ['location-profile'],
  decor: ['location-profile'],
  croquis: ['sketch'],
  dessin: ['sketch'],
  annoter: ['annotate'],
  lumiere: ['light-room'],
  agrandir: ['upscale', 'image-expand'],
  redimensionner: ['image-expand'],
  detourer: ['nb3-cutout'],
  calques: ['nb3-layers'],
  animer: ['image-to-video'],
  voix: ['dialogue-tts'],
  musique: ['music-gen'],
  'sous-titres': ['subtitle-gen'],
  montage: ['film'],
  sequence: ['film'],
  film: ['film'],
  chronologie: ['film'],
  // R19 FIX Q9 (ADV-04): a crop is Resize (one rectangle at a format) or Cut (exact pieces by hand) — both are offered.
  recadrer: ['image-expand', 'cut'],
  rogner: ['image-expand'],
  decouper: ['cut'],
  couper: ['cut'],
};

/**
 * R19 FIX Q9 (ADV-04): English words a card's catalog text does not hold (yet) → the cards they find. "crop" finds
 * Resize and Cut even if a tag list changes; "trim" finds Resize (its Fit chip says "Trim to the format").
 */
export const EXTRA_SEARCH_TERMS: Readonly<Record<string, readonly string[]>> = {
  crop: ['image-expand', 'cut'],
  cropping: ['image-expand', 'cut'],
  trim: ['image-expand'],
};

/**
 * R19 FIX Q9: why a card is in the results when its title does not say it — "crop" shows Resize as "Trim to a
 * format · one picture" and Cut as "Exact pieces by hand". Null = no extra words needed.
 */
export const SEARCH_HINTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  crop: { 'image-expand': 'crop = trim to a format · one picture', cut: 'crop = exact pieces or shapes by hand' },
  trim: { 'image-expand': 'trim to a format · one picture' },
};

export function searchHint(type: string, query: string): string | null {
  const q = foldSearch(query);
  if (q.length < 3) return null;
  const key = Object.keys(SEARCH_HINTS).find((word) => word.startsWith(q) || q.startsWith(word));
  return key ? SEARCH_HINTS[key][type] ?? null : null;
}

/**
 * R13 D10 / F-01: words that name ONE card's job — that card ranks first, above other cards' exact titles
 * ("edit" finds Film before "Edit a part"; "sequence" finds Film, the old Sequence card is never offered).
 * Folded like queries; a query of ≥ 4 letters that starts one of these words counts too ("timel", "anima").
 */
export const INTENT_FIRST: Readonly<Record<string, string>> = {
  film: 'film', timeline: 'film', montage: 'film', clip: 'film', clips: 'film', edit: 'film',
  reel: 'film', animatic: 'film', sequence: 'film', 'export video': 'film',
  // R19 FIX integrate: "cut" no longer names Film — the Cut card (exact title) comes first; Film follows (its subtitle
  // "…into a cut" still matches).
  // R13 FX-WIRE FT2: a first-timer types "video" (or "vidéo", folded) / "movie" to make one from pictures.
  video: 'film', movie: 'film',
};
const INTENT_PREFIX_MIN = 4;

/** The card a query's intent names (null = no intent word). */
export function intentType(query: string): string | null {
  const q = foldSearch(query);
  if (!q) return null;
  if (INTENT_FIRST[q]) return INTENT_FIRST[q];
  if (q.length < INTENT_PREFIX_MIN) return null;
  const word = Object.keys(INTENT_FIRST).find((key) => key.startsWith(q));
  return word ? INTENT_FIRST[word] : null;
}

/** Folded French words that find this type (a query may be a prefix of one: "géné" finds Generate). */
function frenchWords(type: string): string[] {
  return Object.entries(FRENCH_SEARCH_TERMS).filter(([, types]) => types.includes(type)).map(([word]) => word);
}

/**
 * Rank of a match: -1 the card the query's intent names (INTENT_FIRST), 0 exact title, 1 title starts with the
 * query, 2 a title word starts with it, 3 anything else.
 */
export type SearchRank = -1 | 0 | 1 | 2 | 3;

/**
 * How well `def` matches `query` (null = no match). Empty query = 3 for every type (keep catalog order).
 * Matches English title/subtitle/tags/synonyms and the French terms, accent-insensitive.
 */
export function nodeSearchRank(def: Pick<PipelineNodeDef, 'type' | 'title' | 'subtitle' | 'tags'>, query: string): SearchRank | null {
  const q = foldSearch(query);
  if (!q) return 3;
  if (intentType(q) === def.type) return -1;
  const title = foldSearch(def.title);
  const bareTitle = title.replace(/\s*\(.*\)\s*$/, '');
  if (title === q || bareTitle === q) return 0;
  if (title.startsWith(q)) return 1;
  if (title.split(/[\s&/·-]+/).some((word) => word.startsWith(q))) return 2;
  const english = foldSearch(searchText(def as PipelineNodeDef));
  if (english.includes(q)) return 3;
  if (frenchWords(def.type).some((word) => word.startsWith(q) || q.startsWith(word))) return 3;
  if (q.length >= 3 && Object.entries(EXTRA_SEARCH_TERMS).some(([word, types]) => types.includes(def.type) && (word.startsWith(q) || q.startsWith(word)))) return 3;
  return null;
}

/** Types sorted best match first (stable for equal ranks); types that do not match are left out. */
export function rankNodeDefs<D extends Pick<PipelineNodeDef, 'type' | 'title' | 'subtitle' | 'tags'>>(defs: readonly D[], query: string): D[] {
  return defs
    .map((def, index) => ({ def, index, rank: nodeSearchRank(def, query) }))
    .filter((item): item is { def: D; index: number; rank: SearchRank } => item.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((item) => item.def);
}

/** The best rank among a group's matching types (groups with the exact match are listed first). */
export function bestRank(defs: readonly Pick<PipelineNodeDef, 'type' | 'title' | 'subtitle' | 'tags'>[], query: string): number {
  let best = Infinity;
  for (const def of defs) {
    const rank = nodeSearchRank(def, query);
    if (rank !== null && rank < best) best = rank;
  }
  return best;
}

/** Index of the highlighted result after ↑/↓/Home/End (wraps); null = not a navigation key. */
export function menuKeyStep(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  if (key === 'ArrowDown') return index < 0 ? 0 : (index + 1) % count;
  if (key === 'ArrowUp') return index < 0 ? count - 1 : (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}
