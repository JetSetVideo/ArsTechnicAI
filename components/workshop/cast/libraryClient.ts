// R15.2 lane LIBRARY (CH-12) — the workshop side of the Character library: save a Character card to this project or
// to the app-wide library (/api/bibles), list what is saved + the Character cards of every project
// (/api/workspace/characters), and place a saved / other-project Character on the canvas.
// Store writes (SPEC2 E6): ONE synchronous write each, labelled right after it → one undo step with its own label.
import { v4 as uuidv4 } from 'uuid';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { newNodeSpot, type Box } from '@/lib/pipeline/placement';
import { withCharacterVersion } from '@/lib/pipeline/characterRefs';
import { BIBLE_NODE_TYPE, bibleOf, normalizeBible, withBible, type CharacterBible } from '@/lib/bible';
import { copyName } from '@/lib/bible/names';
import { bibleFileProblems, type BibleScope, type DraftCharacter, type SavedBible, type SavedBibleSummary } from '@/lib/assets/bibleFiles';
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

/**
 * Save the Character card `nodeId` to this project or to the app-wide library. A card already linked to a saved copy
 * (`bible.savedId`) UPDATES that copy (and moves it to `scope`). The card gets the link in ONE labelled undo step
 * (none when it already had it). Throws an Error with a plain message when refused.
 */
export async function saveCharacter(nodeId: string, scope: BibleScope): Promise<{ savedId: string; name: string; scope: BibleScope }> {
  const store = usePipelineStore.getState();
  const card = store.nodes.find((n) => n.id === nodeId && n.type === BIBLE_NODE_TYPE);
  if (!card) throw new Error('This Character is no longer on the canvas.');
  const bible = bibleOf(card);
  const problem = saveProblem(bible);
  if (problem) throw new Error(problem);
  const projectId = store.currentProjectId;
  if (scope === 'project' && !projectId) throw new Error('Open a project first.');
  const name = bible.name.trim() || 'Character';
  const post = (id?: string) => fetch('/api/bibles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(projectId ? { 'x-ars-project': projectId } : {}) },
    body: JSON.stringify({ bible, name, scope, ...(scope === 'project' ? { projectId } : {}), ...(id ? { id } : {}) }),
  }).then((r) => json<{ id: string; name: string; scope: BibleScope }>(r));
  let saved: { id: string; name: string; scope: BibleScope };
  try {
    saved = await post(bible.savedId);
  } catch (err) {
    // A link to a copy this user cannot write (someone else's) → a new copy of their own.
    if ((err as { status?: number }).status !== 403 || !bible.savedId) throw err;
    saved = await post();
  }
  if (bible.savedId !== saved.id) {
    usePipelineStore.getState().bibleEdit(nodeId, saveLabel(name, scope), (b) => (b.savedId === saved.id ? b : { ...b, savedId: saved.id }));
  }
  announceChange();
  return { savedId: saved.id, name: saved.name, scope };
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
 * The name is made distinct from `names` (\"Mara 2\" when a Mara is already on the canvas).
 */
export function characterCardFor(bible: CharacterBible, at: { x: number; y: number }, names: readonly string[], slot: number, newId: () => string = uuidv4): PipelineNode {
  const def = PIPELINE_NODE_DEFS[BIBLE_NODE_TYPE];
  const name = copyName(bible.name, names);
  const base: PipelineNode = {
    id: newId(), type: BIBLE_NODE_TYPE, stage: def.stage, title: def.title, slot,
    params: defaultParams(def), status: 'idle', variants: [],
    ...(def.defaultWidth ? { width: def.defaultWidth } : {}),
    ...(def.defaultHeight ? { height: def.defaultHeight } : {}),
    inLane: false, x: Math.round(at.x), y: Math.round(at.y),
  };
  const placed = withBible(base, normalizeBible({ ...bible, name }));
  return withCharacterVersion(placed, newId);
}

/** Put `bible` on the canvas as a new Character: ONE store write + its label (one undo step), selected + revealed. */
export function placeBible(bible: CharacterBible, at?: { x: number; y: number }): string {
  const store = usePipelineStore.getState();
  const def = PIPELINE_NODE_DEFS[BIBLE_NODE_TYPE];
  const spot = at ?? visibleSpot({ w: def.defaultWidth ?? 292, h: def.defaultHeight ?? 240 });
  const siblings = store.nodes.filter((n) => n.stage === def.stage).length;
  const node = characterCardFor(bible, spot, characterNamesOf(store.nodes), siblings);
  usePipelineStore.setState({ nodes: [...store.nodes, node], selectedId: node.id });
  usePipelineStore.getState().labelLastEdit(placeLabel(bibleOf(node).name || 'a character'));
  if (typeof document !== 'undefined') revealCards([node.id], node.id);
  return node.id;
}

/** CONTRACT: place a saved Character (this owner's file) on the canvas, linked to it. Resolves to the new card id. */
export async function placeCharacter(savedId: string, at?: { x: number; y: number }): Promise<string> {
  const saved = await json<SavedBible>(await fetch(`/api/bibles/${encodeURIComponent(savedId)}`));
  return placeBible({ ...saved.bible, name: saved.bible.name || saved.name, savedId: saved.id }, at);
}

/** Place a COPY of another project's Character card (read-only there; refused while it has inline pictures). */
export async function placeFromProject(projectId: string, nodeId: string, at?: { x: number; y: number }): Promise<string> {
  const q = `projectId=${encodeURIComponent(projectId)}&nodeId=${encodeURIComponent(nodeId)}`;
  const { bible } = await json<{ bible: CharacterBible }>(await fetch(`/api/workspace/characters?${q}`));
  return placeBible(bible, at);
}
