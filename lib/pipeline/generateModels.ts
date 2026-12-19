// ─────────────────────────────────────────────────────────────────────────────
// R16 lane MODEL (GN-9, H1, H5) + R17 lane OPTIONS (GX-9, GX-6) — every option each Generate picture model REALLY
// accepts, as data.
//
// Value-free on purpose: no catalog / store / pricing import, so node defs (lib/pipeline/nodes/*), the catalog, the
// plan, the panel and the card can all read it without import cycles.
// SOURCE OF TRUTH: docs/r17-generate-node/GOOGLE-OPTIONS.md (Google docs read 2026-12-19). Tags in comments below:
//   [IG] image-generation guide · [IGgc] same guide, generateContent variant · [PR] pricing page ·
//   [M-NB3] [M-21] [M-NB2] [M-LITE] [M-PRO] [M-25] model cards · [REF-GC] generateContent API · [REF-IX] Interactions API.
//
// Rules this table encodes:
//   • Every model Google documents is selectable (GOOGLE-OPTIONS §1, gaps 1): NB3, NB 2.1, NB2, NB2 Lite, Pro, NB 2.5.
//   • Every documented option per model (GOOGLE-OPTIONS §2): shapes, sizes (NB2 512, NB3 8K), thinking levels and
//     Google's default, NB3 background, search grounding (web / image), safety thresholds.
//   • Do-not-add list (GOOGLE-OPTIONS §5.12): no seed (Google documents no seed effect on pictures), no temperature,
//     no max_output_tokens, no image-count field, 8K only on NB3, background only on NB3.
//   • L11 (no re-pay): an UNSET stored option means what R16 sent (`thinkingUnset`, LEGACY_MODEL); a new card stores
//     the R17 defaults (L6) explicitly, so no existing card's batch/item key changes.
// ─────────────────────────────────────────────────────────────────────────────

export type GenerateModelId = 'nb3' | 'nb21' | 'nb2' | 'lite' | 'pro' | 'nb25';
export type ModelThinking = 'minimal' | 'medium' | 'high';
export type ModelBackground = 'auto' | 'transparent' | 'opaque';
/** Google Search grounding [IG][REF-IX]: off · web search · web + image search. */
export type ModelGrounding = 'off' | 'web' | 'web-image';
/** One threshold for the four harm categories [REF-IX][REF-GC]; `default` = nothing sent (Google's default). */
export type ModelSafety = 'default' | 'low' | 'medium' | 'high' | 'off';
export type ModelSize = '512' | '1K' | '2K' | '4K' | '8K';

export interface ModelOptionSet {
  id: GenerateModelId;
  /** API model id sent to Google. */
  apiModel: string;
  /** Short name for chips/subtitles ("Nano Banana 3"). */
  short: string;
  /** Model select label: name + what it is good at, in plain words. */
  label: string;
  /** One plain line for the model menu (what it does, limits, specials). */
  does: string;
  /** Google's own status for it [IG]: recommended for new projects / current / previous generation / legacy. */
  status: 'recommended' | 'current' | 'previous' | 'legacy';
  /** Which route runs it: NB3 = Interactions (/api/nb3/run), every other one = generateContent (/api/pipeline/generate). */
  route: 'generate' | 'nb3';
  /** It makes a picture from words alone (no picture wired). */
  makesFromWords: boolean;
  /** It edits a wired picture (Subject / Picture + notes) — keeps the rest. */
  editsPictures: boolean;
  /** Pictures one request may carry (all roles together) — the cap the plan applies. */
  maxPictures: number;
  /** Documented reference limits, in people / objects / style words [IG]. `note` = how Google words it. */
  refs: { objects?: number; characters?: number; style?: number; note: string };
  /** Shapes (`aspect_ratio`) the model accepts, in display order. */
  ratios: readonly string[];
  /** Output sizes the model accepts, small → large. */
  sizes: readonly ModelSize[];
  /** Google's default size (sent when nothing is stored). */
  defaultSize: ModelSize;
  /** The request carries `imageSize` (false: the model has one fixed size and documents no size field). */
  sendsSize: boolean;
  /** Thinking levels the model takes (undefined = not configurable). */
  thinking?: readonly ModelThinking[];
  /** Google's documented default level [IG thinking table] — what a NEW card stores (L6). */
  thinkingDefault?: ModelThinking;
  /**
   * What an UNSET (or refused) stored level means = the level that goes out when the call carries none. NB3: 'minimal'
   * (R16 always sent it — item keys depend on it); the others: Google's default (nothing is sent).
   */
  thinkingUnset?: ModelThinking;
  /** Background choices (NB3 only). First = default (nothing sent). */
  background?: readonly ModelBackground[];
  /** Search grounding choices ('off' first); a single ['off'] = not supported. */
  grounding: readonly ModelGrounding[];
  /** Change regions can be sent as a hard mask (outside kept pixel for pixel). */
  hardMask: boolean;
  /** Hard-masked results come back (and bill) at this size even when 4K/8K is asked — OBSERVED in a live run, not documented. */
  maskedBillSize?: ModelSize;
  /** Output picture tokens per size [PR] + model cards (price = tokens × the model's image-output rate). */
  outTokens: Partial<Record<ModelSize, number>>;
  /** Input tokens per attached picture (Pro documents 560 [M-PRO]; the others 1,120 = the repo's estimate). */
  inputImageTokens: number;
  /** Seed: Google documents no seed effect on pictures — never sent (kept `false` so tests and the panel can assert it). */
  seed: false;
}

