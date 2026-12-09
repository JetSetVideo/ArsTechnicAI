import { describe, it, expect, beforeEach, vi } from 'vitest';
import { usePipelineStore } from '@/stores/pipelineStore';
import { scrubIndex } from '@/components/workshop/VersionScrubber';
import type { PipelineNode } from '@/types/pipeline';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function importNode(): PipelineNode {
  return {
    id: 'imp', type: 'image-import', stage: 'visual', title: 'Import', params: {}, status: 'done',
    variants: [1, 2, 3].map((i) => ({ id: `v${i}`, image: PNG, label: `pic${i}.png`, createdAt: i, paramsSnapshot: {} })),
    activeVariantId: 'v2',
  } as unknown as PipelineNode;
}

describe('version scrubber', () => {
  it('maps the cursor across the picture to one version each', () => {
    expect([0, 0.2, 0.34, 0.5, 0.67, 0.99, 1].map((f) => scrubIndex(f, 3))).toEqual([0, 0, 1, 1, 2, 2, 2]);
    expect(scrubIndex(-1, 3)).toBe(0);
    expect(scrubIndex(0.5, 0)).toBe(-1);
  });
});

describe('output: this one / all pictures', () => {
  beforeEach(() => {
    usePipelineStore.setState({ nodes: [], edges: [] } as never);
  });

  async function runEditWith(outputAll: boolean) {
    const sent: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { images?: string[]; prompt?: string };
      sent.push(`${body.images?.length ?? 0}`);
      return new Response(JSON.stringify({ dataUrl: PNG, model: 'banana2' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
    const store = usePipelineStore.getState();
    const edit = store.addNode('image-edit')!;
    usePipelineStore.setState((s) => ({
      nodes: [{ ...importNode(), outputAll }, ...s.nodes.map((n) => (n.id === edit.id ? { ...n, params: { ...n.params, instruction: 'warmer' } } : n))],
      edges: [{ id: 'e1', from: 'imp', fromPort: 'image', to: edit.id, toPort: 'image' }],
    }) as never);
    await usePipelineStore.getState().runNode(edit.id, 'test-key');
    vi.unstubAllGlobals();
    return { sent, node: usePipelineStore.getState().nodes.find((n) => n.id === edit.id)! };
  }

  it('sends only the front picture by default', async () => {
    const { sent, node } = await runEditWith(false);
    expect(sent.length).toBe(1);
    expect(node.variants.length).toBe(1);
    expect(node.variants[0].meta?.from).toEqual([{ nodeId: 'imp', variantId: 'v2', port: 'image' }]);
  });

  it('"All" runs the next AI node once per picture, each version made from its own picture', async () => {
    const { sent, node } = await runEditWith(true);
    expect(sent.length).toBe(3);
    expect(node.variants.length).toBe(3);
    const froms = node.variants.map((v) => (v.meta?.from as { variantId: string }[])[0].variantId).sort();
    expect(froms).toEqual(['v1', 'v2', 'v3']);
  });

  it('setOutputAll toggles and is an edit (undoable)', () => {
    usePipelineStore.setState({ nodes: [importNode()], edges: [] } as never);
    usePipelineStore.getState().setOutputAll('imp', true);
    expect(usePipelineStore.getState().nodes[0].outputAll).toBe(true);
    usePipelineStore.getState().setOutputAll('imp', false);
    expect(usePipelineStore.getState().nodes[0].outputAll).toBeUndefined();
  });
});
