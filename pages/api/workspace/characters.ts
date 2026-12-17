/**
 * R15.2 lane LIBRARY (CH-12) — read-only index of the Character cards in EVERY saved project draft.
 * GET /api/workspace/characters
 *   → { characters: DraftCharacter[] }  (project id/name, card id, name, hero library URL, savedId | placedFrom, refs count)
 * GET /api/workspace/characters?projectId=<p>&nodeId=<n>
 *   → { bible, projectName } of that one card, so it can be placed in another project — only when every picture /
 *     voice is a library file (else 422 with the file NAMES; a data URL is never sent back).
 * Never writes. Drafts are parsed once per mtime (they are ~0.8 MB). Saved ids that are not the asking owner's own
 * saved copies are removed from every answer (another owner's ids are never revealed).
 */
import fs from 'fs/promises';
import path from 'path';
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal, type Principal } from '@/lib/auth/requestAuth';
import { isSafeId } from '@/lib/security/safePath';
import { BIBLE_NODE_TYPE, normalizeBible, type CharacterBible } from '@/lib/bible';
import { bibleOf } from '@/lib/bible/legacy';
import { bibleFileProblems, draftCharacters, withoutForeignIds, type DraftCharacter } from '@/lib/assets/bibleFiles';
import { ownerKey, readSavedBibles } from '../bibles/index';

const DRAFT_RE = /^pipeline-(.+)-draft\.json$/;
const dataDir = () => path.join(process.cwd(), '.ars-data');

interface DraftEntry { mtimeMs: number; size: number; projectName: string; characters: DraftCharacter[] }
/** Parsed drafts by file name, re-read only when the file changed (mtime + size). */
const CACHE = new Map<string, DraftEntry>();

/** Every draft's Character cards (any project), cached by mtime. Light: no bible, no data URL. */
export async function readCharacterIndex(): Promise<{ projectId: string; projectName: string; characters: DraftCharacter[] }[]> {
  const dir = dataDir();
  const files = await fs.readdir(dir).catch(() => [] as string[]);
  const seen = new Set<string>();
  const out: { projectId: string; projectName: string; characters: DraftCharacter[] }[] = [];
  for (const file of files) {
    const m = DRAFT_RE.exec(file);
    if (!m || !isSafeId(m[1])) continue;
    seen.add(file);
    const st = await fs.stat(path.join(dir, file)).catch(() => null);
    if (!st?.isFile()) continue;
    let entry = CACHE.get(file);
    if (!entry || entry.mtimeMs !== st.mtimeMs || entry.size !== st.size) {
      try {
        const raw = await fs.readFile(path.join(dir, file), 'utf8');
        // Cheap skip: a draft without a Character card is never JSON-parsed (its name is read by a regex).
        const hasCharacter = raw.includes(`"${BIBLE_NODE_TYPE}"`);
        const draft = hasCharacter ? JSON.parse(raw) : { projectName: /"projectName"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(raw)?.[1] };
        const characters = hasCharacter ? draftCharacters(m[1], draft) : [];
        const projectName = typeof draft?.projectName === 'string' && draft.projectName.trim() ? draft.projectName.trim() : 'Untitled project';
        entry = { mtimeMs: st.mtimeMs, size: st.size, projectName, characters };
      } catch {
        // One unreadable draft must not hide every other project's characters.
        entry = { mtimeMs: st.mtimeMs, size: st.size, projectName: 'Untitled project', characters: [] };
      }
      CACHE.set(file, entry);
    }
    out.push({ projectId: m[1], projectName: entry.projectName, characters: entry.characters });
  }
  for (const key of [...CACHE.keys()]) if (!seen.has(key)) CACHE.delete(key);
  return out;
}

/** Ids of the saved bibles this owner may see. */
export async function ownSavedIds(owner: string): Promise<Set<string>> {
  return new Set((await readSavedBibles()).filter((x) => x.saved.owner === owner).map((x) => x.saved.id));
}

/** One card's bible from a draft (full parse, not cached), or null. */
async function draftCard(projectId: string, nodeId: string): Promise<{ bible: CharacterBible; projectName: string } | null> {
  const raw = await fs.readFile(path.join(dataDir(), `pipeline-${projectId}-draft.json`), 'utf8').catch(() => '');
  if (!raw) return null;
  try {
    const draft = JSON.parse(raw) as { projectName?: unknown; nodes?: Array<Record<string, unknown>> };
    const node = (Array.isArray(draft.nodes) ? draft.nodes : []).find((n) => n && n.id === nodeId && n.type === BIBLE_NODE_TYPE);
    if (!node) return null;
    const params = (node.params && typeof node.params === 'object' ? node.params : {}) as Record<string, unknown>;
    const bible = normalizeBible(bibleOf({ params, title: typeof node.title === 'string' ? node.title : 'Character' }));
    return { bible, projectName: typeof draft.projectName === 'string' && draft.projectName.trim() ? draft.projectName.trim() : 'Untitled project' };
  } catch {
    return null;
  }
}

async function handler(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const own = await ownSavedIds(ownerKey(principal));
  const q = (k: string) => (Array.isArray(req.query[k]) ? req.query[k]![0] : req.query[k]) as string | undefined;
  const projectId = q('projectId');
  const nodeId = q('nodeId');
  if (projectId !== undefined || nodeId !== undefined) {
    if (!isSafeId(projectId) || typeof nodeId !== 'string' || !nodeId || nodeId.length > 80) return res.status(400).json({ error: 'Invalid project or card id' });
    const found = await draftCard(projectId, nodeId);
    if (!found) return res.status(404).json({ error: 'No such character in that project' });
    const problems = bibleFileProblems(found.bible);
    // Names only: a data URL (old inline picture) never leaves the server.
    if (problems.length) return res.status(422).json({ error: `Not library files yet: ${problems.map((p) => (p.startsWith('data:') ? 'an inline picture' : p)).join(', ')}`, files: problems.map((p) => (p.startsWith('data:') ? 'an inline picture' : p)) });
    return res.status(200).json({ bible: withoutForeignIds(found.bible, own), projectName: found.projectName });
  }
  const index = await readCharacterIndex();
  // Another owner's saved ids (an owner link or a "placed from" link) are never revealed.
  const characters = index.flatMap((p) => p.characters).map((c) => {
    let out: DraftCharacter = c;
    if (out.savedId && !own.has(out.savedId)) { const { savedId: _drop, ...rest } = out; out = rest; }
    if (out.placedFrom && !own.has(out.placedFrom)) { const { placedFrom: _drop, ...rest } = out; out = rest; }
    return out;
  });
  return res.status(200).json({ characters });
}

export default withPrincipal(handler, { allowLocal: true });
