// R16 FIX lane LOOK — K9 (stage colour leftovers, ADV-04) + K10 (Space types in every text field, ADV-03).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isTextEntry, SPACE_OWNERS, SPACE_PANELS, spaceStartsCanvasPan, titleFieldValue } from '@/lib/canvas/typing';
import { displayTitle } from '@/lib/pipeline/nodeDisplay';
import {
  contrastRatio, FAMILY_COLORS, GENERATE_GRADIENT, inspectorFamilyStyle, NEUTRAL_UI, typeFamilyColor, WORKSHOP_SURFACES,
} from '@/lib/pipeline/typeFamily';

const read = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

/** A fake focused element: which selectors its `closest` would find. */
function el(o: { tag?: string; ce?: boolean; control?: boolean; panel?: boolean; insideEditable?: boolean } = {}) {
  return {
    tagName: o.tag ?? 'DIV',
    isContentEditable: !!o.ce,
    closest: (sel: string) => {
      if (sel === SPACE_OWNERS) return o.control ? {} : null;
      if (sel === SPACE_PANELS) return o.panel ? {} : null;
      if (sel.includes('contenteditable')) return o.insideEditable ? {} : null;
      return null;
    },
  };
}

describe('K10 · Space types in every text field (ADV-03)', () => {
  it('root cause of "Parisstreet": the inspector title was bound to the TRIMMED display title', () => {
    // Typing "Paris " stored "Paris " but the field re-rendered displayTitle() = "Paris", so the space vanished.
    expect(displayTitle({ type: 'generate', title: 'Paris ' } as never)).toBe('Paris');
    // The fixed field shows the raw draft while it still names the card.
    expect(titleFieldValue('Paris ', 'Paris ', 'Paris')).toBe('Paris ');
    expect(titleFieldValue('Paris street', 'Paris street', 'Paris street')).toBe('Paris street');
  });
  it('the title field follows an undo / outside rename (draft no longer names the card)', () => {
    expect(titleFieldValue('Paris ', 'Generate', 'Generate')).toBe('Generate');
    expect(titleFieldValue(null, 'Paris ', 'Paris')).toBe('Paris');
    // An emptied legacy title stays empty while typing (no fallback name pops in under the caret).
    expect(titleFieldValue('', '', 'Import · Picture')).toBe('');
  });
  it('text entry keeps Space everywhere, even with the pointer over the canvas', () => {
    for (const tag of ['INPUT', 'TEXTAREA', 'SELECT', 'input']) {
      expect(isTextEntry(el({ tag }))).toBe(true);
      expect(spaceStartsCanvasPan(el({ tag, control: true }), true)).toBe(false);
      expect(spaceStartsCanvasPan(el({ tag, control: true, panel: true }), true)).toBe(false);
    }
    expect(spaceStartsCanvasPan(el({ ce: true }), true)).toBe(false); // Prompt text, bible notes
    expect(spaceStartsCanvasPan(el({ tag: 'SPAN', insideEditable: true }), true)).toBe(false); // a tag chip inside it
  });
  it('a control in a panel over the canvas (inspector, dialog) keeps Space; the canvas still pans otherwise', () => {
    expect(spaceStartsCanvasPan(el({ tag: 'BUTTON', control: true, panel: true }), true)).toBe(false);
    // Toolbar button (outside the canvas) focused + pointer on the canvas → Space-drag pans (unchanged rule).
    expect(spaceStartsCanvasPan(el({ tag: 'BUTTON', control: true }), true)).toBe(true);
    expect(spaceStartsCanvasPan(el({ tag: 'BUTTON', control: true }), false)).toBe(false);
    // Nothing focused / canvas or card focused → pan.
    expect(spaceStartsCanvasPan(el({ tag: 'BODY' }), true)).toBe(true);
    expect(spaceStartsCanvasPan(null, true)).toBe(true);
  });
  it('the canvas Space handler asks the shared decision (no private editable list left behind)', () => {
    const src = read('components/workshop/flow/useCanvasInput.ts');
    expect(src).toMatch(/spaceStartsCanvasPan\(event\.target as HTMLElement \| null, overCanvasRef\.current\)/);
    expect(src).not.toMatch(/const SPACE_OWNERS/);
    const insp = read('components/workshop/NodeInspector.tsx');
    expect(insp).toMatch(/value=\{titleFieldValue\(draft, node\.title, displayTitle\(node\)\)\}/);
  });
});

