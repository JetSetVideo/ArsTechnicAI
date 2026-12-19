// R15.2 lane LIBRARY (CH-12, CH-13) — pure model of the Explorer "Characters" section: ONE list, 4 groups.
//   On this canvas · Saved in this project · Library (app-wide) · Other projects (read-only; folded when long, so the
//   Library stays reachable at 1280×720 — R15.2 FIX ADV2-18).
// R15.2 FIX F4: one saved copy, one OWNER card (`cardLibraryRole`); `saveButtons(node, nodes, ctx)` = the exact Save
// buttons of the Character panel (BIBLE lane renders them, libraryClient `runSaveButton` runs them).
// No React, no store, no fetch: tests feed it the canvas cards + the two API answers.
import type { PipelineNode } from '@/types/pipeline';
import { BIBLE_NODE_TYPE, bibleOf } from '@/lib/bible';
import { cardName, shortCardId } from '@/lib/pipeline/nodeDisplay';
import { libraryLinkOf, type BibleScope, type DraftCharacter, type LibraryLink, type SavedBibleSummary } from '@/lib/assets/bibleFiles';
import { characterRows, type CharacterRow } from './castListModel';

export type LibraryGroupId = 'canvas' | 'project' | 'others' | 'library';

/** Group titles (plain words, in this order). */
export const GROUP_TITLES: Readonly<Record<LibraryGroupId, string>> = {
  canvas: 'On this canvas',
  project: 'Saved in this project',
  others: 'Other projects',
  library: 'Shared characters',
};
/** R15.2 FIX ADV2-18: the Library comes before the (long, read-only) Other projects list. */
export const GROUP_ORDER: readonly LibraryGroupId[] = ['canvas', 'project', 'library', 'others'];
/** Rows shown before "Show all N" in a saved group. */
export const ROW_CAP = 5;
/** A group open when the list first shows: Other projects only when short (it lists every other project's cards). */
export const groupOpenByDefault = (gid: LibraryGroupId, rows: number) => gid !== 'others' || rows <= 3;

/** A canvas row: the CAST row + its short id (CH-13) + where its saved copy is. `label` = the name as shown (never
 *  cut so two rows read the same, ADV2-18); `mark` = the small chip ("saved" on the owner card, "copy" on a placed one). */
export interface CanvasCharacterRow extends CharacterRow { shortId: string; label: string; savedId?: string; where?: string; mark?: 'saved' | 'copy' }

/** How a saved / other-project row is placed: from a saved file, or copied from another project's card. */
export type PlaceSource = { kind: 'saved'; savedId: string } | { kind: 'draft'; projectId: string; nodeId: string };

