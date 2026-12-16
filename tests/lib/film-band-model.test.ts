// R13 lane BAND — pure band helpers (components/workshop/film/band/bandModel.ts).
import { describe, expect, it } from 'vitest';
import { filmLayoutOf } from '../../lib/film/layout';
import { dragBorder, evenOut, relayoutFilm as relayout } from '../../lib/film/timing';
import { reconcileFilmEntries } from '../../lib/film/entries';
import { emptyFilmDoc, filmDocOf, withFilmDoc } from '../../lib/film/model';
import type { PipelineEdge, PipelineNode } from '../../types/pipeline';
import { filmHeader, fitPxPerSec } from '../../lib/film/header';
import {
  borderEditLabel, borderModeFor, borderName, clipName, clipPath, dropIndex, framesToPx, inPointLabel, inPointName, lengthEditLabel,
  previewBorderDrag, pxToFrames, snapFrame, timestampName, visibleTimestamps,
} from '../../components/workshop/film/band/bandModel';
import { film, ids, importOf, wire } from './film-fixtures';

function graph(sources: PipelineNode[]): { nodes: PipelineNode[]; edges: PipelineEdge[] } {
  const edges = sources.map((s) => wire(s.id));
  const f = film();
  const doc = reconcileFilmEntries(emptyFilmDoc(), f.id, [f, ...sources], edges, ids);
  return { nodes: [withFilmDoc(f, doc), ...sources], edges };
}

const layoutOf = (g: { nodes: PipelineNode[]; edges: PipelineEdge[] }) => filmLayoutOf(g.nodes[0], g.nodes, g.edges);

/** A 3 × 3 s film: one single-picture card each (A, B, C). */
const abc = () => graph([importOf('A', ['a.png']), importOf('B', ['b.png']), importOf('C', ['c.png'])]);
/** One block of three pictures (inner borders). */
const block3 = () => graph([importOf('G', ['g1.png', 'g2.png', 'g3.png'])]);

describe('band scale', () => {
  it('fits the total into the width and converts px ↔ frames', () => {
    const l = layoutOf(abc());
    expect(l.totalF).toBe(216);
    expect(fitPxPerSec(l.totalF / l.fps, 900)).toBe(100);
    expect(framesToPx(72, 24, 100)).toBe(300); // R1: 3.0 s = 300 px at 100 px/s
    expect(pxToFrames(50, 24, 100)).toBe(12); // +50 px = 0.5 s
    expect(fitPxPerSec(9, 0)).toBeNull();
  });

  it('snaps within the radius only', () => {
    expect(snapFrame(70, [0, 72, 144], 3)).toBe(72);
    expect(snapFrame(60, [0, 72, 144], 3)).toBe(60);
  });
});

describe('previewBorderDrag (F-04)', () => {
  it('ripples an outer border: +50 px at 100 px/s = +0.5 s, later clips shift', () => {
    const g = abc();
    const l = layoutOf(g);
    const doc = filmDocOf(g.nodes[0]);
    const p = previewBorderDrag(doc, l, 0, 50, 100, borderModeFor(l, 0, false));
    expect(p.deltaF).toBe(12);
    expect(p.layout.clips.map((c) => c.frames)).toEqual([84, 72, 72]);
    expect(p.layout.clips[1].startF).toBe(84);
    expect(p.layout.totalF).toBe(228);
    // The preview equals what the store commits (same op on the real graph).
    const committed = dragBorder(doc, l, 0, p.deltaF, 'ripple');
    expect(committed).toEqual(p.doc);
  });

  it('⌥ rolls an outer border: total kept', () => {
    const g = abc();
    const l = layoutOf(g);
    const p = previewBorderDrag(filmDocOf(g.nodes[0]), l, 0, 50, 100, borderModeFor(l, 0, true));
    expect(p.layout.clips.map((c) => c.frames)).toEqual([84, 60, 72]);
    expect(p.layout.totalF).toBe(216);
  });

  it('inner border keeps the block length and turns it manual; Even out restores', () => {
    const g = block3();
    const l = layoutOf(g);
    expect(borderModeFor(l, 0, false)).toBe('roll');
    expect(borderModeFor(l, 0, true)).toBe('ripple');
    const p = previewBorderDrag(filmDocOf(g.nodes[0]), l, 0, 50, 100, 'roll');
    expect(p.layout.clips.map((c) => c.frames)).toEqual([84, 60, 72]);
    expect(p.layout.blocks[0].timing).toBe('manual');
    const even = relayout(p.layout, evenOut(p.doc, p.layout, p.layout.blocks[0].entryId));
    expect(even.clips.map((c) => c.frames)).toEqual([72, 72, 72]);
  });

  it('snaps the moved edge to a nearby edit point', () => {
    const g = abc();
    const l = layoutOf(g);
    // Border 0 at 72 f dragged +68 px (= 16.3 f → 88 f): no point within 8 px; +140 px lands 4 px from 144 → snaps.
    const p = previewBorderDrag(filmDocOf(g.nodes[0]), l, 0, 68, 100, 'roll', [0, 144, 216]);
    expect(p.deltaF).toBe(16);
    const q = previewBorderDrag(filmDocOf(g.nodes[0]), l, 0, 70, 100, 'roll', [0, 90]);
    expect(q.deltaF).toBe(18);
  });
});

