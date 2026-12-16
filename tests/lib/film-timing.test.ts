import { describe, expect, it } from 'vitest';
import { filmLayoutOf } from '../../lib/film/layout';
import {
  dragBorder, evenOut, fitToTarget, moveEntry, resizeBlock, setBorderTime, setClipFrames, defaultBorderMode,
} from '../../lib/film/timing';
import { reconcileFilmEntries } from '../../lib/film/entries';
import { clipAt } from '../../lib/film/playhead';
import { emptyFilmDoc, filmDocOf, withFilmDoc, type FilmDoc } from '../../lib/film/model';
import type { PipelineEdge, PipelineNode } from '../../types/pipeline';
import { film, ids, importOf, node, pic, video, wire } from './film-fixtures';

/** Graph: Film fed by `sources` (one wire each), entries reconciled. */
function graph(sources: PipelineNode[]): { nodes: PipelineNode[]; edges: PipelineEdge[] } {
  const edges = sources.map((s) => wire(s.id));
  const f = film();
  const doc = reconcileFilmEntries(emptyFilmDoc(), f.id, [f, ...sources], edges, ids);
  return { nodes: [withFilmDoc(f, doc), ...sources], edges };
}

function apply(g: { nodes: PipelineNode[]; edges: PipelineEdge[] }, op: (doc: FilmDoc, layout: ReturnType<typeof filmLayoutOf>) => FilmDoc) {
  const f = g.nodes[0];
  const next = op(filmDocOf(f), filmLayoutOf(f, g.nodes, g.edges));
  return { ...g, nodes: [withFilmDoc(f, next), ...g.nodes.slice(1)] };
}

const layout = (g: { nodes: PipelineNode[]; edges: PipelineEdge[] }) => filmLayoutOf(g.nodes[0], g.nodes, g.edges);
const lengths = (g: { nodes: PipelineNode[]; edges: PipelineEdge[] }) => layout(g).clips.map((c) => c.frames);

const three = () => graph(['a', 'b', 'c'].map((id) => node(id, 'generate', [pic(`${id}1`, `${id}.png`)])));

describe('R13 film · layout', () => {
  it('auto blocks: 3 s per still at 24 fps', () => {
    const l = layout(three());
    expect(l.clips.map((c) => [c.startF, c.endF])).toEqual([[0, 72], [72, 144], [144, 216]]);
    expect(l.totalSec).toBe(9);
  });
});

describe('R13 film · F-04 borders', () => {
  it('outer border drag +50 px at 100 px/s = +0.5 s: ripple, following clips shift', () => {
    const g = apply(three(), (doc, l) => dragBorder(doc, l, 0, 12, defaultBorderMode(l, 0)));
    const l = layout(g);
    expect(l.clips[0].frames).toBe(84);
    expect(l.clips[1].startF).toBe(84);
    expect(l.totalF).toBe(216 + 12);
    expect(l.blocks[0].timing).toBe('equal');
  });

  it('⌥-drag (roll) keeps the total', () => {
    const g = apply(three(), (doc, l) => dragBorder(doc, l, 0, 12, 'roll'));
    expect(lengths(g)).toEqual([84, 60, 72]);
    expect(layout(g).totalF).toBe(216);
  });

  it('inner block border rolls by default: block length kept, block manual; Even out restores', () => {
    const g0 = graph([importOf('imp', ['p1.jpg', 'p2.jpg', 'p3.jpg'])]);
    expect(defaultBorderMode(layout(g0), 0)).toBe('roll');
    const g1 = apply(g0, (doc, l) => dragBorder(doc, l, 0, 12));
    expect(lengths(g1)).toEqual([84, 60, 72]);
    expect(layout(g1).blocks[0].timing).toBe('manual');
    expect(layout(g1).totalF).toBe(216);
    const g2 = apply(g1, (doc, l) => evenOut(doc, l, l.blocks[0].entryId));
    expect(lengths(g2)).toEqual([72, 72, 72]);
    expect(layout(g2).blocks[0].timing).toBe('equal');
  });

  it('typed end timestamp 3.5 → exactly 84 frames (ripple)', () => {
    const g = apply(three(), (doc, l) => setBorderTime(doc, l, 0, 84));
    expect(lengths(g)).toEqual([84, 72, 72]);
  });

  it('clamps to the 0.2 s minimum (5 frames at 24)', () => {
    const g = apply(three(), (doc, l) => setClipFrames(doc, l, 1, 1));
    expect(lengths(g)[1]).toBe(5);
    const rolled = apply(three(), (doc, l) => dragBorder(doc, l, 0, 500, 'roll'));
    expect(lengths(rolled)).toEqual([72 + 67, 5, 72]);
  });

  it('unchanged op = same doc (no undo step)', () => {
    const g = three();
    const f = g.nodes[0];
    const doc = filmDocOf(f);
    const l = filmLayoutOf(f, g.nodes, g.edges);
    expect(dragBorder(doc, l, 0, 0)).toBe(doc);
    expect(setClipFrames(doc, l, 0, 72)).toBe(doc);
    expect(moveEntry(doc, doc.entries[0].id, 0)).toBe(doc);
  });
});

describe('R13 film · videos never stretch', () => {
  it('a video keeps its real length; stills share the rest of an equal block', () => {
    const mixed = node('mix', 'import', [video('v1', 'clip.mp4', 5), pic('m1', 'a.jpg'), pic('m2', 'b.jpg')], { params: { kind: 'pictures' } });
    const g0 = graph([mixed]);
    expect(lengths(g0)).toEqual([120, 72, 72]);
    const g1 = apply(g0, (doc, l) => resizeBlock(doc, l, l.blocks[0].entryId, 300));
    expect(lengths(g1)).toEqual([120, 90, 90]);
  });

  it('a video cannot grow past its source; trimming moves out', () => {
    const g0 = graph([node('v', 'import', [video('v1', 'clip.mp4', 2)], { params: { kind: 'video' } })]);
    const grown = apply(g0, (doc, l) => setClipFrames(doc, l, 0, 200));
    expect(lengths(grown)).toEqual([48]);
    const cut = apply(g0, (doc, l) => setClipFrames(doc, l, 0, 24));
    const c = layout(cut).clips[0];
    expect([c.frames, c.inF, c.outF]).toEqual([24, 0, 24]);
    expect(clipAt(layout(cut), 0.5)?.videoSec).toBeCloseTo(0.5);
  });

  it('Fit to target scales stills only', () => {
    const g0 = graph([node('v', 'import', [video('v1', 'clip.mp4', 2)], { params: { kind: 'video' } }),
      node('a', 'generate', [pic('a1', 'a.png')]), node('b', 'generate', [pic('b1', 'b.png')])]);
    const g1 = apply(g0, (doc, l) => fitToTarget(doc, l, 24 * 6));
    expect(lengths(g1)).toEqual([48, 48, 48]);
    expect(layout(g1).totalF).toBe(144);
  });
});

describe('R13 film · playhead', () => {
  it('clipAt finds the clip under the time', () => {
    const l = layout(three());
    expect(clipAt(l, 0)?.index).toBe(0);
    expect(clipAt(l, 3)?.index).toBe(1);
    expect(clipAt(l, 8.99)?.index).toBe(2);
    expect(clipAt(l, 9)?.index).toBe(2);
  });
});
