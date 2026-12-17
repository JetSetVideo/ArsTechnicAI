// R15 FIX lane FACE — regression tests for ADV-04/05/08/09/11/12/13, BRK-02/03/06/09, CH-1. No paid call.
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { bibleOf, fromLegacy, withBible } from '../../lib/bible';
import { cleanName, otherCharacterNames, renameProblem } from '../../components/workshop/cast/castListModel';
import { installCharacterNames, isLoadWrite } from '../../components/workshop/cast/characterNames';
import { scrollDeltaBelowJumps, BELOW_JUMPS_GAP } from '../../components/workshop/bible/bibleSections';
import { addPicturesThroughImport, refsImportSpot, wiredRefsImport } from '../../components/workshop/bible/bibleWrites';
import { cardEditLabel } from '../../lib/pipeline/runState';
import type { PipelineNode } from '../../types/pipeline';
import { node } from './bible-fixtures';

const repo = resolve(__dirname, '../..');
const src = (p: string) => readFileSync(resolve(repo, p), 'utf8');
const S = () => usePipelineStore.getState();
const settle = () => vi.advanceTimersByTime(1000);
const named = (id: string, name: string) => withBible(node(id, 'character-profile', []), fromLegacy({ name })) as PipelineNode;

describe('BRK-06 · one rename rule (Explorer list + inspector Name)', () => {
  it('zero-width / invisible characters never make a name different', () => {
    expect(renameProblem('Mara\u200b', ['Mara'])).toBe('Another character is already called Mara.');
    expect(renameProblem('\u2060mara\ufeff', ['Mara'])).toBe('Another character is already called mara.');
    expect(renameProblem('Ma\u200dra', ['Mara'])).not.toBeNull(); // joiners ignored for the comparison
    expect(renameProblem('Lena', ['Mara'])).toBeNull();
    expect(cleanName('  Mara\u200b ')).toBe('Mara');
    expect(cleanName('\u200b')).toBe('');
    // ZWNJ stays in a stored name (Persian names use it)
    expect(cleanName('Mehr\u200cnaz')).toBe('Mehr\u200cnaz');
  });
  it('otherCharacterNames lists the OTHER characters only', () => {
    const nodes = [named('a', 'Mara'), named('b', 'Kenji'), node('x', 'prompt', [])] as PipelineNode[];
    expect(otherCharacterNames(nodes, 'b')).toEqual(['Mara']);
  });
  it('the inspector Name field goes through renameProblem (same rule as the Explorer list)', () => {
    const panel = src('components/workshop/bible/BiblePanel.tsx');
    expect(panel).toMatch(/label="Name"[\s\S]{0,200}onCommit=\{\(v\) => renameFromInspector\(id, v\)\}/);
    expect(panel).toMatch(/renameProblem\(name, otherCharacterNames\(/);
  });
});

describe('BRK-02 · a load (Restore saved version) never names a Character', () => {
  const unnamed = (id: string) => ({ ...node(id, 'character-profile', []), title: 'Character', params: {} }) as PipelineNode;
  it('isLoadWrite: paramTemplates replaced with the nodes = a load; an add = not', () => {
    const base = { nodes: [], edges: [], paramTemplates: [] as unknown[] };
    expect(isLoadWrite({ ...base, paramTemplates: [] }, base)).toBe(true);
    expect(isLoadWrite({ ...base, nodes: [unnamed('a')] }, base)).toBe(false);
    expect(isLoadWrite({ ...base, isLoadingProject: true }, base)).toBe(true);
  });
  it('installCharacterNames: snapshot-shaped write → no name; add → a name', () => {
    let state: { nodes: PipelineNode[]; edges: never[]; paramTemplates: unknown[] } = { nodes: [], edges: [], paramTemplates: [] };
    const subs: ((s: typeof state, p: typeof state) => void)[] = [];
    const store = {
      getState: () => state,
      setState: (patch: Partial<typeof state>) => { const prev = state; state = { ...state, ...patch }; subs.forEach((l) => l(state, prev)); },
      subscribe: (l: (s: typeof state, p: typeof state) => void) => { subs.push(l); return () => undefined; },
    };
    installCharacterNames(store, { newId: () => 'v', seed: () => 0 });
    // loadSnapshot: nodes + a fresh paramTemplates array in ONE write
    store.setState({ nodes: [unnamed('snap')], paramTemplates: [] });
    expect(state.nodes[0].params.name).toBeUndefined();
    // an add
    store.setState({ nodes: [...state.nodes, unnamed('added')] });
    expect(String(state.nodes[1].params.name ?? '')).not.toBe('');
  });
});

describe('BRK-03 / BRK-09 · avatar picks during an upload', () => {
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); });
  const pic = (n: number) => ({ url: `/generated/imp-r15face-${n}.webp`, name: `p${n}.png`, width: 64, height: 64, bytes: 10 });
  const slow = (n: number, ms: number) => () => new Promise((res) => setTimeout(() => res(pic(n) as never), ms));

  it('a second pick while the first uploads joins the same Import: 1 card, 1 wire, all refs', async () => {
    usePipelineStore.setState({ nodes: [named('c', 'Mara')], edges: [], selectedId: 'c' });
    settle();
    const a = addPicturesThroughImport('c', [new File(['a'], 'p1.png', { type: 'image/png' })], slow(1, 500) as never);
    const b = addPicturesThroughImport('c', [new File(['b'], 'p2.png', { type: 'image/png' })], slow(2, 800) as never);
    await vi.advanceTimersByTimeAsync(1200);
    const [ra, rb] = await Promise.all([a, b]);
    settle();
    const imports = S().nodes.filter((n) => n.type === 'import');
    expect(imports).toHaveLength(1);
    expect(S().edges.filter((e) => e.to === 'c' && e.toPort === 'refs')).toHaveLength(1);
    expect(ra.importId).toBe(imports[0].id);
    expect(rb.importId).toBe(imports[0].id);
    expect(wiredRefsImport('c')).toBe(imports[0].id);
    expect(imports[0].variants).toHaveLength(2);
    expect(bibleOf(S().nodes.find((n) => n.id === 'c')!).refs.map((r) => r.url).sort()).toEqual(['/generated/imp-r15face-1.webp', '/generated/imp-r15face-2.webp']);
  });

  it('Character deleted mid-upload: no card, no wire, a toast that says where the pictures are', async () => {
    usePipelineStore.setState({ nodes: [named('c', 'Mara')], edges: [] });
    settle();
    const toasts = useToastStore.getState().toasts.length;
    const p = addPicturesThroughImport('c', [new File(['a'], 'p1.png', { type: 'image/png' })], slow(1, 500) as never);
    S().removeNode('c');
    await vi.advanceTimersByTimeAsync(600);
    const out = await p;
    expect(out.importId).toBeNull();
    expect(S().nodes.filter((n) => n.type === 'import')).toHaveLength(0);
    const t = useToastStore.getState().toasts.slice(toasts);
    expect(t.map((x) => x.title)).toContain('Mara was deleted while the pictures uploaded');
    expect(t.map((x) => x.message).join(' ')).toMatch(/1 picture kept in the project's library \(Explorer\)/);
  });
});

