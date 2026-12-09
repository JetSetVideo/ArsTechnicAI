import { describe, expect, it } from 'vitest';
import { generatePlan } from '@/lib/pipeline/generatePlan';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import type { RunInput } from '@/lib/pipeline/runners';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';

const node = (type: string, id: string, text?: string, meta: Record<string, unknown> = {}, params: Record<string, unknown> = {}): PipelineNode => ({
  id, type, title: id, x: 0, y: 0, params: { ...defaultParams(PIPELINE_NODE_DEFS[type]), ...params }, status: 'done',
  variants: text === undefined ? [] : [{ id: `${id}-v1`, label: 'v1', text, createdAt: 1, meta }],
  activeVariantId: text === undefined ? undefined : `${id}-v1`,
} as unknown as PipelineNode);

describe('W10 integration: Prompt → Generate', () => {
  it('fills a Prompt {variable} wired into the Prompt, and multiplies its list variable', () => {
    const subject = node('prompt', 'subj', 'a red teapot');
    const prompt = node('prompt', 'p', 'Product photo of {subject} on {bg}', { lists: { bg: ['white', 'marble'] } }, { variables: ['subject'] });
    const gen = node('generate', 'g', undefined, {}, { mode: 'text' });
    const edges: PipelineEdge[] = [
      { id: 'e1', from: 'subj', fromPort: 'text', to: 'p', toPort: 'var:subject' } as PipelineEdge,
      { id: 'e2', from: 'p', fromPort: 'text', to: 'g', toPort: 'prompt' } as PipelineEdge,
    ];
    const inputs = [{ port: 'prompt', source: prompt, variant: prompt.variants[0], variants: prompt.variants, edge: edges[1] }] as unknown as RunInput[];
    const without = generatePlan(gen, inputs, {});
    const withGraph = generatePlan(gen, inputs, { graph: { nodes: [subject, prompt, gen], edges } });
    const all = JSON.stringify(withGraph);
    expect(all).toContain('a red teapot');
    expect(JSON.stringify(without)).not.toContain('a red teapot');
    expect(withGraph.counts.lists).toBe(2);
    expect(all).toContain('marble');
  });
});

describe('W10 integration: Character model sheet → Generate', () => {
  it('sends the main picture plus the reference pictures (up to 4)', () => {
    const ch = node('character-profile', 'nia', 'Nia', {}, { refs: ['/generated/a.webp', '/generated/b.webp', '/generated/c.webp'] });
    (ch.variants[0] as { image?: string }).image = '/generated/a.webp';
    const gen = node('generate', 'g', undefined, {}, { mode: 'image' });
    const edge = { id: 'ec', from: 'nia', fromPort: 'character', to: 'g', toPort: 'characters' };
    const inputs = [{ port: 'characters', source: ch, variant: ch.variants[0], variants: ch.variants, edge }] as unknown as RunInput[];
    const plan = generatePlan(gen, inputs, {});
    const srcs = JSON.stringify(plan);
    for (const u of ['a.webp', 'b.webp', 'c.webp']) expect(srcs).toContain(u);
    expect((srcs.match(/a\.webp/g) ?? []).length).toBeGreaterThan(0);
  });
});
