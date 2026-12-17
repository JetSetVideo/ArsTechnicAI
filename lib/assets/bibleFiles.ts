// R14 lane STUDIO-BRIDGE — saved Character Bibles as FILES (CB-12; replaces the prompt-only "Asset Pack").
// A saved bible = `public/generated/bible-<slug>-<id>.json` holding the bible (its pictures and voice samples are
// already library files: `/generated/imp-…`), plus the studio record it came from. Reloadable into any project.
// Pure: names, guards and the JSON shape; the route (pages/api/bibles/**) does the disk + owner checks.
import { normalizeBible, type CharacterBible } from '@/lib/bible';

export const SAVED_BIBLE_VERSION = 1;
const ID_RE = /^[a-z0-9]{6,24}$/;
const FILE_RE = /^bible-[a-z0-9-]{1,48}-([a-z0-9]{6,24})\.json$/;
const GENERATED_URL_RE = /^\/generated\/[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/;

export interface SavedBible {
  v: number;
  id: string;
  name: string;
  /** Who saved it: `user:<id>` or `local` (loopback owner). Other owners never see or overwrite it. */
  owner: string;
  savedAt: number;
  bible: CharacterBible;
  /** The studio record (Home Asset Creator) without its files — restored on load when present. */
  studio?: Record<string, unknown>;
}

/** List row (GET /api/bibles). */
export interface SavedBibleSummary { id: string; name: string; savedAt: number; refs: number; voices: number; heightCm?: number; hero?: string }

export const isSavedBibleId = (id: unknown): id is string => typeof id === 'string' && ID_RE.test(id);

/** ASCII slug of a name for the file ("Mara Voss" → "mara-voss"). */
export function bibleSlug(name: string): string {
  const slug = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return slug.replace(/-+$/, '') || 'character';
}

/** File name of a saved bible; throws on a bad id (the name guard). */
export function savedBibleFileName(name: string, id: string): string {
  if (!isSavedBibleId(id)) throw new Error('Invalid bible id');
  return `bible-${bibleSlug(name)}-${id}.json`;
}

/** Id of a saved-bible file name, or null for any other file. */
export function savedBibleIdOf(fileName: string): string | null {
  const m = FILE_RE.exec(fileName);
  return m ? m[1] : null;
}

export function newSavedBibleId(rand: () => number = Math.random): string {
  let out = '';
  while (out.length < 12) out += Math.floor(rand() * 36).toString(36);
  return out;
}

/** Every file a bible points to must be a library file (`/generated/<name>`): no data URLs, no paths. */
export function bibleFileProblems(bible: CharacterBible): string[] {
  const bad: string[] = [];
  for (const r of bible.refs) if (!GENERATED_URL_RE.test(r.url)) bad.push(r.name ?? r.url.slice(0, 40));
  for (const s of bible.voice.samples) if (!GENERATED_URL_RE.test(s.url)) bad.push(s.label ?? s.url.slice(0, 40));
  if (bible.consent?.file && !GENERATED_URL_RE.test(bible.consent.file)) bad.push('consent file');
  return bad;
}

/** Files of a bible (pictures + voices + consent), for listings and clean-up. */
export function bibleFiles(bible: CharacterBible): string[] {
  return [...bible.refs.map((r) => r.url), ...bible.voice.samples.map((s) => s.url), ...(bible.consent?.file ? [bible.consent.file] : [])];
}

/** Tolerant read of a saved file (null when it is not a saved bible). */
export function parseSavedBible(raw: string): SavedBible | null {
  try {
    const j = JSON.parse(raw) as Partial<SavedBible>;
    if (!j || typeof j !== 'object' || !isSavedBibleId(j.id) || typeof j.owner !== 'string' || !j.bible) return null;
    const bible = normalizeBible(j.bible);
    return {
      v: typeof j.v === 'number' ? j.v : SAVED_BIBLE_VERSION, id: j.id, owner: j.owner,
      name: typeof j.name === 'string' && j.name.trim() ? j.name : bible.name || 'Character',
      savedAt: typeof j.savedAt === 'number' ? j.savedAt : 0, bible,
      ...(j.studio && typeof j.studio === 'object' ? { studio: j.studio as Record<string, unknown> } : {}),
    };
  } catch {
    return null;
  }
}

export function summaryOf(saved: SavedBible): SavedBibleSummary {
  const b = saved.bible;
  const hero = b.refs.find((r) => r.id === b.heroRefId)?.url ?? b.refs[0]?.url;
  return {
    id: saved.id, name: saved.name, savedAt: saved.savedAt, refs: b.refs.length, voices: b.voice.samples.length,
    ...(b.heightCm ? { heightCm: b.heightCm } : {}), ...(hero ? { hero } : {}),
  };
}
