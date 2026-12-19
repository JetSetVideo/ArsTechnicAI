// R12 FIX lane RUN — never drop a card from a run (loops), blocked cards + partial run, nothing-to-run reasons,
// AI writing Prompts as paid cards, NB3 route error shape, per-key unreachable models, text-model choices,
// the model that really answered. No network: fetch is faked and every paid call is counted.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { generatePlan, GENERATE_MODELS } from '@/lib/pipeline/generatePlan';
import { planBlockers, clearGenerateApprovals } from '@/lib/pipeline/runners/generate';
import {
  cardRuns, isAiWritingPrompt, isPaidNode, nothingToRunReason, orderForRun, partialRunIds, partialRunUsd, quoteRun, runLayers,
} from '@/lib/pipeline/runQuote';
import {
  answeredBy, apiErrorFrom, cardModel, clearModelFailure, clearUnreachableModels, deriveRunState, isModelUnreachable, modelBlocked,
  modelChoices, modelDisplayName, modelFailureFor, modelFailureOf, modelParamOf, ModelUnavailableError, noteModelFailure, untriedAlternatives,
} from '@/lib/pipeline/runState';
import { isNb3ModelUnavailable, nb3ErrorResponse } from '@/lib/nb3/errorShape';
import { registerRunner } from '@/lib/pipeline/runners';
import { usePipelineStore } from '../../stores/pipelineStore';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';

const mk = (type: string, id: string, p: Partial<PipelineNode> = {}): PipelineNode => ({
  id, type, stage: 'visual', title: p.title ?? id, slot: 0, status: 'idle', variants: [],
  ...p,
  params: { ...(PIPELINE_NODE_DEFS[type] ? defaultParams(PIPELINE_NODE_DEFS[type]) : {}), ...(p.params ?? {}) },
} as PipelineNode);
const textEdge = (from: string, to: string, toPort = 'context'): PipelineEdge => ({ id: `e-${from}-${to}`, from, fromPort: 'text', to, toPort, type: 'text' } as PipelineEdge);
const promptText = (id: string, text: string, p: Partial<PipelineNode> = {}) => mk('prompt', id, {
  ...p, params: { text, ...(p.params ?? {}) }, variants: [{ id: `${id}-v`, label: 'Prompt', text, createdAt: 1 } as never],
});

afterEach(() => { clearUnreachableModels(); ['g1', 'g2', 'p1', 'r1'].forEach(clearModelFailure); clearGenerateApprovals(); });

// ── LK1: /api/nb3/run error shape ──────────────────────────────────────────

describe('nb3ErrorResponse (LK1)', () => {
  const real404 = 'gemini-nano-banana-3: models/gemini-nano-banana-3 is not found for API version v1beta, or is not supported for generateContent.';
  it('turns the real 404 into the structured 502 model-unavailable shape', () => {
    const r = nb3ErrorResponse(404, real404);
    expect(r.status).toBe(502);
    expect(r.body).toMatchObject({ code: 'model-unavailable', tried: ['gemini-nano-banana-3'] });
    expect(r.body.error).toMatch(/^Model unavailable \(gemini-nano-banana-3\)/);
    expect(r.body.suggestion).toMatch(/Nano Banana 2/);
    // …which the client turns into a ModelUnavailableError (card → Fix model).
    const err = apiErrorFrom('Nano Banana 3', r.status, r.body);
    expect(err).toBeInstanceOf(ModelUnavailableError);
    expect(modelFailureOf(err)?.tried).toEqual(['gemini-nano-banana-3']);
  });
  it('also for 400 not supported and 403 model permission', () => {
    expect(isNb3ModelUnavailable(400, 'gemini-nano-banana-3: model is not supported for this API')).toBe(true);
    expect(isNb3ModelUnavailable(403, 'gemini-nano-banana-3: The caller does not have permission to access the model')).toBe(true);
  });
  it('keeps key, quota and other failures as they are (no Fix model)', () => {
    expect(nb3ErrorResponse(401, 'gemini-nano-banana-3: API key not valid')).toEqual({ status: 401, body: { error: 'gemini-nano-banana-3: API key not valid' } });
    expect(nb3ErrorResponse(403, 'gemini-nano-banana-3: API key not valid. Please pass a valid API key.').status).toBe(403);
    expect(nb3ErrorResponse(429, 'gemini-nano-banana-3: quota exceeded').body.code).toBeUndefined();
    expect(nb3ErrorResponse(502, 'gemini-nano-banana-3 returned no image').body).toEqual({ error: 'gemini-nano-banana-3 returned no image' });
    expect(modelFailureOf(apiErrorFrom('Nano Banana 3', 401, { error: 'x' }))).toBeNull();
  });
});

