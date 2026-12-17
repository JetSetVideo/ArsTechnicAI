/**
 * R14 lane STUDIO-BRIDGE — saved Character Bibles as files (CB-12).
 * GET  /api/bibles          → { bibles: SavedBibleSummary[] } (this owner's only, newest first)
 * GET  /api/bibles?projectId=<p> → { bibles, library, project, others } (R15.2 CH-12: `bibles` = the union, kept for
 *   old callers; `library` = app-wide, `project` = saved in <p>, `others` = saved in other projects, with projectName)
 * POST /api/bibles          { bible, name?, studio?, id?, scope?, projectId? } → { id, file, name, scope, projectId? }
 *   R15.2 FIX F4: the server mints ids; `id` = update of an existing copy of this owner (unknown id → 404 code 'gone').
 *   An update keeps its scope (a different `scope` → 409 code 'move-needed'; moving = PATCH /api/bibles/<id>).
 *   scope 'project' = the caller's open project (`x-ars-project`, with a draft here; a body `projectId` must match it);
 *   a copy saved in a project is updated from that project only (403). Absent scope on a new save = the library.
 *   Writes public/generated/bible-<slug>-<id>.json. Pictures / voices must already be library files (/generated/…),
 *   so the bible is small; a data URL or a path is refused (422, names listed). `id` of another owner → 403.
 *   `x-ars-project` adds the usual owner sidecar (the project it was saved from) — the bible stays loadable anywhere.
 * Owner over loopback or a signed-in user.
 */
import fs from 'fs/promises';
import path from 'path';
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal, type Principal } from '@/lib/auth/requestAuth';
import { generatedDir, isGeneratedName } from '@/lib/storage/generatedFiles';
import { cleanProjectId, makeOwnerRecord, ownerSidecarName } from '@/lib/storage/reconcileRules';
import { normalizeBible } from '@/lib/bible';
import {
  SAVED_BIBLE_VERSION, bibleFileProblems, bibleFiles, isSavedBibleId, newSavedBibleId, parseSavedBible, savedBibleFileName,
  savedBibleIdOf, scopeOf, splitSaved, summaryOf, ownedCopy, type BibleScope, type SavedBible,
} from '@/lib/assets/bibleFiles';

export const config = { api: { bodyParser: { sizeLimit: '2mb' } } };

/** Owner key of a request: a signed-in user, or the loopback owner of this machine. */
export const ownerKey = (p: Principal) => (p.kind === 'user' ? `user:${p.userId}` : 'local');

/** Every saved bible on disk (any owner) with its file name. */
export async function readSavedBibles(): Promise<{ file: string; saved: SavedBible }[]> {
  const dir = generatedDir();
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  const out: { file: string; saved: SavedBible }[] = [];
  for (const file of names) {
    const id = savedBibleIdOf(file);
    if (!id) continue;
    const saved = parseSavedBible(await fs.readFile(path.join(dir, file), 'utf8').catch(() => ''));
    if (saved && saved.id === id) out.push({ file, saved });
  }
  return out;
}

export async function findSavedBible(id: string): Promise<{ file: string; saved: SavedBible } | null> {
  return (await readSavedBibles()).find((x) => x.saved.id === id) ?? null;
}

