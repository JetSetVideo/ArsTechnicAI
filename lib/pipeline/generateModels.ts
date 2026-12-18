// ─────────────────────────────────────────────────────────────────────────────
// R16 lane MODEL (GN-9, H1, H5) — every option each Generate picture model REALLY accepts, as data.
//
// Value-free on purpose: no catalog / store / pricing import, so node defs (lib/pipeline/nodes/*), the catalog, the
// plan, the panel and the card can all read it without import cycles. Sources: lib/nb3/ops.ts (Interactions body),
// pages/api/pipeline/generate.ts (generateContent body), Google "Nano Banana image generation" docs (Dec 2026).
//
// Rules this table encodes:
//   • No fake option (H5): Seed is in NO model's table — neither route sends it, so the UI must not show it.
//   • Every option a model takes is listed (H5/GN-9): NB3 thinking, background, the 4 extra shapes, 8K.
//   • Both models make pictures from words (H1); NB3 also edits a wired Subject picture.
// ─────────────────────────────────────────────────────────────────────────────

export type GenerateModelId = 'nb2' | 'nb3';
export type ModelThinking = 'minimal' | 'medium' | 'high';
export type ModelBackground = 'auto' | 'transparent' | 'opaque';

export interface ModelOptionSet {
  id: GenerateModelId;
  /** API model id sent to Google. */
  apiModel: string;
  /** Short name for chips/subtitles ("Nano Banana 3"). */
  short: string;
  /** Model select label: name + what it is good at, in plain words. */
  label: string;
  /** Which route runs it. */
  route: 'generate' | 'nb3';
  /** It makes a picture from words alone (no picture wired). */
  makesFromWords: boolean;
  /** It edits a wired picture (Subject / Picture + notes) — keeps the rest. */
  editsPictures: boolean;
  /** Pictures one request may carry (all roles together). */
  maxPictures: number;
  /** Shapes (`aspect_ratio`) the model accepts, in display order. */
  ratios: readonly string[];
  /** Output sizes the model accepts. */
  sizes: readonly string[];
  /** Thinking levels (NB3 only). First = what Generate sends by default. */
  thinking?: readonly ModelThinking[];
  /** Background choices (NB3 only). First = default (nothing sent). */
  background?: readonly ModelBackground[];
  /** Change regions can be sent as a hard mask (outside kept pixel for pixel). */
  hardMask: boolean;
  /** Hard-masked results are billed at this size even when a smaller one is asked. */
  maskedBillSize?: string;
  /** Seed: no model here takes one — kept as an explicit `false` so tests and the panel can assert it. */
  seed: false;
}

/** Gemini generateContent ratios (`imageConfig.aspectRatio`) — same list as bananaModels.GEMINI_ASPECT_RATIOS. */
const NB2_RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'] as const;
/** Nano Banana 3 adds very tall / very wide strips — same list as lib/nb3/ops.ts NB3_ASPECT_RATIOS (display order). */
const NB3_RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9', '1:4', '4:1', '1:8', '8:1'] as const;

export const MODEL_OPTIONS: Record<GenerateModelId, ModelOptionSet> = {
  nb2: {
    id: 'nb2', apiModel: 'gemini-3.1-flash-image', short: 'Nano Banana 2', route: 'generate',
    label: 'Nano Banana 2 · words or pictures → picture',
    makesFromWords: true, editsPictures: true, maxPictures: 14,
    ratios: NB2_RATIOS, sizes: ['1K', '2K', '4K'], hardMask: false, seed: false,
  },
  nb3: {
    id: 'nb3', apiModel: 'gemini-nano-banana-3', short: 'Nano Banana 3', route: 'nb3',
    label: 'Nano Banana 3 · words or pictures → picture, exact edits',
    // Subject (edit base) + 12 labelled pictures (ops.ts refs ≤ 12; API: 14 images incl. the mask).
    makesFromWords: true, editsPictures: true, maxPictures: 13,
    ratios: NB3_RATIOS, sizes: ['1K', '2K', '4K', '8K'],
    thinking: ['minimal', 'medium', 'high'], background: ['auto', 'transparent', 'opaque'],
    hardMask: true, maskedBillSize: '2K', seed: false,
  },
};

export const GENERATE_MODEL_IDS = Object.keys(MODEL_OPTIONS) as GenerateModelId[];
/** Today's default when nothing is known about the key (H2: "unknown → today's default"). */
export const FALLBACK_MODEL: GenerateModelId = 'nb2';

/** Plain words for option values (sentence chips + select labels). */
export const THINKING_LABELS: Record<ModelThinking, string> = {
  minimal: 'Quick (no extra thinking)', medium: 'Think more', high: 'Think hard (slowest)',
};
export const BACKGROUND_LABELS: Record<ModelBackground, string> = {
  auto: 'As the model sees fit', transparent: 'Transparent (PNG)', opaque: 'Solid',
};
export const SIZE_LABELS: Record<string, string> = { '1K': '1K · fast', '2K': '2K', '4K': '4K · slow', '8K': '8K · slowest' };
export const RATIO_HINTS: Record<string, string> = { '1:4': 'tall strip', '4:1': 'wide strip', '1:8': 'very tall strip', '8:1': 'very wide strip' };

