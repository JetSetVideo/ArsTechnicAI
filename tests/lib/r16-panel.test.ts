// R16 lane PANEL — Generate inspector (GN-7 order, GN-6 top line, GN-1 role radios on every picture row, Add input
// chips that create + wire, A11Y-02 no sticky block, A11Y-03 Space kept, A11Y-10 radio arrows, A11Y-11 focus rings).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { addInputChoices, radioStep, requestSummary, roleWord } from '@/components/workshop/prompt/GenerateInputList';
import { keepSpaceInPanel, SPACE_KEEPERS } from '@/components/workshop/nodePanels/GeneratePanel';
import { typeColor } from '@/lib/pipeline/typeFamily';

const src = (f: string) => readFileSync(resolve(__dirname, '../../', f), 'utf8');
const PANEL = 'components/workshop/nodePanels/GeneratePanel.tsx';
const LIST = 'components/workshop/prompt/GenerateInputList.tsx';

const node = (id: string, type: string, extra: Partial<PipelineNode> = {}): PipelineNode =>
  ({ id, type, title: type, stage: 'concept', params: {}, variants: [], status: 'idle', ...extra } as unknown as PipelineNode);
const edge = (id: string, from: string, to: string, toPort: string, type = 'image'): PipelineEdge =>
  ({ id, from, fromPort: 'out', to, toPort, type } as PipelineEdge);

describe('radioStep (A11Y-10: arrows move + select, wrap, Home/End)', () => {
  it('moves and wraps', () => {
    expect(radioStep('ArrowRight', 0, 4)).toBe(1);
    expect(radioStep('ArrowDown', 3, 4)).toBe(0);
    expect(radioStep('ArrowLeft', 0, 4)).toBe(3);
    expect(radioStep('ArrowUp', 2, 4)).toBe(1);
    expect(radioStep('Home', 2, 4)).toBe(0);
    expect(radioStep('End', 0, 4)).toBe(3);
  });
  it('ignores other keys', () => {
    expect(radioStep('Enter', 0, 4)).toBeNull();
    expect(radioStep(' ', 0, 4)).toBeNull();
    expect(radioStep('ArrowRight', 0, 0)).toBeNull();
  });
});

describe('requestSummary (GN-7: covers EVERY connected asset, all runs)', () => {
  const pic = (src: string, role: string, port = 'pictures') => ({ src, role, label: src, port, nodeId: 'n', variantId: src });
  it('counts distinct pictures across all runs, not only run 1', () => {
    const plan = {
      counts: { runs: 3, sets: 3, lists: 1, count: 1 },
      items: [
        { pictures: [pic('a.webp', 'subject'), pic('ref.webp', 'reference'), pic('sk.webp', 'sketch', 'sketch')], docs: ['brief.pdf'] },
        { pictures: [pic('b.webp', 'subject'), pic('ref.webp', 'reference'), pic('sk.webp', 'sketch', 'sketch')], docs: ['brief.pdf'] },
        { pictures: [pic('c.webp', 'subject'), pic('ref.webp', 'reference'), pic('sk.webp', 'sketch', 'sketch')], docs: [] },
      ],
    } as never;
    const sum = requestSummary(plan);
    expect(sum.pictures.map((p) => p.src)).toEqual(['a.webp', 'ref.webp', 'sk.webp', 'b.webp', 'c.webp']);
    expect(sum.pictures.find((p) => p.src === 'ref.webp')!.runs).toBe(3);
    expect(sum.pictures.find((p) => p.src === 'a.webp')!.runs).toBe(1);
    expect(sum.docs).toEqual(['brief.pdf']);
    // R17 GX-5: the section is open by default — the count line drops "Show exact prompt".
    expect(sum.title).toBe('words + 5 pictures + 1 document');
  });
  it('words-only request', () => {
    const sum = requestSummary({ counts: { runs: 1 }, items: [{ pictures: [], docs: [] }] } as never);
    expect(sum.title).toBe('words');
  });
  it('role words are the user words (legacy style/location read as Reference)', () => {
    expect(roleWord('notes')).toBe('Picture + notes');
    expect(roleWord('style')).toBe('Reference');
    expect(roleWord('sketch')).toBe('Sketch');
  });
});

