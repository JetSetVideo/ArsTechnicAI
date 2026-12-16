// R13 FX-WIRE — judge fixes: groups stay groups (SB-J3/DF6), keyboard pick + ⌘A + ⇧F (PU-J-1/PU-J-5), readable reveal
// (FT-J2/DF7), "video" finds Film (FT2), Reel preset (RC-J9), move labels with a destination (PU-J-10).
import { describe, expect, it } from 'vitest';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { isAddable } from '@/lib/pipeline/nodeDisplay';
import { rankNodeDefs } from '@/lib/pipeline/addMenuSearch';
import { filmMoveLabel, filmRequestOf, filmTargetOf, pickedSources } from '@/components/workshop/film/links/filmActions';
import { READABLE_ZOOM, revealViewport } from '@/components/workshop/film/links/revealCards';
import { isCanvasSelectAllKey } from '@/components/workshop/flow/useCanvasSelection';
import { EMPTY_DRAFT, draftReducer, projectDataFromDraft } from '@/components/dashboard/create/useProjectDraft';
import { projectFilmSeed } from '@/lib/film/format';
import { newNodeSpot } from '@/lib/pipeline/placement';
import { freshCardSize } from '@/components/workshop/film/links/placeFilm';
import type { GroupInfo, PipelineNode } from '@/types/pipeline';

function card(id: string, type: string, x: number, y: number, extra: Partial<PipelineNode> = {}): PipelineNode {
  return { id, type, stage: 'visual', title: id, slot: 0, params: {}, status: 'idle', variants: [], inLane: false, x, y, ...extra } as PipelineNode;
}
const g = (id: string, x: number, y: number): GroupInfo => ({ id, title: id, frame: { x, y, w: 600, h: 300 } });
const inGroup = (id: string, x: number, y: number, chain: GroupInfo[]) => card(id, 'import', x, y, {
  clusterId: chain[chain.length - 1].id, clusterTitle: chain[chain.length - 1].title, clusterFrame: chain[chain.length - 1].frame,
  ...(chain.length > 1 ? { clusterParents: chain.slice(0, -1) } : {}),
});

describe('SB-J3 / DF6 — wholly picked groups become group links', () => {
  // Seq 1 (outer, at y 0) holds Shot A (a1, a2) and card s1; Seq 2 (at y 600) holds b1, b2; loose card L.
  const seq1 = g('seq1', 0, 0); const shotA = g('shotA', 20, 40); const seq2 = g('seq2', 0, 600);
  const nodes = [
    inGroup('a1', 40, 80, [seq1, shotA]), inGroup('a2', 340, 80, [seq1, shotA]), inGroup('s1', 40, 200, [seq1]),
    inGroup('b1', 40, 640, [seq2]), inGroup('b2', 340, 640, [seq2]),
    card('L', 'import', 900, 300), card('film1', 'film', 1400, 0),
  ];
  it('marquee over both plates + F = 2 group links in reading order (outermost group), loose card stays a card', () => {
    const req = filmRequestOf(nodes, { ids: ['b2', 'L', 'a1', 'b1', 'a2', 's1'], groupId: null });
    expect(req.sources).toEqual([{ kind: 'group', id: 'seq1' }, { kind: 'node', id: 'L' }, { kind: 'group', id: 'seq2' }]);
  });
  it('⌘A (every card, Film included) → groups + loose cards, Film is the target', () => {
    const req = filmRequestOf(nodes, { ids: nodes.map((n) => n.id), groupId: null });
    expect(req.sources.map((s) => `${s.kind}:${s.id}`)).toEqual(['group:seq1', 'node:L', 'group:seq2']);
    expect(req.filmId).toBe('film1');
  });
  it('a partly picked group gives its wholly picked subgroup, else cards', () => {
    expect(pickedSources(nodes, nodes.filter((n) => ['a1', 'a2'].includes(n.id)))).toEqual([{ kind: 'group', id: 'shotA' }]);
    expect(pickedSources(nodes, nodes.filter((n) => ['a1', 'b1'].includes(n.id)))).toEqual([{ kind: 'node', id: 'a1' }, { kind: 'node', id: 'b1' }]);
  });
  it('a group that holds a Film card is never linked (its cards go in as cards)', () => {
    const withFilm = [...nodes, card('f2', 'film', 40, 700, { clusterId: 'seq2', clusterTitle: 'seq2', clusterFrame: seq2.frame })];
    expect(pickedSources(withFilm, withFilm.filter((n) => ['b1', 'b2'].includes(n.id)))).toEqual([{ kind: 'node', id: 'b1' }, { kind: 'node', id: 'b2' }]);
  });
});

