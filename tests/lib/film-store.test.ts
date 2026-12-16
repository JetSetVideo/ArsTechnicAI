import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { PIPELINE_NODE_DEFS, portsCompatible, linkCandidates } from '../../lib/pipeline/catalog';
import { filmDocOf } from '../../lib/film/model';
import { filmLayoutOf } from '../../lib/film/layout';
import { setBorderTime } from '../../lib/film/timing';
import { formatDuration } from '../../lib/film/timecode';
import type { PipelineNode } from '../../types/pipeline';
import { importOf, node } from './film-fixtures';

const S = () => usePipelineStore.getState();
const settle = () => vi.advanceTimersByTime(1000);
const filmOf = (id: string) => S().nodes.find((n) => n.id === id)!;

function seed(nodes: PipelineNode[]) {
  usePipelineStore.setState({ nodes, edges: [] });
  settle();
}

function addFilm(x = 900): string {
  const f = S().addNode('film', { at: { x, y: 0 } });
  if (!f) throw new Error('no film def');
  settle();
  return f.id;
}

describe('R13 film · catalog', () => {
  it('Film def: assembly/compose, media multi + optional mix, timeline out, wide card; sequence legacy', () => {
    const def = PIPELINE_NODE_DEFS.film;
    expect(def).toMatchObject({ stage: 'assembly', execution: 'compose' });
    expect(def.inputs.map((p) => [p.id, p.type, !!p.multi, !!p.optional])).toEqual([['media', 'media', true, false], ['mix', 'audio', false, true]]);
    expect(def.outputs.map((p) => p.type)).toEqual(['timeline']);
    expect(def.defaultWidth).toBeGreaterThanOrEqual(520);
    expect(PIPELINE_NODE_DEFS.sequence.legacy).toBe(true);
  });

  it('portsCompatible: image / image-set / video → media; text and shot list refused', () => {
    for (const t of ['image', 'image-set', 'video']) expect(portsCompatible(t, 'media')).toBe(true);
    for (const t of ['text', 'shotlist', 'audio', 'script', 'timeline']) expect(portsCompatible(t, 'media')).toBe(false);
    expect(linkCandidates('image', 'input', 'visual').some((c) => c.type === 'film')).toBe(true);
    expect(linkCandidates('video', 'input', 'motion').some((c) => c.type === 'sequence')).toBe(false);
  });
});