describe('addInputChoices (GN-7: coloured chips, a click makes + wires a card)', () => {
  it('offers free inputs AND inputs that take several, each with the card that fits, in family colours', () => {
    const gen = node('g', 'generate');
    const imp = node('i', 'import');
    const choices = addInputChoices(gen, [gen, imp], [edge('e1', 'i', 'g', 'pictures')]);
    const ports = new Set(choices.map((c) => c.port.id));
    expect(ports.has('prompt')).toBe(true);
    // Pictures is multi: still offered after one picture is wired.
    expect(ports.has('pictures')).toBe(true);
    for (const c of choices) {
      expect(c.color).toBe(typeColor(c.port.type));
      expect(c.maker.type).not.toBe('generate');
      expect(c.label).not.toMatch(/undefined/);
    }
    const prompt = choices.find((c) => c.port.id === 'prompt')!;
    expect(prompt.maker.type).toBe('prompt');
    expect(prompt.family).toBe('text');
    expect(choices.find((c) => c.port.id === 'pictures')!.family).toBe('picture');
  });
  it('a single input that is wired is not offered again', () => {
    const gen = node('g', 'generate');
    const imp = node('i', 'import');
    const choices = addInputChoices(gen, [gen, imp], [edge('e1', 'i', 'g', 'annotated')]);
    expect(choices.some((c) => c.port.id === 'annotated')).toBe(false);
  });
});

describe('keepSpaceInPanel (A11Y-03: Space acts on the panel control even with the pointer over the canvas)', () => {
  const target = (match: boolean) => ({ closest: (sel: string) => (match && sel === SPACE_KEEPERS ? {} : null) });
  it('stops Space on a control before the window-level canvas pan sees it', () => {
    const stop = vi.fn();
    expect(keepSpaceInPanel({ key: ' ', code: 'Space', target: target(true) as never, stopPropagation: stop })).toBe(true);
    expect(stop).toHaveBeenCalledOnce();
  });
  it('leaves other keys and non-controls alone', () => {
    const stop = vi.fn();
    expect(keepSpaceInPanel({ key: 'Enter', code: 'Enter', target: target(true) as never, stopPropagation: stop })).toBe(false);
    expect(keepSpaceInPanel({ key: ' ', code: 'Space', target: target(false) as never, stopPropagation: stop })).toBe(false);
    expect(stop).not.toHaveBeenCalled();
  });
});

describe('panel source gates (H3/H4/H5, GN-7 order, A11Y-02/11)', () => {
  const panel = src(PANEL);
  const list = src(LIST);
  it('no run row, no confirm, no Seed in the panel (toolbar runs, H4/H5)', () => {
    expect(panel).not.toMatch(/Run first item/);
    expect(panel).not.toMatch(/data-gen-run="all"|data-gen-run="first"/);
    expect(panel).not.toMatch(/runNode\(/);
    expect(panel).not.toMatch(/id="seed"|id="seedLock"/);
    expect(panel).not.toMatch(/rs\.runBlock/);
  });
  it('the card has no Run button and shows the sentence face (H3)', () => {
    expect(panel).toMatch(/cardRun: false/);
    expect(panel).toMatch(/Card: GenerateCardFace/);
    expect(panel).not.toMatch(/registerCardNote\('generate'/);
  });
  // R17 L8 replaced the GN-7 order (output line → Make → summary → Inputs → Picture → Save): Make + model chip on top,
  // then What will be sent · Inputs · Model & picture · Output · Results (pinned in tests/lib/r17-panel.test.ts).
  it('order (R17 L8): Make → model chip → What will be sent → Inputs → Model & picture → Output (format, name, Save to) → Results', () => {
    const at = (needle: string) => { const i = panel.indexOf(needle, panel.indexOf('return (\n    <div ref={rootRef}')); expect(i, needle).toBeGreaterThan(0); return i; };
    const order = ['aria-label="Make"', '<ModelChip', 'k="sent"', 'k="inputs"', 'k="model"', 'id="aspectRatio"', 'id="imageSize"',
      'id="variantCount"', 'k="output"', /* R19 KIT: the output line is the kit's OutputBlock line (data-gen-out via hook 'gen') */ '<OutputBlock', "hook: 'gen'", 'id="format"', 'id="nameTemplate"', 'id="saveTo"', 'k="results"'];
    const pos = order.map(at);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
  });
  it('A11Y-02: nothing sticky left in the run state styles', () => {
    expect(src('components/workshop/nodePanels/GenerateRunState.module.css')).not.toMatch(/position:\s*sticky/);
  });
  it('A11Y-11: one 2 px focus ring on every panel control', () => {
    const css = src('components/workshop/nodePanels/GeneratePanel.module.css');
    expect(css).toMatch(/\.panel select:focus-visible[\s\S]{0,200}outline: 2px solid #00d4aa/);
  });
  it('inputs: thumb only when the row has a picture; role radios on every picture row; Add input creates + wires', () => {
    expect(list).toMatch(/\{v\?\.image && <div className=\{gs\.inputThumb\}/);
    expect(list).toMatch(/pictureRow && <RoleRadios/);
    expect(list).toMatch(/isPictureRolePort\(i\.port\)/);
    expect(list).toMatch(/addMakerCard\(node\.id, c\.port, c\.maker\)/);
    expect(list).not.toMatch(/startEdge\(/);
    expect(list).toMatch(/<details className=\{gs\.addInput\}/);
    expect(list).toMatch(/role="radio" aria-checked=\{on\} tabIndex=\{r === tabStop \? 0 : -1\}/);
  });
});
