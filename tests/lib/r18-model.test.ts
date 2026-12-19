// R18 lane MODEL (N3 / RS-4) — the ModelChip generalised to the Resize card: Extend only, free modes have no model,
// per-model memory (outputSize / originalPixels), one labelled write, menu price = the toolbar's price per picture,
// new Extend default = Nano Banana 3. Generate's chip rules stay as they were (their tests are untouched).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { PipelineNode } from '@/types/pipeline';
import {
  MODEL_OPTIONS, PER_MODEL_PARAM, RESIZE_DEFAULT_MODEL, resizeMenuNote, resizeMenuRows, resizeModeOf, resizeModelBlock,
  resizeModelOf, resizeModelSwitch, resizeModelSwitchPatch,
} from '@/lib/pipeline/generateModels';
import { modelMenuRows, modelSwitch } from '@/lib/pipeline/runState';
import { clearKeyModels, newResizeModel, probeKeyModels } from '@/lib/ai/keyModels';
import { defaultParams, PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { nodeFingerprint, nodeRunEstimate } from '@/lib/pipeline/runQuote';
import { noteFolderCount } from '@/lib/expand/client';
import { resizeMenuPrices } from '@/components/workshop/nodePanels/ModelChip';

const src = (f: string) => readFileSync(resolve(__dirname, '../../', f), 'utf8');
const NB3 = 'gemini-nano-banana-3';
const PRO = 'gemini-3-pro-image';
const LITE = 'gemini-3.1-flash-lite-image';
const DEF_MODEL = PIPELINE_NODE_DEFS['image-expand'].params.find((p) => p.id === 'model')!.default;
const resize = (params: Record<string, unknown>): PipelineNode => ({
  id: 'r1', type: 'image-expand', title: 'Resize', position: { x: 0, y: 0 }, status: 'idle', variants: [],
  params: { ...defaultParams(PIPELINE_NODE_DEFS['image-expand']), ...params },
} as unknown as PipelineNode);
/** Generate's rows for the same model (what the chip feeds in), with key knowledge. */
const baseRows = (apiModel: string, ctx: Parameters<typeof modelMenuRows>[1] = {}) =>
  modelMenuRows({ id: 'r1', type: 'generate', params: { model: MODEL_OPTIONS[resizeModelOf({ model: apiModel })].id } }, ctx);

describe('mode — only Extend uses a model', () => {
  it('old `fit` param maps (extend → Extend, crop/fit → Fit); a stored/explicit mode wins', () => {
    expect(resizeModeOf({ fit: 'extend' })).toBe('extend');
    expect(resizeModeOf({})).toBe('extend');
    expect(resizeModeOf({ fit: 'crop' })).toBe('fit');
    expect(resizeModeOf({ fit: 'fit' })).toBe('fit');
    expect(resizeModeOf({ fit: 'extend', mode: 'zoom' })).toBe('zoom');
    expect(resizeModeOf({ fit: 'extend' }, 'scale')).toBe('scale');
    expect(resizeModeOf({ fit: 'zoom' })).toBe('zoom');   // PLAN stores zoom/scale in `fit`
    expect(resizeModeOf({ fit: 'scale' })).toBe('scale');
  });
  it('every free mode blocks every model with "<Mode> needs no model"', () => {
    for (const [mode, word] of [['fit', 'Fit'], ['zoom', 'Zoom'], ['scale', 'Scale']] as const) {
      for (const id of Object.keys(MODEL_OPTIONS) as (keyof typeof MODEL_OPTIONS)[]) {
        expect(resizeModelBlock({}, id, mode)).toMatch(new RegExp(`^${word} needs no model`));
      }
    }
    expect(resizeMenuNote('fit', 'x')).toMatch(/^Fit needs no model — nothing is sent, it costs \$0/);
  });
});

describe('stored model — existing cards keep theirs', () => {
  it('reads API ids, models/ prefix and Generate ids; unset → the def default', () => {
    expect(resizeModelOf({ model: PRO })).toBe('pro');
    expect(resizeModelOf({ model: `models/${NB3}` })).toBe('nb3');
    expect(resizeModelOf({ model: 'lite' })).toBe('lite');
    expect(resizeModelOf({}, PRO)).toBe('pro');
    expect(resizeModelOf({}, DEF_MODEL)).toBe(resizeModelOf({ model: DEF_MODEL }));
    expect(resizeModelOf({ model: 'nonsense' }, undefined)).toBe(RESIZE_DEFAULT_MODEL);
  });
  it('every EXPAND_MODELS value the node offers is a known model (no silent unknown)', () => {
    const opts = PIPELINE_NODE_DEFS['image-expand'].params.find((p) => p.id === 'model')!.options ?? [];
    for (const o of opts) expect(Object.values(MODEL_OPTIONS).some((m) => m.apiModel === o.value)).toBe(true);
  });
});

describe('menu rows (Extend)', () => {
  it('only models Resize can send, the card model checked, Extend words, NB3 pixel-exact', () => {
    const p = { fit: 'extend', model: PRO, outputSize: '2K', ratio: '16:9' };
    const rows = resizeMenuRows(baseRows(PRO), p);
    expect(rows.map((r) => r.apiModel).sort()).toEqual(Object.values(MODEL_OPTIONS).map((m) => m.apiModel).sort());
    expect(rows.filter((r) => r.current).map((r) => r.apiModel)).toEqual([PRO]);
    const nb3 = rows.find((r) => r.apiModel === NB3)!;
    expect(nb3.enabled).toBe(true);
    expect(nb3.does).toMatch(/pixel-exact/);
    expect(nb3.special).not.toContain('pixel-exact');  // said once, in `does`
    expect(rows.find((r) => r.apiModel === PRO)!.does).toMatch(/pasted back/);
  });
  it('free mode: every row off with the reason, the stored model still checked', () => {
    const rows = resizeMenuRows(baseRows(NB3), { fit: 'crop', model: NB3 });
    expect(rows.every((r) => !r.enabled)).toBe(true);
    expect(rows.every((r) => r.reason?.startsWith('Fit needs no model'))).toBe(true);
    expect(rows.find((r) => r.current)!.apiModel).toBe(NB3);
  });
  it('1K-only models are off under a 2K/4K/8K output (never snapped); fine at 1K', () => {
    const at2k = resizeMenuRows(baseRows(NB3), { fit: 'extend', model: NB3, outputSize: '2K' });
    expect(at2k.find((r) => r.apiModel === LITE)!.enabled).toBe(false);
    expect(at2k.find((r) => r.apiModel === LITE)!.reason).toMatch(/Makes 1K pictures only — set Output size to 1K/);
    const at1k = resizeMenuRows(baseRows(NB3), { fit: 'extend', model: NB3, outputSize: '1K' });
    expect(at1k.find((r) => r.apiModel === LITE)!.enabled).toBe(true);
  });
  it('a strip shape greys the 10-shape models (Pro, 2.5)', () => {
    const rows = resizeMenuRows(baseRows(NB3), { fit: 'extend', model: NB3, outputSize: '1K', ratio: '1:4' });
    expect(rows.find((r) => r.apiModel === PRO)!.reason).toMatch(/Has no 1:4 shape/);
    expect(rows.find((r) => r.apiModel === NB3)!.enabled).toBe(true);
  });
  it('a key refusal is kept (not on your key), served models first', () => {
    const rows = resizeMenuRows(baseRows(NB3, { served: [NB3] }), { fit: 'extend', model: NB3, outputSize: '2K' });
    expect(rows[0].apiModel).toBe(NB3);
    expect(rows.find((r) => r.apiModel === PRO)!.reason).toMatch(/Not on your key/);
    expect(rows.find((r) => r.apiModel === PRO)!.enabled).toBe(false);
  });
});

describe('switch — ONE labelled write, per-model memory, nothing re-paid', () => {
  it('stores the API id; label "Switched Resize to …"; free mode / same / blocked → null', () => {
    const ch = resizeModelSwitch({ title: 'Resize', params: { fit: 'extend', model: PRO } }, 'nb3')!;
    expect(ch.patch.model).toBe(NB3);
    expect(ch.label).toBe('Switched Resize to Nano Banana 3');
    expect(resizeModelSwitch({ params: { fit: 'crop', model: PRO } }, 'nb3')).toBeNull();
    expect(resizeModelSwitch({ params: { fit: 'extend', model: NB3 } }, 'nb3')).toBeNull();
    expect(resizeModelSwitch({ params: { fit: 'extend', model: NB3, outputSize: '4K' } }, 'lite')).toBeNull();
    expect(resizeModelSwitch({ params: { fit: 'extend', model: NB3 } }, 'unknown')).toBeNull();
  });
  it('round trip A → B → A brings back outputSize / originalPixels exactly, announced', () => {
    let p: Record<string, unknown> = { fit: 'extend', model: NB3, outputSize: '4K', originalPixels: 'keep' };
    p = { ...p, ...resizeModelSwitchPatch(p, 'pro').patch, outputSize: '1K', originalPixels: 'redetail' };
    const back = resizeModelSwitchPatch(p, 'nb3');
    p = { ...p, ...back.patch };
    expect([p.model, p.outputSize, p.originalPixels]).toEqual([NB3, '4K', 'keep']);
    expect(back.restored).toBe(true);
    expect(back.notices.join(' ')).toMatch(/Output size back to 4K/);
  });
  it('__perModel stays out of the run fingerprint (a round trip = the same key → 0 calls)', () => {
    const a = resize({ fit: 'extend', model: NB3, outputSize: '2K' });
    const p1 = { ...a.params, ...resizeModelSwitchPatch(a.params, 'pro').patch };
    const p2 = { ...p1, ...resizeModelSwitchPatch(p1, 'nb3').patch };
    expect(p2[PER_MODEL_PARAM]).toBeTruthy();
    expect(nodeFingerprint({ ...a, params: p2 }, [], [])).toBe(nodeFingerprint(a, [], []));
  });
  it('Generate keeps its own switch (unchanged: Generate ids, generate-only)', () => {
    expect(modelSwitch({ type: 'generate', title: 'Generate', params: { model: 'nb3' } }, 'nb2')!.patch.model).toBe('nb2');
    expect(modelSwitch({ type: 'image-expand', title: 'Resize', params: { model: NB3 } }, 'pro')).toBeNull();
  });
});

describe('menu price = the toolbar price for one picture', () => {
  it('the current row = nodeRunEstimate usd / runs (the function the toolbar sums)', () => {
    const n = resize({ fit: 'extend', model: NB3, outputSize: '2K', sources: '/a.png\n/b.png' });
    // R18 FIX O1: a Source box is priced by the pictures the server counted (here 2); uncounted = blocked, 0 runs.
    noteFolderCount(['/a.png', '/b.png'], { recursive: n.params.recursive === true, nameTemplate: n.params.nameTemplate }, 2);
    const prices = resizeMenuPrices(n, [n], []);
    const e = nodeRunEstimate(n, [n], []);
    expect(prices[NB3]).toBeCloseTo(e.usd / e.runs, 10);
    for (const m of Object.values(MODEL_OPTIONS)) expect(m.apiModel in prices).toBe(true);
  });
});

describe('new Extend default = Nano Banana 3 (key-aware, never re-models old cards)', () => {
  afterEach(() => clearKeyModels());
  it('unknown key → NB3; a key without NB3 → the next served in Google order', async () => {
    expect(newResizeModel(undefined)).toBe(NB3);
    const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ models: [PRO, LITE] }) });
    await probeKeyModels('k-no-nb3', fetchImpl);
    expect(newResizeModel('k-no-nb3')).toBe(PRO);
  });
});

