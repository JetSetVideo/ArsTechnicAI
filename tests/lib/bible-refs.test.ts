// R14 CORE — CB-03: every bible reference reaches the consumer up to the model cap, labelled
// "Reference n — {name} {tag}", hero master first; the Sheet request carries all of them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { bibleFor, labelRefs, pickRefs, refCap, refTagText, refsLine } from '../../lib/bible/refs';
import { addRefs } from '../../lib/bible/edit';
import { withBible } from '../../lib/bible/legacy';
import { generatePlan, runInputsFromGraph } from '../../lib/pipeline/generatePlan';
import { PNG, edge, mara, node } from './bible-fixtures';

let n = 0;
const ids = (p: string) => `${p}-${++n}`;

function threeRefs() {
  let b = addRefs(mara(), [
    { url: '/generated/hero.webp', approved: true },
    { url: '/generated/side.webp', tags: { view: 'left' } },
    { url: '/generated/joy.webp', tags: { expression: 'joy', view: 'front' } },
  ], ids);
  b = { ...b, heroRefId: b.refs[0].id };
  return b;
}

describe('R14 refs · labels + caps', () => {
  it('3 refs → 3 labelled, hero first', () => {
    const b = threeRefs();
    const out = labelRefs(b, pickRefs(b, {}));
    expect(out.map((r) => r.label)).toEqual([
      'Reference 1 — Mara Voss hero master',
      'Reference 2 — Mara Voss left profile view',
      'Reference 3 — Mara Voss front view, joy expression',
    ]);
    expect(refsLine(out)).toBe('Reference pictures, in order: Reference 1 — Mara Voss hero master; Reference 2 — Mara Voss left profile view; Reference 3 — Mara Voss front view, joy expression.');
  });
  it('a request picks the best tag match after the hero', () => {
    const b = threeRefs();
    expect(pickRefs(b, { expression: 'joy', view: 'front' }).map((r) => r.url)).toEqual(['/generated/hero.webp', '/generated/joy.webp', '/generated/side.webp']);
  });
  it('cap per model + budget', () => {
    expect(refCap('gemini-2.5-flash-image')).toBe(3);
    expect(refCap('gemini-3-pro-image')).toBe(14);
    expect(refCap()).toBe(6);
    let b = threeRefs();
    b = addRefs(b, Array.from({ length: 6 }, (_, i) => ({ url: `/generated/x${i}.webp` })), ids);
    expect(pickRefs(b, { model: 'gemini-2.5-flash-image' })).toHaveLength(3);
    expect(pickRefs(b, {})).toHaveLength(6);
    expect(pickRefs(b, { model: 'gemini-3-pro-image' })).toHaveLength(9);
    expect(pickRefs(b, { budget: 2 })).toHaveLength(2);
  });
  it('tags read as words; untagged = "reference"', () => {
    const b = threeRefs();
    expect(refTagText(b, { id: 'z', url: '/z', source: 'board', tags: { look: 'look-a', light: 'rembrandt', age: 45 } })).toBe('look Natural, Rembrandt light, age 45');
    expect(refTagText(b, { id: 'z', url: '/z', source: 'import', tags: {} })).toBe('reference');
  });
  it('bibleFor: phrases + labelled refs + negatives + numbering offset', () => {
    const char = withBible(node('c', 'character-profile'), threeRefs());
    const r = bibleFor(char, { view: 'front' }, { start: 4, style: { positive: 'Style: ink.', negatives: ['photo'], key: '' } });
    expect(r.refs[0].label).toBe('Reference 4 — Mara Voss hero master');
    expect(r.prompt).toContain('Style: ink.');
    expect(r.negatives).toEqual(['photo']);
    expect(r.voice.samples).toEqual([]);
  });
});

describe('R14 refs · consumers', () => {
  it('Generate labels character pictures by name + tag (DR-5)', () => {
    const char = withBible(node('c', 'character-profile', [], { title: 'Character' }), threeRefs());
    const gen = node('g', 'generate', [], { stage: 'visual', params: { mode: 'image', prompt: 'x' } });
    const plan = generatePlan(gen, runInputsFromGraph('g', [char, gen], [edge('c', 'g', 'characters', 'character', 'character')]), { hasKey: true, graph: { nodes: [char, gen], edges: [] } });
    const labels = plan.items[0]?.pictures.filter((p) => p.role === 'character').map((p) => p.label) ?? [];
    expect(labels).toEqual(['Mara Voss — hero master', 'Mara Voss — left profile view', 'Mara Voss — front view, joy expression']);
  });

  describe('store: Sheet run sends ALL refs (BUG-5)', () => {
    let bodies: Record<string, unknown>[] = [];
    beforeEach(() => {
      usePipelineStore.getState().clearAll();
      bodies = [];
      // R15 SH-3: a Sheet run also saves its picture (POST /api/pipeline/save-output, no model call) — count only the
      // paid generate calls here.
      vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
        if (String(u).includes('/api/pipeline/save-output')) {
          return new Response(JSON.stringify({ fileName: 'Mara-Voss_sheet_v1.png', url: '/generated/Mara-Voss_sheet_v1.png', outputPath: '/x/Mara-Voss_sheet_v1.png', folder: '/x' }), { status: 200 });
        }
        if (String(u).includes('/api/pipeline/generate')) bodies.push(JSON.parse(String(init?.body ?? '{}')));
        return new Response(JSON.stringify({ dataUrl: PNG }), { status: 200 });
      }));
    });
    afterEach(() => { usePipelineStore.getState().clearAll(); vi.unstubAllGlobals(); });

    it('3 refs on the Character → 3 images, labelled in the prompt', async () => {
      let b = addRefs(mara(), [{ url: `${PNG}#1` }, { url: `${PNG}#2` }, { url: `${PNG}#3` }], ids);
      b = { ...b, heroRefId: b.refs[0].id };
      const char = withBible(node('char', 'character-profile'), b);
      const sheet = node('sheet', 'character-sheet-gen', [], { params: { layout: 'turnaround' } });
      usePipelineStore.setState({ nodes: [char, sheet], edges: [edge('char', 'sheet', 'character', 'character', 'character')] });
      await usePipelineStore.getState().runNode('sheet', 'k');
      expect(bodies).toHaveLength(1);
      expect(bodies[0].images).toHaveLength(3);
      expect(String(bodies[0].prompt)).toMatch(/^Reference pictures, in order: Reference 1 — Mara Voss hero master; Reference 2 — Mara Voss reference; Reference 3 — Mara Voss reference\. Character reference sheet\. Character: Mara Voss, 20 years old/);
    });
  });
});
