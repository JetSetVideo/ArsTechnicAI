// R13 lane WIRING — pure decisions behind the few-click paths into a Film (SPEC D3/D10, F-01, F-10).
import { describe, expect, it } from 'vitest';
import { PIPELINE_NODE_DEFS, linkCandidates } from '@/lib/pipeline/catalog';
import { isAddable } from '@/lib/pipeline/nodeDisplay';
import { intentType, rankNodeDefs } from '@/lib/pipeline/addMenuSearch';
import { STARTER_BLUEPRINTS, WORKFLOW_GROUPS, compileBlueprint, specToBlueprint } from '@/lib/pipeline/blueprintBridge';
import { portWord } from '@/components/workshop/flow/wireRefusal';
import { filmShortcut, shortcutBlocked } from '@/components/workshop/flow/useFilmShortcuts';
import { filmRequestOf } from '@/components/workshop/film/links/filmActions';
import { filmRibbons } from '@/components/workshop/film/links/FilmGroupLinks';
import { PORT_COLORS } from '@/components/workshop/geometry';
import type { PipelineNode } from '@/types/pipeline';

const ADDABLE = Object.values(PIPELINE_NODE_DEFS).filter(isAddable);

function card(id: string, type: string, x: number, y: number, extra: Partial<PipelineNode> = {}): PipelineNode {
  return { id, type, stage: 'visual', title: id, slot: 0, params: {}, status: 'idle', variants: [], inLane: false, x, y, ...extra } as PipelineNode;
}

describe('R13 wiring — Add node search (F-01)', () => {
  const queries = ['film', 'timeline', 'montage', 'cut', 'clip', 'edit', 'reel', 'animatic', 'sequence', 'export video', 'séquence', 'Séquence', 'timel'];
  it.each(queries)('"%s" ranks Film first', (query) => {
    expect(rankNodeDefs(ADDABLE, query)[0]?.type).toBe('film');
  });

  it('never offers the legacy Sequence card', () => {
    expect(ADDABLE.some((def) => def.type === 'sequence')).toBe(false);
    expect(rankNodeDefs(ADDABLE, 'sequence').some((def) => def.type === 'sequence')).toBe(false);
  });

  it('leaves other searches alone', () => {
    expect(intentType('prompt')).toBeNull();
    expect(intentType('cu')).toBeNull();
    expect(rankNodeDefs(ADDABLE, 'prompt')[0]?.type).toBe('prompt');
  });
});

describe('R13 wiring — link wheel and ports', () => {
  it.each(['image', 'image-set', 'video'])('a %s wire offers Film', (type) => {
    const montage = linkCandidates(type, 'input', 'visual').filter((c) => c.stage === 'assembly');
    expect(montage[0]?.type).toBe('film');
  });

  it('names and colours the media port', () => {
    expect(portWord('media')).toBe('picture or video');
    expect(PORT_COLORS.media).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

describe('R13 wiring — starters', () => {
  it('appends the two Film starters at the END and they compile wired', () => {
    const ids = STARTER_BLUEPRINTS.map((s) => s.id);
    expect(ids.slice(-2)).toEqual(['bp-film-from-folder', 'bp-film-storyboard']);
    expect(ids[0]).toBe('bp-starter-key-visual');
    expect(WORKFLOW_GROUPS.some((g) => g.id === 'film')).toBe(true);
    for (const spec of STARTER_BLUEPRINTS.slice(-2)) {
      const compiled = compileBlueprint(specToBlueprint(spec));
      expect(compiled.warnings, spec.id).toEqual([]);
      const film = compiled.nodes.find((n) => n.type === 'film')!;
      expect(compiled.edges.some((e) => e.to === film.id && e.toPort === 'media'), spec.id).toBe(true);
    }
  });
});

describe('R13 wiring — keys (power-user §6)', () => {
  const key = (k: string, extra: Partial<Parameters<typeof shortcutBlocked>[0]> = {}) => ({
    key: k, shiftKey: false, metaKey: false, ctrlKey: false, altKey: false, repeat: false, defaultPrevented: false, target: null, ...extra,
  });
  const el = (tag: string, owner: string | null = null, editable = false) => ({
    tagName: tag, isContentEditable: editable, closest: (sel: string) => (owner && sel.includes(owner) ? {} : null),
  }) as unknown as EventTarget;

  it('maps F, N and / (no Shift for letters)', () => {
    expect(filmShortcut('f', false)).toBe('film');
    expect(filmShortcut('F', false)).toBe('film');
    expect(filmShortcut('n', false)).toBe('add-node');
    expect(filmShortcut('/', true)).toBe('add-node');
    expect(filmShortcut('F', true)).toBe('film-band');
    expect(filmShortcut('N', true)).toBeNull();
    expect(filmShortcut('g', false)).toBeNull();
  });

  it('is guarded like ⌘G', () => {
    expect(shortcutBlocked(key('f', { metaKey: true }))).toBe(true);
    expect(shortcutBlocked(key('f', { ctrlKey: true }))).toBe(true);
    expect(shortcutBlocked(key('f', { altKey: true }))).toBe(true);
    expect(shortcutBlocked(key('f', { target: el('INPUT') }))).toBe(true);
    expect(shortcutBlocked(key('f', { target: el('TEXTAREA') }))).toBe(true);
    expect(shortcutBlocked(key('f', { target: el('DIV', null, true) }))).toBe(true);
    expect(shortcutBlocked(key('f', { target: el('DIV', '[data-layer-tree]') }))).toBe(true);
    expect(shortcutBlocked(key('f', { target: el('DIV', '[data-film-band]') }))).toBe(true);
    expect(shortcutBlocked(key('f', { target: el('DIV', '[data-film-editor]') }))).toBe(true);
    expect(shortcutBlocked(key('f', { target: el('DIV') }))).toBe(false);
  });
});

describe('R13 wiring — selection → film request', () => {
  const nodes = [
    card('b', 'import', 400, 10), card('a', 'import', 0, 40), card('c', 'import', 0, 400), card('film1', 'film', 900, 0),
  ];
  it('sends picked cards in reading order and targets a picked Film', () => {
    const req = filmRequestOf(nodes, { ids: ['c', 'film1', 'b', 'a'], groupId: null });
    expect(req.sources.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(req.filmId).toBe('film1');
  });
  it('sends a selected group as one block', () => {
    expect(filmRequestOf(nodes, { ids: [], groupId: 'g1' }).sources).toEqual([{ kind: 'group', id: 'g1' }]);
  });
});

describe('R13 wiring — group ribbons (D3)', () => {
  it('draws one ribbon per group entry, plate → Film', () => {
    const frame = { x: 0, y: 0, w: 600, h: 300 };
    const nodes = [
      card('p1', 'import', 40, 60, { clusterId: 'g1', clusterTitle: 'Seq 1', clusterFrame: frame }),
      card('film1', 'film', 900, 0, {
        params: { film: { v: 1, fps: 24, stillSec: 3, entries: [{ id: 'e1', source: { kind: 'group', id: 'g1' }, timing: 'auto', transition: 'cut' }] } },
      }),
    ];
    const ribbons = filmRibbons(nodes);
    expect(ribbons).toHaveLength(1);
    expect(ribbons[0]).toMatchObject({ groupId: 'g1', filmId: 'film1', end: { x: 900 } });
    expect(ribbons[0].d.startsWith('M ')).toBe(true);
    expect(filmRibbons([nodes[0]])).toEqual([]);
  });
});
