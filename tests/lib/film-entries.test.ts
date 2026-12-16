import { describe, expect, it } from 'vitest';
import { reconcileFilmEntries, resolveEntries } from '../../lib/film/entries';
import { filmLayoutOf } from '../../lib/film/layout';
import { emptyFilmDoc, withFilmDoc, type FilmDoc } from '../../lib/film/model';
import type { PipelineNode } from '../../types/pipeline';
import { film, ids, importOf, node, pic, video, wire } from './film-fixtures';

describe('R13 film · F-02 wires ⇒ entries', () => {
  it('3-picture Import → one block, 3 clips in file order, file-name labels, 9.0 s', () => {
    const imp = importOf('imp', ['photo1.jpg', 'photo2.jpg', 'photo3.jpg']);
    const f = film();
    const edges = [wire('imp')];
    const doc = reconcileFilmEntries(emptyFilmDoc(), f.id, [f, imp], edges, ids);
    expect(doc.entries).toHaveLength(1);
    const l = filmLayoutOf(withFilmDoc(f, doc), [f, imp], edges);
    expect(l.clips.map((c) => c.label)).toEqual(['photo1.jpg', 'photo2.jpg', 'photo3.jpg']);
    expect(l.totalSec).toBe(9);
  });

  it('wire removed → its entry removed; unchanged graph → same doc', () => {
    const imp = importOf('imp', ['a.jpg']);
    const f = film();
    const doc = reconcileFilmEntries(emptyFilmDoc(), f.id, [f, imp], [wire('imp')], ids);
    expect(reconcileFilmEntries(doc, f.id, [f, imp], [wire('imp')], ids)).toBe(doc);
    expect(reconcileFilmEntries(doc, f.id, [f, imp], [], ids).entries).toHaveLength(0);
  });

  it('new wires append (order kept, never re-read from wires)', () => {
    const a = importOf('a', ['a.jpg']);
    const b = importOf('b', ['b.jpg']);
    const f = film();
    const d1 = reconcileFilmEntries(emptyFilmDoc(), f.id, [f, a, b], [wire('b')], ids);
    const d2 = reconcileFilmEntries(d1, f.id, [f, a, b], [wire('a'), wire('b')], ids);
    expect(d2.entries.map((e) => e.source.id)).toEqual(['b', 'a']);
  });

  it('active version for a normal card; last batch (oldest first) for outputAll', () => {
    const gen = node('g', 'generate', [
      pic('g3', 'third.png', { meta: { batchRun: 'r2', name: 'third.png' } }),
      pic('g2', 'second.png', { meta: { batchRun: 'r2', name: 'second.png' } }),
      pic('g1', 'old.png', { meta: { batchRun: 'r1', name: 'old.png' } }),
    ], { activeVariantId: 'g2' });
    const f = film();
    const edges = [wire('g', 'film1', 'out', 'image')];
    const doc = reconcileFilmEntries(emptyFilmDoc(), f.id, [f, gen], edges, ids);
    expect(resolveEntries(doc, f.id, [f, gen], edges)[0].assets.map((a) => a.variantId)).toEqual(['g2']);
    const batch = { ...gen, outputAll: true };
    expect(resolveEntries(doc, f.id, [f, batch], edges)[0].assets.map((a) => a.label)).toEqual(['second.png', 'third.png']);
  });

  it('a video version is a clip with its real length and poster thumb; labels never "v3"', () => {
    const v = node('v', 'import', [video('v1', 'clip.mp4', 4.5)], { params: { kind: 'video' } });
    const g = node('g', 'generate', [pic('x', 'v3', { meta: {} })], { title: 'Key visual' });
    const f = film();
    const edges = [wire('v', 'film1', 'out', 'video'), wire('g', 'film1', 'out', 'image')];
    const doc = reconcileFilmEntries(emptyFilmDoc(), f.id, [f, v, g], edges, ids);
    const l = filmLayoutOf(withFilmDoc(f, doc), [f, v, g], edges);
    expect(l.clips[0]).toMatchObject({ media: 'video', frames: 108, src: '/generated/v1.mp4', thumb: '/generated/v1-poster.webp' });
    expect(l.clips[1].label).toBe('Key visual');
  });
});

describe('R13 film · F-03 group blocks resolve live', () => {
  const plate = (id: string, title: string, frame = { x: 0, y: 0, w: 900, h: 600 }) => ({ id, title, frame });
  function groupOf(): PipelineNode[] {
    const top = plate('G', 'Storyboard');
    const s1 = plate('S1', 'Act 1', { x: 0, y: 0, w: 400, h: 300 });
    const s2 = plate('S2', 'Act 2', { x: 0, y: 400, w: 400, h: 300 });
    const card = (id: string, sub: typeof s1, x: number, y: number) => node(id, 'generate', [pic(`${id}v`, `${id}.png`)], {
      x, y, clusterId: sub.id, clusterTitle: sub.title, clusterFrame: sub.frame, clusterParents: [top],
    });
    // Reading order inside each act: row by row, left → right (inserted shuffled on purpose).
    return [card('b2', s1, 300, 20), card('b1', s1, 20, 30), card('b3', s1, 20, 200),
      card('c1', s2, 20, 420), card('c3', s2, 20, 600), card('c2', s2, 300, 430)];
  }

  it('2 subgroups × 3 = 1 block, 6 clips in reading order, brackets, 18 s auto; a 7th member joins live', () => {
    const members = groupOf();
    const f = film('film1', { ...emptyFilmDoc(), entries: [{ id: 'gE', source: { kind: 'group', id: 'G' }, timing: 'auto', transition: 'cut' }] });
    const l = filmLayoutOf(f, [f, ...members], []);
    expect(l.blocks).toHaveLength(1);
    expect(l.clips.map((c) => c.nodeId)).toEqual(['b1', 'b2', 'b3', 'c1', 'c2', 'c3']);
    expect(l.blocks[0].brackets).toEqual([{ label: 'Act 1', from: 0, to: 2 }, { label: 'Act 2', from: 3, to: 5 }]);
    expect(l.totalSec).toBe(18);
    const extra = node('c4', 'generate', [pic('c4v', 'c4.png')], { x: 300, y: 610, clusterId: 'S2', clusterTitle: 'Act 2', clusterParents: [plate('G', 'Storyboard')] });
    expect(filmLayoutOf(f, [f, ...members, extra], []).clips).toHaveLength(7);
  });

  it('group entry is dropped when the group no longer exists', () => {
    const doc: FilmDoc = { ...emptyFilmDoc(), entries: [{ id: 'gE', source: { kind: 'group', id: 'G' }, timing: 'auto', transition: 'cut' }] };
    expect(reconcileFilmEntries(doc, 'film1', [film()], [], ids).entries).toHaveLength(0);
    expect(reconcileFilmEntries(doc, 'film1', [film(), ...groupOf()], [], ids)).toBe(doc);
  });
});
