// R15.2 lane LIBRARY (CH-12, CH-13 Explorer row) — saved Characters per project / app-wide, the read-only index of
// every project's Character cards, the Explorer's 4 groups, Place on canvas (one labelled undo step), owner rules.
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { readFileSync } from 'fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';
import { bibleOf, withBible, type CharacterBible } from '@/lib/bible';
import { copyName } from '@/lib/bible/names';
import {
  draftCharacters, parseSavedBible, scopeOf, splitSaved, summaryOf, withoutForeignIds, type SavedBibleSummary,
} from '@/lib/assets/bibleFiles';
import {
  GROUP_ORDER, GROUP_TITLES, cardLibraryRole, distinctLabels, fitName, groupOpenByDefault, libraryGroups, saveButtons,
} from '@/components/workshop/cast/libraryModel';
import { renameProblem } from '@/components/workshop/cast/castListModel';
import { nameKey } from '@/lib/bible/names';
import { nodeFingerprint } from '@/lib/pipeline/runQuote';
import { moveLabel, moveSavedCopy, runSaveButton, saveNewLabel } from '@/components/workshop/cast/libraryClient';
import { characterCardFor, placeBible, placeLabel, saveCharacter, saveLabel, saveProblem } from '@/components/workshop/cast/libraryClient';
import { usePipelineStore } from '@/stores/pipelineStore';
import { mara, node, PNG } from './bible-fixtures';

const principal: { current: unknown } = { current: { kind: 'local' } };
vi.mock('@/lib/auth/requestAuth', () => ({
  withPrincipal: (handler: (req: unknown, res: unknown, p: unknown) => unknown) =>
    (req: unknown, res: unknown) => handler(req, res, principal.current),
}));

const ref = (n: number, url = `/generated/imp-${n}-mara.webp`) => ({ id: `ref-${n}`, url, name: `mara-${n}.webp`, tags: {}, source: 'import' as const });
const maraWithRefs = (extra: Partial<CharacterBible> = {}) => mara({ refs: [ref(1), ref(2)], heroRefId: 'ref-1', ...extra });
const charNode = (id: string, bible: CharacterBible) => withBible(node(id, 'character-profile', [], { title: 'Character' }), bible);
const row = (id: string, extra: Partial<SavedBibleSummary> = {}): SavedBibleSummary => ({ id, name: id, savedAt: 1, refs: 1, voices: 0, scope: 'library', ...extra });

describe('saved bible scope (bibleFiles.ts)', () => {
  it('v1 files (no scope) are the library; project scope needs a project id', () => {
    const base = { v: 1, id: 'abcdef123456', name: 'Mara', owner: 'local', savedAt: 3, bible: maraWithRefs() };
    expect(parseSavedBible(JSON.stringify(base))!.scope).toBe('library');
    expect(parseSavedBible(JSON.stringify({ ...base, scope: 'project' }))!.scope).toBe('library');
    const p = parseSavedBible(JSON.stringify({ ...base, scope: 'project', projectId: 'projA' }))!;
    expect(scopeOf(p)).toEqual({ scope: 'project', projectId: 'projA' });
    expect(summaryOf(p)).toMatchObject({ scope: 'project', projectId: 'projA', hero: '/generated/imp-1-mara.webp', refs: 2 });
  });
  it('splitSaved: library / this project / other projects', () => {
    const rows = [row('lib1'), row('a1', { scope: 'project', projectId: 'A' }), row('b1', { scope: 'project', projectId: 'B' })];
    const inA = splitSaved(rows, 'A');
    expect([inA.library, inA.project, inA.others].map((g) => g.map((r) => r.id))).toEqual([['lib1'], ['a1'], ['b1']]);
    const inB = splitSaved(rows, 'B');
    expect([inB.project, inB.others].map((g) => g.map((r) => r.id))).toEqual([['b1'], ['a1']]);
  });
  it('draftCharacters: light rows, never a data URL; inline pictures make a card not placeable', () => {
    const ok = charNode('c1', maraWithRefs({ savedId: 'abcdef123456' }));
    const inline = charNode('c2', mara({ name: 'Pip', refs: [{ ...ref(3), url: PNG }] }));
    const rows = draftCharacters('projA', { projectName: 'Holiday', nodes: [ok, inline, node('x', 'prompt')] });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ projectId: 'projA', projectName: 'Holiday', nodeId: 'c1', name: 'Mara Voss', savedId: 'abcdef123456', placeable: true, refs: 2 });
    expect(rows[1]).toMatchObject({ name: 'Pip', placeable: false });
    expect(rows[1].hero).toBeUndefined();
    expect(JSON.stringify(rows)).not.toContain('data:');
  });
  it('withoutForeignIds removes saved ids that are not the asking owner\'s (card link + relations)', () => {
    const b = mara({ savedId: 'zzzzzz999999', relations: [{ id: 'r1', kind: 'sister', to: { name: 'Ana', savedId: 'yyyyyy888888' } }] });
    const out = withoutForeignIds(b, new Set(['yyyyyy888888']));
    expect(out.savedId).toBeUndefined();
    expect(out.relations![0].to.savedId).toBe('yyyyyy888888');
    expect(withoutForeignIds(out, new Set(['yyyyyy888888']))).toBe(out);
  });
});

