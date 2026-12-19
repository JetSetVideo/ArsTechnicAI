// ─────────────────────────────────────────────────────────────────────────────
// R12 lane RUN — run state, model readiness and provider of a card (spec §3 R1–R4).
//
// Pure and client-safe. One derivation feeds the card's run-state button, the toolbar's blocked list and the
// Generate inspector's run row, so all three always say the same thing:
//   idle · needs-setup · ready · running · done · failed:model · failed:other
//
// Model failures travel STRUCTURED from /api/pipeline/generate (and /api/nb3/run):
//   { error, code: 'model-unavailable', tried: [...], suggestion }
// `apiErrorFrom` turns such a response into a `ModelUnavailableError`; the runner records it per card with
// `noteModelFailure`, so the UI never parses the message. Only an error restored from a saved project (no record
// in this session) falls back to the message prefix the server has always sent ("Model unavailable (…)").
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineNode } from '@/types/pipeline';
import { DEFAULT_TTS_MODEL, TTS_MODELS } from '@/lib/voice/gemini';
import { resolveVoiceEngine } from '@/lib/voice/engine';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { GENERATE_MODELS, TEXT_MODEL, type GenerateModel } from '@/lib/pipeline/generatePlan';
import { BANANA_TEXT_MODEL_NAMES, BANANA_TEXT_MODELS, textModelOf } from '@/lib/pipeline/bananaModels';
import { familyOf, MODEL_FAMILIES, type ModelFamily } from '@/lib/usage/providers';
import type { ModelFailure } from './modelError';
import { keyModelsFor, servedFirst } from '@/lib/ai/keyModels';
import { resizeModel } from '@/lib/expand/plan';
import {
  MODEL_OPTIONS, isGenerateModel, modelByApiId, modelSwitchPatch,
  type GenerateModelId, type ModelOptionSet,
} from '@/lib/pipeline/generateModels';
import { MODEL_PRICES, NB3_IMAGE_TOKENS } from '@/lib/usage/pricing';
import { shortCardId } from '@/lib/pipeline/nodeDisplay';

export type RunState = 'idle' | 'needs-setup' | 'ready' | 'running' | 'done' | 'failed:model' | 'failed:other';
export type ModelReadiness = 'ready' | 'unchecked' | 'unavailable' | 'no-key';

// Structured model errors (R4) live in a dependency-free module so text helpers (scriptComposition, the Prompt
// runner) can throw them without importing the catalog (R12 FIX LK6).
export { apiErrorFrom, MODEL_UNAVAILABLE, modelFailureOf, ModelUnavailableError, type ModelFailure } from './modelError';

/** Fallback for errors restored from a saved project: the server's sentence, optionally behind "Run N (…): ". */
export function isModelUnavailableMessage(text: string | undefined | null): boolean {
  return !!text && /(^|\n)(Run \d+[^:\n]*: )?Model unavailable\b/.test(text);
}

// ── Per-card failure record (this session) ──────────────────────────────────

const FAILURES = new Map<string, ModelFailure>();
/** R12 LK9: models a key could not reach in this session (key hash → API model ids), whatever card asked. */
const UNREACHABLE = new Map<string, Set<string>>();
const failureListeners = new Set<() => void>();
let failureVersion = 0;
const emitFailures = () => { failureVersion += 1; failureListeners.forEach((fn) => fn()); };

