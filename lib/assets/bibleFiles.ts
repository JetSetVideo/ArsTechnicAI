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

// ── R15.2 FIX F4: one saved copy, one owner card ────────────────────────────────────────────────────────────────
/**
 * Where a Character card's library link lives: `params.__library` — OUTSIDE the bible, so saving / placing / moving
 * never changes what the card sends (`nodeFingerprint` skips `__` params) and never makes a Sheet re-run.
 *   - the card that SAVED a copy: `{ savedId, scope, projectId? }` ("Update saved copy" / "Move to …");
 *   - a card PLACED from a saved copy: `{ placedFrom, placedScope }` ("Save as a new character", never overwrites it).
 * Cards saved before this fix carry `bible.savedId` only: read as an owner link (`legacy`).
 */
export const LIBRARY_PARAM = '__library';

export interface LibraryLink {
  savedId?: string;
  scope?: BibleScope;
  projectId?: string;
  placedFrom?: string;
  placedScope?: BibleScope;
  /** The link came from `bible.savedId` (a card saved before R15.2 FIX). */
  legacy?: boolean;
}

/** The card's library link (pure; invalid ids dropped). `legacySavedId` = `bible.savedId` of that card. */
export function libraryLinkOf(params: Record<string, unknown> | undefined, legacySavedId?: unknown): LibraryLink {
  const raw = params?.[LIBRARY_PARAM];
  const out: LibraryLink = {};
  if (raw && typeof raw === 'object') {
    const r = raw as Record<string, unknown>;
    if (isSavedBibleId(r.savedId)) {
      out.savedId = r.savedId;
      if (r.scope === 'project' && isProjectIdLike(r.projectId)) { out.scope = 'project'; out.projectId = r.projectId; }
      else if (r.scope === 'library') out.scope = 'library';
    } else if (isSavedBibleId(r.placedFrom)) {
      out.placedFrom = r.placedFrom;
      if (r.placedScope === 'project' || r.placedScope === 'library') out.placedScope = r.placedScope;
    }
  }
  if (!out.savedId && !out.placedFrom && isSavedBibleId(legacySavedId)) return { savedId: legacySavedId, legacy: true };
  return out;
}

/** `params` with the link set (or removed when `link` is null). Same object back when nothing changes. */
export function withLibraryLink(params: Record<string, unknown>, link: Omit<LibraryLink, 'legacy'> | null): Record<string, unknown> {
  let next: Record<string, unknown> | null = null;
  if (link?.savedId) next = { savedId: link.savedId, ...(link.scope ? { scope: link.scope } : {}), ...(link.scope === 'project' && link.projectId ? { projectId: link.projectId } : {}) };
  else if (link?.placedFrom) next = { placedFrom: link.placedFrom, ...(link.placedScope ? { placedScope: link.placedScope } : {}) };
  const prev = params[LIBRARY_PARAM];
  if (JSON.stringify(prev ?? null) === JSON.stringify(next)) return params;
  const out = { ...params };
  if (next) out[LIBRARY_PARAM] = next;
  else delete out[LIBRARY_PARAM];
  return out;
}

/**
 * A bible as a saved / placed copy holds it (ADV2-11): pictures and voice samples that came by WIRE become the copy's
 * own (no link to a card of another canvas, so the wired-ref sync never drops them), removed-wire marks and the
 * card link are dropped. Same object back when nothing changes.
 */
export function ownedCopy(bible: CharacterBible): CharacterBible {
  let changed = false;
  const refs = bible.refs.map((r) => {
    if (r.source !== 'wired' && !r.link) return r;
    changed = true;
    const { link: _link, ...rest } = r;
    return { ...rest, source: r.source === 'wired' ? ('import' as const) : r.source };
  });
  const samples = bible.voice.samples.map((s) => {
    if (!s.link) return s;
    changed = true;
    const { link: _link, ...rest } = s;
    return rest;
  });
  if (!changed && !bible.excluded && !bible.savedId) return bible;
  const out: CharacterBible = { ...bible, refs, voice: { ...bible.voice, samples } };
  delete out.excluded;
  delete out.savedId;
  return out;
}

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
  /** R15.2 FIX F4: the saved copy this card was placed from (a copy, not the owner of that file). */
  placedFrom?: string;
  refs: number;
  /** Every picture / voice is a library file, so the card can be placed in another project. */
  placeable: boolean;
}

interface DraftLike { projectName?: unknown; nodes?: unknown }

const linkFields = (l: LibraryLink): Pick<DraftCharacter, 'savedId' | 'placedFrom'> =>
  (l.savedId ? { savedId: l.savedId } : l.placedFrom ? { placedFrom: l.placedFrom } : {});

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
      ...linkFields(libraryLinkOf(params, bible.savedId)),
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