describe('copyName (lib/bible/names.ts)', () => {
  it('keeps a free name, numbers a taken one', () => {
    expect(copyName('Mara', ['Kenji'])).toBe('Mara');
    expect(copyName('Mara', ['mara', 'Mara 2'])).toBe('Mara 3');
    expect(copyName('Mara 2', ['Mara 2'])).toBe('Mara 3');
  });
});

describe('libraryGroups — the Explorer list in 4 groups (CH-12) with short ids (CH-13)', () => {
  const drafts = [
    { projectId: 'A', projectName: 'Holiday', nodeId: 'a-card', name: 'Mara Voss', refs: 2, placeable: true, savedId: 'lib000000001' },
    { projectId: 'B', projectName: 'Reel', nodeId: 'b-card', name: 'Kenji', refs: 1, placeable: true },
    { projectId: 'B', projectName: 'Reel', nodeId: 'b-inline', name: 'Pip', refs: 1, placeable: false },
    { projectId: 'B', projectName: 'Reel', nodeId: 'b-empty', name: '', refs: 0, placeable: true }, // never listed
  ];
  const saved = {
    library: [row('lib000000001', { name: 'Mara Voss' })],
    project: [row('prjA00000001', { name: 'Ines', scope: 'project', projectId: 'A' })],
    others: [] as (SavedBibleSummary & { projectName?: string })[],
  };
  it('2 projects + 1 library bible → 4 groups with correct counts, in order', () => {
    const nodes = [charNode('ebe7aaaa-1', maraWithRefs({ savedId: 'lib000000001' })), node('ebe7bbbb-2', 'prompt')];
    const g = libraryGroups({ nodes, projectId: 'A', saved, drafts });
    // R15.2 FIX ADV2-18: the Library comes before the long read-only Other projects list (reachable at 1280×720).
    expect(GROUP_ORDER.map((k) => GROUP_TITLES[k])).toEqual(['On this canvas', 'Saved in this project', 'Shared characters', 'Other projects']);  // R17 FIX M7 (panel P4)
    expect(GROUP_ORDER.map((k) => g[k].length)).toEqual([1, 1, 1, 2]);
    // Short id unique among ALL cards (two ids share EBE7 → lengthened).
    expect(g.canvas[0].shortId).toBe('#EBE7A');
    expect(g.canvas[0].where).toBe('Saved in the library');
    // R15.2 FIX ADV2-12: on this canvas = used in this project (was the contradiction "On this canvas · Not used in a project yet").
    expect(g.library[0]).toMatchObject({ where: 'Used in this project', onCanvas: true, place: { kind: 'saved', savedId: 'lib000000001' } });
    // Other projects: B's cards (read-only), the inline one cannot be placed and says why.
    expect(g.others.map((r) => r.where)).toEqual(['In Reel', 'In Reel']);
    expect(g.others[0].place).toEqual({ kind: 'draft', projectId: 'B', nodeId: 'b-card' });
    expect(g.others[1].place).toBeNull();
    expect(g.others[1].blocked).toMatch(/^Open Reel first/);
  });
  it('"Save to this project" in A: listed under Saved in this project in A, under Other projects in B', () => {
    const rows = [row('lib000000001', { name: 'Mara Voss' }), row('prjA00000001', { name: 'Ines', scope: 'project', projectId: 'A' })];
    const inB = splitSaved(rows, 'B');
    const gB = libraryGroups({ nodes: [], projectId: 'B', saved: { ...inB, others: inB.others.map((r) => ({ ...r, projectName: 'Holiday' })) }, drafts });
    expect(gB.project).toHaveLength(0);
    expect(gB.others.map((r) => [r.name, r.where])).toContainEqual(['Ines', 'Saved in Holiday']);
    // From B, the library Mara says where she is used.
    expect(gB.library[0].where).toBe('Used in Holiday');
  });
});