// ── LK2 / PWR-1: loops are never dropped ───────────────────────────────────

describe('runLayers / quoteRun with a loop of wires (LK2, PWR-1)', () => {
  // Style → Hero → Scene → Shot → Style (loop), Shot → Generate; Mood → Generate2 (outside the loop).
  const loopScene = () => {
    const nodes = [
      promptText('style', 'oil', { title: 'Style' }), promptText('hero', 'fox', { title: 'Hero' }),
      promptText('scene', 'alley', { title: 'Scene' }), promptText('shot', 'wide', { title: 'Shot' }),
      mk('generate', 'g1', { title: 'Hero NB2' }), promptText('mood', 'warm', { title: 'Mood' }), mk('generate', 'g2', { title: 'Mood NB2' }),
    ];
    const edges = [
      textEdge('style', 'hero'), textEdge('hero', 'scene'), textEdge('scene', 'shot'), textEdge('shot', 'style'),
      textEdge('shot', 'g1', 'prompt'), textEdge('mood', 'g2', 'prompt'),
    ];
    return { nodes, edges };
  };
  it('orders every card; the loop and what waits for it come last with a reason', () => {
    const { nodes, edges } = loopScene();
    const { layers, unorderable } = orderForRun(nodes, edges, () => 0);
    expect(layers.flat().sort()).toEqual(nodes.map((n) => n.id).sort());
    expect(runLayers(nodes, edges, () => 0).flat()).toHaveLength(nodes.length);
    expect(unorderable.get('style')).toBe('in a loop of wires: Style → Hero → Scene → Shot → Style');
    expect(unorderable.get('g1')).toMatch(/^waits for Style, which is in a loop/);
    expect(unorderable.has('g2')).toBe(false);
  });
  it('quotes the Generate behind the loop as blocked (never 0 cards); the rest still runs', () => {
    const { nodes, edges } = loopScene();
    const q = quoteRun(nodes, edges);
    expect(q.nodes.g1).toMatchObject({ action: 'run', blockKind: 'loop', usd: 0 });
    expect(q.nodes.g1.blockedUsd).toBeGreaterThan(0);
    expect(q.blocked.map((b) => b.id)).toEqual(['g1']); // Prompts never run: not listed
    expect(q.runnable).toBe(1);
    expect(q.usd).toBeCloseTo(q.nodes.g2.usd);
    const sel = quoteRun(nodes, edges, { only: ['g1'] });
    expect(sel.target).toContain('g1');
    expect(sel.blocked.map((b) => b.id)).toEqual(['g1']);
    expect(nothingToRunReason(sel, nodes, ['g1'])).toBeNull(); // blocked ≠ nothing: the refusal explains it
  });
  it('without the loop the same Generate simply runs', () => {
    const { nodes, edges } = loopScene();
    const q = quoteRun(nodes, edges.filter((e) => e.id !== 'e-shot-style'));
    expect(q.blocked).toEqual([]);
    expect(q.runnable).toBe(2);
  });
  it('an AI writing Prompt inside a loop is itself blocked as a loop member', () => {
    const { nodes, edges } = loopScene();
    nodes[0] = promptText('style', 'oil', { title: 'Style', params: { text: 'oil', generationMode: 'refine' } });
    const q = quoteRun(nodes, edges);
    expect(q.nodes.style).toMatchObject({ blockKind: 'loop' });
    expect(q.nodes.style.blocker).toMatch(/^in a loop of wires: Style → Hero/);
  });
});

// ── LK3: blocked cards + partial run ───────────────────────────────────────

