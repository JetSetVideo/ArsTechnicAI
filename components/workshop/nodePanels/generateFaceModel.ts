// R16 lane CARD (GN-4, H3): the Generate card face as a runnable sentence — PURE (no React, no store) so vitest pins
// it. The face component (GenerateCardFace.tsx) draws these words; each word names the inspector field it opens.
//
//   Make ‹2 pictures› ‹16:9› ‹2K› with ‹Nano Banana 3›   (image; R17 L2: the model word is the ModelChip)      Write ‹a description› as ‹plain text›   (text)
//   ‹what to make? — wire a Prompt or a picture›          (S4: an empty slot is a question, neutral grey — never red)
//   → ‹Library · Paris_Generate_1.webp›                   (GN-6 / H9, outputLine)
//
//   “A Renault 1910 car in the street of Paris…”  +2 more prompts   (R17 L5: the exact words of run 1, 2 lines)
//
// Status · model live in the header subtitle (R17 L1: never a price on the card).
import { outputLine, type OutputLine, type OutputLinePlan } from '@/lib/files/outputName';
import { MODEL_OPTIONS, optionRefusalOf } from '@/lib/pipeline/generateModels';

/** Inspector fields a face word opens (= `data-gen-param` ids in GeneratePanel, plus the inputs list). */
export type GenerateFaceField =
  | 'variantCount' | 'aspectRatio' | 'imageSize' | 'model' | 'textModel' | 'textPreset' | 'textFormat'
  | 'nameTemplate' | 'saveTo' | 'inputs' | 'prompt';

export interface FaceWord {
  /** Plain words between chips ("Make", "as"). */
  lead?: string;
  text: string;
  field: GenerateFaceField;
  /** S3: a default the user did not set — printed dim, still a button. */
  dim?: boolean;
  /** Accessible name: "Shape: 16:9 — change it". */
  label: string;
}

/** The slice of a GeneratePlan the face reads (structural: MODEL may add fields freely). */
export interface FacePlan extends OutputLinePlan {
  mode: 'image' | 'text';
  modelLabel?: string;
  blockers: string[];
  blockerShort?: string | string[];
  counts: { sets: number; lists: number; count: number; runs: number };
  formula: string;
  items: (NonNullable<OutputLinePlan['items']>[number] & { pictures?: unknown[]; prompt?: string })[];
}

const TEXT_TASK: Record<string, string> = {
  describe: 'a description', label: 'the label text', defects: 'a defects list', alt: 'alt text',
  product: 'product copy', shot: 'a shot description', dialogue: 'dialogue variants', free: 'your instruction',
};

const str = (v: unknown): string => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/**
 * R19 FIX Q9 (ADV-06): what one item of a Subject set is called on the face — “piece” for a Cut card's pieces,
 * else “picture”. `setWord` absent = the plan is not a set (or the caller does not know the source).
 */
export interface FaceContext { setWord?: string }

/** The set source's word: Cut pieces read as pieces, every other set as pictures. Pure. */
export function setWordFor(sourceType: string | undefined): string {
  return sourceType === 'cut' ? 'piece' : 'picture';
}

/**
 * R19 FIX Q9 (ADV-06): “9 pictures — one per piece” when a set feeds Subject (one paid run per item), so the card says
 * what the toolbar prices. Null when nothing is batched over a set.
 */
export function setCountWord(plan: Pick<FacePlan, 'counts'>, setWord = 'picture'): { text: string; label: string } | null {
  const sets = plan.counts?.sets ?? 0;
  if (sets <= 1) return null;
  const runs = Math.max(sets, plan.counts?.runs || sets);
  const per = Math.max(1, Math.round(runs / sets));
  const text = `${plural(runs, 'picture')} — ${per === 1 ? 'one' : per} per ${setWord}`;
  return {
    text,
    label: `How many: ${text} (${plural(sets, setWord)} wired as Subject, one run each) — open the inputs to send them as references in one run instead`,
  };
}

/** The card that sends the Subject set (the set item is each run's first picture), else undefined. Pure. */
export function subjectSetSource(plan: { items?: readonly unknown[] }): string | undefined {
  const it = plan.items?.[0] as { setIndex?: number; pictures?: { nodeId?: string }[] } | undefined;
  return it && it.setIndex !== undefined ? it.pictures?.[0]?.nodeId : undefined;
}