describe('Place on canvas = ONE labelled undo step; Save links the card in ONE labelled step', () => {
  const S = () => usePipelineStore.getState();
  const settle = () => vi.advanceTimersByTime(1000);
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('characterCardFor: a free Character card with the bible + its version, distinct name', () => {
    let n = 0;
    const card = characterCardFor(maraWithRefs({ savedId: 'lib000000001' }), { x: 10.4, y: 20.6 }, ['Mara Voss'], 0, () => `id-${++n}`, { savedId: 'lib000000001', scope: 'library' });
    expect(card).toMatchObject({ type: 'character-profile', inLane: false, x: 10, y: 21 });
    expect(bibleOf(card).name).toBe('Mara Voss 2');
    // R15.2 FIX F4: a placed card is a COPY placed from the saved file (never its owner, no saved id in the bible).
    expect(bibleOf(card).savedId).toBeUndefined();
    expect(card.params.__library).toEqual({ placedFrom: 'lib000000001', placedScope: 'library' });
    expect(bibleOf(card).refs.map((r) => r.url)).toEqual(['/generated/imp-1-mara.webp', '/generated/imp-2-mara.webp']);
    expect(card.variants).toHaveLength(1);
  });

  it('placeBible: +1 Character with that name and refs, 1 undo step "Placed Mara Voss on the canvas"; undo removes it', () => {
    const depth0 = S().undoDepth;
    const id = placeBible(maraWithRefs({ savedId: 'lib000000001' }), { x: 100, y: 100 });
    settle();
    const card = S().nodes.find((x) => x.id === id)!;
    expect(bibleOf(card).name).toBe('Mara Voss');
    expect(bibleOf(card).refs).toHaveLength(2);
    expect(S().undoDepth - depth0).toBe(1);
    expect(S().undoLabel).toBe(placeLabel('Mara Voss'));
    S().undo(); settle();
    expect(S().nodes.some((x) => x.id === id)).toBe(false);
  });

  it('saveCharacter refuses inline pictures with their names, before any request', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const card = charNode('c-inline', mara({ refs: [{ ...ref(1), url: PNG, name: 'old.png' }] }));
    usePipelineStore.setState({ nodes: [card], currentProjectId: 'projA' });
    settle();
    expect(saveProblem(bibleOf(card))).toBe('Not saved: old.png is not in the library yet.');
    await expect(saveCharacter('c-inline', 'library')).rejects.toThrow('old.png');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('saveCharacter: POSTs the bible with its scope, links the card (savedId) in ONE labelled undo step', async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ id: 'newid0000001', name: 'Mara Voss', scope: 'project', projectId: 'projA' }), { status: 200 });
    }));
    usePipelineStore.setState({ nodes: [charNode('c1', maraWithRefs())], currentProjectId: 'projA' });
    settle();
    const depth0 = S().undoDepth;
    await saveCharacter('c1', 'project');
    settle();
    expect(bodies[0]).toMatchObject({ scope: 'project', projectId: 'projA', name: 'Mara Voss' });
    expect(bodies[0].id).toBeUndefined(); // F4: the server mints the id
    // R15.2 FIX F4: the link lives in params.__library (outside the bible → nothing the card sends changes).
    expect(S().nodes[0].params.__library).toEqual({ savedId: 'newid0000001', scope: 'project', projectId: 'projA' });
    expect(bibleOf(S().nodes[0]).savedId).toBeUndefined();
    expect(S().undoDepth - depth0).toBe(1);
    expect(S().undoLabel).toBe(saveLabel('Mara Voss', 'project'));
    // Saving again updates the same copy (id sent) and adds no undo step (the link did not change).
    await saveCharacter('c1', 'project');
    settle();
    expect(bodies[1].id).toBe('newid0000001');
    expect(S().undoDepth - depth0).toBe(1);
  });
});