describe('model-blocked cards and the partial run (LK3)', () => {
  const scene = () => {
    const nodes = [
      promptText('p', 'a fox'), mk('generate', 'g1', { title: 'Hero NB3', params: { model: 'nb2' } }),
      mk('generate', 'g2', { title: 'Hero NB2' }), mk('generate', 'g3', { title: 'Edit of NB3' }),
    ];
    const edges = [textEdge('p', 'g1', 'prompt'), textEdge('p', 'g2', 'prompt'),
      { id: 'e-g1-g3', from: 'g1', fromPort: 'out', to: 'g3', toPort: 'pictures', type: 'image' } as PipelineEdge];
    nodes[3].params.instruction = 'make it night';
    return { nodes, edges };
  };
  it('a model block is listed, priced aside, never in usd; downstream is left out of the partial run', () => {
    const { nodes, edges } = scene();
    const q = quoteRun(nodes, edges, { modelBlock: (n) => (n.id === 'g1' ? 'model unavailable to your key' : undefined) });
    // g3 edits g1's picture, which will not come: it is blocked too (set up first — wired but empty).
    expect(q.blocked.map((b) => [b.id, b.blockKind])).toEqual([['g1', 'model'], ['g3', 'setup']]);
    expect(q.blockedUsd).toBeGreaterThan(0);
    const rest = partialRunIds(q, edges);
    expect(rest).toEqual(['g2']);
    expect(partialRunUsd(q, rest)).toBeCloseTo(q.nodes.g2.usd);
    expect(q.usd).toBeCloseTo(q.nodes.g2.usd);
  });
  it('nothing blocked → the partial run is the whole run', () => {
    const { nodes, edges } = scene();
    const q = quoteRun(nodes, edges);
    expect(q.blocked).toEqual([]);
    expect(partialRunIds(q, edges).sort()).toEqual(['g1', 'g2', 'g3']);
  });
});

// ── NB-02 / NB-03 / PWR-6 / SF-10: disabled with a reason ──────────────────

describe('nothingToRunReason', () => {
  it('empty canvas, hand-written / imported selection, everything up to date', () => {
    expect(nothingToRunReason(quoteRun([], []), [], [])).toBe('Add a card first — nothing to run');
    const p = promptText('p', 'hello');
    expect(nothingToRunReason(quoteRun([p], [], { only: ['p'] }), [p], ['p'])).toMatch(/^Prompt cards are written by hand — nothing to run/);
    const imp = mk('import', 'i');
    expect(nothingToRunReason(quoteRun([imp], [], { only: ['i'] }), [imp], ['i'])).toMatch(/^Import cards hold your files/);
    expect(nothingToRunReason(quoteRun([p, imp], []), [p, imp], [])).toMatch(/^These cards are written or imported by hand/);
  });
  it('is null when something runs, and says up to date when all is done', () => {
    const p = promptText('p', 'a fox');
    const g = mk('generate', 'g1');
    const edges = [textEdge('p', 'g1', 'prompt')];
    expect(nothingToRunReason(quoteRun([p, g], edges), [p, g], [])).toBeNull();
    const fake = { ...quoteRun([p, g], edges), runnable: 0, blocked: [], paidSkipped: 1 };
    expect(nothingToRunReason(fake, [p, g], [])).toMatch(/^Everything is up to date/);
  });
});

// ── L3: AI writing Prompts are paid, runnable cards ─────────────────────────

describe('AI writing Prompt (L3)', () => {
  it('hand-written stays free and never runs; a writing mode runs at the Gemini text price on its model', () => {
    const hand = promptText('p1', 'a fox');
    expect(cardRuns(hand)).toBe(false);
    expect(isAiWritingPrompt(hand)).toBe(false);
    expect(cardModel(hand)).toBeUndefined();
    const writing = promptText('p1', 'a fox', { params: { generationMode: 'generate', model: 'gemini-3.7-flash' } });
    expect(cardRuns(writing)).toBe(true);
    expect(isPaidNode(writing)).toBe(true);
    expect(cardModel(writing)).toMatchObject({ apiModel: 'gemini-3.7-flash', short: 'Gemini 3.7 Flash' });
    const q = quoteRun([writing], []);
    expect(q.nodes.p1).toMatchObject({ action: 'run', paid: true, runs: 1 });
    expect(q.usd).toBeGreaterThan(0);
    expect(q.usd).toBeLessThan(0.05);
    expect(q.summary).toMatch(/^1 paid card · 1 run/);
  });
  it('legacy import and unknown types never run', () => {
    expect(cardRuns(mk('nope-type', 'x'))).toBe(false);
  });
});

// ── LK9: models a key could not reach ──────────────────────────────────────

