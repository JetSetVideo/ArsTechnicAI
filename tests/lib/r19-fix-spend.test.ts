// R19 FIX SPEND — Q1 (last spenders join the toolbar: Character boards, Drawing Studio AI fill), Q2 (two tabs never pay
// twice or lose a paid version: cross-tab run lock + draft revisions), Q3 (Style DNA freshness counts its reference
// pictures; flipping a DNA setting back is not a change; cards stamped before never re-key).
// Repros: ~/.hermes/cache/scratch/r19/breaker/ (BRK-01, BRK-02, BRK-06, BRK-08). Every paid fetch faked + counted.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import '../../lib/pipeline/runners/index';
import { flushPipelineSave, usePipelineStore, withRunApproval } from '../../stores/pipelineStore';
import { useSettingsStore } from '../../stores';
import { useToastStore } from '../../stores/toastStore';
import { addRefs } from '../../lib/bible/edit';
import { withBible } from '../../lib/bible/legacy';
import { approveHero, heroKeyOf } from '../../lib/bible';
import { boardRunAllowed, planBoards, quoteBoards, runBoardPlans } from '../../lib/pipeline/bibleBoards';
import { isBoardRunning, startBoardRun } from '../../components/workshop/boards/boardRuns';
import { runThisBoard } from '../../components/workshop/flow/RunTargetButton';
import {
  DNA_FREE_META, DNA_KEY_META, DNA_REFS_META, isUpToDate, quoteRun, ranUnchanged, wiredStyleRefsStamp, wiredStyleStamp,
} from '../../lib/pipeline/runQuote';
import {
  __setTabLockEnv, acquireRunLock, carryOwnNewVersions, holdsRunLock, LEASE_MS, otherTabRun, revFromHead, saveAllowed, withRevPrefix,
} from '../../lib/pipeline/tabLock';
import { __resetAiFillGate, aiFillQuote, aiFillRunning, aiFillUsd, beginAiFill, endAiFill } from '../../lib/draw/ai/spend';
import type { NodeVariant, PipelineNode } from '../../types/pipeline';
import { PNG, edge, mara, node } from './bible-fixtures';

const ROOT = join(__dirname, '..', '..');
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const S = () => usePipelineStore.getState();
const card = (id: string) => S().nodes.find((n) => n.id === id)!;
const settle = (ms = 350) => new Promise((r) => setTimeout(r, ms));

let seq = 0;
const ids = (p: string) => `${p}-${++seq}`;
/** A Character with an approved hero master; `madeFace` = its Face sheet board already made (pictures in the bible). */
function heroChar(id: string, madeFace = false): PipelineNode {
  let b = addRefs(mara(), [{ url: PNG, tags: { view: 'front' } }], ids);
  b = approveHero(b, b.refs[0].id);
  if (madeFace) b = addRefs(b, [{ url: `${PNG}#face`, tags: { view: 'left' }, source: 'board', board: 'face', heroKey: heroKeyOf(b) }], ids);
  return withBible(node(id, 'character-profile', [], { title: 'Character' }), b);
}