describe('ADV-11 · the avatar Import lands in the visible canvas', () => {
  const size = { w: 292, h: 200 };
  it('left of the Character when visible', () => {
    const c = { x: 800, y: 200, w: 292, h: 240 };
    expect(refsImportSpot(c, size, [c], { x: 0, y: 0, w: 1400, h: 800 })).toEqual({ x: 800 - 292 - 72, y: 200 });
  });
  it('Character near the left edge (Explorer side): below it, not off-screen', () => {
    const c = { x: 100, y: 100, w: 292, h: 240 };
    const at = refsImportSpot(c, size, [c], { x: 40, y: 0, w: 1100, h: 800 });
    expect(at.x).toBeGreaterThanOrEqual(40);
    expect(at).toEqual({ x: 100, y: 100 + 240 + 32 });
  });
  it('no room below either → right of it', () => {
    const c = { x: 100, y: 500, w: 292, h: 240 };
    const at = refsImportSpot(c, size, [c], { x: 40, y: 0, w: 1100, h: 760 });
    expect(at).toEqual({ x: 100 + 292 + 72, y: 500 });
  });
  it('the spawn uses the visible canvas (not only a free spot)', () => {
    expect(src('components/workshop/bible/bibleWrites.ts')).toMatch(/refsImportSpot\([^)]*visibleSceneBox\(\)\)/);
  });
});

describe('ADV-04 · a folded section title never ends under the sticky jump bar', () => {
  it('scrollDeltaBelowJumps', () => {
    // title hidden under the bar (bar bottom 238) → scroll up so it sits gap px below it
    expect(scrollDeltaBelowJumps(220, 28, 238, 900, false)).toBe(220 - 238 - BELOW_JUMPS_GAP);
    // visible → nothing
    expect(scrollDeltaBelowJumps(300, 28, 238, 900, false)).toBe(0);
    // below the scroller → scroll down
    expect(scrollDeltaBelowJumps(890, 28, 238, 900, false)).toBe(890 + 28 - 900 + BELOW_JUMPS_GAP);
    // reveal → always right under the bar
    expect(scrollDeltaBelowJumps(600, 28, 238, 900, true)).toBe(600 - 238 - BELOW_JUMPS_GAP);
  });
  it('the section toggle and the reveal both use it', () => {
    const s = src('components/workshop/bible/BiblePanel.tsx');
    expect(s).toMatch(/setTimeout\(\(\) => scrollBelowJumps\(head\), 0\)/);
    expect(s).toMatch(/scrollBelowJumps\(head, \{ always: true \}\)/);
  });
});