describe('routes against a temp workspace (owner rules, read-only index)', () => {
  let root = '';
  let cwd: ReturnType<typeof vi.spyOn>;
  const gen = () => path.join(root, 'public', 'generated');
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'r152lib-'));
    await fs.mkdir(path.join(root, '.ars-data'), { recursive: true });
    await fs.mkdir(gen(), { recursive: true });
    await fs.writeFile(path.join(gen(), 'imp-1-mara.webp'), 'x');
    await fs.writeFile(path.join(gen(), 'imp-2-mara.webp'), 'x');
    cwd = vi.spyOn(process, 'cwd').mockReturnValue(root);
    delete process.env.ARS_GENERATED_DIR;
    principal.current = { kind: 'local' };
    vi.resetModules();
  });
  afterEach(async () => {
    cwd.mockRestore();
    await fs.rm(root, { recursive: true, force: true });
  });
  function call(handler: (req: NextApiRequest, res: NextApiResponse) => unknown, method: string, body?: unknown, query: Record<string, string> = {}, headers: Record<string, string> = {}) {
    let status = 0;
    let payload: unknown;
    const res = { setHeader: () => res, status(c: number) { status = c; return res; }, json(d: unknown) { payload = d; return res; } } as unknown as NextApiResponse;
    const req = { method, body, query, headers, socket: {} } as unknown as NextApiRequest;
    return Promise.resolve(handler(req, res)).then(() => ({ status, payload: payload as Record<string, unknown> }));
  }
  const draft = (id: string, name: string, nodes: unknown[]) =>
    fs.writeFile(path.join(root, '.ars-data', `pipeline-${id}-draft.json`), JSON.stringify({ projectId: id, projectName: name, savedAt: 1, nodes }));

  it('Save to this project in A → "project" in A, "others" in B (with its project name); library save → library', async () => {
    await draft('projA', 'Holiday', []);
    await draft('projB', 'Reel', []);
    const { default: bibles } = await import('../../pages/api/bibles/index');
    // R15.2 FIX BRK2-10: a project save targets the caller's OPEN project (x-ars-project).
    const a = await call(bibles, 'POST', { bible: maraWithRefs(), scope: 'project', projectId: 'projA' }, {}, { 'x-ars-project': 'projA' });
    expect(a.status).toBe(200);
    expect(a.payload).toMatchObject({ scope: 'project', projectId: 'projA' });
    const lib = await call(bibles, 'POST', { bible: maraWithRefs({ name: 'Ines' }), scope: 'library' });
    expect(lib.payload.scope).toBe('library');
    // A project that has no draft here is refused (never a header/body value taken on trust).
    expect((await call(bibles, 'POST', { bible: maraWithRefs({ name: 'X' }), scope: 'project', projectId: 'nope' })).status).toBe(400);
    const inA = (await call(bibles, 'GET', undefined, { projectId: 'projA' })).payload as Record<string, SavedBibleSummary[]>;
    expect([inA.library.length, inA.project.length, inA.others.length, inA.bibles.length]).toEqual([1, 1, 0, 2]);
    const inB = (await call(bibles, 'GET', undefined, { projectId: 'projB' })).payload as Record<string, (SavedBibleSummary & { projectName?: string })[]>;
    expect([inB.library.length, inB.project.length, inB.others.length]).toEqual([1, 0, 1]);
    expect(inB.others[0].projectName).toBe('Holiday');
    // Old callers: no projectId → { bibles } only.
    expect(Object.keys((await call(bibles, 'GET')).payload)).toEqual(['bibles']);
    // The saved file never stores its own savedId.
    const files = (await fs.readdir(gen())).filter((f) => f.startsWith('bible-'));
    for (const f of files) expect(JSON.parse(readFileSync(path.join(gen(), f), 'utf8')).bible.savedId).toBeUndefined();
  });

  it('another owner never sees my saved copies, my ids, or overwrites them', async () => {
    await draft('projA', 'Holiday', []);
    const { default: bibles } = await import('../../pages/api/bibles/index');
    const mine = await call(bibles, 'POST', { bible: maraWithRefs(), scope: 'project', projectId: 'projA' }, {}, { 'x-ars-project': 'projA' });
    const myId = mine.payload.id as string;
    await draft('projA', 'Holiday', [charNode('c1', maraWithRefs({ savedId: myId }))]);
    principal.current = { kind: 'user', userId: 'u2', email: 'x@y', roles: ['USER'], role: 'USER' };
    const theirs = (await call(bibles, 'GET', undefined, { projectId: 'projA' })).payload as Record<string, unknown[]>;
    expect([theirs.bibles.length, theirs.library.length, theirs.project.length, theirs.others.length]).toEqual([0, 0, 0, 0]);
    expect((await call(bibles, 'POST', { bible: maraWithRefs(), id: myId })).status).toBe(403);
    const { default: chars } = await import('../../pages/api/workspace/characters');
    const idx = await call(chars, 'GET');
    expect(JSON.stringify(idx.payload)).not.toContain(myId);
    const one = await call(chars, 'GET', undefined, { projectId: 'projA', nodeId: 'c1' });
    expect(one.status).toBe(200);
    expect(JSON.stringify(one.payload)).not.toContain(myId);
    // The owner still sees the link.
    principal.current = { kind: 'local' };
    expect(JSON.stringify((await call(chars, 'GET')).payload)).toContain(myId);
  });

  it('GET /api/workspace/characters is read-only and never returns a data URL', async () => {
    await draft('projA', 'Holiday', [charNode('c1', maraWithRefs()), charNode('c2', mara({ name: 'Pip', refs: [{ ...ref(9), url: PNG, name: 'old.png' }] }))]);
    await draft('projB', 'Reel', [node('p', 'prompt')]);
    const before = JSON.stringify(await Promise.all([fs.readdir(path.join(root, '.ars-data')), fs.readdir(gen())]));
    const { default: chars } = await import('../../pages/api/workspace/characters');
    const idx = await call(chars, 'GET');
    expect(idx.status).toBe(200);
    const list = idx.payload.characters as { name: string; placeable: boolean; projectName: string }[];
    expect(list.map((c) => [c.name, c.placeable, c.projectName])).toEqual([['Mara Voss', true, 'Holiday'], ['Pip', false, 'Holiday']]);
    expect(JSON.stringify(idx.payload)).not.toContain('data:');
    const refused = await call(chars, 'GET', undefined, { projectId: 'projA', nodeId: 'c2' });
    expect(refused.status).toBe(422);
    expect(JSON.stringify(refused.payload)).not.toContain('data:');
    expect(refused.payload.files).toEqual(['old.png']);
    const ok = await call(chars, 'GET', undefined, { projectId: 'projA', nodeId: 'c1' });
    expect((ok.payload.bible as CharacterBible).refs).toHaveLength(2);
    expect((await call(chars, 'POST')).status).toBe(405);
    expect((await call(chars, 'GET', undefined, { projectId: '../x', nodeId: 'c1' })).status).toBe(400);
    expect(JSON.stringify(await Promise.all([fs.readdir(path.join(root, '.ars-data')), fs.readdir(gen())]))).toBe(before);
  });
});