// ── Q1 · Character boards (BRK-01) ─────────────────────────────────────────────────────────────────────────────
describe('Q1 BRK-01 — a board already made always asks before it pays again (toolbar rule)', () => {
  it('quote: a made board under the limit needs a confirm ("again"); a new one does not', () => {
    const made = quoteBoards(planBoards('c', { nodes: [heroChar('c', true)], edges: [] }, {}, ['face']), 1);
    expect(made.usd).toBeGreaterThan(0);
    expect(made.usd).toBeLessThan(1);
    expect(made.again).toEqual(['face']);
    expect(made.needsConfirm).toBe(true);           // HEAD: false (usd ≤ limit) → re-paid silently
    const fresh = quoteBoards(planBoards('c', { nodes: [heroChar('c')], edges: [] }, {}, ['face']), 1);
    expect(fresh.again).toEqual([]);
    expect(fresh.needsConfirm).toBe(false);
  });
  it('runner backstop: a made board run without the confirmed price is refused before any call', async () => {
    const plans = planBoards('c', { nodes: [heroChar('c', true)], edges: [] }, {}, ['face']);
    const q = quoteBoards(plans, 1);
    expect(boardRunAllowed(q)).toBe(false);
    expect(boardRunAllowed(q, q.usd)).toBe(true);
    const fetch = vi.fn();
    const out = await runBoardPlans(plans, { fetch: fetch as never, toDataUrl: async (u) => u, addRefs: () => 0, apiKey: 'k', name: 'Mara', limit: 1 });
    expect(out.refused).toMatch(/already made/);
    expect(fetch).not.toHaveBeenCalled();
  });

  describe('runThisBoard (no toolbar mounted) + the store sees a board batch as a run', () => {
    const realFetch = window.fetch;
    let generates = 0;
    beforeEach(() => {
      generates = 0;
      usePipelineStore.setState({ runningNodeIds: [], isRunning: false } as never);
      const st = useSettingsStore.getState();
      useSettingsStore.setState({ settings: { ...st.settings, aiProvider: { ...st.settings.aiProvider, apiKey: 'fake-key' } } });
      window.fetch = (async (url: string) => {
        await new Promise((r) => setTimeout(r, 20));
        if (String(url).endsWith('/generate')) { generates += 1; return new Response(JSON.stringify({ dataUrl: PNG })); }
        return new Response(JSON.stringify({ url: `/generated/fixspend-b${generates}.webp` }));
      }) as typeof fetch;
    });
    afterEach(() => { window.fetch = realFetch; S().clearAll(); });

    it('Re-run of a made board → "asked", 0 paid calls (HEAD: 5 more calls, no confirm)', async () => {
      usePipelineStore.setState({ nodes: [heroChar('c', true)], edges: [] });
      expect(await runThisBoard('c', ['face'], {})).toBe('asked');
      await settle(60);
      expect(generates).toBe(0);
    });
    it('a new board under the limit runs at once: calls = the quote; the Character reads as running meanwhile', async () => {
      usePipelineStore.setState({ nodes: [heroChar('c')], edges: [] });
      const quoted = quoteBoards(planBoards('c', S(), {}, ['face'])).runs;
      const run = runThisBoard('c', ['face'], {});
      await settle(5);
      expect(isBoardRunning('c')).toBe(true);
      expect(S().runningNodeIds).toContain('c');
      // One spender at a time: the toolbar's runAll is busy while the board batch runs.
      expect((await S().runAll('k')).status).toBe('busy');
      expect(await run).toBe('ran');
      expect(generates).toBe(quoted);
      expect(S().runningNodeIds).not.toContain('c');
    });
  });

  it('source: the board panel never starts a batch itself — only through runThisBoard (the toolbar way)', () => {
    const panel = src('components/workshop/boards/BibleBoards.tsx');
    expect(panel).not.toMatch(/startBoardRun\(/);
    expect(panel).toMatch(/runThisBoard\(nodeId, ids, opts\)/);
    expect(panel).not.toMatch(/'Re-run'/);
    // The toolbar owns the board confirm (deliberate press; Enter never spends — w10 gate style).
    const bar = src('components/workshop/flow/RunTargetButton.tsx');
    expect(bar).toMatch(/data-run-board-confirm/);
    expect(bar).toMatch(/isDeliberateConfirm\(a\.openedAt, Date\.now\(\), e\.detail\)\) return;\n    setBoardAsk\(null\)/);
  });
});

