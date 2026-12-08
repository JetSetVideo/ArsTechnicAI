import { beforeEach, describe, expect, it } from 'vitest';
import { usePipelineStore } from '@/stores/pipelineStore';
import type { SceneRef } from '@/types/pipeline';

function scene(id: string, label: string): SceneRef {
  return {
    id,
    nodeId: `n-${id}`,
    variantId: `v-${id}`,
    label,
    duration: 3,
    transition: 'cut',
  };
}

describe('pipelineStore.reorderScene', () => {
  beforeEach(() => {
    usePipelineStore.setState({
      scenes: [scene('a', 'A'), scene('b', 'B'), scene('c', 'C'), scene('d', 'D')],
    });
  });

  it('moves a frame earlier by absolute index', () => {
    usePipelineStore.getState().reorderScene('d', 1);
    expect(usePipelineStore.getState().scenes.map((s) => s.id)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('moves a frame later and compensates for splice shift', () => {
    usePipelineStore.getState().reorderScene('a', 3);
    // insert-before index 3 after removing a → ends at last slot
    expect(usePipelineStore.getState().scenes.map((s) => s.id)).toEqual(['b', 'c', 'd', 'a']);
  });

  it('no-ops when index is unchanged or unknown', () => {
    usePipelineStore.getState().reorderScene('b', 1);
    expect(usePipelineStore.getState().scenes.map((s) => s.id)).toEqual(['a', 'b', 'c', 'd']);
    usePipelineStore.getState().reorderScene('missing', 0);
    expect(usePipelineStore.getState().scenes.map((s) => s.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});
