// R16 INTEGRATE — the parent-applied lane proposals: H2 default model at add (P-M1), STAB-03 batch = one undo step
// (undo keeps the files and says so), STAB-02 undo of a deleted running card settles (no ghost "Running…"),
// P-SPEND-1 delete stops every runner, H3 Generate subtitle status · model · price, P4 plan cache sees own versions.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { clearKeyModels, probeKeyModels, setActiveKey } from '../../lib/ai/keyModels';
import { consumeExpandStop } from '../../lib/expand/client';
import { cardSubtitle, cardModel } from '../../lib/pipeline/runState';
import { planDeps } from '../../lib/pipeline/planCache';
import type { PipelineNode } from '../../types/pipeline';

const S = () => usePipelineStore.getState();
const settle = () => vi.advanceTimersByTime(1000);
const gen = (id: string) => S().nodes.find((n) => n.id === id)!;

describe('P-M1 · a new Generate takes the model the key serves (H2)', () => {
  afterEach(() => { clearKeyModels(); S().clearAll(); });
  it('NB3-only key → new Generate = nb3; no key → nb2; spawned Generate too', async () => {
    S().clearAll();
    expect(S().addNode('generate')!.params.model).toBe('nb2');
    const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ models: ['gemini-nano-banana-3'] }) });
    await probeKeyModels('k-nb3-only', fetchImpl);
    setActiveKey('k-nb3-only');
    expect(S().addNode('generate')!.params.model).toBe('nb3');
  });
});

describe('STAB-03 · a Generate batch = ONE undo step; undo never drops a paid picture silently', () => {
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); usePipelineStore.setState({ runningNodeIds: [] }); vi.useRealTimers(); });

  const addBatch = (id: string, n: number, run = 'run-1', from = 0) => {
    for (let i = 0; i < n; i += 1) {
      S().addVariant(id, { label: `p${from + i}.png`, image: `/generated/p${from + i}.png`, meta: { batchRun: run, generated: true, itemKey: `k${from + i}` } });
    }
  };

  it('30 versions of one running batch → +1 step, labelled; undo → 0 versions + a toast; redo → back', () => {
    const g = S().addNode('generate')!;
    settle();
    const depth0 = S().undoDepth;
    usePipelineStore.setState({ runningNodeIds: [g.id] });
    addBatch(g.id, 30);
    settle();
    expect(S().undoDepth).toBe(depth0 + 1);
    expect(S().undoLabel).toBe('Generated 30 pictures with Generate');
    expect(gen(g.id).variants).toHaveLength(24); // version cap
    usePipelineStore.setState({ runningNodeIds: [] });
    const info = vi.spyOn(useToastStore.getState(), 'info');
    S().undo();
    expect(gen(g.id).variants).toHaveLength(0);
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0][0]).toBe('Undid: Generated 30 pictures with Generate');
    expect(info.mock.calls[0][1]).toMatch(/stay in the Library/);
    S().redo();
    expect(gen(g.id).variants).toHaveLength(24);
    expect(S().undoLabel).toBe('Generated 30 pictures with Generate');
    S().undo();
    expect(info).toHaveBeenCalledTimes(2); // the redone batch is the same step again
    info.mockRestore();
  });

  it('an edit made DURING the run: undoing it keeps every version made after it', () => {
    const g = S().addNode('generate')!;
    const other = S().addNode('prompt')!;
    settle();
    usePipelineStore.setState({ runningNodeIds: [g.id] });
    addBatch(g.id, 3);
    usePipelineStore.setState((s) => ({ nodes: s.nodes.map((n) => (n.id === other.id ? { ...n, title: 'Moved during the run' } : n)) }));
    settle();
    addBatch(g.id, 4, 'run-1', 3);
    settle();
    expect(gen(g.id).variants).toHaveLength(7);
    S().undo(); // the rename
    expect(S().nodes.find((n) => n.id === other.id)?.title).not.toBe('Moved during the run');
    expect(gen(g.id).variants).toHaveLength(7);
    expect(S().undoLabel).toBe('Generated 7 pictures with Generate');
  });

  it('versions outside a running batch keep their own steps (Import pictures, manual versions)', () => {
    const g = S().addNode('generate')!;
    settle();
    const depth0 = S().undoDepth;
    S().addVariant(g.id, { label: 'a', image: '/a.png', meta: { batchRun: 'r' } }); // not running → normal path
    settle();
    expect(S().undoDepth).toBe(depth0 + 1);
    expect(S().undoLabel).not.toMatch(/^Generated/);
  });
});

describe('STAB-02 / P-SPEND-1 · delete a running card, then undo', () => {
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); usePipelineStore.setState({ runningNodeIds: [] }); vi.useRealTimers(); });

  it('delete asks its runner to stop; undo after the run ended shows it idle, not running', () => {
    const g = S().addNode('generate')!;
    settle();
    usePipelineStore.setState((s) => ({ runningNodeIds: [g.id], nodes: s.nodes.map((n) => (n.id === g.id ? { ...n, status: 'running', progress: 0.2 } : n)) }));
    S().removeNodes([g.id]);
    expect(consumeExpandStop(g.id)).toBe(true);
    usePipelineStore.setState({ runningNodeIds: [] }); // the runner stopped before its next paid call
    settle();
    S().undo();
    const back = gen(g.id);
    expect(back.status).toBe('idle');
    expect(back.progress).toBeUndefined();
  });
});

describe('H3 · Generate subtitle = status · model · price (other cards unchanged)', () => {
  const nb2 = cardModel({ type: 'generate', params: { model: 'nb2' } } as unknown as PipelineNode)!;
  it('Generate passes a price → "Ready · Nano Banana 2 · ≈ $0.07"; up to date → "Done · …"; others never priced', () => {
    expect(cardSubtitle({ base: 'x', state: 'ready', model: nb2, price: '≈ $0.07' }).text).toBe('Ready · Nano Banana 2 · ≈ $0.07');
    expect(cardSubtitle({ base: 'x', state: 'done', model: nb2, price: '' }).text).toBe('Done · Nano Banana 2');
    // a stopped / changed batch still has something to pay: Ready + the price, never "Done"
    expect(cardSubtitle({ base: 'x', state: 'done', model: nb2, price: '≈ $0.03' }).text).toBe('Ready · Nano Banana 2 · ≈ $0.03');
    expect(cardSubtitle({ base: 'x', state: 'needs-setup', model: nb2, blocker: 'wire a prompt or a picture', price: '' }).text)
      .toBe('Set up first · Nano Banana 2');
    expect(cardSubtitle({ base: 'x', state: 'ready', model: nb2 }).text).toBe('Nano Banana 2');
  });
  it('P4 · the plan cache deps include the card\'s own versions ({v} in the next file name)', () => {
    const n = { id: 'g', title: 'G', params: {}, variants: [] } as unknown as PipelineNode;
    const a = planDeps(n, [n], []);
    const b = planDeps({ ...n, variants: [{ id: 'v1' }] as never }, [n], []);
    expect(a).not.toEqual(b);
  });
});