describe('K9 · stage colours stay text labels only (ADV-04)', () => {
  it('inspector takes the family colour of the card it shows (Generate = amber + amber→sky icon)', () => {
    const gen = inspectorFamilyStyle({ type: 'generate', params: {} });
    expect(gen['--stage-color']).toBe(FAMILY_COLORS.picture);
    expect(gen['--family-gradient']).toBe(GENERATE_GRADIENT);
    expect(inspectorFamilyStyle({ type: 'prompt', params: {} })['--stage-color']).toBe(FAMILY_COLORS.text);
    expect(inspectorFamilyStyle({ type: 'character-profile', params: {} })['--stage-color']).toBe(FAMILY_COLORS.character);
    const src = read('components/workshop/NodeInspector.tsx');
    expect(src).not.toMatch(/'--stage-color' as string\]: stage\.color/);
    expect(src).toMatch(/style=\{inspectorFamilyStyle\(node\)/);
  });
  it('Add menu: groups neutral, item icons in the family colour of what the card makes', () => {
    expect(typeFamilyColor('prompt')).toBe(FAMILY_COLORS.text);
    expect(typeFamilyColor('generate')).toBe(FAMILY_COLORS.picture);
    expect(typeFamilyColor('character-profile')).toBe(FAMILY_COLORS.character);
    const menu = read('components/workshop/flow/AddNodeMenu.tsx');
    expect(menu).not.toMatch(/stageColor\(stageId\)/);
    expect(menu).toMatch(/'--item-family' as string\]: typeFamilyColor\(def\.type\)/);
    const css = read('components/workshop/WorkshopFlow.module.css');
    const block = (name: string) => css.slice(css.indexOf(`.${name} {`), css.indexOf('}', css.indexOf(`.${name} {`)));
    for (const name of ['addMenuStage', 'addMenuStageTitle', 'addMenuItem']) expect(block(name)).not.toMatch(/--stage-color/);
    expect(css).not.toMatch(/\.addMenu(Stage|Item)[^{]*:hover \{[^}]*--stage-color/);
  });
  it('minimap: marks = card family, lanes/plates = neutral', () => {
    const src = read('components/workshop/WorkshopOverview.tsx');
    expect(src).not.toMatch(/STAGES\[knownStage\(stage\)\]\.color/);
    expect(src).toMatch(/const markColor = \(node: PipelineNode\) => cardFamilies\(node\)\.color/);
    expect(src).not.toMatch(/color: colorOf\(node\.stage\)/);
  });
  it('neutral chrome and menu secondary text are ≥ 4.5:1 on the opaque menu and the inspector', () => {
    for (const c of [NEUTRAL_UI.text, NEUTRAL_UI.icon, '#9b9bb0']) {
      expect(contrastRatio(c, WORKSHOP_SURFACES.menu)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c, WORKSHOP_SURFACES.inspector)).toBeGreaterThanOrEqual(4.5);
    }
    // Lane boxes are graphics (WCAG 1.4.11): ≥ 3:1 on the canvas.
    expect(contrastRatio(NEUTRAL_UI.lane, WORKSHOP_SURFACES.canvas)).toBeGreaterThanOrEqual(3);
    // The old add-menu subtitle grey failed.
    expect(contrastRatio('#71718a', WORKSHOP_SURFACES.menu)).toBeLessThan(4.5);
  });
});
