// R15.2 lane BIBLE-UI — CH-10 colours that show colour, CH-11 kind / size / states / relations / looks over time,
// CH-12 save buttons, E7 (prompt block names the Sheet; nothing drawn over the portrait), blind Q7/Q10 (visible
// "Add pictures" on the face, the hero chip leads to a visible ★). Pure + source gates; no paid call.
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import {
  EYE_COLOURS, HAIR_COLOURS, MONK_SCALE, bibleOf, compileBible, emptyBible, fromLegacy, statesOf, withBible, type CharacterBible,
} from '../../lib/bible';
import { CHARACTER_SHEET_TYPE } from '../../lib/pipeline/runners/characterSheet';
import { PIPELINE_NODE_DEFS, defaultParams } from '../../lib/pipeline/catalog';
import { characterPromptView } from '../../components/workshop/bible/promptView';
import { useBibleSections } from '../../components/workshop/bible/bibleSections';
import {
  addRelation, addState, customColour, formatSize, moveState, parseSizeText, pickColour, pickedSwatch, promptTitle,
  relationTargetName, removeRelation, removeState, setKind, setLookState, setSize, setSkinStep, shownHex, typeColourWord,
  updateState,
} from '../../components/workshop/bible/bibleTraits';
import type { PipelineEdge, PipelineNode } from '../../types/pipeline';
import { node } from './bible-fixtures';

const repo = resolve(__dirname, '../..');
const src = (p: string) => readFileSync(resolve(repo, p), 'utf8');
let seq = 0;
const nid = (p: string) => `${p}-${++seq}`;
const S = () => usePipelineStore.getState();
const mara = (): CharacterBible => ({ ...fromLegacy({ name: 'Mara' }), identityLock: ['freckles', 'scar', 'green eyes'] });