// ── Q1 · Drawing Studio AI fill (BRK-02) ───────────────────────────────────────────────────────────────────────
describe('Q1 BRK-02 — Drawing Studio AI fill: price, ask above the limit, one call in flight', () => {
  afterEach(() => __resetAiFillGate());
  it('prices a Gemini fill with the workshop estimate; over the limit or an unknown price asks', () => {
    const usd = aiFillUsd({ id: 'google-gemini', provider: 'google-gemini' }, { prompt: 'a red fox', pictures: 2 })!;
    expect(usd).toBeGreaterThan(0.01);
    expect(usd).toBeLessThan(0.5);
    expect(aiFillQuote(usd, 1).needsConfirm).toBe(false);
    expect(aiFillQuote(usd, 0).needsConfirm).toBe(true);           // a user who set $0 is asked every time
    expect(aiFillQuote(usd, 1).line).toMatch(/^≈ \$0\.\d\d per fill$/);
    const custom = aiFillQuote(aiFillUsd({ id: 'custom:x', provider: 'custom' }, { prompt: 'x', pictures: 1 }), 1);
    expect(custom.usd).toBeNull();
    expect(custom.needsConfirm).toBe(true);
  });
  it('⌘↵ twice: the second press finds the gate taken (one call); the gate frees when the first ends', () => {
    const first = beginAiFill();
    expect(first).not.toBeNull();
    expect(aiFillRunning()).toBe(true);
    expect(beginAiFill()).toBeNull();
    endAiFill(Symbol('not the holder'));
    expect(aiFillRunning()).toBe(true);
    endAiFill(first);
    expect(beginAiFill()).not.toBeNull();
  });
  it('source: the panel takes the gate before any await and asks with a deliberate press (Enter never spends)', () => {
    const panel = src('components/draw/AiPanel.tsx');
    const run = panel.slice(panel.indexOf('const run = async'), panel.indexOf('const closeAsk'));
    expect(run.indexOf('aiFillRunning()')).toBeGreaterThan(-1);
    expect(run.indexOf('beginAiFill()')).toBeLessThan(run.indexOf('await '));
    expect(run).toMatch(/endAiFill\(token\)/);
    expect(panel).toMatch(/isDeliberateConfirm\(ask\.at, Date\.now\(\), e\.detail\)/);
    expect(panel).toMatch(/if \(e\.key === 'Enter'\) \{ e\.preventDefault\(\)/);
    expect(panel).toMatch(/data-testid="ai-price"/);
  });
});

// ── Q2 · two tabs (BRK-06) ─────────────────────────────────────────────────────────────────────────────────────
describe('Q2 BRK-06 — cross-tab run lock', () => {
  let clock = 1_000_000;
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
  const otherTab = (pid: string, until = clock + LEASE_MS) => store.set(`ars:run-lock:${pid}`, JSON.stringify({ tab: 'tab-B', what: 'Run pipeline', until }));
  beforeEach(() => { store.clear(); __setTabLockEnv({ storage, channel: null, now: () => clock, tabId: 'tab-A' }); });
  afterEach(() => __setTabLockEnv(null));

  it('a live lease of another tab blocks; an expired one does not; this tab is re-entrant and releases', () => {
    otherTab('p1');
    expect(otherTabRun('p1')?.tab).toBe('tab-B');
    expect(acquireRunLock('p1')).toBeNull();
    clock += LEASE_MS + 1;                      // that tab closed mid-run and stopped renewing
    expect(otherTabRun('p1')).toBeNull();
    const r1 = acquireRunLock('p1', 'Run pipeline')!;
    const r2 = acquireRunLock('p1', 'a card')!;
    expect(holdsRunLock('p1')).toBe(true);
    r2();
    expect(holdsRunLock('p1')).toBe(true);
    r1();
    expect(holdsRunLock('p1')).toBe(false);
    expect(store.has('ars:run-lock:p1')).toBe(false);
  });

  it('while the other tab runs: runAll is busy, a bare runNode is refused — 0 paid calls', async () => {
    const calls = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ text: "x" })));
    vi.stubGlobal('fetch', calls);
    try {
      S().clearAll();
      const n = S().addNode('logline-gen' as never) as unknown as PipelineNode;
      S().setParam(n.id, 'premise', 'a heist on the moon');
      usePipelineStore.setState({ currentProjectId: 'p1', runningNodeIds: [], isRunning: false } as never);
      otherTab('p1');
      expect((await S().runAll('k')).status).toBe('busy');
      await S().runNode(n.id, 'k');
      expect(calls.mock.calls.filter(([u]) => String(u).includes('/api/pipeline/generate'))).toHaveLength(0);
      expect(useToastStore.getState().toasts.some((t) => /another tab/i.test(`${t.title}`))).toBe(true);
      // The other tab finished: this tab may run (and takes the lock while it does).
      store.delete('ars:run-lock:p1');
      expect((await S().runAll('k')).status).toBe('ran');
      expect(calls.mock.calls.filter(([u]) => String(u).includes('/api/pipeline/generate'))).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
      usePipelineStore.setState({ currentProjectId: null } as never);
      S().clearAll();
    }
  });
});