describe('source gates', () => {
  const src = (p: string) => readFileSync(path.resolve(__dirname, '../..', p), 'utf8');
  it('the characters route never writes', () => {
    expect(src('pages/api/workspace/characters.ts')).not.toMatch(/writeFile|unlink|rename\(|mkdir|appendFile/);
  });
  it('the Explorer row shows the card short id from CARD2 (one helper for card / inspector / Explorer)', () => {
    expect(src('components/workshop/cast/libraryModel.ts')).toMatch(/shortCardId\(row\.id, ids\)/);
    expect(src('components/workshop/cast/CharacterList.tsx')).toMatch(/data-card-id=\{row\.shortId\}/);
  });
});


// ── R15.2 FIX LIBRARY (F4, BRK2-04/08/10, ADV2-11/12/18) ────────────────────────────────────────────────────────
const wiredRef = { id: 'ref-w', url: '/generated/imp-1-mara.webp', name: 'Pelletier_portrait.webp', tags: {}, source: 'wired' as const, link: { nodeId: 'imp-node', variantId: 'v1' } };
const linked = (id: string, bible: CharacterBible, link: Record<string, unknown>) => {
  const n = charNode(id, bible);
  return { ...n, params: { ...n.params, __library: link } };
};

describe('R15.2 FIX BRK2-08: one name key for renames and placed copies', () => {
  it('a zero-width twin is the same name everywhere', () => {
    expect(nameKey('Mara\u200b')).toBe(nameKey('Mara'));
    expect(renameProblem('Mara\u200b', ['Mara'])).not.toBeNull();
    // Before: copyName('Mara\u200b', ['Mara']) === 'Mara\u200b' (a visual duplicate placed on the canvas).
    expect(copyName('Mara\u200b', ['Mara'])).toBe('Mara 2');
    expect(copyName('Ma\u200bra', [])).toBe('Mara');
  });
});

describe('R15.2 FIX F4: one saved copy, one owner card (saveButtons)', () => {
  const ctx = { projectId: 'projA' };
  const labels = (m: ReturnType<typeof saveButtons>) => m.buttons.map((b) => b.label);
  it('never saved → Save to this project / Save to the library', () => {
    const c = charNode('c1', maraWithRefs());
    expect(labels(saveButtons(c, [c], ctx))).toEqual(['Save to this project', 'Save to the library']);
    expect(saveButtons(c, [c], { projectId: null }).buttons[0].disabled).toBe('Open a saved project first');
  });
  it('owner card: Update saved copy + the explicit Move for its scope', () => {
    const p = linked('c1', maraWithRefs(), { savedId: 'prj000000001', scope: 'project', projectId: 'projA' });
    expect(saveButtons(p, [p], ctx)).toMatchObject({ role: 'owner', note: 'Saved in this project' });
    expect(labels(saveButtons(p, [p], ctx))).toEqual(['Update saved copy', 'Move to the library']);
    const l = linked('c2', maraWithRefs(), { savedId: 'lib000000001', scope: 'library' });
    expect(labels(saveButtons(l, [l], ctx))).toEqual(['Update saved copy', 'Move to this project']);
    // A copy saved in ANOTHER project: no update from here, a new character instead.
    const o = linked('c3', maraWithRefs(), { savedId: 'prj000000002', scope: 'project', projectId: 'projB' });
    const m = saveButtons(o, [o], ctx);
    expect(labels(m)).toEqual(['Update saved copy', 'Save as a new character']);
    expect(m.buttons[0].disabled).toMatch(/another project/);
  });
  it('placed card and a duplicate of the owner: only "Save as a new character" (never Update)', () => {
    const placed = linked('c1', maraWithRefs(), { placedFrom: 'lib000000001', placedScope: 'library' });
    expect(labels(saveButtons(placed, [placed], { ...ctx, savedName: () => 'Mara Voss' }))).toEqual(['Save as a new character']);
    expect(saveButtons(placed, [placed], { ...ctx, savedName: () => 'Mara Voss' }).note).toBe('Placed from saved “Mara Voss” — changes stay on this card');
    const owner = linked('c2', maraWithRefs(), { savedId: 'lib000000001', scope: 'library' });
    const dup = linked('c3', maraWithRefs({ name: 'Mara Voss 2' }), { savedId: 'lib000000001', scope: 'library' });
    expect(cardLibraryRole(owner, [owner, dup]).role).toBe('owner');
    expect(cardLibraryRole(dup, [owner, dup]).role).toBe('copy');
    expect(labels(saveButtons(dup, [owner, dup], ctx))).toEqual(['Save as a new character']);
    // Cards saved before the fix (link only in the bible) are owners.
    const legacy = charNode('c4', maraWithRefs({ savedId: 'old000000001' }));
    expect(cardLibraryRole(legacy, [legacy])).toMatchObject({ role: 'owner', link: { savedId: 'old000000001', legacy: true } });
  });
});

describe('R15.2 FIX F4 client: place = own pictures + placedFrom; saves never overwrite another card\'s copy', () => {
  const S = () => usePipelineStore.getState();
  const settle = () => vi.advanceTimersByTime(1000);
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('ADV2-11: a saved copy whose picture came by WIRE is placed WITH that picture (own ref, kept after sync)', () => {
    const id = placeBible(mara({ refs: [wiredRef], heroRefId: 'ref-w' }), { x: 0, y: 0 }, { savedId: 'lib000000001', scope: 'library' });
    settle();
    const b = bibleOf(S().nodes.find((n) => n.id === id)!);
    expect(b.refs.map((r) => [r.url, r.source, r.link])).toEqual([['/generated/imp-1-mara.webp', 'import', undefined]]);
    expect(b.heroRefId).toBe('ref-w');
  });

  it('BRK2-04: placing twice gives two COPIES; saving one POSTs a NEW copy (no id) and never the shared file', async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ id: `new${bodies.length}00000000`, name: 'Mara Voss 2', scope: 'library' }), { status: 200 });
    }));
    usePipelineStore.setState({ currentProjectId: 'projA' });
    const a = placeBible(maraWithRefs(), { x: 0, y: 0 }, { savedId: 'lib000000001', scope: 'library' });
    const b = placeBible(maraWithRefs(), { x: 400, y: 0 }, { savedId: 'lib000000001', scope: 'library' });
    settle();
    const nodes = S().nodes;
    expect([a, b].map((id) => cardLibraryRole(nodes.find((n) => n.id === id)!, nodes).role)).toEqual(['placed', 'placed']);
    const depth0 = S().undoDepth;
    const r = await runSaveButton(b, { id: 'save-new', scope: 'library' });
    settle();
    expect(bodies).toHaveLength(1);
    expect(bodies[0].id).toBeUndefined();
    expect(r.title).toBe('Saved as a new character');
    const card = S().nodes.find((n) => n.id === b)!;
    expect(card.params.__library).toEqual({ savedId: 'new100000000', scope: 'library' });
    expect(S().undoDepth - depth0).toBe(1);
    expect(S().undoLabel).toBe(saveNewLabel('Mara Voss 2', 'library'));
  });

  it('ADV2-12: an owner card never moves its copy by a save; Move is its own request + labelled step', async () => {
    const calls: { url: string; method: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, method: String(init.method), body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ id: 'prj000000001', name: 'Mara Voss', scope: 'library' }), { status: 200 });
    }));
    usePipelineStore.setState({ nodes: [linked('c1', maraWithRefs(), { savedId: 'prj000000001', scope: 'project', projectId: 'projA' })], currentProjectId: 'projA' });
    settle();
    await expect(saveCharacter('c1', 'library')).rejects.toThrow('use Move to the library');
    expect(calls).toHaveLength(0);
    const depth0 = S().undoDepth;
    await moveSavedCopy('c1', 'library');
    settle();
    expect(calls[0]).toMatchObject({ url: '/api/bibles/prj000000001', method: 'PATCH', body: { scope: 'library' } });
    expect(S().nodes[0].params.__library).toEqual({ savedId: 'prj000000001', scope: 'library' });
    expect(S().undoDepth - depth0).toBe(1);
    expect(S().undoLabel).toBe(moveLabel('Mara Voss', 'library'));
  });

  it('saving / linking never changes what the Character sends (fingerprint + version untouched → no Sheet re-run)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 'newid0000001', name: 'Mara Voss', scope: 'library' }), { status: 200 })));
    usePipelineStore.setState({ nodes: [charNode('c1', maraWithRefs())], edges: [], currentProjectId: 'projA' });
    settle();
    const before = S().nodes[0];
    const fp = nodeFingerprint(before, S().nodes, S().edges);
    await saveCharacter('c1', 'library');
    settle();
    const after = S().nodes[0];
    expect(after.params.__library).toBeTruthy();
    expect(nodeFingerprint(after, S().nodes, S().edges)).toBe(fp);
    expect(after.variants).toBe(before.variants);
  });
});

