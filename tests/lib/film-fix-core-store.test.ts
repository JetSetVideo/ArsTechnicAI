// R13 FIX lane FX-CORE — store + migration findings: SB-J1 height, SB-J4/DF10 append order, SB-J6 label,
// ST-J-1/DF5 freshness + labels, DF3 seeding, ST-J-4 migration notices, ST-J-7 restore label.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useProjectsStore } from '../../stores/projectsStore';
import { PIPELINE_NODE_DEFS } from '../../lib/pipeline/catalog';
import { quoteRun } from '../../lib/pipeline/runQuote';
import { filmDocOf } from '../../lib/film/model';
import { filmLayoutOf } from '../../lib/film/layout';
import { importOrder } from '../../lib/film/entries';
import { migrateFilm } from '../../lib/film/migrate';
import type { PipelineEdge, PipelineNode, SceneRef } from '../../types/pipeline';
import { ids, importOf, node, pic } from './film-fixtures';

const S = () => usePipelineStore.getState();
const settle = () => vi.advanceTimersByTime(1000);
const filmOf = (id: string) => S().nodes.find((n) => n.id === id)!;
const seed = (nodes: PipelineNode[]) => { usePipelineStore.setState({ nodes, edges: [] }); settle(); };
const plate = { x: 0, y: 0, w: 900, h: 300 };
const inG = (x: number) => ({ clusterId: 'G', clusterTitle: 'Blues', clusterFrame: plate, x, y: 40 });

describe('FX-CORE · DF10 import append order (SB-J4)', () => {
  it('a later import joins at the END; files stay in file order inside each import', () => {
    const at = (id: string, name: string, t: number) => pic(id, name, { createdAt: t });
    // stack as the store keeps it: newest import first, each import reversed (variants[0] = its first file)
    const stack = [at('p10', 'panel10', 90_000), at('p4', 'panel4', 1_000), at('p5', 'panel5', 1_000), at('p6', 'panel6', 1_000)];
    expect(importOrder(stack).map((v) => v.label)).toEqual(['panel4', 'panel5', 'panel6', 'panel10']);
    const two = [at('b1', 'b1', 50_000), at('b2', 'b2', 50_001), at('a1', 'a1', 10), at('a2', 'a2', 11)];
    expect(importOrder(two).map((v) => v.label)).toEqual(['a1', 'a2', 'b1', 'b2']);
  });
});

describe('FX-CORE · store', () => {
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); });

  it('SB-J1: a Film made by addToFilm gets the def height (not 200)', () => {
    seed([importOf('imp', ['a.jpg', 'b.jpg'])]);
    const r = S().addToFilm([{ kind: 'node', id: 'imp' }])!;
    expect(filmOf(r.filmId).height).toBe(PIPELINE_NODE_DEFS.film.defaultHeight);
    expect(filmOf(r.filmId).height).toBeGreaterThanOrEqual(300);
  });

  it('DF3: a new Film takes the project frame + runtime into its doc (addNode and addToFilm)', () => {
    useProjectsStore.setState({ projects: [{ id: 'p-reel', name: 'Reel', aspectRatio: '9:16', length: '15s', createdAt: 1, modifiedAt: 1, assetCount: 0, tags: [], isFavorite: false } as never] });
    usePipelineStore.setState({ currentProjectId: 'p-reel' });
    const f = S().addNode('film', { at: { x: 0, y: 0 } })!;
    expect(filmDocOf(f)).toMatchObject({ format: '9:16', targetSec: 15 });
    seed([...S().nodes, importOf('imp', ['a.jpg'])]);
    usePipelineStore.setState({ nodes: S().nodes.filter((n) => n.type !== 'film') });
    const r = S().addToFilm([{ kind: 'node', id: 'imp' }])!;
    expect(filmDocOf(filmOf(r.filmId))).toMatchObject({ format: '9:16', targetSec: 15 });
    usePipelineStore.setState({ currentProjectId: null });
    useProjectsStore.setState({ projects: [] });
  });

  it('ST-J-1 / DF5: a group-linked Film goes stale when its group gains a card; rerun unchanged = no step', async () => {
    seed([importOf('a', ['a.jpg'], inG(20))]);
    const f = S().addNode('film', { at: { x: 1200, y: 0 } })!;
    settle();
    S().addGroupToFilm('G', { filmId: f.id });
    settle();
    await S().runNode(f.id, 'k');
    settle();
    expect(S().undoLabel).toBe('Updated the Film timeline');
    const quote = () => quoteRun(S().nodes, S().edges).nodes[f.id];
    expect(quote()?.action).toBe('skip');
    const depth = S().undoDepth;
    await S().runNode(f.id, 'k');
    settle();
    expect(S().undoDepth).toBe(depth);
    // a 2nd card joins the plate → the Film's cut changed → Run all re-runs it
    usePipelineStore.setState({ nodes: [...S().nodes, importOf('b', ['b.jpg'], inG(320))] });
    settle();
    expect(quote()?.action).toBe('run');
    await S().runNode(f.id, 'k');
    expect(filmOf(f.id).variants).toHaveLength(2);
    expect((filmOf(f.id).variants[0].meta?.film as { clips: unknown[] }).clips).toHaveLength(2);
  });

  it('DF5: addFilmExport = one step "Exported <Film> to <file>"', () => {
    const f = S().addNode('film', { at: { x: 0, y: 0 } })!;
    settle();
    S().addFilmExport(f.id, { label: 'Export', layers: [], meta: { kind: 'video', name: 'film-reel-2.mp4', exported: true } });
    settle();
    expect(S().undoLabel).toBe('Exported Film to film-reel-2.mp4');
  });

  it('SB-J6: pictures imported into a card that re-titles itself say "Imported N picture(s) into …"', () => {
    seed([importOf('imp', ['a.jpg', 'b.jpg', 'c.jpg'], { title: 'Import · 3 pictures' })]);
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id !== 'imp' ? n : {
      ...n, title: 'Import · 4 pictures', variants: [pic('imp-p4', 'd.jpg'), ...n.variants],
    })) });
    settle();
    expect(S().undoLabel).toBe('Imported 1 picture into Import · 4 pictures');
  });

  it('ST-J-7: restoring a saved version is labelled by its name, 1 step', async () => {
    const payload = { name: 'Before notes', nodes: [importOf('imp', ['a.jpg'])], edges: [], scenes: [] };
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify(payload), { status: 200 })) as typeof fetch;
    try {
      await S().loadSnapshot('p', 's');
    } finally { globalThis.fetch = realFetch; }
    settle();
    expect(S().undoLabel).toBe('Restored saved version “Before notes”');
  });
});

