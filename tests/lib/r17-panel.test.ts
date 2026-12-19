// R17 lane PANEL — Generate inspector: L5 "What will be sent" first + open, L6 chips (default marked), L8 five sections
// remembered per card TYPE + input groups with role lines + Results, L2 model chip on top, L1 no price, L10 failure note.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { clampRun, INPUT_GROUPS, inputGroupOf, inputGroups, requestSummary } from '@/components/workshop/prompt/GenerateInputList';
import { GENERATE_SECTIONS, maskSizeNotice, pictureLimitText, sectionOfField, withoutPrice } from '@/components/workshop/nodePanels/GeneratePanel';
import { isPanelSectionOpen, PANEL_SECTIONS_KEY, usePanelSectionStore } from '@/components/workshop/nodePanels/panelSections';

const src = (f: string) => readFileSync(resolve(__dirname, '../../', f), 'utf8');
const PANEL = src('components/workshop/nodePanels/GeneratePanel.tsx');
const LIST = src('components/workshop/prompt/GenerateInputList.tsx');
const RUNSTATE = src('components/workshop/nodePanels/GenerateRunState.tsx');

const node = (id: string, type: string, extra: Partial<PipelineNode> = {}): PipelineNode =>
  ({ id, type, title: type, stage: 'concept', params: {}, variants: [], status: 'idle', ...extra } as unknown as PipelineNode);
const input = (port: string, source: PipelineNode, layers?: unknown[]) => ({
  edge: { id: `e-${port}-${source.id}`, from: source.id, fromPort: 'out', to: 'g', toPort: port, type: 'image' } as PipelineEdge,
  port, type: 'image', source, variant: { id: 'v', image: '/x.png', layers } as never, variants: [],
}) as never;

describe('L8 sections: five, in order, each face word opens one', () => {
  it('order is What will be sent · Inputs · Model & picture · Output · Results', () => {
    expect(GENERATE_SECTIONS.map((x) => x.title)).toEqual(['What will be sent', 'Inputs', 'Model & picture', 'Output', 'Results']);
  });
  it('face words map to their section', () => {
    expect(sectionOfField('prompt')).toBe('sent');
    expect(sectionOfField('inputs')).toBe('inputs');
    expect(sectionOfField('imageSize')).toBe('model');
    expect(sectionOfField('variantCount')).toBe('model');
    expect(sectionOfField('nameTemplate')).toBe('output');
    expect(sectionOfField('saveTo')).toBe('output');
    // The model is the chip at the panel top (L2) — no section to open.
    expect(sectionOfField('model')).toBeUndefined();
  });
  it('every section renders through the remembered Section (no local useState fold)', () => {
    for (const k of ['sent', 'inputs', 'model', 'output', 'results']) expect(PANEL).toContain(`k="${k}"`);
    // R19 KIT: the remembered fold lives in the shared PanelSection (panelKit.tsx); Generate's Section renders it.
    expect(PANEL).toMatch(/<PanelSection type=\{type\} k=\{k\}/);
    expect(src('components/workshop/nodePanels/panelKit.tsx')).toMatch(/const sections = usePanelSections\(type\)/);
    expect(PANEL).not.toMatch(/const \[open, setOpen\] = useState\(start\)/);
  });
});

describe('L8 fold memory per card TYPE (panelSections)', () => {
  beforeEach(() => usePanelSectionStore.setState({ open: {}, revealed: {} }));
  it('defaults open; a fold on one Generate applies to every Generate, not to other types', () => {
    const st = () => usePanelSectionStore.getState();
    expect(isPanelSectionOpen(st(), 'generate', 'inputs')).toBe(true);
    st().setOpen('generate', 'inputs', false);
    expect(isPanelSectionOpen(st(), 'generate', 'inputs')).toBe(false);
    expect(isPanelSectionOpen(st(), 'sheet', 'inputs')).toBe(true);
  });
  it('a reveal (face word) opens without becoming the choice; folding it again sticks', () => {
    const st = () => usePanelSectionStore.getState();
    st().setOpen('generate', 'model', false);
    st().reveal('generate', 'model');
    expect(isPanelSectionOpen(st(), 'generate', 'model')).toBe(true);
    expect(st().open.generate.model).toBe(false);
    st().setOpen('generate', 'model', false);
    expect(isPanelSectionOpen(st(), 'generate', 'model')).toBe(false);
  });
  it('persists only the choices, under ars:panel-sections', () => {
    usePanelSectionStore.getState().setOpen('generate', 'results', false);
    usePanelSectionStore.getState().reveal('generate', 'sent');
    const opts = (usePanelSectionStore as unknown as { persist: { getOptions: () => { name: string; partialize: (s: unknown) => unknown } } }).persist.getOptions();
    expect(opts.name).toBe(PANEL_SECTIONS_KEY);
    expect(opts.partialize(usePanelSectionStore.getState())).toEqual({ open: { generate: { results: false } } });
  });
});

