// R13 lane WIRING — the one "send to film" path behind F, the selection bar, the group tools and the drop on a
// Film card. Store writes go through `addToFilm` (one undo step, label "Added N clips to <Film>"); this module only
// picks the sources, the target and tells the canvas live region what happened.
import { usePipelineStore, nodePosition } from '@/stores/pipelineStore';
import { FILM_TYPE, type FilmSource } from '@/lib/film/model';
import { filmLayoutOf } from '@/lib/film/layout';
import { readingOrder } from '@/lib/film/groupAssets';
import { chainOf, groupInfo, groupMembers } from '@/lib/pipeline/groupTree';
import type { PipelineNode } from '@/types/pipeline';
import { announce } from '../../flow/canvasAnnouncer';
import { revealCards } from './revealCards';

/** What the canvas has selected right now (published by useFilmShortcuts on every render). */
export interface FilmSelection {
  ids: readonly string[];
  groupId: string | null;
}

let liveSelection: FilmSelection = { ids: [], groupId: null };
/** The Film the last send went to (⇧F jumps to it). */
let lastFilmSent: string | null = null;

export function publishFilmSelection(selection: FilmSelection): void {
  liveSelection = selection;
}

export interface FilmRequest {
  sources: FilmSource[];
  /** A Film card that is part of the selection is the target. */
  filmId?: string;
}

/** Where a source sits for reading order: a group by its plate's top-left corner, a card by its position. */
function sourcePos(nodes: readonly PipelineNode[], source: FilmSource): { x: number; y: number } {
  if (source.kind === 'node') return nodePosition(nodes.find((n) => n.id === source.id)!);
  const frame = groupInfo(nodes, source.id)?.frame;
  if (frame) return { x: frame.x, y: frame.y };
  const members = groupMembers(nodes, source.id).map(nodePosition);
  return { x: Math.min(...members.map((p) => p.x)), y: Math.min(...members.map((p) => p.y)) };
}

/**
 * Picked cards → sources (DF6 "groups stay groups"): a card whose OUTERMOST group is wholly picked joins that group's
 * link — one live block — instead of its own card block; cards outside any wholly picked group stay card sources.
 * Groups that hold a Film card are never linked (a Film cannot play itself); their inner groups still can.
 */
