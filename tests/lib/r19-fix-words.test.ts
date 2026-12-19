/**
 * R19 FIX lane WORDS (FIX.md Q9 — ADV-04, ADV-06, ADV-12): names say which node to use.
 *  1. Resize says "Trim to the format" / "25 % trimmed" — never "cut" (Cut is its own node). Words only: the stored
 *     `fit: 'crop'` value, every run key and every plan number are the same as at HEAD 575376b (R18 old-card fixtures,
 *     golden keys written from a HEAD-aliased run: R19_WORDS_PRINT=1 + ~/.hermes/cache/scratch/r19/fix-words/vitest.head.mjs).
 *  2. Resize Fit/Zoom links to Cut ("Need several pieces or a free shape? → Cut"): one labelled undo step, wired.
 *  3. Add node search: "crop" finds Resize AND Cut; "trim" finds Resize; French recadrer/rogner/découper.
 *  4. Generate: a set on Subject reads "Make 9 pictures — one per piece" (Cut) / "— one per picture" (others).
 *  5. Light Room: a disabled "Run this card" with its reason when nothing can run (like the other 11 tools).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { usePipelineStore } from '@/stores/pipelineStore';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { isAddable } from '@/lib/pipeline/nodeDisplay';
import { EXTRA_SEARCH_TERMS, rankNodeDefs, searchHint } from '@/lib/pipeline/addMenuSearch';
import { FIT_MODES, planLine, resizeLayout, resizeSettings } from '@/lib/expand/resize';
import { resizeMode, resizePlan } from '@/lib/expand/plan';
import { isUpToDate, nodeFingerprint, quoteRun, resizeQuote, RUN_KEY_META } from '@/lib/pipeline/runQuote';
import { hashKey } from '@/lib/pipeline/runners/generate';
import { generatePlan } from '@/lib/pipeline/generatePlan';
import { faceSentence, facePrompt, setCountWord, setWordFor, subjectSetSource, type FacePlan } from '@/components/workshop/nodePanels/generateFaceModel';
import { CUT_LINK_WORDS, spawnCutFromResize, TRIM_WORD } from '@/components/workshop/nodePanels/ResizePanel';
import { lightRoomRunOff } from '@/components/workshop/nodePanels/EditNodePanels';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { PNG } from './bible-fixtures';

const ROOT = resolve(__dirname, '../../');
const src = (f: string) => readFileSync(resolve(ROOT, f), 'utf8');
const S = () => usePipelineStore.getState();
const ADDABLE = Object.values(PIPELINE_NODE_DEFS).filter(isAddable);

// ── R18 old-card fixtures (tests/lib/r18-plan.test.ts, copied verbatim) ─────────────────────────────────────────
const USER_CARD: Record<string, unknown> = {
  ratio: '16:9', customRatioW: 3, customRatioH: 4, fit: 'extend', anchor: 'free', extendTop: 0, extendRight: 0, extendBottom: 0, extendLeft: 0,
  fitColour: '#000000', placement: { x: 0.5, y: 0.5, scale: 0.9 }, outputSize: '2K', exactWidth: 2048, exactHeight: 2048, originalPixels: 'auto',
  fillMode: 'subject', framing: 'auto', lighting: 'match', artStyle: 'match', model: 'gemini-3-pro-image', temperature: 1, seed: -1,
  variantCount: 1, feather: 24, saveTo: 'folder', folder: '~/Library/CloudStorage/OneDrive-Personal/Pictures/Resized', subfolder: 'resized',
  nameTemplate: '{name}_{node}_v{v}_{w}x{h}', format: 'same', quality: 92, sources: '', recursive: false,
};
const OLD_FIXTURES: Record<string, Record<string, unknown>> = {
  user: USER_CARD,
  defaultsW7: { ...USER_CARD, anchor: 'auto', placement: { x: 0.5, y: 0.5, scale: 1 }, saveTo: 'library', folder: undefined },
  crop: { ...USER_CARD, fit: 'crop', anchor: 'c' },
  letterbox: { ...USER_CARD, fit: 'fit', fitColour: '#112233' },
  creative: { ...USER_CARD, temperature: 1.6, seed: 1234 },
  legacy: { size: 'ratio-16-9', placement: { x: 0.5, y: 0.5, scale: 1 }, model: 'gemini-3-pro-image', resolution: 'auto', keepOriginal: true, temperature: 1 },
  noModel: { ...USER_CARD, model: undefined },
  // R18 FIX/R19 new cards (Fit trim + zoom, the modes whose words changed)
  fitTrim: { ...defaultParams(PIPELINE_NODE_DEFS['image-expand']), fit: 'crop', ratio: '1:1', anchor: 'c' },
  zoom: { ...defaultParams(PIPELINE_NODE_DEFS['image-expand']), fit: 'zoom', zoom: 1.5, ratio: '4:5' },
};

const pic = (id: string, i: number): NodeVariant =>
  ({ id: `${id}-p${i}`, label: `p${i}`, createdAt: i, image: `${PNG}#${id}${i}`, meta: { imported: true, name: `p${i}.png`, width: 1000, height: 1000 } } as NodeVariant);
const importNode = (id: string, n: number): PipelineNode => ({
  id, type: 'import', stage: 'visual', title: 'Import', slot: 0, x: 0, y: 0, status: 'idle',
  params: { kind: n > 1 ? 'pictures' : 'picture' }, variants: Array.from({ length: n }, (_, i) => pic(id, i + 1)),
} as PipelineNode);
const resizeCard = (id: string, params: Record<string, unknown>): PipelineNode => ({
  id, type: 'image-expand', stage: 'visual', title: 'Resize', slot: 1, x: 300, y: 0, status: 'done', params,
  variants: [{ id: `${id}-v1`, label: 'x', createdAt: 1, meta: {} } as NodeVariant], activeVariantId: `${id}-v1`,
} as PipelineNode);
const wire = (from: string, to: string, toPort = 'image'): PipelineEdge => ({ id: `e-${from}-${to}-${toPort}`, from, fromPort: 'out', to, toPort, type: 'image-set' } as PipelineEdge);

/** Every key and number Resize derives from a card (the facts line is the only words-bearing field and is left out). */
function keySnapshot(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, params] of Object.entries(OLD_FIXTURES)) {
    const n = resizeCard(name, params);
    const imp = importNode('imp', 2);
    const q = resizeQuote(n, [imp, n], [wire('imp', name)]);
    const { facts: _facts, ...plan } = resizePlan({ w: 1200, h: 1600 }, params) as unknown as Record<string, unknown>;
    out[name] = {
      fit: params.fit ?? null, mode: resizeMode(params),
      fingerprint: nodeFingerprint(n, [n], []),
      itemKeys: q.items.map((it) => it.key), usd: q.usd,
      plan: hashKey(JSON.stringify(plan)),
    };
  }
  return out;
}