describe('R15.2 FIX ADV2-18: Explorer names never read the same; Library reachable', () => {
  it('long names are cut in the middle so their ends stay', () => {
    expect(fitName('Louis R. Pelletier')).toBe('Louis R. Pelletier');
    const a = fitName('Louis Robert Pelletier de Montmagny');
    const b = fitName('Louis Robert Pelletier de Montmagny 2');
    expect([...a].length).toBeLessThanOrEqual(30);
    expect(a).not.toBe(b);
    expect(b.endsWith(' 2')).toBe(true);
  });
  it('two names that would show the same text are shown in full; equal saved names get their save time', () => {
    const long = 'Aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const x = `${long}x yyyyyyyyyyyyy`;
    const z = `${long}z yyyyyyyyyyyyy`;
    expect(fitName(x)).toBe(fitName(z));
    const out = distinctLabels([x, z]);
    expect(out).toEqual([x, z]);
    expect(distinctLabels(['Mara', 'Mara'], (i) => `saved ${i}`)).toEqual(['Mara · saved 0', 'Mara · saved 1']);
  });
  it('a long Other projects list starts folded; short lists and every other group start open', () => {
    expect(groupOpenByDefault('others', 12)).toBe(false);
    expect(groupOpenByDefault('others', 3)).toBe(true);
    expect(GROUP_ORDER.every((g) => g === 'others' || groupOpenByDefault(g, 50))).toBe(true);
  });
  it('a placed card shows "copy" and where it came from; the library row says it is used here', () => {
    const placed = linked('ebe7aaaa-1', maraWithRefs(), { placedFrom: 'lib000000001', placedScope: 'library' });
    const g = libraryGroups({ nodes: [placed], projectId: 'A', saved: { library: [row('lib000000001', { name: 'Mara Voss' })], project: [], others: [] }, drafts: [] });
    expect(g.canvas[0]).toMatchObject({ mark: 'copy', where: 'Copy of saved “Mara Voss”' });
    expect(g.library[0]).toMatchObject({ onCanvas: true, where: 'Used in this project' });
  });
});

