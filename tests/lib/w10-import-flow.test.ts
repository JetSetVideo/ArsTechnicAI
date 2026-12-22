/**
 * W10 lane `import` — the Import node's client flow (components/workshop/nodePanels/importFlow.ts) against the real
 * pipeline store: mixed picks split per kind + grouped, kind set through retypeNode (wires re-checked), titles,
 * skipped lines, failures, removal. fetch is mocked (no server, no paid call).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('uuid', () => ({ v4: () => `id-${Math.random().toString(36).slice(2, 10)}` }));

import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { useUserStore } from '../../stores/userStore';
import { findPort } from '@/lib/pipeline/nodePorts';
import { nodePanelFor } from '@/components/workshop/nodePanels/registry';
import '@/components/workshop/nodePanels/ImportNodePanel'; // own panel only (other lanes' panels are in flux)
import { asPicked, fileVariant, importInto, removeImported, siblingSpots } from '@/components/workshop/nodePanels/importFlow';
import type { PipelineNode } from '@/types/pipeline';

function reset() {
  usePipelineStore.setState({
    nodes: [], edges: [], pendingEdge: null, selectedId: null, openStages: [], collapsedStages: [], runningNodeIds: [],
  } as never);
  useToastStore.setState({ toasts: [] } as never);
}

const file = (name: string, body = 'x', rel = '') => asPicked(new File([body], name), rel || undefined);
const node = (id: string) => usePipelineStore.getState().nodes.find((n) => n.id === id)!;
const nodes = () => usePipelineStore.getState().nodes;

let calls: { url: string; name: string; project?: string }[] = [];
let failNames = new Set<string>();

function mockFetch() {
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    const name = decodeURIComponent(headers['x-ars-name']);
    calls.push({ url, name, project: headers['x-ars-project'] });
    if (failNames.has(name)) return new Response(JSON.stringify({ error: `${name}: broken` }), { status: 422 });
    const slug = name.replace(/\W+/g, '-');
    if (url === '/api/import/picture') {
      return new Response(JSON.stringify({ url: `/generated/imp-aaaa-${slug}.webp`, name, width: 2048, height: 1536, bytes: 1000, originalWidth: 4000, originalHeight: 3000 }));
    }
    const ext = name.split('.').pop()!.toLowerCase();
    const kind = ext === 'mp4' ? 'video' : ext === 'wav' ? 'audio' : ext === 'obj' ? '3d' : 'document';
    return new Response(JSON.stringify({
      url: `/generated/imp-bbbb-${slug}`, name, kind, format: ext, bytes: 50,
      ...(kind === 'document' ? (ext === 'pdf' && name.includes('scan') ? { textStatus: 'unread', chars: 0, pages: 1 } : { text: `text of ${name}`, textStatus: 'read', chars: 12 }) : {}),
      ...(kind === 'video' ? { durationSec: 2, width: 160, height: 120, poster: `/generated/imp-bbbb-${slug}-poster.webp` } : {}),
    }));
  }));
}

beforeEach(() => {
  reset();
  failNames = new Set();
  mockFetch();
  useUserStore.setState({ currentProject: { ...useUserStore.getState().currentProject, id: 'proj-w10-import' } } as never);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('registry', () => {
  it('import registers its panel (replaces the form) and a card face', () => {
    const entry = nodePanelFor('import');
    expect(entry?.replaceForm).toBe(true);
    expect(entry?.Card).toBeTypeOf('function');
    expect(entry?.ownsRun).toBe(true); // hides the inspector's no-op Apply; the card still says "Open"
    expect(entry?.cardRun).toBe(false); // no footer: the versions badge lives in the face strip
  });
  it('the Import card drops the film chip and catalog subtitle; the face docks at the bottom with the versions badge', () => {
    const root = join(__dirname, '..', '..');
    const card = readFileSync(join(root, 'components/workshop/PipelineNodeCard.tsx'), 'utf8');
    const face = readFileSync(join(root, 'components/workshop/nodePanels/ImportNodePanel.tsx'), 'utf8');
    const css = readFileSync(join(root, 'components/workshop/nodePanels/ImportNodePanel.module.css'), 'utf8');
    const chip = readFileSync(join(root, 'components/workshop/film/links/MakeFilmChip.tsx'), 'utf8');
    expect(chip).not.toMatch(/registerCardNote\('import'/);
    expect(card).toMatch(/node\.type === 'import' \? null/);
    expect(card).toMatch(/node\.type !== 'import'/);
    expect(face).toMatch(/<VersionsBadge node=\{node\} \/>/);
    expect(css).toMatch(/\.faceDock \{/);
    expect(card).toMatch(/node\.type === 'import' && !!active\?\.image/);
  });
});

describe('importInto — one node for every kind', () => {
  it('a mixed folder: one Import per kind, grouped under the folder name; kinds, titles, payloads, skipped', async () => {
    const origin = usePipelineStore.getState().addNode('import', { at: { x: 100, y: 100 } })!;
    const pick = [
      file('SKU2.png', 'p', 'W50/SKU2.png'), file('SKU10.png', 'p', 'W50/SKU10.png'),
      file('SKU2_spec.pdf', 'd', 'W50/SKU2_spec.pdf'), file('notes.txt', 'd', 'W50/notes.txt'),
      file('clip.mp4', 'v', 'W50/clip.mp4'), file('.DS_Store', 'h', 'W50/.DS_Store'),
    ];
    const r = await importInto(origin.id, pick, { folder: true });
    expect(r.imported).toBe(5);
    expect(r.nodeIds).toHaveLength(3);
    expect(calls.every((c) => c.project === 'proj-w10-import')).toBe(true);
    expect(calls.filter((c) => c.url === '/api/import/picture').map((c) => c.name).sort()).toEqual(['SKU10.png', 'SKU2.png']);

    const o = node(origin.id);
    expect(o.params.kind).toBe('pictures');
    expect(o.title).toBe('Import · 2 pictures');
    expect(findPort(o, 'out', 'out')?.type).toBe('image-set');
    expect(o.variants.map((v) => v.label)).toEqual(['SKU2.png', 'SKU10.png']); // folder order, first in front
    expect(o.variants[0].meta).toMatchObject({ path: 'W50/SKU2.png', originalWidth: 4000 });
    expect(o.params.skipped).toEqual([{ name: 'W50/.DS_Store', reason: 'hidden file' }]);
    expect(o.params.pick).toEqual({ picture: 2, video: 1, document: 2 });

    const [video, docs] = r.nodeIds.slice(1).map(node);
    expect(video.params.kind).toBe('video');
    expect(video.title).toBe('clip.mp4');
    expect(findPort(video, 'out', 'out')?.type).toBe('video');
    expect(video.variants[0]).toMatchObject({ label: 'clip.mp4', meta: { url: '/generated/imp-bbbb-clip-mp4', durationSec: 2, poster: expect.any(String) } });
    expect(video.variants[0].image).toBeUndefined();
    expect(docs.params.kind).toBe('document');
    expect(docs.title).toBe('Import · 2 documents');
    expect(findPort(docs, 'out', 'out')?.type).toBe('text');
    expect(docs.variants.map((v) => [v.label, v.text])).toEqual([['notes.txt', 'text of notes.txt'], ['SKU2_spec.pdf', 'text of SKU2_spec.pdf']]);
    expect(docs.params.skipped).toEqual([]);

    // Grouped: the three share one plate named after the folder; new cards sit free beside the origin, not on it.
    const cluster = o.clusterId;
    expect(cluster).toBeTruthy();
    expect([video, docs].every((n) => n.clusterId === cluster)).toBe(true);
    expect(o.clusterTitle ?? o.clusterParents?.at(-1)?.title).toBe('W50');
    expect(new Set([o, video, docs].map((n) => `${n.x},${n.y}`)).size).toBe(3);
  });

  it('an empty node that a wire typed as picture takes the first kind it gets and drops the misfit wire', async () => {
    const st = usePipelineStore.getState();
    const imp = st.addNode('import')!;
    st.retypeNode(imp.id, { kind: 'picture' });
    const edit = usePipelineStore.getState().addNode('image-edit')!;
    usePipelineStore.getState().startEdge(imp.id, 'out', 'image', 'out');
    expect(usePipelineStore.getState().completeEdge(edit.id, 'image', 'image', 'in')).toBe(true);
    await new Promise((r) => setTimeout(r, 200)); // let the setup settle into its own undo step
    await importInto(imp.id, [file('take.wav', 'a')]);
    expect(node(imp.id).params.kind).toBe('audio');
    expect(usePipelineStore.getState().edges).toHaveLength(0);
    const toast = useToastStore.getState().toasts.find((t) => t.title === '1 link removed');
    expect(toast?.message).toContain('take.wav changed what it sends'); // renamed before the retype
    // The whole import is ONE undo step: undo gives back the empty picture node AND its wire.
    await new Promise((r) => setTimeout(r, 200));
    usePipelineStore.getState().undo();
    expect(node(imp.id).variants).toHaveLength(0);
    expect(node(imp.id).params.kind).toBe('picture');
    expect(usePipelineStore.getState().edges).toHaveLength(1);
    expect(nodes().filter((n) => n.type === 'import')).toHaveLength(1);
  });

  it('a node already holding pictures keeps its wires: other kinds go to new cards; same kind appends', async () => {
    const st = usePipelineStore.getState();
    const imp = st.addNode('import', { at: { x: 0, y: 0 } })!;
    await importInto(imp.id, [file('a.png')]);
    expect(node(imp.id)).toMatchObject({ title: 'a.png', params: { kind: 'picture' } });
    const gen = usePipelineStore.getState().addNode('generate')!;
    usePipelineStore.getState().startEdge(imp.id, 'out', 'image', 'out');
    expect(usePipelineStore.getState().completeEdge(gen.id, 'pictures', 'image-set', 'in')).toBe(true);

    usePipelineStore.getState().renameNode(imp.id, 'Hero shots'); // a user rename wins from now on
    await importInto(imp.id, [file('b.png'), file('spec.md')]);
    const after = node(imp.id);
    expect(after.params.kind).toBe('pictures');
    expect(after.title).toBe('Hero shots');
    expect(after.variants).toHaveLength(2);
    expect(usePipelineStore.getState().edges).toHaveLength(1); // image → image-set still fits
    expect(usePipelineStore.getState().edges[0].type).toBe('image-set');
    const doc = nodes().find((n) => n.type === 'import' && n.params.kind === 'document')!;
    expect(doc.title).toBe('spec.md');
    expect(doc.clusterId).toBe(after.clusterId);
    expect(after.params.pick).toEqual({ picture: 1, document: 1 });
  });

  it('only docs into a picture node: the docs get their own card; the skipped are reported on the card used', async () => {
    const imp = usePipelineStore.getState().addNode('import', { at: { x: 0, y: 0 } })!;
    await importInto(imp.id, [file('a.png')]);
    await importInto(imp.id, [file('scan.pdf'), file('x.psd')]);
    expect(node(imp.id).params.skipped).toEqual([{ name: 'x.psd', reason: '.psd not supported' }]);
    const doc = nodes().find((n) => n.params.kind === 'document')!;
    expect(doc.variants[0].meta).toMatchObject({ textStatus: 'unread' });
    expect(doc.variants[0].text).toBeUndefined();
  });

  it('failed uploads are listed as skipped (upload failed) with an error toast; nothing-to-import picks say why', async () => {
    failNames = new Set(['bad.png']);
    const imp = usePipelineStore.getState().addNode('import', { at: { x: 0, y: 0 } })!;
    await importInto(imp.id, [file('ok.png'), file('bad.png')]);
    expect(node(imp.id).variants).toHaveLength(1);
    expect(node(imp.id).params.kind).toBe('picture');
    expect(node(imp.id).params.skipped).toEqual([{ name: 'bad.png', reason: 'upload failed' }]);
    expect(useToastStore.getState().toasts.some((t) => t.title === 'Some files did not import')).toBe(true);

    const empty = usePipelineStore.getState().addNode('import', { at: { x: 600, y: 0 } })!;
    const r = await importInto(empty.id, [file('.DS_Store'), file('a.xyz')]);
    expect(r.imported).toBe(0);
    expect(node(empty.id).params.kind).toBeUndefined();
    expect(node(empty.id).params.skipped).toHaveLength(2);
    expect(useToastStore.getState().toasts.some((t) => t.title === 'Nothing to import')).toBe(true);
  });

  it('a pick that all fails leaves no empty extra cards', async () => {
    failNames = new Set(['clip.mp4']);
    const imp = usePipelineStore.getState().addNode('import', { at: { x: 0, y: 0 } })!;
    await importInto(imp.id, [file('a.png'), file('clip.mp4')]);
    expect(nodes().filter((n) => n.type === 'import')).toHaveLength(1);
    expect(node(imp.id).clusterId).toBeFalsy();
  });
});

describe('removeImported — the kind follows what is left', () => {
  it('pictures → picture → empty (data); auto title follows', async () => {
    const imp = usePipelineStore.getState().addNode('import', { at: { x: 0, y: 0 } })!;
    await importInto(imp.id, [file('a.png'), file('b.png')]);
    expect(node(imp.id).params.kind).toBe('pictures');
    removeImported(imp.id, node(imp.id).variants[0].id);
    expect(node(imp.id)).toMatchObject({ title: 'b.png', params: { kind: 'picture' } });
    removeImported(imp.id, node(imp.id).variants[0].id);
    expect(node(imp.id).params.kind).toBe('');
    expect(node(imp.id).title).toBe('Import');
    expect(findPort(node(imp.id), 'out', 'out')?.type).toBe('data');
  });
});

describe('helpers', () => {
  it('fileVariant: document text; media url only', () => {
    expect(fileVariant({ url: '/generated/x.txt', name: 'x.txt', kind: 'document', format: 'txt', bytes: 3, text: 'abc', textStatus: 'read', chars: 3 }))
      .toEqual({ label: 'x.txt', text: 'abc', meta: { imported: true, sourceKind: 'file', kind: 'document', url: '/generated/x.txt', name: 'x.txt', format: 'txt', bytes: 3, textStatus: 'read', chars: 3 } });
    const v = fileVariant({ url: '/generated/c.mp4', name: 'c.mp4', kind: 'video', format: 'mp4', bytes: 9, durationSec: 1 }, 'F/c.mp4');
    expect(v.text).toBeUndefined();
    expect(v.meta).toMatchObject({ url: '/generated/c.mp4', durationSec: 1, path: 'F/c.mp4' });
  });

  it('siblingSpots: below the origin, never on another card; null for lane cards', () => {
    const origin = { id: 'o', type: 'import', inLane: false, x: 0, y: 0, params: {} } as unknown as PipelineNode;
    const blocker = { id: 'b', type: 'import', inLane: false, x: 0, y: 232, params: {} } as unknown as PipelineNode;
    const spots = siblingSpots(origin, [blocker], 2)!;
    expect(spots).toHaveLength(2);
    expect(spots.some((s) => s.x === 0 && s.y === 232)).toBe(false);
    expect(new Set(spots.map((s) => `${s.x},${s.y}`)).size).toBe(2);
    expect(siblingSpots({ ...origin, inLane: true } as PipelineNode, [], 1)).toBeNull();
  });
});
