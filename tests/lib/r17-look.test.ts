// R17 lane LOOK — L10 leftovers: link wheel / lanes / plates neutral (user lane colours honoured), Prompt Save readable
// when it cannot act (aria-disabled + reason), hint greys ≥ 4.5:1 (the CSS fix itself is FRAME's file — proposal).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { STAGE_ORDER, STAGES } from '@/lib/pipeline/catalog';
import { contrastRatio, FAMILY_COLORS, NEUTRAL_UI, typeFamilyColor } from '@/lib/pipeline/typeFamily';
import { laneColorOf, linkWheelSlices } from '@/components/workshop/flow/LinkWheelOverlay';

const read = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');
const [S1, S2] = STAGE_ORDER;

describe('L10 · lanes, plates and link-wheel slices are neutral', () => {
  it('laneColorOf: neutral grey by default, the user\'s Settings colour when they picked one', () => {
    expect(laneColorOf(S1)).toBe(NEUTRAL_UI.lane);
    expect(laneColorOf(S1, {})).toBe(NEUTRAL_UI.lane);
    expect(laneColorOf(S1, { [S1]: '' })).toBe(NEUTRAL_UI.lane);
    expect(laneColorOf(S1, { [S1]: '#ff0066' })).toBe('#ff0066');
    expect(laneColorOf(S2, { [S1]: '#ff0066' })).toBe(NEUTRAL_UI.lane);
    // Never the stage hue any more.
    for (const s of STAGE_ORDER) if (STAGES[s].color.toLowerCase() !== NEUTRAL_UI.lane) expect(laneColorOf(s)).not.toBe(STAGES[s].color);
  });

  it('link wheel: slice = lane colour, each card row = family colour of what it makes', () => {
    const choices = [
      { type: 'prompt', title: 'Prompt', stage: S1, icon: 'type', portId: 'x' },
      { type: 'generate', title: 'Generate', stage: S2, icon: 'image', portId: 'x' },
    ];
    const slices = linkWheelSlices(choices, (s) => laneColorOf(s, { [S2]: '#123456' }));
    const byId = Object.fromEntries(slices.map((s) => [s.id, s]));
    expect(byId[S1].color).toBe(NEUTRAL_UI.lane);
    expect(byId[S2].color).toBe('#123456'); // user-set lane colour honoured
    expect(byId[S1].options[0].color).toBe(FAMILY_COLORS.text);
    expect(byId[S2].options[0].color).toBe(typeFamilyColor('generate'));
  });

  it('WorkshopFlow feeds lanes, plates, toolbar and wheel through laneColorOf (no stage hue)', () => {
    const src = read('components/workshop/WorkshopFlow.tsx');
    expect(src).not.toMatch(/STAGES\[knownStage\(stage\)\]\.color/);
    expect(src).toMatch(/laneColorOf\(stage, settings\.appearance\?\.stageLaneColors\)/);
    expect(src.match(/stageColor=\{stageColor\}/g)?.length).toBe(3);
    expect(src).toMatch(/colorOf=\{stageColor\}/);
  });

  it('ChoiceWheel rows wear the slice chrome; only the icon carries the family colour', () => {
    const src = read('components/workshop/ChoiceWheel.tsx');
    expect(src).not.toMatch(/'--stage-color' as string\]: (row|kid)\.color,\n\s*animationDelay/);
    expect(src.match(/data-fan-icon style=\{\{ \['--stage-color' as string\]: (row|kid)\.color \}\}/g)?.length).toBe(2);
    expect(read('components/workshop/flow/LinkWheelOverlay.tsx')).toMatch(/workflowWheelSlice\([^)]*\}, NEUTRAL_UI\.lane\)/);
  });
});

describe('L10 · Prompt Save readable when it cannot act', () => {
  const src = read('components/workshop/nodePanels/PromptPanel.tsx');
  it('aria-disabled + a reason, never `disabled` (keeps focus, keeps contrast)', () => {
    const save = src.slice(src.indexOf('data-snippet-save'), src.indexOf('</button>', src.indexOf('data-snippet-save')));
    expect(save).toMatch(/aria-disabled=\{!payload\.text\.trim\(\) \|\| undefined\}/);
    expect(save).not.toMatch(/\sdisabled=/);
    expect(save).toMatch(/SAVE_SNIPPET_EMPTY/);
    expect(save).toMatch(/if \(payload\.text\.trim\(\)\) setNaming\(''\)/); // the guard is in the handler
    const improve = src.slice(src.indexOf('data-improve-open'), src.indexOf('>', src.indexOf('title=', src.indexOf('data-improve-open'))));
    expect(improve).not.toMatch(/\sdisabled=/);
  });
  it('the soft-off look is ≥ 4.5:1 on the inspector and keeps full opacity', () => {
    const css = read('components/workshop/nodePanels/AuthoringPanels.module.css');
    const block = css.slice(css.indexOf(".softOff[aria-disabled='true']"));
    expect(block).toMatch(/opacity: 1;/);
    const color = block.match(/color: (#[0-9a-f]{6});/i)![1];
    expect(contrastRatio(color, '#171723')).toBeGreaterThanOrEqual(4.5);
  });
});

describe('L10 · hint grey proposal (FRAME applies it to WorkshopFlow.module.css)', () => {
  it('#62627a fails, the proposed #8d8da6 passes on the inspector and the card', () => {
    expect(contrastRatio('#62627a', '#171723')).toBeLessThan(4.5);
    for (const bg of ['#171723', '#131121']) expect(contrastRatio('#8d8da6', bg)).toBeGreaterThanOrEqual(4.5);
  });
});