describe('FX-CORE · ST-J-4 migration keeps or announces', () => {
  function draft(): { nodes: PipelineNode[]; edges: PipelineEdge[]; scenes: SceneRef[] } {
    const imp = importOf('imp', ['p1.jpg', 'p2.jpg'], { x: 0, y: 0 });
    const old = importOf('old', ['o1.jpg'], { x: 0, y: 900 });
    const notes = node('txt', 'prompt', [{ id: 't1', label: 't', createdAt: 1, text: 'hello' }], { title: 'Notes', x: 0, y: 300 });
    const shots = node('shots', 'shotlist-gen', [], { x: 0, y: 600 });
    const seq = node('seq', 'sequence', [], {
      stage: 'assembly', title: 'Sequence', x: 900, y: 100,
      params: { defaultTransition: 'dissolve', transitionDuration: 0.5, pacingCurve: 'ease-in' },
    });
    const edges: PipelineEdge[] = [
      { id: 'e1', from: 'imp', fromPort: 'out', to: 'seq', toPort: 'clips', type: 'image-set' },
      { id: 'e2', from: 'shots', fromPort: 'shotlist', to: 'seq', toPort: 'shotlist', type: 'shotlist' },
    ];
    const scenes: SceneRef[] = [
      { id: 's1', nodeId: 'txt', variantId: 't1', label: 'notes', duration: 3, transition: 'cut' },
      { id: 's2', nodeId: 'old', variantId: 'old-p1', label: 'o1', duration: 2, transition: 'cut' },
    ];
    return { nodes: [imp, old, notes, shots, seq], edges, scenes };
  }
  it('shot-list wire + text-card scene + dropped settings are named in ONE notice; no empty block', () => {
    const d = draft();
    const out = migrateFilm(d.nodes, d.edges, d.scenes, { newId: ids });
    expect(out.notice?.title).toBe('Converted to Film');
    expect(out.notice?.detail).toContain('A shot-list link was removed');
    expect(out.notice?.detail).toContain('no picture or video: Notes');
    expect(out.notice?.detail).toContain('pacing curve');
    const f = out.nodes.find((n) => n.id === 'seq')!;
    const layout = filmLayoutOf(f, out.nodes, out.edges);
    expect(layout.blocks.some((b) => b.missing)).toBe(false);
    expect(f.params.defaultTransition).toBeUndefined();
  });
  it('the sequence default transition (+ duration) lands on its wire blocks, not on migrated scenes', () => {
    const d = draft();
    const out = migrateFilm(d.nodes, d.edges, d.scenes, { newId: ids });
    const entries = filmDocOf(out.nodes.find((n) => n.id === 'seq')!).entries;
    const scene = entries.find((e) => e.variantId === 'old-p1')!;
    const wired = entries.find((e) => !e.variantId)!;
    expect(scene.transition).toBe('cut');
    expect(wired).toMatchObject({ transition: 'dissolve', transitionSec: 0.5 });
  });
});
