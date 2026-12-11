// R12 lane PROMPT — @tag tree expansion (P4), graph tags (P3), Write Script → Prompt migration (P1),
// adaptive ports + wire routing (A1/A2), input reordering (P5). Pure helpers only.
import { describe, expect, it } from 'vitest';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import {
  expandTagsTree, makeScriptTagToken, requestScriptDraft, tagTreeDepth, tagTreeProblems, tagTreeText,
  type TagSource,
} from '@/lib/pipeline/scriptComposition';
import { expandText, syncPromptTags, tagChip, tagParentIds } from '@/lib/pipeline/promptTags';
import { migrateScriptCards } from '@/lib/pipeline/promptTagsMigration';
import { consistentPromptGraph } from '@/lib/pipeline/promptTagsSync';
import { expandPrompt, promptPayload, replaceTags, wiredPromptVars } from '@/lib/pipeline/promptVars';
import {
  ADD_SLOT_PORT_ID, freeInputs, inputRowCount, inputRowIndex, inputRows, isAdaptiveType, moveInputWire, routeWire,
  setAdaptiveEdgeSource, wiredInputIds,
} from '@/lib/pipeline/adaptivePorts';
import { portFloor } from '@/lib/pipeline/nodeSizing';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { isAddable } from '@/lib/pipeline/nodeDisplay';

const tag = makeScriptTagToken;

function card(id: string, type: string, text: string, extra: Partial<PipelineNode> = {}): PipelineNode {
  return {
    id, type, stage: 'script', title: id.toUpperCase(), params: type === 'prompt' ? { text } : {},
    variants: text ? [{ id: `${id}-v`, label: 'v', text, createdAt: 0 } as never] : [],
    activeVariantId: text ? `${id}-v` : undefined, status: 'idle', ...extra,
  } as PipelineNode;
}

function wire(from: string, to: string, toPort = 'context', fromPort = 'text', type = 'text'): PipelineEdge {
  return { id: `${from}>${to}:${toPort}`, from, fromPort, to, toPort, type } as PipelineEdge;
}

const table = (m: Record<string, TagSource>) => (id: string) => m[id];

describe('expandTagsTree — nested @tags (P4)', () => {
  it('expands three levels deep and keeps each part attributed to its card', () => {
    const resolve = table({
      a: { title: 'A', text: `Act: ${tag('b')}` },
      b: { title: 'B', text: `Scene ${tag('c')}.` },
      c: { title: 'C', text: 'a fox' },
    });
    const parts = expandTagsTree(`Open. ${tag('a')}`, resolve, 'root');
    expect(tagTreeText(parts)).toBe('Open. Act: Scene a fox.');
    expect(tagTreeDepth(parts)).toBe(3);
    const a = parts[1];
    expect(a).toMatchObject({ kind: 'tag', nodeId: 'a', title: 'A', depth: 1, status: 'ok' });
    const b = a.kind === 'tag' ? a.parts[1] : null;
    expect(b).toMatchObject({ nodeId: 'b', depth: 2, status: 'ok' });
    expect(tagTreeProblems(parts)).toEqual([]);
  });

  it('stops a cycle (A → B → A) with a cycle part instead of looping', () => {
    const resolve = table({ a: { title: 'A', text: `a1 ${tag('b')}` }, b: { title: 'B', text: `b1 ${tag('a')}` } });
    const parts = expandTagsTree(tag('a'), resolve);
    expect(tagTreeText(parts)).toBe('a1 b1');
    expect(tagTreeProblems(parts).map((p) => [p.nodeId, p.status])).toEqual([['a', 'cycle']]);
  });

  it('treats a tag back to the owning card as a cycle', () => {
    const parts = expandTagsTree(`me ${tag('self')}`, table({ self: { title: 'Self', text: 'x' } }), 'self');
    expect(tagTreeProblems(parts)[0].status).toBe('cycle');
    expect(tagTreeText(parts)).toBe('me');
  });

  it('marks a missing card and an empty card, and sends nothing for them', () => {
    const parts = expandTagsTree(`x ${tag('gone')} y ${tag('blank')} z`, table({ blank: { title: 'Blank', text: '  ' } }));
    expect(tagTreeProblems(parts).map((p) => p.status)).toEqual(['missing', 'empty']);
    expect(tagTreeText(parts)).toBe('x  y  z');
  });

  it('plain text has no tag and depth 0', () => {
    const parts = expandTagsTree('just words', table({}));
    expect(tagTreeDepth(parts)).toBe(0);
    expect(tagTreeText(parts)).toBe('just words');
  });
});