describe('per-key unreachable models (LK9)', () => {
  const failure = modelFailureOf(apiErrorFrom('/api/nb3/run', 502, nb3ErrorResponse(404, 'x is not found').body))!;
  it('remembers the tried models for that key only', () => {
    noteModelFailure('g1', failure, 'key-A');
    expect(isModelUnreachable('gemini-nano-banana-3', 'key-A')).toBe(true);
    expect(isModelUnreachable('gemini-nano-banana-3', 'key-B')).toBe(false);
    expect(isModelUnreachable(GENERATE_MODELS.nb2.apiModel, 'key-A')).toBe(false);
    noteModelFailure('g1', failure); // no key: card record only
    expect(isModelUnreachable('gemini-nano-banana-3', undefined)).toBe(false);
  });
  it('a card switched back to a model this key failed on is blocked again, even after a success', () => {
    noteModelFailure('g1', failure, 'key-A');
    clearModelFailure('g1'); // the card later ran on NB2 (record cleared on success)
    const back = mk('generate', 'g1', { status: 'done', params: { model: 'nb3' }, variants: [{ id: 'v', createdAt: 1 } as never] });
    expect(modelBlocked(back, 'key-A')).toBe(true);
    expect(modelBlocked(back, 'key-B')).toBe(false);
    expect(modelBlocked({ ...back, params: { model: 'nb2' } }, 'key-A')).toBe(false);
    expect(deriveRunState({ runs: true, running: false, status: 'done', blockers: [], hasOutput: true, model: 'gemini-nano-banana-3', unreachable: true })).toBe('failed:model');
    expect(modelFailureFor('g1')).toBeUndefined();
  });
});

// ── LK4 / LK8 / PWR-7 / A11 / NB-11: model choices ─────────────────────────

describe('model choices', () => {
  it('text-mode Generate picks its text model (plan + card) and offers the untried text models', () => {
    const g = mk('generate', 'g1', { params: { mode: 'text', textModel: 'gemini-3.7-flash', instruction: 'describe' } });
    expect(generatePlan(g, []).call.model).toBe('gemini-3.7-flash');
    expect(generatePlan(g, []).modelLabel).toMatch(/^Gemini 3\.7 Flash/);
    expect(cardModel(g)?.apiModel).toBe('gemini-3.7-flash');
    expect(modelParamOf(g)).toBe('textModel');
    const def = mk('generate', 'g2', { params: { mode: 'text' } });
    expect(generatePlan(def, []).call.model).toBe('gemini-3.8-flash');
    const f = { tried: ['gemini-3.8-flash'] };
    const choices = modelChoices(def, { failure: f });
    expect(choices.map((c) => [c.id, c.tried])).toEqual([['gemini-3.8-flash', true], ['gemini-3.7-flash', false], ['gemini-3.6-flash', false], ['gemini-3.5-flash', false]]);
    expect(untriedAlternatives(def, choices).map((c) => c.id)).toEqual(['gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash']);
  });
  // R16 H1: Nano Banana 3 makes pictures from words, so no choice "needs a picture" any more.
  it('image mode marks tried models; no model needs a picture', () => {
    // R17 OPTIONS (GX-9/L6): every documented Google image model is a choice (menu order: NB3 first); this card is an NB2 card.
    const g = mk('generate', 'g1', { params: { model: 'nb2' } });
    const choices = modelChoices(g, { failure: { tried: ['gemini-3.1-flash-image'] }, hasPicture: false });
    expect(choices.map((c) => [c.id, c.tried])).toEqual([['nb3', false], ['nb21', false], ['nb2', true], ['lite', false], ['pro', false], ['nb25', false]]);
    expect(choices.every((c) => c.needs === undefined)).toBe(true);
    expect(untriedAlternatives(g, choices).map((c) => c.id)).toEqual(['nb3', 'nb21', 'lite', 'pro', 'nb25']);
    expect(modelChoices(g, { hasPicture: true })[1].needs).toBeUndefined();
    expect(modelChoices(mk('resize', 'r1'))).toEqual([]);
  });
  it('the Prompt AI writing model is its params.model', () => {
    const p = promptText('p1', 'x', { params: { generationMode: 'merge', model: 'gemini-3.8-flash' } });
    expect(modelParamOf(p)).toBe('model');
    expect(modelChoices(p, { failure: { tried: ['gemini-3.8-flash'] } }).filter((c) => !c.tried)).toHaveLength(3);
  });
  it('names the ids users see (NB-11)', () => {
    expect(modelDisplayName('gemini-3.1-flash-image')).toBe('Nano Banana 2 (gemini-3.1-flash-image)');
    expect(modelDisplayName('gemini-3.7-flash')).toBe('Gemini 3.7 Flash (gemini-3.7-flash)');
    expect(modelDisplayName('mystery-1')).toBe('mystery-1');
  });
});

