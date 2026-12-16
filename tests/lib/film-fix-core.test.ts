// R13 FIX lane FX-CORE — pure behaviour of DF1 (refuse, never clamp), DF2 (clip length), DF3 (format/target),
// DF9 (video in point), the shared header helpers, and the import append order (DF10/SB-J4).
import { describe, expect, it } from 'vitest';
import { filmLayoutOf } from '../../lib/film/layout';
import { setTargetSec, trimVideoIn, trySetBorderTime, trySetLength, trySetVideoTrim } from '../../lib/film/timing';
import { reconcileFilmEntries } from '../../lib/film/entries';
import { clipsLabel, filmHeader, fitPxPerSec, fitToTargetLabel, FIT_MIN_PX_PER_SEC } from '../../lib/film/header';
import {
  filmFormatOf, filmTargetSecOf, formatRatio, projectFilmSeed, runtimeSecOf, seedFilmDoc, setFilmFormat, toFilmFormat,
} from '../../lib/film/format';
import { emptyFilmDoc, filmDocOf, withFilmDoc, type FilmDoc } from '../../lib/film/model';
import type { PipelineEdge, PipelineNode } from '../../types/pipeline';
import { film, ids, node, pic, video, wire } from './film-fixtures';

type G = { nodes: PipelineNode[]; edges: PipelineEdge[] };
function graph(sources: PipelineNode[]): G {
  const edges = sources.map((s) => wire(s.id));
  const f = film();
  const doc = reconcileFilmEntries(emptyFilmDoc(), f.id, [f, ...sources], edges, ids);
  return { nodes: [withFilmDoc(f, doc), ...sources], edges };
}
const layout = (g: G) => filmLayoutOf(g.nodes[0], g.nodes, g.edges);
const docOf = (g: G) => filmDocOf(g.nodes[0]);
const put = (g: G, doc: FilmDoc): G => ({ ...g, nodes: [withFilmDoc(g.nodes[0], doc), ...g.nodes.slice(1)] });
const five = () => graph(['a', 'b', 'c', 'd', 'e'].map((id) => node(id, 'generate', [pic(`${id}1`, `${id}.png`)])));

describe('FX-CORE · DF1 refuse, never clamp', () => {
  it('a typed end time giving < 0.2 s is refused with the earliest time that works (PU-J-2)', () => {
    const g = five();
    const l = layout(g); // clip 4 (e) spans 12.0–15.0
    const res = trySetBorderTime(docOf(g), l, 4, 36); // 1.5 s → would be negative
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toBe('e.png must last at least 0.2 s — type 12.2 or more');
  });
  it('a typed 0.1 on the first clip is refused (RC-J3), 0.2 is accepted exactly', () => {
    const g = five();
    const l = layout(g);
    expect(trySetBorderTime(docOf(g), l, 0, 2).ok).toBe(false);
    const ok = trySetBorderTime(docOf(g), l, 0, 5);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(layout(put(g, ok.doc)).clips[0].frames).toBe(5);
  });
  it('a valid typed end time moves exactly that border (ripple), total changes', () => {
    const g = five();
    const res = trySetBorderTime(docOf(g), layout(g), 2, 72 + 72 + 84);
    expect(res.ok).toBe(true);
    if (res.ok) {
      const l = layout(put(g, res.doc));
      expect(l.clips[2].endF).toBe(228);
      expect(l.totalF).toBe(5 * 72 + 12);
    }
  });
  it('a `[` step that would go under 0.2 s is refused, not clamped', () => {
    const g = five();
    const tiny = trySetLength(docOf(g), layout(g), 1, 6);
    expect(tiny.ok).toBe(true);
    const g2 = put(g, (tiny as { doc: FilmDoc }).doc);
    const res = trySetLength(docOf(g2), layout(g2), 1, 6 - 24);
    expect(res).toEqual({ ok: false, error: 'b.png must last at least 0.2 s' });
  });
  it('roll that would squeeze the next clip under 0.2 s is refused', () => {
    const g = five();
    const res = trySetLength(docOf(g), layout(g), 0, 72 + 70, 'roll');
    expect(res).toEqual({ ok: false, error: 'b.png must last at least 0.2 s' });
  });
});

describe('FX-CORE · DF2 clip length', () => {
  it('typing a Length on clip 5 sets that clip to exactly 1.5 s (PU-J-3)', () => {
    const g = five();
    const res = trySetLength(docOf(g), layout(g), 4, 36);
    expect(res.ok).toBe(true);
    if (res.ok) {
      const l = layout(put(g, res.doc));
      expect(l.clips[4].frames).toBe(36);
      expect(l.clips.slice(0, 4).map((c) => c.frames)).toEqual([72, 72, 72, 72]);
    }
  });
  it('same length = ok with the same doc (no undo step)', () => {
    const g = five();
    const res = trySetLength(docOf(g), layout(g), 0, 72);
    expect(res).toEqual({ ok: true, doc: docOf(g) });
  });
});