describe('graph @tags (P3)', () => {
  const nodes = [card('p', 'prompt', `Shot: ${tag('q')}`), card('q', 'prompt', 'night rain')];
  const edges = [wire('q', 'p')];

  it('a chip shows the card title and stage; an unknown id is a missing card', () => {
    expect(tagChip('q', nodes)).toEqual({ nodeId: 'q', title: 'Q', stage: 'script', missing: false });
    expect(tagChip('zz', nodes)).toEqual({ nodeId: 'zz', title: '', missing: true });
  });

  it('expandText unrolls through the graph', () => {
    expect(expandText(nodes[0].variants[0].text!, nodes, 'p').text).toBe('Shot: night rain');
    expect(tagParentIds('p', edges)).toEqual(['q']);
  });

  it('wiring adds a tag at the end; unwiring removes it; unchanged graphs come back as the same array', () => {
    const plain = [card('p', 'prompt', 'Hello'), card('q', 'prompt', 'world')];
    const tagged = syncPromptTags(plain, [wire('q', 'p')]);
    expect(tagged[0].params.text).toBe(`Hello\n${tag('q')}`);
    expect(tagged[0].variants[0].text).toBe(`Hello\n${tag('q')}`);
    expect(syncPromptTags(tagged, [wire('q', 'p')])).toBe(tagged);
    const untagged = syncPromptTags(tagged, []);
    expect(untagged[0].params.text).toBe('Hello');
  });

  it('Generate gets the unrolled words, not raw ids; the tagged source is not repeated as context', () => {
    const p = nodes[0];
    const w = wiredPromptVars(p, nodes, edges);
    expect(w.context).toEqual([]);
    expect(w.tags).toEqual({ q: 'night rain' });
    expect(expandPrompt(promptPayload(p), w)[0].text).toBe('Shot: night rain');
    expect(replaceTags(`a ${tag('nope')} b`, {})).toBe('a b'); // R12 fix: a skipped tag takes its separator along
  });
});

describe('Write Script → Prompt migration (P1)', () => {
  const script = card('s', 'script-gen', 'INT. KITCHEN — NIGHT', { title: 'Write Script', params: { generationMode: 'merge', format: 'treatment', length: 3 } });
  const parent = card('p', 'script-gen', 'Act one');
  const log = card('l', 'logline-gen', 'A fox');
  const mood = card('m', 'moodboard-gen', '');
  const shots = card('sh', 'shotlist-gen', '');
  const edges = [
    wire('p', 's', 'scripts', 'script', 'script'), wire('l', 's', 'logline', 'logline'),
    wire('m', 's', 'moodboard', 'images', 'image-set'), wire('s', 'sh', 'script', 'script', 'script'),
  ];

  it('turns cards into Prompts with params kept and wires re-attached', () => {
    const out = migrateScriptCards([script, parent, log, mood, shots], edges);
    expect(out.migrated).toBe(2);
    expect(out.droppedWires).toBe(1);
    const s = out.nodes.find((n) => n.id === 's')!;
    expect(s).toMatchObject({ type: 'prompt', title: 'Script' }); // R12 fix L6: never a second "Prompt" chip
    expect(s.params).toMatchObject({ text: 'INT. KITCHEN — NIGHT', generationMode: 'merge', format: 'treatment', length: 3 });
    expect(out.nodes.find((n) => n.id === 'p')!.title).toBe('P');
    expect(out.edges.map((e) => `${e.from}:${e.fromPort}>${e.to}:${e.toPort}:${e.type}`)).toEqual([
      'p:text>s:context:text', 'l:logline>s:context:text', 's:text>sh:script:text',
    ]);
  });

  it('gives the same arrays back when there is no Write Script card', () => {
    const nodes = [log];
    const out = migrateScriptCards(nodes, []);
    expect(out.nodes).toBe(nodes);
    expect(out.migrated).toBe(0);
  });

  it('the consistent graph also tags the re-attached sources', () => {
    const g = consistentPromptGraph([script, parent, log], edges.slice(0, 2));
    const s = g.nodes.find((n) => n.id === 's')!;
    expect(s.params.text).toBe(`INT. KITCHEN — NIGHT\n${tag('p')}\n${tag('l')}`);
  });

  it('only one "Prompt" entry is offered; "script" and "screenplay" find it', () => {
    expect(isAddable(PIPELINE_NODE_DEFS['script-gen'])).toBe(false);
    const tags = PIPELINE_NODE_DEFS.prompt.tags ?? [];
    expect(tags).toEqual(expect.arrayContaining(['script', 'screenplay']));
    expect(PIPELINE_NODE_DEFS.generate.inputs.find((p) => p.id === 'prompt')?.label).toBe('Prompt');
  });
});