// ── LK5: the model that answered ───────────────────────────────────────────

describe('answeredBy (LK5)', () => {
  const g = mk('generate', 'g1', { params: { mode: 'text' } });
  it('names a fallback model, from meta.model or meta.writtenBy', () => {
    const v = (meta: Record<string, unknown>) => ({ ...g, variants: [{ id: 'v', createdAt: 1, meta } as never] });
    expect(answeredBy(v({ model: 'gemini-3.7-flash' }), cardModel(g))?.short).toBe('Gemini 3.7 Flash');
    expect(answeredBy(v({ writtenBy: 'models/gemini-3.6-flash' }), cardModel(g))?.apiModel).toBe('gemini-3.6-flash');
  });
  it('an older version made before a model switch is not a fallback', () => {
    const asked37 = { ...g, variants: [{ id: 'v', createdAt: 1, paramsSnapshot: { mode: 'text', textModel: 'gemini-3.7-flash' }, meta: { model: 'gemini-3.7-flash' } } as never] };
    expect(answeredBy(asked37, cardModel(g))).toBeUndefined(); // card now asks 3.8; the version was asked of 3.7
    const fell = { ...g, variants: [{ id: 'v', createdAt: 1, paramsSnapshot: { mode: 'text' }, meta: { model: 'gemini-3.6-flash' } } as never] };
    expect(answeredBy(fell, cardModel(g))?.apiModel).toBe('gemini-3.6-flash');
  });
  it('says nothing when the asked model answered, or when unknown', () => {
    expect(answeredBy({ type: 'generate', variants: [{ id: 'v', createdAt: 1, meta: { model: 'gemini-3.8-flash' } } as never] }, cardModel(g))).toBeUndefined();
    expect(answeredBy({ type: 'generate', variants: [] }, cardModel(g))).toBeUndefined();
    expect(answeredBy({ type: 'generate', variants: [{ id: 'v', createdAt: 1, meta: { model: 'x' } } as never] }, undefined)).toBeUndefined();
  });
});

// ── C4: one save-folder blocker merge ──────────────────────────────────────

describe('planBlockers (C4)', () => {
  it('adds the folder problem once, keeps plan blockers', () => {
    const g = mk('generate', 'g1', { params: { instruction: 'a fox', saveTo: 'folder', folder: 'relative/path' } });
    const plan = { ...generatePlan(g, []), blockers: ['Wire a prompt'] };
    const b = planBlockers(plan, g.params);
    expect(b).toHaveLength(2);
    expect(b[0]).toBe('Wire a prompt');
    expect(b[1]).toMatch(/full path/i);
    expect(planBlockers({ ...plan, blockers: [b[1]] }, g.params)).toEqual([b[1]]); // never twice
    const ok = mk('generate', 'g2', { params: { instruction: 'a fox' } });
    expect(planBlockers(generatePlan(ok, []), ok.params)).toEqual(generatePlan(ok, []).blockers);
  });
});

// ── Store: runAll never sends a blocked card; runNode records any runner's model failure ──

