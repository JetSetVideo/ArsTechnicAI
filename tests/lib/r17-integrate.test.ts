// R17 INTEGRATE — the parent's pass over every lane proposal (artifacts/r17-generate-node/*/proposals.md).
// OPTIONS P1 (new-card model order), OPTIONS P2 = PANEL PP1 (grounding / safety / NB2 thinking reach Google), OPTIONS P4
// (search suggestions kept on the version), FACE P2 + PANEL PP2 (shell events), FRAME P1/P2 (fold = labelled undo step).
// No network: fetch is faked and every paid call is counted.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { clearGenerateApprovals } from '@/lib/pipeline/runners/generate';
import { defaultImageModel, wordsPictureUsd } from '@/lib/ai/keyModels';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
interface Call { url: string; body: any }
const SUGGEST = '<div class="chip">lighthouse Brittany</div>';
function fakeFetch(calls: Call[]) {
  return (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ url: String(url), body });
    const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data }) as Response;
    if (url === '/api/pipeline/generate') return ok({ dataUrl: PNG, model: body.model, ...(body.grounding ? { searchSuggestions: SUGGEST } : {}) });
    if (url === '/api/nb3/run') return ok({ images: [{ url: '/generated/nb3-fake.png', width: 1024, height: 1024 }], model: 'gemini-nano-banana-3', ...(body.op?.grounding ? { searchSuggestions: SUGGEST } : {}) });
    if (url === '/api/pipeline/save-output') return ok({ fileName: `${body.stem}.${body.format}`, outputPath: `/lib/${body.stem}.${body.format}`, folder: '/lib', url: PNG });
    return { ok: false, status: 404, json: async () => ({ error: 'nope' }) } as Response;
  }) as unknown as typeof fetch;
}
const st = () => usePipelineStore.getState();
const src = (f: string) => readFileSync(resolve(__dirname, '../../', f), 'utf8');
function reset() {
  usePipelineStore.setState({
    nodes: [], edges: [], pendingEdge: null, selectedId: null, openStages: [], collapsedStages: [], runningNodeIds: [], isRunning: false,
  } as never);
  useToastStore.setState({ toasts: [] } as never);
  clearGenerateApprovals();
}
function card(params: Record<string, unknown>): string {
  const id = st().addNode('generate')!.id;
  usePipelineStore.setState({ nodes: st().nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, instruction: 'a lighthouse', variantCount: 1, ...params } } : n)) } as never);
  return id;
}

describe('OPTIONS P2 = PANEL PP1 · grounding / safety / NB2 thinking reach the request body', () => {
  beforeEach(reset);
  afterEach(() => vi.unstubAllGlobals());

  it('NB3: grounding + safety in the /api/nb3/run op; search suggestions kept on the version (P4)', async () => {
    const id = card({ model: 'nb3', grounding: 'web-image', safety: 'high' });
    const calls: Call[] = [];
    vi.stubGlobal('fetch', fakeFetch(calls));
    await st().runNode(id, 'fake-key');
    const paid = calls.filter((c) => c.url === '/api/nb3/run');
    expect(paid).toHaveLength(1);
    expect(paid[0].body.op).toMatchObject({ kind: 'edit', grounding: 'web-image', safety: 'high' });
    const v = st().nodes.find((n) => n.id === id)!.variants[0];
    expect(v.meta?.searchSuggestions).toBe(SUGGEST);
  });

  it('NB2: thinking + grounding + safety in the /api/pipeline/generate body', async () => {
    const id = card({ model: 'nb2', thinking: 'high', grounding: 'web', safety: 'low' });
    const calls: Call[] = [];
    vi.stubGlobal('fetch', fakeFetch(calls));
    await st().runNode(id, 'fake-key');
    const paid = calls.filter((c) => c.url === '/api/pipeline/generate');
    expect(paid).toHaveLength(1);
    expect(paid[0].body).toMatchObject({ model: 'gemini-3.1-flash-image', thinking: 'high', grounding: 'web', safety: 'low' });
    expect(st().nodes.find((n) => n.id === id)!.variants[0].meta?.searchSuggestions).toBe(SUGGEST);
  });

  it('an R16 NB2 card sends the same body as before (no thinking / grounding / safety, no suggestions kept)', async () => {
    const id = card({ model: 'nb2', thinking: 'minimal', grounding: undefined, safety: undefined });
    const calls: Call[] = [];
    vi.stubGlobal('fetch', fakeFetch(calls));
    await st().runNode(id, 'fake-key');
    const body = calls.find((c) => c.url === '/api/pipeline/generate')!.body;
    expect(Object.keys(body).filter((k) => ['thinking', 'grounding', 'safety'].includes(k))).toEqual([]);
    expect(st().nodes.find((n) => n.id === id)!.variants[0].meta?.searchSuggestions).toBeUndefined();
  });
});

