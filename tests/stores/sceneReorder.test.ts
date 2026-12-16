import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '@/stores/pipelineStore';
import { filmDocOf } from '@/lib/film/model';
import { moveEntry } from '@/lib/film/timing';
import type { PipelineNode } from '@/types/pipeline';
import { importOf } from '../lib/film-fixtures';

/**
 * R13 D11: the old strip overlay and its scene actions are retired. Block order in a Film node replaces the old
 * strip reorder: `filmEdit(id, label, moveEntry)` = one undo step; same index / unknown block = no write, no step.
 */
const S = () => usePipelineStore.getState();
const settle = () => vi.advanceTimersByTime(1000);
const docOf = (filmId: string) => filmDocOf(S().nodes.find((n) => n.id === filmId));
const order = (filmId: string) => docOf(filmId).entries.map((e) => e.source.id);

describe('Film block reorder (replaces pipelineStore.reorderScene)', () => {
  let filmId = '';
  const entryOf = (cardId: string) => docOf(filmId).entries.find((e) => e.source.id === cardId)!.id;

  beforeEach(() => {
    vi.useFakeTimers();
    S().clearAll();
    settle();
    const cards: PipelineNode[] = ['a', 'b', 'c', 'd'].map((id, i) => importOf(id, [`${id}.jpg`], { x: 0, y: i * 300 }));
    usePipelineStore.setState({ nodes: cards, edges: [] });
    settle();
    const added = S().addToFilm(cards.map((c) => ({ kind: 'node' as const, id: c.id })));
    if (!added) throw new Error('addToFilm returned null');
    filmId = added.filmId;
    settle();
  });
  afterEach(() => {
    S().clearAll();
    settle();
    vi.useRealTimers();
  });

  it('adds the cards as blocks in source order', () => {
    expect(order(filmId)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('moves a block earlier by absolute index — one undo step with its label', () => {
    const depth = S().undoDepth;
    expect(S().filmEdit(filmId, 'Moved d.jpg to 2', (doc) => moveEntry(doc, entryOf('d'), 1))).toBe(true);
    settle();
    expect(order(filmId)).toEqual(['a', 'd', 'b', 'c']);
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().undoLabel).toBe('Moved d.jpg to 2');
    S().undo();
    expect(order(filmId)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('moves a block later (index clamped to the last slot)', () => {
    S().filmEdit(filmId, 'Moved a.jpg to the end', (doc) => moveEntry(doc, entryOf('a'), 99));
    expect(order(filmId)).toEqual(['b', 'c', 'd', 'a']);
  });

  it('no write and no undo step when the index is unchanged or the block is unknown', () => {
    const depth = S().undoDepth;
    expect(S().filmEdit(filmId, 'noop', (doc) => moveEntry(doc, entryOf('b'), 1))).toBe(false);
    expect(S().filmEdit(filmId, 'noop', (doc) => moveEntry(doc, 'missing', 0))).toBe(false);
    settle();
    expect(order(filmId)).toEqual(['a', 'b', 'c', 'd']);
    expect(S().undoDepth).toBe(depth);
  });

  it('removeFilmEntry replaces removeScene: the block and its wire go in one step', () => {
    const depth = S().undoDepth;
    S().removeFilmEntry(filmId, entryOf('c'));
    settle();
    expect(order(filmId)).toEqual(['a', 'b', 'd']);
    expect(S().edges.some((e) => e.from === 'c' && e.to === filmId)).toBe(false);
    expect(S().undoDepth).toBe(depth + 1);
  });
});
