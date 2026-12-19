// R16 lane RUN — GN-3 (blocked: one line = which card + what to do; a click points at the card), H4 (the toolbar runs;
// the w10-safety confirm gate lives in RunTargetButton), STR-09 (selection count = what runs, upstream counted apart,
// "waits for X (runs first)" instead of "set up first"), A11Y-01 (focus back to Run) and run announcements (A11Y-04).
// No network: fetch is faked and every paid call is counted.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PipelineEdge } from '@/types/pipeline';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { useUserStore } from '../../stores/userStore';
import { clearGenerateApprovals } from '@/lib/pipeline/runners/generate';
import { blockedLine, quoteRun, runEndLine, runStartLine, shortFix } from '@/lib/pipeline/runQuote';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
interface Call { url: string; body: any }
function fakeFetch(calls: Call[]) {
  return (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ url: String(url), body });
    const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data }) as Response;
    if (url === '/api/pipeline/generate') return ok(body.kind === 'text' ? { text: 'alt', model: 'gemini-3.8-flash' } : { dataUrl: PNG, model: 'gemini-3.1-flash-image' });
    if (url === '/api/pipeline/save-output') return ok({ fileName: `${body.stem}.${body.format}`, outputPath: `/lib/${body.stem}.${body.format}`, folder: '/lib', url: PNG }); // data URL: the next Generate reads it without a fetch
    return { ok: false, status: 404, json: async () => ({ error: 'nope' }) } as Response;
  }) as unknown as typeof fetch;
}
const paid = (calls: Call[]) => calls.filter((c) => c.url === '/api/pipeline/generate').length;
const st = () => usePipelineStore.getState();
const project = () => useUserStore.getState().currentProject?.name;
function reset() {
  usePipelineStore.setState({
    nodes: [], edges: [], pendingEdge: null, selectedId: null, openStages: [], collapsedStages: [], runningNodeIds: [], isRunning: false,
  } as never);
  useToastStore.setState({ toasts: [] } as never);
  clearGenerateApprovals();
}
const src = (f: string) => readFileSync(resolve(__dirname, '../../', f), 'utf8');

describe('STR-09 — selection count = what runs', () => {
  beforeEach(reset);
  afterEach(() => vi.unstubAllGlobals());

  it('G3 (never run) → G4.pictures, G4 selected: 2 runnable (1 upstream), G4 waits for G3, runAll makes exactly 2 calls', async () => {
    const g3 = st().addNode('generate')!.id;
    st().setParam(g3, 'model', 'nb2'); // R17 OPTIONS (GX-9/L6): new cards default to NB3; this test fakes the NB2 route
    st().setParam(g3, 'instruction', 'a lighthouse');
    st().setParam(g3, 'variantCount', 1);
    const g4 = st().addNode('generate')!.id;
    st().setParam(g4, 'model', 'nb2');
    st().setParam(g4, 'instruction', 'same, at night');
    st().setParam(g4, 'variantCount', 1);
    usePipelineStore.setState({ edges: [{ id: 'e34', from: g3, fromPort: 'out', to: g4, toPort: 'pictures', type: 'image' } as PipelineEdge] } as never);

    const q = quoteRun(st().nodes, st().edges, { project: project(), only: [g4] });
    expect(q.target?.sort()).toEqual([g3, g4].sort());
    expect(q.runnable).toBe(2);
    expect(q.upstreamRunnable).toBe(1);
    expect(q.blocked).toHaveLength(0);
    // Not "set up first": it is not ready yet only because G3 has not run — and G3 runs first.
    expect(q.nodes[g4].blocker).toBeUndefined();
    expect(q.nodes[g4].waitsFor).toEqual([st().nodes.find((n) => n.id === g3)!.title]);

    const calls: Call[] = [];
    vi.stubGlobal('fetch', fakeFetch(calls));
    const r = await st().runAll('k', { only: [g4] } as never);
    expect(r.status).toBe('ran');
    expect(paid(calls)).toBe(q.runnable);
  });

  it('pipeline run: upstreamRunnable is 0; a selection of a ready card alone adds no upstream', () => {
    const g = st().addNode('generate')!.id;
    st().setParam(g, 'instruction', 'a kite');
    expect(quoteRun(st().nodes, st().edges, { project: project() }).upstreamRunnable).toBe(0);
    const sel = quoteRun(st().nodes, st().edges, { project: project(), only: [g] });
    expect(sel).toMatchObject({ runnable: 1, upstreamRunnable: 0 });
  });
});