describe('ADV-13 · History labels name the field / the action', () => {
  const sheet = (params: Record<string, unknown>, variants: PipelineNode['variants'] = []) =>
    ({ ...node('s', 'character-sheet-gen', []), title: 'Character Sheet', params, variants }) as PipelineNode;
  const v = (id: string) => ({ id, label: id, image: `/generated/${id}.png` }) as PipelineNode['variants'][number];
  it('one param with a short value', () => {
    const a = sheet({ nameTemplate: 'x_{v}' });
    const b = sheet({ nameTemplate: 'Mara_{v}' });
    expect(cardEditLabel(a, b)).toMatch(/^Set Character Sheet [a-z].* to “Mara_\{v\}”$/);
  });
  it('several params / cleared', () => {
    const a = sheet({ saveTo: 'project', folder: '' });
    expect(cardEditLabel(a, sheet({ saveTo: 'folder', folder: '/tmp/out' }))).toMatch(/^Changed Character Sheet .+, .+/);
    expect(cardEditLabel(sheet({ nameTemplate: 'x' }), sheet({ nameTemplate: '' }))).toMatch(/^Cleared Character Sheet /);
  });
  it('a run adds a version → "Ran … — new version"; picking / removing versions say so', () => {
    const a = sheet({}, [v('v1')]);
    expect(cardEditLabel(a, sheet({}, [v('v2'), v('v1')]))).toBe('Ran Character Sheet — new version');
    expect(cardEditLabel(sheet({}, [v('v2'), v('v1')]), sheet({}, [v('v1')]))).toBe('Removed a version of Character Sheet');
    const two = sheet({}, [v('v2'), v('v1')]);
    expect(cardEditLabel(two, { ...two, activeVariantId: 'v1' })).toBe('Picked version 1 of Character Sheet');
    expect(cardEditLabel(a, a)).toBeNull();
  });
});

describe('Card face (ADV-05 / ADV-08 / ADV-09 / ADV-12 / CH-1)', () => {
  const card = src('components/workshop/PipelineNodeCard.tsx');
  const css = src('components/workshop/WorkshopFlow.module.css');
  const bible = src('components/workshop/bible/Bible.module.css');
  it('user report: a card with no model never repeats its subtitle (hidden copy only when it adds something)', () => {
    expect(card).toMatch(/\{sub\.title && sub\.title !== sub\.text && <span className="sr-only">/);
    expect(card).not.toMatch(/\n\s*<span className="sr-only">\{` — \$\{sub\.title\}`\}<\/span>/);
  });
  it('ADV-09: "+1 input" singular', () => {
    // R15.2 CARD2 (E7): the slot's one text moved to the pure addSlotText (lib/pipeline/adaptivePorts.ts, singular
    // tested in r152-card.test.ts); the card must use it and never build "+N inputs" itself.
    expect(card).toMatch(/addSlotText\(row, collapse\)/);
    expect(card).not.toMatch(/`\$\{row\.label\} inputs`/);
  });
  it('ADV-05: the versions badge moves to the top-right when the version strip shows', () => {
    expect(card).toMatch(/node\.variants\.filter\(\(v\) => v\.image\)\.length > 1 \? styles\.previewBadgeTop/);
    expect(css).toMatch(/\.previewBadge\.previewBadgeTop \{ top: 6px; bottom: auto; \}/);
  });
  it('ADV-08: the hover no longer moves the card (ports stay on their wire ends)', () => {
    const hover = css.match(/\n\.node:hover \{([^}]*)\}/)?.[1] ?? '';
    expect(hover).not.toMatch(/translate/);
  });
  it('ADV-12: folded and open prompt parts have the same padding + border box', () => {
    expect(bible).toMatch(/\.promptPart, \.promptPartOpen \{[^}]*padding: 4px 6px;[^}]*border: 1px solid transparent;/);
  });
  it('CH-1: no face text under 11 px CSS', () => {
    const face = bible.split('/* ── Inspector ── */')[0];
    const sizes = [...face.matchAll(/font-size: (\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11);
  });
});
