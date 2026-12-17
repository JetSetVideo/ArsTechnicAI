// R14 CORE — CB-05 / AR-21: old Character cards are read lazily (`bible ?? fromLegacy(params)`), never rewritten on
// load; their version text stays exactly the W10 line (no runKey churn).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { applyLegacyPatch, bibleOf, fromLegacy, hasStoredBible, withBible } from '../../lib/bible/legacy';
import { characterLine, characterRefs, characterVersion } from '../../lib/pipeline/characterRefs';
import { consistentBibleNodes } from '../../lib/pipeline/bibleSync';
import { LEGACY_PARAMS, edge, node, pictures } from './bible-fixtures';

const S = () => usePipelineStore.getState();

describe('R14 legacy · fromLegacy / bibleOf', () => {
  it('maps every old field', () => {
    const b = fromLegacy(LEGACY_PARAMS);
    expect(b).toMatchObject({
      name: 'Mara Voss', gender: 'young woman', ageYears: 20, appearance: 'short silver bob, freckles',
      looks: [{ id: 'look-a', name: 'Look A', wardrobe: 'yellow raincoat' }],
      notes: { role: 'protagonist' }, voice: { style: 'natural', accent: 'soft Scottish', samples: [] },
      heroRefId: 'legacy-ref-1',
    });
    expect(b.refs.map((r) => [r.id, r.url, !!r.approved])).toEqual([
      ['legacy-ref-1', '/generated/a.webp', true], ['legacy-ref-2', '/generated/b.webp', false], ['legacy-ref-3', '/generated/c.webp', false],
    ]);
  });
  it('bibleOf never writes and returns the SAME object for the same params', () => {
    const card = node('c', 'character-profile', [], { params: { ...LEGACY_PARAMS } });
    const before = JSON.stringify(card);
    const a = bibleOf(card);
    expect(bibleOf(card)).toBe(a);
    expect(JSON.stringify(card)).toBe(before);
    expect(hasStoredBible(card)).toBe(false);
  });
  it('a stored bible wins over the old flat params', () => {
    const card = withBible(node('c', 'character-profile', [], { params: { ...LEGACY_PARAMS } }), { ...fromLegacy(LEGACY_PARAMS), name: 'Mara V.' });
    expect(bibleOf(card).name).toBe('Mara V.');
    expect(characterLine(card)).toBe('Mara V. — 20 years old, young woman; short silver bob, freckles; wearing yellow raincoat');
  });
  it('legacy version text unchanged (W10 line) → nothing goes stale', () => {
    const card = node('c', 'character-profile', [], { params: { ...LEGACY_PARAMS } });
    expect(characterLine(card)).toBe('Mara Voss — young woman; short silver bob, freckles; wearing yellow raincoat');
    expect(characterRefs(card.params)).toEqual(LEGACY_PARAMS.refs);
    expect(characterVersion(card)?.image).toBe('/generated/a.webp');
  });
  it('applyLegacyPatch: flat editors keep working on a stored bible (refs order = hero first)', () => {
    const b = fromLegacy(LEGACY_PARAMS);
    const p = applyLegacyPatch(b, { wardrobe: 'Wearing a green coat', refs: ['/generated/c.webp', '/generated/a.webp'], age: 21 });
    expect(p.looks[0].wardrobe).toBe('a green coat');
    expect(p.ageYears).toBe(21);
    expect(p.refs.map((r) => r.id)).toEqual(['legacy-ref-3', 'legacy-ref-1']);
    expect(p.heroRefId).toBe('legacy-ref-3');
  });
});

describe('R14 legacy · load path writes nothing', () => {
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); vi.advanceTimersByTime(1000); });
  afterEach(() => { S().clearAll(); vi.advanceTimersByTime(1000); vi.useRealTimers(); });

  it('a loaded legacy Character (even with an Import wired to its refs) keeps its params; no undo step', () => {
    const card = node('c', 'character-profile', [], { params: { ...LEGACY_PARAMS } });
    const imp = pictures('imp', ['a.png', 'b.png']);
    usePipelineStore.setState({ isLoadingProject: true });
    usePipelineStore.setState({ nodes: [card, imp], edges: [edge('imp', 'c', 'refs')] });
    usePipelineStore.setState({ isLoadingProject: false });
    vi.advanceTimersByTime(1000);
    const after = S().nodes.find((n) => n.id === 'c')!;
    expect(after).toBe(card);
    expect('bible' in after.params).toBe(false);
  });
  it('consistentBibleNodes: legacy cards without bible wires → same array', () => {
    const nodes = [node('c', 'character-profile', [], { params: { ...LEGACY_PARAMS } }), pictures('imp', ['a.png'])];
    expect(consistentBibleNodes(nodes, [], () => 'id')).toBe(nodes);
  });
});