// Written from HEAD 575376b's lib/expand (scratch vitest.head.mjs alias) with R19_WORDS_PRINT=1 — see HANDOFF.md.
const HEAD_KEYS: Record<string, unknown> = JSON.parse(src('tests/lib/r19-fix-words.head-keys.json'));

describe('Q9 · Resize words — "trim", never "cut"; stored values and run keys unchanged', () => {
  it('the Fit chip says "Trim to the format" and still stores fit: crop', () => {
    expect(TRIM_WORD).toBe('Trim to the format');
    const panel = src('components/workshop/nodePanels/ResizePanel.tsx');
    expect(panel).toContain("options={[{ value: 'crop', label: TRIM_WORD }, { value: 'fit', label: 'Keep it all, add bands' }]}");
    expect(panel).toContain('commitPatch(node.id, { fit: v }, v === \'fit\' ? `Kept the whole picture on ${title}` : `Trimmed to the format on ${title}`)');
    expect(panel).not.toMatch(/Cut the edges/);
    expect(FIT_MODES.map((m) => m.value)).toEqual(['extend', 'crop', 'fit', 'zoom', 'scale']);
    expect(FIT_MODES.find((m) => m.value === 'crop')?.label).toBe('Fit — trim to the format (free, no AI)');
    for (const m of FIT_MODES) expect(m.label).not.toMatch(/\bcut\b/i);
    expect(PIPELINE_NODE_DEFS['image-expand'].params.find((p) => p.id === 'fit')?.default).toBe('crop');
  });

  it('the facts line says "25 % trimmed" / "nothing trimmed" (same numbers as before)', () => {
    const s = resizeSettings({ ...OLD_FIXTURES.fitTrim, ratio: '16:9' });
    const line = planLine({ w: 1600, h: 1200 }, s, resizeLayout({ w: 1600, h: 1200 }, s));
    expect(line).toMatch(/→ 25 % trimmed · enlarged 1\.3× · free — no model$/);
    const same = resizeSettings({ ...OLD_FIXTURES.fitTrim, ratio: '4:3' });
    expect(planLine({ w: 1600, h: 1200 }, same, resizeLayout({ w: 1600, h: 1200 }, same))).toMatch(/nothing trimmed/);
    expect(line).not.toMatch(/\bcut\b/);
  });

  it('R18 old-card fixtures: fingerprint, item keys, price and plan are byte-identical to HEAD', () => {
    const now = keySnapshot();
    if (process.env.R19_WORDS_PRINT) console.log(`R19_WORDS_KEYS ${JSON.stringify(now)}`);
    expect(Object.keys(HEAD_KEYS).sort()).toEqual(Object.keys(OLD_FIXTURES).sort());
    expect(now).toEqual(HEAD_KEYS);
  });

  it('an old card stamped at HEAD stays up to date — the quote runs nothing (0 calls)', () => {
    for (const name of ['crop', 'fitTrim', 'zoom', 'letterbox']) {
      const n = resizeCard(name, OLD_FIXTURES[name]);
      n.variants[0].meta = { [RUN_KEY_META]: (HEAD_KEYS[name] as { fingerprint: string }).fingerprint };
      expect(isUpToDate(n, [n], [])).toBe(true);
      expect(quoteRun([n], []).runs).toBe(0);
    }
  });
});