describe('CH-10 · colours', () => {
  it('MONK_SCALE has 10 steps the swatches paint (rendered from the data, not hard-coded)', () => {
    expect(MONK_SCALE.map((m) => m.step)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const ui = src('components/workshop/bible/TraitSections.tsx');
    expect(ui).toMatch(/MONK_SCALE\.map\(\(m\) => m\.step\)/);
    expect(ui).toMatch(/style=\{m \? \{ background: m\.hex \}/);
    expect(ui).toMatch(/role="radiogroup"/);
    expect(ui).toMatch(/Monk skin tone scale|MONK_HELP/);
    // the old jargon select is gone
    expect(src('components/workshop/bible/BiblePanel.tsx')).not.toMatch(/Skin tone \(Monk\)/);
  });
  it('skin step pick: one edit, same bible when unchanged, prompt sends the step as before', () => {
    const b = mara();
    const s3 = setSkinStep(b, 3);
    expect(s3.skinTone).toBe(3);
    expect(setSkinStep(s3, 3)).toBe(s3);
    expect(setSkinStep(s3, undefined).skinTone).toBeUndefined();
    expect(compileBible(s3).text).toBe(compileBible({ ...b, skinTone: 3 }).text);
  });
  it('eyes swatch "green" = word + hex; compile identical to typing "green"; hex never in the prompt', () => {
    const green = EYE_COLOURS.find((c) => c.name === 'green')!;
    const picked = pickColour(mara(), 'eyes', green);
    expect(picked.eyes).toBe('green');
    expect(picked.colours?.eyes).toBe(green.hex);
    const typed = { ...mara(), eyes: 'green' };
    expect(compileBible(picked).text).toBe(compileBible(typed).text);
    expect(compileBible(picked).text).not.toContain(green.hex);
    expect(pickColour(picked, 'eyes', green)).toBe(picked);
    expect(pickedSwatch(typed, 'eyes')?.name).toBe('green'); // legacy typed word lights its swatch
    expect(shownHex(typed, 'eyes')).toBe(green.hex);
  });
  it('typing an unknown word clears the hex; a known word keeps its swatch hex', () => {
    const picked = pickColour(mara(), 'hair', HAIR_COLOURS.find((c) => c.name === 'auburn')!);
    const odd = typeColourWord(picked, 'hair', 'teal streaks');
    expect(odd.hair).toBe('teal streaks');
    expect(odd.colours).toBeUndefined();
    expect(typeColourWord(picked, 'hair', 'Blonde').colours?.hair).toBe(HAIR_COLOURS.find((c) => c.name === 'blonde')!.hex);
  });
  it('custom hex → word = nearest named colour; bad code refused with a reason', () => {
    const c = customColour(mara(), 'eyes', '#4e7b3b');
    expect(typeof c).toBe('object');
    expect((c as CharacterBible).eyes).toBe('green');
    expect((c as CharacterBible).colours?.eyes).toBe('#4e7b3b');
    expect(customColour(mara(), 'eyes', 'greenish')).toMatch(/not a colour code/);
  });
});

describe('CH-11 · kind, size, states, looks over time, relations', () => {
  it('kind: person = absent field; vehicle stored', () => {
    const b = mara();
    const v = setKind(b, 'vehicle');
    expect(v.kind).toBe('vehicle');
    expect(setKind(v, 'vehicle')).toBe(v);
    expect('kind' in setKind(v, 'person')).toBe(false);
    expect(setKind(b, 'person')).toBe(b);
  });
  it('size: typed in any unit → cm; display unit; refusals', () => {
    expect(parseSizeText('4.5 m')).toEqual({ cm: 450 });
    expect(parseSizeText('4.5', 'm')).toEqual({ cm: 450 });
    expect(parseSizeText('14 ft')).toEqual({ cm: 426.7 });
    expect(parseSizeText('')).toEqual({});
    expect('error' in parseSizeText('long')).toBe(true);
    expect('error' in parseSizeText('500 m')).toBe(true);
    expect(formatSize(450, 'm')).toBe('4.5 m');
    const b = setSize(mara(), 'lengthCm', 450);
    expect(b.lengthCm).toBe(450);
    expect(setSize(b, 'lengthCm', 450)).toBe(b);
  });
  it('states: add / edit / marks / move / remove; looks worn from a state; statesOf sees them', () => {
    let b = mara();
    const a = addState(b, 'After the battle', nid); b = a.bible;
    const c = addState(b, 'Old age', nid); b = c.bible;
    b = updateState(b, a.state.id, { delta: 'loses the left hand', marks: ['scar on the cheek', ' '] });
    expect(b.states?.[0]).toMatchObject({ name: 'After the battle', delta: 'loses the left hand', marks: ['scar on the cheek'] });
    expect(updateState(b, a.state.id, { delta: 'loses the left hand' })).toBe(b);
    b = moveState(b, c.state.id, -1);
    expect(statesOf(b).map((s) => s.name)).toEqual(['Old age', 'After the battle']);
    b = { ...b, looks: [{ id: 'l1', name: 'Look A' }] };
    b = setLookState(b, 'l1', a.state.id);
    expect(b.looks[0].stateId).toBe(a.state.id);
    b = updateState(b, a.state.id, { lookId: 'l1' });
    expect(b.states?.find((s) => s.id === a.state.id)?.lookId).toBe('l1');
    b = removeState(b, a.state.id);
    expect(b.looks[0].stateId).toBeUndefined();
    expect(b.states?.map((s) => s.name)).toEqual(['Old age']);
  });
  it('relations: live card name, stored name when the card is gone; never in the Sheet prompt', () => {
    let b = addRelation(mara(), 'sister of', { nodeId: 'j', name: 'Jonas' }, nid);
    const rel = b.relations![0];
    expect(relationTargetName(rel, (id) => (id === 'j' ? 'Jonas Voss' : undefined))).toEqual({ name: 'Jonas Voss', onCanvas: true });
    expect(relationTargetName(rel, () => undefined)).toEqual({ name: 'Jonas', onCanvas: false });
    const c = withBible(node('c', 'character-profile', []), b) as PipelineNode;
    expect(characterPromptView(c, [c], []).prompt).not.toMatch(/sister|Jonas/);
    b = removeRelation(b, rel.id);
    expect(b.relations).toBeUndefined();
  });
  it('the panel shows the new sections and hides person-only fields by kind', () => {
    const s = src('components/workshop/bible/BiblePanel.tsx');
    expect(s).toMatch(/k="states" title="States over time"/);
    expect(s).toMatch(/k="relations" title="Relations \(not sent to models\)"/);
    expect(s).toMatch(/<KindPicker /);
    expect(s).toMatch(/title=\{person \? 'Body and scale' : 'Size'\}/);
    expect(s).toMatch(/\{f\.skinTone && <SkinSwatches/);
    expect(s).toMatch(/<LookStateSelect /);
  });
});

describe('CH-12 · save buttons come from LIBRARY (R15.2 FIX F4: one saved copy, one owner card)', () => {
  // Changed in the FIX wave: the bar no longer hard-codes "Save / Update saved copy (project|library)" (ADV2-12 — the
  // 2nd Update silently MOVED the copy); it renders LIBRARY's `saveButtons()` and runs each with `runSaveButton()`.
  it('renders saveButtons() and runs runSaveButton(); no hard-coded scope buttons', () => {
    const s = src('components/workshop/bible/TraitSections.tsx');
    expect(s).toMatch(/import \{ saveButtons, type SaveButton \} from '\.\.\/cast\/libraryModel'/);
    expect(s).toMatch(/saveButtons\(node, nodes, \{/);
    expect(s).toMatch(/runSaveButton\(id, btn\)/);
    expect(s).not.toMatch(/Update saved copy \((project|library)\)/);
    expect(src('components/workshop/bible/BiblePanel.tsx')).toMatch(/<SaveBar id=\{node\.id\}/);
  });
});

describe('E7 · whose prompt; nothing over the portrait', () => {
  it('the prompt block names the Sheet card', () => {
    const c = withBible(node('c', 'character-profile', []), mara()) as PipelineNode;
    const def = PIPELINE_NODE_DEFS[CHARACTER_SHEET_TYPE];
    const s = { ...node('s', CHARACTER_SHEET_TYPE, []), title: 'Sheet 1', params: defaultParams(def) } as PipelineNode;
    const e = { id: 'e', from: 'c', fromPort: 'character', to: 's', toPort: 'character', type: 'character' } as PipelineEdge;
    const v = characterPromptView(c, [c, s], [e]);
    expect(v.sheetName).toBe('Sheet 1');
    expect(promptTitle(v)).toBe("What the Character Sheet 'Sheet 1' will send");
    expect(promptTitle(characterPromptView(c, [c], []))).toMatch(/^What a new Character Sheet would send/);
    expect(src('components/workshop/bible/BiblePrompt.tsx')).toMatch(/data-bible-prompt-title>\{promptTitle\(view\)\}/);
  });
  it('the card face draws no text over the picture (no absolute chips in the picture box); add strip sits under it', () => {
    const face = src('components/workshop/bible/BibleCardFace.tsx');
    expect(face).not.toMatch(/styles\.heroChip\b/);
    expect(face).not.toMatch(/\.identityLock|\.marks\b|\.states\b/);
    expect(face).toMatch(/<span className=\{styles\.faceHeroPic\}><img [^>]*\/><\/span>/);
    expect(face).toMatch(/data-bible-add-strip/);
    expect(face).toMatch(/or drop files here/);
  });
});

describe('Blind Q10 · the hero chip leads to a visible ★', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('flashStars opens References, asks for a reveal and glows for 4 s', () => {
    useBibleSections.getState().flashStars('c');
    const st = useBibleSections.getState();
    expect(st.open.c?.refs).toBe(true);
    expect(st.reveal).toMatchObject({ nodeId: 'c', key: 'refs' });
    expect(st.starFlash?.nodeId).toBe('c');
    vi.advanceTimersByTime(4100);
    expect(useBibleSections.getState().starFlash).toBeNull();
    expect(src('components/workshop/bible/BibleCardFace.tsx')).toMatch(/flashStars\(node\.id\)/);
    const panel = src('components/workshop/bible/BiblePanel.tsx');
    expect(panel).toMatch(/\{noHero && <span>Make hero<\/span>\}/);
  });
});

describe('store: a swatch pick is ONE labelled undo step', () => {
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); vi.advanceTimersByTime(1000); });
  afterEach(() => { S().clearAll(); vi.advanceTimersByTime(1000); vi.useRealTimers(); });
  it('Set Mara eye colour to green → undo restores', () => {
    const c = withBible(node('c', 'character-profile', []), { ...emptyBible(), name: 'Mara' }) as PipelineNode;
    usePipelineStore.setState({ nodes: [c], edges: [] });
    vi.advanceTimersByTime(1000);
    const depth = S().undoDepth;
    const green = EYE_COLOURS.find((x) => x.name === 'green')!;
    expect(S().bibleEdit('c', 'Set Mara eye colour to green', (b) => pickColour(b, 'eyes', green))).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(S().undoDepth).toBe(depth + 1);
    const b = bibleOf(S().nodes[0]);
    expect([b.eyes, b.colours?.eyes]).toEqual(['green', green.hex]);
    S().undo();
    vi.advanceTimersByTime(1000);
    expect(bibleOf(S().nodes[0]).eyes).toBeUndefined();
  });
});