describe('FX-CORE · DF9 video in/out', () => {
  const vg = () => graph([node('v', 'import', [video('v1', 'clip.mp4', 4)], { params: { kind: 'video' } })]);
  it('⌥-drag on the start border moves the in point (+0.5 s → in 12 f, clip 84 f)', () => {
    const g = vg();
    const next = trimVideoIn(docOf(g), layout(g), 0, 12);
    const c = layout(put(g, next)).clips[0];
    expect([c.inF, c.outF, c.frames]).toEqual([12, 96, 84]);
    // back to the source start, never before it
    const back = trimVideoIn(next, layout(put(g, next)), 0, -100);
    expect(layout(put(g, back)).clips[0].inF).toBe(0);
  });
  it('inspector In/Out: exact, and refused out of the source / In ≥ Out / < 0.2 s', () => {
    const g = vg();
    const l = layout(g);
    const ok = trySetVideoTrim(docOf(g), l, 0, { inF: 12, outF: 60 });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(layout(put(g, ok.doc)).clips[0].frames).toBe(48);
    expect(trySetVideoTrim(docOf(g), l, 0, { outF: 200 })).toEqual({ ok: false, error: 'clip.mp4 has only 4.0 s of video' });
    expect(trySetVideoTrim(docOf(g), l, 0, { inF: 60, outF: 50 })).toEqual({ ok: false, error: 'In must be before Out' });
    expect(trySetVideoTrim(docOf(g), l, 0, { inF: 50, outF: 52 })).toEqual({ ok: false, error: 'clip.mp4 must last at least 0.2 s' });
  });
  it('a video Length longer than its source is refused (never stretches)', () => {
    const g = vg();
    expect(trySetLength(docOf(g), layout(g), 0, 120)).toEqual({ ok: false, error: 'clip.mp4 has only 4.0 s of video' });
  });
});

describe('FX-CORE · shared header helpers (ST-J-8)', () => {
  it('clipsLabel', () => {
    expect([clipsLabel(0), clipsLabel(1), clipsLabel(6)]).toEqual(['0 clips', '1 clip', '6 clips']);
  });
  it('fitPxPerSec: pads both sides, floor 0.5 px/s (DF11), null when nothing to fit', () => {
    expect(fitPxPerSec(10, 1024, 12)).toBe(100);
    expect(fitPxPerSec(3600, 900, 12)).toBe(FIT_MIN_PX_PER_SEC);
    expect(fitPxPerSec(120, 870, 0)).toBeCloseTo(7.25);
    expect(fitPxPerSec(0, 500)).toBeNull();
    expect(fitPxPerSec(5, 20, 12)).toBeNull();
  });
  it('filmHeader: over / under / on / none', () => {
    const l = { fps: 24, totalF: 17 * 24, clips: new Array(6) } as never;
    expect(filmHeader(l, 15)).toMatchObject({ line: '6 clips · 17.0 s', targetText: '15.0 s', status: 'over', diffF: 48, diffText: '2.0 s over the target' });
    expect(filmHeader(l, 17)).toMatchObject({ status: 'on', diffF: 0 });
    expect(filmHeader(l, 18).diffText).toBe('1.0 s under the target');
    expect(filmHeader(l)).toMatchObject({ status: 'none', diffF: 0 });
    expect(fitToTargetLabel('Reel cut', 360, 24)).toBe('Fitted Reel cut to 15.0 s');
  });
});

describe('FX-CORE · DF3 the Film owns its format and target', () => {
  it('project seed: main frame + runtime; unknown frames are not invented', () => {
    expect(projectFilmSeed({ aspectRatio: '9:16', length: '15s' })).toEqual({ format: '9:16', targetSec: 15 });
    expect(projectFilmSeed({ aspectRatios: ['4:3', '9:16'], aspectRatio: '9:16', length: '3 min · 4 pages' })).toEqual({ format: '4:3', targetSec: 180 });
    expect(projectFilmSeed({ aspectRatio: 'A4' })).toEqual({});
    expect(projectFilmSeed(undefined)).toEqual({});
    expect(runtimeSecOf('0:30')).toBe(30);
  });
  it('seedFilmDoc fills only unset fields; same doc when nothing to fill', () => {
    const doc = emptyFilmDoc();
    const seeded = seedFilmDoc(doc, { format: '9:16', targetSec: 15 });
    expect(seeded).toMatchObject({ format: '9:16', targetSec: 15 });
    expect(seedFilmDoc(seeded, { format: '16:9', targetSec: 30 })).toBe(seeded);
    expect(seedFilmDoc(doc, {})).toBe(doc);
  });
  it('a cleared target stays cleared after a re-seed (stored as 0)', () => {
    const cleared = setTargetSec(seedFilmDoc(emptyFilmDoc(), { targetSec: 15 }), undefined);
    expect(cleared.targetSec).toBe(0);
    expect(filmTargetSecOf(cleared)).toBeUndefined();
    expect(seedFilmDoc(cleared, { targetSec: 15 })).toBe(cleared);
  });
  it('filmFormatOf / formatRatio / setFilmFormat', () => {
    expect(filmFormatOf(emptyFilmDoc())).toBe('16:9');
    expect(filmFormatOf({ format: '9:16' })).toBe('9:16');
    expect(formatRatio('2.35:1')).toBe('2.35 / 1');
    expect(toFilmFormat('4:5')).toBe('4:5');
    const d = setFilmFormat(emptyFilmDoc(), '1:1');
    expect(setFilmFormat(d, '1:1')).toBe(d);
  });
});