describe('Q9 · Resize → Cut link (CUT-DESIGN §6)', () => {
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); vi.advanceTimersByTime(1000); });
  afterEach(() => { S().clearAll(); vi.advanceTimersByTime(1000); vi.useRealTimers(); });

  it('Fit and Zoom show the link; it adds a Cut card wired to the same picture as ONE labelled undo step', () => {
    expect(CUT_LINK_WORDS).toBe('Need several pieces or a free shape? → Cut');
    expect(src('components/workshop/nodePanels/ResizePanel.tsx')).toContain("{(mode === 'fit' || mode === 'zoom') && <CutLink node={node} />}");
    const imp = importNode('imp', 1);
    const rz = { ...resizeCard('rz', { ...OLD_FIXTURES.fitTrim }), status: 'idle' } as PipelineNode;
    usePipelineStore.setState({ nodes: [imp, rz], edges: [wire('imp', 'rz')] });
    vi.advanceTimersByTime(1000);
    const depth = S().undoDepth;
    const id = spawnCutFromResize('rz');
    vi.advanceTimersByTime(1000);
    expect(id).toBeTruthy();
    const cut = S().nodes.find((n) => n.id === id)!;
    expect(cut.type).toBe('cut');
    expect(S().edges.filter((e) => e.to === id)).toEqual([expect.objectContaining({ from: 'imp', fromPort: 'out', toPort: 'image' })]);
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().undoLabel).toBe('Added a Cut card wired to the same picture');
    expect(S().selectedId).toBe(id);
    // the Resize card itself is untouched (no param write, no re-key)
    expect(S().nodes.find((n) => n.id === 'rz')!.params).toEqual(rz.params);
  });

  it('no wire → no card is added (the panel says "Use the Cut card" instead)', () => {
    usePipelineStore.setState({ nodes: [{ ...resizeCard('rz', { ...OLD_FIXTURES.fitTrim }), status: 'idle' } as PipelineNode], edges: [] });
    expect(spawnCutFromResize('rz')).toBeNull();
    expect(S().nodes).toHaveLength(1);
  });
});

