// R15.2 lane LIBRARY (CH-12) — the workshop side of the Character library: save a Character card to this project or
// to the app-wide library (/api/bibles), list what is saved + the Character cards of every project
// (/api/workspace/characters), and place a saved / other-project Character on the canvas.
// Store writes (SPEC2 E6): ONE synchronous write each, labelled right after it → one undo step with its own label.
// R15.2 FIX F4: the card's link lives in `params.__library` (bibleFiles LIBRARY_PARAM), never in the bible, so a save /
// move / place never changes what the card sends (no Sheet re-run). One saved copy has ONE owner card.
import { v4 as uuidv4 } from 'uuid';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { newNodeSpot, type Box } from '@/lib/pipeline/placement';
import { withCharacterVersion } from '@/lib/pipeline/characterRefs';
import { BIBLE_NODE_TYPE, bibleOf, normalizeBible, withBible, type CharacterBible } from '@/lib/bible';
import { copyName } from '@/lib/bible/names';
import {
  bibleFileProblems, ownedCopy, scopeOf, withLibraryLink,
  type BibleScope, type DraftCharacter, type LibraryLink, type SavedBible, type SavedBibleSummary,
} from '@/lib/assets/bibleFiles';
import { cardLibraryRole, type SaveButton } from './libraryModel';
import { usableCanvasRect } from '../flow/useViewGlide';
import { revealCards } from '../film/links/revealCards';
import { characterNamesOf } from './characterNames';

/** Fired on window after a save / delete, so every open list refreshes. */
export const LIBRARY_CHANGED_EVENT = 'ars:characters-changed';

export interface LibraryData {
  saved: { library: SavedBibleSummary[]; project: SavedBibleSummary[]; others: (SavedBibleSummary & { projectName?: string })[] };
  drafts: DraftCharacter[];
}

async function json<T>(resp: Response): Promise<T> {
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw Object.assign(new Error((data as { error?: string }).error || `Request failed (${resp.status})`), { status: resp.status });
  return data as T;
}

/** Saved bibles split for `projectId` + every project's Character cards (read-only index). */
export async function fetchLibrary(projectId: string | null): Promise<LibraryData> {
  const [saved, index] = await Promise.all([
    fetch(`/api/bibles?projectId=${encodeURIComponent(projectId ?? '')}`).then((r) => json<LibraryData['saved']>(r)),
    fetch('/api/workspace/characters').then((r) => json<{ characters: DraftCharacter[] }>(r)),
  ]);
  return { saved: { library: saved.library ?? [], project: saved.project ?? [], others: saved.others ?? [] }, drafts: index.characters ?? [] };
}

/** History labels (SPEC2 E6: every user action = one undo step with its own label). */
export const saveLabel = (name: string, scope: BibleScope) => (scope === 'library' ? `Saved ${name} to the library` : `Saved ${name} to this project`);
export const placeLabel = (name: string) => `Placed ${name} on the canvas`;

/** Why a bible cannot be saved yet, in plain words (names of the pictures / voices that are not library files). */
export function saveProblem(bible: CharacterBible): string | null {
  const bad = bibleFileProblems(bible).map((p) => (p.startsWith('data:') || p.startsWith('blob:') ? 'an inline picture' : p));
  if (!bad.length) return null;
  return `Not saved: ${[...new Set(bad)].join(', ')} ${bad.length === 1 ? 'is' : 'are'} not in the library yet.`;
}

const announceChange = () => { if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') window.dispatchEvent(new Event(LIBRARY_CHANGED_EVENT)); };

/** R15.2 FIX F4 labels. */
export const saveNewLabel = (name: string, scope: BibleScope) => `Saved ${name} as a new character in ${scope === 'library' ? 'the library' : 'this project'}`;
export const moveLabel = (name: string, scope: BibleScope) => (scope === 'library' ? `Moved ${name} to the library` : `Moved ${name} to this project`);

type Saved = { id: string; name: string; scope: BibleScope; projectId?: string };
const errorOf = (err: unknown) => err as { status?: number; message?: string };

function cardOf(nodeId: string) {
  const store = usePipelineStore.getState();
  const card = store.nodes.find((n) => n.id === nodeId && n.type === BIBLE_NODE_TYPE);
  if (!card) throw new Error('This Character is no longer on the canvas.');
  return { store, card, bible: bibleOf(card), name: bibleOf(card).name.trim() || 'Character' };
}

function postBible(bible: CharacterBible, name: string, projectId: string | null, opts: { id?: string; scope?: BibleScope }): Promise<Saved> {
  return fetch('/api/bibles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(projectId ? { 'x-ars-project': projectId } : {}) },
    body: JSON.stringify({
      bible: ownedCopy(bible), name, ...(opts.scope ? { scope: opts.scope } : {}),
      ...(opts.scope === 'project' && projectId ? { projectId } : {}), ...(opts.id ? { id: opts.id } : {}),
    }),
  }).then((r) => json<Saved>(r));
}

