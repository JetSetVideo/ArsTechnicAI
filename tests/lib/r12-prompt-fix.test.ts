/**
 * R12 FIX lane PROMPT — load-path conversion (L1), downstream tag expansion (L2), AI writing runner (L3), missing-card
 * tags kept (PWR-2/NB-14/SF-9/L4), `@` picker + typed `@Title` (NB-05), dropped moodboard wire notice (L5), distinct
 * converted titles (L6), unfilled {variables} block (L10), chip keyboard move (A16), clean tag removal (PWR-12),
 * convergence guard (C2), inbound wire types (C8), emptyInputs by id (C5). No paid call: every fetch is a stub.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('uuid', () => ({ v4: () => `id-${Math.random().toString(36).slice(2, 10)}` }));

import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import {
  atQueryBefore, dropScriptTags, makeScriptTagToken, moveScriptTag, removeScriptTag, syncScriptTagsWithParents,
} from '@/lib/pipeline/scriptComposition';
import { isWrittenOutput, missingTagIds, promptBrief, syncPromptTags, tagCandidates } from '@/lib/pipeline/promptTags';
import { droppedWiresNotice, migrateScriptCards } from '@/lib/pipeline/promptTagsMigration';
import { consistentPromptGraph, installPromptGraphSync } from '@/lib/pipeline/promptTagsSync';
import { wireText, wiredPromptVars } from '@/lib/pipeline/promptVars';
import { runPromptWriting, writingRequest, writtenText } from '@/lib/pipeline/runners/prompt';
import { generatePlan, runInputsFromGraph } from '@/lib/pipeline/generatePlan';
import { ModelUnavailableError, modelFailureFor } from '@/lib/pipeline/runState';
import type { RunContext } from '@/lib/pipeline/runners';

const tag = makeScriptTagToken;

function card(id: string, type: string, text: string, extra: Partial<PipelineNode> = {}): PipelineNode {
  return {
    id, type, stage: 'visual', title: id.toUpperCase(), slot: 0,
    params: type === 'prompt' ? { text } : {},
    variants: text ? [{ id: `${id}-v`, label: 'v', text, createdAt: 0 } as never] : [],
    activeVariantId: text ? `${id}-v` : undefined, status: 'idle', ...extra,
  } as PipelineNode;
}

function wire(from: string, to: string, toPort = 'context', fromPort = 'text', type = 'text'): PipelineEdge {
  return { id: `${from}>${to}:${toPort}`, from, fromPort, to, toPort, type } as PipelineEdge;
}

// ── Tag text helpers ─────────────────────────────────────────────────────────

describe('tag removal keeps the text clean (PWR-12)', () => {
  it('drops a leading tag with the line break it was inserted with', () => {
    expect(dropScriptTags(`${tag('hero')}\n${tag('style')} walking`, (id) => id === 'hero')).toBe(`${tag('style')} walking`);
  });
  it('joins words around a mid-sentence tag with one space, none before punctuation', () => {
    expect(dropScriptTags(`a ${tag('x')} b`, (id) => id === 'x')).toBe('a b');
    expect(dropScriptTags(`meets ${tag('x')}. Use`, (id) => id === 'x')).toBe('meets. Use');
    expect(removeScriptTag(`end ${tag('x')}`, 'x')).toBe('end');
  });
  it('leaves text without that tag untouched', () => {
    expect(dropScriptTags(`a ${tag('y')} b`, (id) => id === 'x')).toBe(`a ${tag('y')} b`);
  });
});

describe('syncScriptTagsWithParents — keep + typed @Title (L4, NB-05)', () => {
  it('keeps a tag the keep rule asks for although it is not wired', () => {
    expect(syncScriptTagsWithParents(`a ${tag('ghost')}`, [], { keep: (id) => id === 'ghost' })).toBe(`a ${tag('ghost')}`);
  });
  it('still drops an unwired tag the keep rule does not cover', () => {
    expect(syncScriptTagsWithParents(`a ${tag('gone')} b`, [])).toBe('a b');
  });
  it('turns a typed @Title into the new tag instead of appending one (case-insensitive)', () => {
    const out = syncScriptTagsWithParents('warm painterly style, @light', ['l1'], { titleOf: () => 'Light' });
    expect(out).toBe(`warm painterly style, ${tag('l1')}`);
  });
  it('appends when the title is not typed, and never matches a longer word', () => {
    expect(syncScriptTagsWithParents('@lights on', ['l1'], { titleOf: () => 'Light' })).toBe(`@lights on\n${tag('l1')}`);
  });
});

describe('moveScriptTag — keyboard move of a chip (A16)', () => {
  const raw = `one ${tag('t')} two\nthree`;
  it('swaps with the next / previous word, keeping the separators', () => {
    expect(moveScriptTag(raw, 't', 1)).toBe(`one two ${tag('t')}\nthree`);
    expect(moveScriptTag(raw, 't', -1)).toBe(`${tag('t')} one two\nthree`);
  });
  it('returns the same text at either end or for an unknown tag', () => {
    expect(moveScriptTag(tag('t'), 't', -1)).toBe(tag('t'));
    expect(moveScriptTag(raw, 'nope', 1)).toBe(raw);
  });
});

describe('atQueryBefore — the @ picker trigger (NB-05)', () => {
  it('finds the query after an @ that starts a word', () => {
    expect(atQueryBefore('style, @li')).toBe('li');
    expect(atQueryBefore('@')).toBe('');
    expect(atQueryBefore('« @Lumière')).toBe('Lumière');
  });
  it('ignores e-mail addresses and text without @', () => {
    expect(atQueryBefore('mail me@home')).toBeNull();
    expect(atQueryBefore('plain words')).toBeNull();
  });
});

// ── Graph helpers ────────────────────────────────────────────────────────────

describe('syncPromptTags keeps tags to deleted cards (missing chip, L4/PWR-2/SF-9)', () => {
  it('keeps a tag whose card is gone, and reports it missing', () => {
    const scene = card('scene', 'prompt', `wide shot ${tag('deadbeef')}`);
    expect(syncPromptTags([scene], [])).toEqual([scene]);
    expect(missingTagIds(promptBrief(scene), [scene])).toEqual(['deadbeef']);
  });
  it('deleting a source card (node + wire gone) leaves its tag as a missing tag', () => {
    const scene = card('scene', 'prompt', `${tag('hero')} walking`);
    const out = syncPromptTags([scene], []);
    expect(promptBrief(out[0])).toBe(`${tag('hero')} walking`);
  });
  it('an existing card that is only unwired loses its tag (with its separator)', () => {
    const hero = card('hero', 'prompt', 'a knight');
    const scene = card('scene', 'prompt', `${tag('hero')}\nwalking`);
    expect(promptBrief(syncPromptTags([hero, scene], [])[1])).toBe('walking');
  });
});

describe('tagCandidates — what the @ picker offers (NB-05)', () => {
  const nodes = [
    card('self', 'prompt', ''), card('light', 'prompt', 'rim light', { title: 'Lumière' }),
    card('style', 'prompt', 'oil', { title: 'Style' }), card('down', 'prompt', '', { title: 'Shot' }),
    card('gen', 'generate', '', { title: 'Light Gen' }),
  ];
  const edges = [wire('style', 'self'), wire('self', 'down')];
  it('lists wired cards first, then other Prompt cards; never itself, a downstream card or a non-Prompt', () => {
    expect(tagCandidates('self', nodes, edges).map((c) => [c.nodeId, c.wired])).toEqual([['style', true], ['light', false]]);
  });
  it('filters by title, accent- and case-insensitive', () => {
    expect(tagCandidates('self', nodes, edges, 'lumi').map((c) => c.nodeId)).toEqual(['light']);
    expect(tagCandidates('self', nodes, edges, 'zzz')).toEqual([]);
  });
});

describe('Write Script conversion — titles, wire types, dropped wires (L5, L6, C8)', () => {
  const legacy = (id: string, title = 'Write Script') => ({ ...card(id, 'script-gen', 'INT. KITCHEN'), title, params: { logline: 'A keeper' } }) as PipelineNode;
  it('titles default cards "Script", numbered when the title is taken, custom titles kept', () => {
    const out = migrateScriptCards([legacy('a'), legacy('b'), legacy('c', 'Act two'), card('p', 'prompt', 'x', { title: 'Script' })], []);
    expect(out.nodes.map((n) => n.title)).toEqual(['Script 2', 'Script 3', 'Act two', 'Script']);
    expect(out.nodes[0].params.logline).toBe('A keeper');
  });
  it('re-attached inbound wires are typed text; the moodboard wire is dropped and announced', () => {
    const out = migrateScriptCards([legacy('s'), card('log', 'logline-gen', 'x'), card('mood', 'moodboard-gen', '')], [
      wire('log', 's', 'logline', 'logline', 'script'), wire('mood', 's', 'moodboard', 'images', 'image-set'),
    ]);
    expect(out.edges).toEqual([expect.objectContaining({ to: 's', toPort: 'context', type: 'text' })]);
    expect(out.droppedFrom).toEqual(['Script']);
    expect(droppedWiresNotice(out)?.title).toBe('Script: 1 picture wire removed');
    expect(droppedWiresNotice({ droppedWires: 0, droppedFrom: [] })).toBeNull();
  });
  it('consistentPromptGraph carries the notice', () => {
    const g = consistentPromptGraph([legacy('s'), card('mood', 'moodboard-gen', '')], [wire('mood', 's', 'moodboard', 'images', 'image-set')]);
    expect(g.notice?.detail).toMatch(/takes no pictures/);
    expect(consistentPromptGraph([card('p', 'prompt', 'x')], []).notice).toBeNull();
  });
});

describe('installPromptGraphSync — load path (L1) and convergence guard (C2)', () => {
  function fakeStore(initial: { nodes: PipelineNode[]; edges: PipelineEdge[]; isLoadingProject?: boolean }) {
    let state = initial;
    const listeners = new Set<(s: typeof state, p: typeof state) => void>();
    let writes = 0;
    return {
      getState: () => state,
      setState: (partial: Partial<typeof state>) => {
        writes += 1;
        if (writes > 50) throw new Error('loop');
        const prev = state; state = { ...state, ...partial };
        listeners.forEach((l) => l(state, prev));
      },
      subscribe: (l: (s: typeof state, p: typeof state) => void) => { listeners.add(l); return () => listeners.delete(l); },
      writes: () => writes,
    };
  }
  it('converts a Write Script card set while loading as soon as the load finishes', () => {
    const store = fakeStore({ nodes: [], edges: [], isLoadingProject: true });
    installPromptGraphSync(store);
    store.setState({ nodes: [{ ...card('s', 'script-gen', 'x'), title: 'Write Script' }] });
    expect(store.getState().nodes[0].type).toBe('script-gen'); // still loading: untouched
    store.setState({ isLoadingProject: false });
    expect(store.getState().nodes[0]).toMatchObject({ type: 'prompt', title: 'Script' });
  });
  it('tells the user about a dropped moodboard wire', () => {
    const notify = vi.fn();
    const store = fakeStore({ nodes: [], edges: [] });
    installPromptGraphSync(store, { notify });
    store.setState({ nodes: [card('s', 'script-gen', 'x'), card('m', 'moodboard-gen', '')], edges: [wire('m', 's', 'moodboard', 'images', 'image-set')] });
    expect(notify).toHaveBeenCalledWith(expect.stringMatching(/1 picture wire removed/), expect.any(String));
  });
  it('never loops on a malformed graph (one write per outside change at most)', () => {
    const warn = vi.fn();
    const store = fakeStore({ nodes: [], edges: [] });
    installPromptGraphSync(store, { warn });
    const bad = { ...wire('x', 'p'), from: { not: 'a string' } } as unknown as PipelineEdge;
    expect(() => store.setState({ nodes: [card('p', 'prompt', 'hello')], edges: [bad] })).not.toThrow();
    expect(store.writes()).toBeLessThanOrEqual(2);
  });
});

// ── Downstream text (L2) ─────────────────────────────────────────────────────

describe('wireText — what a Prompt sends to ANY card (L2)', () => {
  const style = card('style', 'prompt', 'oil painting');
  const scene = card('scene', 'prompt', `A {who} meets ${tag('style')} ${tag('ghost')}. {bg}`, {
    params: { text: '', lists: { bg: ['white'] } },
  });
  const who = card('who', 'prompt', 'a fox');
  const edges = [wire('style', 'scene'), wire('who', 'scene', 'var:who')];
  it('expands tags, fills wired variables, skips missing cards, leaves list variables', () => {
    const out = wireText(scene, scene.variants[0], [style, scene, who], edges);
    expect(out).not.toContain('@{script:');
    expect(out).toBe('A a fox meets oil painting. {bg}');
  });
  it('passes other cards through unchanged', () => {
    const log = card('log', 'logline-gen', `raw ${tag('x')}`);
    expect(wireText(log, log.variants[0], [log], [])).toBe(`raw ${tag('x')}`);
  });
});

describe('store — a Shot List fed by a tagged Prompt never receives raw tokens (L2)', () => {
  beforeEach(() => usePipelineStore.setState({ nodes: [], edges: [], runningNodeIds: [], pendingEdge: null } as never));
  afterEach(() => vi.unstubAllGlobals());
  it('sends the expanded words in the request body', async () => {
    const bodies: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(String(init.body));
      return new Response(JSON.stringify({ text: 'SHOT 1' }), { status: 200 });
    }));
    const st = usePipelineStore.getState();
    const logline = st.addNode('prompt')!;
    const script = st.addNode('prompt')!;
    const shots = st.addNode('shotlist-gen')!;
    usePipelineStore.setState((s) => ({
      nodes: s.nodes.map((n) => (n.id === logline.id ? { ...n, title: 'Logline', params: { ...n.params, text: 'A keeper finds a letter' } }
        : n.id === script.id ? { ...n, params: { ...n.params, text: `INT. LIGHTHOUSE\n${tag(logline.id)}` } } : n)),
      edges: [wire(logline.id, script.id), wire(script.id, shots.id, 'script', 'text')],
    }));
    await usePipelineStore.getState().runNode(shots.id, 'k');
    expect(bodies.length).toBe(1);
    expect(bodies[0]).not.toContain('@{script:');
    expect(bodies[0]).toContain('A keeper finds a letter');
  });
});

// ── AI writing runner (L3) ───────────────────────────────────────────────────

describe('AI writing Prompt runner (L3)', () => {
  const logline = card('log', 'prompt', 'A keeper finds a letter');
  const brief = (mode: string, text = `INT. ${tag('log')}`) => card('s', 'prompt', text, {
    params: { text, generationMode: mode, model: 'gemini-3.7-flash', genre: 'noir', setting: 'Brittany, 1910' },
  });
  const ctxFor = (node: PipelineNode, added: unknown[]): RunContext => ({
    node, apiKey: 'k', pictures: [], texts: {}, progress: () => {}, stopped: () => false,
    addVersion: (v) => { added.push(v); return v as never; },
    graph: { nodes: [logline, node], edges: [wire('log', 's')] },
  } as RunContext);

  it('refuses a hand-written Prompt and the modes that need text, before any call', () => {
    expect(writingRequest(brief('hand'), [logline], [])).toEqual({ blocker: expect.stringMatching(/nothing to run/) });
    expect(writingRequest(brief('refine', ''), [], [])).toEqual({ blocker: expect.stringMatching(/Refine works on your text/) });
    expect(writingRequest(brief('merge', ''), [], [])).toEqual({ blocker: expect.stringMatching(/Weave @tags needs/) });
  });
  it('builds one text call from the brief, its tags and the writing settings', () => {
    const req = writingRequest(brief('generate'), [logline, brief('generate')], [wire('log', 's')]);
    if ('blocker' in req) throw new Error(req.blocker);
    expect(req.model).toBe('gemini-3.7-flash');
    expect(req.prompt).toContain('A keeper finds a letter');
    expect(req.prompt).toContain('noir');
    expect(req.prompt).toContain('Setting: Brittany, 1910.');
    expect(req.prompt).not.toContain('@{script:');
  });
  it('writes the answer as an OUTPUT version and leaves the brief alone', async () => {
    const added: Array<{ text: string; meta: Record<string, unknown> }> = [];
    const node = brief('generate');
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ text: 'FADE IN.', model: 'gemini-3.7-flash' }), { status: 200 }));
    await runPromptWriting(ctxFor(node, added), fetchImpl as never);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(added[0]).toMatchObject({ text: 'FADE IN.', meta: { aiOutput: true, writtenBy: 'gemini-3.7-flash', writingMode: 'generate' } });
    expect(node.params.text).toBe(`INT. ${tag('log')}`);
  });
  it('a model-unavailable answer becomes a structured failure (Fix model), nothing written', async () => {
    const added: unknown[] = [];
    const node = { ...brief('generate'), id: 's-fail' };
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({
      error: 'Model unavailable (gemini-3.7-flash).', code: 'model-unavailable', tried: ['gemini-3.7-flash'],
    }), { status: 502 }));
    await expect(runPromptWriting(ctxFor(node, added), fetchImpl as never)).rejects.toBeInstanceOf(ModelUnavailableError);
    expect(added).toEqual([]);
    expect(modelFailureFor('s-fail')?.tried).toEqual(['gemini-3.7-flash']);
  });
  it('Continue appends the answer to the expanded brief; other modes replace it', () => {
    expect(writtenText({ mode: 'continue', expandedBrief: 'Act one.' }, 'Act two.')).toBe('Act one.\n\nAct two.');
    expect(writtenText({ mode: 'refine', expandedBrief: 'Act one.' }, 'Better.')).toBe('Better.');
  });
  it('an AI output front version: sync edits only the brief, downstream gets the output without the tagged words twice', () => {
    const out = { id: 'o', label: 'New draft', text: 'FADE IN.', createdAt: 1, meta: { aiOutput: true } } as never;
    const node = { ...brief('generate'), variants: [out, ...brief('generate').variants], activeVariantId: 'o' } as PipelineNode;
    expect(isWrittenOutput(node.variants[0])).toBe(true);
    expect(promptBrief(node)).toBe(`INT. ${tag('log')}`);
    const synced = syncPromptTags([logline, node], [wire('log', 's')]);
    expect(synced[1]).toBe(node);
    expect(wiredPromptVars(node, [logline, node], [wire('log', 's')]).context).toEqual([]);
    expect(wireText(node, node.variants[0], [logline, node], [wire('log', 's')])).toBe('FADE IN.');
  });
});

// ── Generate plan (L10, missing tags, C5) ────────────────────────────────────

describe('generatePlan — unfilled variables block, missing tags warn, empty inputs by id', () => {
  function planFor(prompt: PipelineNode, extra: PipelineNode[] = [], extraEdges: PipelineEdge[] = []) {
    const gen = card('gen', 'generate', '', { params: { mode: 'image', model: 'nb2' } });
    const nodes = [prompt, gen, ...extra];
    const edges = [wire(prompt.id, 'gen', 'prompt'), ...extraEdges];
    return generatePlan(gen, runInputsFromGraph('gen', nodes, edges), { graph: { nodes, edges }, hasKey: true });
  }
  it('blocks a Prompt {variable} with no wire and no list (L10)', () => {
    const p = card('p', 'prompt', 'a {mood} street', { params: { text: 'a {mood} street', variables: ['mood'] } });
    const plan = planFor(p);
    expect(plan.ok).toBe(false);
    expect(plan.blockers.join(' ')).toMatch(/\{mood\} in “P” is empty/);
    expect(plan.warnings.join(' ')).not.toMatch(/Unfilled \{mood\}/); // one message, not a contradicting warning
  });
  it('does not block once the variable is wired', () => {
    const p = card('p', 'prompt', 'a {mood} street', { params: { text: 'a {mood} street', variables: ['mood'] } });
    const plan = planFor(p, [card('m', 'prompt', 'rainy')], [wire('m', 'p', 'var:mood')]);
    expect(plan.blockers.join(' ')).not.toMatch(/mood/);
  });
  it('warns about a tag to a deleted card (nothing sent for it)', () => {
    const p = card('p', 'prompt', `a street ${tag('ghost')}`);
    const plan = planFor(p);
    expect(plan.warnings.join(' ')).toMatch(/1 tag to a card that no longer exists/);
    expect(plan.items[0].prompt).not.toContain('@{script:');
  });
  it('lists wired-but-empty inputs by wire id (C5)', () => {
    const empty = card('p', 'prompt', '');
    const plan = planFor(empty);
    expect(plan.emptyInputs).toEqual(['p>gen:prompt']);
    expect(planFor(card('q', 'prompt', 'ok')).emptyInputs).toEqual([]);
  });
});

describe('store load + toast wiring', () => {
  it('the store exports a sync that announces through the toast store', () => {
    useToastStore.setState({ toasts: [] } as never);
    usePipelineStore.setState({ nodes: [card('s', 'script-gen', 'x'), card('m', 'moodboard-gen', '')], edges: [wire('m', 's', 'moodboard', 'images', 'image-set')] } as never);
    const st = usePipelineStore.getState();
    expect(st.nodes.find((n) => n.id === 's')?.type).toBe('prompt');
    expect(JSON.stringify(useToastStore.getState())).toMatch(/picture wire removed/);
  });
});

describe('dropping a tag between a separator and the next tag (browser walk find)', () => {
  it('keeps one space between the text before and the next chip', () => {
    expect(dropScriptTags(`style, ${tag('gone')} ${tag('mood')} and`, (id) => id === 'gone')).toBe(`style, ${tag('mood')} and`);
  });
});

describe('a converted card leaves the Script lane (L7)', () => {
  it('becomes a free Prompt card at the spot where it was drawn', () => {
    const lane = { ...card('s', 'script-gen', 'x'), stage: 'script', slot: 2 } as PipelineNode;
    const out = migrateScriptCards([lane], [], { positionOf: () => ({ x: 40, y: 380 }) });
    expect(out.nodes[0]).toMatchObject({ type: 'prompt', stage: 'visual', inLane: false, x: 40, y: 380 });
  });
  it('keeps a free card where it is, and a lane card in its lane when the spot is unknown', () => {
    const free = { ...card('f', 'script-gen', 'x'), stage: 'script', x: 5, y: 6 } as PipelineNode;
    expect(migrateScriptCards([free], []).nodes[0]).toMatchObject({ x: 5, y: 6, inLane: false, stage: 'visual' });
    const lane = { ...card('l', 'script-gen', 'x'), stage: 'script' } as PipelineNode;
    expect(migrateScriptCards([lane], []).nodes[0]).toMatchObject({ stage: 'script' });
    expect(migrateScriptCards([lane], []).nodes[0].x).toBeUndefined();
  });
});