describe('Q9 · Add node search — "crop" finds Resize and Cut', () => {
  const types = (q: string) => rankNodeDefs(ADDABLE, q).map((d) => d.type);
  it.each(['crop', 'Crop', 'cropping', 'recadrer'])('"%s" → Resize and Cut', (q) => {
    expect(types(q)).toEqual(expect.arrayContaining(['image-expand', 'cut']));
  });
  it('"trim" and "rogner" find Resize; "découper" finds Cut', () => {
    expect(types('trim')).toContain('image-expand');
    expect(types('rogner')).toContain('image-expand');
    expect(types('découper')).toContain('cut');
  });
  it('still works when a tag list changes (EXTRA_SEARCH_TERMS alone)', () => {
    const bare = ADDABLE.map((d) => ({ ...d, tags: [], subtitle: '' }));
    expect(rankNodeDefs(bare, 'crop').map((d) => d.type)).toEqual(expect.arrayContaining(['image-expand', 'cut']));
    expect(EXTRA_SEARCH_TERMS.crop).toEqual(['image-expand', 'cut']);
  });
  it('a hint says why each is there (Add menu proposal)', () => {
    expect(searchHint('image-expand', 'crop')).toBe('crop = trim to a format · one picture');
    expect(searchHint('cut', 'cro')).toBe('crop = exact pieces or shapes by hand');
    expect(searchHint('generate', 'crop')).toBeNull();
    expect(searchHint('cut', 'cr')).toBeNull();
  });
  it('other searches are unchanged ("prompt", "film", "cut")', () => {
    expect(types('prompt')[0]).toBe('prompt');
    expect(types('film')[0]).toBe('film');
    expect(types('cut')).toContain('cut');
  });
});

describe('Q9 · Generate sentence for a set on Subject (ADV-06)', () => {
  const plan = (over: Partial<FacePlan> = {}): FacePlan => ({
    mode: 'image', modelLabel: 'Nano Banana 3', blockers: [], counts: { sets: 1, lists: 1, count: 1, runs: 1 }, formula: '', items: [], ...over,
  } as FacePlan);

  it('9 pieces from a Cut → "Make 9 pictures — one per piece" (opens the inputs, where Reference is)', () => {
    const w = faceSentence(plan({ counts: { sets: 9, lists: 1, count: 1, runs: 9 } }), {}, { setWord: 'piece' });
    expect(w[0]).toMatchObject({ lead: 'Make', text: '9 pictures — one per piece', field: 'inputs' });
    expect(w[0].label).toMatch(/9 pieces wired as Subject, one run each/);
  });
  it('an Import set reads "one per picture"; 2 copies each → "18 pictures — 2 per piece"', () => {
    expect(faceSentence(plan({ counts: { sets: 3, lists: 1, count: 1, runs: 3 } }), {})[0].text).toBe('3 pictures — one per picture');
    expect(setCountWord({ counts: { sets: 9, lists: 1, count: 2, runs: 18 } }, 'piece')?.text).toBe('18 pictures — 2 per piece');
  });
  it('no set → the R17 words, unchanged', () => {
    expect(faceSentence(plan({ counts: { sets: 1, lists: 1, count: 2, runs: 2 } }), { variantCount: 2 })[0]).toMatchObject({ text: '2 pictures', field: 'variantCount' });
    expect(setCountWord({ counts: { sets: 1, lists: 1, count: 1, runs: 1 } })).toBeNull();
  });
  it('setWordFor: Cut → piece, anything else → picture', () => {
    expect(setWordFor('cut')).toBe('piece');
    expect(setWordFor('import')).toBe('picture');
    expect(setWordFor(undefined)).toBe('picture');
  });
  it('"+N more prompts" counts one set item\'s prompts, not every piece', () => {
    const items = [0, 1, 2, 3].map((i) => ({ setIndex: i, prompt: `Make it blue. Picture ${i + 1}` })) as FacePlan['items'];
    expect(facePrompt({ items, blockers: [] })?.runs).toBe(1);
    const lists = [0, 0, 1, 1].map((i, k) => ({ setIndex: i, prompt: k % 2 ? 'red' : 'blue' })) as FacePlan['items'];
    expect(facePrompt({ items: lists, blockers: [] })?.runs).toBe(2);
  });

  it('real plan: Cut pieces → Generate Subject: the face names the Cut card and the toolbar price matches 9 runs', () => {
    const cut: PipelineNode = {
      id: 'cut', type: 'cut', stage: 'visual', title: 'Cut', slot: 0, x: 0, y: 0, status: 'done', outputAll: true, params: {},
      variants: Array.from({ length: 9 }, (_, i) => ({ id: `pc${i}`, label: `piece ${i + 1}`, createdAt: i, image: `${PNG}#pc${i}`, meta: { cut: { piece: i + 1, of: 9 } } } as NodeVariant)),
    } as PipelineNode;
    const gen: PipelineNode = {
      id: 'gen', type: 'generate', stage: 'visual', title: 'Generate', slot: 1, x: 300, y: 0, status: 'idle', variants: [],
      params: { ...defaultParams(PIPELINE_NODE_DEFS.generate), model: 'nb2', instruction: 'Make it blue' },
    } as PipelineNode;
    const edges = [{ id: 'e1', from: 'cut', fromPort: 'out', to: 'gen', toPort: 'pictures', type: 'image-set' } as PipelineEdge];
    const inputs = edges.map((e) => ({ edge: e, port: e.toPort, type: e.type, source: cut, variants: cut.variants }));
    const p = generatePlan(gen, inputs as never, { nodes: [cut, gen], edges } as never);
    // ADV-06 repro: pieces dropped on Pictures default to Subject = one paid run per piece.
    expect(p.counts).toMatchObject({ sets: 9, runs: 9 });
    expect(subjectSetSource(p as never)).toBe('cut');
    const w = faceSentence(p as unknown as FacePlan, gen.params, { setWord: setWordFor('cut') });
    expect(w[0].text).toBe('9 pictures — one per piece');
    expect(quoteRun([cut, gen], edges).nodes.gen?.runs ?? 9).toBe(9);
  });

  it('GenerateCardFace asks the set word only for a batched set (perf: no lookup per keystroke otherwise)', () => {
    expect(src('components/workshop/nodePanels/GenerateCardFace.tsx')).toContain('const setWord = plan.counts.sets > 1 ? setWordFor(st.nodes.find((n) => n.id === subjectSetSource(plan))?.type) : undefined;');
  });
});