/** Line 1: the verb clause with its option words. */
export function faceSentence(plan: FacePlan, params: Record<string, unknown>, ctx: FaceContext = {}): FaceWord[] {
  const count = Math.max(1, plan.counts?.count || Number(params.variantCount) || 1);
  if (plan.mode === 'text') {
    const preset = str(params.textPreset) || 'describe';
    const task = TEXT_TASK[preset] ?? preset;
    const json = str(params.textFormat) === 'json';
    return [
      { lead: 'Write', text: count > 1 ? `${count} × ${task}` : task, field: 'textPreset', dim: !params.textPreset, label: `Task: ${task}${count > 1 ? `, ${count} each` : ''} — change it` },
      { lead: 'as', text: json ? 'JSON fields' : 'plain text', field: 'textFormat', dim: !params.textFormat, label: `Output: ${json ? 'JSON fields' : 'plain text'} — change it` },
      { lead: 'with', text: faceModelName(plan, params), field: 'textModel', dim: !params.textModel, label: `Model: ${faceModelName(plan, params)} — change it` },
    ];
  }
  const ratio = str(params.aspectRatio) || 'source';
  const hasPicture = (plan.items ?? []).some((it) => (it.pictures?.length ?? 0) > 0);
  // R17 FIX M8 (ADV-10): "Make 4 pictures · as the source shape · 1K · with Nano Banana 3" — the source ratio reads as
  // words, the parts are separated by " · " (no broken grammar), and the batch maths stay in the panel.
  const shape = ratio === 'source' ? (hasPicture ? 'as the source shape' : 'square') : ratio;
  const size = str(params.imageSize) || '1K';
  const model = faceModelName(plan, params);
  const set = setCountWord(plan, ctx.setWord);
  return [
    set
      ? { lead: 'Make', text: set.text, field: 'inputs', label: set.label }
      : { lead: 'Make', text: plural(count, 'picture'), field: 'variantCount', dim: params.variantCount === undefined, label: `How many: ${plural(count, 'picture')} — change it` },
    { lead: '·', text: shape, field: 'aspectRatio', dim: ratio === 'source', label: `Shape: ${ratio === 'source' ? (hasPicture ? 'the same shape as the source picture' : 'square (no source picture yet)') : shape} — change it` },
    { lead: '·', text: size, field: 'imageSize', dim: !params.imageSize, label: `Size: ${size} — change it` },
    // R17 L2: the 4th word = the model (the face draws it as the ModelChip; the menu says what each model does).
    { lead: '· with', text: model, field: 'model', dim: !params.model, label: `Model: ${model} — change it` },
  ];
}

/** "Nano Banana 3" — the plan's model label without its description, else the stored model's short name. */
export function faceModelName(plan: Pick<FacePlan, 'modelLabel'> & { mode?: FacePlan['mode'] }, params: Record<string, unknown>): string {
  const fromPlan = str(plan.modelLabel).split(' · ')[0].trim();
  if (fromPlan) return fromPlan;
  if (plan.mode === 'text') return str(params.textModel) || 'the text model';
  const id = str(params.model) as keyof typeof MODEL_OPTIONS;
  return MODEL_OPTIONS[id]?.short ?? MODEL_OPTIONS.nb2.short;
}

// ── R17 L5 / GX-5: the exact prompt on the card ───────────────────────────────────────────────────────────

export interface FacePrompt {
  /** First ~140 characters of run 1's exact words, cut at a word, "…" when cut. Line breaks become " · ". */
  head: string;
  /** Run 1's full words (what the panel's "What will be sent" shows first). */
  full: string;
  /** Distinct prompts in the batch (lists → several); the face says "+N more prompts". */
  runs: number;
}

/** Characters kept for the card's 2-line prompt head (≈ 2 lines at 384 px; the CSS clamps anyway). */
export const PROMPT_HEAD_CHARS = 140;

