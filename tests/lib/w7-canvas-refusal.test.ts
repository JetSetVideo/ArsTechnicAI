import { describe, expect, it } from 'vitest';
import { portWord, wireRefusal, type NodeDefLike } from '../../components/workshop/flow/wireRefusal';
import { PIPELINE_NODE_DEFS, portsCompatible } from '../../lib/pipeline/catalog';

const storyboardLike: NodeDefLike = {
  inputs: [
    { id: 'shotlist', label: 'Shot list', type: 'shotlist' },
    { id: 'character', label: 'Character', type: 'character' },
    { id: 'location', label: 'Location', type: 'location' },
    { id: 'style', label: 'Style', type: 'style' },
  ],
  outputs: [{ id: 'frames', label: 'Frames', type: 'image-set' }],
};

const base = {
  wireSide: 'out' as const,
  wireType: 'image',
  sameNode: false,
  targetTitle: 'Storyboard Frames',
  target: storyboardLike,
  hitSide: 'in' as const,
  hitPortId: 'character',
  compatible: portsCompatible,
  othersAccept: true,
};

describe('W7 D9 · a refused wire explains itself', () => {
  it('names the missing input, lists what it accepts, and offers the empty-canvas route', () => {
    const refusal = wireRefusal(base)!;
    expect(refusal.title).toBe('Storyboard Frames has no picture input');
    expect(refusal.message).toBe('It accepts shot list, character, location, style. Drop the wire on empty canvas to add a node that takes a picture.');
  });

  it('drops the empty-canvas hint when no node type could take the wire', () => {
    expect(wireRefusal({ ...base, othersAccept: false })!.message).toBe('It accepts shot list, character, location, style.');
  });

  it('wrong side: an output dropped on an output points to the right input', () => {
    const refusal = wireRefusal({ ...base, wireType: 'character', hitSide: 'out', hitPortId: 'frames' })!;
    expect(refusal.title).toBe('That is an output');
    expect(refusal.message).toContain("Storyboard Frames's Character input (left side)");
  });

  it('wrong port: a compatible port exists elsewhere on the card', () => {
    const refusal = wireRefusal({ ...base, wireType: 'style', hitPortId: 'character' })!;
    expect(refusal.title).toBe('Storyboard Frames · Character takes character');
    expect(refusal.message).toBe('Not a style — drop the wire on its Style input.');
  });

  it('an input-started wire asks for an output', () => {
    const refusal = wireRefusal({ ...base, wireSide: 'in', wireType: 'audio', hitSide: 'out', hitPortId: 'frames' })!;
    expect(refusal.title).toBe('Storyboard Frames has no audio output');
    expect(refusal.message).toContain('It gives frames.');
    expect(refusal.message).toContain('a node that makes an audio');
  });

  it('says nothing when the wire would fit (card-body drop with a matching port)', () => {
    expect(wireRefusal({ ...base, wireType: 'style', hitSide: null, hitPortId: undefined })).toBeNull();
  });

  it('a node cannot feed itself', () => {
    expect(wireRefusal({ ...base, sameNode: true })!.title).toBe("Storyboard Frames can't feed itself");
  });

  it('works on the real catalog: audio into Storyboard Frames is refused with its real inputs', () => {
    const def = PIPELINE_NODE_DEFS['storyboard-frame'];
    const refusal = wireRefusal({ ...base, wireType: 'audio', target: def, hitPortId: def.inputs[0].id })!;
    expect(refusal.title).toBe('Storyboard Frames has no audio input');
    for (const port of def.inputs) expect(refusal.message.toLowerCase()).toContain(port.label.toLowerCase());
  });

  it('port types read as words', () => {
    expect(portWord('image')).toBe('picture');
    expect(portWord('image-set')).toBe('pictures');
    expect(portWord('color-grade')).toBe('color grade');
  });
});
