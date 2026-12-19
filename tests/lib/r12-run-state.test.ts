// R12 lane RUN — run state, provider/model of a card, structured model errors, run target (spec R1–R4).
// No network: the runner gets a fake fetch that COUNTS paid calls.
import { afterEach, describe, expect, it } from 'vitest';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { GENERATE_MODELS } from '@/lib/pipeline/generatePlan';
import { clearGenerateApprovals, runGenerate, type GenerateDeps } from '@/lib/pipeline/runners/generate';
import { quoteRun, runTarget } from '@/lib/pipeline/runQuote';
import {
  apiErrorFrom, cardModel, clearModelFailure, currentModelFix, deriveRunState, failureConcerns, isModelUnavailableMessage, lastRunModelFailed, modelAlternatives,
  modelFailureFor, modelFailureOf, modelReadiness, modelShortName, ModelUnavailableError, noteModelFailure, requestModelFix,
  runButtonView, subscribeModelFailures, subscribeModelFix, type RunStateInput,
} from '@/lib/pipeline/runState';
import type { RunContext, RunInput } from '@/lib/pipeline/runners';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const UNAVAILABLE = {
  error: 'Model unavailable (gemini-3.1-flash-image, gemini-nano-banana-3). Use a Google AI Studio key that can call Nano Banana 3.',
  code: 'model-unavailable',
  tried: ['gemini-3.1-flash-image', 'gemini-nano-banana-3'],
  suggestion: 'Pick another model on the card.',
};

const mk = (type: string, id: string, p: Partial<PipelineNode> = {}): PipelineNode => ({
  id, type, stage: 'visual', title: p.title ?? id, slot: 0, status: 'idle', variants: [],
  params: { ...(PIPELINE_NODE_DEFS[type] ? defaultParams(PIPELINE_NODE_DEFS[type]) : {}), ...(p.params ?? {}) }, ...p,
} as PipelineNode);
const edge = (from: string, to: string, toPort = 'pictures'): PipelineEdge => ({ id: `e-${from}-${to}`, from, fromPort: 'out', to, toPort, type: 'image' } as PipelineEdge);

const base: RunStateInput = { runs: true, running: false, status: 'idle', blockers: [], hasOutput: false };

afterEach(() => { clearModelFailure('gen1'); clearGenerateApprovals(); });

// ── R4: structured model errors ─────────────────────────────────────────────

describe('apiErrorFrom / modelFailureOf', () => {
  it('turns code model-unavailable into a ModelUnavailableError with tried + suggestion', () => {
    const err = apiErrorFrom('/api/pipeline/generate', 502, UNAVAILABLE);
    expect(err).toBeInstanceOf(ModelUnavailableError);
    expect(err.message).toBe(UNAVAILABLE.error);
    expect(modelFailureOf(err)).toEqual({ code: 'model-unavailable', message: UNAVAILABLE.error, tried: UNAVAILABLE.tried, suggestion: UNAVAILABLE.suggestion });
  });
  it('keeps other failures plain (no code, other code, no body)', () => {
    expect(modelFailureOf(apiErrorFrom('/x', 500, { error: 'The model hiccuped' }))).toBeNull();
    expect(modelFailureOf(apiErrorFrom('/x', 429, { error: 'quota', code: 'quota' }))).toBeNull();
    const bare = apiErrorFrom('/x', 503, null);
    expect(bare.message).toBe('/x failed (503)');
    expect(modelFailureOf(bare)).toBeNull();
    expect(modelFailureOf('Model unavailable')).toBeNull();
  });
  it('drops malformed tried entries and an empty suggestion', () => {
    const f = modelFailureOf(apiErrorFrom('/x', 502, { ...UNAVAILABLE, tried: ['a', 3, null], suggestion: '' }))!;
    expect(f.tried).toEqual(['a']);
    expect(f.suggestion).toBeUndefined();
  });
  it('recognises the saved sentence (restored projects) only at a line or run start', () => {
    expect(isModelUnavailableMessage(UNAVAILABLE.error)).toBe(true);
    expect(isModelUnavailableMessage(`Run 1 (SKU101): ${UNAVAILABLE.error}`)).toBe(true);
    expect(isModelUnavailableMessage(`Run 2: boom\nRun 3: ${UNAVAILABLE.error}`)).toBe(true);
    expect(isModelUnavailableMessage('The prompt said Model unavailable')).toBe(false);
    expect(isModelUnavailableMessage(undefined)).toBe(false);
  });
});

