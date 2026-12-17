// R14 lane STUDIO-BRIDGE — saved Character Bibles as FILES (CB-12; replaces the prompt-only "Asset Pack").
// A saved bible = `public/generated/bible-<slug>-<id>.json` holding the bible (its pictures and voice samples are
// already library files: `/generated/imp-…`), plus the studio record it came from. Reloadable into any project.
// Pure: names, guards and the JSON shape; the route (pages/api/bibles/**) does the disk + owner checks.
import { normalizeBible, type CharacterBible } from '@/lib/bible';
import { bibleOf } from '@/lib/bible/legacy';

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
  /** R15.2 CH-12: 'project' = saved in ONE project (`projectId`); absent / 'library' = the app-wide library. */
  scope?: BibleScope;
  projectId?: string;
}

/** R15.2 CH-12: where a saved Character lives. */
export type BibleScope = 'project' | 'library';

/** List row (GET /api/bibles). */
export interface SavedBibleSummary {
  id: string; name: string; savedAt: number; refs: number; voices: number; heightCm?: number; hero?: string;
  /** R15.2: 'library' (also every v1 file) or 'project' + its project. */
  scope: BibleScope; projectId?: string;
}

const PROJECT_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
/** A project id that may name a draft file (same shape as isSafeId; kept local so this module stays fs-free). */
export const isProjectIdLike = (id: unknown): id is string => typeof id === 'string' && PROJECT_ID_RE.test(id);

/** The scope of a saved bible: 'project' only with a usable project id, else the library (v1 files). */
export function scopeOf(saved: Pick<SavedBible, 'scope' | 'projectId'>): { scope: BibleScope; projectId?: string } {
  return saved.scope === 'project' && isProjectIdLike(saved.projectId) ? { scope: 'project', projectId: saved.projectId } : { scope: 'library' };
}

/** GET /api/bibles?projectId= groups (CH-12): the app library, this project's saved ones, other projects' saved ones. */
export function splitSaved(rows: readonly SavedBibleSummary[], projectId: string | null | undefined): { library: SavedBibleSummary[]; project: SavedBibleSummary[]; others: SavedBibleSummary[] } {
  const library: SavedBibleSummary[] = [];
  const project: SavedBibleSummary[] = [];
  const others: SavedBibleSummary[] = [];
  for (const row of rows) {
    if (row.scope !== 'project' || !row.projectId) library.push(row);
    else if (projectId && row.projectId === projectId) project.push(row);
    else others.push(row);
  }
  return { library, project, others };
}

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
      ...scopeOf(j),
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
    ...(b.heightCm ? { heightCm: b.heightCm } : {}), ...(hero && isLibraryUrl(hero) ? { hero } : {}), ...scopeOf(saved),
  };
}

/** A library file URL (`/generated/<name>`) — never a data / blob URL or a path. */
export const isLibraryUrl = (url: unknown): url is string => typeof url === 'string' && GENERATED_URL_RE.test(url);

// ── R15.2 CH-12: Character cards of every project draft (GET /api/workspace/characters) ─────────────────────────

/** One Character card of a saved project draft. Light: no bible, no data URL (hero only when a library file). */
export interface DraftCharacter {
  projectId: string;
  projectName: string;
  nodeId: string;
  name: string;
  hero?: string;
  /** The saved copy this card is linked to (only ever one of the asking owner's own ids). */
  savedId?: string;
  refs: number;
  /** Every picture / voice is a library file, so the card can be placed in another project. */
  placeable: boolean;
}

interface DraftLike { projectName?: unknown; nodes?: unknown }

/** Character cards of one parsed draft file (pure; unknown shapes give []). */
export function draftCharacters(projectId: string, draft: DraftLike): DraftCharacter[] {
  const nodes = Array.isArray(draft?.nodes) ? (draft.nodes as Array<Record<string, unknown>>) : [];
  const projectName = typeof draft?.projectName === 'string' && draft.projectName.trim() ? draft.projectName.trim() : 'Untitled project';
  const out: DraftCharacter[] = [];
  for (const n of nodes) {
    if (!n || n.type !== 'character-profile' || typeof n.id !== 'string') continue;
    const params = (n.params && typeof n.params === 'object' ? n.params : {}) as Record<string, unknown>;
    const bible = bibleOf({ params, title: typeof n.title === 'string' ? n.title : 'Character' });
    const heroUrl = (bible.refs.find((r) => r.id === bible.heroRefId) ?? bible.refs[0])?.url;
    out.push({
      projectId, projectName, nodeId: n.id, name: bible.name.trim(), refs: bible.refs.length,
      ...(isLibraryUrl(heroUrl) ? { hero: heroUrl } : {}),
      ...(bible.savedId && isSavedBibleId(bible.savedId) ? { savedId: bible.savedId } : {}),
      placeable: bibleFileProblems(bible).length === 0,
    });
  }
  return out;
}

/**
 * A bible safe to hand to someone else's request: saved ids that are not `ownIds` (another owner's saved copies)
 * are removed — on the card link and on relations — so another owner's ids are never revealed.
 */
export function withoutForeignIds(bible: CharacterBible, ownIds: ReadonlySet<string>): CharacterBible {
  let out = bible;
  if (out.savedId && !ownIds.has(out.savedId)) { out = { ...out }; delete out.savedId; }
  if (out.relations?.some((r) => r.to.savedId && !ownIds.has(r.to.savedId))) {
    out = {
      ...out,
      relations: out.relations.map((r) => {
        if (!r.to.savedId || ownIds.has(r.to.savedId)) return r;
        const to = { ...r.to };
        delete to.savedId;
        return { ...r, to };
      }),
    };
  }
  return out;
}