export function pickedSources(nodes: readonly PipelineNode[], picked: readonly PipelineNode[]): FilmSource[] {
  const pickedIds = new Set(picked.map((n) => n.id));
  const covered = new Map<string, boolean>();
  const wholly = (groupId: string) => {
    if (!covered.has(groupId)) {
      const members = groupMembers(nodes, groupId);
      covered.set(groupId, members.every((m) => pickedIds.has(m.id) && m.type !== FILM_TYPE));
    }
    return covered.get(groupId)!;
  };
  const seen = new Set<string>();
  const sources: FilmSource[] = [];
  for (const node of picked) {
    const group = chainOf(node).find((g) => wholly(g.id));
    const source: FilmSource = group ? { kind: 'group', id: group.id } : { kind: 'node', id: node.id };
    const key = `${source.kind}:${source.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push(source);
  }
  return readingOrder(sources.map((source) => ({ source, pos: sourcePos(nodes, source) }))).map(({ source }) => source);
}

/**
 * Selection → film sources: the selected group as one block, else the picked cards in canvas reading order
 * (rows, then left to right), wholly picked groups as group links. A picked Film card is the target, never a source.
 */
export function filmRequestOf(nodes: readonly PipelineNode[], selection: FilmSelection): FilmRequest {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const picked = selection.ids.map((id) => byId.get(id)).filter((n): n is PipelineNode => !!n);
  const film = picked.find((n) => n.type === FILM_TYPE);
  if (selection.groupId) return { sources: [{ kind: 'group', id: selection.groupId }], filmId: film?.id };
  return { sources: pickedSources(nodes, picked.filter((n) => n.type !== FILM_TYPE)), filmId: film?.id };
}

function clipCount(filmId: string): number {
  const { nodes, edges } = usePipelineStore.getState();
  const film = nodes.find((n) => n.id === filmId);
  return film ? filmLayoutOf(film, nodes, edges, nodePosition).clips.length : 0;
}

/**
 * Add sources to the target Film (store rule: given > selected Film > last used > the only one > a new one) and
 * announce it. Returns the Film id, or null when nothing could be added (the store toasts why).
 */
export function sendToFilm(request: FilmRequest, opts: { index?: number } = {}): string | null {
  if (request.sources.length === 0) {
    announce('Pick cards or a group first, then press F to add them to the film');
    return null;
  }
  const store = usePipelineStore.getState();
  const before = new Map(store.nodes.filter((n) => n.type === FILM_TYPE).map((n) => [n.id, clipCount(n.id)]));
  const result = store.addToFilm(request.sources, { filmId: request.filmId, index: opts.index });
  if (!result) return null;
  lastFilmSent = result.filmId;
  const title = usePipelineStore.getState().nodes.find((n) => n.id === result.filmId)?.title || 'Film';
  const added = clipCount(result.filmId) - (before.get(result.filmId) ?? 0);
  if (result.added === 0) announce(`Already in ${title}`);
  else announce(`Added ${added} clip${added === 1 ? '' : 's'} to ${title}${before.has(result.filmId) ? '' : ' (new Film card)'}`);
  return result.filmId;
}

/**
 * The selection bar's / F's action on the live canvas selection. With nothing picked, `focusedCard` (the card that
 * holds keyboard focus) is sent — X/F without the mouse (PU-J-1).
 */
export function sendSelectionToFilm(focusedCard: string | null = null): string | null {
  const selection = liveSelection.ids.length === 0 && !liveSelection.groupId && focusedCard
    ? { ids: [focusedCard], groupId: null }
    : liveSelection;
  return sendToFilm(filmRequestOf(usePipelineStore.getState().nodes, selection));
}

/**
 * Which Film ⇧F jumps to — the same order as the add target: a picked/selected Film > the Film the last send went to >
 * the only Film > the first Film in reading order. Null without Films.
 */
export function filmTargetOf(nodes: readonly PipelineNode[], selection: FilmSelection, selectedId: string | null, last: string | null): string | null {
  const films = nodes.filter((n) => n.type === FILM_TYPE);
  if (films.length === 0) return null;
  const picked = [...selection.ids, ...(selectedId ? [selectedId] : [])].find((id) => films.some((f) => f.id === id));
  if (picked) return picked;
  if (last && films.some((f) => f.id === last)) return last;
  return readingOrder(films.map((node) => ({ node, pos: nodePosition(node) })))[0].node.id;
}

/** ⇧F: reveal the target Film and put keyboard focus on its band (its roving clip stop). Announces the outcome. */
export function focusTargetFilmBand(): string | null {
  const { nodes, selectedId } = usePipelineStore.getState();
  const filmId = filmTargetOf(nodes, liveSelection, selectedId, lastFilmSent);
  if (!filmId) {
    announce('No Film on this canvas yet. Pick cards and press F to make one.');
    return null;
  }
  revealCards([filmId]);
  // After the reveal moved the view (revealCards waits one render tick).
  window.setTimeout(() => {
    const band = document.querySelector<HTMLElement>(`[data-node][data-node-id="${CSS.escape(filmId)}"] [data-film-band]`);
    const stop = band?.querySelector<HTMLElement>('[tabindex="0"]') ?? band;
    stop?.focus({ preventScroll: true });
    const title = nodes.find((n) => n.id === filmId)?.title || 'Film';
    announce(`${title} band. Arrows move between clips, Space plays, Escape goes back to the card.`);
  }, 120);
  return filmId;
}

/** The group tools' action. */
export function sendGroupToFilm(groupId: string): string | null {
  return sendToFilm({ sources: [{ kind: 'group', id: groupId }] });
}

/**
 * PU-J-10: history label of a block move with its destination — "Moved p10 before p4", "Moved p10 to the end".
 * `blocks` = the band's blocks in order BEFORE the move, `to` = moveEntry's target index.
 */
export function filmMoveLabel(blocks: readonly { entryId: string; label: string }[], entryId: string, to: number): string {
  const moved = blocks.find((b) => b.entryId === entryId);
  const name = moved?.label ?? 'clip';
  const rest = blocks.filter((b) => b.entryId !== entryId);
  const next = rest[to];
  return next ? `Moved ${name} before ${next.label}` : `Moved ${name} to the end`;
}
