import { describe, expect, it } from 'vitest';
import { PIPELINE_NODE_DEFS, portsCompatible } from '../../lib/pipeline/catalog';
import { addWithWire, emptyCanvasPress, pendingWireEnd } from '../../lib/pipeline/wireGesture';

describe('R12 W1 pendingWireEnd', () => {
  it('reads the fixed end of an output-started wire', () => {
    expect(pendingWireEnd({ from: 'a', fromPort: 'out', portType: 'image', origin: 'output' }))
      .toEqual({ nodeId: 'a', portId: 'out', side: 'out', portType: 'image' });
  });

  it('reads the fixed end of an input-started wire', () => {
    expect(pendingWireEnd({ from: '', fromPort: '', portType: 'text', origin: 'input', to: 'b', toPort: 'prompt' }))
      .toEqual({ nodeId: 'b', portId: 'prompt', side: 'in', portType: 'text' });
  });

  it('returns null for no wire or an incomplete one', () => {
    expect(pendingWireEnd(null)).toBeNull();
    expect(pendingWireEnd({ from: '', fromPort: '', portType: 'image', origin: 'output' })).toBeNull();
    expect(pendingWireEnd({ from: '', fromPort: '', portType: 'text', origin: 'input', to: 'b' })).toBeNull();
  });
});

describe('R12 W1 emptyCanvasPress', () => {
  const press = (over: Partial<Parameters<typeof emptyCanvasPress>[0]>) =>
    emptyCanvasPress({ button: 0, panning: false, wirePending: false, wheelOpen: false, ...over });

  it('opens the link wheel on a left OR right press while a wire is pending (the stuck-wire bug)', () => {
    expect(press({ wirePending: true, button: 0 })).toBe('open-wheel');
    expect(press({ wirePending: true, button: 2 })).toBe('open-wheel');
  });

  it('never touches the wire while panning (middle button, Space+drag)', () => {
    expect(press({ wirePending: true, button: 1 })).toBe('none');
    expect(press({ wirePending: true, panning: true })).toBe('none');
    expect(press({ wheelOpen: true, panning: true })).toBe('none');
  });

  it('dismisses an open wheel and leaves plain presses to the marquee', () => {
    expect(press({ wheelOpen: true })).toBe('close-wheel');
    expect(press({ wheelOpen: true, button: 2 })).toBe('close-wheel');
    expect(press({})).toBe('none');
    expect(press({ button: 2 })).toBe('none');
  });
});

describe('R12 W3 addWithWire', () => {
  const imageOut = { nodeId: 'src', portId: 'out', side: 'out' as const, portType: 'image' };

  it('links a new Generate card from an image output to a compatible input port', () => {
    const plan = addWithWire('generate', imageOut, 'visual');
    expect(plan.kind).toBe('link');
    if (plan.kind !== 'link') return;
    const port = PIPELINE_NODE_DEFS.generate.inputs.find((item) => item.id === plan.newPortId);
    expect(port).toBeDefined();
    expect(portsCompatible('image', port!.type)).toBe(true);
  });

  it('links a new Import card to an image INPUT through its output (wire started on an input port)', () => {
    const plan = addWithWire('import', { nodeId: 'dst', portId: 'image', side: 'in', portType: 'image' }, 'visual');
    expect(plan).toEqual({ kind: 'link', newPortId: 'out' });
  });

  it('adds plainly when no wire is pending', () => {
    expect(addWithWire('generate', null, 'visual')).toEqual({ kind: 'plain' });
    expect(addWithWire('generate', imageOut, null)).toEqual({ kind: 'plain' });
  });

  it('refuses to link a card with no port for the wire, and says why', () => {
    const plan = addWithWire('audio-mix', imageOut, 'visual');
    expect(plan.kind).toBe('unfit');
    if (plan.kind === 'unfit') expect(plan.message).toBe('Mix has no input port for an image wire, so it was added without a link.');
  });

  it('refuses an unknown card type', () => {
    expect(addWithWire('no-such-card', imageOut, 'visual').kind).toBe('unfit');
  });
});
