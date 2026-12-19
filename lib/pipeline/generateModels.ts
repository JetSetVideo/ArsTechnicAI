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

// ── R17 FIX MONEY M1 — a refused option is not a missing model ─────────────────────────────────────────────────────

/** Options Google may refuse with a 400 that names them (field words in its message). */
export type RefusableOption = 'thinking' | 'grounding' | 'safety' | 'background' | 'imageSize' | 'aspectRatio';
/** What the request carried (stored values or request values, any spelling). */
export type SentOptions = Partial<Record<RefusableOption, unknown>>;

/** Field words Google uses for each option (snake or camel case, as in its 400 messages). */
const OPTION_RE: [RefusableOption, RegExp][] = [
  ['thinking', /thinking/i],
  ['grounding', /google_?search|image_?search|web_?search|search_?types|grounding|\btools?\b|retrieval/i],
  ['safety', /safety|harm_?(category|block)|\bthreshold\b/i],
  ['background', /background/i],
  ['imageSize', /image_?size/i],
  ['aspectRatio', /aspect_?ratio/i],
];
/** A message that says the MODEL is missing (never an option refusal). */
const MODEL_MISSING_RE = /\bmodels\/[\w.\-]+|not supported for (generatecontent|interactions)|\bmodel\b[^.]*\bnot (found|available)\b|\bis not found\b/i;

/** A value the request really carried (grounding 'off' and safety 'default' are what an empty request means). */
const sentValue = (v: unknown, option?: RefusableOption): boolean => v !== undefined && v !== null && v !== ''
  && !(option === 'grounding' && v === 'off') && v !== 'default' && !(option === 'background' && v === 'auto');

/**
 * The option a 400 answer refused, or null. Only a 400 (Google's "bad request") can be an option refusal; a message
 * that names a missing model never is. Among the options the message names, the ones the request really carried win.
 */
export function refusedOptionOf(status: number, message: string, sent: SentOptions = {}): RefusableOption | null {
  if (status !== 400 || !message || MODEL_MISSING_RE.test(message)) return null;
  const named = OPTION_RE.filter(([, re]) => re.test(message)).map(([o]) => o);
  if (!named.length) return null;
  return named.find((o) => sentValue(sent[o], o)) ?? named[0];
}

/** True when a 400 message says the model itself is missing / not served (then a fallback may be tried). */
export const isModelMissingMessage = (message: string): boolean => MODEL_MISSING_RE.test(message);

/** The R17 options a request carried beyond R16's (a generic 400 with any of them is the request's fault, M1). */
export function sentExtras(sent: SentOptions): RefusableOption[] {
  return (['thinking', 'grounding', 'safety', 'background'] as const).filter((o) => sentValue(sent[o], o));
}

/** Field label as the panel shows it (lib/pipeline/nodes/generate.ts). */
export const OPTION_FIELD_LABELS: Record<RefusableOption, string> = {
  thinking: 'Thinking', grounding: 'Search Google', safety: 'Safety filter', background: 'Background', imageSize: 'Size', aspectRatio: 'Shape',
};

const lowerOf = (v: unknown) => (typeof v === 'string' ? v.toLowerCase() : v);
/** Plain words for one option value ("Think hard (slowest)", "Search the web and Google Images"). */
export function optionValueLabel(option: RefusableOption, value: unknown): string {
  const v = lowerOf(value);
  if (option === 'thinking') return THINKING_LABELS[v as ModelThinking] ?? String(value);
  if (option === 'grounding') return GROUNDING_LABELS[v as ModelGrounding] ?? String(value);
  if (option === 'safety') {
    const id = (Object.keys(SAFETY_THRESHOLDS) as (keyof typeof SAFETY_THRESHOLDS)[]).find((k) => k === v || SAFETY_THRESHOLDS[k] === v);
    return SAFETY_LABELS[(id ?? v) as ModelSafety] ?? String(value);
  }
  if (option === 'background') return BACKGROUND_LABELS[v as ModelBackground] ?? String(value);
  if (option === 'imageSize') return SIZE_LABELS[String(value).toUpperCase()] ?? String(value);
  return String(value);
}

/** The value that resets a refused option (what an empty request means) + its words. */
export function optionResetOf(option: RefusableOption, model: GenerateModelId): { value: string; label: string } {
  const m = MODEL_OPTIONS[model];
  if (option === 'thinking') { const t = m.thinkingUnset ?? 'minimal'; return { value: t, label: THINKING_LABELS[t] }; }
  if (option === 'grounding') return { value: 'off', label: GROUNDING_LABELS.off };
  if (option === 'safety') return { value: 'default', label: SAFETY_LABELS.default };
  if (option === 'background') return { value: 'auto', label: BACKGROUND_LABELS.auto };
  if (option === 'imageSize') return { value: m.defaultSize, label: SIZE_LABELS[m.defaultSize] ?? m.defaultSize };
  return { value: 'source', label: 'Same as the picture' };
}