/** Ratios every Gemini image model takes [IG tables] (Pro and NB 2.5 stop here). */
const BASE_RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'] as const;
/** The 4 strips NB3, NB 2.1, NB2 and NB2 Lite add [IG tables][M-NB2][M-LITE][REF-GC] (R16 wrongly said NB3 only). */
export const STRIP_RATIOS = ['1:4', '4:1', '1:8', '8:1'] as const;
const ALL_RATIOS = [...BASE_RATIOS, ...STRIP_RATIOS] as const;
const ALL_LEVELS: readonly ModelThinking[] = ['minimal', 'medium', 'high'];
const MIN_HIGH: readonly ModelThinking[] = ['minimal', 'high'];
const NO_GROUNDING: readonly ModelGrounding[] = ['off'];
const WEB_IMAGE: readonly ModelGrounding[] = ['off', 'web', 'web-image'];
/** NB3 / NB 2.1 output tokens [PR][M-NB3]; NB 2.1 4K: [PR] 3,780 vs [IG] 2,520 — Google contradicts itself (bill from usage). */
const NB3_TOKENS = { '1K': 1120, '2K': 1680, '4K': 3780, '8K': 11340 } as const;
/** NB3/2.1/NB2: "14 total: ≤10 objects (high fidelity) + ≤4 characters" [IG]. */
const REFS_14 = { objects: 10, characters: 4, note: 'up to 14 pictures: 10 objects + 4 people' };