/** ONE store write of the card's library link + its label (one undo step); none when the link is already that. */
function writeLink(nodeId: string, link: LibraryLink | null, label: string): boolean {
  const { nodes } = usePipelineStore.getState();
  let changed = false;
  const next = nodes.map((n) => {
    if (n.id !== nodeId) return n;
    const params = withLibraryLink(n.params ?? {}, link);
    if (params === n.params) return n;
    changed = true;
    return { ...n, params };
  });
  if (!changed) return false;
  usePipelineStore.setState({ nodes: next });
  usePipelineStore.getState().labelLastEdit(label);
  return true;
}

const ownerLink = (saved: Saved): LibraryLink => ({ savedId: saved.id, scope: saved.scope, ...(saved.scope === 'project' && saved.projectId ? { projectId: saved.projectId } : {}) });

/** Refusals that need no request (inline pictures; a project save with no open project). */
function precheck(bible: CharacterBible, scope: BibleScope | undefined, projectId: string | null) {
  const problem = saveProblem(bible);
  if (problem) throw new Error(problem);
  if (scope === 'project' && !projectId) throw new Error('Open a project first.');
}

/** A NEW saved copy of the card; the card becomes its owner (one labelled step). */
async function saveNewCopy(nodeId: string, scope: BibleScope, labelOf: (name: string, scope: BibleScope) => string): Promise<Saved> {
  const { store, bible, name } = cardOf(nodeId);
  precheck(bible, scope, store.currentProjectId);
  const saved = await postBible(bible, name, store.currentProjectId, { scope });
  writeLink(nodeId, ownerLink(saved), labelOf(name, saved.scope));
  return saved;
}

/** "Update saved copy" (owner card only): writes the card into ITS copy; never moves it. A copy deleted meanwhile → a
 *  new copy in the same place ("… (its old saved copy was deleted)"). */
export async function updateSavedCopy(nodeId: string): Promise<Saved> {
  const { store, card, bible, name } = cardOf(nodeId);
  const { role, link } = cardLibraryRole(card, store.nodes);
  if (role !== 'owner' || !link.savedId) throw new Error(`${name} is not the card that saved this character: use Save as a new character.`);
  precheck(bible, undefined, store.currentProjectId);
  try {
    const saved = await postBible(bible, name, store.currentProjectId, { id: link.savedId });
    // A card saved before the fix (link only in the bible) gets its scope written once.
    if (link.legacy || link.scope !== saved.scope || link.projectId !== saved.projectId) writeLink(nodeId, ownerLink(saved), `Updated the saved copy of ${name}`);
    return saved;
  } catch (err) {
    if (errorOf(err).status !== 404 && errorOf(err).status !== 403) throw err;
    if (errorOf(err).status === 403 && link.scope === 'project') throw err; // another project's copy: the message says so
    const scope: BibleScope = link.scope === 'project' && store.currentProjectId ? 'project' : 'library';
    return saveNewCopy(nodeId, scope, (n, sc) => `${saveLabel(n, sc)} (its old saved copy was deleted)`);
  }
}