/** Marker words every option-refusal sentence carries (`optionRefusalOf` reads a stored card error back). */
const REFUSED_WORDS = 'refused the option';
const REFUSED_SETTINGS = 'refused the settings';

/**
 * M1: ONE sentence for the card — which option the model refused, and the fix (reset that option). When Google names
 * no option but R17 options were sent, every sent option is listed.
 */
export function optionRefusalSentence(model: GenerateModelId, option: RefusableOption | null, sent: SentOptions = {}): string {
  const short = MODEL_OPTIONS[model].short;
  if (option) {
    const field = OPTION_FIELD_LABELS[option];
    const value = sent[option];
    const reset = optionResetOf(option, model);
    return `${short} ${REFUSED_WORDS} ${field}${sentValue(value, option) ? ` “${optionValueLabel(option, value)}”` : ''} — set ${field} back to “${reset.label}” and run again; nothing was made or paid.`;
  }
  const extras = sentExtras(sent);
  const list = extras.map((o) => `${OPTION_FIELD_LABELS[o]} “${optionValueLabel(o, sent[o])}”`).join(', ');
  return `${short} ${REFUSED_SETTINGS} ${list} — set ${extras.length === 1 ? 'it' : 'them'} back to the default and run again; nothing was made or paid.`;
}

/** A stored card error → the refused option (null = not an option refusal; 'settings' = several, none named). */
export function optionRefusalOf(error: unknown): { option: RefusableOption | 'settings'; sentence: string } | null {
  if (typeof error !== 'string') return null;
  const line = error.split('\n').find((l) => l.includes(` ${REFUSED_WORDS} `) || l.includes(` ${REFUSED_SETTINGS} `));
  if (!line) return null;
  if (line.includes(` ${REFUSED_SETTINGS} `)) return { option: 'settings', sentence: line };
  const after = line.split(` ${REFUSED_WORDS} `)[1] ?? '';
  const option = (Object.keys(OPTION_FIELD_LABELS) as RefusableOption[]).find((o) => after.startsWith(OPTION_FIELD_LABELS[o]));
  return { option: option ?? 'settings', sentence: line };
}

// ── R17 FIX MONEY M2 — settings survive a model round trip ─────────────────────────────────────────────────────────

/** Per-model memory of the card's own options: `params.__perModel[modelId]` (`__` = out of every key, H6). */
export const PER_MODEL_PARAM = '__perModel';
/** The options a switch may snap (safety, background, prompt… are never touched by a switch). */
export const PER_MODEL_FIELDS = ['aspectRatio', 'imageSize', 'thinking', 'grounding'] as const;
type PerModelField = typeof PER_MODEL_FIELDS[number];
type PerModelMemory = Partial<Record<GenerateModelId, Partial<Record<PerModelField, unknown>>>>;

const THINK_ORDER: readonly ModelThinking[] = ['minimal', 'medium', 'high'];
const FIELD_NAMES: Record<PerModelField, string> = { aspectRatio: 'Shape', imageSize: 'Size', thinking: 'Thinking', grounding: 'Search Google' };

/** Words for a remembered value (undefined = what the empty field means on that model). */
function memoryWords(f: PerModelField, v: unknown, to: GenerateModelId): string {
  if (f === 'aspectRatio') return v === undefined || v === 'source' ? '“Same as the picture”' : String(v);
  if (f === 'imageSize') return String(v ?? MODEL_OPTIONS[to].defaultSize);
  if (f === 'thinking') { const t = thinkingFor(to, v); return t ? `“${THINKING_LABELS[t]}”` : '“not sent”'; }
  return `“${GROUNDING_LABELS[groundingFor(to, v).grounding]}”`;
}

export interface ModelSwitchPatch {
  /** Params to write in ONE store write (model + options + the memory). */
  patch: Record<string, unknown>;
  /** One per option that had to snap, or that came back from memory (plain words). */
  notices: string[];
  /** True when the card's own options for `to` came back from memory (a round trip). */
  restored: boolean;
}

/**
 * M2: switch a Generate card's options from its model to `to`. The options the card has NOW are remembered for the
 * model it leaves (`params.__perModel[from]`); when the card was on `to` before, ITS options come back exactly — a
 * round trip A → B → A restores the same call, so the same item keys (0 calls) — and each one that differs from what
 * the card shows now is announced ("Size back to 8K (Nano Banana 3's own setting)"). A first visit snaps what `to`
 * refuses to the nearest value it takes, each with a notice (L2). Pure.
 */
