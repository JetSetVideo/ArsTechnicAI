// R15.2 lane INGEST — CH-9c / E3: legacy data-URL pictures are moved into the library ONCE, the card version is rewritten
// in one labelled undo step, an accepted wired ref is never dropped, canvas drops make unified Import cards.
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '@/stores/pipelineStore';
import { consistentBibleNodes } from '@/lib/pipeline/bibleSync';
import { nodeFingerprint } from '@/lib/pipeline/runQuote';
import { bibleOf, reconcileWiredOutcome, wiredBibleInputs, withBible, type CharacterBible } from '@/lib/bible';
import {
  heldUploadFor, legacyPicturesToPromote, libraryNameFor, promotedVariant, waitingLine, waitingRefsOf, withPromotedPicture,
} from '@/lib/pipeline/legacyPictures';
import {
  installLegacyPromotion, promoteLegacyPicture, promotionFailuresFor, setPromoteDeps, type PromoteDeps,
} from '@/components/workshop/import/promotePicture';
import { withCharacterVersion } from '@/lib/pipeline/characterRefs';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { edge, mara, node } from './bible-fixtures';

const repo = resolve(__dirname, '../..');
const src = (p: string) => readFileSync(resolve(repo, p), 'utf8');
const DATA = 'data:image/webp;base64,UklGRiQiAABXRUJQVlA4WAoAAAAgAAAAnQAA0QAA';
const FILE = '/generated/imp-0123456789abcdef-Portrait_Louis_Robert_Pelletier_expanded_158x210_4.webp';

/** The user's scene (draft proj-1ed38934…, Dec 17): legacy image-import (Explorer drop, data URL) → Character refs → Sheet. */
function userScene(bible: CharacterBible = { ...mara(), name: 'New characte', refs: [] }): { nodes: PipelineNode[]; edges: PipelineEdge[] } {
  const imp = node('imp', 'image-import', [{
    id: 'iv1', label: 'imp-6b4375af79c7b00e-Portrait_Louis_Robert_Pelletier_expanded_158x210_4.webp', createdAt: 5, updatedAt: 5, image: DATA,
    meta: { ingest: { bytes: 8748, width: 158, height: 210, downscaled: false, metadataStripped: true, source: 'explorer', warnings: [] } },
  }], { title: 'Portrait_Louis_Robert_Pelletier_expanded_158x210_4', params: { file: DATA } });
  // The Character has its working version (as on the user's canvas), so the Sheet's fingerprint reads it.
  const char = withCharacterVersion(withBible(node('c', 'character-profile', [], { title: 'Character' }), bible), () => 'cv1', 7);
  const sheet = node('sheet', 'character-sheet-gen', [{ id: 'sv1', label: 'v1', createdAt: 9, image: 'data:image/jpeg;base64,/9j/4AAQ', meta: { runKey: 'x' } }]);
  return {
    nodes: [char, sheet, imp],
    edges: [edge('imp', 'c', 'refs', 'image', 'image'), edge('c', 'sheet', 'character', 'character', 'character')],
  };
}