describe('per-card failure record + Fix model request', () => {
  it('notes, notifies and clears', () => {
    let pings = 0;
    const off = subscribeModelFailures(() => { pings += 1; });
    noteModelFailure('gen1', modelFailureOf(apiErrorFrom('/x', 502, UNAVAILABLE))!);
    expect(modelFailureFor('gen1')?.tried).toHaveLength(2);
    clearModelFailure('gen1');
    clearModelFailure('gen1'); // nothing to clear: no ping
    off();
    expect(modelFailureFor('gen1')).toBeUndefined();
    expect(pings).toBe(2);
  });
  it('hands the Fix model request to the inspector', () => {
    let seen = '';
    const off = subscribeModelFix(() => { seen = currentModelFix()?.nodeId ?? ''; });
    requestModelFix('gen7', 5);
    off();
    expect(seen).toBe('gen7');
    expect(currentModelFix()).toEqual({ nodeId: 'gen7', at: 5 });
  });
});

// ── R1: run state, readiness, button ────────────────────────────────────────

describe('deriveRunState', () => {
  it('covers every state', () => {
    expect(deriveRunState({ ...base, runs: false })).toBe('idle');
    expect(deriveRunState({ ...base, running: true, status: 'error' })).toBe('running');
    expect(deriveRunState({ ...base, blockers: ['Add your Google API key'] })).toBe('needs-setup');
    expect(deriveRunState(base)).toBe('ready');
    expect(deriveRunState({ ...base, hasOutput: true })).toBe('done');
    expect(deriveRunState({ ...base, status: 'error', error: 'HTTP 500' })).toBe('failed:other');
    expect(deriveRunState({ ...base, status: 'error', error: UNAVAILABLE.error })).toBe('failed:model');
    const failure = modelFailureOf(apiErrorFrom('/x', 502, UNAVAILABLE))!;
    expect(deriveRunState({ ...base, status: 'error', error: 'Run 1: something', failure })).toBe('failed:model');
  });
  it('a reloaded card (idle, error text kept) stays failed:model; other kept errors do not block', () => {
    expect(deriveRunState({ ...base, status: 'idle', error: `Run 1: ${UNAVAILABLE.error}` })).toBe('failed:model');
    expect(deriveRunState({ ...base, status: 'idle', error: 'HTTP 500', hasOutput: true })).toBe('done');
    expect(lastRunModelFailed({ status: 'running', error: UNAVAILABLE.error })).toBe(false);
  });
  it('after picking another model, the old model failure no longer applies', () => {
    const failure = modelFailureOf(apiErrorFrom('/x', 502, { ...UNAVAILABLE, tried: [GENERATE_MODELS.nb2.apiModel] }))!;
    const error = `Run 1: Model unavailable (${GENERATE_MODELS.nb2.apiModel}). Use a key…`;
    expect(deriveRunState({ ...base, status: 'error', error, failure, model: GENERATE_MODELS.nb2.apiModel })).toBe('failed:model');
    expect(deriveRunState({ ...base, status: 'error', error, failure, model: GENERATE_MODELS.nb3.apiModel })).toBe('ready');
    expect(deriveRunState({ ...base, status: 'idle', error, model: GENERATE_MODELS.nb3.apiModel, blockers: ['needs a picture'] })).toBe('needs-setup');
    expect(failureConcerns(undefined, undefined, error)).toBe(true);
    expect(failureConcerns('m', undefined, 'Model unavailable')).toBe(true);
  });
  it('an old failure record does not matter once the card is no longer in error', () => {
    const failure = modelFailureOf(apiErrorFrom('/x', 502, UNAVAILABLE))!;
    expect(deriveRunState({ ...base, status: 'done', hasOutput: true, failure })).toBe('done');
  });
  it('model readiness: no key, unavailable, ready, unchecked', () => {
    expect(modelReadiness('ready', false, true)).toBe('no-key');
    expect(modelReadiness('failed:model', true, true)).toBe('unavailable');
    expect(modelReadiness('done', true, true)).toBe('ready');
    expect(modelReadiness('ready', true, false)).toBe('unchecked');
  });
});

