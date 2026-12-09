import { describe, expect, it } from 'vitest';
import { linkCandidates, portsCompatible, PIPELINE_NODE_DEFS } from '../../lib/pipeline/catalog';

describe('linkCandidates', () => {
  it('offers image inputs from an image output, with the source stage first', () => {
    const list = linkCandidates('image', 'input', 'visual');
    expect(list.length).toBeGreaterThan(0);
    expect(list[0].stage).toBe('visual');
    expect(list.some((item) => item.type === 'image-edit' && item.portId === 'image')).toBe(true);
    expect(list.some((item) => item.type === 'audio-import')).toBe(false);
    for (const item of list) {
      const def = PIPELINE_NODE_DEFS[item.type];
      const port = def.inputs.find((entry) => entry.id === item.portId);
      expect(port && portsCompatible('image', port.type)).toBe(true);
    }
  });

  it('W7 D12: a picture dragged from the world stage reaches Storyboard Frames via References', () => {
    const list = linkCandidates('image', 'input', 'world');
    const board = list.find((item) => item.type === 'storyboard-frame');
    expect(board?.portId).toBe('refs');
    expect(list.find((item) => item.type === 'keyframe-gen')?.portId).toBe('sketch'); // first compatible port kept
    // Wiring the other way (from the board's refs input) offers Character Sheet.
    const sources = linkCandidates('image-set', 'output', 'storyboard');
    expect(sources.some((item) => item.type === 'character-sheet-gen' && item.portId === 'sheet')).toBe(true);
  });

  it('offers image outputs when the drag starts on an image input', () => {
    const list = linkCandidates('image', 'output', 'visual');
    // W10: the one Import node replaces image-import in the wheel (legacy types stay loadable, never offered).
    expect(list.some((item) => item.type === 'import' && item.portId === 'out')).toBe(true);
    expect(list.some((item) => item.type === 'image-import')).toBe(false);
    expect(list.every((item) => {
      const port = PIPELINE_NODE_DEFS[item.type].outputs.find((entry) => entry.id === item.portId);
      const types = port ? [port.type, ...Object.values(port.typeFrom?.map ?? {})] : [];
      return types.some((t) => portsCompatible(t, 'image'));
    })).toBe(true);
    const visual = list.findIndex((item) => item.stage === 'visual');
    const later = list.findIndex((item) => item.stage !== 'visual' && item.stage !== 'storyboard');
    if (visual >= 0 && later >= 0) expect(visual).toBeLessThan(later);
  });
});