describe('R13 film · store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    S().clearAll();
    settle();
  });
  afterEach(() => {
    S().clearAll();
    settle();
    vi.useRealTimers();
  });

  it('a picture wire into media adds the entry in the SAME undo step; undo removes both', () => {
    seed([importOf('imp', ['photo1.jpg', 'photo2.jpg', 'photo3.jpg'])]);
    const filmId = addFilm();
    const depth = S().undoDepth;
    S().startEdge('imp', 'out', 'image-set', 'out');
    expect(S().completeEdge(filmId, 'media', 'media', 'in')).toBe(true);
    expect(filmDocOf(filmOf(filmId)).entries).toHaveLength(1);
    settle();
    expect(S().undoDepth).toBe(depth + 1);
    const layout = filmLayoutOf(filmOf(filmId), S().nodes, S().edges);
    expect(layout.clips.map((c) => c.label)).toEqual(['photo1.jpg', 'photo2.jpg', 'photo3.jpg']);
    expect(layout.totalSec).toBe(9);
    S().undo();
    expect(S().edges).toHaveLength(0);
    expect(filmDocOf(filmOf(filmId)).entries).toHaveLength(0);
  });

  it('removing the wire removes its entry (same step)', () => {
    seed([importOf('imp', ['a.jpg'])]);
    const filmId = addFilm();
    S().startEdge('imp', 'out', 'image', 'out');
    S().completeEdge(filmId, 'media', 'media', 'in');
    settle();
    const depth = S().undoDepth;
    S().removeEdge(S().edges[0].id);
    expect(filmDocOf(filmOf(filmId)).entries).toHaveLength(0);
    settle();
    expect(S().undoDepth).toBe(depth + 1);
  });

  it('a text wire is refused at media', () => {
    const textType = Object.values(PIPELINE_NODE_DEFS).find((d) => !d.legacy && d.outputs[0]?.type === 'text' && !d.outputs[0].typeFrom)!;
    seed([node('t', textType.type)]);
    const filmId = addFilm();
    S().startEdge('t', textType.outputs[0].id, 'text', 'out');
    expect(S().completeEdge(filmId, 'media', 'media', 'in')).toBe(false);
    expect(S().edges).toHaveLength(0);
  });

  it('filmEdit = one undo step with its label; unchanged = no step', () => {
    seed([importOf('imp', ['photo1.jpg'])]);
    const filmId = addFilm();
    S().addToFilm([{ kind: 'node', id: 'imp' }], { filmId });
    settle();
    const depth = S().undoDepth;
    expect(S().filmEdit(filmId, 'Trimmed photo1.jpg to 3.5 s', (doc, l) => setBorderTime(doc, l, 0, 84))).toBe(true);
    settle();
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().undoLabel).toBe(`Trimmed photo1.jpg to ${formatDuration(84, 24)}`);
    expect(filmLayoutOf(filmOf(filmId), S().nodes, S().edges).totalF).toBe(84);
    expect(S().filmEdit(filmId, 'noop', (doc) => doc)).toBe(false);
    settle();
    expect(S().undoDepth).toBe(depth + 1);
  });

  it('addToFilm: wires the cards, one step labelled with the clip count', () => {
    seed([importOf('imp', ['a.jpg', 'b.jpg', 'c.jpg'])]);
    const filmId = addFilm();
    const depth = S().undoDepth;
    expect(S().addToFilm([{ kind: 'node', id: 'imp' }])).toEqual({ filmId, added: 1 });
    settle();
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().undoLabel).toBe('Added 3 clips to Film');
    expect(S().edges.map((e) => [e.from, e.to, e.toPort])).toEqual([['imp', filmId, 'media']]);
  });

  it('addToFilm target: selected Film > last used > only one > new beside the sources', () => {
    seed([importOf('a', ['a.jpg'], { x: 0, y: 0 }), importOf('b', ['b.jpg'], { x: 0, y: 300 }), importOf('c', ['c.jpg'], { x: 0, y: 600 })]);
    // none → a new Film to the right of the source, wired
    const made = S().addToFilm([{ kind: 'node', id: 'a' }])!;
    settle();
    const f1 = filmOf(made.filmId);
    expect(f1.type).toBe('film');
    expect(f1.x).toBeGreaterThan(292);
    // only one → that one
    expect(S().addToFilm([{ kind: 'node', id: 'b' }])!.filmId).toBe(made.filmId);
    settle();
    const f2 = addFilm(2000);
    // last used (f1) beats a second Film that is not selected
    S().select(null);
    expect(S().addToFilm([{ kind: 'node', id: 'c' }])!.filmId).toBe(made.filmId);
    settle();
    // selected Film wins
    S().select(f2);
    expect(S().addToFilm([{ kind: 'node', id: 'a' }])!.filmId).toBe(f2);
  });

  it('group link: addGroupToFilm adds one block; removeFilmEntry removes it (one step each)', () => {
    const plate = { id: 'G', title: 'Board', frame: { x: 0, y: 0, w: 600, h: 300 } };
    seed([
      importOf('a', ['a.jpg'], { clusterId: 'G', clusterTitle: 'Board', clusterFrame: plate.frame, x: 20, y: 40 }),
      importOf('b', ['b.jpg'], { clusterId: 'G', clusterTitle: 'Board', clusterFrame: plate.frame, x: 320, y: 40 }),
    ]);
    const filmId = addFilm();
    const r = S().addGroupToFilm('G', { filmId })!;
    expect(r.added).toBe(1);
    settle();
    expect(S().undoLabel).toBe('Added 2 clips to Film');
    const entryId = filmDocOf(filmOf(filmId)).entries[0].id;
    S().removeFilmEntry(filmId, entryId);
    settle();
    expect(S().undoLabel).toBe('Removed Board from Film');
    expect(filmDocOf(filmOf(filmId)).entries).toHaveLength(0);
  });

  it('the Film runner writes one version with meta.film; re-running unchanged adds none', async () => {
    seed([importOf('imp', ['a.jpg', 'b.jpg'])]);
    const filmId = addFilm();
    S().addToFilm([{ kind: 'node', id: 'imp' }], { filmId });
    settle();
    await S().runNode(filmId, 'no-key');
    expect(filmOf(filmId).error).toBeUndefined();
    expect(filmOf(filmId).variants).toHaveLength(1);
    expect((filmOf(filmId).variants[0].meta?.film as { totalSec: number }).totalSec).toBe(6);
    await S().runNode(filmId, 'no-key');
    expect(filmOf(filmId).variants).toHaveLength(1);
  });
});