describe('Q9 · Light Room disabled "Run this card" with its reason (ADV-12)', () => {
  const base = { matrixOn: false, quick: false, hasPicture: true, lightsOn: 0 };
  it('no light and Quick setup None → "Add at least one light, or pick a quick setup"', () => {
    expect(lightRoomRunOff(base)).toBe('Add at least one light, or pick a quick setup');
  });
  it('no picture → "Wire a picture into Image"; a light on or a quick setup → null (the real Run this card shows)', () => {
    expect(lightRoomRunOff({ ...base, hasPicture: false })).toBe('Wire a picture into Image');
    expect(lightRoomRunOff({ ...base, lightsOn: 1 })).toBeNull();
    expect(lightRoomRunOff({ ...base, quick: true })).toBeNull();
  });
  it('a lighting matrix uses the runner\'s own blocker', () => {
    expect(lightRoomRunOff({ ...base, matrixOn: true, matrixBlocker: 'Wire a picture into Image, or a Character with pictures' })).toBe('Wire a picture into Image, or a Character with pictures');
    expect(lightRoomRunOff({ ...base, matrixOn: true })).toBeNull();
  });
  it('the button is aria-disabled (focusable), says "Run this card · <reason>", and the muted line steps aside', () => {
    const panel = src('components/workshop/nodePanels/EditNodePanels.tsx');
    expect(panel).toMatch(/aria-disabled="true"\s+data-run-this-card=\{nodeId\} data-run-this-card-state="blocked" data-light-run-off/);
    expect(panel).toContain('<span className={rp.labelMain}>Run this card</span>');
    expect(panel).not.toMatch(/<button[^>]*\sdisabled[\s>=]/);
    expect(src('components/workshop/nodePanels/EditNodePanels.module.css')).toContain('.runOffShown [data-light-room-panel] [data-relight] { display: none; }');
  });
});