describe('OPTIONS P1 · a new card takes Google\'s order (NB3 first), not the cheapest served model', () => {
  it('NB3 wins over Lite and the legacy 2.5 when the key serves it', () => {
    expect(defaultImageModel(['gemini-2.5-flash-image', 'gemini-3.1-flash-lite-image', 'gemini-nano-banana-3'])).toBe('nb3');
    expect(defaultImageModel(['gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image'])).toBe('nb2');
    expect(defaultImageModel(['gemini-nano-banana-3'], { failed: ['gemini-nano-banana-3'] })).toBe('nb3'); // nothing usable → fallback
  });
  it('the legacy 2.5 per-picture price counts (it is no longer ranked at ~$0)', () => {
    expect(wordsPictureUsd('nb25')).toBeGreaterThan(0.039);
  });
});

describe('FACE P2 + PANEL PP2 · shell events instead of the ⌘, keydown and the rail click', () => {
  it('AppShell listens to ars:open-settings {tab} and ars:open-explorer; callers dispatch them', () => {
    const shell = src('components/layout/AppShell.tsx');
    expect(shell).toMatch(/addEventListener\(OPEN_SETTINGS_EVENT/);
    expect(shell).toMatch(/addEventListener\(OPEN_EXPLORER_EVENT/);
    expect(src('components/layout/shellEvents.ts')).toMatch(/'ars:open-settings'/);
    for (const f of ['components/workshop/nodePanels/GenerateCardFace.tsx', 'components/workshop/nodePanels/GenerateRunState.tsx']) {
      expect(src(f), f).not.toMatch(/new KeyboardEvent\('keydown', \{ key: ','/);
      expect(src(f), f).toMatch(/openSettings\('models'\)/);
    }
    expect(src('components/layout/explorerReveal.ts')).not.toMatch(/Open Explorer"\]'\)/);
  });
  it('the key fix says the real tab name', () => {
    expect(src('lib/pipeline/runState.ts')).toMatch(/Check your key in Settings → AI Models/);
  });
});

describe('Parent decision · the first-picture auto-fit joins the run\'s batch undo step', () => {
  beforeEach(reset);
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  it('one ⌘Z undoes the run AND its fit; redo puts both back', async () => {
    const id = st().addNode('generate')!.id;
    st().setNodeRect(id, { width: 292, height: 200 });
    await wait(300);
    const depth = st().undoDepth;
    usePipelineStore.setState({ runningNodeIds: [id] } as never);
    st().addVariant(id, { label: 'a', image: '/generated/a.png', meta: { batchRun: 'b1' } } as never);
    expect(st().undoDepth).toBe(depth + 1);
    expect(st().joinRunStep(id, () => st().setNodeRect(id, { width: 480, height: 390 }))).toBe(true);
    await wait(300);
    expect(st().undoDepth).toBe(depth + 1); // no step of its own
    expect(st().undoLabel).toBe('Generated 1 picture with Generate');
    usePipelineStore.setState({ runningNodeIds: [] } as never);
    st().undo();
    const n = st().nodes.find((x) => x.id === id)!;
    expect([n.variants.length, n.width, n.height]).toEqual([0, 292, 200]);
    st().redo();
    const r = st().nodes.find((x) => x.id === id)!;
    expect([r.variants.length, r.width, r.height]).toEqual([1, 480, 390]);
  });
  it('an edit after the run → the fit is NOT joined (write not called; the caller makes its own step)', async () => {
    const id = st().addNode('generate')!.id;
    await wait(300);
    usePipelineStore.setState({ runningNodeIds: [id] } as never);
    st().addVariant(id, { label: 'a', image: '/generated/a.png', meta: { batchRun: 'b2' } } as never);
    usePipelineStore.setState({ runningNodeIds: [] } as never);
    st().setParam(id, 'instruction', 'changed');
    let called = false;
    expect(st().joinRunStep(id, () => { called = true; })).toBe(false);
    expect(called).toBe(false);
  });
});

describe('FRAME P1/P2 · a fold is one undo step named after the card', () => {
  beforeEach(reset);
  it('fold → undo depth +1, label "Folded <card name>", ⌘Z unfolds', async () => {
    const id = st().addNode('generate')!.id;
    await new Promise((r) => setTimeout(r, 300));
    const depth = (st() as any).undoDepth ?? 0;
    st().toggleCardFold(id);
    await new Promise((r) => setTimeout(r, 300));
    expect(st().nodes.find((n) => n.id === id)!.cardFolded).toBe(true);
    expect(((st() as any).undoDepth ?? 0)).toBe(depth + 1);
    expect((st() as any).undoLabel).toBe('Folded Generate');
    expect(src('stores/pipelineStore.ts')).toMatch(/'Folded' : 'Unfolded'\} \$\{cardName\(node\)\}/);
    st().undo();
    expect(st().nodes.find((n) => n.id === id)!.cardFolded).toBeUndefined();
  });
});
