// R13 lane WIRING (SPEC D3): a group linked to a Film has no wire (no group → node edges), so a dashed ribbon runs
// from the plate to the Film card in scene space ([data-film-ribbon], pointer-events none). Also draws the drop
// highlight while a card or a plate is dragged over a Film card (useFilmDrop).
import React, { useMemo } from 'react';
import { usePipelineStore, nodePosition, nodeSize } from '@/stores/pipelineStore';
import { FILM_TYPE, filmDocOf } from '@/lib/film/model';
import { groupTree } from '@/lib/pipeline/groupTree';
import type { PipelineNode } from '@/types/pipeline';
import { edgePath } from '../../geometry';
import { useFilmDrop } from './useFilmDrop';
import css from './FilmLinks.module.css';

export interface FilmRibbon {
  key: string;
  groupId: string;
  filmId: string;
  d: string;
  end: { x: number; y: number };
}

/** One ribbon per group entry of every Film: plate's right edge (mid-height) → Film card's left edge. */
export function filmRibbons(nodes: readonly PipelineNode[]): FilmRibbon[] {
  const films = nodes.filter((n) => n.type === FILM_TYPE);
  if (films.length === 0) return [];
  const linked = films.flatMap((film) => filmDocOf(film).entries
    .filter((e) => e.source.kind === 'group')
    .map((e) => ({ film, groupId: e.source.id })));
  if (linked.length === 0) return [];
  const plates = new Map(groupTree(nodes).map((g) => [g.id, g]));
  const out: FilmRibbon[] = [];
  for (const { film, groupId } of linked) {
    const plate = plates.get(groupId);
    if (!plate || plate.hiddenByParent) continue;
    const at = nodePosition(film);
    const size = nodeSize(film);
    const x1 = plate.frame.x + plate.frame.w;
    const y1 = plate.frame.y + plate.frame.h / 2;
    // A Film left of the plate: leave from the plate's left edge, arrive on the Film's right edge.
    const leftOf = at.x + size.w < plate.frame.x;
    const from = leftOf ? { x: plate.frame.x, y: y1 } : { x: x1, y: y1 };
    const end = leftOf ? { x: at.x + size.w, y: at.y + size.h / 2 } : { x: at.x, y: at.y + size.h / 2 };
    out.push({ key: `${film.id}:${groupId}`, groupId, filmId: film.id, d: edgePath(from.x, from.y, end.x, end.y), end });
  }
  return out;
}

export const FilmGroupLinks: React.FC<{ nodes: PipelineNode[] }> = ({ nodes }) => {
  // ── Store selectors ──
  const zoom = usePipelineStore((s) => s.viewport.zoom) || 1;

  // ── Derived ──
  const ribbons = useMemo(() => filmRibbons(nodes), [nodes]);
  const over = useFilmDrop();
  const overFilm = over ? nodes.find((n) => n.id === over) : undefined;
  const overBox = overFilm ? { ...nodePosition(overFilm), ...nodeSize(overFilm) } : null;

  // ── Render ──
  return (
    <>
      {ribbons.length > 0 && (
        <svg className={css.ribbons} aria-hidden="true" data-film-ribbons="">
          {ribbons.map((r) => (
            <g key={r.key} data-film-ribbon="" data-group-id={r.groupId} data-film-id={r.filmId}>
              <path className={css.ribbon} d={r.d} />
              <circle className={css.ribbonEnd} cx={r.end.x} cy={r.end.y} r={5} />
            </g>
          ))}
        </svg>
      )}
      {overBox && overFilm && (
        <div
          className={css.dropTarget}
          data-film-drop-target={overFilm.id}
          style={{ left: overBox.x - 6, top: overBox.y - 6, width: overBox.w + 12, height: overBox.h + 12 }}
        >
          <span className={css.dropLabel} style={{ transform: `translateX(-50%) scale(${1 / zoom})`, transformOrigin: '50% 100%' }}>
            Drop to add to {overFilm.title || 'Film'}
          </span>
        </div>
      )}
    </>
  );
};
