// R13 lane WIRING (SPEC D10, F-09): the Import card's "▶ Make a film" chip — one click makes a Film card to the
// right of the Import, wired, with every imported picture / clip (one undo step). When the Import already feeds a
// Film, the chip shows that Film instead.
import React, { useMemo } from 'react';
import { usePipelineStore, nodePosition, nodeSize } from '@/stores/pipelineStore';
import { sourceAssets } from '@/lib/film/entries';
import { FILM_CARD_W, FILM_MEDIA_PORT, FILM_TYPE } from '@/lib/film/model';
import { freeSpot } from '@/lib/pipeline/placement';
import type { PipelineNode } from '@/types/pipeline';
import { sendToFilm } from './filmActions';
import { revealCards } from './revealCards';
import css from './FilmLinks.module.css';

/** Scene px between the Import card and the new Film card. */
const FILM_GAP = 120;

/** Make a NEW Film card right of the Import (never another film's target) and wire the Import into it. */
function makeFilmFrom(importNode: PipelineNode): string | null {
  const store = usePipelineStore.getState();
  const at = nodePosition(importNode);
  const size = nodeSize(importNode);
  const taken = store.nodes.map((n) => ({ ...nodePosition(n), ...nodeSize(n) }));
  const spot = freeSpot({ x: at.x + size.w + FILM_GAP, y: at.y }, { w: FILM_CARD_W, h: size.h }, taken, 1);
  const selected = store.selectedId;
  const film = store.addNode(FILM_TYPE, { at: spot });
  if (!film) return null;
  // addNode selects the new card: keep the user's selection (the inspector would cover the new Film).
  store.select(selected);
  return sendToFilm({ sources: [{ kind: 'node', id: importNode.id }], filmId: film.id });
}

export const MakeFilmChip: React.FC<{ node: PipelineNode }> = ({ node }) => {
  // ── Store selectors (primitives: the chip never re-renders on moves) ──
  const feedsFilm = usePipelineStore((s) => s.edges.find((e) => e.from === node.id && e.toPort === FILM_MEDIA_PORT
    && s.nodes.some((n) => n.id === e.to && n.type === FILM_TYPE))?.to ?? null);

  // ── Derived ──
  const clips = useMemo(() => sourceAssets(node).length, [node]);
  if (clips === 0) return null;
  const label = feedsFilm ? '▶ Show film' : '▶ Make a film';
  const title = feedsFilm
    ? 'Show the Film this Import feeds'
    : `Make a Film card from ${clips === 1 ? 'this picture' : `these ${clips} pictures`} (3 s each, file order)`;

  // ── Handlers ──
  const press = (event: React.MouseEvent) => {
    event.stopPropagation();
    const filmId = feedsFilm ?? makeFilmFrom(node);
    if (filmId) revealCards([node.id, filmId], filmId);
  };

  // ── Render ──
  return (
    <button
      type="button"
      className={css.chip}
      data-film-chip={feedsFilm ? 'show' : 'make'}
      title={title}
      aria-label={feedsFilm ? 'Show film' : `Make a film from ${clips} picture${clips === 1 ? '' : 's'}`}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onClick={press}
    >
      {label}
    </button>
  );
};

// The Import card no longer draws this chip: the picture, kind tag and versions badge own the face.
// Film from an Import still works with F, Add to film, or a wire into a Film card.
