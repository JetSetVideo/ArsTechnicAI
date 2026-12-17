/**
 * R14 lane STUDIO-BRIDGE — saved Character Bibles as files (CB-12).
 * GET  /api/bibles          → { bibles: SavedBibleSummary[] } (this owner's only, newest first)
 * POST /api/bibles          { bible, name?, studio?, id? } → { id, file, name }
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
  savedBibleIdOf, summaryOf, type SavedBible,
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

async function handler(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  const owner = ownerKey(principal);
  if (req.method === 'GET') {
    const mine = (await readSavedBibles()).filter((x) => x.saved.owner === owner).map((x) => summaryOf(x.saved));
    mine.sort((a, b) => b.savedAt - a.savedAt);
    return res.status(200).json({ bibles: mine });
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
  if (body.id !== undefined && !isSavedBibleId(body.id)) return res.status(400).json({ error: 'Invalid bible id' });
  const previous = isSavedBibleId(body.id) ? await findSavedBible(body.id) : null;
  if (previous && previous.saved.owner !== owner) return res.status(403).json({ error: 'This saved bible belongs to someone else' });
  const id = previous?.saved.id ?? (isSavedBibleId(body.id) ? body.id : newSavedBibleId());
  const file = savedBibleFileName(name, id);
  const saved: SavedBible = {
    v: SAVED_BIBLE_VERSION, id, name, owner, savedAt: Date.now(), bible,
    ...(body.studio && typeof body.studio === 'object' ? { studio: body.studio as Record<string, unknown> } : {}),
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
  return res.status(200).json({ id, file, name });
}

export default withPrincipal(handler, { allowLocal: true });