/** `/generated/<name>` URLs whose file is not on disk (names only). */
export async function missingLibraryFiles(urls: string[]): Promise<string[]> {
  const dir = generatedDir();
  const out: string[] = [];
  for (const u of new Set(urls)) {
    const name = decodeURIComponent(u.replace(/^\/generated\//, ''));
    if (!isGeneratedName(name) || !(await fs.stat(path.join(dir, name)).then((st) => st.isFile()).catch(() => false))) out.push(name);
  }
  return out;
}

/** The `x-ars-project` id when that project has a saved draft here, else null. */
export async function knownProjectId(header: unknown): Promise<string | null> {
  const project = cleanProjectId(header);
  if (!project) return null;
  const draft = path.join(process.cwd(), '.ars-data', `pipeline-${project}-draft.json`);
  return (await fs.stat(draft).then(() => true).catch(() => false)) ? project : null;
}

/**
 * R15.2 FIX F4 / BRK2-10: the project a project-scoped save may target = the caller's OPEN project (`x-ars-project`),
 * which must have a saved draft here; a body `projectId` naming any other project is refused (null).
 * (Drafts carry no owner record yet, so "owns the project" = works in it on this workspace.)
 */
export async function callerProject(bodyProjectId: unknown, header: unknown): Promise<string | null> {
  const fromHeader = await knownProjectId(header);
  if (!fromHeader) return null;
  if (bodyProjectId !== undefined && bodyProjectId !== null && cleanProjectId(bodyProjectId) !== fromHeader) return null;
  return fromHeader;
}

/** A project's name from its draft (regex on the head of the file, no full parse); 'another project' when unknown. */
export async function projectNameOf(projectId: string): Promise<string> {
  const project = cleanProjectId(projectId);
  if (!project) return 'another project';
  const raw = await fs.readFile(path.join(process.cwd(), '.ars-data', `pipeline-${project}-draft.json`), 'utf8').catch(() => '');
  const m = /"projectName"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(raw);
  let name = '';
  try { name = m ? (JSON.parse(`"${m[1]}"`) as string) : ''; } catch { name = ''; }
  return name.trim() || (raw ? 'Untitled project' : 'another project');
}

async function handler(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  const owner = ownerKey(principal);
  if (req.method === 'GET') {
    const mine = (await readSavedBibles()).filter((x) => x.saved.owner === owner).map((x) => summaryOf(x.saved));
    mine.sort((a, b) => b.savedAt - a.savedAt);
    const rawProject = Array.isArray(req.query?.projectId) ? req.query.projectId[0] : req.query?.projectId;
    if (rawProject === undefined) return res.status(200).json({ bibles: mine });
    const projectId = cleanProjectId(rawProject);
    const split = splitSaved(mine, projectId);
    // Other projects' rows say where they are saved ("in Holiday"); the name comes from that project's draft.
    const names = new Map<string, string>();
    for (const row of split.others) if (row.projectId && !names.has(row.projectId)) names.set(row.projectId, await projectNameOf(row.projectId));
    const others = split.others.map((row) => ({ ...row, projectName: names.get(row.projectId!) ?? 'another project' }));
    return res.status(200).json({ bibles: mine, library: split.library, project: split.project, others });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  if (!body.bible || typeof body.bible !== 'object') return res.status(400).json({ error: 'Missing bible' });
  const bible = normalizeBible(body.bible);
  const problems = bibleFileProblems(bible);
  if (problems.length) return res.status(422).json({ error: `Not library files: ${problems.join(', ')}`, files: problems });
  // BRK-06: every file the bible names must exist in the library (a saved bible must reload with its pictures).
  const missing = await missingLibraryFiles(bibleFiles(bible));
  if (missing.length) return res.status(422).json({ error: `Missing files: ${missing.join(', ')}`, files: missing });
  const name = (typeof body.name === 'string' && body.name.trim() ? body.name.trim() : bible.name || 'Character').slice(0, 60);
  // R15.2 FIX F4 / BRK2-10: the SERVER mints saved ids. An `id` = update of an EXISTING copy of this owner; an id that
  // names no file is refused (never created under a client-chosen id).
  if (body.id !== undefined && !isSavedBibleId(body.id)) return res.status(400).json({ error: 'Invalid bible id' });
  const previous = isSavedBibleId(body.id) ? await findSavedBible(body.id) : null;
  if (isSavedBibleId(body.id) && !previous) return res.status(404).json({ error: 'This saved copy no longer exists', code: 'gone' });
  if (previous && previous.saved.owner !== owner) return res.status(403).json({ error: 'This saved bible belongs to someone else' });
  const id = previous?.saved.id ?? newSavedBibleId();
  // R15.2 CH-12: where it is saved. 'project' needs the CALLER's open project (x-ars-project) with a draft here.
  if (body.scope !== undefined && body.scope !== 'project' && body.scope !== 'library') return res.status(400).json({ error: 'Invalid scope' });
  let where: { scope: BibleScope; projectId?: string };
  if (previous) {
    // An update never moves the copy (F4: "Move to …" is its own action, PATCH /api/bibles/<id>).
    where = scopeOf(previous.saved);
    const asked = body.scope === 'project' ? await callerProject(body.projectId, req.headers['x-ars-project']) : null;
    if (body.scope !== undefined && (body.scope !== where.scope || (where.scope === 'project' && asked !== where.projectId))) {
      return res.status(409).json({ error: where.scope === 'project' ? 'This copy is saved in a project: use Move to the library to move it' : 'This copy is in the library: use Move to this project to move it', code: 'move-needed', ...where });
    }
    // A copy saved in a project is updated from that project only.
    if (where.scope === 'project' && (await callerProject(where.projectId, req.headers['x-ars-project'])) !== where.projectId) {
      return res.status(403).json({ error: 'This copy is saved in another project: open that project to update it' });
    }
  } else if (body.scope === 'project') {
    const target = await callerProject(body.projectId, req.headers['x-ars-project']);
    if (!target) return res.status(400).json({ error: 'Open a saved project first: this project has no saved draft yet' });
    where = { scope: 'project', projectId: target };
  } else {
    where = { scope: 'library' };
  }
  // The file never names its own id nor a card of some canvas (wired pictures become its own, ADV2-11).
  const fileBible: typeof bible = { ...ownedCopy(bible) };
  delete fileBible.savedId;
  const file = savedBibleFileName(name, id);
  const saved: SavedBible = {
    v: SAVED_BIBLE_VERSION, id, name, owner, savedAt: Date.now(), bible: fileBible,
    ...(body.studio && typeof body.studio === 'object' ? { studio: body.studio as Record<string, unknown> } : {}),
    // (an update without a studio record drops the old one: the Home studio would restore stale fields over the bible)
    ...(where.scope === 'project' ? where : {}),
  };
  const dir = generatedDir();
  await fs.mkdir(dir, { recursive: true });
  try {
    await fs.writeFile(path.join(dir, file), JSON.stringify(saved, null, 2), { flag: previous && previous.file === file ? 'w' : 'wx' });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return res.status(code === 'EEXIST' ? 409 : 500).json({ error: code === 'EEXIST' ? 'A saved bible with this name already exists' : 'Could not save the bible' });
  }
  if (previous && previous.file !== file) {
    await fs.unlink(path.join(dir, previous.file)).catch(() => {});
    await fs.unlink(path.join(dir, ownerSidecarName(previous.file))).catch(() => {});
  }
  // BRK-06: the owner sidecar names a project of THIS workspace only (its draft exists), never any header value.
  const project = await knownProjectId(req.headers['x-ars-project']);
  if (project) await fs.writeFile(path.join(dir, ownerSidecarName(file)), JSON.stringify(makeOwnerRecord(project)), { flag: 'w' }).catch(() => {});
  return res.status(200).json({ id, file, name, ...where });
}

export default withPrincipal(handler, { allowLocal: true });