/** Short stable hash of a key (FNV-1a): the key itself is never kept. */
function keyId(apiKey: string | undefined): string {
  let h = 2166136261;
  const k = apiKey ?? '';
  for (let i = 0; i < k.length; i += 1) h = Math.imul(h ^ k.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** Record a card's model failure; with the key, its `tried` models are remembered as out of reach for that key. */
export function noteModelFailure(nodeId: string, failure: ModelFailure, apiKey?: string): void {
  FAILURES.set(nodeId, failure);
  if (apiKey !== undefined) {
    const id = keyId(apiKey);
    const set = UNREACHABLE.get(id) ?? new Set<string>();
    failure.tried.forEach((m) => set.add(m));
    UNREACHABLE.set(id, set);
  }
  emitFailures();
}
/** R12 LK9: did this key already fail to reach `apiModel` in this session? */
export function isModelUnreachable(apiModel: string | undefined, apiKey: string | undefined): boolean {
  return !!apiModel && !!UNREACHABLE.get(keyId(apiKey))?.has(apiModel);
}
/** Test hook: forget every remembered key/model failure. */
export function clearUnreachableModels(): void {
  if (UNREACHABLE.size) { UNREACHABLE.clear(); emitFailures(); }
}
export function clearModelFailure(nodeId: string): void {
  if (FAILURES.delete(nodeId)) emitFailures();
}
export function modelFailureFor(nodeId: string): ModelFailure | undefined {
  return FAILURES.get(nodeId);
}
/** useSyncExternalStore pair: re-render when a failure is noted or cleared. */
export function subscribeModelFailures(fn: () => void): () => void {
  failureListeners.add(fn);
  return () => { failureListeners.delete(fn); };
}
export const modelFailuresVersion = (): number => failureVersion;

// ── "Fix model" request (card → inspector) ──────────────────────────────────

let fixRequest: { nodeId: string; at: number } | null = null;
const fixListeners = new Set<() => void>();

/** The card's "Fix model" asks the inspector to focus the Model field of this card. */
export function requestModelFix(nodeId: string, now = Date.now()): void {
  fixRequest = { nodeId, at: now };
  fixListeners.forEach((fn) => fn());
}
export function subscribeModelFix(fn: () => void): () => void {
  fixListeners.add(fn);
  return () => { fixListeners.delete(fn); };
}
export const currentModelFix = (): { nodeId: string; at: number } | null => fixRequest;

// ── Model and provider of a card ────────────────────────────────────────────

export interface CardModel {
  /** API model id ('gemini-3.1-flash-image'). */
  apiModel: string;
  /** Short name for the card ("Nano Banana 2"). */
  short: string;
  provider: { id: ModelFamily; label: string; color: string };
}

// R17 MODEL: every Google picture model has a name users know (the menu lists all six, GOOGLE-OPTIONS §1), then
// whatever the Generate table selects (MODEL_OPTIONS — the OPTIONS lane may add models there; read generically).
const SHORT_NAMES: Record<string, string> = {
  'gemini-nano-banana-2.1': 'Nano Banana 2.1',
  'gemini-3.1-flash-lite-image': 'Nano Banana 2 Lite',
  'gemini-3-pro-image': 'Nano Banana Pro',
  'gemini-2.5-flash-image': 'Nano Banana (legacy)',
  [GENERATE_MODELS.nb2.apiModel]: 'Nano Banana 2',
  [GENERATE_MODELS.nb3.apiModel]: 'Nano Banana 3',
  ...Object.fromEntries(Object.values(MODEL_OPTIONS).map((m) => [m.apiModel, m.short])),
  ...BANANA_TEXT_MODEL_NAMES,
};

/** NB-11: "Nano Banana 2 (gemini-3.1-flash-image)" — the name users know, then the id the server reported. */
export function modelDisplayName(apiModel: string): string {
  const short = SHORT_NAMES[apiModel];
  return short ? `${short} (${apiModel})` : apiModel;
}

/** "Nano Banana 2 · fast, text → picture" → "Nano Banana 2"; unknown ids stay as they are. */
export function modelShortName(apiModel: string, label?: string): string {
  return SHORT_NAMES[apiModel] ?? (label ? label.split(' · ')[0].trim() : apiModel);
}

export function cardModelFor(apiModel: string, label?: string): CardModel {
  const family = familyOf(apiModel);
  const info = MODEL_FAMILIES[family];
  return { apiModel, short: modelShortName(apiModel, label), provider: { id: info.id, label: info.label, color: info.color } };
}

/** The model a card calls, from its type + params; undefined for cards that call no model. */
export function cardModel(node: Pick<PipelineNode, 'type' | 'params'>): CardModel | undefined {
  const exec = PIPELINE_NODE_DEFS[node.type]?.execution;
  // R12 L3: a Prompt in an AI writing mode calls its writing model (params.model).
  if (node.type === 'prompt') {
    const mode = node.params?.generationMode;
    return typeof mode === 'string' && mode !== 'hand' ? cardModelFor(textModelOf(node.params, 'model')) : undefined;
  }
  if (node.type === 'generate') {
    if ((node.params?.mode ?? 'image') === 'text') return cardModelFor(textModelOf(node.params));
    // R17 MODEL: read the per-model table, so a model the OPTIONS lane adds is named right (unknown → nb2, as before).
    const m: ModelOptionSet = isGenerateModel(node.params?.model) ? MODEL_OPTIONS[node.params!.model as GenerateModelId] : MODEL_OPTIONS.nb2;
    return cardModelFor(m.apiModel, m.label);
  }
  // R14 (VOICE P3): Dialogue / VO speaks — the local macOS voice calls no model, else its Gemini TTS model.
  if (node.type === 'dialogue-tts') {
    if (resolveVoiceEngine(node.params?.engine).engine === 'say') return undefined;
    const tts = typeof node.params?.ttsModel === 'string' && node.params.ttsModel ? node.params.ttsModel : DEFAULT_TTS_MODEL;
    return cardModelFor(tts, TTS_MODELS.find((m) => m.id === tts)?.label.replace(/ \(.*\)$/, ''));
  }
  // R15 CS-1: the Sheet runner sends `params.model` when set (a Generate model id or an API id) — name THAT model.
  if (node.type === 'character-sheet-gen' && typeof node.params?.model === 'string' && node.params.model.trim()) {
    const id = node.params.model.trim();
    const known = GENERATE_MODELS[id as GenerateModel];
    return known ? cardModelFor(known.apiModel, known.label) : cardModelFor(id);
  }
  // R18 N3 (RS-4): a Resize names the model its Extend really sends (PLAN `resizeModel`: stored, missing = Pro, the
  // pre-R18 default) — never NB2 for every Resize (that made answeredBy print a false "fallback"). Fit / Zoom / Scale
  // call no model.
  if (node.type === 'image-expand') {
    const api = resizeModel(node.params);
    if (!api) return undefined;
    const m = modelByApiId(api);
    return m ? cardModelFor(m.apiModel, m.label) : cardModelFor(api.replace(/^models\//, ''));
  }
  if (exec === 'nb3') return cardModelFor(GENERATE_MODELS.nb3.apiModel);
  if (exec === 'banana-text') return cardModelFor(TEXT_MODEL.apiModel);
  if (exec === 'banana-image' || exec === 'banana-image-edit' || exec === 'expand') return cardModelFor(GENERATE_MODELS.nb2.apiModel);
  return undefined;
}

/** Generate models the key may still reach: the param options whose model was NOT among the ones tried. */
export function modelAlternatives(failure: Pick<ModelFailure, 'tried'> | undefined, current: GenerateModel): { id: GenerateModel; label: string }[] {
  const tried = new Set(failure?.tried ?? []);
  return Object.values(MODEL_OPTIONS)
    .filter((m) => m.id !== current && !tried.has(m.apiModel))
    .map((m) => ({ id: m.id as GenerateModel, label: m.label }));
}

/** A model a card can switch to, for the Fix model note and the Model select (R12 LK4/LK6/PWR-7/A11). */
export interface ModelChoice {
  /** Param value to set. */
  id: string;
  apiModel: string;
  label: string;
  /** The server already tried it for this key (failed). */
  tried: boolean;
  /** It cannot run with the card's inputs as they are ("needs a picture wired first"). */
  needs?: string;
  /** R16 H2: Google lists it for the key (free probe) — "listed for your key", not a promise it works. */
  listed?: boolean;
  /** R16 H2: a real run with this key answered with it (session memory). */
  worked?: boolean;
}

/**
 * Every model the card's model field offers, marked: tried (by the failure or earlier in this session for this
 * key) and what it still needs. `untriedAlternatives` keeps the ones worth a click.
 */
export function modelChoices(
  node: Pick<PipelineNode, 'type' | 'params'>,
  ctx: { failure?: Pick<ModelFailure, 'tried'>; apiKey?: string; hasPicture?: boolean; served?: readonly string[] | null; worked?: readonly string[] } = {},
): ModelChoice[] {
  const tried = new Set(ctx.failure?.tried ?? []);
  // R16 FIX K4: a caller that passes no `served` still gets what the free probe knows about the key (sync snapshot) —
  // so the Fix model note never offers a model the key does not serve.
  if (ctx.served === undefined && ctx.apiKey) {
    const k = keyModelsFor(ctx.apiKey);
    ctx = { ...ctx, served: k.served, worked: ctx.worked ?? k.worked };
  }
  // R16 H2: what the free probe / earlier runs know about the key (keyModels.ts `useKeyModels(apiKey)`).
  const known = (apiModel: string) => ({
    ...(ctx.served ? { listed: ctx.served.includes(apiModel) } : {}),
    ...(ctx.worked?.includes(apiModel) ? { worked: true } : {}),
  });
  const wasTried = (apiModel: string) => tried.has(apiModel) || isModelUnreachable(apiModel, ctx.apiKey);
  const textChoices = (): ModelChoice[] => BANANA_TEXT_MODELS.map((id) => ({ id, apiModel: id, label: BANANA_TEXT_MODEL_NAMES[id], tried: wasTried(id), ...known(id) }));
  if (node.type === 'prompt') return textChoices();
  // R18 FIX O8 (ADV-01): a Resize in Extend can switch to any Generate picture model (all of them edit pictures) — so
  // a failed Nano Banana 3 points at a SERVED model ("use Nano Banana Pro"), never at the key when another one works.
  if (node.type === 'image-expand') {
    if (!resizeModel(node.params)) return [];
    return Object.values(MODEL_OPTIONS).map((m) => ({ id: m.id, apiModel: m.apiModel, label: m.label, tried: wasTried(m.apiModel), ...known(m.apiModel) }));
  }
  if (node.type !== 'generate') return [];
  if ((node.params?.mode ?? 'image') === 'text') return textChoices();
  return Object.values(MODEL_OPTIONS).map((m) => ({
    id: m.id, apiModel: m.apiModel, label: m.label, tried: wasTried(m.apiModel),
    ...known(m.apiModel),
    // R16 H1: no Generate model needs a picture any more — kept for a future words-less model.
    ...(!m.makesFromWords && ctx.hasPicture === false ? { needs: 'needs a picture wired first' } : {}),
  }));
}

/** The param id of a card's model field: Generate image `model`, Generate text `textModel`, Prompt `model`. */
export function modelParamOf(node: Pick<PipelineNode, 'type' | 'params'>): string {
  return node.type === 'generate' && (node.params?.mode ?? 'image') === 'text' ? 'textModel' : 'model';
}

/** The choices worth offering instead of the card's current model: not tried, not the current one. */
export function untriedAlternatives(node: Pick<PipelineNode, 'type' | 'params'>, choices: ModelChoice[]): ModelChoice[] {
  const current = cardModel(node)?.apiModel;
  // R16 FIX K4: never suggest a model the key is known NOT to serve (probe lists others and it never worked).
  return choices.filter((c) => !c.tried && c.apiModel !== current && !(c.listed === false && !c.worked));
}

/**
 * R12 LK5: the model that actually answered the card's newest version, when it is NOT the one the card asks for
 * (the server falls back through its model list). Undefined when it is the same, or unknown.
 */
export function answeredBy(node: Pick<PipelineNode, 'type' | 'variants'>, model: CardModel | undefined): CardModel | undefined {
  const v = node.variants?.[0];
  const meta = v?.meta;
  const got = (typeof meta?.model === 'string' ? meta.model : typeof meta?.writtenBy === 'string' ? meta.writtenBy : '').replace(/^models\//, '');
  if (!got || !model) return undefined;
  // The model the version was ASKED for (its params snapshot): after the user switched models, the old version is
  // not a fallback — the card simply shows its current model.
  const asked = v?.paramsSnapshot ? cardModel({ type: node.type, params: v.paramsSnapshot })?.apiModel : model.apiModel;
  if (asked !== model.apiModel || got === model.apiModel) return undefined;
  return cardModelFor(got);
}

// ── Run state ───────────────────────────────────────────────────────────────

export interface RunStateInput {
  /** Card calls nothing (authored / imported): always idle. */
  runs: boolean;
  running: boolean;
  status: PipelineNode['status'];
  error?: string;
  failure?: ModelFailure;
  /** Reasons it cannot run yet (missing input, no key, folder…). */
  blockers: readonly string[];
  hasOutput: boolean;
  /** API model the card calls now (a failure for another model no longer applies). */
  model?: string;
  /** R12 LK9: this key already failed to reach `model` in this session (another card, or before a switch back). */
  unreachable?: boolean;
}

/**
 * The card's last run failed because the model is out of reach. A saved project comes back with every card
 * `idle` but keeps its last error (cleared by the next run), so a model failure survives a reload.
 */
export function lastRunModelFailed(node: { status: PipelineNode['status']; error?: string }, failure?: ModelFailure, model?: string): boolean {
  if (node.status === 'running' || node.status === 'done') return false;
  const failed = node.status === 'error' ? !!failure || isModelUnavailableMessage(node.error) : isModelUnavailableMessage(node.error);
  return failed && failureConcerns(model, failure, node.error);
}

/**
 * Does a model failure still concern the card's CURRENT model? After the user picks another model the old
 * failure no longer applies. Unknown model or nothing to compare with → it does (never hide a failure).
 */
export function failureConcerns(model: string | undefined, failure: ModelFailure | undefined, error: string | undefined): boolean {
  if (!model) return true;
  if (failure?.tried.length) return failure.tried.includes(model);
  const listed = /Model unavailable \(([^)]*)\)/.exec(error ?? '');
  return listed ? listed[1].split(',').map((s) => s.trim()).includes(model) : true;
}

/**
 * One answer for every Run surface (card, toolbar, inspector): is this card's CURRENT model known to be out of
 * reach — its last run failed on it, or this key already failed on it in this session (LK9)?
 */
export function modelBlocked(node: Pick<PipelineNode, 'id' | 'type' | 'params' | 'status' | 'error'>, apiKey?: string): boolean {
  // R18 FIX O8 (ADV-02/ADV-10): a Resize whose save folder the save checks refuse is blocked on every Run surface
  // (toolbar quote AND the store's runAll both call this) until the folder changes — never priced green into a wall.
  if (node.type === 'image-expand' && node.status !== 'running' && saveRefusalFor(node)) return true;
  const model = cardModel(node)?.apiModel;
  if (!model || node.status === 'running') return false;
  return isModelUnreachable(model, apiKey) || lastRunModelFailed(node, FAILURES.get(node.id), model);
}

export function deriveRunState(i: RunStateInput): RunState {
  if (!i.runs) return 'idle';
  if (i.running || i.status === 'running') return 'running';
  if (i.unreachable || lastRunModelFailed(i, i.failure, i.model)) return 'failed:model';
  // A model failure for a model the card no longer uses is stale: judge the card as it is now.
  const staleModelError = !!i.failure || isModelUnavailableMessage(i.error);
  if (i.status === 'error' && !staleModelError) return 'failed:other';
  if (i.blockers.length) return 'needs-setup';
  return i.hasOutput ? 'done' : 'ready';
}

export function modelReadiness(state: RunState, hasKey: boolean, provenModel: boolean): ModelReadiness {
  if (!hasKey) return 'no-key';
  if (state === 'failed:model') return 'unavailable';
  return provenModel ? 'ready' : 'unchecked';
}

// ── Card subtitle for cards without a card Run (R15 CR-1 / CS-1 / D2 / D6) ──────────────────────────────────

export interface CardSubtitle {
  /** What the subtitle line reads (short). */
  text: string;
  /** The full sentence (hover title + screen readers). */
  title: string;
  tone: 'plain' | 'busy' | 'warn' | 'bad' | 'fallback';
}

/**
 * The subtitle of a card that has no Run button on its face (`cardRun: false`). It names the model the card calls
 * (or the card's own subtitle when it calls none) and — because the button is gone — carries the run STATUS that
 * the button used to show: running, set up first, model unavailable, last run failed, fallback model. Never a price
 * (that lives in the toolbar Run selection and the inspector, D6).
 */
export function cardSubtitle(ctx: {
  base: string;
  state: RunState;
  model?: CardModel;
  /** The model that really answered the newest version when it is not the one asked for (answeredBy). */
  answered?: CardModel;
  blocker?: string;
  error?: string;
  progress?: number;
  /**
   * R17 L1 (Generate only): something is left to pay — a new, changed or stopped batch (`estimate.runs > 0`). When
   * set (true OR false) the subtitle reads status · model ("Ready · Nano Banana 3" / "Done · Nano Banana 3"); other
   * cards never pass it (R15 D6: model only). The price itself lives on the toolbar Run/confirm and the model menu.
   */
  pending?: boolean;
  /**
   * @deprecated R16 H3 — replaced by `pending` (R17 L1). Accepted during the R17 wave and NEVER printed:
   * `price: '≈ $x'` reads as pending, `price: ''` as nothing left to pay.
   */
  price?: string;
  /** R17 FIX M10: the face's one fix (`modelFailureFix(...).fix.label`) for a model failure, when the caller has it. */
  fixLabel?: string;
}): CardSubtitle {
  const { model, answered } = ctx;
  // R17 L1: status · model, never a price. `pending` wins; the old `price` arg only says whether something is left.
  const pending: boolean | undefined = ctx.pending !== undefined ? ctx.pending : ctx.price !== undefined ? !!ctx.price : undefined;
  const named = model ? (answered ? `${answered.short} (fallback)` : model.short) : ctx.base;
  const sentence = model
    ? answered
      ? `${answered.short} (fallback — the card asks for ${model.short}) · ${answered.provider.label}`
      : `${model.short} · ${model.provider.label}`
    : ctx.base;
  const where = 'Run it from the toolbar (Run selection) — the price and the confirm are there.';
  switch (ctx.state) {
    case 'running': {
      const pct = typeof ctx.progress === 'number' ? ` ${Math.round(ctx.progress * 100)}%` : '';
      return { text: `Running${pct}… · ${named}`, title: `Running${pct} on ${sentence}`, tone: 'busy' };
    }
    case 'needs-setup':
      // R16 FIX K4: inputs that run first are not a set-up problem — "Waits for <card> (runs first)".
      if (ctx.blocker && /^waits for /i.test(ctx.blocker)) {
        const line = ctx.blocker.charAt(0).toUpperCase() + ctx.blocker.slice(1);
        return { text: `${line} · ${named}`, title: `${line} — Run selection runs it first · ${sentence}`, tone: 'plain' };
      }
      // R16 H3 (Generate): the face already asks what is missing — the subtitle stays short so the model never clips.
      if (pending !== undefined) {
        return { text: `Set up first · ${named}`, title: `Set up first: ${ctx.blocker ?? 'open the inspector'} · ${sentence}`, tone: 'warn' };
      }
      return { text: `Set up first: ${ctx.blocker ?? 'open the inspector'}`, title: `Set up first: ${ctx.blocker ?? 'open the inspector'} · ${sentence}`, tone: 'warn' };
    case 'failed:model':
      // R17 FIX M10 (ADV-08): the accessible text is the face's plain sentence + its fix — never the raw API text
      // (that stays under "Details" on the face / panel).
      return {
        text: `Model unavailable · ${model?.short ?? named}`,
        title: `${failedModelSentence(model?.short)} ${ctx.fixLabel ? `Fix: ${ctx.fixLabel}.` : FAILED_MODEL_FIX}`,
        tone: 'bad',
      };
    case 'failed:other':
      return { text: `Last run failed · ${named}`, title: `Last run failed${ctx.error ? `: ${ctx.error}` : ''} · ${sentence}. ${where}`, tone: 'bad' };
    default: {
      if (pending === undefined) return { text: named, title: model ? `Runs on ${sentence}. ${where}` : sentence, tone: answered ? 'fallback' : 'plain' };
      // R17 L1 (reverses R16 H3): Generate = status · model. Something left to pay (new, changed or a stopped batch) =
      // Ready; "Done" only when the toolbar would have nothing to send. No price on the card.
      const status = pending || ctx.state !== 'done' ? 'Ready' : 'Done';
      return { text: `${status} · ${named}`, title: `${status} · runs on ${sentence}. ${where}`, tone: answered ? 'fallback' : 'plain' };
    }
  }
}

/** "1 version" / "3 versions" / "No versions yet" — the visible meaning of the versions badge (R15 CS-1). */
export function versionsLabel(count: number): string {
  if (count <= 0) return 'No versions yet';
  return `${count} version${count === 1 ? '' : 's'}`;
}

export type RunTone = 'neutral' | 'run' | 'busy' | 'done' | 'warn' | 'bad';

export interface RunButtonView {
  state: RunState;
  label: 'Open' | 'Set up' | 'Run' | 'Running…' | 'Retry' | 'Fix model';
  tone: RunTone;
  /** What a click does. */
  action: 'open' | 'run' | 'none' | 'fix-model';
  title: string;
}

/**
 * Label, colour and click of the run-state button. `quickRun` = this button may spend directly (inside the limit);
 * otherwise Run opens the inspector, where the price and the confirm live.
 */
export function runButtonView(state: RunState, ctx: { quickRun: boolean; blocker?: string; error?: string; model?: CardModel; usdLabel?: string }): RunButtonView {
  const on = ctx.model ? ` on ${ctx.model.short} (${ctx.model.provider.label})` : '';
  switch (state) {
    case 'idle': return { state, label: 'Open', tone: 'neutral', action: 'open', title: 'Open it in the inspector — nothing runs, nothing is spent' };
    case 'running': return { state, label: 'Running…', tone: 'busy', action: 'none', title: `Running${on}` };
    case 'needs-setup': return { state, label: 'Set up', tone: 'warn', action: 'open', title: ctx.blocker ? `Set up first: ${ctx.blocker}` : 'Set up first in the inspector' };
    case 'failed:model': return {
      state, label: 'Fix model', tone: 'bad', action: 'fix-model',
      title: `The model is not available to your key${ctx.error ? `: ${ctx.error}` : ''} — open the Model field`,
    };
    case 'failed:other': return {
      state, label: 'Retry', tone: 'bad', action: ctx.quickRun ? 'run' : 'open',
      title: `Last run failed${ctx.error ? `: ${ctx.error}` : ''}${ctx.quickRun ? ` — run again${on}${ctx.usdLabel ? ` · ${ctx.usdLabel}` : ''}` : ' — open the inspector to run again'}`,
    };
    default: return {
      state, label: 'Run', tone: state === 'done' ? 'done' : 'run', action: ctx.quickRun ? 'run' : 'open',
      title: ctx.quickRun
        ? `${state === 'done' ? 'Run again' : 'Run'}${on}${ctx.usdLabel ? ` · ${ctx.usdLabel}` : ''}`
        : `Open the inspector to run${on}${ctx.usdLabel ? ` · ${ctx.usdLabel}` : ''} (the price and the confirm are there)`,
    };
  }
}

// ── R15 FIX ADV-13: History labels that say WHAT changed on a card ──────────────────────────────────────────────────
// The store's describeEdit said only "Edited Character Sheet" (any param) / "Updated Character" (any version change),
// so a free re-run read like an edit and two Save-to edits read the same. Pure; the store calls it (proposal FACE-1).

const sameParam = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Params drawn by a node's own panel (not in its def): Sheet / Generate save fields. */
const PANEL_PARAM_LABELS: Record<string, string> = { nameTemplate: 'file name', saveTo: 'save to', folder: 'folder', format: 'format', model: 'model' };
/** Short readable value for a label (strings / numbers / booleans ≤ 40 chars), else ''. */
function shortValue(v: unknown): string {
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v !== 'string') return '';
  const t = v.replace(/\s+/g, ' ').trim();
  return t.length > 0 && t.length <= 40 ? t : '';
}

/**
 * Label of ONE card's change (prev → node), or null when neither its params nor its versions changed.
 * Params: "Set Character Sheet file name to “Mara_{v}”" (one field, short value), "Changed Character Sheet save to,
 * folder" (several), "Cleared …" (emptied). Versions: "Ran Character — new version" (a version added in front),
 * "Picked version 2 of Character Sheet", "Removed a version of …".
 */
export function cardEditLabel(prev: PipelineNode, node: PipelineNode): string | null {
  const title = node.title || PIPELINE_NODE_DEFS[node.type]?.title || 'card';
  if (prev.params !== node.params) {
    const a = (prev.params ?? {}) as Record<string, unknown>;
    const b = (node.params ?? {}) as Record<string, unknown>;
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !sameParam(a[k], b[k]));
    const defs = (PIPELINE_NODE_DEFS[node.type]?.params ?? []) as { id: string; label?: string }[];
    const lower = (l?: string) => (l && !/^[A-Z]{2}/.test(l) ? l.charAt(0).toLowerCase() + l.slice(1) : l);
    const named = keys.map((k) => ({ k, label: lower(defs.find((p) => p.id === k)?.label ?? PANEL_PARAM_LABELS[k]) })).filter((x): x is { k: string; label: string } => !!x.label);
    if (named.length === 1) {
      const { k, label } = named[0];
      const empty = b[k] === undefined || b[k] === '' || b[k] === null;
      if (empty) return `Cleared ${title} ${label}`;
      const v = shortValue(b[k]);
      return v ? `Set ${title} ${label} to “${v}”` : `Changed ${title} ${label}`;
    }
    if (named.length > 1) return `Changed ${title} ${named.slice(0, 3).map((x) => x.label).join(', ')}${named.length > 3 ? '…' : ''}`;
    if (keys.length) return `Edited ${title}`;
  }
  if (prev.variants !== node.variants || prev.activeVariantId !== node.activeVariantId) {
    const known = new Set(prev.variants.map((v) => v.id));
    const fresh = node.variants.filter((v) => !known.has(v.id)).length;
    if (fresh > 0) return fresh === 1 ? `Ran ${title} — new version` : `Ran ${title} — ${fresh} new versions`;
    if (node.variants.length < prev.variants.length) {
      const gone = prev.variants.length - node.variants.length;
      return gone === 1 ? `Removed a version of ${title}` : `Removed ${gone} versions of ${title}`;
    }
    if (prev.activeVariantId !== node.activeVariantId) {
      const i = node.variants.findIndex((v) => v.id === node.activeVariantId);
      return i >= 0 ? `Picked version ${node.variants.length - i} of ${title}` : `Picked another version of ${title}`;
    }
    return `Updated ${title}`;
  }
  return null;
}


// ── R17 MODEL (GX-2 / L1 / L2): the model menu behind the ModelChip — pure, shared by card + panel ─────────────────
// One row per Google picture model GOOGLE-OPTIONS documents (Dec 2026), served-by-the-key first. A row is pickable only
// when Generate can send to it (it is in MODEL_OPTIONS — the OPTIONS lane adds models there; read generically) AND the
// key is not known to refuse it. Prices live HERE (to choose) and on the toolbar Run/confirm — never on card/subtitle.

/** Google's picture models in the order GOOGLE-OPTIONS §1 lists them (newest first). */
export const GOOGLE_IMAGE_MODELS = [
  'gemini-nano-banana-3', 'gemini-nano-banana-2.1', 'gemini-3.1-flash-image', 'gemini-3.1-flash-lite-image', 'gemini-3-pro-image', 'gemini-2.5-flash-image',
] as const;

interface ImageModelFacts {
  /** Pictures one request may carry (documented); null = not stated. */
  max: number | null;
  /** The people/objects split Google documents, in plain words. */
  limits: string;
  sizes: readonly string[];
  shapes: number;
  special: readonly string[];
}
/** Documented facts (GOOGLE-OPTIONS §2) — used for models Generate cannot send to yet, and for the people/objects split. */
const IMAGE_MODEL_FACTS: Record<string, ImageModelFacts> = {
  'gemini-nano-banana-3': { max: 14, limits: 'up to 10 objects + 4 people', sizes: ['1K', '2K', '4K', '8K'], shapes: 14, special: ['8K', 'background', 'masked edits'] },
  'gemini-nano-banana-2.1': { max: 14, limits: 'up to 10 objects + 4 people', sizes: ['1K', '2K', '4K'], shapes: 14, special: [] },
  'gemini-3.1-flash-image': { max: 14, limits: 'up to 10 objects + 4 people', sizes: ['512', '1K', '2K', '4K'], shapes: 14, special: [] },
  'gemini-3.1-flash-lite-image': { max: null, limits: 'not made for many pictures', sizes: ['1K'], shapes: 14, special: ['fastest'] },
  'gemini-3-pro-image': { max: 14, limits: 'up to 6 objects + 5 people + 3 styles', sizes: ['1K', '2K', '4K'], shapes: 10, special: ['best text in pictures'] },
  'gemini-2.5-flash-image': { max: 3, limits: 'works best with up to 3', sizes: ['1K'], shapes: 10, special: ['older model'] },
};

/**
 * USD of one 1K picture out (Google's documented per-picture price; input words not counted). null = unpriced.
 * Tokens per 1K picture: the model's own table when Generate has it (`outTokens['1K']`), else 1,120 [PR].
 */
export function pictureUsd1K(apiModel: string): number | null {
  const p = MODEL_PRICES[apiModel];
  if (!p) return null;
  if (typeof p.perImage === 'number') return p.perImage;
  const m = Object.values(MODEL_OPTIONS).find((o) => o.apiModel === apiModel) as (ModelOptionSet & { outTokens?: Partial<Record<string, number>> }) | undefined;
  const tokens = m?.outTokens?.['1K'] ?? NB3_IMAGE_TOKENS['1K'];
  return typeof p.outputImage === 'number' ? (tokens * p.outputImage) / 1e6 : null;
}
/** "≈ $0.034 per picture" (3 decimals under $1, so NB3 $0.0336, NB2 $0.067 and Pro $0.134 read apart in one column). */
export function pictureUsdLabel(usd: number | null): string {
  if (usd === null) return 'price unknown';
  return `≈ $${usd < 1 ? usd.toFixed(3) : usd.toFixed(2)} per picture`;
}

export interface ModelMenuRow {
  apiModel: string;
  /** Name users know ("Nano Banana 3"). */
  short: string;
  /** Param value to set; undefined = Generate cannot send to this model yet. */
  id?: string;
  current: boolean;
  /** Can be picked (the current row is always enabled — picking it only closes the menu). */
  enabled: boolean;
  /** Why it cannot be picked (plain sentence). */
  reason?: string;
  /** What the key says: 'worked with your key' | 'on your key' | 'not on your key' | 'your key could not reach it' | ''. */
  keyNote: string;
  /** "words → picture · edits pictures". */
  does: string;
  /** "up to 13 pictures (up to 10 objects + 4 people)". */
  refs: string;
  /** "1K–8K · 14 shapes". */
  sizes: string;
  /** "8K", "background", "masked edits", … */
  special: string[];
  usd: number | null;
  /** "≈ $0.034 per picture" (picture models) / "$0.75 in · $3.75 out per 1M tokens" (text models). */
  price: string;
}

const range = (xs: readonly string[]) => (xs.length > 1 ? `${xs[0]}–${xs[xs.length - 1]}` : xs[0] ?? '');

/**
 * Rows of the model menu for a Generate card (picture mode: the 6 Google picture models; text mode: the text models).
 * `served` = what the free probe lists for the key (null = unknown); `worked`/`failed` = this session's run memory.
 */
export function modelMenuRows(
  node: Pick<PipelineNode, 'id' | 'type' | 'params'>,
  ctx: { served?: readonly string[] | null; worked?: readonly string[]; failed?: readonly string[]; failure?: Pick<ModelFailure, 'tried'> & Partial<Pick<ModelFailure, 'message'>>; apiKey?: string; prices?: Record<string, number | null> } = {},
): ModelMenuRow[] {
  const current = cardModel(node)?.apiModel;
  const tried = new Set(ctx.failure?.tried ?? []);
  // R17 FIX (integrate, blind judges): this card's failure record is NEWER than any earlier success — a model it just
  // failed on never reads "worked with your key"; the row says "failed just now: <plain reason>" from that record.
  const failNote = `failed just now: ${modelFailureReason(ctx.failure?.message)}`;
  const keyState = (apiModel: string) => {
    const justFailed = tried.has(apiModel);
    const worked = !justFailed && !!ctx.worked?.includes(apiModel);
    const failed = !worked && (!!ctx.failed?.includes(apiModel) || justFailed || isModelUnreachable(apiModel, ctx.apiKey));
    const listed = ctx.served ? ctx.served.some((s) => s.replace(/^models\//, '') === apiModel) : undefined;
    const keyNote = justFailed ? failNote : worked ? 'worked with your key' : failed ? 'your key could not reach it' : listed === true ? 'on your key' : listed === false ? 'not on your key' : '';
    const refused = failed || (listed === false && !worked);
    const servedNow = !failed && (worked || listed === true);
    return { keyNote, refused, servedNow, failed };
  };
  if (node.type === 'generate' && (node.params?.mode ?? 'image') === 'text') {
    return BANANA_TEXT_MODELS.map((id) => {
      const k = keyState(id);
      const p = MODEL_PRICES[id];
      const isCurrent = id === current;
      return {
        apiModel: id, short: BANANA_TEXT_MODEL_NAMES[id], id, current: isCurrent, enabled: isCurrent || !k.refused,
        ...(k.refused && !isCurrent ? { reason: k.failed ? 'Your key could not reach it in this session.' : 'Not on your key — Google does not list it for this key.' } : {}),
        keyNote: k.keyNote, does: 'reads words, pictures and documents → words', refs: '', sizes: '', special: [],
        usd: null, price: p ? `$${p.input} in · $${p.outputText} out per 1M tokens` : 'price unknown',
      };
    });
  }
  const options = Object.values(MODEL_OPTIONS) as ModelOptionSet[];
  const catalogue = [...GOOGLE_IMAGE_MODELS as readonly string[], ...options.map((m) => m.apiModel).filter((a) => !(GOOGLE_IMAGE_MODELS as readonly string[]).includes(a))];
  const order = servedFirst(catalogue, ctx.served ?? null, { worked: ctx.worked, failed: ctx.failed });
  const rows = order.map((apiModel): ModelMenuRow & { _served: boolean } => {
    const m = options.find((o) => o.apiModel === apiModel);
    const f = IMAGE_MODEL_FACTS[apiModel];
    const k = keyState(apiModel);
    const isCurrent = apiModel === current;
    const sizes = m ? m.sizes : f?.sizes ?? [];
    const shapes = m ? m.ratios.length : f?.shapes ?? 0;
    const max = m ? m.maxPictures : f?.max ?? null;
    // OPTIONS lane fields read duck-typed (grounding / refs / status may be absent on an older table).
    const mx = m as (ModelOptionSet & { grounding?: readonly string[]; refs?: { note?: string }; status?: string }) | undefined;
    const grounding = mx?.grounding ?? [];
    const special = m
      ? [...((m.sizes as readonly string[]).includes('8K') ? ['8K'] : []), ...(m.background ? ['transparent background'] : []), ...(m.hardMask ? ['masked edits'] : []),
        ...(grounding.includes('web-image') ? ['web + image search'] : grounding.includes('web') ? ['web search'] : []),
        ...(mx?.status === 'recommended' ? ['Google recommends it'] : mx?.status === 'legacy' ? ['legacy'] : mx?.status === 'previous' ? ['previous generation'] : []),
        ...(f?.special ?? []).filter((x) => !['8K', 'background', 'masked edits', 'older model'].includes(x))]
      : [...(f?.special ?? [])];
    const does = m ? [m.makesFromWords ? 'words → picture' : '', m.editsPictures ? 'edits pictures' : ''].filter(Boolean).join(' · ') : 'words → picture · edits pictures';
    const refs = mx?.refs?.note ?? (max ? `up to ${max} pictures${f ? ` (${f.limits})` : ''}` : f?.limits ?? '');
    const reason = !m
      ? 'Generate cannot send to this model yet.'
      : k.failed ? 'Your key could not reach it in this session — check the key in Settings → AI Models.'
        : k.refused ? 'Not on your key — Google does not list it for this key.' : undefined;
    // R17 FIX M4 (money P2): the card's own price for one picture (runQuote.modelMenuPrices = the toolbar's function); 1K list price only without a card.
    const usd = ctx.prices && apiModel in ctx.prices ? ctx.prices[apiModel] : pictureUsd1K(apiModel);
    return {
      apiModel, short: m?.short ?? SHORT_NAMES[apiModel] ?? apiModel, ...(m ? { id: m.id } : {}), current: isCurrent,
      enabled: isCurrent || !reason, ...(reason && !isCurrent ? { reason } : {}), keyNote: k.keyNote, does, refs,
      sizes: [range(sizes), shapes ? `${shapes} shapes` : ''].filter(Boolean).join(' · '), special, usd, price: pictureUsdLabel(usd),
      _served: k.servedNow,
    };
  });
  // Served first (servedFirst kept the catalogue order inside each part); inside each part, rows Generate can send first.
  const rank = (r: { _served: boolean; id?: string }) => (r._served ? 0 : 2) + (r.id ? 0 : 1);
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i)
    .map(({ r }) => { const { _served, ...row } = r; void _served; return row; });
}

/** One line over the menu: what the key knows, and what the prices mean. */
export function modelMenuNote(k: { status: 'no-key' | 'unknown' | 'loading' | 'ready' | 'error'; error?: string }, textMode = false): string {
  const priced = textMode ? 'Prices per 1M tokens.' : 'Prices are for one picture with this card’s settings.';
  if (k.status === 'no-key') return `No Google key yet — add one in Settings → AI Models. ${priced}`;
  if (k.status === 'loading') return `Checking which models your key serves… ${priced}`;
  if (k.status === 'error') return `Could not check your key${k.error ? ` (${k.error.replace(/\.$/, '')})` : ''}. ${priced}`;
  if (k.status === 'ready') return `Models on your key come first. ${priced}`;
  return priced;
}

export interface ModelSwitch {
  /** Params to write in ONE store write (`retypeNode(id, patch)`). */
  patch: Record<string, unknown>;
  /** "Shape 1:8 → 9:16 — Nano Banana 2 has no 1:8" — one per option that had to snap. */
  notices: string[];
  /** History label: "Switched Generate to Nano Banana 2". */
  label: string;
  short: string;
}

/**
 * Switch a Generate card to model `to` (param value). Options the new model refuses snap to the nearest it takes, each
 * with a notice (L2). null = nothing to do (same model / unknown id). Never touches anything else on the card.
 */
export function modelSwitch(node: Pick<PipelineNode, 'type' | 'title' | 'params'>, to: string): ModelSwitch | null {
  if (node.type !== 'generate') return null;
  const title = node.title || PIPELINE_NODE_DEFS[node.type]?.title || 'Generate';
  const params = (node.params ?? {}) as Record<string, unknown>;
  if ((params.mode ?? 'image') === 'text') {
    if (!(BANANA_TEXT_MODELS as readonly string[]).includes(to) || textModelOf(params) === to) return null;
    const short = BANANA_TEXT_MODEL_NAMES[to as keyof typeof BANANA_TEXT_MODEL_NAMES];
    return { patch: { textModel: to }, notices: [], label: `Switched ${title} to ${short}`, short };
  }
  if (!isGenerateModel(to)) return null;
  const was = isGenerateModel(params.model) ? params.model : 'nb2';
  if (was === to && params.model === to) return null;
  const next = MODEL_OPTIONS[to];
  // R17 FIX M2 (money P1): per-model memory (`params.__perModel`, out of every key) — a round trip restores the card's own options.
  const { patch, notices } = modelSwitchPatch(params, to);
  return { patch, notices, label: `Switched ${title} to ${next.short}`, short: next.short };
}

/**
 * GX-10: a model failure in ONE plain sentence + ONE fix (a served, untried model — else check the key); the raw API
 * text goes under "Details" only.
 */
export function modelFailureFix(
  node: Pick<PipelineNode, 'type' | 'params'>,
  ctx: { failure?: ModelFailure; error?: string; apiKey?: string; served?: readonly string[] | null; worked?: readonly string[] } = {},
): { sentence: string; fix: { kind: 'switch'; id: string; label: string } | { kind: 'key'; label: string }; details: string } {
  const model = cardModel(node);
  const choices = modelChoices(node, { failure: ctx.failure, apiKey: ctx.apiKey, ...(ctx.served !== undefined ? { served: ctx.served } : {}), ...(ctx.worked ? { worked: ctx.worked } : {}) });
  // R17 FIX (integrate): ONE fix. Switch only to a model the key is known to serve (listed or worked); when none is
  // known, the fix is the key — never "choose another model".
  const alt = untriedAlternatives(node, choices).filter((c) => c.worked || c.listed === true)
    .sort((a, b) => Number(!!b.worked) - Number(!!a.worked) || Number(!!b.listed) - Number(!!a.listed))[0];
  const name = model?.short ?? 'This model';
  const details = [ctx.failure?.message ?? ctx.error ?? '', ctx.failure?.tried.length ? `Tried: ${ctx.failure.tried.map(modelDisplayName).join(', ')}` : '']
    .filter(Boolean).join('\n');
  return {
    sentence: failedModelSentence(name),
    fix: alt ? { kind: 'switch', id: alt.id, label: `Use ${modelShortName(alt.apiModel, alt.label)}` } : { kind: 'key', label: 'Check your key in Settings → AI Models' },
    details,
  };
}

// ── R17 FIX lane PANEL (M7 one meaning per word, M10 failure text) ─────────────────────────────────────────────────

/** M10: the one plain failure sentence (face, panel note and the card header's accessible text say the same). */
export function failedModelSentence(name?: string): string {
  return `${name || 'This model'} is not available to your Google key, so nothing was made.`;
}
/**
 * Integrate: the plain reason a model failed, for the model menu row ("failed just now: <reason>") — same words as
 * the face (key refused / over its limit / not available). Pure.
 */
export function modelFailureReason(message?: string): string {
  const m = message ?? '';
  if (/api[_ ]?key|unauthori[sz]ed|permission[_ ]denied|invalid key|key (?:is )?not valid/i.test(m)) return 'Google refused the key';
  if (/quota|rate[- ]?limit|resource[_ ]exhausted|\b429\b|too many requests/i.test(m)) return 'the key is over its limit for now';
  return 'not available to your Google key';
}
/** M10: the fix named when the caller cannot tell which one applies (no key-model list at hand). */
export const FAILED_MODEL_FIX = 'Fix: choose a model your key serves in the model menu, or check your key in Settings → AI Models.';

/**
 * M7 (ADV-05): the title a NEW card gets so two cards of one type never share a name (and so never preview the same
 * default file name `{project}_{node}_{n}`): "Generate", then "Generate 2", "Generate 3"… — the smallest free number.
 * Only for cards being created: an existing card's title (= its saved names) is never changed. Pure.
 */
export function distinctCardTitle(base: string, type: string, nodes: readonly Pick<PipelineNode, 'type' | 'title'>[]): string {
  const taken = new Set(nodes.filter((n) => n.type === type).map((n) => (n.title ?? '').trim().toLowerCase()));
  if (!taken.has(base.trim().toLowerCase())) return base;
  for (let k = 2; ; k += 1) if (!taken.has(`${base} ${k}`.toLowerCase())) return `${base} ${k}`;
}

const LABELS = new WeakMap<readonly unknown[], Map<string, string>>();
/**
 * M7 (ADV-05): how the toolbar names a card — its title, plus its short id ("Generate #3F2A") when another card on
 * the canvas has the same title, so "Nothing can run · <card>: …" always says WHICH card. Memoised per nodes array.
 */
export function cardLabels(nodes: readonly Pick<PipelineNode, 'id' | 'title'>[]): Map<string, string> {
  const hit = LABELS.get(nodes);
  if (hit) return hit;
  const count = new Map<string, number>();
  for (const n of nodes) { const t = (n.title ?? '').trim().toLowerCase(); count.set(t, (count.get(t) ?? 0) + 1); }
  const ids = nodes.map((n) => n.id);
  const out = new Map<string, string>();
  for (const n of nodes) {
    const t = (n.title ?? '').trim() || 'Card';
    out.set(n.id, (count.get((n.title ?? '').trim().toLowerCase()) ?? 0) > 1 ? `${t} ${shortCardId(n.id, ids)}` : t);
  }
  LABELS.set(nodes, out);
  return out;
}

// ── R18 FIX lane UX (O8): the Resize card says WHY — one plain sentence on card, panel and toolbar ─────────────────────

const LIBRARY_SAVES = new Set(['library', 'project']);
/** What a Resize save checks against: `saveTo|folder|subfolder` ('' = the project folder, never refused). Pure. */
export function resizeSaveKey(params: Record<string, unknown> | undefined): string {
  const p = params ?? {};
  const to = typeof p.saveTo === 'string' && p.saveTo ? p.saveTo : 'library';
  if (LIBRARY_SAVES.has(to)) return '';
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  return `${to}|${to === 'folder' ? str(p.folder) : ''}|${to === 'subfolder' ? str(p.subfolder) || 'resized' : ''}`;
}

/** The save checks' refusal words (save-output / expand server), as the runner or the check-only call report them. */
export const SAVE_REFUSAL_RE = /system folders are off limits|^save to:|choose a folder to save to|no permission to write|cannot be reached|is a file, not a folder|link to a folder that is not there|use a full path|invalid path/i;

// nodeId → the last check-only answer for a save key (null = allowed).
const SAVE_CHECKS = new Map<string, { key: string; reason: string | null }>();

/** Record a check-only answer (Output panel, as soon as a folder is chosen) — the toolbar re-quotes at once. */
export function noteSaveCheck(nodeId: string, key: string, reason: string | null): void {
  const was = SAVE_CHECKS.get(nodeId);
  if (was && was.key === key && was.reason === reason) return;
  SAVE_CHECKS.set(nodeId, { key, reason });
  emitFailures();
}
/** Test hook. */
export function clearSaveChecks(): void { if (SAVE_CHECKS.size) { SAVE_CHECKS.clear(); emitFailures(); } }

/**
 * Why this Resize card cannot save where it is set to (raw refusal text), else undefined. A check for the CURRENT
 * folder wins; without one, a last run the save checks refused still blocks (same folder — any change re-checks).
 */
export function saveRefusalFor(node: Pick<PipelineNode, 'id' | 'params' | 'status' | 'error'>): string | undefined {
  const key = resizeSaveKey(node.params);
  if (!key) return undefined;
  const checked = SAVE_CHECKS.get(node.id);
  if (checked && checked.key === key) return checked.reason ?? undefined;
  const err = (node.error ?? '').trim();
  if (node.status !== 'done' && err && SAVE_REFUSAL_RE.test(err.split('\n')[0])) return err;
  return undefined;
}

export type ResizeFailureKind = 'model' | 'folder' | 'server' | 'key' | 'quota' | 'billed' | 'other';
export interface ResizeFailureView {
  kind: ResizeFailureKind;
  /** ONE sentence: cause + fix (card, panel, toolbar say the same). */
  text: string;
  /** The toolbar's short form (after "<card>: "), lower-case start. */
  short: string;
  /** A served model to switch to (model failures). */
  switchTo?: { id: string; short: string };
  /** Raw text for Details only. */
  details: string;
}

/** "/Users/me/Library/LaunchAgents/x" → "…/LaunchAgents/x"; short paths stay whole. Pure. */
export function shortFolder(folder: string): string {
  const f = folder.trim().replace(/\/+$/, '');
  if (!f) return 'that folder';
  const home = /^\/Users\/[^/]+/.exec(f);
  const rel = home ? `~${f.slice(home[0].length)}` : f;
  const parts = rel.split('/').filter(Boolean);
  return parts.length <= 3 ? rel : `…/${parts.slice(-2).join('/')}`;
}

function folderReason(raw: string): string {
  if (/system folders are off limits/i.test(raw)) return 'the app may not write in system folders — choose another folder';
  if (/no permission to write/i.test(raw)) return 'no permission to write there — choose another folder';
  if (/cannot be reached/i.test(raw)) return "the folder can't be reached — is its disk connected?";
  if (/is a file, not a folder/i.test(raw)) return 'that is a file, not a folder — choose a folder';
  if (/link to a folder that is not there/i.test(raw)) return 'it links to a folder that is gone — choose another folder';
  if (/use a full path|invalid path/i.test(raw)) return 'write the full path (starting with / or ~)';
  if (/choose a folder/i.test(raw)) return 'no folder chosen yet — choose one in Output';
  return raw.replace(/^Save to:\s*/i, '').replace(/\s*Nothing was sent[^.]*\.?\s*$/i, '').replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase());
}

const SERVER_RE = /\b5\d\d\b|INTERNAL|UNAVAILABLE|DEADLINE_EXCEEDED|server error|overloaded|bad gateway|service unavailable/i;
const KEY_ERR_RE = /api[_ ]?key|unauthori[sz]ed|permission[_ ]denied|invalid key|key (?:is )?not valid|\b401\b/i;
const QUOTA_ERR_RE = /quota|rate[- ]?limit|resource[_ ]exhausted|\b429\b|too many requests/i;

/**
 * O8: a failed Resize run in one plain sentence (missing model → "Nano Banana 3 isn't available — use Nano Banana Pro",
 * refused folder → "Can't save to <folder>: <reason>", Google 5xx → "Google had a server error — try again").
 * Raw text only in `details`. Pure apart from the session failure record read through `modelFailureFix`.
 */
export function resizeFailure(
  node: Pick<PipelineNode, 'id' | 'type' | 'params' | 'status' | 'error'>,
  ctx: { apiKey?: string; served?: readonly string[] | null; worked?: readonly string[]; failure?: ModelFailure } = {},
): ResizeFailureView {
  const raw = (node.error ?? '').trim();
  const failure = ctx.failure ?? FAILURES.get(node.id);
  const model = cardModel(node);
  const refusal = saveRefusalFor(node) ?? (SAVE_REFUSAL_RE.test(raw.split('\n')[0]) ? raw : undefined);
  if (refusal) {
    const p = node.params ?? {};
    const to = String(p.saveTo ?? 'library');
    const folder = to === 'folder' ? String(p.folder ?? '') : to === 'subfolder' ? `the “${String(p.subfolder || 'resized')}” sub-folder` : to === 'same' ? "the picture's own folder" : '';
    const where = to === 'folder' ? shortFolder(folder) : folder || 'that folder';
    const why = folderReason(refusal);
    return { kind: 'folder', text: `Can't save to ${where}: ${why}`, short: `can't save to ${where}: ${why}`, details: [raw, refusal !== raw ? refusal : ''].filter(Boolean).join('\n') };
  }
  const modelFailed = !!model && (lastRunModelFailed(node, failure, model.apiModel) || isModelUnreachable(model.apiModel, ctx.apiKey)
    || (/model (?:not available|unavailable)|model[^.\n]*(?:not found|not supported)/i.test(raw) && !SERVER_RE.test(raw)));
  if (modelFailed && model) {
    const fix = modelFailureFix(node, { failure, error: raw, apiKey: ctx.apiKey, ...(ctx.served !== undefined ? { served: ctx.served } : {}), ...(ctx.worked ? { worked: ctx.worked } : {}) });
    if (fix.fix.kind === 'switch') {
      const alt = fix.fix.label.replace(/^Use /, '');
      return { kind: 'model', text: `${model.short} isn't available — use ${alt}`, short: `${model.short} isn't available — use ${alt}`, switchTo: { id: fix.fix.id, short: alt }, details: fix.details || raw };
    }
    return { kind: 'model', text: `${model.short} isn't available to your Google key — check the key in Settings → AI Models`, short: `${model.short} isn't available to your key — check it in Settings → AI Models`, details: fix.details || raw };
  }
  if (/picture not found|not a file:/i.test(raw)) {
    return { kind: 'other', text: 'The source picture is no longer in its folder — wire or list it again', short: 'the source picture is gone — wire it again', details: raw };
  }
  if (/without a picture|no-picture|billed/i.test(raw)) {
    return { kind: 'billed', text: 'The model answered without a picture (that call was paid) — try again', short: 'the model answered without a picture — try again', details: raw };
  }
  if (QUOTA_ERR_RE.test(raw)) return { kind: 'quota', text: 'Google says the key is over its limit for now — wait a minute, then run again', short: 'the key is over its limit — wait a minute', details: raw };
  if (KEY_ERR_RE.test(raw)) return { kind: 'key', text: 'Google refused the key — check it in Settings → AI Models', short: 'Google refused the key — check it in Settings', details: raw };
  if (SERVER_RE.test(raw)) return { kind: 'server', text: 'Google had a server error — try again', short: 'Google had a server error — try again', details: raw };
  return { kind: 'other', text: 'The last run failed — nothing was saved for it', short: 'the last run failed', details: raw };
}

/**
 * ADV-08: what a finished-with-a-note Resize run says on its card ("Stopped after 1 of 3 — 1 saved"), from the runner's
 * warning ("1 saved · Stopped after 1 of 3." / "2 saved, 1 failed: …"). Null when there is nothing to say. Pure.
 */
export function resizeRunNote(node: Pick<PipelineNode, 'status' | 'error'>): { kind: 'stopped' | 'partial'; text: string; details: string } | null {
  if (node.status === 'error' || node.status === 'running') return null;
  const raw = (node.error ?? '').trim();
  if (!raw) return null;
  const stop = /Stopped after (\d+) of (\d+)/.exec(raw);
  const saved = /^(\d+) saved/.exec(raw);
  const failed = /^(\d+) saved, (\d+) failed/.exec(raw);
  if (failed) {
    const first = raw.slice(raw.indexOf(':') + 1).split(' · ')[0].replace(/^[^:]*:\s*/, '');
    const why = resizeFailure({ id: '', type: 'image-expand', params: {}, status: 'error', error: first }).text;
    return { kind: 'partial', text: `${failed[1]} saved, ${failed[2]} failed — ${why.charAt(0).toLowerCase()}${why.slice(1)}`, details: raw };
  }
  if (stop) {
    const n = saved ? Number(saved[1]) : Number(stop[1]);
    return { kind: 'stopped', text: `Stopped after ${stop[1]} of ${stop[2]} — ${n} saved. Run again to make the rest.`, details: raw };
  }
  return null;
}