describe('L8 input groups with one role line each', () => {
  const prompt = node('p', 'prompt');
  const imp = node('i', 'import');
  const gen = node('g0', 'generate');
  const ch = node('c', 'character');
  it('groups by kind in panel order; an earlier Generate is "Earlier results"; Layers lists overlay layers', () => {
    const ins = [
      input('pictures', gen), input('prompt', prompt), input('characters', ch), input('sketch', imp),
      input('annotated', imp, [{ name: 'Hat', kind: 'mask', visible: true }, { name: 'Logo', kind: 'image', visible: true }]),
    ];
    const g = inputGroups(ins, ['prompt', 'pictures', 'sketch', 'annotated', 'characters']);
    expect(g.map((x) => x.key)).toEqual(['text', 'pictures', 'sketch', 'characters', 'layers', 'earlier']);
    expect(g.find((x) => x.key === 'earlier')!.rows.map((r: { source: { id: string } }) => r.source.id)).toEqual(['g0']);
    expect(g.find((x) => x.key === 'layers')!.layerLines![0].layers).toEqual([{ name: 'Hat', kind: 'mask' }, { name: 'Logo', kind: 'image' }]);
  });
  it('Text is always there (it holds the Instruction); empty groups are hidden', () => {
    expect(inputGroups([]).map((x) => x.key)).toEqual(['text']);
  });
  it('every group has a plain one-line explanation, no internal ids', () => {
    for (const d of INPUT_GROUPS) {
      expect(d.line.length).toBeGreaterThan(20);
      expect(d.line).not.toMatch(/__|params\.|\bport\b|edge/);
    }
    expect(inputGroupOf({ port: 'palette', source: { type: 'palette' } })).toBe('style');
    expect(inputGroupOf({ port: 'location', source: { type: 'location' } })).toBe('characters');
  });
  it('rows keep their role radios and show the role line', () => {
    expect(LIST).toMatch(/pictureRow && <RoleRadios/);
    expect(LIST).toMatch(/data-gen-role-line/);
    expect(LIST).toMatch(/data-gen-input-group=\{g\.key\}/);
    expect(LIST).toMatch(/data-gen-group-line/);
  });
});

describe('L5 What will be sent (open, exact, every run)', () => {
  it('run switch clamps', () => {
    expect(clampRun(-1, 3)).toBe(0);
    expect(clampRun(5, 3)).toBe(2);
    expect(clampRun(1, 3)).toBe(1);
    expect(clampRun(0, 0)).toBe(0);
  });
  it('shows items[k].prompt verbatim (data-gen-prompt) and is not a closed <details>', () => {
    expect(LIST).toMatch(/<pre className=\{gs\.prompt\} data-gen-prompt[^>]*>\{item\.prompt\}<\/pre>/);
    const sent = LIST.slice(LIST.indexOf('export const WhatWillBeSent'), LIST.indexOf('export const RequestSummary'));
    expect(sent).not.toMatch(/<details/);
    expect(PANEL.indexOf('k="sent"')).toBeLessThan(PANEL.indexOf('k="inputs"'));
  });
  it('count line drops "Show"', () => {
    expect(requestSummary({ counts: { runs: 1 }, items: [{ pictures: [], docs: ['a'] }] } as never).title).toBe('words + 1 document');
  });
});

describe('L1: no price in the panel', () => {
  it('help sentences quoting a price are dropped', () => {
    expect(withoutPrice('Lets the model look things up. Google bills searches past 5,000 a month ($14 per 1,000). No real people come from image search.'))
      .toBe('Lets the model look things up. No real people come from image search.');
    expect(withoutPrice('Results per picture — multiplies the runs (and the price).')).toBe('Results per picture — multiplies the runs (and the price).');
  });
  it('no formatUsd / ≈ $ / per run price in panel or input list', () => {
    for (const f of [PANEL, LIST]) {
      expect(f).not.toMatch(/formatUsd|≈ \$|per run\b.*usd|first\.usd/);
    }
  });
});

describe('L6 chips: format + size, default marked; JPEG refused with a transparent background', () => {
  it('format and size are ChipRadios with the default marked', () => {
    expect(PANEL).toMatch(/<ChipRadios node=\{node\} id="imageSize"/);
    expect(PANEL).toMatch(/<ChipRadios node=\{node\} id="format"/);
    expect(PANEL).toMatch(/v === dflt && <small className=\{s\.dflt\} data-chip-default>default<\/small>/);
    expect(PANEL).toMatch(/transparent && v === 'jpg'/);
  });
});

describe('L2 + L9: model chip on top; model options from MODEL_OPTIONS', () => {
  it('chip is in the top row; no model <select> left in the panel', () => {
    expect(PANEL).toMatch(/<ModelChip node=\{node\} apiKey=\{apiKey\} placement="panel" \/>/);
    expect(PANEL).not.toMatch(/id="model" optionNote/);
  });
  it('grounding and safety are drawn when the def has them and the model takes them', () => {
    expect(PANEL).toMatch(/modelOption\('grounding'\)/);
    expect(PANEL).toMatch(/modelOption\('safety'\)/);
  });
  it('mask at 4K/8K says masked edits run at 2K (once)', () => {
    const plan = (masked: boolean, warnings: string[] = []) => ({ items: [{ masked }], call: {}, warnings }) as never;
    expect(maskSizeNotice(plan(true), '4K')).toMatch(/Masked edits run at 2K/);
    expect(maskSizeNotice(plan(true), '8K')).toMatch(/8K/);
    expect(maskSizeNotice(plan(true), '2K')).toBeUndefined();
    expect(maskSizeNotice(plan(false), '4K')).toBeUndefined();
    expect(maskSizeNotice(plan(true, ['Masked edits run at 2K.']), '4K')).toBeUndefined();
  });
  it('picture limit line', () => {
    expect(pictureLimitText('nb3')).toBe('Up to 4 people · 10 objects');
  });
});

describe('L10: model failure = one sentence + one fix; raw text under Details', () => {
  it('uses modelFailureFix and hides the raw message behind Details', () => {
    expect(RUNSTATE).toMatch(/modelFailureFix\(node,/);
    expect(RUNSTATE).toMatch(/<details className=\{s\.details\} data-gen-fail-details>\s*<summary>Details<\/summary>/);
    // exactly ONE fix button
    const note = RUNSTATE.slice(RUNSTATE.indexOf('export const ModelFixNote'), RUNSTATE.indexOf('function openAiSettings'));
    expect(note.match(/<button /g)?.length).toBe(1);
  });
});