describe('runButtonView', () => {
  const model = cardModel(mk('generate', 'g', { params: { model: 'nb2' } })); // R17 OPTIONS (GX-9/L6): new cards are NB3; this pins an NB2 card
  it('labels and actions per state', () => {
    expect(runButtonView('idle', { quickRun: false })).toMatchObject({ label: 'Open', action: 'open' });
    expect(runButtonView('needs-setup', { quickRun: true, blocker: 'Wire a prompt' })).toMatchObject({ label: 'Set up', action: 'open', tone: 'warn', title: 'Set up first: Wire a prompt' });
    expect(runButtonView('ready', { quickRun: true, model, usdLabel: '≈ $0.04' })).toMatchObject({ label: 'Run', action: 'run' });
    expect(runButtonView('ready', { quickRun: true, model, usdLabel: '≈ $0.04' }).title).toBe('Run on Nano Banana 2 (Google) · ≈ $0.04');
    expect(runButtonView('done', { quickRun: true })).toMatchObject({ label: 'Run', tone: 'done' });
    expect(runButtonView('running', { quickRun: true })).toMatchObject({ label: 'Running…', action: 'none' });
    expect(runButtonView('failed:other', { quickRun: true, error: 'HTTP 500' })).toMatchObject({ label: 'Retry', action: 'run', tone: 'bad' });
    expect(runButtonView('failed:model', { quickRun: true })).toMatchObject({ label: 'Fix model', action: 'fix-model' });
  });
  it('over the limit (or a panel that owns the run) opens the inspector instead of spending', () => {
    expect(runButtonView('ready', { quickRun: false })).toMatchObject({ label: 'Run', action: 'open' });
    expect(runButtonView('failed:other', { quickRun: false })).toMatchObject({ label: 'Retry', action: 'open' });
  });
});

describe('cardModel / provider', () => {
  it('Generate follows mode + model; providers carry the Google colour', () => {
    const nb2 = cardModel(mk('generate', 'g', { params: { model: 'nb2' } }))!;
    expect(nb2).toMatchObject({ apiModel: GENERATE_MODELS.nb2.apiModel, short: 'Nano Banana 2', provider: { id: 'google', color: '#4285F4' } });
    expect(cardModel(mk('generate', 'g', { params: { model: 'nb3' } }))!.short).toBe('Nano Banana 3');
    expect(cardModel(mk('generate', 'g', { params: { mode: 'text' } }))!.short).toBe('Gemini 3.8 Flash');
  });
  it('cards that call no model have none', () => {
    expect(cardModel(mk('import', 'i'))).toBeUndefined();
    expect(cardModel({ type: 'no-such-type', params: {} })).toBeUndefined();
  });
  it('short names fall back to the label, then the id', () => {
    expect(modelShortName('x-1', 'Model X · fast')).toBe('Model X');
    expect(modelShortName('x-1')).toBe('x-1');
  });
  it('alternatives = options whose model was not tried', () => {
    // R17 OPTIONS (GX-9/L6): every documented Google image model is an option (NB 2.1, Lite, Pro, 2.5 joined).
    expect(modelAlternatives({ tried: [GENERATE_MODELS.nb2.apiModel] }, 'nb2').map((a) => a.id)).toEqual(['nb3', 'nb21', 'lite', 'pro', 'nb25']);
    expect(modelAlternatives({ tried: UNAVAILABLE.tried }, 'nb2').map((a) => a.id)).toEqual(['nb21', 'lite', 'pro', 'nb25']);
    expect(modelAlternatives(undefined, 'nb3').map((a) => a.id)).toEqual(['nb21', 'nb2', 'lite', 'pro', 'nb25']);
  });
});

// ── R2: run target ──────────────────────────────────────────────────────────

