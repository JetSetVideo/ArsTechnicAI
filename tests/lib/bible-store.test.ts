// R14 CORE — CB-04 store wiring: Import pictures / audio wired into a Character → bible refs / voice samples in the
// SAME undo step as the wire; bibleEdit / addRefsToBible / addVoiceToBible / approveHeroMaster = one labelled step.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { PIPELINE_NODE_DEFS, portsCompatible } from '../../lib/pipeline/catalog';
import { findPort } from '../../lib/pipeline/nodePorts';
import { bibleOf, hasStoredBible } from '../../lib/bible/legacy';
import { audio, node, pictures } from './bible-fixtures';

const S = () => usePipelineStore.getState();
const settle = () => vi.advanceTimersByTime(1000);
const card = (id = 'c') => S().nodes.find((n) => n.id === id)!;

function wire(from: string, to: string, toPort: string): boolean {
  const out = findPort(S().nodes.find((n) => n.id === from)!, 'out', 'out');
  S().startEdge(from, 'out', out?.type ?? 'data', 'out');
  const input = findPort(card(to), toPort, 'in');
  return S().completeEdge(to, toPort, input?.type ?? 'data', 'in');
}

describe('R14 store · Character ports', () => {
  it('Character inputs: script, refs (pictures, multi), voice (audio, multi); output character', () => {
    const def = PIPELINE_NODE_DEFS['character-profile'];
    expect(def.inputs.map((p) => [p.id, p.type, !!p.multi])).toEqual([['script', 'script', false], ['refs', 'image-set', true], ['voice', 'audio', true]]);
    expect(def.outputs.map((p) => p.type)).toEqual(['character']);
    expect(portsCompatible('image', 'image-set')).toBe(true);
    expect(portsCompatible('audio', 'image-set')).toBe(false);
  });
});

describe('R14 store · bible actions', () => {
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); });

  function seed() {
    usePipelineStore.setState({
      nodes: [node('c', 'character-profile', [], { params: { name: 'Mara Voss', age: 20 } }), pictures('imp', ['a.png', 'b.png', 'c.png']), audio('aud', ['take1.wav'])],
      edges: [],
    });
    settle();
  }

  it('wired Import pictures → 3 refs in the SAME undo step as the wire; undo removes both', () => {
    seed();
    const depth = S().undoDepth;
    expect(wire('imp', 'c', 'refs')).toBe(true);
    settle();
    expect(S().undoDepth).toBe(depth + 1);
    const b = bibleOf(card());
    expect(b.refs.map((r) => [r.url, r.source, r.link?.variantId])).toEqual([
      ['/generated/imp-p1.webp', 'wired', 'imp-p1'], ['/generated/imp-p2.webp', 'wired', 'imp-p2'], ['/generated/imp-p3.webp', 'wired', 'imp-p3'],
    ]);
    expect(card().variants[0].meta?.refs).toHaveLength(3);
    S().undo();
    settle();
    expect(S().edges).toHaveLength(0);
    expect(hasStoredBible(card())).toBe(false);
  });

  it('wired audio → voice sample (same step); removing the wire removes it', () => {
    seed();
    const depth = S().undoDepth;
    expect(wire('aud', 'c', 'voice')).toBe(true);
    settle();
    expect(S().undoDepth).toBe(depth + 1);
    expect(bibleOf(card()).voice.samples.map((s) => [s.url, s.durationSec])).toEqual([['/generated/aud-a1.wav', 12]]);
    S().removeEdge(S().edges[0].id);
    settle();
    expect(bibleOf(card()).voice.samples).toEqual([]);
  });

  it('a new picture imported into a wired Import joins the bible; tags on kept refs survive', () => {
    seed();
    wire('imp', 'c', 'refs');
    settle();
    S().bibleEdit('c', 'Tagged picture', (b) => ({ ...b, refs: b.refs.map((r, i) => (i === 0 ? { ...r, tags: { view: 'front' } } : r)) }));
    settle();
    S().addVariant('imp', { label: 'd.png', image: '/generated/imp-p4.webp', meta: { imported: true, name: 'd.png' } });
    settle();
    const b = bibleOf(card());
    expect(b.refs).toHaveLength(4);
    expect(b.refs[0].tags.view).toBe('front');
  });

  it('bibleEdit: one step with its label; same bible → false, no step', () => {
    seed();
    const depth = S().undoDepth;
    expect(S().bibleEdit('c', 'Set Mara Voss height to 172 cm (5′8″)', (b) => ({ ...b, heightCm: 172 }))).toBe(true);
    settle();
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().undoLabel).toBe('Set Mara Voss height to 172 cm (5′8″)');
    expect(bibleOf(card()).heightCm).toBe(172);
    expect(bibleOf(card()).ageYears).toBe(20); // legacy converted on the first edit
    expect(S().bibleEdit('c', 'noop', (b) => b)).toBe(false);
    settle();
    expect(S().undoDepth).toBe(depth + 1);
  });

  it('addRefsToBible / addVoiceToBible / approveHeroMaster labels', () => {
    seed();
    expect(S().addRefsToBible('c', [{ url: '/generated/x.webp' }, { url: '/generated/y.webp' }])).toBe(2);
    settle();
    expect(S().undoLabel).toBe('Added 2 pictures to Mara Voss');
    expect(S().addVoiceToBible('c', [{ url: '/generated/v.wav', label: 'v.wav' }])).toEqual({ added: 1, refused: [] });
    settle();
    expect(S().undoLabel).toBe('Added 1 voice sample to Mara Voss');
    const refId = bibleOf(card()).refs[1].id;
    expect(S().approveHeroMaster('c', refId)).toBe(true);
    settle();
    expect(S().undoLabel).toBe('Approved hero master of Mara Voss');
    expect(bibleOf(card()).heroRefId).toBe(refId);
    expect(card().variants[0].image).toBe('/generated/y.webp');
  });
});
