import { describe, it, expect } from 'vitest';
import { familyOf, shadeFor, MODEL_FAMILIES } from '@/lib/usage/providers';
import { summarize, type UsageEntry } from '@/lib/usage/summary';

describe('model families (round 10 spend colours)', () => {
  it.each([
    ['gemini-nano-banana-3', 'google'], ['imagen-4.0-generate-001', 'google'], ['models/gemini-3-pro-image', 'google'],
    ['claude-opus-4', 'anthropic'], ['gpt-image-1', 'openai'], ['dall-e-3', 'openai'], ['o3-mini', 'openai'],
    ['grok-4', 'xai'], ['deepseek-v4.1-flash', 'deepseek'], ['deepseek/deepseek-r2', 'deepseek'], ['qwen3-235b', 'qwen'],
    ['nousresearch/hermes-3-llama-3.1-405b', 'nous'], ['meta-llama/llama-4', 'opensource'], ['black-forest-labs/flux-schnell', 'opensource'],
    ['eleven_multilingual_v2', 'elevenlabs'], ['mystery-model', 'other'],
  ])('%s → %s', (model, fam) => { expect(familyOf(model)).toBe(fam); });

  it('falls back to the ledger provider', () => { expect(familyOf('custom-x', 'openai')).toBe('openai'); });

  it('first model keeps the family colour, others are distinct shades', () => {
    expect(shadeFor('google', 0)).toBe(MODEL_FAMILIES.google.color);
    const s = new Set([0, 1, 2, 3, 4].map((i) => shadeFor('google', i)));
    expect(s.size).toBe(5);
  });
});

describe('spend series', () => {
  const day = (d: number, h = 12) => new Date(2026, 11, d, h).getTime();
  const e = (at: number, model: string, cost: number): UsageEntry => ({ at, model, provider: 'google', feature: 't', tokens: { input: 1, outputText: 0, outputImage: 0, thoughts: 0 }, images: 0, cost });

  it('fills every day of the range and splits cost per model', () => {
    const s = summarize([e(day(2), 'a', 1), e(day(2), 'b', 2), e(day(4), 'a', 0.5)], new Date(2026, 11, 1).getTime(), day(5));
    expect(s.bucket).toBe('day');
    expect(s.series.map((b) => b.key)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(s.series[1].models).toEqual({ a: 1, b: 2 });
    expect(s.series[1].cost).toBe(3);
    expect(s.series[2].cost).toBe(0);
  });

  it('uses hours for a single day', () => {
    const since = new Date(2026, 11, 3).getTime();
    const s = summarize([e(day(3, 9), 'a', 1)], since, day(3, 11));
    expect(s.bucket).toBe('hour');
    expect(s.series.find((b) => b.key === '09:00')?.cost).toBe(1);
    expect(s.series.length).toBe(12);
  });
});