describe('Q2 BRK-06 — draft revisions: a stale save is refused, never overwrites versions it has not seen', () => {
  it('pure rules: rev read from the head, stale base refused, legacy (no rev) allowed, cache prefix swap', () => {
    expect(revFromHead('{"rev":12,"projectId":"p"')).toBe(12);
    expect(revFromHead('{"projectId":"p","rev":3')).toBe(0);
    expect(saveAllowed(4, 5)).toBe(false);
    expect(saveAllowed(5, 5)).toBe(true);
    expect(saveAllowed(undefined, 5)).toBe(true);
    expect(withRevPrefix('{"rev":4,"nodes":[]}', 5)).toBe('{"rev":5,"nodes":[]}');
  });
  it('adopting a newer draft carries the versions this tab made since its last save (no paid version lost)', () => {
    const v = (id: string) => ({ id } as NodeVariant);
    const disk = [{ id: 'a', variants: [v('a-other'), v('a1')] }, { id: 'b', variants: [v('b1')] }];
    const local = [{ id: 'a', variants: [v('a-mine'), v('a1')] }, { id: 'b', variants: [v('b1')] }];
    const out = carryOwnNewVersions(disk, local, new Set(['a1', 'b1']));
    expect(out.carried).toBe(1);
    expect(out.nodes[0].variants.map((x) => x.id)).toEqual(['a-mine', 'a-other', 'a1']);
    // A version the OTHER tab deleted (known here, gone there) is not brought back.
    expect(carryOwnNewVersions([{ id: 'b', variants: [] }], local.slice(1), new Set(['b1'])).nodes[0].variants).toEqual([]);
  });

  describe('pages/api/workspace/save.ts (real handler, scratch data dir)', () => {
    let dir = '';
    let handler: (req: unknown, res: unknown) => Promise<unknown>;
    beforeEach(async () => {
      dir = mkdtempSync(join(process.env.TMPDIR ?? '/tmp', 'r19fixspend-'));
      vi.resetModules();
      vi.spyOn(process, 'cwd').mockReturnValue(dir);
      vi.doMock('@/lib/auth/requestAuth', () => ({ withPrincipal: (h: (a: unknown, b: unknown, c: unknown) => unknown) => (req: unknown, res: unknown) => h(req, res, { kind: 'local' }) }));
      handler = (await import('../../pages/api/workspace/save')).default as never;
    });
    afterEach(() => { vi.restoreAllMocks(); vi.doUnmock('@/lib/auth/requestAuth'); rmSync(dir, { recursive: true, force: true }); });
    const post = async (pipeline: Record<string, unknown>) => {
      const out: { status: number; body: Record<string, unknown> } = { status: 0, body: {} };
      const res = { status(c: number) { out.status = c; return this; }, json(b: Record<string, unknown>) { out.body = b; return this; } };
      await handler({ method: 'POST', body: { projectId: 'p1', projectName: 'Sandbox', pipeline } }, res);
      return out;
    };
    const draft = () => JSON.parse(readFileSync(join(dir, '.ars-data', 'pipeline-p1-draft.json'), 'utf8'));
    const nodesWith = (...v: string[]) => [{ id: 'n', variants: v.map((id) => ({ id })) }];

    it('tab A saves (rev 1), tab B saves on rev 0 → 409, draft keeps A\'s paid version; B on rev 1 → rev 2', async () => {
      expect((await post({ rev: 0, nodes: nodesWith('base') })).body.pipelineRev).toBe(1);
      expect((await post({ rev: 1, nodes: nodesWith('paid-by-A', 'base') })).body.pipelineRev).toBe(2);
      const stale = await post({ rev: 1, nodes: nodesWith('B-edit', 'base') });   // B never saw A's run
      expect(stale.status).toBe(409);
      expect(stale.body.code).toBe('stale-draft');
      expect(draft().nodes[0].variants.map((x: { id: string }) => x.id)).toEqual(['paid-by-A', 'base']);
      expect(readFileSync(join(dir, '.ars-data', 'pipeline-p1-draft.json'), 'utf8').startsWith('{"rev":2,')).toBe(true);
      expect((await post({ rev: 2, nodes: nodesWith('B-edit', 'paid-by-A', 'base') })).body.pipelineRev).toBe(3);
      // An older client (no rev) still saves (legacy), and the revision still moves on.
      expect((await post({ nodes: nodesWith('legacy') })).body.pipelineRev).toBe(4);
    });
  });

  it('store: a refused save adopts the newer draft, keeps this tab\'s new version, says why', async () => {
    const base = { id: 'base-v', label: 'base', text: 'base' } as NodeVariant;
    let disk: Record<string, unknown> = { rev: 3, nodes: [{ ...node('n1', 'logline-gen', [base]), status: 'idle' }], edges: [] };
    const saves: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).startsWith('/api/workspace/save')) {
        const b = JSON.parse(String(init?.body));
        saves.push(b.pipeline);
        return b.pipeline.rev < (disk.rev as number) ? new Response(JSON.stringify({ code: 'stale-draft', rev: disk.rev }), { status: 409 }) : new Response(JSON.stringify({ success: true, pipelineRev: (disk.rev as number) + 1 }));
      }
      if (String(url).startsWith('/api/workspace/load')) return new Response(JSON.stringify({ pipeline: disk }));
      return new Response('{}', { status: 404 });
    }));
    try {
      S().clearAll();
      localStorage.removeItem('ars:pipeline-workshop:p-adopt');
      usePipelineStore.setState({ currentProjectId: null } as never);
      await S().loadForProject('p-adopt', 'Sandbox');                 // this tab: rev 3
      expect(card('n1').variants.map((v) => v.id)).toEqual(['base-v']);
      S().addVariant('n1', { label: 'paid here', text: 'from A' } as never);   // a paid version made in this tab
      const mine = card('n1').variants[0].id;
      // Meanwhile another window saved rev 5 with its own version (this tab never heard of it).
      disk = { rev: 5, nodes: [{ ...node('n1', 'logline-gen', [{ id: 'other-tab-v', label: 'B', text: 'from B' } as NodeVariant, base]), status: 'idle' }], edges: [] };
      await flushPipelineSave();
      await settle(50);
      expect(saves[0]?.rev).toBe(3);
      const ids = card('n1').variants.map((v) => v.id);
      expect(ids).toContain('other-tab-v');            // the newer draft is shown (not overwritten)
      expect(ids).toContain(mine);                     // this tab's paid version is not lost
      expect(useToastStore.getState().toasts.some((t) => /changed in another tab/.test(`${t.title}`))).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      usePipelineStore.setState({ currentProjectId: null, hasLoadedProject: false } as never);
      S().clearAll();
    }
  });
});