// Key order = menu order (Google's recommendation first) and the tie-break of `servedImageModels`.
export const MODEL_OPTIONS: Record<GenerateModelId, ModelOptionSet> = {
  nb3: {
    id: 'nb3', apiModel: 'gemini-nano-banana-3', short: 'Nano Banana 3', route: 'nb3', status: 'recommended',
    label: 'Nano Banana 3 · words or pictures → picture, exact edits',
    does: 'Words → picture · edits pictures (exact masked edits) · 10 objects + 4 people · 1K–8K · 14 shapes · transparent background',
    // Subject (edit base) + 12 labelled pictures (ops.ts refs ≤ 12). Docs allow 14 [IG]; 13 is kept until a live test
    // shows the mask does not count (raising it would change which pictures a full card sends → its item keys).
    makesFromWords: true, editsPictures: true, maxPictures: 13, refs: REFS_14,
    ratios: ALL_RATIOS, sizes: ['1K', '2K', '4K', '8K'], defaultSize: '1K', sendsSize: true,  // 8K [M-NB3]; no 512 [IG]
    thinking: ALL_LEVELS, thinkingDefault: 'medium', thinkingUnset: 'minimal',                   // [IG thinking table]
    background: ['auto', 'transparent', 'opaque'], grounding: WEB_IMAGE,                         // [IG][M-NB3][REF-IX]
    hardMask: true, maskedBillSize: '2K', outTokens: NB3_TOKENS, inputImageTokens: 1120, seed: false,
  },
  nb21: {
    id: 'nb21', apiModel: 'gemini-nano-banana-2.1', short: 'Nano Banana 2.1', route: 'generate', status: 'current',
    label: 'Nano Banana 2.1 · words or pictures → picture',
    does: 'Words → picture · edits pictures · 10 objects + 4 people · 1K–4K · 14 shapes',
    makesFromWords: true, editsPictures: true, maxPictures: 14, refs: REFS_14,                  // [IG][M-21]
    ratios: ALL_RATIOS, sizes: ['1K', '2K', '4K'], defaultSize: '1K', sendsSize: true,
    thinking: ALL_LEVELS, thinkingDefault: 'medium', thinkingUnset: 'medium',
    grounding: WEB_IMAGE, hardMask: false,
    outTokens: { '1K': 1120, '2K': 1680, '4K': 3780 }, inputImageTokens: 1120, seed: false,
  },
  nb2: {
    id: 'nb2', apiModel: 'gemini-3.1-flash-image', short: 'Nano Banana 2', route: 'generate', status: 'previous',
    label: 'Nano Banana 2 · words or pictures → picture',
    does: 'Words → picture · edits pictures · 10 objects + 4 people · 512–4K · 14 shapes',
    makesFromWords: true, editsPictures: true, maxPictures: 14, refs: REFS_14,                  // [IG][M-NB2]
    ratios: ALL_RATIOS, sizes: ['512', '1K', '2K', '4K'], defaultSize: '1K', sendsSize: true,  // 512 [IG][M-NB2][REF-GC]
    thinking: MIN_HIGH, thinkingDefault: 'minimal', thinkingUnset: 'minimal',                   // minimal (default) / high [IG]
    grounding: WEB_IMAGE, hardMask: false,
    // [PR][M-NB2]: 512 = 747, 1K = 1,120, 2K = 1,680, 4K = 2,520 tokens (R16 priced 4K with NB3's 3,780: +50 %).
    outTokens: { '512': 747, '1K': 1120, '2K': 1680, '4K': 2520 }, inputImageTokens: 1120, seed: false,
  },
  lite: {
    id: 'lite', apiModel: 'gemini-3.1-flash-lite-image', short: 'Nano Banana 2 Lite', route: 'generate', status: 'current',
    label: 'Nano Banana 2 Lite · fastest, cheapest',
    does: 'Words → picture · edits pictures (few references) · 1K only · 14 shapes · no search',
    // [M-LITE]: "not optimized for multiple reference inputs" — no number documented; 3 = the repo's cap (lib/bible refCap).
    makesFromWords: true, editsPictures: true, maxPictures: 3, refs: { note: 'few pictures (Google: not made for many references)' },
    ratios: ALL_RATIOS, sizes: ['1K'], defaultSize: '1K', sendsSize: true,
    thinking: MIN_HIGH, thinkingDefault: 'minimal', thinkingUnset: 'minimal',
    grounding: NO_GROUNDING, hardMask: false,                                                   // grounding not supported [IG][M-LITE]
    outTokens: { '1K': 1120 }, inputImageTokens: 1120, seed: false,
  },
  pro: {
    id: 'pro', apiModel: 'gemini-3-pro-image', short: 'Nano Banana Pro', route: 'generate', status: 'current',
    label: 'Nano Banana Pro · best text in pictures, slowest',
    does: 'Words → picture · edits pictures · 6 objects + 5 people + 3 styles · 1K–4K · 10 shapes · web search',
    makesFromWords: true, editsPictures: true, maxPictures: 14,
    refs: { objects: 6, characters: 5, style: 3, note: 'up to 14 pictures: 6 objects + 5 people + 3 styles' },  // [IG]
    ratios: BASE_RATIOS, sizes: ['1K', '2K', '4K'], defaultSize: '1K', sendsSize: true,        // 10 shapes [IG table]
    // Thinking: always on, not configurable [IG] → no field.
    grounding: ['off', 'web'], hardMask: false,                                                 // web search only [M-PRO]
    outTokens: { '1K': 1120, '2K': 1120, '4K': 2000 }, inputImageTokens: 560, seed: false,     // [M-PRO]
  },
  nb25: {
    id: 'nb25', apiModel: 'gemini-2.5-flash-image', short: 'Nano Banana (2.5)', route: 'generate', status: 'legacy',
    label: 'Nano Banana (2.5) · legacy',
    does: 'Words → picture · edits pictures · best with 3 pictures · one size · 10 shapes · legacy',
    makesFromWords: true, editsPictures: true, maxPictures: 3, refs: { note: 'works best with up to 3 pictures' },  // [IG]
    // One 1024-class size (1,290 tokens) [IG table][M-25]: no size field is sent.
    ratios: BASE_RATIOS, sizes: ['1K'], defaultSize: '1K', sendsSize: false,
    grounding: NO_GROUNDING, hardMask: false,
    outTokens: { '1K': 1290 }, inputImageTokens: 1120, seed: false,
  },
};

export const GENERATE_MODEL_IDS = Object.keys(MODEL_OPTIONS) as GenerateModelId[];
/**
 * Model of a NEW card when nothing is known about the key (L6: NB3 — Google's recommendation [IG] "Use Nano Banana 3
 * for new projects", and cheaper per picture than NB2 [PR]).
 */