describe('runTarget / quoteRun({ only })', () => {
  // gen1 → gen2 (chain), gen3 alone; none has run yet, so every Generate would run.
  const gens = () => [
    mk('generate', 'gen1', { params: { instruction: 'a red apple' } }),
    mk('generate', 'gen2', { params: { instruction: 'make it blue' } }),
    mk('generate', 'gen3', { params: { instruction: 'a pear' } }),
  ];
  const edges = [edge('gen1', 'gen2')];
  const ctx = { project: 'Shop', hasKey: true };

  it('no selection = the whole pipeline', () => {
    const q = quoteRun(gens(), edges, ctx);
    expect(q.target).toBeNull();
    expect(['gen1', 'gen2', 'gen3'].every((id) => q.nodes[id].action === 'run')).toBe(true);
  });
  it('a selected card brings its unmet upstream, nothing else', () => {
    const q = quoteRun(gens(), edges, { ...ctx, only: ['gen2'] });
    expect(q.target).toEqual(['gen1', 'gen2']);
    expect(q.nodes.gen3).toMatchObject({ action: 'skip', why: 'outside the run target' });
    expect(q.paidSkipped).toBe(0); // outside the target is not "up to date"
    const all = quoteRun(gens(), edges, ctx);
    expect(q.usd).toBeCloseTo(all.nodes.gen1.usd + all.nodes.gen2.usd, 6);
    expect(q.usd).toBeLessThan(all.usd);
  });
  it('done + unchanged upstream stops the walk', () => {
    const full = quoteRun(gens(), edges, ctx).nodes;
    full.gen1 = { ...full.gen1, action: 'skip' };
    expect(runTarget(['gen2'], gens(), edges, full)).toEqual(['gen2']);
  });
  it('empty or unknown selection = the whole pipeline (null)', () => {
    expect(runTarget([], gens(), edges, {})).toBeNull();
    expect(runTarget(['ghost'], gens(), edges, {})).toBeNull();
    expect(quoteRun(gens(), edges, { ...ctx, only: [] }).target).toBeNull();
  });
  it('a card that cannot run yet carries its blocker (needs-setup)', () => {
    const q = quoteRun([mk('generate', 'gen1', { params: { instruction: '' } })], [], ctx);
    expect(q.nodes.gen1.blocker).toBeTruthy();
  });
});

// ── R4 → runner: a model failure is recorded and stops the batch ────────────

describe('runGenerate on a model failure', () => {
  it('pays for ONE call, records the structured failure and throws the server sentence', async () => {
    const calls: string[] = [];
    const fetch = (async (url: string) => {
      calls.push(String(url));
      return { ok: false, status: 502, json: async () => UNAVAILABLE } as Response;
    }) as unknown as typeof globalThis.fetch;
    const deps: GenerateDeps = { fetch, toDataUrl: async () => PNG, project: () => ({ id: 'p1', name: 'Shop' }) };
    const node = mk('generate', 'gen1', { params: { instruction: 'a red apple', variantCount: 3, confirmAbove: 100 } });
    const ctx = {
      node, apiKey: 'fake', pictures: [], texts: {}, inputs: [] as RunInput[], progress: () => {}, stopped: () => false, warn: () => {},
      addVersion: (v: Partial<NodeVariant>) => ({ id: 'nv', createdAt: 0, label: '', ...v }) as NodeVariant,
    } as unknown as RunContext;
    await expect(runGenerate(ctx, deps)).rejects.toThrow(/Model unavailable/);
    expect(calls.filter((u) => u === '/api/pipeline/generate')).toHaveLength(1);
    expect(modelFailureFor('gen1')).toMatchObject({ code: 'model-unavailable', tried: UNAVAILABLE.tried });
  });
  it('a later run clears the record before calling again', async () => {
    noteModelFailure('gen1', modelFailureOf(apiErrorFrom('/x', 502, UNAVAILABLE))!);
    const fetch = (async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      if (url === '/api/pipeline/generate') return { ok: true, status: 200, json: async () => ({ dataUrl: PNG, model: 'gemini-3.1-flash-image' }) } as Response;
      return { ok: true, status: 200, json: async () => ({ fileName: `${body.stem}.png`, outputPath: `/x/${body.stem}.png`, url: `/generated/${body.stem}.png` }) } as Response;
    }) as unknown as typeof globalThis.fetch;
    const deps: GenerateDeps = { fetch, toDataUrl: async () => PNG, project: () => ({ id: 'p1', name: 'Shop' }) };
    const node = mk('generate', 'gen1', { params: { instruction: 'a red apple', confirmAbove: 100 } });
    const versions: unknown[] = [];
    const ctx = {
      node, apiKey: 'fake', pictures: [], texts: {}, inputs: [] as RunInput[], progress: () => {}, stopped: () => false, warn: () => {},
      addVersion: (v: Partial<NodeVariant>) => { versions.push(v); return { id: 'nv', createdAt: 0, label: '', ...v } as NodeVariant; },
    } as unknown as RunContext;
    await runGenerate(ctx, deps);
    expect(versions).toHaveLength(1);
    expect(modelFailureFor('gen1')).toBeUndefined();
  });
});