describe('PU-J-5 — ⇧F target Film', () => {
  const nodes = [card('f2', 'film', 900, 400), card('f1', 'film', 900, 0), card('p', 'import', 0, 0)];
  it('picked/selected Film > last sent > first in reading order', () => {
    expect(filmTargetOf(nodes, { ids: ['p', 'f2'], groupId: null }, null, 'f1')).toBe('f2');
    expect(filmTargetOf(nodes, { ids: [], groupId: null }, 'f2', 'f1')).toBe('f2');
    expect(filmTargetOf(nodes, { ids: [], groupId: null }, null, 'f2')).toBe('f2');
    expect(filmTargetOf(nodes, { ids: [], groupId: null }, null, 'gone')).toBe('f1');
    expect(filmTargetOf([card('p', 'import', 0, 0)], { ids: [], groupId: null }, null, null)).toBeNull();
  });
});

describe('⌘A — pick every card', () => {
  const ev = (extra: Record<string, unknown>) => ({ key: 'a', metaKey: true, target: { tagName: 'DIV', closest: () => null }, ...extra });
  const inCanvas = () => true;
  it('fires on the canvas / body, with ⌘ or Ctrl', () => {
    expect(isCanvasSelectAllKey(ev({}), inCanvas)).toBe(true);
    expect(isCanvasSelectAllKey(ev({ metaKey: false, ctrlKey: true }), inCanvas)).toBe(true);
    expect(isCanvasSelectAllKey(ev({ target: { tagName: 'BODY', closest: () => null } }), () => false)).toBe(true);
  });
  it('leaves text fields, overlays, the band, Shift/Alt and plain A alone', () => {
    expect(isCanvasSelectAllKey(ev({ target: { tagName: 'INPUT', closest: () => null } }), inCanvas)).toBe(false);
    expect(isCanvasSelectAllKey(ev({ target: { tagName: 'DIV', isContentEditable: true, closest: () => null } }), inCanvas)).toBe(false);
    expect(isCanvasSelectAllKey(ev({ target: { tagName: 'DIV', closest: () => ({}) } }), inCanvas)).toBe(false);
    expect(isCanvasSelectAllKey(ev({ shiftKey: true }), inCanvas)).toBe(false);
    expect(isCanvasSelectAllKey(ev({ metaKey: false }), inCanvas)).toBe(false);
    expect(isCanvasSelectAllKey(ev({}), () => false)).toBe(false);
  });
});

describe('FT-J2 / DF7 — reveal never lands below a readable zoom', () => {
  const canvas = { left: 0, top: 0 };
  const view = { left: 0, top: 56, right: 1280, bottom: 720 };
  it('Import + Film too wide for 0.9: pans to the Film at 0.9 instead of zooming to 0.65', () => {
    // At zoom 1: Import 120..440, Film 560..1680 (560 px wide + band). Both need 1560 px; room = 1216.
    const vp = { x: 0, y: 0, zoom: 1 };
    const next = revealViewport(vp, canvas, view, { left: 120, top: 160, right: 1680, bottom: 520 }, { left: 1120, top: 160, right: 1680, bottom: 520 })!;
    expect(next.zoom).toBe(READABLE_ZOOM);
    // The Film's centre (1400, 340) lands in the middle of the visible part (640, 388).
    expect(1400 * next.zoom + next.x).toBeCloseTo(640, 5);
    expect(340 * next.zoom + next.y).toBeCloseTo(388, 5);
  });
  it('fits both when that stays ≥ 0.9; never zooms in past the user zoom above 0.9', () => {
    const next = revealViewport({ x: 0, y: 0, zoom: 1 }, canvas, view, { left: 0, top: 100, right: 1300, bottom: 400 }, null)!;
    expect(next.zoom).toBeGreaterThanOrEqual(READABLE_ZOOM);
    expect(next.zoom).toBeLessThan(1);
    expect(revealViewport({ x: 0, y: 0, zoom: 1.5 }, canvas, view, { left: 2000, top: 100, right: 2300, bottom: 300 }, null)!.zoom).toBe(1.5);
  });
  it('visible at a readable zoom: no move; visible at 0.5: zooms in to 0.9', () => {
    expect(revealViewport({ x: 0, y: 0, zoom: 1 }, canvas, view, { left: 100, top: 200, right: 500, bottom: 400 }, null)).toBeNull();
    expect(revealViewport({ x: 0, y: 0, zoom: 0.5 }, canvas, view, { left: 100, top: 200, right: 300, bottom: 300 }, null)!.zoom).toBe(READABLE_ZOOM);
  });
});