describe('legacyPictures (pure)', () => {
  it('finds the wired legacy picture once, with a clean upload name; never a Sheet output', () => {
    const { nodes, edges } = userScene();
    const todo = legacyPicturesToPromote(nodes, edges);
    expect(todo).toHaveLength(1);
    expect(todo[0]).toMatchObject({ nodeId: 'imp', variantId: 'iv1', feeds: ['c'], name: 'Portrait_Louis_Robert_Pelletier_expanded_158x210_4.webp' });
    expect(waitingRefsOf('c', nodes, edges)).toEqual(['Portrait_Louis_Robert_Pelletier_expanded_158x210_4.webp']);
  });
  it('library names drop one or two imp-<sha> prefixes and never use "v1"', () => {
    expect(libraryNameFor({ label: 'imp-afe2c5b1994d6656-imp-6b4375af79c7b00e-Portrait.webp' })).toBe('Portrait.webp');
    expect(libraryNameFor({ label: 'v1' }, 'Character Sheet')).toBe('Character Sheet');
  });
  it('the promoted version keeps id, label and dates; params.file follows; SAME array when the data URL changed meanwhile', () => {
    const { nodes } = userScene();
    const out = withPromotedPicture(nodes, 'imp', 'iv1', DATA, { url: FILE, width: 158, height: 210, bytes: 8000 });
    const imp = out.find((n) => n.id === 'imp')!;
    expect(imp.params.file).toBe(FILE);
    expect(imp.variants[0]).toMatchObject({ id: 'iv1', image: FILE, createdAt: 5, updatedAt: 5, meta: { promotedFrom: 'data', width: 158, height: 210, name: 'Portrait_Louis_Robert_Pelletier_expanded_158x210_4.webp' } });
    expect(withPromotedPicture(nodes, 'imp', 'iv1', 'data:image/png;base64,OTHER', { url: FILE })).toBe(nodes);
    expect(promotedVariant(nodes[2].variants[0], { url: FILE }).meta?.width).toBe(158); // from the ingest meta
  });
  it('reuses the held-pictures copy by key (not gone, library only)', () => {
    const held = [{ key: 'data:1:a', src: '/generated/imp-a.webp', gone: true }, { key: 'data:1:a', src: '/generated/imp-b.webp' }];
    expect(heldUploadFor(held, 'data:1:a')).toBe('/generated/imp-b.webp');
    expect(heldUploadFor(held, 'data:2:z')).toBeNull();
  });
  it('status words (plain, no ids)', () => {
    expect(waitingLine(1)).toBe('1 picture waiting for the library…');
    expect(waitingLine(2)).toBe('2 pictures waiting for the library…');
    expect(waitingLine(1, [{ name: 'a.webp', reason: 'not a picture' }])).toBe('1 picture could not be added: not a picture');
    expect(waitingLine(0)).toBe('');
  });
});

describe('CH-9c · an accepted wired ref is never dropped because its source is a data URL', () => {
  it('repro ch9c.ts: wiredRefs 1 → refsAfter 1 (was 0), id + URL kept, named as waiting (not refused)', () => {
    const accepted: CharacterBible = { ...mara(), refs: [{ id: 'ref-mxrafnum211zx', url: '/generated/imp-6b43-Portrait.webp', tags: {}, source: 'wired', link: { nodeId: 'imp', variantId: 'iv1' }, name: 'Portrait.webp' }] };
    const { nodes, edges } = userScene(accepted);
    const out = reconcileWiredOutcome(accepted, wiredBibleInputs('c', nodes, edges));
    expect(out.bible).toBe(accepted);
    expect(out.refused).toEqual([]);
    // Already accepted → nothing waits for it to be ADDED (it follows the version once promoted).
    expect(out.waiting).toEqual([]);
    expect(consistentBibleNodes(nodes, edges, () => 'v')).toBe(nodes);
  });
  it('blob URLs are still refused (they cannot be promoted)', () => {
    const { nodes, edges } = userScene();
    const blob = nodes.map((n) => (n.id === 'imp' ? { ...n, variants: [{ ...n.variants[0], image: 'blob:http://x/1' }] } : n));
    const out = reconcileWiredOutcome(bibleOf(blob[0]), wiredBibleInputs('c', blob, edges));
    expect(out.refused[0]).toMatch(/not a library file yet/);
    expect(out.waiting).toEqual([]);
  });
  it('unwiring still drops the wired ref', () => {
    const accepted: CharacterBible = { ...mara(), refs: [{ id: 'r1', url: '/generated/x.webp', tags: {}, source: 'wired', link: { nodeId: 'imp', variantId: 'iv1' } }] };
    const { nodes } = userScene(accepted);
    expect(reconcileWiredOutcome(accepted, wiredBibleInputs('c', nodes, [])).bible.refs).toEqual([]);
  });
});