export const FALLBACK_MODEL: GenerateModelId = 'nb3';
/**
 * What a card whose `params.model` is missing or unknown runs (R16's def default). NEVER change it: it decides the
 * item keys of old cards (L11 — no re-pay).
 */
export const LEGACY_MODEL: GenerateModelId = 'nb2';
/**
 * L6: which served model a NEW card gets — Google's recommendation first, never the price alone (Lite and legacy 2.5
 * are cheaper per call but are not made for references). For lib/ai/keyModels.ts `defaultImageModel` (MODEL lane).
 */
export const NEW_CARD_ORDER: readonly GenerateModelId[] = ['nb3', 'nb21', 'nb2', 'pro', 'lite', 'nb25'];

/** Plain words for option values (sentence chips + select labels). */
export const THINKING_LABELS: Record<ModelThinking, string> = {
  minimal: 'Quick (no extra thinking)', medium: 'Think more', high: 'Think hard (slowest)',
};
export const BACKGROUND_LABELS: Record<ModelBackground, string> = {
  auto: 'As the model sees fit', transparent: 'Transparent (PNG)', opaque: 'Solid',
};
export const GROUNDING_LABELS: Record<ModelGrounding, string> = {
  off: 'Off', web: 'Search the web', 'web-image': 'Search the web and Google Images',
};
export const SAFETY_LABELS: Record<ModelSafety, string> = {
  default: 'Google’s default', low: 'Block more (strict)', medium: 'Block some', high: 'Block only the worst', off: 'Off (Google’s fixed filters stay)',
};
export const SIZE_LABELS: Record<string, string> = { '512': '512 · draft', '1K': '1K · fast', '2K': '2K', '4K': '4K · slow', '8K': '8K · slowest' };
export const RATIO_HINTS: Record<string, string> = { '1:4': 'tall strip', '4:1': 'wide strip', '1:8': 'very tall strip', '8:1': 'very wide strip' };
export const SIZE_ORDER: readonly ModelSize[] = ['512', '1K', '2K', '4K', '8K'];

/**
 * Safety request fields [REF-IX][REF-GC]: the threshold applies to these four harm categories (both APIs list them;
 * Interactions adds `jailbreak`, generateContent `civic_integrity` — not offered).
 */
export const SAFETY_CATEGORIES = ['hate_speech', 'dangerous_content', 'harassment', 'sexually_explicit'] as const;
export const SAFETY_THRESHOLDS: Record<Exclude<ModelSafety, 'default'>, string> = {
  low: 'block_low_and_above', medium: 'block_medium_and_above', high: 'block_only_high', off: 'off',
};
export const SAFETY_VALUES: readonly ModelSafety[] = ['default', 'low', 'medium', 'high', 'off'];

export const isGenerateModel = (v: unknown): v is GenerateModelId => typeof v === 'string' && v in MODEL_OPTIONS;
/** The card's model (stored param, else LEGACY_MODEL — what an unset card always ran). */
export const modelIdOf = (params: Record<string, unknown> | undefined): GenerateModelId =>
  (isGenerateModel(params?.model) ? params!.model : LEGACY_MODEL) as GenerateModelId;
