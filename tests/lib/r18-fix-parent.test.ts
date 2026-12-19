// R18 FIX PARENT — the last two parent items:
//  • UX P1 (O10): a wire landing on a still-untouched Resize card sets a Fit format DIFFERENT from the picture's
//    (16:9 → 1:1, square stays 16:9) in the same write as the edge = ONE undo step; cards with versions or a stored
//    non-default ratio are never touched; the catalog default stays '16:9' (no re-key of old cards).
//  • P-PARENT-1 (breaker M7): runAll with the click's `approvedUsd` refuses a run that grew since the click
//    (needs-confirm, 0 calls); an unchanged run goes through.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { quoteRun } from '../../lib/pipeline/runQuote';
import { clearModelFailure } from '../../lib/pipeline/runState';
import { registerRunner } from '../../lib/pipeline/runners';
import { runResize } from '../../lib/pipeline/runners/resize';
import { PIPELINE_NODE_DEFS, defaultParams } from '../../lib/pipeline/catalog';
import { autoRatioOnWire, newCardRatio } from '../../components/workshop/nodePanels/resizeFaceModel';
import type { NodeVariant, PipelineNode } from '../../types/pipeline';
import { PNG } from './bible-fixtures';

const S = () => usePipelineStore.getState();
const settle = () => vi.advanceTimersByTime(1000);
const pic = (id: string, i: number, w: number, h: number): NodeVariant =>
  ({ id: `${id}-p${i}`, label: `p${i}`, createdAt: i, image: `${PNG}#${id}${i}`, meta: { imported: true, name: `p${i}.png`, width: w, height: h } } as NodeVariant);
const importNode = (id: string, n: number, w = 1920, h = 1080): PipelineNode => ({
  id, type: 'import', stage: 'visual', title: 'Import', slot: 0, x: 0, y: 0, status: 'idle',
  params: { kind: n > 1 ? 'pictures' : 'picture' }, variants: Array.from({ length: n }, (_, i) => pic(id, i + 1, w, h)),
} as PipelineNode);
const resize = (id: string, params: Record<string, unknown> = {}, variants: NodeVariant[] = []): PipelineNode => ({
  id, type: 'image-expand', stage: 'visual', title: 'Resize', slot: 1, x: 300, y: 0, status: 'idle',
  params: { ...defaultParams(PIPELINE_NODE_DEFS['image-expand']), ...params }, variants,
} as PipelineNode);
const node = (id: string) => S().nodes.find((n) => n.id === id)!;
const wireByStore = (from: string, to: string) => {
  S().startEdge(from, 'out', 'image-set', 'out');
  return S().completeEdge(to, 'image', 'image', 'in');
};