describe('relayout', () => {
  it('matches a fresh layout after a reorder and a hidden clip', () => {
    const g = abc();
    const l = layoutOf(g);
    const doc = filmDocOf(g.nodes[0]);
    const moved = { ...doc, entries: [doc.entries[2], doc.entries[0], doc.entries[1]] };
    expect(relayout(l, moved).clips.map((c) => c.label)).toEqual(['c.png', 'a.png', 'b.png']);
    const b = block3();
    const bl = layoutOf(b);
    const bd = filmDocOf(b.nodes[0]);
    const hidden = { ...bd, entries: [{ ...bd.entries[0], hidden: [bl.clips[1].key] }] };
    expect(relayout(bl, hidden).clips.map((c) => c.label)).toEqual(['g1.png', 'g3.png']);
  });
});

describe('dropIndex + timestamps', () => {
  it('inserts a dragged block by block midpoints', () => {
    const l = layoutOf(abc());
    const first = l.blocks[0].entryId;
    expect(dropIndex(l, first, 10, 100)).toBe(0);
    expect(dropIndex(l, first, 500, 100)).toBe(1); // past B's middle (450)
    expect(dropIndex(l, first, 800, 100)).toBe(2);
  });

  it('thins timestamps that would overlap, always keeping the film end', () => {
    const l = layoutOf(abc());
    expect(visibleTimestamps(l, 100, 40)).toEqual([0, 1, 2]);
    expect(visibleTimestamps(l, 10, 40)).toEqual([0, 2]);
  });
});

describe('names + labels (D12, CONTRACT §3)', () => {
  it('names clips and borders with clip context', () => {
    const l = layoutOf(abc());
    expect(clipName(l, 1)).toBe('Clip 2 of 3, b.png, 3.0 s');
    expect(borderName(l, 0)).toMatch(/^Trim end of a\.png \(3\.0 s\)/);
    expect(filmHeader(l).line).toBe('3 clips · 9.0 s');
    expect(timestampName(l, 0)).toBe('a.png ends at 3.0 s — click to type the end time');
  });

  it('writes the history label of the edit', () => {
    const g = abc();
    const l = layoutOf(g);
    const after = previewBorderDrag(filmDocOf(g.nodes[0]), l, 0, 50, 100, 'ripple').layout;
    expect(borderEditLabel(l, after, 0, 'ripple')).toBe('Trimmed a.png to 3.5 s');
    expect(borderEditLabel(l, after, 0, 'roll')).toBe('Rolled A / B');
    const b = block3();
    const bl = layoutOf(b);
    const rolled = previewBorderDrag(filmDocOf(b.nodes[0]), bl, 0, 50, 100, 'roll').layout;
    expect(borderEditLabel(bl, rolled, 0, 'roll')).toBe('Rolled g1.png / g2.png');
    const grown = previewBorderDrag(filmDocOf(b.nodes[0]), bl, 2, 50, 100, 'ripple').layout;
    expect(borderEditLabel(bl, grown, 2, 'ripple')).toBe('Resized G to 9.5 s');
  });
});

describe('R13 FIX band names (SB-J5, DF9)', () => {
  it('puts the group path before the clip label', () => {
    expect(clipPath({ label: 'p4.png', groupPath: [] })).toBe('p4.png');
    expect(clipPath({ label: 'p4.png', groupPath: ['Seq 1', 'Shot 2'] })).toBe('Seq 1 › Shot 2 › p4.png');
    const l = layoutOf(abc());
    const withPath = { ...l, clips: l.clips.map((c, i) => (i === 1 ? { ...c, groupPath: ['Shot 2'] } : c)) };
    expect(clipName(withPath, 1)).toBe('Clip 2 of 3, Shot 2 › b.png, 3.0 s');
  });

  it('names the in point handle and its edit', () => {
    const l = layoutOf(abc());
    const v = { ...l, clips: l.clips.map((c, i) => (i === 1 ? { ...c, media: 'video' as const, sourceFrames: 96, inF: 12, outF: 84 } : c)) };
    expect(inPointName(v, 1)).toBe('Trim the start of b.png (in point 0.5 s) — drag');
    expect(inPointLabel(v, 1)).toBe('Trimmed start of b.png to 0.5 s');
    expect(borderName(v, 0)).toBe('Trim end of a.png (3.0 s) — drag ripples, ⌥-drag trims the start of b.png');
  });
});

describe('R13 FIX length label (DF2)', () => {
  it('names the clip, never the block, for a typed length', () => {
    const g = block3();
    const l = layoutOf(g);
    const doc = filmDocOf(g.nodes[0]);
    const after = relayout(l, dragBorder(doc, l, 2, -36, 'ripple'));
    expect(borderEditLabel(l, after, 2, 'ripple')).toMatch(/^Resized /);
    expect(lengthEditLabel(l, after, 2, 'ripple')).toMatch(/^Trimmed g3\.png to \d+\.\d s$/);
    expect(lengthEditLabel(l, after, 0, 'roll')).toBe('Rolled g1.png / g2.png');
  });
});