export const modelOptionsOf = (id: unknown): ModelOptionSet => MODEL_OPTIONS[isGenerateModel(id) ? id : LEGACY_MODEL];
/** Generate model whose API id is `apiModel` (models/ prefix tolerated). */
export const modelByApiId = (apiModel: string): ModelOptionSet | undefined =>
  Object.values(MODEL_OPTIONS).find((m) => m.apiModel === apiModel.replace(/^models\//, ''));
/** Models that take a param (for `visibleWhen: { param: 'model', in }`). */
export const modelsTaking = (param: 'thinking' | 'background' | 'grounding'): GenerateModelId[] =>
  GENERATE_MODEL_IDS.filter((id) => modelTakes(id, param));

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

/** '0.5K' / '512' / '2k' / 2048 → the size id; unknown → ''. */
function sizeId(stored: unknown): string {
  if (typeof stored === 'number') return stored >= 8192 ? '8K' : stored >= 4096 ? '4K' : stored >= 2048 ? '2K' : stored > 0 ? '1K' : '';
  if (typeof stored !== 'string') return '';
  const s = stored.trim().toUpperCase();
  return s === '0.5K' ? '512' : s;
}

/** A stored size → the nearest size this model accepts (8K on NB2 → 4K, 512 on NB3 → 1K). Unset → the model's default. */
export function sizeFor(model: GenerateModelId, stored: unknown): { size: ModelSize; changed: boolean } {
  const m = MODEL_OPTIONS[model];
  const s = sizeId(stored);
  if ((m.sizes as readonly string[]).includes(s)) return { size: s as ModelSize, changed: false };
  if (!s) return { size: m.defaultSize, changed: false };
  const want = SIZE_ORDER.indexOf(s as ModelSize);
  if (want < 0) return { size: m.defaultSize, changed: false };
  const below = [...m.sizes].reverse().find((x) => SIZE_ORDER.indexOf(x) <= want);
  return { size: below ?? m.sizes[0], changed: true };
}

/**
 * Thinking level that goes out for this model: a level it takes as stored; unset / refused / unknown → `thinkingUnset`
 * (NB3: 'minimal' as R16 sent; others: Google's default). Models without the option → undefined.
 */
export function thinkingFor(model: GenerateModelId, stored: unknown): ModelThinking | undefined {
  const m = MODEL_OPTIONS[model];
  if (!m.thinking) return undefined;
  return m.thinking.includes(stored as ModelThinking) ? stored as ModelThinking : m.thinkingUnset;
}

/** The level to put in the CALL (and request): only when it differs from what an empty call already means. */
export function callThinking(model: GenerateModelId, stored: unknown): ModelThinking | undefined {
  const level = thinkingFor(model, stored);
  return level && level !== MODEL_OPTIONS[model].thinkingUnset ? level : undefined;
}

/** NB3 background actually sent (unset / unknown / non-NB3 → the default). */
export function backgroundFor(model: GenerateModelId, stored: unknown): ModelBackground | undefined {
  const choices = MODEL_OPTIONS[model].background;
  if (!choices) return undefined;
  return choices.includes(stored as ModelBackground) ? stored as ModelBackground : choices[0];
}

/** Search grounding sent: a stored choice the model takes; 'web-image' on a web-only model → 'web' (`changed`). */
export function groundingFor(model: GenerateModelId, stored: unknown): { grounding: ModelGrounding; changed: boolean } {
  const g = MODEL_OPTIONS[model].grounding;
  if (stored === undefined || stored === null || stored === '' || stored === 'off') return { grounding: 'off', changed: false };
  if (g.includes(stored as ModelGrounding)) return { grounding: stored as ModelGrounding, changed: false };
  if (stored === 'web-image' && g.includes('web')) return { grounding: 'web', changed: true };
  return { grounding: 'off', changed: stored === 'web' || stored === 'web-image' };
}

/** Safety threshold sent (unset / unknown → 'default' = nothing sent). Every model takes safety settings [REF-IX][REF-GC]. */
export function safetyFor(stored: unknown): ModelSafety {
  return SAFETY_VALUES.includes(stored as ModelSafety) ? stored as ModelSafety : 'default';
}

/** `{value,label}` lists for a model's fields (PANEL filters the select options / chips with these). */
export const ratioOptionsFor = (model: GenerateModelId) =>
  MODEL_OPTIONS[model].ratios.map((r) => ({ value: r, label: RATIO_HINTS[r] ? `${r} · ${RATIO_HINTS[r]}` : r }));
export const sizeOptionsFor = (model: GenerateModelId) =>
  MODEL_OPTIONS[model].sizes.map((s) => ({ value: s, label: SIZE_LABELS[s] ?? s, isDefault: s === MODEL_OPTIONS[model].defaultSize }));
/** Thinking chips of a model, Google's default marked (L6 "the default marked"). Empty = no field. */
export const thinkingOptionsFor = (model: GenerateModelId) =>
  (MODEL_OPTIONS[model].thinking ?? []).map((t) => ({ value: t, label: THINKING_LABELS[t], isDefault: t === MODEL_OPTIONS[model].thinkingDefault }));
/** Grounding choices of a model ('off' only = hide the field). */
export const groundingOptionsFor = (model: GenerateModelId) =>
  MODEL_OPTIONS[model].grounding.map((g) => ({ value: g, label: GROUNDING_LABELS[g] }));
export const safetyOptions = () => SAFETY_VALUES.map((v) => ({ value: v, label: SAFETY_LABELS[v] }));

/** True when the param is a choice of THIS model. */
export function modelTakes(model: GenerateModelId, param: 'thinking' | 'background' | 'grounding' | 'safety' | 'aspectRatio' | 'imageSize'): boolean {
  const m = MODEL_OPTIONS[model];
  if (param === 'thinking') return !!m.thinking;
  if (param === 'background') return !!m.background;
  if (param === 'grounding') return m.grounding.length > 1;
  if (param === 'imageSize') return m.sizes.length > 1;
  return true;
}

/** "up to 14 pictures: 10 objects + 4 people" — the reference limit line for Inputs / the model menu. */
export const refLimitLine = (model: GenerateModelId): string => MODEL_OPTIONS[model].refs.note;