describe('RC-J5 / FT-J8 — Film placement uses its real size and avoids plates', () => {
  it('a fresh Film is as wide as its card (≥ 520 px), not NODE_W', () => {
    expect(freshCardSize('film').w).toBeGreaterThanOrEqual(520);
  });
  it('lands clear of a plate that covers the view centre', () => {
    const size = freshCardSize('film');
    const plate = { x: 80, y: -60, w: 700, h: 420 };
    const view = { x: 0, y: -100, w: 1200, h: 700 };
    const at = newNodeSpot({ taken: [plate], size, view, anchor: null });
    const overlap = at.x < plate.x + plate.w && at.x + size.w > plate.x && at.y < plate.y + plate.h && at.y + size.h > plate.y;
    expect(overlap).toBe(false);
  });
});

describe('FT2 — "video" finds Film first', () => {
  const ADDABLE = Object.values(PIPELINE_NODE_DEFS).filter(isAddable);
  it.each(['video', 'vidéo', 'Video', 'movie'])('"%s"', (q) => {
    expect(rankNodeDefs(ADDABLE, q)[0]?.type).toBe('film');
  });
});

describe('RC-J9 — Reel presets 9:16 and 0:15', () => {
  const ctx = { defaultName: 'Untitled', creator: 'me', hardware: 'mac' };
  it('picking Reel chooses the frame and runtime; the Film seed reads them', () => {
    const draft = draftReducer(EMPTY_DRAFT, { type: 'toggle', field: 'formats', value: 'reel' });
    expect(draft.aspects).toEqual(['9:16']);
    expect(draft.runtime).toBe('15s');
    const project = projectDataFromDraft(draft, ctx);
    expect(projectFilmSeed(project)).toEqual({ format: '9:16', targetSec: 15 });
  });
  it('keeps a frame / runtime the user already chose, and unpicking Reel keeps them', () => {
    let draft = draftReducer(EMPTY_DRAFT, { type: 'toggle', field: 'aspects', value: '1:1' });
    draft = draftReducer(draft, { type: 'pick', field: 'runtime', value: '30s' });
    draft = draftReducer(draft, { type: 'toggle', field: 'formats', value: 'reel' });
    expect([draft.aspects, draft.runtime]).toEqual([['1:1'], '30s']);
    draft = draftReducer(draft, { type: 'toggle', field: 'formats', value: 'reel' });
    expect([draft.formats, draft.aspects, draft.runtime]).toEqual([[], ['1:1'], '30s']);
  });
  it('other formats only suggest (unchanged)', () => {
    const draft = draftReducer(EMPTY_DRAFT, { type: 'toggle', field: 'formats', value: 'movie' });
    expect([draft.aspects, draft.runtime]).toEqual([[], '']);
  });
});

describe('PU-J-10 — move labels name the destination', () => {
  const blocks = ['p1', 'p4', 'p7', 'p10'].map((label) => ({ entryId: `e-${label}`, label }));
  it('before the block it lands in front of, or to the end', () => {
    expect(filmMoveLabel(blocks, 'e-p10', 1)).toBe('Moved p10 before p4');
    expect(filmMoveLabel(blocks, 'e-p1', 3)).toBe('Moved p1 to the end');
    expect(filmMoveLabel(blocks, 'e-p4', 0)).toBe('Moved p4 before p1');
  });
});