describe('UX P1 · new Resize card Fits to a format different from the wired picture', () => {
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); });

  it('pure rule: landscape/portrait → 1:1, square → 16:9; catalog default unchanged', () => {
    expect(newCardRatio(1920, 1080)).toBe('1:1');
    expect(newCardRatio(1080, 1920)).toBe('1:1');
    expect(newCardRatio(1000, 1000)).toBe('16:9');
    expect(newCardRatio(1000, 1030)).toBe('16:9');
    expect(defaultParams(PIPELINE_NODE_DEFS['image-expand']).ratio).toBe('16:9');
  });

  it('16:9 picture wired into an untouched card → ratio 1:1 in the same write; ONE undo restores edge AND ratio', () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 1), resize('rz')], edges: [] });
    settle();
    const depth0 = S().undoDepth;
    expect(wireByStore('imp', 'rz')).toBe(true);
    settle();
    expect(S().edges.filter((e) => e.to === 'rz')).toHaveLength(1);
    expect(node('rz').params.ratio).toBe('1:1');
    expect(S().undoDepth).toBe(depth0 + 1);
    S().undo();
    expect(S().edges.filter((e) => e.to === 'rz')).toHaveLength(0);
    expect(node('rz').params.ratio).toBe('16:9');
    S().redo();
    expect(S().edges.filter((e) => e.to === 'rz')).toHaveLength(1);
    expect(node('rz').params.ratio).toBe('1:1');
  });

  it('square picture → stays 16:9 (already different)', () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 1, 1000, 1000), resize('rz')], edges: [] });
    expect(wireByStore('imp', 'rz')).toBe(true);
    expect(node('rz').params.ratio).toBe('16:9');
  });

  it('card with versions, a stored non-default ratio, __ratioAuto false, or an unknown size → untouched', () => {
    const made = { id: 'v1', label: 'v1', createdAt: 1, image: PNG, meta: {} } as NodeVariant;
    const cases: Array<[PipelineNode, PipelineNode, string]> = [
      [importNode('a', 1), resize('r1', {}, [made]), '16:9'],
      [importNode('b', 1), resize('r2', { ratio: '4:5' }), '4:5'],
      [importNode('c', 1), resize('r3', { __ratioAuto: false }), '16:9'],
      [{ ...importNode('d', 1), variants: [{ ...pic('d', 1, 0, 0), meta: { imported: true } } as NodeVariant] }, resize('r4'), '16:9'],
    ];
    usePipelineStore.setState({ nodes: cases.flatMap(([f, t]) => [f, t]), edges: [] });
    for (const [f, t, want] of cases) {
      expect(wireByStore(f.id, t.id)).toBe(true);
      expect(node(t.id).params.ratio).toBe(want);
    }
    // Not a Resize / not its image port → null.
    expect(autoRatioOnWire({ ...resize('x'), type: 'generate' } as PipelineNode, 'image', importNode('i', 1))).toBeNull();
    expect(autoRatioOnWire(resize('x'), 'mask', importNode('i', 1))).toBeNull();
  });
});

describe('P-PARENT-1 · the click approved a price — a run that grew since then asks first', () => {
  let calls = 0;
  beforeEach(() => {
    S().clearAll();
    usePipelineStore.setState({ runningNodeIds: [], isRunning: false } as never);
    useToastStore.setState({ toasts: [] } as never);
    calls = 0;
    clearModelFailure('rz');
    registerRunner('image-expand', (ctx) => runResize(ctx, {
      run: async (b) => {
        const body = b as unknown as Record<string, unknown>;
        if (typeof body.model === 'string') calls += 1;
        return { outputPath: `/scratch/o${calls}.png`, fileName: `o${calls}.png`, folder: '/scratch', canvas: { w: 1024, h: 1024 }, rect: { x: 0, y: 0, w: 1, h: 1 },
          source: { name: 'p', width: 1920, height: 1080 }, frame: { ratio: '1:1', width: 1024, height: 1024 }, imageSize: '1K',
          model: body.model, generated: true, url: `/generated/o${calls}.png`, thumb: PNG, bytes: 1, ms: 1 } as never;
      },
      list: async () => ({ files: [], skippedOutputs: 0, errors: [], truncated: false }),
    }));
  });
  afterEach(() => { S().clearAll(); });

  const EXTEND = { fit: 'extend', ratio: '1:1', model: 'gemini-nano-banana-3', outputSize: '1K' };
  const edge = { id: 'e1', from: 'imp', fromPort: 'out', to: 'rz', toPort: 'image', type: 'image-set' } as never;

  it('Import grows 2 → 5 between the quote and the click → needs-confirm, 0 calls', async () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 2), resize('rz', EXTEND)], edges: [edge] });
    const shown = quoteRun(S().nodes, S().edges);
    expect(shown.usd).toBeGreaterThan(0);
    expect(shown.needsConfirm).toBe(false); // under the project limit: the toolbar runs on one click
    usePipelineStore.setState({ nodes: [importNode('imp', 5), node('rz')] });
    const r = await S().runAll('k-parent-1', { approvedUsd: shown.usd });
    expect(r.status).toBe('needs-confirm');
    expect(calls).toBe(0);
    expect(node('rz').variants).toHaveLength(0);
  });

  it('unchanged since the click → runs (2 calls)', async () => {
    usePipelineStore.setState({ nodes: [importNode('imp', 2), resize('rz', EXTEND)], edges: [edge] });
    const shown = quoteRun(S().nodes, S().edges);
    const r = await S().runAll('k-parent-2', { approvedUsd: shown.usd });
    expect(r.status).toBe('ran');
    expect(calls).toBe(2);
  });
});
