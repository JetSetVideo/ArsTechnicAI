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
import { keyModelsFor } from '@/lib/ai/keyModels';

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

const SHORT_NAMES: Record<string, string> = {
  [GENERATE_MODELS.nb2.apiModel]: 'Nano Banana 2',
  [GENERATE_MODELS.nb3.apiModel]: 'Nano Banana 3',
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
    const id = String(node.params?.model ?? 'nb2') as GenerateModel;
    const m = GENERATE_MODELS[id] ?? GENERATE_MODELS.nb2;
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
  if (exec === 'nb3') return cardModelFor(GENERATE_MODELS.nb3.apiModel);
  if (exec === 'banana-text') return cardModelFor(TEXT_MODEL.apiModel);
  if (exec === 'banana-image' || exec === 'banana-image-edit' || exec === 'expand') return cardModelFor(GENERATE_MODELS.nb2.apiModel);
  return undefined;
}

/** Generate models the key may still reach: the param options whose model was NOT among the ones tried. */
export function modelAlternatives(failure: Pick<ModelFailure, 'tried'> | undefined, current: GenerateModel): { id: GenerateModel; label: string }[] {
  const tried = new Set(failure?.tried ?? []);
  return (Object.keys(GENERATE_MODELS) as GenerateModel[])
    .filter((id) => id !== current && !tried.has(GENERATE_MODELS[id].apiModel))
    .map((id) => ({ id, label: GENERATE_MODELS[id].label }));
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
  if (node.type !== 'generate') return [];
  if ((node.params?.mode ?? 'image') === 'text') return textChoices();
  return (Object.keys(GENERATE_MODELS) as GenerateModel[]).map((id) => ({
    id, apiModel: GENERATE_MODELS[id].apiModel, label: GENERATE_MODELS[id].label, tried: wasTried(GENERATE_MODELS[id].apiModel),
    ...known(GENERATE_MODELS[id].apiModel),
    // R16 H1: no Generate model needs a picture any more (needsPicture false) — kept for a future words-less model.
    ...(GENERATE_MODELS[id].needsPicture && ctx.hasPicture === false ? { needs: 'needs a picture wired first' } : {}),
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
   * R16 H3 (Generate only): "≈ $0.04" — the toolbar's own number ('' = nothing to pay). When set (even ''), the subtitle
   * reads status · model · price; other cards never pass it (R15 D6: no price, model only).
   */
  price?: string;
}): CardSubtitle {
  const { model, answered } = ctx;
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
      if (ctx.price !== undefined) {
        return { text: `Set up first · ${named}`, title: `Set up first: ${ctx.blocker ?? 'open the inspector'} · ${sentence}`, tone: 'warn' };
      }
      return { text: `Set up first: ${ctx.blocker ?? 'open the inspector'}`, title: `Set up first: ${ctx.blocker ?? 'open the inspector'} · ${sentence}`, tone: 'warn' };
    case 'failed:model':
      return {
        text: `Model unavailable · ${model?.short ?? named}`,
        title: `The model is not available to your key${ctx.error ? `: ${ctx.error}` : ''} — choose another model in the inspector`,
        tone: 'bad',
      };
    case 'failed:other':
      return { text: `Last run failed · ${named}`, title: `Last run failed${ctx.error ? `: ${ctx.error}` : ''} · ${sentence}. ${where}`, tone: 'bad' };
    default: {
      if (ctx.price === undefined) return { text: named, title: model ? `Runs on ${sentence}. ${where}` : sentence, tone: answered ? 'fallback' : 'plain' };
      // R16 H3: Generate = status · model · price. Something left to pay (new, changed or a stopped batch) = Ready + its
      // price; "Done" only when the toolbar would have nothing to send.
      const status = ctx.price || ctx.state !== 'done' ? 'Ready' : 'Done';
      const priced = ctx.price ? ` · ${ctx.price}` : '';
      return { text: `${status} · ${named}${priced}`, title: `${status} · runs on ${sentence}${priced}. ${where}`, tone: answered ? 'fallback' : 'plain' };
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
