import { describe, it, expect, beforeEach } from 'vitest';
import { usePipelineStore } from '@/stores/pipelineStore';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('redo', () => {
  beforeEach(() => {
    usePipelineStore.setState({ nodes: [], edges: [], currentProjectId: 'p-redo', isLoadingProject: false } as never);
  });

  it('undo then redo puts the edit back; a new edit clears redo', async () => {
    const st = usePipelineStore.getState();
    const a = st.addNode('image-edit')!;
    await wait(220);
    usePipelineStore.getState().addNode('image-edit');
    await wait(220);
    expect(usePipelineStore.getState().nodes.length).toBe(2);
    usePipelineStore.getState().undo();
    expect(usePipelineStore.getState().nodes.length).toBe(1);
    expect(usePipelineStore.getState().redoDepth).toBe(1);
    usePipelineStore.getState().redo();
    expect(usePipelineStore.getState().nodes.length).toBe(2);
    expect(usePipelineStore.getState().redoDepth).toBe(0);
    usePipelineStore.getState().undo();
    usePipelineStore.getState().undo();
    expect(usePipelineStore.getState().nodes.length).toBe(0);
    expect(usePipelineStore.getState().redoDepth).toBe(2);
    usePipelineStore.getState().redo();
    expect(usePipelineStore.getState().nodes.map((n) => n.id)).toEqual([a.id]);
    // a fresh edit forks history
    usePipelineStore.getState().addNode('image-edit');
    await wait(220);
    expect(usePipelineStore.getState().redoDepth).toBe(0);
  });
});