/** Cut `text` at a word boundary ≤ max, adding "…" when cut. Pure. */
export function promptHead(text: string, max = PROMPT_HEAD_CHARS): string {
  const flat = text.replace(/\s*\n+\s*/g, ' · ').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max + 1);
  const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.6 ? cut.slice(0, at) : flat.slice(0, max)).replace(/[\s·,;:]+$/, '')}…`;
}

/** The words run 1 sends (exact: expanded tags + wired text), or null when nothing will be sent yet. */
export function facePrompt(plan: Pick<FacePlan, 'items' | 'blockers'>): FacePrompt | null {
  const items = plan.items ?? [];
  const full = str(items[0]?.prompt);
  if (!full.trim()) return null;
  // R19 FIX Q9 (ADV-06): a Subject set is counted by the sentence (“9 pictures — one per piece”); “+N more prompts”
  // counts the prompts of ONE set item (lists), not the per-picture wording of every item.
  const first = (items[0] as { setIndex?: number } | undefined)?.setIndex;
  const same = first === undefined ? items : items.filter((it) => (it as { setIndex?: number }).setIndex === first);
  const runs = new Set(same.map((it) => str(it.prompt))).size;
  return { head: promptHead(full), full, runs };
}

// ── R17 L10 / GX-10: a failed run = one plain sentence + the fixes; raw text only under "Details" ─────────

export interface FaceFailure {
  kind: 'model' | 'key' | 'quota' | 'other';
  /** One plain sentence. */
  text: string;
  /** Fixes, in order (the card shows them as buttons). */
  fixes: { id: 'switch' | 'models' | 'key' | 'retry'; label: string; model?: string }[];
  /** The raw message (Details). */
  details: string;
}

/** The key fix, in the words every failure surface uses (runState `modelFailureFix`). */
export const KEY_FIX_LABEL = 'Check your key in Settings → AI Models';

const KEY_RE = /api[_ ]?key|unauthori[sz]ed|permission[_ ]denied|\b40[13]\b|invalid key|key (?:is )?not valid/i;
const QUOTA_RE = /quota|rate[- ]?limit|resource[_ ]exhausted|\b429\b|too many requests/i;

/**
 * The card's failure line (pure). `modelFailed` = the card's CURRENT model is out of reach (runState `modelBlocked`);
 * `alternative` = the first untried model the key serves (runState `untriedAlternatives`).
 */
export function faceFailure(error: string, ctx: { modelFailed?: boolean; model?: string; alternative?: { id: string; short: string } } = {}): FaceFailure {
  const details = error.trim();
  const model = ctx.model || 'This model';
  if (ctx.modelFailed) {
    // R17 FIX (integrate): ONE fix — a served model to switch to, else the key (never "choose another model").
    const fixes: FaceFailure['fixes'] = ctx.alternative
      ? [{ id: 'switch', label: `Use ${ctx.alternative.short}`, model: ctx.alternative.id }]
      : [{ id: 'key', label: KEY_FIX_LABEL }];
    return { kind: 'model', text: `${model} is not available to your key.`, fixes, details };
  }
  // R17 FIX M1 (money P4): an option the model refused — its own sentence (which option + how to reset it), opens the settings.
  const refusal = optionRefusalOf(details);
  if (refusal) {
    return { kind: 'other', text: refusal.sentence, fixes: [{ id: 'models', label: refusal.option === 'settings' ? 'Open the settings' : 'Open that setting' }], details };
  }
  if (KEY_RE.test(details)) {
    return { kind: 'key', text: 'Google refused the key.', fixes: [{ id: 'key', label: 'Check the key' }], details };
  }
  if (QUOTA_RE.test(details)) {
    return { kind: 'quota', text: 'Google says the key is over its limit for now. Wait a minute, then run again.', fixes: [{ id: 'key', label: 'Check the key' }], details };
  }
  return { kind: 'other', text: 'The last run failed. Nothing was saved for it.', fixes: [{ id: 'retry', label: 'What happened' }], details };
}

export interface FaceStatus {
  /**
   * question = S4 (something to wire / fill, neutral grey); batch = more than one run (formula); waits = R16 FIX K4:
   * not ready only because the cards feeding it have not run yet — they run first (never "set up first").
   */
  kind: 'question' | 'batch' | 'waits';
  text: string;
  title: string;
  field: GenerateFaceField;
}

/** "Waits for Prompt (runs first)" / "Waits for Prompt and Sketch (runs first)" — the toolbar's words (K4). */
export function waitsForText(titles: readonly string[]): string {
  const list = titles.length <= 1 ? (titles[0] ?? '') : `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`;
  return `Waits for ${list} (runs first)`;
}

/**
 * Line 2: what is missing (as a question) or how many runs a batch makes. Null for a plain single run.
 * `waitsFor` = titles of the wired cards that run first (runQuote's `QuoteNode.waitsFor`): a plan blocked only because
 * they have no output yet waits for them instead of asking the user to set something up (R16 FIX K4).
 */
export function faceStatus(plan: FacePlan, waitsFor: readonly string[] = []): FaceStatus | null {
  if (plan.blockers.length && waitsFor.length) {
    const text = waitsForText(waitsFor);
    return { kind: 'waits', text, title: `${text}: Run selection runs ${waitsFor.length === 1 ? 'it' : 'them'} before this card.`, field: 'inputs' };
  }
  if (plan.blockers.length) {
    const short = Array.isArray(plan.blockerShort) ? plan.blockerShort[0] : plan.blockerShort;
    const text = short || plan.blockers[0];
    const more = plan.blockers.length > 1 ? ` (+${plan.blockers.length - 1} more in the inspector)` : '';
    // R16 FIX K4 (ADV-07): the tooltip repeats the same short fix as toolbar + subtitle; long reasons stay in the inspector.
    return { kind: 'question', text: `${text}${more}`, title: `${text}${more}`, field: 'inputs' };
  }
  // R17 FIX M8 (ADV-10): the batch maths ("1 × 1 × 4 = 4 runs") live in the panel only — the sentence already says
  // how many pictures; a formula line on the face was jargon and took the picture's height (ADV-01).
  return null;
}

export interface FaceModel {
  words: FaceWord[];
  status: FaceStatus | null;
  output: OutputLine;
  /** R17 L5: run 1's exact words (null = nothing to send yet). */
  prompt?: FacePrompt | null;
}

export function faceModel(plan: FacePlan, params: Record<string, unknown>, waitsFor: readonly string[] = [], ctx: FaceContext = {}): FaceModel {
  return { words: faceSentence(plan, params, ctx), status: faceStatus(plan, waitsFor), output: outputLine(plan, params), prompt: facePrompt(plan) };
}

// ── Word → field request (PANEL listens; DOM fallback in the face) ─────────────────────────────────────────

export interface FieldRequest { nodeId: string; field: GenerateFaceField; at: number }
let fieldRequest: FieldRequest | null = null;
const fieldListeners = new Set<() => void>();

/** A face word was pressed: the inspector should reveal + focus that field. */
export function requestGenerateField(nodeId: string, field: GenerateFaceField, now = Date.now()): void {
  fieldRequest = { nodeId, field, at: now };
  fieldListeners.forEach((fn) => fn());
}
export function subscribeGenerateField(fn: () => void): () => void {
  fieldListeners.add(fn);
  return () => { fieldListeners.delete(fn); };
}
export const currentGenerateField = (): FieldRequest | null => fieldRequest;

/** CSS selector of a field inside the inspector (GeneratePanel marks fields with `data-gen-param`). */
export function fieldSelector(field: GenerateFaceField): string {
  if (field === 'inputs') return '[data-gen-inputs], [data-gen-add-input], [data-gen-blocker]';
  if (field === 'nameTemplate') return '[data-gen-param="nameTemplate"], [data-gen-names]';
  // R17 L5: the panel's "What will be sent" section (PANEL keeps `data-gen-exact` / `data-gen-prompt`).
  if (field === 'prompt') return '[data-gen-param="prompt"], [data-gen-exact], [data-gen-prompt]';
  return `[data-gen-param="${field}"]`;
}

// ── R16 FIX K5 / ADV-10: the selected card is never under the inspector ─────────────────────────────────────

export interface ScreenRect { left: number; top: number; right: number; bottom: number }

/** Screen px kept free between a revealed card and the inspector / film dock. */
export const UNCOVER_PAD = 24;

/**
 * Pure: the smallest pan (screen px, zoom unchanged) that brings `card` inside `view` (the canvas minus the
 * inspector and the film dock), or null when it is already fully shown. A card wider / taller than the view keeps
 * its left / top edge (title, inputs, the start of the output line) in view.
 */
export function uncoverShift(card: ScreenRect, view: ScreenRect, pad = UNCOVER_PAD): { dx: number; dy: number } | null {
  const axis = (lo: number, hi: number, vLo: number, vHi: number): number => {
    let d = 0;
    if (hi > vHi - pad) d = vHi - pad - hi;
    if (lo + d < vLo + pad) d = vLo + pad - lo;
    return Math.round(d);
  };
  const dx = axis(card.left, card.right, view.left, view.right);
  const dy = axis(card.top, card.bottom, view.top, view.bottom);
  return dx || dy ? { dx, dy } : null;
}