/** "Move to the library" / "Move to this project" (owner card only): its own request + history step. */
export async function moveSavedCopy(nodeId: string, scope: BibleScope): Promise<Saved> {
  const { store, card, name } = cardOf(nodeId);
  const { role, link } = cardLibraryRole(card, store.nodes);
  if (role !== 'owner' || !link.savedId) throw new Error(`${name} has no saved copy of its own to move.`);
  const projectId = store.currentProjectId;
  if (scope === 'project' && !projectId) throw new Error('Open a project first.');
  const saved = await json<Saved>(await fetch(`/api/bibles/${encodeURIComponent(link.savedId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(projectId ? { 'x-ars-project': projectId } : {}) },
    body: JSON.stringify({ scope, ...(scope === 'project' ? { projectId } : {}) }),
  }));
  writeLink(nodeId, ownerLink(saved), moveLabel(name, saved.scope));
  announceChange();
  return saved;
}

/** "Save as a new character" (placed card / duplicate): a NEW saved copy; the one it came from is never touched. */
export async function saveAsNewCharacter(nodeId: string, scope: BibleScope): Promise<Saved> {
  const saved = await saveNewCopy(nodeId, scope, saveNewLabel);
  announceChange();
  return saved;
}

/**
 * CONTRACT (kept for old callers): save the card to `scope`. A never-saved card → a new copy; the OWNER card →
 * update of its copy (refused with a plain message when `scope` is not where the copy is: moving is explicit);
 * a placed card / duplicate → a NEW character (never overwrites the copy it came from, F4 / BRK2-04).
 */
export async function saveCharacter(nodeId: string, scope: BibleScope): Promise<{ savedId: string; name: string; scope: BibleScope }> {
  const { store, card, name } = cardOf(nodeId);
  const { role, link } = cardLibraryRole(card, store.nodes);
  let saved: Saved;
  if (role === 'owner') {
    if (link.scope && link.scope !== scope) throw new Error(link.scope === 'project' ? `${name} is saved in this project: use Move to the library.` : `${name} is saved in the library: use Move to this project.`);
    saved = await updateSavedCopy(nodeId);
  } else if (role === 'new') {
    saved = await saveNewCopy(nodeId, scope, saveLabel);
  } else {
    saved = await saveNewCopy(nodeId, scope, saveNewLabel);
  }
  announceChange();
  return { savedId: saved.id, name: saved.name, scope: saved.scope };
}

/**
 * Run one button of `saveButtons()` (the Character panel calls this; BIBLE lane). Resolves to toast words; throws an
 * Error with a plain message when refused.
 */
export async function runSaveButton(nodeId: string, button: Pick<SaveButton, 'id' | 'scope'>): Promise<{ title: string; message: string }> {
  const find = (r: { name: string }, where: string) => `${r.name} — ${where}.`;
  switch (button.id) {
    case 'save-project':
    case 'save-library': {
      const r = await saveCharacter(nodeId, button.id === 'save-project' ? 'project' : 'library');
      return { title: r.scope === 'library' ? 'Saved to shared characters' : 'Saved to this project', message: find(r, `find it in Explorer › Characters › ${r.scope === 'library' ? 'Shared characters' : 'Saved in this project'}`) };
    }
    case 'update': {
      const r = await updateSavedCopy(nodeId);
      announceChange();
      return { title: 'Saved copy updated', message: find(r, r.scope === 'library' ? 'the library copy has this card’s changes' : 'the copy in this project has this card’s changes') };
    }
    case 'move-library':
    case 'move-project': {
      const r = await moveSavedCopy(nodeId, button.id === 'move-library' ? 'library' : 'project');
      return { title: r.scope === 'library' ? 'Moved to shared characters' : 'Moved to this project', message: find(r, `now in Explorer › Characters › ${r.scope === 'library' ? 'Shared characters' : 'Saved in this project'}`) };
    }
    case 'save-new': {
      const r = await saveAsNewCharacter(nodeId, button.scope ?? 'library');
      return { title: 'Saved as a new character', message: find(r, `a copy of its own in ${r.scope === 'library' ? 'the library' : 'this project'}`) };
    }
  }
}

/** Delete a saved copy (its pictures stay in the library). */
export async function deleteSavedCharacter(savedId: string): Promise<void> {
  await json(await fetch(`/api/bibles/${encodeURIComponent(savedId)}`, { method: 'DELETE' }));
  announceChange();
}

/** A free spot in the visible canvas (inspector and film dock excluded), like Add node without a selection. */
export function visibleSpot(size: { w: number; h: number }): { x: number; y: number } {
  const root = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('[aria-roledescription="canvas"]') : null;
  const { viewport } = usePipelineStore.getState();
  if (!root) return newNodeSpot({ taken: [], size, view: null, anchor: null });
  const canvas = root.getBoundingClientRect();
  const toScene = (sx: number, sy: number) => ({ x: (sx - canvas.left - viewport.x) / viewport.zoom, y: (sy - canvas.top - viewport.y) / viewport.zoom });
  const usable = usableCanvasRect(root);
  const a = toScene(usable.left, usable.top);
  const b = toScene(usable.right, usable.bottom);
  const taken: Box[] = [...root.querySelectorAll<HTMLElement>('[data-node][data-node-id]')].map((el) => {
    const r = el.getBoundingClientRect();
    const p = toScene(r.left, r.top);
    return { x: p.x, y: p.y, w: r.width / viewport.zoom, h: r.height / viewport.zoom };
  });
  return newNodeSpot({ taken, size, view: { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }, anchor: null });
}

/**
 * Pure: a new Character card holding `bible` at `at` (same shape as store addNode + its Character version).
 * The name is made distinct from `names` ("Mara 2" when a Mara is already on the canvas). R15.2 FIX F4: the card holds
 * the bible as its OWN copy (`ownedCopy`: wired pictures kept as its own refs, no saved id in the bible) and, when it
 * came from a saved copy, the link `placedFrom` (never the owner link: it can never overwrite that file).
 */
export function characterCardFor(bible: CharacterBible, at: { x: number; y: number }, names: readonly string[], slot: number, newId: () => string = uuidv4, from?: { savedId: string; scope?: BibleScope }): PipelineNode {
  const def = PIPELINE_NODE_DEFS[BIBLE_NODE_TYPE];
  const name = copyName(bible.name, names);
  const params = from ? withLibraryLink(defaultParams(def), { placedFrom: from.savedId, ...(from.scope ? { placedScope: from.scope } : {}) }) : defaultParams(def);
  const base: PipelineNode = {
    id: newId(), type: BIBLE_NODE_TYPE, stage: def.stage, title: def.title, slot,
    params, status: 'idle', variants: [],
    ...(def.defaultWidth ? { width: def.defaultWidth } : {}),
    ...(def.defaultHeight ? { height: def.defaultHeight } : {}),
    inLane: false, x: Math.round(at.x), y: Math.round(at.y),
  };
  const placed = withBible(base, normalizeBible({ ...ownedCopy(bible), name }));
  return withCharacterVersion(placed, newId);
}

/** Put `bible` on the canvas as a new Character: ONE store write + its label (one undo step), selected + revealed. */
export function placeBible(bible: CharacterBible, at?: { x: number; y: number }, from?: { savedId: string; scope?: BibleScope }): string {
  const store = usePipelineStore.getState();
  const def = PIPELINE_NODE_DEFS[BIBLE_NODE_TYPE];
  const spot = at ?? visibleSpot({ w: def.defaultWidth ?? 292, h: def.defaultHeight ?? 240 });
  const siblings = store.nodes.filter((n) => n.stage === def.stage).length;
  const node = characterCardFor(bible, spot, characterNamesOf(store.nodes), siblings, uuidv4, from);
  usePipelineStore.setState({ nodes: [...store.nodes, node], selectedId: node.id });
  usePipelineStore.getState().labelLastEdit(placeLabel(bibleOf(node).name || 'a character'));
  if (typeof document !== 'undefined') revealCards([node.id], node.id);
  return node.id;
}

/** CONTRACT: place a saved Character (this owner's file) on the canvas as a COPY placed from it. Resolves to the new card id. */
export async function placeCharacter(savedId: string, at?: { x: number; y: number }): Promise<string> {
  const saved = await json<SavedBible>(await fetch(`/api/bibles/${encodeURIComponent(savedId)}`));
  const where = scopeOf(saved);
  return placeBible({ ...saved.bible, name: saved.bible.name || saved.name }, at, { savedId: saved.id, scope: where.scope });
}

/** Place a COPY of another project's Character card (read-only there; refused while it has inline pictures). */
export async function placeFromProject(projectId: string, nodeId: string, at?: { x: number; y: number }): Promise<string> {
  const q = `projectId=${encodeURIComponent(projectId)}&nodeId=${encodeURIComponent(nodeId)}`;
  const { bible } = await json<{ bible: CharacterBible }>(await fetch(`/api/workspace/characters?${q}`));
  return placeBible(bible, at);
}