export interface SavedCharacterRow {
  key: string;
  name: string;
  /** The name as shown: tail kept, made distinct within its group. */
  label: string;
  avatar?: string;
  /** Plain words under the name (the group title says the rest): "In Holiday", "Used in Holiday, Reel"… */
  where: string;
  refs: number;
  /** Null = cannot be placed (the reason is in `blocked`). */
  place: PlaceSource | null;
  blocked?: string;
  /** On this canvas: the card that saved it, or a card placed from it. */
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

/** Projects (names, this one excluded) whose saved draft has a card saved as / placed from `savedId`. */
function usedIn(savedId: string, drafts: readonly DraftCharacter[], projectId: string | null): string[] {
  const names: string[] = [];
  for (const d of drafts) {
    if ((d.savedId === savedId || d.placedFrom === savedId) && d.projectId !== projectId && !names.includes(d.projectName)) names.push(d.projectName);
  }
  return names;
}

// ── Names that never read the same (R15.2 FIX ADV2-18) ──────────────────────────────────────────────────────────
/** Characters a row name may show (2 lines of the Explorer at 12 px). */
export const NAME_SHOWN = 30;
/** A long name cut in the MIDDLE so its end stays ("Louis R. Pelletier 2" keeps the " 2"). */
export function fitName(name: string, max = NAME_SHOWN): string {
  const chars = [...name];
  if (chars.length <= max) return name;
  const tail = Math.max(6, Math.floor((max - 1) * 0.4));
  const head = max - 1 - tail;
  return `${chars.slice(0, head).join('').trimEnd()}…${chars.slice(-tail).join('').trimStart()}`;
}
/**
 * Shown labels for one group: `fitName` of each, the FULL name when two different names would show the same text,
 * and `extra(i)` (e.g. the save date) appended when the names themselves are equal.
 */
export function distinctLabels(names: readonly string[], extra?: (i: number) => string | undefined): string[] {
  const shown = names.map((n) => fitName(n || UNNAMED_LABEL));
  const byShown = new Map<string, number[]>();
  shown.forEach((t, i) => byShown.set(t.toLocaleLowerCase(), [...(byShown.get(t.toLocaleLowerCase()) ?? []), i]));
  for (const idx of byShown.values()) {
    if (idx.length < 2) continue;
    for (const i of idx) {
      const sameName = idx.some((j) => j !== i && (names[j] || '').toLocaleLowerCase() === (names[i] || '').toLocaleLowerCase());
      shown[i] = names[i] || UNNAMED_LABEL;
      const more = sameName ? extra?.(i) : undefined;
      if (more) shown[i] = `${shown[i]} · ${more}`;
    }
  }
  return shown;
}
const UNNAMED_LABEL = 'Unnamed character';
/** "saved 14 Dec, 10:03" (local time) — tells two saved copies with one name apart. */
export const savedWhen = (savedAt: number) => (savedAt > 0
  ? `saved ${new Date(savedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
  : undefined);

// ── One saved copy, one owner card (R15.2 FIX F4) ───────────────────────────────────────────────────────────────
type CardLike = Pick<PipelineNode, 'id' | 'type' | 'params'> & Partial<PipelineNode>;
/** 'new' = never saved · 'owner' = the card that saved its copy · 'placed' = placed from a saved copy ·
 *  'copy' = a duplicate of the owner card (same link, not the first on the canvas): it never overwrites the file. */
export type CardLibraryRole = 'new' | 'owner' | 'placed' | 'copy';

export const linkOfCard = (node: CardLike): LibraryLink => libraryLinkOf(node.params, bibleOf(node as PipelineNode).savedId);

export function cardLibraryRole(node: CardLike, nodes: readonly CardLike[]): { role: CardLibraryRole; link: LibraryLink } {
  const link = linkOfCard(node);
  if (link.savedId) {
    const first = nodes.find((n) => n.type === BIBLE_NODE_TYPE && linkOfCard(n).savedId === link.savedId);
    return { role: first && first.id !== node.id ? 'copy' : 'owner', link };
  }
  if (link.placedFrom) return { role: 'placed', link };
  return { role: 'new', link };
}

export type SaveButtonId = 'save-project' | 'save-library' | 'update' | 'move-library' | 'move-project' | 'save-new';
export interface SaveButton {
  id: SaveButtonId;
  label: string;
  /** Tooltip: what the button does, where it lands. */
  title: string;
  /** Where the copy goes (save / save-new / move). */
  scope?: BibleScope;
  /** Set = shown aria-disabled with this reason as its tooltip. */
  disabled?: string;
}
export interface SaveBarModel { role: CardLibraryRole; /** One plain line above the buttons ('' = none). */ note: string; buttons: SaveButton[] }

export interface SaveContext {
  /** The open project (null on a canvas with no saved project). */
  projectId: string | null;
  /** Where saved copies are, when the list has loaded (id → scope); used for cards saved before the fix. */
  savedScope?: (savedId: string) => { scope: BibleScope; projectId?: string } | undefined;
  /** Name of a saved copy (for the placed note). */
  savedName?: (savedId: string) => string | undefined;
}

const whereWords = (scope: BibleScope) => (scope === 'library' ? 'the library' : 'this project');

/**
 * THE Save buttons of a Character card (F4). Only the owner card updates its copy; a placed card / a duplicate saves a
 * NEW character; scope changes are explicit Move actions. Labels are final UI words.
 */
export function saveButtons(node: CardLike, nodes: readonly CardLike[], ctx: SaveContext): SaveBarModel {
  const { role, link } = cardLibraryRole(node, nodes);
  const noProject = ctx.projectId ? undefined : 'Open a saved project first';
  if (role === 'new') {
    return {
      role, note: '',
      buttons: [
        { id: 'save-project', label: 'Save to this project', scope: 'project', title: 'Keep this character in this project (Explorer › Characters › Saved in this project)', ...(noProject ? { disabled: noProject } : {}) },
        { id: 'save-library', label: 'Save to the library', scope: 'library', title: 'Keep this character for every project (Explorer › Characters › Library)' },
      ],
    };
  }
  if (role === 'owner') {
    const where = link.scope ? { scope: link.scope, projectId: link.projectId } : ctx.savedScope?.(link.savedId!);
    const elsewhere = where?.scope === 'project' && where.projectId !== ctx.projectId;
    const note = !where ? 'Saved' : where.scope === 'library' ? 'Saved in the library' : elsewhere ? 'Saved in another project' : 'Saved in this project';
    const update: SaveButton = {
      id: 'update', label: 'Update saved copy',
      title: elsewhere ? 'This copy is saved in another project: open that project to update it' : `Write this card’s changes into its saved copy${where ? ` in ${where.scope === 'library' ? 'the library' : 'this project'}` : ''}`,
      ...(elsewhere ? { disabled: 'This copy is saved in another project: open that project to update it' } : {}),
    };
    const buttons: SaveButton[] = [update];
    if (where?.scope === 'project' && !elsewhere) buttons.push({ id: 'move-library', label: 'Move to the library', scope: 'library', title: 'Move the saved copy to the library: every project can place it' });
    if (where?.scope === 'library') buttons.push({ id: 'move-project', label: 'Move to this project', scope: 'project', title: 'Move the saved copy out of the library into this project', ...(noProject ? { disabled: noProject } : {}) });
    if (elsewhere) buttons.push(saveNew('project', noProject));
    return { role, note, buttons };
  }
  // placed / copy: a NEW saved character; the copy it came from is never overwritten.
  const from = link.placedFrom ?? link.savedId!;
  const fromName = ctx.savedName?.(from);
  const scope: BibleScope = role === 'placed'
    ? (link.placedScope === 'project' && ctx.projectId ? 'project' : 'library')
    : (link.scope === 'project' && ctx.projectId ? 'project' : 'library');
  const note = role === 'placed'
    ? `Placed from ${fromName ? `saved “${fromName}”` : 'a saved character'} — changes stay on this card`
    : `Copy of a saved card${fromName ? ` (“${fromName}”)` : ''} — changes stay on this card`;
  return { role, note, buttons: [saveNew(scope, scope === 'project' ? noProject : undefined)] };
}

function saveNew(scope: BibleScope, disabled?: string): SaveButton {
  return {
    id: 'save-new', label: 'Save as a new character', scope,
    title: `Keep this card as its own saved character in ${whereWords(scope)}. The saved copy it came from stays as it is.`,
    ...(disabled ? { disabled } : {}),
  };
}

/** The 4 groups (counts = lengths). Canvas rows keep canvas order; saved rows are newest first (API order). */
export function libraryGroups({ nodes, ids: allIds, projectId, saved, drafts }: LibraryInput): LibraryGroups {
  const ids = allIds ?? nodes.map((n) => n.id);
  const cards = nodes.filter((n) => n.type === BIBLE_NODE_TYPE);
  const savedOnCanvas = new Set<string>();
  const allSaved = saved ? [...saved.project, ...saved.library, ...saved.others] : [];
  const savedById = new Map(allSaved.map((s) => [s.id, s]));
  const rows = characterRows(cards);
  const canvasLabels = distinctLabels(rows.map((r) => r.name));
  const canvas: CanvasCharacterRow[] = rows.map((row, i) => {
    const node = cards.find((n) => n.id === row.id)!;
    const { role, link } = cardLibraryRole(node, cards);
    const base = { ...row, name: row.name || '', label: canvasLabels[i], shortId: shortCardId(row.id, ids) };
    if (role === 'owner') {
      const copy = savedById.get(link.savedId!);
      if (!copy) return base; // a link to a copy that is gone (or not loaded yet): nothing to say
      savedOnCanvas.add(copy.id);
      const where = copy.scope === 'project' && copy.projectId === projectId ? 'Saved in this project' : copy.scope === 'project' ? 'Saved in another project' : 'Saved in the library';
      return { ...base, savedId: copy.id, where, mark: 'saved' as const };
    }
    if (role === 'placed' || role === 'copy') {
      const from = link.placedFrom ?? link.savedId!;
      const copy = savedById.get(from);
      if (copy) savedOnCanvas.add(copy.id);
      return { ...base, where: copy ? `Copy of saved “${copy.name}”` : 'Copy of a saved character', mark: 'copy' as const };
    }
    return base;
  });
  const d = drafts ?? [];
  const savedRows = (list0: (SavedBibleSummary & { projectName?: string })[], whereOf: (s: SavedBibleSummary & { projectName?: string }, here: boolean) => string): SavedCharacterRow[] => {
    const labels = distinctLabels(list0.map((s) => s.name), (i) => savedWhen(list0[i].savedAt));
    return list0.map((s, i) => {
      const here = savedOnCanvas.has(s.id);
      return {
        key: `saved:${s.id}`, name: s.name, label: labels[i], ...(s.hero ? { avatar: s.hero } : {}), where: whereOf(s, here), refs: s.refs,
        place: { kind: 'saved', savedId: s.id }, onCanvas: here,
      };
    });
  };
  const project = savedRows(saved?.project ?? [], (s, here) => {
    const used = usedIn(s.id, d, projectId);
    const first = here ? 'On this canvas' : 'Saved here';
    return used.length ? `${first} · also used in ${list(used)}` : first;
  });
  const library = savedRows(saved?.library ?? [], (s, here) => {
    // ADV2-12: a copy on this canvas IS used in this project (never "not used" next to "on this canvas").
    const used = [...(here ? ['this project'] : []), ...usedIn(s.id, d, projectId)];
    return used.length ? `Used in ${list(used)}` : 'Not used in a project yet';
  });
  // Other projects: their saved copies, then their canvas cards (read-only) that are not those saved copies.
  const othersSaved = savedRows(saved?.others ?? [], (s) => `Saved in ${s.projectName ?? 'another project'}`);
  const shownSaved = new Set(allSaved.map((s) => s.id));
  const draftRows: DraftCharacter[] = [];
  for (const c of d) {
    if (c.projectId === projectId) continue;
    if (c.savedId && shownSaved.has(c.savedId)) continue;
    // An empty card (no name, no picture) is nothing to place: old projects hold many of them.
    if (!c.name && c.refs === 0) continue;
    draftRows.push(c);
  }
  const draftLabels = distinctLabels(draftRows.map((c) => c.name), (i) => `in ${draftRows[i].projectName}`);
  const others: SavedCharacterRow[] = [...othersSaved, ...draftRows.map((c, i): SavedCharacterRow => ({
    key: `draft:${c.projectId}:${c.nodeId}`, name: c.name, label: draftLabels[i], ...(c.hero ? { avatar: c.hero } : {}), where: `In ${c.projectName}`, refs: c.refs,
    place: c.placeable ? { kind: 'draft', projectId: c.projectId, nodeId: c.nodeId } : null,
    ...(c.placeable ? {} : { blocked: `Open ${c.projectName} first: some of ${c.name || 'this character'}’s pictures are not in the library yet` }),
    onCanvas: false,
  }))];
  return { canvas, project, others, library };
}

/** Total rows (the section count). */
export const groupsTotal = (g: LibraryGroups) => g.canvas.length + g.project.length + g.others.length + g.library.length;

/** Label of a card in rows/aria (CH-13): "Mara · #EBE7". */
export const rowLabel = (name: string, shortId: string) => `${name || 'Unnamed character'} · ${shortId}`;

/** The canvas name for a card (CARD2's cardName), re-exported so the list and the card can never disagree. */
export { cardName };
