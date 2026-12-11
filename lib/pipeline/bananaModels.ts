/** Nano Banana 3 first (Google: use it for new projects), then the other Gemini image models still on the API. */
export const BANANA_IMAGE_MODELS = [
  'gemini-nano-banana-3',
  'gemini-nano-banana-2.1',
  'gemini-3.1-flash-image',
  'gemini-3-pro-image',
  'gemini-3.1-flash-lite-image',
  'gemini-2.5-flash-image',
] as const;

export const BANANA_TEXT_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
] as const;

/** R12 LK4: display names of the text models a card can pick (Generate text mode, Prompt AI writing). */
export const BANANA_TEXT_MODEL_NAMES: Record<(typeof BANANA_TEXT_MODELS)[number], string> = {
  'gemini-3.8-flash': 'Gemini 3.8 Flash',
  'gemini-3.7-flash': 'Gemini 3.7 Flash',
  'gemini-3.6-flash': 'Gemini 3.6 Flash',
  'gemini-3.5-flash': 'Gemini 3.5 Flash',
};

/** The text model a card's params pick (`key` = its param id); unknown or missing → the newest one. */
export function textModelOf(params: Record<string, unknown> | undefined, key = 'textModel'): string {
  const v = params?.[key];
  return typeof v === 'string' && (BANANA_TEXT_MODELS as readonly string[]).includes(v) ? v : BANANA_TEXT_MODELS[0];
}

// ── Image output shape (W7 D12/D13) ─────────────────────────────────────────

/** The aspect ratios Gemini image models accept in `imageConfig.aspectRatio`. */
export const GEMINI_ASPECT_RATIOS = [
  '1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9',
] as const;
export type GeminiAspectRatio = (typeof GEMINI_ASPECT_RATIOS)[number];

/** Output quality for Gemini image models (`imageConfig.imageSize`, long edge ≈ 1024/2048/4096). */
export const GEMINI_IMAGE_SIZES = ['1K', '2K', '4K'] as const;
export type GeminiImageSize = (typeof GEMINI_IMAGE_SIZES)[number];
export const DEFAULT_IMAGE_SIZE: GeminiImageSize = '1K';

function ratioValue(value: string): number | null {
  const match = /^\s*(\d+(?:\.\d+)?)\s*[:x×/]\s*(\d+(?:\.\d+)?)\s*$/i.exec(value);
  if (!match) return null;
  const w = Number(match[1]);
  const h = Number(match[2]);
  return w > 0 && h > 0 ? w / h : null;
}

/**
 * Any saved ratio → the closest ratio Gemini accepts (by log distance), so old projects keep working:
 * '2.39:1' / '2.35:1' → '21:9', '1.85:1' → '16:9'. Unparseable or empty → undefined (the model picks).
 */
export function normalizeAspectRatio(value: unknown): GeminiAspectRatio | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const trimmed = value.trim();
  if ((GEMINI_ASPECT_RATIOS as readonly string[]).includes(trimmed)) return trimmed as GeminiAspectRatio;
  const target = ratioValue(trimmed);
  if (target === null) return undefined;
  let best: GeminiAspectRatio = '1:1';
  let bestDistance = Infinity;
  for (const ratio of GEMINI_ASPECT_RATIOS) {
    const distance = Math.abs(Math.log(ratioValue(ratio)!) - Math.log(target));
    if (distance < bestDistance) { best = ratio; bestDistance = distance; }
  }
  return best;
}

/** '2k' / '2K' / 2048 → '2K'; anything else → undefined (the route then leaves it out). */
export function normalizeImageSize(value: unknown): GeminiImageSize | undefined {
  if (typeof value === 'number') {
    if (value >= 4096) return '4K';
    if (value >= 2048) return '2K';
    if (value > 0) return '1K';
    return undefined;
  }
  if (typeof value !== 'string') return undefined;
  const upper = value.trim().toUpperCase();
  return (GEMINI_IMAGE_SIZES as readonly string[]).includes(upper) ? upper as GeminiImageSize : undefined;
}

/** A missing or retired model should fall through to the next candidate. */
export function isUnavailableModelError(status: number, message: string): boolean {
  if (status === 404) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes('not found')
    || lower.includes('not available')
    || lower.includes('not supported')
    || lower.includes('is not supported for generatecontent')
  );
}

/** Prefer current Nano Banana ids discovered from ListModels, skipping ones already tried. */
export function rankDiscoveredImageModels(ids: string[], alreadyTried: string[]): string[] {
  const seen = new Set(alreadyTried);
  const fresh = ids.filter((id) => {
    if (!id || seen.has(id) || !/image/i.test(id)) return false;
    seen.add(id);
    return true;
  });
  const score = (id: string) => {
    if (id === 'gemini-nano-banana-3') return -2;
    if (id.startsWith('gemini-nano-banana')) return -1;
    if (id === 'gemini-3.1-flash-image') return 0;
    if (id.includes('3.1-flash-image')) return 1;
    if (id.includes('3-pro-image') && !id.includes('preview')) return 2;
    if (id.includes('flash-lite-image')) return 3;
    if (id.includes('2.5-flash-image')) return 4;
    if (id.includes('preview')) return 9;
    return 5;
  };
  return fresh.sort((a, b) => score(a) - score(b) || a.localeCompare(b));
}

/** Text models only. Image, speech, and live models are left out. */
export function rankDiscoveredTextModels(ids: string[], alreadyTried: string[]): string[] {
  const seen = new Set(alreadyTried);
  const fresh = ids.filter((id) => {
    if (!id || seen.has(id)) return false;
    if (/image|tts|live|transcribe|embed|aqa/i.test(id)) return false;
    if (!/^gemini-3(\.|-)/.test(id)) return false;
    seen.add(id);
    return true;
  });
  const score = (id: string) => {
    if (id === 'gemini-3.8-flash') return 0;
    if (id.startsWith('gemini-3.7-flash')) return 1;
    if (id.startsWith('gemini-3.6-flash')) return 2;
    if (id.startsWith('gemini-3.5-flash') && !id.includes('lite')) return 3;
    if (id.includes('preview')) return 8;
    return 5;
  };
  return fresh.sort((a, b) => score(a) - score(b) || a.localeCompare(b));
}
