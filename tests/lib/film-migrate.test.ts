import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { migrateFilm } from '../../lib/film/migrate';
import { filmDocOf } from '../../lib/film/model';
import { filmLayoutOf } from '../../lib/film/layout';
import { pipelineStorageKey, usePipelineStore } from '../../stores/pipelineStore';
import type { PipelineEdge, PipelineNode, SceneRef } from '../../types/pipeline';
import { ids, importOf, node, video } from './film-fixtures';

function oldDraft(): { nodes: PipelineNode[]; edges: PipelineEdge[]; scenes: SceneRef[] } {
  const imp = importOf('imp', ['p1.jpg', 'p2.jpg', 'p3.jpg'], { x: 0, y: 0 });
  const clip = node('vid', 'import', [video('vv', 'shot.mp4', 2)], { params: { kind: 'video' }, x: 0, y: 300 });
  const shots = node('shots', 'shotlist-gen', [], { x: 0, y: 600 });
  const seq = node('seq', 'sequence', [], { stage: 'assembly', title: 'Sequence', x: 900, y: 100, params: { defaultTransition: 'dissolve' } });
  const edges: PipelineEdge[] = [
    { id: 'e1', from: 'vid', fromPort: 'out', to: 'seq', toPort: 'clips', type: 'video' },
    { id: 'e2', from: 'shots', fromPort: 'shotlist', to: 'seq', toPort: 'shotlist', type: 'shotlist' },
  ];
  const scenes: SceneRef[] = [
    { id: 's1', nodeId: 'imp', variantId: 'imp-p3', label: 'imp v3', duration: 2, transition: 'cut' },
    { id: 's2', nodeId: 'imp', variantId: 'imp-p1', label: 'imp v1', duration: 4.5, transition: 'dissolve', note: 'hold' },
    { id: 's3', nodeId: 'imp', variantId: 'imp-p2', label: 'imp v2', duration: 1.5, transition: 'cut' },
  ];
  return { nodes: [imp, clip, shots, seq], edges, scenes };
}

describe('R13 film · F-08 migration (pure)', () => {
  it('3 scenes + a sequence → one Film (same id/position), entries in scene order with exact versions + durations', () => {
    const { nodes, edges, scenes } = oldDraft();
    const out = migrateFilm(nodes, edges, scenes, { newId: ids });
    expect(out.scenes).toEqual([]);
    const films = out.nodes.filter((n) => n.type === 'film');
    expect(films).toHaveLength(1);
    expect(films[0]).toMatchObject({ id: 'seq', x: 900, y: 100, title: 'Film', stage: 'assembly' });
    expect(out.nodes.some((n) => n.type === 'sequence')).toBe(false);
    // clips → media kept, shotlist dropped, scene card wired into media
    expect(out.edges.filter((e) => e.to === 'seq').map((e) => [e.from, e.toPort]).sort()).toEqual([['imp', 'media'], ['vid', 'media']]);
    const doc = filmDocOf(films[0]);
    expect(doc.entries.map((e) => e.variantId ?? e.source.id)).toEqual(['imp-p3', 'imp-p1', 'imp-p2', 'vid']);
    const layout = filmLayoutOf(films[0], out.nodes, out.edges);
    expect(layout.clips.map((c) => c.frames / 24)).toEqual([2, 4.5, 1.5, 2]);
    expect(doc.entries[1]).toMatchObject({ transition: 'dissolve', note: 'hold' });
  });

  it('scenes without any sequence/Film get a new Film to the right; nothing to migrate → same arrays', () => {
    const { nodes, scenes } = oldDraft();
    const plain = nodes.filter((n) => n.type !== 'sequence');
    const out = migrateFilm(plain, [], scenes, { newId: ids });
    const f = out.nodes.find((n) => n.type === 'film')!;
    expect(f.x).toBeGreaterThan(292);
    expect(filmDocOf(f).entries).toHaveLength(3);
    const none = migrateFilm(plain, [], [], { newId: ids });
    expect(none.nodes).toBe(plain);
    expect(none.changed).toBe(false);
  });
});

describe('R13 film · F-08 through the store load path: 0 undo steps', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    usePipelineStore.getState().clearAll();
    vi.advanceTimersByTime(3000);
    vi.useRealTimers();
  });

  it('loads an old draft from the cache: one Film with 3 entries, no undo step, no sync write after load', async () => {
    const draft = oldDraft();
    localStorage.setItem(pipelineStorageKey('proj-film-mig'), JSON.stringify({ ...draft, viewport: { x: 0, y: 0, zoom: 1 } }));
    await usePipelineStore.getState().loadForProject('proj-film-mig', 'Film migration');
    const after = usePipelineStore.getState();
    const films = after.nodes.filter((n) => n.type === 'film');
    expect(films).toHaveLength(1);
    expect(filmDocOf(films[0]).entries.slice(0, 3).map((e) => e.variantId)).toEqual(['imp-p3', 'imp-p1', 'imp-p2']);
    expect(after.scenes).toEqual([]);
    const nodesRef = after.nodes;
    vi.advanceTimersByTime(1000);
    expect(usePipelineStore.getState().undoDepth).toBe(0);
    expect(usePipelineStore.getState().nodes).toBe(nodesRef);
  });
});