describe('adaptive ports (A1/A2)', () => {
  const gen = { id: 'g', type: 'generate', params: { mode: 'image' } };

  it('Generate is adaptive; Prompt is not', () => {
    expect(isAdaptiveType('generate')).toBe(true);
    expect(isAdaptiveType('prompt')).toBe(false);
  });

  it('draws wired inputs + one add slot; reveals compatible ports below it while a wire is pending', () => {
    const rows = inputRows(gen, new Set(['pictures']));
    expect(rows.map((r) => (r.kind === 'add' ? ADD_SLOT_PORT_ID : r.port.id))).toEqual(['pictures', ADD_SLOT_PORT_ID]);
    const pending = inputRows(gen, new Set(['pictures']), { side: 'out', type: 'text' });
    expect(pending.map((r) => (r.kind === 'add' ? ADD_SLOT_PORT_ID : r.port.id))).toEqual(['pictures', ADD_SLOT_PORT_ID, 'prompt', 'documents']);
    expect(pending.slice(2).every((r) => r.kind === 'port' && r.revealed)).toBe(true);
  });

  it('a wire dropped on the card goes to the only fitting port, or asks when several fit, or refuses', () => {
    expect(routeWire(gen, 'palette', new Set())).toMatchObject({ kind: 'port', port: { id: 'palette' } });
    const text = routeWire(gen, 'text', new Set());
    expect(text.kind).toBe('choose');
    expect(text.kind === 'choose' && text.ports.map((p) => p.id)).toEqual(['prompt', 'documents']);
    expect(routeWire(gen, 'palette', new Set(['palette']))).toEqual({ kind: 'none' });
    expect(routeWire(gen, 'audio', new Set())).toEqual({ kind: 'none' });
  });

  it('a wired multi port stays free; a wired single port does not', () => {
    const free = freeInputs(gen, new Set(['prompt', 'location'])).map((p) => p.id);
    expect(free).toContain('prompt');
    expect(free).not.toContain('location');
  });

  it('wire ends and card height follow the drawn rows (registered edge source)', () => {
    const edges = [wire('x', 'g', 'style', 'out', 'style')];
    expect(wiredInputIds('g', edges)).toEqual(new Set(['style']));
    expect(inputRowIndex(gen, 'style', wiredInputIds('g', edges))).toBe(0);
    expect(inputRowIndex(gen, 'palette', wiredInputIds('g', edges))).toBe(1);
    expect(inputRowIndex(gen, 'nope', wiredInputIds('g', edges))).toBe(-1);
    const tall = portFloor(gen);
    setAdaptiveEdgeSource(() => edges);
    try {
      expect(inputRowCount(gen)).toBe(2);
      expect(portFloor(gen)).toBeLessThan(tall);
    } finally {
      setAdaptiveEdgeSource(null);
    }
    expect(inputRowCount(gen)).toBe(9);
  });

  it('moveInputWire swaps wires of the same port only', () => {
    const edges = [wire('a', 'g', 'prompt'), wire('b', 'g', 'pictures'), wire('c', 'g', 'prompt')];
    const down = moveInputWire(edges, edges[0].id, 1);
    expect(down.map((e) => e.from)).toEqual(['c', 'b', 'a']);
    expect(moveInputWire(edges, edges[0].id, -1)).toBe(edges);
    expect(moveInputWire(edges, edges[1].id, 1)).toBe(edges);
    expect(moveInputWire(edges, 'missing', 1)).toBe(edges);
  });
});

describe('requestScriptDraft (AI writing call)', () => {
  const okFetch = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it('returns the text and model of a good answer', async () => {
    await expect(requestScriptDraft({ prompt: 'x' }, 'k', okFetch({ text: ' Draft ', model: 'm' }))).resolves.toEqual({ text: 'Draft', model: 'm' });
  });

  it('explains a model-unavailable failure and an empty answer, writing nothing', async () => {
    await expect(requestScriptDraft({ prompt: 'x' }, 'k', okFetch({ error: 'Model unavailable (a, b).', code: 'model-unavailable' }, 502)))
      .rejects.toThrow(/Model unavailable.*unchanged/);
    await expect(requestScriptDraft({ prompt: 'x' }, 'k', okFetch({ text: '' }))).rejects.toThrow(/nothing/);
    const offline = (async () => { throw new Error('net'); }) as unknown as typeof fetch;
    await expect(requestScriptDraft({ prompt: 'x' }, 'k', offline)).rejects.toThrow(/Could not reach/);
  });
});
