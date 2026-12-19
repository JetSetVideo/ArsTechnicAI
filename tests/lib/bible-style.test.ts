// R14 CORE — CB-02: Style DNA compiled LIVE (no Run), negatives in their own channel, no contradicting default style.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore, withRunApproval } from '../../stores/pipelineStore';
import { compileStyle, styleFromNode, styleRefsOf, tagList } from '../../lib/bible/style';
import { wireText } from '../../lib/pipeline/promptVars';
import { withBible } from '../../lib/bible/legacy';
import { PNG, edge, mara, node, pictures } from './bible-fixtures';

const S = () => usePipelineStore.getState();

describe('R14 style · compileStyle', () => {
  it('one positive sentence; numbers only when not neutral; avoid never positive', () => {
    const s = compileStyle({ artStyle: 'watercolor', filmStock: 'none', grain: 0.2, contrast: 0.5, saturation: 0.5, keywords: ['soft pastel', 'storybook ink lines'], avoid: ['photo', 'harsh shadows'] });
    expect(s.positive).toBe('Style: watercolor, soft pastel, storybook ink lines.');
    expect(s.negatives).toEqual(['photo', 'harsh shadows']);
    expect(s.positive).not.toMatch(/photo|Grain amount|Contrast: 0/);
    expect(compileStyle({ artStyle: 'film-noir', filmStock: 'kodak-portra', grain: 0.8, contrast: 0.9, saturation: 0.1 }).positive)
      .toBe('Style: film noir, Kodak Portra 400 film look, heavy film grain, high contrast, desaturated, near monochrome.');
    expect(compileStyle({}).positive).toBe('');
  });
  it('tags from arrays or comma text, de-duplicated', () => {
    expect(tagList('a, b;\nA')).toEqual(['a', 'b']);
  });
  it('styleRefsOf: pictures wired into Style DNA refs (an Import gives every picture)', () => {
    const imp = pictures('mood', ['m1.png', 'm2.png']);
    const dna = node('dna', 'style-dna');
    expect(styleRefsOf('dna', [imp, dna], [edge('mood', 'dna', 'refs')]).map((r) => r.url)).toEqual(['/generated/mood-p1.webp', '/generated/mood-p2.webp']);
  });
});

describe('R14 style · live in every consumer (CB-02)', () => {
  it('wireText reads Style DNA params live — a keyword edit changes it without running Style DNA', () => {
    const dna = node('dna', 'style-dna', [{ id: 'old', label: 'Style DNA spec', createdAt: 1, text: 'Art style: cinematic\nAlways avoid: x' }], { params: { artStyle: 'watercolor', keywords: ['KW-ONE'], avoid: ['photo'] } });
    expect(wireText(dna, dna.variants[0], [dna], [])).toBe('Style: watercolor, KW-ONE.');
    const edited = { ...dna, params: { ...dna.params, keywords: ['KW-TWO-EDITED'] } };
    expect(wireText(edited, edited.variants[0], [edited], [])).toBe('Style: watercolor, KW-TWO-EDITED.');
    expect(styleFromNode(edited).negatives).toEqual(['photo']);
  });

  describe('store: Sheet run with Style DNA never run', () => {
    let bodies: Record<string, unknown>[] = [];
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      S().clearAll();
      bodies = [];
      vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).includes('/api/pipeline/generate')) {
          bodies.push(JSON.parse(String(init?.body ?? '{}')));
          return new Response(JSON.stringify({ dataUrl: PNG, model: 'fake' }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      }));
    });
    afterEach(() => {
      S().clearAll();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });

    it('keyword edit → next request; avoid → `negative`; no "cinematic"; Style DNA has no version', async () => {
      const char = withBible(node('char', 'character-profile'), mara({ refs: [{ id: 'r1', url: PNG, tags: {}, source: 'import' }], heroRefId: 'r1' }));
      const dna = node('dna', 'style-dna', [], { stage: 'concept', params: { artStyle: 'watercolor', keywords: ['KW-ONE'], avoid: ['photo', 'harsh shadows'] } });
      const sheet = node('sheet', 'character-sheet-gen', [], { params: { layout: 'turnaround', emotion: 'neutral', emotionIntensity: 'moderate', artStyle: 'cinematic', aspectRatio: '16:9' } });
      usePipelineStore.setState({ nodes: [char, dna, sheet], edges: [edge('char', 'sheet', 'character', 'character', 'character'), edge('dna', 'sheet', 'style', 'style', 'style')] });
      await S().runNode('sheet', 'k');
      S().setParam('dna', 'keywords', ['KW-TWO-EDITED']);
      // R19 SPEND backstop: a Style DNA edit (no version) is not in the Sheet's fingerprint, so a direct re-run reads as a
      // re-pay of unchanged inputs and needs the approval Run this card / the toolbar gives (they ask first).
      await withRunApproval('sheet', () => S().runNode('sheet', 'k'));
      expect(bodies).toHaveLength(2);
      expect(String(bodies[0].prompt)).toContain('KW-ONE');
      expect(String(bodies[1].prompt)).toContain('KW-TWO-EDITED');
      expect(String(bodies[1].prompt)).not.toContain('KW-ONE');
      for (const b of bodies) {
        expect(b.negative).toBe('photo, harsh shadows');
        expect(String(b.prompt)).not.toMatch(/photo|cinematic/i);
        expect(String(b.prompt).split('Style:').length - 1).toBe(1);
      }
      expect(S().nodes.find((n) => n.id === 'dna')!.variants).toHaveLength(0);
      expect(S().nodes.find((n) => n.id === 'sheet')!.variants).toHaveLength(2);
    });

    it('Style DNA Run writes ONE compact version (no spec dump); unchanged → nothing added', async () => {
      const dna = node('dna', 'style-dna', [], { stage: 'concept', params: { artStyle: 'watercolor', keywords: ['soft pastel'], avoid: ['photo'], grain: 0.2 } });
      usePipelineStore.setState({ nodes: [dna], edges: [] });
      await S().runNode('dna', 'k');
      await S().runNode('dna', 'k');
      const v = S().nodes[0].variants;
      expect(v).toHaveLength(1);
      expect(v[0].text).toBe('Style: watercolor, soft pastel.');
      expect(v[0].meta?.negative).toBe('photo');
      expect(bodies).toHaveLength(0);
    });
  });
});