describe('agrees with the PLAN lane (lib/expand/plan.ts) when it is there', () => {
  it('mode and the model an Extend card sends match resizeMode / resizeModel (unset = Pro)', async () => {
    const plan = await import('@/lib/expand/plan').catch(() => null) as null | { resizeMode?: (p: unknown) => string; resizeModel?: (p: unknown) => string | null };
    if (!plan?.resizeMode || !plan.resizeModel) return;
    const prompt = await import('@/lib/expand/prompt') as { LEGACY_EXPAND_MODEL?: string };
    for (const p of [{ fit: 'extend', outputSize: '2K' }, { fit: 'crop', outputSize: '2K' }, { fit: 'fit', outputSize: '2K' }, { fit: 'zoom', outputSize: '2K' }, { fit: 'scale', outputSize: '2K' }]) {
      expect(resizeModeOf(p, plan.resizeMode(p))).toBe(plan.resizeMode(p));
      expect(resizeModeOf(p)).toBe(plan.resizeMode(p));
    }
    for (const p of [{ fit: 'extend', outputSize: '2K' }, { fit: 'extend', outputSize: '2K', model: NB3 }, { fit: 'extend', outputSize: '2K', model: 'gemini-3.1-flash-image' }]) {
      expect(MODEL_OPTIONS[resizeModelOf(p, prompt.LEGACY_EXPAND_MODEL ?? PRO)].apiModel).toBe(plan.resizeModel(p));
    }
  });
});

describe('chip source gates', () => {
  const chip = src('components/workshop/nodePanels/ModelChip.tsx');
  it('Resize branch: rules from generateModels, one retypeNode + labelLastEdit, prices via modelMenuPrices first', () => {
    expect(chip).toMatch(/resizeModelSwitch\(/);
    expect(chip).toMatch(/resizeMenuRows\(/);
    expect(chip).toMatch(/modelMenuPrices\(/);
    expect(chip).toMatch(/store\.retypeNode\(node\.id, change\.patch\);\s*store\.labelLastEdit\(change\.label\);/);
    expect(chip).toMatch(/data-model-chip-for=\{node\.type\}/);
  });
});
