/**
 * Ownership of generated pictures and the adoption rules of disk reconciliation.
 *
 * Why this file exists (S07 / frontend-1): `public/generated/` is one folder for the
 * whole machine. Disk reconciliation used to copy every file it found there into the
 * project that happened to be open, so every new project started with the machine's
 * older pictures and the dashboard picked one of them as its cover.
 *
 * Provenance is now recorded when a picture is written: a sidecar next to the file,
 * `.<filename>.owner.json` = `{ "version": 1, "projectId": "…", "createdAt": … }`.
 * Sidecar, not a field in `generations.json`, because:
 *   - the sidecar is written by the same request that writes the picture, with `wx`
 *     (never overwritten), so there is no read-modify-write race on a shared index;
 *   - `generations.json` belongs to /api/generations/save-meta (another writer); a
 *     `projectId` field there is still honoured as a fallback (see `ownerOf`);
 *   - the leading dot keeps it out of `isGeneratedName` (lib/storage/generatedFiles.ts),
 *     so device sync and /api/workspace/integrity never treat it as a media file or orphan.
 *
 * Everything below is pure (no fs, no stores) so the rules are unit-tested.
 */

export const OWNER_SIDECAR_VERSION = 1;

/** A project the home list can show without copying its pictures into the browser store. */
export interface ListedProject {
  id: string;
  name: string;
  modifiedAt: number;
}

/**
 * Projects that exist on this machine but not in this browser's list.
 * A dismissed id stays dismissed: deleting a card must not bring it back
 * on the next refresh. Known ids are left untouched.
 */
export function projectsToAdopt(
  knownIds: Iterable<string>,
  dismissedIds: Iterable<string>,
  incoming: ListedProject[],
): ListedProject[] {
  const known = new Set(knownIds);
  const dismissed = new Set(dismissedIds);
  const seen = new Set<string>();
  const adopted: ListedProject[] = [];
  for (const project of incoming) {
    const id = project.id?.trim();
    if (!id || known.has(id) || dismissed.has(id) || seen.has(id)) continue;
    seen.add(id);
    adopted.push({
      id,
      name: project.name?.trim() || 'Untitled Project',
      modifiedAt: typeof project.modifiedAt === 'number' && Number.isFinite(project.modifiedAt) ? project.modifiedAt : 0,
    });
  }
  return adopted;
}

export interface OwnerRecord {
  version: number;
  projectId: string;
  createdAt: number;
}

/** Sidecar file name for a generated picture (same directory). */
export function ownerSidecarName(filename: string): string {
  return `.${filename}.owner.json`;
}

/** Inverse of ownerSidecarName; null when `name` is not a sidecar. */
export function pictureOfSidecar(name: string): string | null {
  if (typeof name !== 'string') return null;
  const m = /^\.(.+)\.owner\.json$/.exec(name);
  return m ? m[1]! : null;
}

/** A project id we accept as an owner: non-empty, short, printable, no path tricks. */
export function cleanProjectId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const id = value.trim();
  if (!id || id.length > 200) return null;
  if (id === '.' || id === '..' || id.includes('..')) return null;
  if (!/^[A-Za-z0-9._:-]+$/.test(id)) return null;
  return id;
}

export function makeOwnerRecord(projectId: string, now = Date.now()): OwnerRecord {
  const createdAt = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  return { version: OWNER_SIDECAR_VERSION, projectId, createdAt };
}

/** Parse a sidecar's text; null when unreadable or without a valid owner. */
export function parseOwnerRecord(raw: string): OwnerRecord | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const json = parsed as Partial<OwnerRecord>;
    const projectId = cleanProjectId(json.projectId);
    if (!projectId) return null;
    return {
      version: typeof json.version === 'number' && Number.isFinite(json.version) ? json.version : OWNER_SIDECAR_VERSION,
      projectId,
      createdAt: typeof json.createdAt === 'number' && Number.isFinite(json.createdAt) ? json.createdAt : 0,
    };
  } catch {
    return null;
  }
}

