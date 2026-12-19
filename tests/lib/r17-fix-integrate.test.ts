// R17 FIX integrate — wiring of the fix-wave proposals: model switch remembers per-model options (money P1), menu rows
// carry the card's own prices (P2/P3), the model menu after a failure says "failed just now: <reason>" (never "worked
// with your key"), ONE fix per failure, the Character's live name in the plan (face P1), "Project folder" wording (P3).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { modelFailureFix, modelFailureReason, modelMenuRows, modelSwitch } from '@/lib/pipeline/runState';
import { faceFailure } from '@/components/workshop/nodePanels/generateFaceModel';
import { defaultParams as dp, PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { generatePlan, runInputsFromGraph } from '@/lib/pipeline/generatePlan';
import { characterVersion } from '@/lib/pipeline/characterRefs';
import { outputLine } from '@/lib/files/outputName';
import { modelMenuPrices } from '@/lib/pipeline/runQuote';

const src = (f: string) => readFileSync(resolve(__dirname, '../../', f), 'utf8');
const NB3 = 'gemini-nano-banana-3';
const NB2 = 'gemini-3.1-flash-image';
const card = (params: Record<string, unknown>) => ({ id: 'g', type: 'generate', title: 'Generate', params } as Pick<PipelineNode, 'id' | 'type' | 'title' | 'params'>);

describe('money P1 · modelSwitch = modelSwitchPatch (per-model memory)', () => {
  it('NB3 → NB2 → NB3 brings back 8K + high thinking exactly', () => {
    let params: Record<string, unknown> = { model: 'nb3', imageSize: '8K', thinking: 'high', aspectRatio: '1:8' };
    const a = modelSwitch(card(params), 'nb2')!;
    params = { ...params, ...a.patch };
    expect(params.model).toBe('nb2');
    const b = modelSwitch(card(params), 'nb3')!;
    params = { ...params, ...b.patch };
    expect([params.imageSize, params.thinking, params.aspectRatio]).toEqual(['8K', 'high', '1:8']);
    expect(b.notices.join(' ')).toMatch(/back to 8K/);
  });
});

describe('money P2 · menu price = the price passed in (the toolbar\'s), list price only without a card', () => {
  it('prices override pictureUsd1K', () => {
    const rows = modelMenuRows(card({ model: 'nb3' }), { prices: { [NB3]: 0.049 } });
    expect(rows.find((r) => r.apiModel === NB3)!.usd).toBe(0.049);
    expect(rows.find((r) => r.apiModel === NB3)!.price).toBe('≈ $0.049 per picture');
  });
  it('the chip feeds modelMenuPrices (source gate)', () => {
    expect(src('components/workshop/nodePanels/ModelChip.tsx')).toMatch(/modelMenuPrices\(/);
    expect(typeof modelMenuPrices).toBe('function');
  });
});

describe('integrate · model menu after a failure', () => {
  const failure = { code: 'model-unavailable', message: 'models/gemini-nano-banana-3 is not found for API version v1beta', tried: [NB3] } as never;
  it('a model that worked before and just failed says "failed just now: <plain reason>", never "worked with your key"', () => {
    const rows = modelMenuRows(card({ model: 'nb3' }), { served: [NB3, NB2], worked: [NB3], failure });
    const nb3 = rows.find((r) => r.apiModel === NB3)!;
    expect(nb3.keyNote).toBe('failed just now: not available to your Google key');
    expect(rows.map((r) => r.keyNote)).not.toContain('worked with your key');
  });
  it('plain reasons: key / quota / not available', () => {
    expect(modelFailureReason('API key not valid')).toBe('Google refused the key');
    expect(modelFailureReason('429 RESOURCE_EXHAUSTED')).toBe('the key is over its limit for now');
    expect(modelFailureReason(undefined)).toBe('not available to your Google key');
  });
  it('ONE fix: a served model → Use it; no other served model → the key (never "choose another model")', () => {
    const a = modelFailureFix(card({ model: 'nb3' }), { failure, served: [NB3, NB2] });
    expect(a.fix).toEqual({ kind: 'switch', id: 'nb2', label: 'Use Nano Banana 2' });
    const b = modelFailureFix(card({ model: 'nb3' }), { failure, served: null });
    expect(b.fix.kind).toBe('key');
    expect(b.fix.label).toBe('Check your key in Settings → AI Models');
    const face = faceFailure('x', { modelFailed: true, model: 'Nano Banana 3' });
    expect(face.fixes).toHaveLength(1);
    expect(face.fixes[0].label).toBe('Check your key in Settings → AI Models');
    expect(src('components/workshop/nodePanels/generateFaceModel.ts')).not.toMatch(/Choose another model/);
    // the toolbar's blocked line, the card header and the face read the same modelFailureFix (live key models)
    for (const f of ['components/workshop/flow/RunTargetButton.tsx', 'components/workshop/PipelineNodeCard.tsx', 'components/workshop/nodePanels/GenerateCardFace.tsx']) {
      expect(src(f)).toMatch(/modelFailureFix\(n(ode)?, \{[^}]*served: km\.served, worked: km\.worked/);
    }
  });
});

describe('money P4 · a refused option = its own sentence on the face', () => {
  it('faceFailure reads optionRefusalOf (source gate)', () => {
    expect(src('components/workshop/nodePanels/generateFaceModel.ts')).toMatch(/optionRefusalOf\(details\)/);
  });
});

describe('face P1 · the plan reads the Character\'s live name (prompt head = what is sent)', () => {
  const defaultParams = (t: string) => dp(PIPELINE_NODE_DEFS[t]);
  function plan(name: string, versionName: string) {
    const ch = { id: 'c', type: 'character-profile', title: 'Character', stage: 'world', params: { ...defaultParams('character-profile'), name, appearance: 'grey beard' }, variants: [], status: 'idle' } as unknown as PipelineNode;
    const v = characterVersion({ title: 'Character', params: { ...ch.params, name: versionName } })!;
    ch.variants = [{ id: 'cv', createdAt: 1, ...v } as never];
    ch.activeVariantId = 'cv';
    const pr = { id: 'p', type: 'prompt', title: 'Prompt', stage: 'story', params: { ...defaultParams('prompt'), text: 'A portrait in the rain' }, variants: [], status: 'idle' } as unknown as PipelineNode;
    const g = { id: 'g', type: 'generate', title: 'Generate', stage: 'image', params: { ...defaultParams('generate'), model: 'nb3' }, variants: [], status: 'idle' } as unknown as PipelineNode;
    const edges = [
      { id: 'e1', from: 'p', fromPort: 'text', to: 'g', toPort: 'prompt', type: 'text' },
      { id: 'e2', from: 'c', fromPort: 'character', to: 'g', toPort: 'characters', type: 'character' },
    ] as PipelineEdge[];
    const nodes = [pr, ch, g];
    return generatePlan(g, runInputsFromGraph('g', nodes, edges), { project: 'P', graph: { nodes, edges } });
  }
  it('renamed Character (version still says Amara) → the new name', () => {
    expect(plan('Nia', 'Amara').items[0].prompt).toBe('A portrait in the rain\nCharacters: Nia — grey beard.');
  });
  it('in-sync Character → the same bytes as before the fix', () => {
    expect(plan('Nia', 'Nia').items[0].prompt).toBe('A portrait in the rain\nCharacters: Nia — grey beard.');
  });
});

describe('panel P3 · "Project folder" = the project\'s own folder everywhere', () => {
  it('output line, def option, plan folder label', () => {
    const l = outputLine({ items: [{ name: 'P_g_1', ext: 'png' }] as never, names: { first: 'P_g_1.png', last: 'P_g_1.png', repeats: 0 } } as never, {});
    expect(l.text).toBe('Project folder · P_g_1.png');
    expect(src('lib/pipeline/nodes/generate.ts')).toMatch(/\['project', 'Project folder'\]/);
    expect(src('lib/pipeline/generatePlan.ts')).toMatch(/`Project folder\$\{sub/);
  });
  it('the Characters shelf is "Shared characters"', () => {
    expect(src('components/workshop/cast/libraryModel.ts')).toMatch(/library: 'Shared characters'/);
  });
});
