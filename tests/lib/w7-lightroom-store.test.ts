// W7 lane lightroom: the store runs the registered Light Room runner (mocked /api/nb3/run, no paid call).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('uuid', () => ({ v4: () => `id-${Math.random().toString(36).slice(2, 10)}` }));

import { usePipelineStore } from '../../stores/pipelineStore';
import { createLight } from '@/lib/lightroom/lights';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

describe('store runNode → light-room runner', () => {
  beforeEach(() => {
    usePipelineStore.setState({ nodes: [], edges: [], pendingEdge: null, selectedId: null, openStages: [], collapsedStages: [], runningNodeIds: [] } as never);
  });
  afterEach(() => vi.unstubAllGlobals());

  function build(params: Record<string, unknown>) {
    const st = usePipelineStore.getState();
    const imp = st.addNode('image-import')!;
    const v = st.addVariant(imp.id, { label: 'pic', image: PNG, meta: { width: 1600, height: 900 } });
    const lr = st.addNode('light-room')!;
    st.startEdge(imp.id, 'image', 'image', 'out');
    usePipelineStore.getState().completeEdge(lr.id, 'image', 'image', 'in');
    for (const [k, val] of Object.entries(params)) usePipelineStore.getState().setParam(lr.id, k, val);
    return { imp, v, lr };
  }

  function mock(failOn?: number) {
    const bodies: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (url !== '/api/nb3/run') throw new Error(`unexpected ${url}`);
      bodies.push(JSON.parse(String(init.body)));
      if (failOn === bodies.length) return new Response(JSON.stringify({ error: 'quota exceeded' }), { status: 429 });
      return new Response(JSON.stringify({ kind: 'edit', model: 'gemini-nano-banana-3', images: [{ url: `/generated/nb3-${bodies.length}.png`, mime: 'image/png', width: 2048, height: 1152, bytes: 1 }], tokens: {}, cost: 0.1, estimated: false }), { status: 200 });
    }));
    return bodies;
  }

  it('2 versions → 2 POSTs, 2 variants with meta.lights and meta.from = the import node', async () => {
    const rig = [createLight('key', 0.2, 0.2, 'a'), createLight('rim', 0.9, 0.1, 'b')];
    const { imp, v, lr } = build({ lights: rig, variantCount: 2, guide: false });
    const bodies = mock();
    await usePipelineStore.getState().runNode(lr.id, 'k');
    const node = usePipelineStore.getState().nodes.find((n) => n.id === lr.id)!;
    expect(node.status).toBe('done');
    expect(bodies).toHaveLength(2);
    expect(bodies[0].op).toMatchObject({ kind: 'edit', aspectRatio: '16:9' });
    expect(node.variants).toHaveLength(2);
    for (const variant of node.variants) {
      expect((variant.meta as any).lights).toHaveLength(2);
      expect((variant.meta as any).from).toEqual([{ nodeId: imp.id, variantId: v.id, port: 'image' }]);
    }
  });

  it('error on call 2 keeps version 1 and sets node.error', async () => {
    const { lr } = build({ lights: [createLight('key')], variantCount: 3, guide: false });
    mock(2);
    await usePipelineStore.getState().runNode(lr.id, 'k');
    const node = usePipelineStore.getState().nodes.find((n) => n.id === lr.id)!;
    expect(node.status).toBe('error');
    expect(node.error).toMatch(/quota/);
    expect(node.variants).toHaveLength(1);
  });

  it('no lights → error, no POST', async () => {
    const { lr } = build({ lights: [] });
    const bodies = mock();
    await usePipelineStore.getState().runNode(lr.id, 'k');
    const node = usePipelineStore.getState().nodes.find((n) => n.id === lr.id)!;
    expect(node.status).toBe('error');
    expect(node.error).toBe('Add at least one light');
    expect(bodies).toHaveLength(0);
  });
});
