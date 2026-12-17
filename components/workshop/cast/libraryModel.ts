// R15.2 lane LIBRARY (CH-12, CH-13) — pure model of the Explorer "Characters" section: ONE list, 4 groups.
//   On this canvas · Saved in this project · Other projects (read-only) · Library (app-wide).
// No React, no store, no fetch: tests feed it the canvas cards + the two API answers.
import type { PipelineNode } from '@/types/pipeline';
import { BIBLE_NODE_TYPE, bibleOf } from '@/lib/bible';
import { cardName, shortCardId } from '@/lib/pipeline/nodeDisplay';
import type { DraftCharacter, SavedBibleSummary } from '@/lib/assets/bibleFiles';
import { characterRows, type CharacterRow } from './castListModel';

export type LibraryGroupId = 'canvas' | 'project' | 'others' | 'library';

/** Group titles (plain words, in this order). */
export const GROUP_TITLES: Readonly<Record<LibraryGroupId, string>> = {
  canvas: 'On this canvas',
  project: 'Saved in this project',
  others: 'Other projects',
  library: 'Library',
};
export const GROUP_ORDER: readonly LibraryGroupId[] = ['canvas', 'project', 'others', 'library'];

/** A canvas row: the CAST row + its short id (CH-13) + where its saved copy is. */
export interface CanvasCharacterRow extends CharacterRow { shortId: string; savedId?: string; where?: string }

/** How a saved / other-project row is placed: from a saved file, or copied from another project's card. */
export type PlaceSource = { kind: 'saved'; savedId: string } | { kind: 'draft'; projectId: string; nodeId: string };

export interface SavedCharacterRow {
  key: string;
  name: string;
  avatar?: string;
  /** Plain words under the name (the group title says the rest): "In Holiday", "Used in Holiday, Reel"… */
  where: string;
  refs: number;
  /** Null = cannot be placed (the reason is in `blocked`). */
  place: PlaceSource | null;
  blocked?: string;
  /** Already linked on this canvas (a card carries this saved id). */
  onCanvas: boolean;
}

export interface LibraryGroups {
  canvas: CanvasCharacterRow[];
  project: SavedCharacterRow[];
  others: SavedCharacterRow[];
  library: SavedCharacterRow[];
}

export interface LibraryInput {
  /** The canvas cards (only Characters are read). */
  nodes: readonly PipelineNode[];
  /** Every card id on the canvas, for unique short ids (default: the ids of `nodes`). */
  ids?: readonly string[];
  projectId: string | null;
  saved: { library: SavedBibleSummary[]; project: SavedBibleSummary[]; others: (SavedBibleSummary & { projectName?: string })[] } | null;
  drafts: DraftCharacter[] | null;
}

const list = (names: string[], max = 2) => (names.length <= max ? names.join(', ') : `${names.slice(0, max).join(', ')} and ${names.length - max} more`);

/** Projects (names, this one excluded) whose saved draft has a card linked to `savedId`. */
function usedIn(savedId: string, drafts: readonly DraftCharacter[], projectId: string | null): string[] {
  const names: string[] = [];
  for (const d of drafts) if (d.savedId === savedId && d.projectId !== projectId && !names.includes(d.projectName)) names.push(d.projectName);
  return names;
}

/** The 4 groups (counts = lengths). Canvas rows keep canvas order; saved rows are newest first (API order). */
export function libraryGroups({ nodes, ids: allIds, projectId, saved, drafts }: LibraryInput): LibraryGroups {
  const ids = allIds ?? nodes.map((n) => n.id);
  const cards = nodes.filter((n) => n.type === BIBLE_NODE_TYPE);
  const savedOnCanvas = new Map<string, string>();
  const allSaved = saved ? [...saved.project, ...saved.library, ...saved.others] : [];
  const savedById = new Map(allSaved.map((s) => [s.id, s]));
  const canvas: CanvasCharacterRow[] = characterRows(cards).map((row) => {
    const node = cards.find((n) => n.id === row.id)!;
    const savedId = bibleOf(node).savedId;
    const copy = savedId ? savedById.get(savedId) : undefined;
    if (savedId) savedOnCanvas.set(savedId, row.id);
    const where = copy ? (copy.scope === 'project' && copy.projectId === projectId ? 'Saved in this project' : copy.scope === 'project' ? 'Saved in another project' : 'Saved in the library') : undefined;
    return { ...row, name: row.name || '', shortId: shortCardId(row.id, ids), ...(savedId && copy ? { savedId } : {}), ...(where ? { where } : {}) };
  });
  const d = drafts ?? [];
  const savedRow = (s: SavedBibleSummary & { projectName?: string }, where: string): SavedCharacterRow => ({
    key: `saved:${s.id}`, name: s.name, ...(s.hero ? { avatar: s.hero } : {}), where, refs: s.refs,
    place: { kind: 'saved', savedId: s.id }, onCanvas: savedOnCanvas.has(s.id),
  });
  const project = (saved?.project ?? []).map((s) => {
    const used = usedIn(s.id, d, projectId);
    return savedRow(s, used.length ? `Also used in ${list(used)}` : 'Saved here');
  });
  const library = (saved?.library ?? []).map((s) => {
    const used = usedIn(s.id, d, projectId);
    return savedRow(s, used.length ? `Used in ${list(used)}` : 'Not used in a project yet');
  });
  // Other projects: their saved copies, then their canvas cards (read-only) that are not those saved copies.
  const others: SavedCharacterRow[] = (saved?.others ?? []).map((s) => savedRow(s, `Saved in ${s.projectName ?? 'another project'}`));
  const shownSaved = new Set(allSaved.map((s) => s.id));
  for (const c of d) {
    if (c.projectId === projectId) continue;
    if (c.savedId && shownSaved.has(c.savedId)) continue;
    // An empty card (no name, no picture) is nothing to place: old projects hold many of them.
    if (!c.name && c.refs === 0) continue;
    others.push({
      key: `draft:${c.projectId}:${c.nodeId}`, name: c.name, ...(c.hero ? { avatar: c.hero } : {}), where: `In ${c.projectName}`, refs: c.refs,
      place: c.placeable ? { kind: 'draft', projectId: c.projectId, nodeId: c.nodeId } : null,
      ...(c.placeable ? {} : { blocked: `Open ${c.projectName} first: some of ${c.name || 'this character'}’s pictures are not in the library yet` }),
      onCanvas: false,
    });
  }
  return { canvas, project, others, library };
}

/** Total rows (the section count). */
export const groupsTotal = (g: LibraryGroups) => g.canvas.length + g.project.length + g.others.length + g.library.length;

/** Label of a card in rows/aria (CH-13): "Mara · #EBE7". */
export const rowLabel = (name: string, shortId: string) => `${name || 'Unnamed character'} · ${shortId}`;

/** The canvas name for a card (CARD2's cardName), re-exported so the list and the card can never disagree. */
export { cardName };
