// R15.2 lane INGEST — CH-9c / E3: legacy data-URL pictures are moved into the library ONCE, an accepted wired ref is never
// dropped, canvas drops make unified Import cards. R15.2 FIX: the move is a load conversion (F1, no undo step once the
// store has convertLoaded), never makes a fresh card stale (F2), picture identity = SHA-256 of the whole data URL (F3),
// one batch + one toast (BRK2-05), failed moves are retried (BRK2-11), readable names (ADV2-05).
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '@/stores/pipelineStore';
import { consistentBibleNodes } from '@/lib/pipeline/bibleSync';
import { nodeFingerprint, quoteRun } from '@/lib/pipeline/runQuote';
import { dataPictureHash, pictureKey, sha256Hex } from '@/lib/pipeline/canvasPictures';
import { bibleOf, reconcileWiredOutcome, wiredBibleInputs, withBible, type CharacterBible } from '@/lib/bible';
import {
  heldUploadFor, legacyPicturesToPromote, libraryNameFor, movedSummary, pictureDisplayName, promotedVariant, waitingLine, waitingRefsOf,
  withPromotedPicture,
} from '@/lib/pipeline/legacyPictures';
import {
  installLegacyPromotion, keepStampsAfterMove, promoteLegacyPicture, promotionFailuresFor, promotionIsLoadConversion, RETRY_GAP_MS,
  setPromoteDeps, type PromoteDeps,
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
  let informed: string[] = [];
  const deps = (over: Partial<PromoteDeps> = {}): PromoteDeps => ({
    upload: async (f) => { uploads.push(f.name); return { url: FILE, name: f.name, width: 158, height: 210, bytes: 8000 }; },
    known: () => null, toFile, notify: (t, m) => { told.push(`${t} | ${m}`); }, inform: (t) => { informed.push(t); }, ...over,
  });
  const seed = (bible?: CharacterBible) => { const g = userScene(bible); usePipelineStore.setState({ nodes: g.nodes, edges: g.edges, currentProjectId: 'proj-sandbox' }); settle(); };
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); uploads = []; told = []; informed = []; });
  afterEach(() => { setPromoteDeps(null); S().clearAll(); settle(); vi.useRealTimers(); });

  it('user scene: the Import holds the file, the Character shows 1 named ref, one readable toast; never promoted twice', async () => {
    setPromoteDeps(deps());
    seed();
    const depth = S().undoDepth;
    expect(await promoteLegacyPicture('imp', 'iv1')).toBe(true);
    settle();
    const imp = S().nodes.find((n) => n.id === 'imp')!;
    expect(imp.variants[0].image).toBe(FILE);
    expect(imp.params.file).toBe(FILE);
    expect(imp.variants[0].meta?.promotedFrom).toBe(`sha256:${dataPictureHash(DATA)}`);
    const refs = bibleOf(S().nodes.find((n) => n.id === 'c')!).refs;
    expect(refs).toHaveLength(1);
    expect(refs[0]).toMatchObject({ url: FILE, source: 'wired', name: 'Portrait_Louis_Robert_Pelletier_expanded_158x210_4.webp', link: { nodeId: 'imp', variantId: 'iv1' } });
    expect(uploads).toEqual(['Portrait_Louis_Robert_Pelletier_expanded_158x210_4.webp']);
    // ADV2-05: the picture's own name, never the hashed library file name.
    expect(informed).toEqual(['Moved Portrait_Louis_Robert_Pelletier_expanded_158x210_4 to the library']);
    if (promotionIsLoadConversion()) expect(S().undoDepth).toBe(depth); // F1 (P-F1 applied): no undo step
    else {
      expect(S().undoDepth).toBe(depth + 1); // pre-P-F1 fallback: ONE readable step
      expect(S().undoLabel).toBe('Moved Portrait_Louis_Robert_Pelletier_expanded_158x210_4 to the library');
    }
    expect(await promoteLegacyPicture('imp', 'iv1')).toBe(false); // nothing left to move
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
    // The same picture failing again is not told again.
    expect(await promoteLegacyPicture('imp', 'iv1')).toBe(false);
    expect(told).toHaveLength(1);
  });

  it('installLegacyPromotion: waits for the load to end, then promotes each picture once (one batch)', async () => {
    const calls: string[] = [];
    let state = { nodes: userScene().nodes, edges: userScene().edges, isLoadingProject: true };
    const subs: ((s: typeof state, p: typeof state) => void)[] = [];
    const store = { getState: () => state, subscribe: (l: (s: typeof state, p: typeof state) => void) => { subs.push(l); return () => {}; } };
    const stop = installLegacyPromotion(store, { delayMs: 10, promote: async (refs) => { calls.push(refs.map((r) => `${r.nodeId}/${r.variantId}`).join(',')); return { moved: refs, failed: [], skipped: [] }; } });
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

// ── R15.2 FIX (F1, F2, F3, BRK2-05, BRK2-11) ────────────────────────────────────────────────────────────────────
describe('R15.2 FIX INGEST', () => {
  const S = () => usePipelineStore.getState();
  const settle = () => vi.advanceTimersByTime(1000);
  const toFile = async (_d: string, name: string) => ({ name } as unknown as File);
  let uploads: string[] = [];
  let told: string[] = [];
  let informed: string[] = [];
  let n = 0;
  let failing = false;
  const deps = (over: Partial<PromoteDeps> = {}): PromoteDeps => ({
    upload: async (f) => {
      uploads.push(f.name);
      if (failing) throw new Error(`${f.name}: the library is offline`);
      n += 1; return { url: `/generated/imp-${String(n).padStart(16, '0')}-${f.name}`, name: f.name };
    },
    known: () => null, toFile, notify: (t) => { told.push(t); }, inform: (t) => { informed.push(t); }, ...over,
  });
  /** A unique data URL per test run (the shared upload map is module-level). */
  const uniq = (tag: string, len = 400) => `data:image/webp;base64,${tag}${Math.random().toString(36).slice(2)}${'A'.repeat(len)}`;
  function scene(data: string, bible: CharacterBible = { ...mara(), refs: [] }) {
    const imp = node('imp', 'image-import', [{ id: 'iv1', label: 'pic.webp', createdAt: 5, updatedAt: 5, image: data }], { params: { file: data } });
    const char = withCharacterVersion(withBible(node('c', 'character-profile', [], { title: 'Character' }), bible), () => 'cv1', 7);
    const sheet = node('sheet', 'character-sheet-gen', [{ id: 'sv1', label: 'v1', createdAt: 9, image: '/generated/x.png', meta: {} }]);
    return { nodes: [char, sheet, imp], edges: [edge('imp', 'c', 'refs', 'image', 'image'), edge('c', 'sheet', 'character', 'character', 'character')] };
  }
  const stamp = (nodes: PipelineNode[], edges: PipelineEdge[], ids: string[]) => nodes.map((x) => (ids.includes(x.id)
    ? { ...x, variants: x.variants.map((v, i) => (i === 0 ? { ...v, meta: { ...(v.meta ?? {}), runKey: nodeFingerprint(x, nodes, edges) } } : v)) } : x));
  const plan = (q: ReturnType<typeof quoteRun>) => Object.fromEntries(Object.entries(q.nodes).map(([k, v]) => [k, (v as { action: string }).action]));
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); uploads = []; told = []; informed = []; failing = false; });
  afterEach(() => { setPromoteDeps(null); S().clearAll(); settle(); vi.useRealTimers(); });

  it('F3 · sha256Hex matches the standard vectors', () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    expect(sha256Hex(enc(''))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex(enc('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex(enc('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'))).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });

  it('F3 / BRK2-02 · two different pictures of one length (one unsampled char apart) get different keys and different files', async () => {
    const a = uniq('B', 5000);
    const pos = 200;
    const b = a.slice(0, pos) + (a[pos] === 'Z' ? 'Y' : 'Z') + a.slice(pos + 1);
    expect(a.length).toBe(b.length);
    expect(pictureKey(a)).not.toBe(pictureKey(b));
    expect(pictureKey(a)).toMatch(/^data:\d+:[0-9a-f]{64}$/);
    setPromoteDeps(deps());
    const g = scene(a);
    const imp2 = node('imp2', 'image-import', [{ id: 'jv1', label: 'other.bmp', createdAt: 5, image: b }]);
    usePipelineStore.setState({ nodes: [...g.nodes, imp2], edges: g.edges, currentProjectId: 'p1' }); settle();
    await promoteLegacyPicture('imp', 'iv1'); settle();
    await promoteLegacyPicture('imp2', 'jv1'); settle();
    const u1 = S().nodes.find((x) => x.id === 'imp')!.variants[0].image;
    const u2 = S().nodes.find((x) => x.id === 'imp2')!.variants[0].image;
    expect(u1).not.toBe(u2);
    expect(uploads).toHaveLength(2);
  });

  it('F2 / BRK2-01 · quote → promote → quote: same plan, 0 paid (Character + Sheet stamped fresh)', async () => {
    setPromoteDeps(deps());
    const D = uniq('D', 300);
    const accepted: CharacterBible = { ...mara(), refs: [{ id: 'ref-keep', url: '/generated/imp-old.webp', tags: {}, source: 'wired', link: { nodeId: 'imp', variantId: 'iv1' } }] };
    const g = scene(D, accepted);
    let nodes = stamp(g.nodes, g.edges, ['c']); nodes = stamp(nodes, g.edges, ['sheet']);
    usePipelineStore.setState({ nodes, edges: g.edges, currentProjectId: 'p1' }); settle();
    const q0 = quoteRun(S().nodes, S().edges);
    expect(await promoteLegacyPicture('imp', 'iv1')).toBe(true); settle();
    expect(S().nodes.find((x) => x.id === 'imp')!.variants[0].image).toMatch(/^\/generated\//);
    const q1 = quoteRun(S().nodes, S().edges);
    expect(plan(q1)).toEqual(plan(q0));
    expect(q1.usd).toBe(0);
    expect(q1.runs).toBe(q0.runs);
  });

  it('F2 · a card that was already stale stays stale (the move never fakes freshness)', async () => {
    setPromoteDeps(deps());
    const D = uniq('S', 300);
    const accepted: CharacterBible = { ...mara(), refs: [{ id: 'ref-keep', url: '/generated/imp-old.webp', tags: {}, source: 'wired', link: { nodeId: 'imp', variantId: 'iv1' } }] };
    const g = scene(D, accepted);
    const nodes = g.nodes.map((x) => (x.id === 'sheet' ? { ...x, variants: [{ ...x.variants[0], meta: { runKey: 'stale-key' } }] } : x));
    usePipelineStore.setState({ nodes, edges: g.edges, currentProjectId: 'p1' }); settle();
    await promoteLegacyPicture('imp', 'iv1'); settle();
    expect(S().nodes.find((x) => x.id === 'sheet')!.variants[0].meta?.runKey).toBe('stale-key');
    expect(keepStampsAfterMove(nodes, nodes, g.edges)).toBe(nodes);
  });

  it('BRK2-05 · 25 legacy pictures: ONE batch, ONE summary toast, at most one history step; 25 failures = ONE warning', async () => {
    setPromoteDeps(deps());
    const vs = Array.from({ length: 25 }, (_, i) => ({ id: `v${i}`, label: `p${i}.webp`, createdAt: i, image: uniq(`C${i}`, 100 + i) }));
    usePipelineStore.setState({ nodes: [node('big', 'import', vs, { params: { kind: 'pictures' } })], edges: [], currentProjectId: 'p1' }); settle();
    S().renameNode('big', 'My pictures'); settle();
    const d0 = S().undoDepth;
    const stop = installLegacyPromotion(usePipelineStore as never, { delayMs: 10 });
    for (let i = 0; i < 10; i += 1) await vi.advanceTimersByTimeAsync(200);
    stop();
    expect(uploads).toHaveLength(25);
    expect(S().nodes[0].variants.filter((v) => v.image?.startsWith('data:'))).toHaveLength(0);
    expect(informed).toEqual(['25 pictures moved to the library']);
    expect(S().undoDepth - d0).toBe(promotionIsLoadConversion() ? 0 : 1);
    if (!promotionIsLoadConversion()) expect(S().undoLabel).toBe('25 pictures moved to the library');

    // Failures: one summary toast, not one per picture.
    failing = true; told = [];
    const ws = Array.from({ length: 25 }, (_, i) => ({ id: `w${i}`, label: `q${i}.webp`, createdAt: i, image: uniq(`F${i}`) }));
    usePipelineStore.setState({ nodes: [node('big2', 'import', ws, { params: { kind: 'pictures' } })], edges: [], currentProjectId: 'p1' }); settle();
    const stop2 = installLegacyPromotion(usePipelineStore as never, { delayMs: 10 });
    for (let i = 0; i < 5; i += 1) await vi.advanceTimersByTimeAsync(200);
    stop2();
    expect(told).toEqual(['Could not move 25 pictures to the library']);
  });

  it('BRK2-11 · a failed move is retried in the same tab (next edit, and a timer) and reuses the recorder copy', async () => {
    const D = uniq('R', 300);
    let recorderCopy: string | null = null;
    setPromoteDeps(deps({ known: () => recorderCopy }));
    failing = true;
    const g = scene(D);
    usePipelineStore.setState({ nodes: g.nodes, edges: g.edges, currentProjectId: 'p1' }); settle();
    const stop = installLegacyPromotion(usePipelineStore as never, { delayMs: 10 });
    await vi.advanceTimersByTimeAsync(100);
    expect(uploads).toHaveLength(1);
    expect(told).toEqual(['1 picture could not be added to Mara Voss']);
    // The server comes back; meanwhile the held recorder made a copy of the same content.
    failing = false; recorderCopy = '/generated/imp-recorder-copy.webp';
    await vi.advanceTimersByTimeAsync(RETRY_GAP_MS + 100);
    S().renameNode('sheet', 'Sheet 1'); // the next edit triggers the retry
    await vi.advanceTimersByTimeAsync(200);
    stop();
    expect(S().nodes.find((x) => x.id === 'imp')!.variants[0].image).toBe('/generated/imp-recorder-copy.webp');
    expect(uploads).toHaveLength(1); // reused, no second upload
    expect(told).toHaveLength(1); // told once
    expect(bibleOf(S().nodes.find((x) => x.id === 'c')!).refs).toHaveLength(1);

    // Without any edit: the backed-off timer retries too.
    const D2 = uniq('T', 300);
    failing = true; uploads = []; recorderCopy = null;
    const g2 = scene(D2);
    usePipelineStore.setState({ nodes: g2.nodes, edges: g2.edges, currentProjectId: 'p1' }); settle();
    const stop2 = installLegacyPromotion(usePipelineStore as never, { delayMs: 10 });
    await vi.advanceTimersByTimeAsync(100);
    expect(uploads).toHaveLength(1);
    failing = false;
    await vi.advanceTimersByTimeAsync(6000);
    stop2();
    expect(uploads).toHaveLength(2);
    expect(S().nodes.find((x) => x.id === 'imp')!.variants[0].image).toMatch(/^\/generated\/imp-/);
  });

  it('readable names (ADV2-05): no library prefix, no extension', () => {
    expect(pictureDisplayName('imp-6fb19e46caf4fc1b-Pelletier_portrait.webp')).toBe('Pelletier_portrait');
    expect(movedSummary(['Pelletier_portrait.webp'])).toBe('Moved Pelletier_portrait to the library');
    expect(movedSummary(['a.png', 'b.png', 'c.png'])).toBe('3 pictures moved to the library');
  });

  describe.runIf(promotionIsLoadConversion())('F1 (store convertLoaded) · a load conversion, not an edit', () => {
    it('ADV2-01 / BRK2-03 · no undo step; Undo of the user edit before it keeps the file; a reload finds nothing to move', async () => {
      setPromoteDeps(deps());
      const D = uniq('U', 300);
      const g = scene(D);
      usePipelineStore.setState({ nodes: g.nodes, edges: g.edges, currentProjectId: 'p1' }); settle();
      S().renameNode('sheet', 'Sheet 1'); settle();
      const d0 = S().undoDepth;
      expect(S().undoLabel).toBe('Renamed sheet');
      expect(await promoteLegacyPicture('imp', 'iv1')).toBe(true); settle();
      expect(S().undoDepth).toBe(d0);
      expect(S().undoLabel).toBe('Renamed sheet');
      const file = S().nodes.find((x) => x.id === 'imp')!.variants[0].image;
      S().undo(); settle();
      expect(S().nodes.find((x) => x.id === 'sheet')!.title).not.toBe('Sheet 1');
      expect(S().nodes.find((x) => x.id === 'imp')!.variants[0].image).toBe(file);
      expect(bibleOf(S().nodes.find((x) => x.id === 'c')!).refs).toHaveLength(1);
      S().redo(); settle();
      expect(S().nodes.find((x) => x.id === 'imp')!.variants[0].image).toBe(file);
      const stop = installLegacyPromotion(usePipelineStore as never, { delayMs: 10 });
      await vi.advanceTimersByTimeAsync(200);
      stop();
      expect(uploads).toHaveLength(1);
    });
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
    // A Cut / Generate row in the project folder: virtual path, real file on `thumbnail`.
    expect(explorerDropSources(JSON.stringify({
      name: 'SB01_6p_raging_coal_cut_02.png',
      path: '/projects/untitled-project/~canvas/4507ef49-5e53-4ce3-8613-599f3689cd72/41e0dc5b-d1e9-4397-a0c9-bb955d7f09a9',
      thumbnail: '/generated/SB01_6p_raging_coal_cut_02.png',
    }))).toEqual([{ kind: 'library', url: '/generated/SB01_6p_raging_coal_cut_02.png', name: 'SB01_6p_raging_coal_cut_02.png' }]);
    expect(explorerDropSources('not json')).toEqual([]);
  });
  it('dragging a project-folder Cut piece carries its asset even though the row is not in the file store', async () => {
    const { explorerDragAssets } = await import('@/components/layout/ExplorerPanel');
    const asset = {
      id: 'canvas:p:n:v',
      name: 'SB01_6p_raging_coal_cut_02.png',
      type: 'image' as const,
      path: '/projects/untitled-project/~canvas/n/v',
      createdAt: 1,
      modifiedAt: 1,
      thumbnail: '/generated/SB01_6p_raging_coal_cut_02.png',
    };
    const node = { id: asset.id, name: asset.name, type: 'file' as const, path: asset.path, asset };
    expect(explorerDragAssets(node, [node.path], () => null)).toEqual([asset]);
  });
});