describe('store guards', () => {
  const reset = () => usePipelineStore.setState({ nodes: [], edges: [], pendingEdge: null, selectedId: null, runningNodeIds: [], isRunning: false } as never);
  beforeEach(reset);
  afterEach(() => vi.unstubAllGlobals());

  it('runAll skips the model-blocked Generate (0 paid calls for it) and runs the other one', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', (async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      calls.push(`${url}:${body.prompt ?? body.stem ?? ''}`);
      const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data }) as Response;
      if (url === '/api/pipeline/generate') return ok({ dataUrl: 'data:image/png;base64,iVBORw0KGgo=', model: 'gemini-3.1-flash-image' });
      return ok({ fileName: `${body.stem}.png`, url: `/generated/${body.stem}.png` });
    }) as unknown as typeof fetch);
    const st = usePipelineStore.getState();
    const a = st.addNode('generate')!.id;
    const b = usePipelineStore.getState().addNode('generate')!.id;
    usePipelineStore.getState().setParam(a, 'instruction', 'blocked one');
    usePipelineStore.getState().setParam(b, 'instruction', 'free one');
    usePipelineStore.getState().setParam(a, 'model', 'nb2'); // R17 OPTIONS (GX-9/L6): new cards default to NB3; this test is about an NB2 card
    noteModelFailure(a, modelFailureOf(apiErrorFrom('/x', 502, { error: 'Model unavailable (gemini-3.1-flash-image).', code: 'model-unavailable', tried: ['gemini-3.1-flash-image'] }))!, 'k');
    // The key failed on Nano Banana 2, so every nb2 card is blocked for this key (LK9): b asks the text model instead.
    usePipelineStore.getState().setParam(b, 'mode', 'text');
    const r = await usePipelineStore.getState().runAll('k');
    expect(r.status).toBe('ran');
    if (r.status === 'ran') expect(r.quote.blocked.map((x) => x.id)).toEqual([a]);
    expect(calls.filter((c) => c.startsWith('/api/pipeline/generate')).map((c) => c.split(':')[1])).toHaveLength(1);
    expect(calls.some((c) => c.includes('blocked one'))).toBe(false);
    clearModelFailure(a);
  });

  it('runNode turns a runner\'s ModelUnavailableError into the card record + key memory', async () => {
    registerRunner('image-expand', async () => { throw apiErrorFrom('Nano Banana 3', 502, nb3ErrorResponse(404, 'not found').body); });
    const id = usePipelineStore.getState().addNode('image-expand')!.id;
    await usePipelineStore.getState().runNode(id, 'key-Z');
    const node = usePipelineStore.getState().nodes.find((n) => n.id === id)!;
    expect(node.status).toBe('error');
    expect(modelFailureFor(id)?.tried).toEqual(['gemini-nano-banana-3']);
    expect(isModelUnreachable('gemini-nano-banana-3', 'key-Z')).toBe(true);
    clearModelFailure(id);
  });
});

// ── LK6: AI writing / Improve failures are structured ─────────────────────

describe('Prompt AI writing + Improve model failures (LK6)', () => {
  const fail = (async () => new Response(JSON.stringify({ error: 'Model unavailable (gemini-3.8-flash).', code: 'model-unavailable', tried: ['gemini-3.8-flash'] }), { status: 502 })) as unknown as typeof fetch;
  const plain = (async () => new Response(JSON.stringify({ error: 'The model hiccuped' }), { status: 500 })) as unknown as typeof fetch;
  it('requestScriptDraft: model failure → ModelUnavailableError (prompt unchanged); other → plain', async () => {
    const { requestScriptDraft } = await import('@/lib/pipeline/scriptComposition');
    const err = await requestScriptDraft({ prompt: 'x', model: 'gemini-3.8-flash' }, 'k', fail).catch((e) => e);
    expect(modelFailureOf(err)?.tried).toEqual(['gemini-3.8-flash']);
    expect(err.message).toMatch(/unchanged/);
    const other = await requestScriptDraft({ prompt: 'x' }, 'k', plain).catch((e) => e);
    expect(modelFailureOf(other)).toBeNull();
    expect(other.message).toBe('The model hiccuped — your prompt is unchanged.');
  });
  it('improvePrompt sends the card model and fails structured', async () => {
    const { improvePrompt, improveRequestBody } = await import('@/lib/pipeline/runners/prompt');
    expect(improveRequestBody({ text: 'a', negative: '', model: 'gemini-3.7-flash' }, 'k').model).toBe('gemini-3.7-flash');
    expect(improveRequestBody({ text: 'a', negative: '' }, 'k').model).toBeUndefined();
    const err = await improvePrompt({ text: 'a fox', negative: '' }, 'k', fail).catch((e) => e);
    expect(modelFailureOf(err)).not.toBeNull();
    const other = await improvePrompt({ text: 'a fox', negative: '' }, 'k', plain).catch((e) => e);
    expect(modelFailureOf(other)).toBeNull();
  });
});

describe('runner blockers in the quote (L3 setup)', () => {
  it('a paid card whose runner says why it cannot run is listed blocked (setup), never priced', () => {
    registerRunner('image-expand', async () => undefined, { blocker: (n) => (n.params.sources ? undefined : 'Wire a picture first') });
    const x = mk('image-expand', 'x1', { title: 'Expand' });
    const q = quoteRun([x], []);
    expect(q.blocked).toEqual([expect.objectContaining({ id: 'x1', blockKind: 'setup', blocker: 'Wire a picture first' })]);
    expect(q.usd).toBe(0);
    const ok = quoteRun([{ ...x, params: { ...x.params, sources: 'a.png' } }], []);
    expect(ok.blocked).toEqual([]);
    expect(ok.runnable).toBe(1);
  });
});