describe('GN-3 — a blocked card says what to do, in one line', () => {
  beforeEach(reset);

  it('an empty Generate is blocked with a short fix; the line names the card', () => {
    const g = st().addNode('generate')!.id;
    const q = quoteRun(st().nodes, st().edges, { project: project(), hasKey: true });
    expect(q.runnable).toBe(0);
    expect(q.blocked.map((b) => b.id)).toEqual([g]);
    const b = q.blocked[0];
    expect(b.short && b.short.length).toBeGreaterThan(3);
    expect(b.short!.length).toBeLessThanOrEqual(60);
    expect(blockedLine(b).startsWith(`${b.title}: `)).toBe(true);
    expect(blockedLine(b)).not.toMatch(/Nothing was sent/);
    expect(blockedLine({ ...b, short: 'Wire a prompt or a picture' })).toBe(`${b.title}: wire a prompt or a picture`);
    expect(blockedLine({ ...b, short: 'Nano Banana 3 needs a picture' })).toBe(`${b.title}: Nano Banana 3 needs a picture`);
  });

  it('shortFix: plan short wins; model/loop words; long sentences cut to the fix part', () => {
    expect(shortFix({ short: 'add a prompt or a picture', blocker: 'x', blockKind: 'setup' })).toBe('add a prompt or a picture');
    expect(shortFix({ blocker: 'model unavailable to your key', blockKind: 'model' })).toBe('switch to a model your key can use');
    expect(shortFix({ blocker: 'in a loop of wires: A → B → A', blockKind: 'loop' })).toBe('remove one wire of the loop');
    expect(shortFix({ blocker: 'Pictures: “Import” is wired but empty — give it a picture first. Nothing was sent.', blockKind: 'setup' }))
      .toBe('give it a picture first');
    expect(shortFix({ blocker: 'Free instruction: write what you want in Instruction (or wire a Prompt).', blockKind: 'setup' }))
      .toBe('write what you want in Instruction (or wire a Prompt)');
    const long = shortFix({ blocker: 'Nano Banana 3 edits a picture: wire one into Pictures (as Subject) or Picture + notes — or switch to Nano Banana 2 to make one from words.', blockKind: 'setup' });
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('run announcements (A11Y-04)', () => {
  it('start: one card by name, several by count, price when paid', () => {
    expect(runStartLine(['Generate'], 0.07)).toBe('Running Generate · ≈ $0.07…');
    expect(runStartLine(['Prompt', 'Generate'])).toBe('Running 2 cards…');
  });
  it('end: finished / failed / stopped, per card and in total', () => {
    expect(runEndLine([{ title: 'Generate', added: 2 }])).toBe('Generate finished · 2 new versions');
    expect(runEndLine([{ title: 'Generate', added: 0, error: 'Model unavailable (x). Your key cannot use it.' }])).toBe('Generate failed: Model unavailable (x).');
    expect(runEndLine([{ title: 'A', added: 1 }, { title: 'B', added: 0, error: 'Could not save the file. Nothing was sent.' }]))
      .toBe('Run finished · 2 cards · 1 new version · 1 failed: B — Could not save the file.');
    expect(runEndLine([{ title: 'Generate', added: 3 }], true)).toBe('Generate stopped · 3 new versions');
    expect(runEndLine([])).toBe('Run finished · nothing new');
  });
});

describe('H4 + A11Y-01 source gates (RunTargetButton)', () => {
  const btn = src('components/workshop/flow/RunTargetButton.tsx');
  it('the w10-safety confirm lives in the toolbar: Cancel focused, Enter never spends, deliberate Spend', () => {
    expect(btn).toMatch(/e\.key === 'Enter'\) \{ e\.preventDefault\(\)/);
    expect(btn).toMatch(/cancelRef\.current\?\.focus\(\)/);
    expect(btn).toMatch(/isDeliberateConfirm\(a\.openedAt, Date\.now\(\), e\.detail\)/);
    expect(src('tests/lib/w10-safety.test.ts')).toMatch(/for \(const f of \['components\/workshop\/flow\/RunTargetButton\.tsx'\]\)/);
  });
  it('one blocked card and nothing else: line 2 = blockedLine, click points at it (no dialog)', () => {
    expect(btn).toMatch(/pointAt \? blockedLine\(pointAt\)/);
    expect(btn).toMatch(/if \(nothingCanRun && blocked\.length === 1\) \{ openBlocked\(blocked\[0\]\); return; \}/);
    expect(btn).toMatch(/revealCards\(\[b\.id\]\)/);
    expect(btn).toMatch(/data-run-points-at=\{pointAt\?\.id\}/);
  });
  it('selection label counts what runs; focus returns to Run after Spend and after a run; runs are announced', () => {
    expect(btn).toMatch(/Run selection · \$\{cards\(state === 'nothing' \? selectedCount : shown\.runnable\)\}/);
    expect(btn).toMatch(/setAsk\(null\);\s*\/\/ A11Y-01[^\n]*\n\s*setTimeout\(\(\) => runRef\.current\?\.focus/);
    expect(btn).toMatch(/announce\(runEndLine\(results, w\.stopped\)\)/);
    expect(btn).not.toMatch(/\sdisabled=\{/);
  });
});