describe('promoteLegacyPicture (store, injected uploader)', () => {
  const S = () => usePipelineStore.getState();
  const settle = () => vi.advanceTimersByTime(1000);
  const toFile = async (_d: string, name: string) => ({ name } as unknown as File);
  let uploads: string[] = [];
  let told: string[] = [];
  const deps = (over: Partial<PromoteDeps> = {}): PromoteDeps => ({
    upload: async (f) => { uploads.push(f.name); return { url: FILE, name: f.name, width: 158, height: 210, bytes: 8000 }; },
    known: () => null, toFile, notify: (t, m) => { told.push(`${t} | ${m}`); }, ...over,
  });
  const seed = (bible?: CharacterBible) => { const g = userScene(bible); usePipelineStore.setState({ nodes: g.nodes, edges: g.edges, currentProjectId: 'proj-sandbox' }); settle(); };
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); uploads = []; told = []; });
  afterEach(() => { setPromoteDeps(null); S().clearAll(); settle(); vi.useRealTimers(); });

  it('user scene: the Import holds the file, the Character shows 1 named ref, ONE labelled undo step undoes both', async () => {
    setPromoteDeps(deps());
    seed();
    const depth = S().undoDepth;
    expect(await promoteLegacyPicture('imp', 'iv1')).toBe(true);
    settle();
    const imp = S().nodes.find((n) => n.id === 'imp')!;
    expect(imp.variants[0].image).toBe(FILE);
    expect(imp.params.file).toBe(FILE);
    const refs = bibleOf(S().nodes.find((n) => n.id === 'c')!).refs;
    expect(refs).toHaveLength(1);
    expect(refs[0]).toMatchObject({ url: FILE, source: 'wired', name: 'Portrait_Louis_Robert_Pelletier_expanded_158x210_4.webp', link: { nodeId: 'imp', variantId: 'iv1' } });
    expect(uploads).toEqual(['Portrait_Louis_Robert_Pelletier_expanded_158x210_4.webp']);
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().undoLabel).toBe('Saved imp-0123456789abcdef-Portrait_Louis_Robert_Pelletier_expanded_158x210_4.webp to the library');
    S().undo(); settle();
    expect(S().nodes.find((n) => n.id === 'imp')!.variants[0].image).toBe(DATA);
    expect(bibleOf(S().nodes.find((n) => n.id === 'c')!).refs).toHaveLength(0);
    // Once per picture: nothing to promote twice in a row.
    S().redo(); settle();
    expect(await promoteLegacyPicture('imp', 'iv1')).toBe(false);
    expect(uploads).toHaveLength(1);
  });

  it('a KEPT ref keeps its id and follows the file; the Sheet reading the Character stays up to date (pure move)', async () => {
    setPromoteDeps(deps());
    const accepted: CharacterBible = { ...mara(), refs: [{ id: 'ref-mxrafnum211zx', url: '/generated/imp-old.webp', tags: { view: 'front' }, source: 'wired', link: { nodeId: 'imp', variantId: 'iv1' } }] };
    seed(accepted);
    const before = S();
    const fp = nodeFingerprint(before.nodes.find((n) => n.id === 'sheet')!, before.nodes, before.edges);
    expect(await promoteLegacyPicture('imp', 'iv1')).toBe(true);
    settle();
    const after = S();
    const refs = bibleOf(after.nodes.find((n) => n.id === 'c')!).refs;
    expect(refs.map((r) => [r.id, r.url, r.tags.view])).toEqual([['ref-mxrafnum211zx', FILE, 'front']]);
    expect(nodeFingerprint(after.nodes.find((n) => n.id === 'sheet')!, after.nodes, after.edges)).toBe(fp);
  });

  it('reuses a copy that already exists (recorder / held record): no upload, no new file', async () => {
    setPromoteDeps(deps({ known: () => '/generated/imp-afe2c5b1994d6656-copy.webp' }));
    // A picture this tab never uploaded (else the shared upload map answers first — also a reuse, but not this one).
    const g = userScene();
    usePipelineStore.setState({ nodes: g.nodes.map((n) => (n.id === 'imp' ? { ...n, variants: [{ ...n.variants[0], image: 'data:image/webp;base64,HELDHELDHELD' }] } : n)), edges: g.edges, currentProjectId: 'proj-sandbox' }); settle();
    expect(await promoteLegacyPicture('imp', 'iv1')).toBe(true);
    expect(uploads).toEqual([]);
    expect(S().nodes.find((n) => n.id === 'imp')!.variants[0].image).toBe('/generated/imp-afe2c5b1994d6656-copy.webp');
  });

  it('a failed upload writes nothing, keeps the data URL, and is told once with the Character name', async () => {
    setPromoteDeps(deps({ upload: async () => { throw new Error('x.webp: not a picture'); } }));
    // A picture this tab never uploaded (the shared upload map would otherwise reuse the earlier test's file).
    const g = userScene();
    const other = 'data:image/webp;base64,BROKENBROKENBROKEN';
    usePipelineStore.setState({ nodes: g.nodes.map((n) => (n.id === 'imp' ? { ...n, variants: [{ ...n.variants[0], image: other }] } : n)), edges: g.edges, currentProjectId: 'proj-sandbox' }); settle();
    const nodes = S().nodes;
    expect(await promoteLegacyPicture('imp', 'iv1')).toBe(false);
    expect(S().nodes).toBe(nodes);
    expect(told).toEqual(['1 picture could not be added to New characte | Portrait_Louis_Robert_Pelletier_expanded_158x210_4.webp: not a picture']);
    expect(promotionFailuresFor('c').map((f) => f.reason)).toEqual(['not a picture']);
    expect(waitingLine(1, promotionFailuresFor('c'))).toBe('1 picture could not be added: not a picture');
  });

  it('installLegacyPromotion: waits for the load to end, then promotes each picture once', async () => {
    const calls: string[] = [];
    let state = { nodes: userScene().nodes, edges: userScene().edges, isLoadingProject: true };
    const subs: ((s: typeof state, p: typeof state) => void)[] = [];
    const store = { getState: () => state, subscribe: (l: (s: typeof state, p: typeof state) => void) => { subs.push(l); return () => {}; } };
    const stop = installLegacyPromotion(store, { delayMs: 10, promote: async (n, v) => { calls.push(`${n}/${v}`); return true; } });
    vi.advanceTimersByTime(50); await Promise.resolve();
    expect(calls).toEqual([]); // loading
    const prev = state; state = { ...state, isLoadingProject: false }; subs.forEach((l) => l(state, prev));
    vi.advanceTimersByTime(50); await Promise.resolve(); await Promise.resolve();
    expect(calls).toEqual(['imp/iv1']);
    const p2 = state; state = { ...state, nodes: [...state.nodes] }; subs.forEach((l) => l(state, p2));
    vi.advanceTimersByTime(50); await Promise.resolve();
    expect(calls).toEqual(['imp/iv1']);
    stop();
  });
});