// ── Q3 · Style DNA reference pictures (BRK-08) ──────────────────────────────────────────────────────────────────
describe('Q3 BRK-08 — Style DNA freshness counts its reference pictures; A → B → A is not a change', () => {
  let bodies = 0;
  const sent: string[] = [];
  beforeEach(() => {
    S().clearAll(); bodies = 0; sent.length = 0;
    usePipelineStore.setState({ runningNodeIds: [], isRunning: false } as never);
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/api/pipeline/generate')) { bodies += 1; sent.push(String(init?.body ?? '')); return new Response(JSON.stringify({ dataUrl: PNG, model: 'fake' }), { status: 200 }); }
      if (String(url).includes('/api/pipeline/save-output')) return new Response(JSON.stringify({ url: '/generated/fixspend-sheet.webp', fileName: 'fixspend-sheet.webp', outputPath: '/x/fixspend-sheet.webp', library: true }));
      return new Response('{}', { status: 404 });
    }));
  });
  afterEach(() => { S().clearAll(); vi.unstubAllGlobals(); });
  const scene = () => {
    const char = withBible(node('char', 'character-profile'), mara({ refs: [{ id: 'r1', url: PNG, tags: {}, source: 'import' }], heroRefId: 'r1' }));
    const refsImp = node('ref', 'import', [{ id: 'rv1', label: 'ref1', image: `${PNG}#ref-one`, meta: {} } as NodeVariant], { params: { kind: 'pictures' } } as Partial<PipelineNode>);
    const dna = node('dna', 'style-dna', [], { stage: 'concept', params: { artStyle: 'watercolor', keywords: ['KW-ONE'] } } as Partial<PipelineNode>);
    const sheet = node('sheet', 'character-sheet-gen', [], { params: { layout: 'turnaround', emotion: 'neutral', emotionIntensity: 'moderate', artStyle: 'cinematic', aspectRatio: '16:9' } } as Partial<PipelineNode>);
    usePipelineStore.setState({ nodes: [char, refsImp, dna, sheet], edges: [edge('char', 'sheet', 'character', 'character', 'character'), edge('dna', 'sheet', 'style', 'style', 'style'), edge('ref', 'dna', 'refs', 'image-set')] });
  };
  const swapRef = () => usePipelineStore.setState((s) => ({ nodes: s.nodes.map((n) => (n.id === 'ref' ? { ...n, variants: [{ id: 'rv2', label: 'ref2', image: `${PNG}#ref-two`, meta: {} } as NodeVariant] } : n)) }));

  it('replacing the DNA\'s reference picture makes the Sheet CHANGED (not "Run again"); a plain run sends ref-two', async () => {
    scene(); await settle();
    await S().runNode('sheet', 'k');
    expect(bodies).toBe(1);
    expect(card('sheet').variants[0].meta?.[DNA_REFS_META]).toBe(wiredStyleRefsStamp(card('sheet'), S().nodes, S().edges));
    swapRef(); await settle();
    expect(isUpToDate(card('sheet'), S().nodes, S().edges)).toBe(false);
    expect(ranUnchanged(card('sheet'), S().nodes, S().edges)).toBe(false);   // HEAD: true → "done, pays again" wording + backstop refusal
    const q = quoteRun(S().nodes, S().edges, {});
    expect(q.nodes.sheet?.action).toBe('run');
    expect(q.nodes.sheet?.again).toBeFalsy();
    await S().runNode('sheet', 'k');                                         // a changed input: the backstop lets it through
    expect(bodies).toBe(2);
    expect(sent[1]).toMatch(/ref-two/);
  });

  it('A → B → A through the toolbar (the DNA card re-runs, new version): back to A is "Run again", asked; 0 calls unconfirmed', async () => {
    scene(); await settle();
    const qa = quoteRun(S().nodes, S().edges, {});
    expect((await S().runAll('k', { approvedUsd: qa.usd })).status).toBe('ran');      // A
    S().setParam('dna', 'keywords', ['KW-TWO']); await settle();
    const qb = quoteRun(S().nodes, S().edges, {});
    expect(qb.nodes.sheet?.again).toBeFalsy();                                          // B is a real change
    expect((await S().runAll('k', { approvedUsd: qb.usd })).status).toBe('ran');      // B
    expect(bodies).toBe(2);
    S().setParam('dna', 'keywords', ['KW-ONE']); await settle();                       // back to A
    const q = quoteRun(S().nodes, S().edges, {});
    expect(q.nodes.sheet?.action).toBe('run');
    expect(q.nodes.sheet?.again).toBe(true);                                            // HEAD: false → ≈$0.068 re-paid unasked
    expect(q.needsConfirm).toBe(true);
    expect((await S().runAll('k')).status).toBe('needs-confirm');                       // the toolbar asks
    expect((await S().runAll('k', { approvedUsd: 0 })).status).toBe('needs-confirm');
    expect(bodies).toBe(2);
    expect((await S().runAll('k', { again: false, approvedUsd: q.usd })).status).toBe('ran');  // Spend pressed
    expect(bodies).toBe(3);
  });

  it('A → B → A by a bare runNode (DNA card not re-run): refused by the store backstop, 0 calls', async () => {
    scene(); await settle();
    await S().runNode('sheet', 'k');                // A
    S().setParam('dna', 'keywords', ['KW-TWO']); await settle();
    await S().runNode('sheet', 'k');                // B (changed input)
    expect(bodies).toBe(2);
    S().setParam('dna', 'keywords', ['KW-ONE']); await settle();
    expect(ranUnchanged(card('sheet'), S().nodes, S().edges)).toBe(true);
    await S().runNode('sheet', 'k');
    expect(bodies).toBe(2);
    await withRunApproval('sheet', () => S().runNode('sheet', 'k'));                   // the confirmed Run again
    expect(bodies).toBe(3);
  });

  it('cards stamped before (no dnaRefs / no dnaKey) keep their freshness after a picture swap — never re-keyed', async () => {
    scene(); await settle();
    await S().runNode('sheet', 'k');
    usePipelineStore.setState((s) => ({ nodes: s.nodes.map((n) => (n.id !== 'sheet' ? n : {
      ...n, variants: [{ ...n.variants[0], meta: { ...n.variants[0].meta, [DNA_REFS_META]: undefined, [DNA_FREE_META]: undefined } }, ...n.variants.slice(1)] })) }));
    expect(card('sheet').variants[0].meta?.[DNA_KEY_META]).toBe(wiredStyleStamp(card('sheet'), S().nodes, S().edges));
    swapRef(); await settle();
    expect(isUpToDate(card('sheet'), S().nodes, S().edges)).toBe(true);
    // Its next run records the pictures.
    await withRunApproval('sheet', () => S().runNode('sheet', 'k'));
    expect(typeof card('sheet').variants[0].meta?.[DNA_REFS_META]).toBe('string');
  });
});