/**
 * Owner of one scanned picture: the sidecar wins, then a `projectId` in the
 * generations.json record, else null (legacy file, no provenance).
 */
export function ownerOf(
  sidecar: OwnerRecord | null | undefined,
  indexRecord: { projectId?: unknown } | null | undefined,
): string | null {
  return cleanProjectId(sidecar?.projectId) ?? cleanProjectId(indexRecord?.projectId) ?? null;
}

export interface ScannedPicture {
  filename: string;
  /** Owning project id from /api/workspace/scan; null/undefined = legacy, unknown owner. */
  ownerProjectId?: string | null;
}

export interface AdoptionContext {
  /** The project open in this AppShell; null when none is known. */
  projectId: string | null;
  /** `${currentProjectPath}/generated` in the file store. */
  projectGeneratedPath: string;
  /** Library root folder path (shared across projects). */
  libraryPath: string;
  /** File names already listed anywhere in the file store (any folder). */
  listedNames: ReadonlySet<string>;
}

export type AdoptionDecision =
  | { action: 'skip'; reason: 'already-listed' | 'other-project' }
  | { action: 'adopt'; folder: string }
  | { action: 'library'; folder: string };

/**
 * The adoption rule, one file at a time.
 *  1. already listed anywhere → skip (idempotent; a project that already lists a
 *     legacy file keeps it — nothing is ever removed or moved);
 *  2. owned by the open project → adopt into its Generated folder;
 *  3. owned by another project → skip (it shows up when that project opens);
 *  4. no owner (legacy) → Library root, never a project.
 */
export function decideAdoption(pic: ScannedPicture, ctx: AdoptionContext): AdoptionDecision {
  if (ctx.listedNames.has(pic.filename)) return { action: 'skip', reason: 'already-listed' };
  const owner = pic.ownerProjectId ?? null;
  if (owner === null) return { action: 'library', folder: ctx.libraryPath };
  if (ctx.projectId !== null && owner === ctx.projectId) {
    return { action: 'adopt', folder: ctx.projectGeneratedPath };
  }
  return { action: 'skip', reason: 'other-project' };
}

/** One scan row after `planAdoption` — filename plus the rule decision. */
export interface PlannedAdoptionItem {
  filename: string;
  decision: AdoptionDecision;
}

/** Session-scoped claim/done helpers backed by optional Web Storage. */
export interface SessionGuard {
  /** True when `key` already ran this session (does not claim it). */
  done: (key: string) => boolean;
  /** Claims `key`: true the first time in this session, false after. */
  claim: (key: string) => boolean;
}

/** Run the rule over a whole scan; names decided earlier in the same pass count as listed. */
export function planAdoption(
  pics: readonly ScannedPicture[],
  ctx: AdoptionContext,
): PlannedAdoptionItem[] {
  const listed = new Set(ctx.listedNames);
  const plan: PlannedAdoptionItem[] = [];
  for (const pic of pics) {
    const decision = decideAdoption(pic, { ...ctx, listedNames: listed });
    if (decision.action !== 'skip') listed.add(pic.filename);
    plan.push({ filename: pic.filename, decision });
  }
  return plan;
}

/**
 * Once-per-session guard. `storage` is sessionStorage in the browser (survives
 * remounts and in-tab navigation, resets with the tab); the in-memory set covers
 * environments without it. Returns true the first time for a key, false after.
 */
export function createSessionGuard(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  prefix: string,
): SessionGuard {
  const seen = new Set<string>();
  const done = (key: string): boolean => {
    const full = `${prefix}:${key}`;
    if (seen.has(full)) return true;
    try {
      if (storage?.getItem(full)) {
        seen.add(full);
        return true;
      }
    } catch {
      /* blocked storage: fall back to the in-memory set */
    }
    return false;
  };
  return {
    done,
    claim(key: string): boolean {
      if (done(key)) return false;
      const full = `${prefix}:${key}`;
      seen.add(full);
      try {
        storage?.setItem(full, String(Date.now()));
      } catch {
        /* storage full or blocked: the in-memory set still guards this page */
      }
      return true;
    },
  };
}
