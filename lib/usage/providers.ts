// ─────────────────────────────────────────────────────────────────────────────
// AI model families — which company/lab a model belongs to, and its colour.
// Pure and client-safe: used by the spend panel (Settings › AI Models / Usage)
// and the home asset filters. One colour per family, shades per model.
// ─────────────────────────────────────────────────────────────────────────────

export type ModelFamily =
  | 'google' | 'anthropic' | 'openai' | 'xai' | 'deepseek' | 'qwen' | 'nous' | 'opensource' | 'elevenlabs' | 'other';

export interface FamilyInfo { id: ModelFamily; label: string; color: string }

/** Brand-near colours, picked to stay distinct from each other on the dark UI. */
export const MODEL_FAMILIES: Record<ModelFamily, FamilyInfo> = {
  google: { id: 'google', label: 'Google', color: '#4285F4' },
  anthropic: { id: 'anthropic', label: 'Anthropic', color: '#D97757' },
  openai: { id: 'openai', label: 'OpenAI', color: '#10A37F' },
  xai: { id: 'xai', label: 'xAI (Grok)', color: '#F2F2F2' },
  deepseek: { id: 'deepseek', label: 'DeepSeek', color: '#22D3EE' },
  qwen: { id: 'qwen', label: 'Qwen', color: '#8B5CF6' },
  nous: { id: 'nous', label: 'Nous (Hermes)', color: '#F5C542' },
  opensource: { id: 'opensource', label: 'Open source', color: '#84CC16' },
  elevenlabs: { id: 'elevenlabs', label: 'ElevenLabs', color: '#F472B6' },
  other: { id: 'other', label: 'Other', color: '#9CA3AF' },
};

export const FAMILY_ORDER: ModelFamily[] = ['google', 'anthropic', 'openai', 'xai', 'deepseek', 'qwen', 'nous', 'opensource', 'elevenlabs', 'other'];

const RULES: [RegExp, ModelFamily][] = [
  [/(^|\/)(gemini|imagen|veo|gemma|nano-banana|lyria|chirp)/i, 'google'],
  [/(^|\/)(claude|anthropic)/i, 'anthropic'],
  [/(^|\/)(gpt|dall-e|o[1-9]\b|o[1-9]-|sora|whisper|chatgpt|openai)/i, 'openai'],
  [/(^|\/)(grok|xai)/i, 'xai'],
  [/deepseek/i, 'deepseek'],
  [/qwen|qwq|wan-?\d/i, 'qwen'],
  [/hermes|nous/i, 'nous'],
  [/llama|mistral|mixtral|flux|stable-?diffusion|sdxl|sd3|black-forest|stability|kimi|glm|phi-|olmo|falcon|fal-ai|replicate/i, 'opensource'],
  [/eleven/i, 'elevenlabs'],
];

/** Family of a model id; the ledger's `provider` field is a fallback hint. */
export function familyOf(model: string, provider?: string): ModelFamily {
  const id = (model || '').toLowerCase();
  for (const [re, fam] of RULES) if (re.test(id)) return fam;
  const p = (provider || '').toLowerCase();
  if (p in MODEL_FAMILIES) return p as ModelFamily;
  if (p.includes('google') || p.includes('gemini')) return 'google';
  if (p.includes('openai')) return 'openai';
  if (p.includes('anthropic')) return 'anthropic';
  return 'other';
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/**
 * The i-th model of a family: the family colour, then alternately lighter/darker steps,
 * so two Google models are both clearly "Google blue" but still tell apart in a stacked bar.
 */
export function shadeFor(family: ModelFamily, index: number): string {
  const base = MODEL_FAMILIES[family].color;
  if (index <= 0) return base;
  const [r, g, b] = hexToRgb(base);
  // 5 readable variants, then repeat (beyond that, models stay apart by position, not by colour).
  const steps = [0, 0.3, -0.3, 0.5, -0.45];
  const s = steps[index % steps.length];
  if (s === 0) return base;
  const toward = s > 0 ? 255 : 0;
  const k = Math.abs(s);
  const mix = (c: number) => Math.round(c + (toward - c) * k);
  return `#${[mix(r), mix(g), mix(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