export function modelSwitchPatch(params: Record<string, unknown>, to: GenerateModelId): ModelSwitchPatch {
  const from = modelIdOf(params);
  const next = MODEL_OPTIONS[to];
  const stored = params[PER_MODEL_PARAM] && typeof params[PER_MODEL_PARAM] === 'object' ? params[PER_MODEL_PARAM] as PerModelMemory : {};
  const own: Partial<Record<PerModelField, unknown>> = {};
  for (const f of PER_MODEL_FIELDS) if (params[f] !== undefined) own[f] = params[f];
  const memory: PerModelMemory = { ...stored, [from]: own };
  const patch: Record<string, unknown> = { model: to };
  const notices: string[] = [];
  const back = from !== to ? stored[to] : undefined;
  if (back) {
    for (const f of PER_MODEL_FIELDS) {
      const want = back[f];
      if (want === params[f]) continue;
      patch[f] = want;  // undefined = unset on `to` (paramOf / sizeFor / thinkingFor read it as the empty field)
      notices.push(`${FIELD_NAMES[f]} back to ${memoryWords(f, want, to)} (${next.short}'s own setting on this card)`);
    }
    patch[PER_MODEL_PARAM] = memory;
    return { patch, notices, restored: true };
  }
  const r = ratioFor(to, params.aspectRatio);
  if (r.changed && r.ratio) {
    patch.aspectRatio = r.ratio;
    notices.push(`Shape ${params.aspectRatio} → ${r.ratio}${RATIO_HINTS[r.ratio] ? ` (${RATIO_HINTS[r.ratio]})` : ''} — ${next.short} has no ${params.aspectRatio}`);
  }
  if (typeof params.imageSize === 'string' && params.imageSize) {
    const z = sizeFor(to, params.imageSize);
    if (z.changed) { patch.imageSize = z.size; notices.push(`Size ${params.imageSize} → ${z.size} — ${next.short} has no ${params.imageSize}`); }
  }
  const levels = next.thinking;
  if (levels && typeof params.thinking === 'string' && !levels.includes(params.thinking as ModelThinking)) {
    const at = THINK_ORDER.indexOf(params.thinking as ModelThinking);
    const best = at < 0 ? levels[0] : [...levels].sort((a, b) => Math.abs(THINK_ORDER.indexOf(a) - at) - Math.abs(THINK_ORDER.indexOf(b) - at) || THINK_ORDER.indexOf(a) - THINK_ORDER.indexOf(b))[0];
    patch.thinking = best;
    notices.push(`Thinking “${THINKING_LABELS[params.thinking as ModelThinking] ?? params.thinking}” → “${THINKING_LABELS[best]}” — ${next.short} has no such level`);
  }
  if (next.grounding && typeof params.grounding === 'string' && params.grounding !== 'off') {
    const g = groundingFor(to, params.grounding);
    if (g.changed) {
      patch.grounding = g.grounding;
      notices.push(g.grounding === 'off' ? `Search Google turned off — ${next.short} cannot search` : `Search Google → web only — ${next.short} has no image search`);
    }
  }
  if (!next.background && (params.background === 'transparent' || params.background === 'opaque')) {
    notices.push(`${next.short} has no background choice — “${BACKGROUND_LABELS[params.background]}” is not sent`);
  }
  patch[PER_MODEL_PARAM] = memory;
  return { patch, notices, restored: false };
}

// ── R18 lane MODEL (N3 / RS-4) — the model chip on the Resize card: Extend only ────────────────────────────────────
//
// Extend = an image EDIT with a bigger frame (docs/r18-resize/IDEAS.md §1, GOOGLE-OPTIONS §2): every model in
// MODEL_OPTIONS edits pictures, so every one can Extend; only Nano Banana 3 keeps the original pixel-exact (hard
// mask), the others paste the original back and blend the seam. Fit / Zoom / Scale run locally (sharp) — no model.
//
// Storage: a Resize card keeps the Google API id in `params.model` (lib/expand/prompt.ts EXPAND_MODELS values), so old
// cards keep their stored model and their run keys; this table reads both spellings (API id or Generate id).
// Per-model memory reuses `__perModel` (out of every key) for `outputSize` / `originalPixels` only.