describe('E3 · canvas drops make unified Import cards with library files (source gates + payload rule)', () => {
  const s = src('components/workshop/flow/useCanvasInput.ts');
  it('no data URLs and no new image-import cards from a drop', () => {
    expect(s).not.toMatch(/ingestImage/);
    expect(s).not.toMatch(/addNode\('image-import'/);
    expect(s).toMatch(/addNode\('import', \{ at:/);
    expect(s).toMatch(/importInto\(/);
    expect(s).toMatch(/mountLegacyPromotion\(\)/);
  });
  it('an Explorer library picture is used as is (its /generated path), other assets are uploaded', async () => {
    const { explorerDropSources } = await import('@/components/workshop/flow/useCanvasInput');
    expect(explorerDropSources(JSON.stringify({ name: 'a.webp', path: '/generated/imp-6b43-a.webp', dataUrl: DATA }))).toEqual([{ kind: 'library', url: '/generated/imp-6b43-a.webp', name: 'a.webp' }]);
    expect(explorerDropSources(JSON.stringify([{ name: 'b', thumbnail: '/api/assets/b.jpg' }]))).toEqual([{ kind: 'upload', src: '/api/assets/b.jpg', name: 'b' }]);
    expect(explorerDropSources('not json')).toEqual([]);
  });
});
