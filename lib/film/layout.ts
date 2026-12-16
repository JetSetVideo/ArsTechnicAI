// R13 Film — one call from graph to layout, plus a memoised selector for React (cheap: recomputes only when the
// film doc, its wires or a source card changes, and keeps the SAME layout object while the result is identical).

import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { resolveEntries } from './entries';
import { layoutFilm } from './timing';
import { filmDocOf, FILM_MEDIA_PORT, type FilmLayout } from './model';
import type { PositionOf } from './groupAssets';

/** The film's layout right now (resolve + lay out). */
export function filmLayoutOf(
  film: PipelineNode,
  nodes: readonly PipelineNode[],
  edges: readonly PipelineEdge[],
  positionOf?: PositionOf,
): FilmLayout {
  const doc = filmDocOf(film);
  return layoutFilm(doc, resolveEntries(doc, film.id, nodes, edges, { positionOf }));
}

/** Text fingerprint of a layout (what the band draws). Equal keys ⇒ nothing visible changed. */
export function layoutKey(layout: FilmLayout): string {
  return `${layout.fps}|${layout.blocks.map((b) => `${JSON.stringify(b.entry)}:${b.label}:${b.brackets.map((r) => `${r.label}/${r.from}/${r.to}`).join(',')}[${
    b.clips.map((c) => `${c.key}/${c.frames}/${c.inF ?? ''}/${c.outF ?? ''}/${c.src}/${c.thumb ?? ''}/${c.label}`).join(';')}]`).join('|')}`;
}

interface Cache { deps: unknown[]; layout: FilmLayout; key: string }
const CACHE = new Map<string, Cache>();

function sameDeps(a: unknown[], b: unknown[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/**
 * Memoised layout for store selectors: `usePipelineStore((s) => selectFilmLayout(s, id))` re-renders only when the
 * layout really changes. Undefined when the node is not a Film.
 */
export function selectFilmLayout(
  state: { nodes: PipelineNode[]; edges: PipelineEdge[] },
  filmId: string,
  positionOf?: PositionOf,
): FilmLayout | undefined {
  const film = state.nodes.find((n) => n.id === filmId);
  if (!film) { CACHE.delete(filmId); return undefined; }
  const doc = filmDocOf(film);
  const wires = state.edges.filter((e) => e.to === filmId && e.toPort === FILM_MEDIA_PORT);
  const groups = doc.entries.some((e) => e.source.kind === 'group');
  const sources = new Set(doc.entries.map((e) => e.source.id));
  // Group blocks depend on member positions/membership: any node change counts (the key check keeps the object).
  const deps: unknown[] = [doc, ...wires, groups ? state.nodes : null,
    ...(groups ? [] : state.nodes.filter((n) => sources.has(n.id)))];
  const hit = CACHE.get(filmId);
  if (hit && sameDeps(hit.deps, deps)) return hit.layout;
  const layout = layoutFilm(doc, resolveEntries(doc, filmId, state.nodes, state.edges, { positionOf }));
  const key = layoutKey(layout);
  if (hit && hit.key === key) { CACHE.set(filmId, { ...hit, deps }); return hit.layout; }
  CACHE.set(filmId, { deps, layout, key });
  return layout;
}