export type ResizeMode = 'extend' | 'fit' | 'zoom' | 'scale';
export const RESIZE_MODE_WORDS: Record<ResizeMode, string> = { extend: 'Extend', fit: 'Fit', zoom: 'Zoom', scale: 'Scale' };
/** Menu order for Resize: Google's recommendation first (= NEW_CARD_ORDER — NB3 is also the only pixel-exact one). */
export const RESIZE_MODEL_ORDER: readonly GenerateModelId[] = NEW_CARD_ORDER;
/** N3: the model of a NEW Extend (hard mask keeps the original pixels exact; cheapest per 2K Extend [PR]). */
export const RESIZE_DEFAULT_MODEL: GenerateModelId = 'nb3';
/** The 4 strip shapes only some models take (Pro / NB 2.5 have 10 shapes). */
const STRIPS = STRIP_RATIOS as readonly string[];

/**
 * The card's mode. `explicit` = the PLAN lane's `resizeMode(params)` (lib/expand/plan.ts; it also knows legacy cards =
 * Extend) — pass it when you have it; without it: `params.mode`, else `fit` (extend/zoom/scale as stored, crop/fit → Fit).
 */
export function resizeModeOf(params: Record<string, unknown> | undefined, explicit?: unknown): ResizeMode {
  const ok = (v: unknown): v is ResizeMode => v === 'extend' || v === 'fit' || v === 'zoom' || v === 'scale';
  if (ok(explicit)) return explicit;
  if (ok(params?.mode)) return params!.mode as ResizeMode;
  const fit = params?.fit ?? 'extend';
  if (ok(fit)) return fit;  // R18 PLAN stores zoom / scale in `fit` (lib/expand/plan.ts modePatch)
  return 'fit';             // crop (cut) / fit (bands) = Fit
}

/**
 * Stored Resize model → Generate model id. API id ('gemini-3-pro-image'), `models/` prefix or a Generate id ('nb3')
 * all read; unset → `unset` (the caller passes the node def's default, so an old card names what it really runs).
 */
export function resizeModelOf(params: Record<string, unknown> | undefined, unset: unknown = RESIZE_DEFAULT_MODEL): GenerateModelId {
  const read = (v: unknown): GenerateModelId | undefined =>
    isGenerateModel(v) ? v : typeof v === 'string' && v.trim() ? modelByApiId(v.trim())?.id : undefined;
  return read(params?.model) ?? read(unset) ?? RESIZE_DEFAULT_MODEL;
}

/** The value a Resize card stores for a model (its API id — what EXPAND_MODELS stored, what the server sends). */
export const resizeModelValue = (id: GenerateModelId): string => MODEL_OPTIONS[id].apiModel;

/** One plain line: how this model extends ("keeps your picture pixel-exact" vs paste-back). */
export function resizeExtendWords(id: GenerateModelId): string {
  return MODEL_OPTIONS[id].hardMask
    ? 'adds the new area · keeps your picture pixel-exact (mask)'
    : 'adds the new area · your picture is pasted back and the seam blended';
}

/**
 * Why model `id` cannot be picked on this Resize card (plain sentence), or undefined.
 *   • free modes: "Fit needs no model" (every row) — nothing is sent;
 *   • a 1K-only model (Lite, NB 2.5) under a 2K/4K/8K output (never snapped: the output size is the user's);
 *   • a strip shape (1:4 4:1 1:8 8:1) on a model with 10 shapes.
 */
export function resizeModelBlock(params: Record<string, unknown> | undefined, id: GenerateModelId, mode: ResizeMode = resizeModeOf(params)): string | undefined {
  if (mode !== 'extend') return `${RESIZE_MODE_WORDS[mode]} needs no model — it runs on this computer, free.`;
  const m = MODEL_OPTIONS[id];
  const size = typeof params?.outputSize === 'string' ? params.outputSize : '';
  if (m.sizes.length === 1 && (size === '2K' || size === '4K' || size === '8K')) {
    return `Makes ${m.sizes[0]} pictures only — set Output size to 1K to use it.`;
  }
  const ratio = typeof params?.ratio === 'string' ? params.ratio : '';
  if (STRIPS.includes(ratio) && !(m.ratios as readonly string[]).includes(ratio)) {
    return `Has no ${ratio} shape — choose another shape to use it.`;
  }
  return undefined;
}

/** The Resize options a model switch remembers per model (never the frame, words or save settings). */
export const RESIZE_PER_MODEL_FIELDS = ['outputSize', 'originalPixels'] as const;
type ResizeField = typeof RESIZE_PER_MODEL_FIELDS[number];
const RESIZE_FIELD_NAMES: Record<ResizeField, string> = { outputSize: 'Output size', originalPixels: 'Original pixels' };

/**
 * N3: switch a Resize card's model to `to`. ONE patch: `model` (API id) + the card's own `outputSize`/`originalPixels`
 * for `to` when it was there before (round trip A → B → A restores them, each announced) + `__perModel`. Nothing is
 * snapped (blocked rows cannot be picked). `unset` = the node def default (what an unset card runs). Pure.
 */
