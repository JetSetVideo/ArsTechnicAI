/**
 * AI spend: token normalisation per provider, list-price maths, ledger round trip, summary per model.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  costOf, priceKey, tokensFromGenerateContent, tokensFromInteraction, tokensFromOpenAIImages, formatUsd, NB3_IMAGE_TOKENS,
} from '@/lib/usage/pricing';
import { makeEntry, rangeStart, summarize } from '@/lib/usage/summary';
import { readUsage, recordUsage } from '@/lib/usage/ledger';

describe('pricing', () => {
  it('prices a Nano Banana 3 2K image at the documented $0.0504', () => {
    const usd = costOf('gemini-nano-banana-3', { input: 0, outputText: 0, outputImage: NB3_IMAGE_TOKENS['2K'], thoughts: 0 });
    expect(usd).toBeCloseTo(0.0504, 6);
  });

  it('prices 8K at $0.3402 and bills thinking at the text rate', () => {
    expect(costOf('gemini-nano-banana-3', { input: 0, outputText: 0, outputImage: 11340, thoughts: 0 })).toBeCloseTo(0.3402, 6);
    expect(costOf('gemini-nano-banana-3', { input: 1_000_000, outputText: 0, outputImage: 0, thoughts: 1_000_000 })).toBeCloseTo(1.5 + 7.5, 6);
  });

  it('Nano Banana 2 images cost twice Nano Banana 3 per token ($60 vs $30 /M)', () => {
    const t = { input: 0, outputText: 0, outputImage: 1_000_000, thoughts: 0 };
    expect(costOf('gemini-3.1-flash-image', t)).toBe(60);
    expect(costOf('gemini-nano-banana-3', t)).toBe(30);
  });

  it('resolves versioned ids and refuses to guess unknown models', () => {
    expect(priceKey('models/gemini-nano-banana-3-001')).toBe('gemini-nano-banana-3');
    expect(priceKey('gemini-3-pro-image')).toBe('gemini-3-pro-image');
    expect(costOf('mystery-model', { input: 10, outputText: 10, outputImage: 0, thoughts: 0 })).toBeNull();
  });

  it('per-image models bill per picture', () => {
    expect(costOf('gemini-2.5-flash-image', { input: 0, outputText: 0, outputImage: 0, thoughts: 0 }, { images: 2 })).toBeCloseTo(0.078, 6);
  });

  it('gpt-image bills image inputs at their own rate', () => {
    const { tokens, inputImageTokens } = tokensFromOpenAIImages({ input_tokens: 1_000_000, output_tokens: 0, input_tokens_details: { image_tokens: 1_000_000 } });
    expect(costOf('gpt-image-1', tokens, { inputImageTokens })).toBe(10);
  });

  it('splits generateContent usage into image vs text output', () => {
    const t = tokensFromGenerateContent({
      promptTokenCount: 300, candidatesTokenCount: 1700, thoughtsTokenCount: 50,
      candidatesTokensDetails: [{ modality: 'IMAGE', tokenCount: 1680 }, { modality: 'TEXT', tokenCount: 20 }],
    });
    expect(t).toEqual({ input: 300, outputImage: 1680, outputText: 20, thoughts: 50, searches: 0 });
    expect(tokensFromGenerateContent(undefined).input).toBe(0);
  });

  it('reads Interactions API usage incl. grounding searches', () => {
    const t = tokensFromInteraction({
      total_input_tokens: 1200, total_output_tokens: 3400, total_thought_tokens: 90,
      output_tokens_by_modality: [{ modality: 'image', tokens: 3360 }, { modality: 'text', tokens: 40 }],
      grounding_tool_count: [{ type: 'google_search', count: 2 }],
    });
    expect(t).toEqual({ input: 1200, outputImage: 3360, outputText: 40, thoughts: 90, searches: 2 });
  });

  it('formats money for the panel', () => {
    expect(formatUsd(null)).toBe('unpriced');
    expect(formatUsd(0.0504)).toBe('$0.05');
    expect(formatUsd(0.0034)).toBe('$0.0034');
  });
});

describe('summary', () => {
  const t0 = new Date(2026, 11, 8, 12).getTime();
  const entries = [
    makeEntry({ at: t0, model: 'gemini-nano-banana-3', provider: 'google', feature: 'nb3-edit', tokens: { input: 1000, outputText: 0, outputImage: 1680, thoughts: 0 }, images: 1 }),
    makeEntry({ at: t0 + 1000, model: 'gemini-nano-banana-3', provider: 'google', feature: 'nb3-layers', tokens: { input: 1000, outputText: 0, outputImage: 4 * 1680, thoughts: 100 }, images: 4 }),
    makeEntry({ at: t0 + 2000, model: 'gemini-3.8-flash', provider: 'google', feature: 'pipeline-text', tokens: { input: 500, outputText: 800, outputImage: 0, thoughts: 0 }, images: 0 }),
    makeEntry({ at: t0 + 3000, model: 'some-replicate-model', provider: 'replicate', feature: 'quick-generate', tokens: { input: 0, outputText: 0, outputImage: 0, thoughts: 0 }, images: 1, estimated: true }),
    makeEntry({ at: t0 - 40 * 86400000, model: 'gemini-3-pro-image', provider: 'google', feature: 'expand', tokens: { input: 0, outputText: 0, outputImage: 1120, thoughts: 0 }, images: 1 }),
  ];

  it('groups per model, sorts by cost, keeps unpriced calls visible', () => {
    const s = summarize(entries, rangeStart('30d', t0 + 5000), t0 + 5000);
    expect(s.calls).toBe(4);
    expect(s.byModel.map((m) => m.model)).toEqual(['gemini-nano-banana-3', 'gemini-3.8-flash', 'some-replicate-model']);
    const nb3 = s.byModel[0];
    expect(nb3.calls).toBe(2);
    expect(nb3.images).toBe(5);
    expect(nb3.outputImage).toBe(5 * 1680);
    expect(nb3.features).toEqual({ 'nb3-edit': 1, 'nb3-layers': 1 });
    expect(s.unpricedCalls).toBe(1);
    const expected = (2000 * 1.5 + 5 * 1680 * 30 + 100 * 7.5) / 1e6 + (500 * 0.75 + 800 * 3.75) / 1e6;
    expect(s.cost).toBeCloseTo(expected, 6);
  });

  it('all-time includes older entries', () => {
    expect(summarize(entries, null, t0 + 5000).calls).toBe(5);
  });
});

describe('ledger', () => {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'ars-usage-')); process.env.ARS_USAGE_DIR = dir; });
  afterEach(() => { delete process.env.ARS_USAGE_DIR; rmSync(dir, { recursive: true, force: true }); });

  it('appends priced JSONL lines and reads them back', async () => {
    await recordUsage({ model: 'gemini-nano-banana-3', feature: 'nb3-upscale', tokens: { input: 1120, outputText: 0, outputImage: 3780, thoughts: 0 }, images: 1 });
    await recordUsage({ model: 'gemini-3.8-flash', feature: 'pipeline-text', tokens: { input: 10, outputText: 10, outputImage: 0, thoughts: 0 } });
    const rows = await readUsage(null);
    expect(rows).toHaveLength(2);
    expect(rows[0].provider).toBe('google');
    expect(rows[0].cost).toBeCloseTo((1120 * 1.5 + 3780 * 30) / 1e6, 7);
  });

  it('does not write under vitest without an explicit dir', async () => {
    delete process.env.ARS_USAGE_DIR;
    expect(await recordUsage({ model: 'gemini-3.8-flash', feature: 'x', tokens: { input: 1, outputText: 1, outputImage: 0, thoughts: 0 } })).toBeNull();
  });
});