export const isGenerateModel = (v: unknown): v is GenerateModelId => typeof v === 'string' && v in MODEL_OPTIONS;
/** The card's model (stored param, else the fallback). */
export const modelIdOf = (params: Record<string, unknown> | undefined): GenerateModelId =>
  (isGenerateModel(params?.model) ? params!.model : FALLBACK_MODEL) as GenerateModelId;
export const modelOptionsOf = (id: unknown): ModelOptionSet => MODEL_OPTIONS[isGenerateModel(id) ? id : FALLBACK_MODEL];
/** Generate model whose API id is `apiModel` (models/ prefix tolerated). */
export const modelByApiId = (apiModel: string): ModelOptionSet | undefined =>
  Object.values(MODEL_OPTIONS).find((m) => m.apiModel === apiModel.replace(/^models\//, ''));

const ratioOf = (r: string): number | null => {
  const m = /^\s*(\d+(?:\.\d+)?)\s*[:x×/]\s*(\d+(?:\.\d+)?)\s*$/i.exec(r);
  return m && Number(m[1]) > 0 && Number(m[2]) > 0 ? Number(m[1]) / Number(m[2]) : null;
};

/**
 * A stored shape → the closest one this model accepts (log distance). Exact matches pass; "source"/"" → undefined
 * (send nothing: the model keeps the picture's shape, or makes a square). `changed` = the stored value was not
 * accepted as-is (the plan warns, never sends a shape the model refuses).
 */
export function ratioFor(model: GenerateModelId, stored: unknown): { ratio?: string; changed: boolean } {
  if (typeof stored !== 'string' || !stored.trim() || stored === 'source') return { changed: false };
  const ratios = MODEL_OPTIONS[model].ratios;
  const s = stored.trim();
  if (ratios.includes(s)) return { ratio: s, changed: false };
  const target = ratioOf(s);
  if (target === null) return { changed: false };
  let best = ratios[0];
  let bestD = Infinity;
  for (const r of ratios) {
    const d = Math.abs(Math.log(ratioOf(r)!) - Math.log(target));
    if (d < bestD) { bestD = d; best = r; }
  }
  return { ratio: best, changed: true };
}

/** A stored size → the nearest size this model accepts (8K on NB2 → 4K). Unknown → 1K. */
export function sizeFor(model: GenerateModelId, stored: unknown): { size: string; changed: boolean } {
  const sizes = MODEL_OPTIONS[model].sizes;
  const s = typeof stored === 'string' ? stored.trim().toUpperCase() : typeof stored === 'number' ? (stored >= 8192 ? '8K' : stored >= 4096 ? '4K' : stored >= 2048 ? '2K' : '1K') : '';
  if (sizes.includes(s)) return { size: s, changed: false };
  if (!s) return { size: sizes[0], changed: false };
  const order = ['1K', '2K', '4K', '8K'];
  const want = order.indexOf(s);
  if (want < 0) return { size: sizes[0], changed: false };
  const fit = [...sizes].reverse().find((x) => order.indexOf(x) <= want) ?? sizes[0];
  return { size: fit, changed: true };
}

/** NB3 thinking level actually sent (unset / unknown / non-NB3 → the model's first level, or undefined). */
export function thinkingFor(model: GenerateModelId, stored: unknown): ModelThinking | undefined {
  const levels = MODEL_OPTIONS[model].thinking;
  if (!levels) return undefined;
  return levels.includes(stored as ModelThinking) ? stored as ModelThinking : levels[0];
}

/** NB3 background actually sent (unset / unknown / non-NB3 → the default). */
export function backgroundFor(model: GenerateModelId, stored: unknown): ModelBackground | undefined {
  const choices = MODEL_OPTIONS[model].background;
  if (!choices) return undefined;
  return choices.includes(stored as ModelBackground) ? stored as ModelBackground : choices[0];
}

/** `{value,label}` lists for a model's fields (PANEL filters the select options with these). */
export const ratioOptionsFor = (model: GenerateModelId) =>
  MODEL_OPTIONS[model].ratios.map((r) => ({ value: r, label: RATIO_HINTS[r] ? `${r} · ${RATIO_HINTS[r]}` : r }));
export const sizeOptionsFor = (model: GenerateModelId) =>
  MODEL_OPTIONS[model].sizes.map((s) => ({ value: s, label: SIZE_LABELS[s] ?? s }));
/** True when the param is a choice of THIS model (thinking/background are NB3 only). */
export function modelTakes(model: GenerateModelId, param: 'thinking' | 'background' | 'aspectRatio' | 'imageSize'): boolean {
  const m = MODEL_OPTIONS[model];
  if (param === 'thinking') return !!m.thinking;
  if (param === 'background') return !!m.background;
  return true;
}