export function resizeModelSwitchPatch(params: Record<string, unknown>, to: GenerateModelId, unset?: unknown): ModelSwitchPatch {
  const from = resizeModelOf(params, unset);
  const stored = params[PER_MODEL_PARAM] && typeof params[PER_MODEL_PARAM] === 'object' ? params[PER_MODEL_PARAM] as Record<string, Record<string, unknown>> : {};
  const own: Record<string, unknown> = {};
  for (const f of RESIZE_PER_MODEL_FIELDS) if (params[f] !== undefined) own[f] = params[f];
  const patch: Record<string, unknown> = { model: resizeModelValue(to), [PER_MODEL_PARAM]: { ...stored, [from]: own } };
  const notices: string[] = [];
  const back = from !== to ? stored[to] : undefined;
  if (back) {
    for (const f of RESIZE_PER_MODEL_FIELDS) {
      if (back[f] === params[f]) continue;
      patch[f] = back[f];
      notices.push(`${RESIZE_FIELD_NAMES[f]} back to ${back[f] === undefined ? 'the default' : String(back[f])} (${MODEL_OPTIONS[to].short}'s own setting on this card)`);
    }
  }
  return { patch, notices, restored: !!back };
}

/** History label + patch for the chip (one `retypeNode` write). null = same model / unknown id / blocked. */
export function resizeModelSwitch(
  node: { title?: string; params?: Record<string, unknown> }, to: string, opts: { unset?: unknown; mode?: unknown } = {},
): { patch: Record<string, unknown>; notices: string[]; label: string; short: string } | null {
  const params = node.params ?? {};
  const id = isGenerateModel(to) ? to : modelByApiId(to)?.id;
  if (!id) return null;
  if (resizeModelOf(params, opts.unset) === id && params.model !== undefined) return null;
  if (resizeModelBlock(params, id, resizeModeOf(params, opts.mode))) return null;
  const { patch, notices } = resizeModelSwitchPatch(params, id, opts.unset);
  const short = MODEL_OPTIONS[id].short;
  return { patch, notices, label: `Switched ${node.title || 'Resize'} to ${short}`, short };
}

/** The structural part of a model-menu row this lane rewrites (runState.ts `ModelMenuRow` fits it). */
export interface ResizeMenuRowLike {
  apiModel: string; id?: string; current: boolean; enabled: boolean; reason?: string; does: string; special: string[];
}

/**
 * Turn Generate's model-menu rows (key notes, served-first order, prices — built for the SAME model ids) into the
 * Resize menu: only rows Resize can send (in MODEL_OPTIONS), the card's model checked, Extend words, and each block
 * reason (free mode / 1K-only / no strip shape). A key refusal reason is kept. Pure; order kept.
 */
export function resizeMenuRows<R extends ResizeMenuRowLike>(rows: readonly R[], params: Record<string, unknown> | undefined, opts: { unset?: unknown; mode?: unknown } = {}): R[] {
  const mode = resizeModeOf(params, opts.mode);
  const current = MODEL_OPTIONS[resizeModelOf(params, opts.unset)].apiModel;
  return rows.filter((r) => !!modelByApiId(r.apiModel)).map((r) => {
    const id = modelByApiId(r.apiModel)!.id;
    const isCurrent = r.apiModel === current;
    const block = resizeModelBlock(params, id, mode);
    const keyReason = r.enabled || r.current ? undefined : r.reason;
    const reason = block ?? keyReason;
    const m = MODEL_OPTIONS[id];
    // ("pixel-exact" is already in `does` — never twice on one row)
    const special = [
      ...(m.status === 'recommended' ? ['Google recommends it'] : m.status === 'legacy' ? ['legacy'] : m.status === 'previous' ? ['previous generation'] : []),
    ];
    const { reason: _drop, ...rest } = r; void _drop;
    return {
      ...rest, id, current: isCurrent,
      // In a free mode even the checked row is off (it is what Extend WOULD use); else the current row always picks.
      enabled: mode === 'extend' ? isCurrent || !reason : false,
      ...(reason ? { reason } : {}),
      does: resizeExtendWords(id), special,
    } as R;
  });
}

/** One line over the Resize menu. */
export function resizeMenuNote(mode: ResizeMode, keyNote: string): string {
  if (mode !== 'extend') return `${RESIZE_MODE_WORDS[mode]} needs no model — nothing is sent, it costs $0. Only Extend uses a model.`;
  return `Only Extend uses a model. ${keyNote}`;
}