describe('R15.2 FIX F4 / BRK2-10 routes: server-minted ids, explicit moves, caller\'s project only', () => {
  let root = '';
  let cwd: ReturnType<typeof vi.spyOn>;
  const gen = () => path.join(root, 'public', 'generated');
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'r152libfix-'));
    await fs.mkdir(path.join(root, '.ars-data'), { recursive: true });
    await fs.mkdir(gen(), { recursive: true });
    await fs.writeFile(path.join(gen(), 'imp-1-mara.webp'), 'x');
    await fs.writeFile(path.join(gen(), 'imp-2-mara.webp'), 'x');
    for (const id of ['projA', 'projB']) await fs.writeFile(path.join(root, '.ars-data', `pipeline-${id}-draft.json`), JSON.stringify({ projectId: id, projectName: id, nodes: [] }));
    cwd = vi.spyOn(process, 'cwd').mockReturnValue(root);
    delete process.env.ARS_GENERATED_DIR;
    principal.current = { kind: 'local' };
    vi.resetModules();
  });
  afterEach(async () => { cwd.mockRestore(); await fs.rm(root, { recursive: true, force: true }); });
  function call(handler: (req: NextApiRequest, res: NextApiResponse) => unknown, method: string, body?: unknown, query: Record<string, string> = {}, headers: Record<string, string> = {}) {
    let status = 0;
    let payload: unknown;
    const res = { setHeader: () => res, status(c: number) { status = c; return res; }, json(d: unknown) { payload = d; return res; } } as unknown as NextApiResponse;
    const req = { method, body, query, headers, socket: {} } as unknown as NextApiRequest;
    return Promise.resolve(handler(req, res)).then(() => ({ status, payload: payload as Record<string, unknown> }));
  }
  const inA = { 'x-ars-project': 'projA' };

  it('a client-chosen new id is refused (404 gone); project saves need the caller\'s own open project', async () => {
    const { default: bibles } = await import('../../pages/api/bibles/index');
    const forged = await call(bibles, 'POST', { bible: maraWithRefs(), id: 'brk2for00001' });
    expect(forged).toMatchObject({ status: 404, payload: { code: 'gone' } });
    expect((await fs.readdir(gen())).filter((f) => f.startsWith('bible-'))).toEqual([]);
    // Body names projB while the caller works in projA → refused; no header → refused.
    expect((await call(bibles, 'POST', { bible: maraWithRefs(), scope: 'project', projectId: 'projB' }, {}, inA)).status).toBe(400);
    expect((await call(bibles, 'POST', { bible: maraWithRefs(), scope: 'project', projectId: 'projA' })).status).toBe(400);
    const ok = await call(bibles, 'POST', { bible: maraWithRefs(), scope: 'project' }, {}, inA);
    expect(ok.payload).toMatchObject({ scope: 'project', projectId: 'projA' });
    expect(ok.payload.id).not.toBe('brk2for00001');
  });

  it('an update never moves the copy (409 move-needed); PATCH moves it; another project cannot update / move it', async () => {
    const { default: bibles } = await import('../../pages/api/bibles/index');
    const { default: one } = await import('../../pages/api/bibles/[id]');
    const saved = await call(bibles, 'POST', { bible: maraWithRefs(), scope: 'project' }, {}, inA);
    const id = saved.payload.id as string;
    expect(await call(bibles, 'POST', { bible: maraWithRefs(), id, scope: 'library' }, {}, inA)).toMatchObject({ status: 409, payload: { code: 'move-needed' } });
    expect((await call(bibles, 'POST', { bible: maraWithRefs(), id }, {}, { 'x-ars-project': 'projB' })).status).toBe(403);
    expect((await call(one, 'PATCH', { scope: 'library' }, { id }, { 'x-ars-project': 'projB' })).status).toBe(403);
    const upd = await call(bibles, 'POST', { bible: maraWithRefs({ name: 'Mara V.' }), id }, {}, inA);
    expect(upd.payload).toMatchObject({ id, scope: 'project', projectId: 'projA' });
    const moved = await call(one, 'PATCH', { scope: 'library' }, { id }, inA);
    expect(moved.payload).toMatchObject({ id, scope: 'library' });
    const list = (await call(bibles, 'GET', undefined, { projectId: 'projA' })).payload as Record<string, SavedBibleSummary[]>;
    expect([list.project.length, list.library.length]).toEqual([0, 1]);
    // Back into projA from projA.
    expect((await call(one, 'PATCH', { scope: 'project', projectId: 'projA' }, { id }, inA)).payload).toMatchObject({ scope: 'project', projectId: 'projA' });
  });

  it('ADV2-11: the saved file holds wired pictures as its own (no link to a card of some canvas)', async () => {
    const { default: bibles } = await import('../../pages/api/bibles/index');
    await call(bibles, 'POST', { bible: mara({ refs: [wiredRef], heroRefId: 'ref-w', excluded: [{ nodeId: 'x', variantId: 'y' }] }), scope: 'library' });
    const f = (await fs.readdir(gen())).find((x) => x.startsWith('bible-'))!;
    const b = JSON.parse(readFileSync(path.join(gen(), f), 'utf8')).bible as CharacterBible;
    expect(b.refs.map((r) => [r.source, r.link])).toEqual([['import', undefined]]);
    expect(b.excluded).toBeUndefined();
  });
});
