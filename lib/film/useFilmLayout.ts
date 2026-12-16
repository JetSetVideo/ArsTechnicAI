// R13 Film — React hooks for the UI: the live, memoised layout of a Film card (undefined for other nodes), and the
// Film's own frame / target (DF3 — never the project's: those are seeded into the doc at creation/load).
import { nodePosition, usePipelineStore } from '@/stores/pipelineStore';
import { selectFilmLayout } from './layout';
import { filmFormatOf, filmTargetSecOf } from './format';
import { filmDocOf, type FilmFormat, type FilmLayout } from './model';

export function useFilmLayout(filmId: string): FilmLayout | undefined {
  return usePipelineStore((s) => selectFilmLayout(s, filmId, nodePosition));
}

/** The frame preview, header and export use (doc.format, default 16:9). */
export function useFilmFormat(filmId: string): FilmFormat {
  return usePipelineStore((s) => filmFormatOf(filmDocOf(s.nodes.find((n) => n.id === filmId))));
}

/** The Film's target runtime in seconds (doc.targetSec), undefined when it has none. */
export function useFilmTargetSec(filmId: string): number | undefined {
  return usePipelineStore((s) => filmTargetSecOf(filmDocOf(s.nodes.find((n) => n.id === filmId))));
}
