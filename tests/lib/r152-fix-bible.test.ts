// R15.2 FIX lane BIBLE (FIX2.md row BIBLE-UI + MODEL): F6 text caps + stable sizes across kind flips (BRK2-06/07),
// faceless kinds (object / vehicle) hide Age and never say "same face" (ADV2-13, person prompts byte-identical — the
// golden in r152-model.test.ts still runs), relation field empty + a canvas Character target saves (ADV2-14), prompt
// title never doubles "Character Sheet" (ADV2-15), hero pill one line (ADV2-07), empty sections folded. No paid call.
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import {
  BIBLE_LIMITS, bibleOf, compileBible, fromLegacy, heightCmOf, normalizeBible, withBible, type CharacterBible,
} from '../../lib/bible';
import { CHARACTER_SHEET_TYPE, sheetPlan } from '../../lib/pipeline/runners/characterSheet';
import { PIPELINE_NODE_DEFS, defaultParams } from '../../lib/pipeline/catalog';
import { isSectionOpen } from '../../components/workshop/bible/bibleSections';
import {
  addRelation, addState, deltaProblem, keptNotSentLine, marksProblem, promptTitle, relationCapProblem, relationKindProblem,
  setKind, stateCapProblem, updateRelation, updateState,
} from '../../components/workshop/bible/bibleTraits';
import { setField } from '../../components/workshop/bible/bibleModel';
import { editBible } from '../../components/workshop/bible/bibleWrites';
import type { PipelineNode } from '../../types/pipeline';
import { mara, node } from './bible-fixtures';

const repo = resolve(__dirname, '../..');
const src = (p: string) => readFileSync(resolve(repo, p), 'utf8');
let seq = 0;
const nid = (p: string) => `${p}-${++seq}`;
const S = () => usePipelineStore.getState();
/** What a store write does to a bible: withBible → bibleOf (= normalizeBible on the stored params). */
const stored = (b: CharacterBible) => bibleOf(withBible(node('x', 'character-profile'), b) as PipelineNode);

describe('F6 · caps (BRK2-06)', () => {
  it('normalizeBible caps state text, marks, relation words, counts; bad saved ids are dropped', () => {
    const b = normalizeBible({
      name: 'Cap',
      states: Array.from({ length: 50 }, (_, i) => ({ id: `s${i}`, name: `S${i}`, order: i, delta: 'x'.repeat(100_000), marks: Array.from({ length: 30 }, () => 'm'.repeat(500)) })),
      relations: Array.from({ length: 60 }, (_, i) => ({ id: `r${i}`, kind: 'k'.repeat(5000), to: { name: `N${i}`, savedId: '../../x' } })),
      savedId: '../../../etc/passwd',
    });
    expect(b.states).toHaveLength(BIBLE_LIMITS.states);
    expect(BIBLE_LIMITS.states).toBe(40);
    expect(b.states![0].delta).toHaveLength(300);
    expect(b.states![0].marks).toHaveLength(20);
    expect(b.states![0].marks![0]).toHaveLength(80);
    expect(b.relations).toHaveLength(40);
    expect(b.relations![0].kind).toHaveLength(40);
    expect(b.relations![0].to.savedId).toBeUndefined();
    expect(b.savedId).toBeUndefined();
    expect(normalizeBible({ savedId: 'abc123def456' }).savedId).toBe('abc123def456');
    // a 20 000-char delta can no longer blow up a state prompt (≤ 300 + 20 × 80 characters of state text)
    const st = compileBible(b, { state: 's0' }).text;
    expect(st.length).toBeLessThan(2100);
  });
  it('the panel refuses over-long text with a reason; Add state / Add relation stop at the cap', () => {
    expect(deltaProblem('x'.repeat(300))).toBeUndefined();
    expect(deltaProblem('x'.repeat(301))).toMatch(/301 characters — keep it to 300/);
    expect(marksProblem(Array.from({ length: 21 }, (_, i) => `m${i}`).join('\n'))).toMatch(/21 marks/);
    expect(marksProblem('a'.repeat(81))).toMatch(/81 characters — keep it to 80/);
    expect(relationKindProblem('k'.repeat(41))).toMatch(/keep it to 40/);
    let b: CharacterBible = { ...mara() };
    for (let i = 0; i < 45; i += 1) b = addState(b, undefined, nid).bible;
    expect(b.states).toHaveLength(40);
    expect(stateCapProblem(b)).toMatch(/at most 40 states/);
    expect(addState(b, undefined, nid).bible).toBe(b);
    for (let i = 0; i < 45; i += 1) b = addRelation(b, 'friend of', { name: `F${i}` }, nid);
    expect(b.relations).toHaveLength(40);
    expect(relationCapProblem(b)).toMatch(/at most 40 relations/);
    // pure edits never store more than the cap either
    const s0 = b.states![0].id;
    expect(updateState(b, s0, { delta: 'y'.repeat(999) }).states![0].delta).toHaveLength(300);
    expect(updateRelation(b, b.relations![0].id, { kind: 'z'.repeat(99) }).relations![0].kind).toHaveLength(40);
  });
});

describe('F6 · switching kind never rewrites stored sizes (BRK2-07)', () => {
  it('vehicle 1500 cm → person → vehicle keeps 1500; the person READS 250 and its prompt says 250', () => {
    let b = stored({ ...mara(), kind: 'vehicle', heightCm: 1500, lengthCm: 450 });
    expect(b.heightCm).toBe(1500);
    b = stored(setKind(b, 'person'));
    expect(b.heightCm).toBe(1500);
    expect(heightCmOf(b)).toBe(250);
    expect(compileBible(b).text).toMatch(/250 cm \(8′2″\) tall/);
    expect(b.lengthCm).toBe(450);
    b = stored(setKind(b, 'vehicle'));
    expect(b.heightCm).toBe(1500);
    expect(compileBible(b).text).toMatch(/15 m tall/);
  });
  it('typed heights: a person clamps to 40-250 cm, a vehicle takes any size', () => {
    expect(setField(mara(), 'heightCm', 900).heightCm).toBe(250);
    expect(setField({ ...mara(), kind: 'vehicle' }, 'heightCm', 900).heightCm).toBe(900);
  });
});

describe('ADV2-13 · faceless kinds', () => {
  const sheet = (layout: string) => ({ params: { ...defaultParams(PIPELINE_NODE_DEFS[CHARACTER_SHEET_TYPE]), layout, emotion: 'neutral' } });
  it('a vehicle never says "same face" or "expression"; a person still does (byte-identical path)', () => {
    const car = withBible(node('c', 'character-profile'), { ...mara(), kind: 'vehicle', species: 'motorbike' }) as PipelineNode;
    const person = withBible(node('p', 'character-profile'), mara()) as PipelineNode;
    const carPrompt = sheetPlan(sheet('turnaround'), { character: car }).prompt;
    expect(carPrompt).not.toMatch(/same face|expression\b/i);
    expect(carPrompt).not.toMatch(/years old/);
    expect(sheetPlan(sheet('turnaround'), { character: person }).prompt).toMatch(/Moderate neutral expression, same face\./);
    expect(compileBible({ ...mara(), kind: 'object' }, { expression: 'joy' }).text).not.toMatch(/expression/);
    expect(compileBible({ ...mara(), kind: 'animal' }, { expression: 'joy' }).text).toMatch(/Moderate joy expression, same face\./);
  });
  it('values a kind does not send are listed as kept, not sent (never silently)', () => {
    expect(keptNotSentLine({ ...mara(), kind: 'vehicle', ageYears: 35 })).toBe('Not sent for a vehicle (kept if you switch back): age 35, who (woman), athletic build.');
    expect(keptNotSentLine({ ...mara(), kind: 'animal', skinTone: 6, gender: undefined, build: undefined })).toBe('Not sent for an animal (kept if you switch back): skin tone Monk 6.');
    expect(keptNotSentLine(mara())).toBe('');
    const panel = src('components/workshop/bible/BiblePanel.tsx');
    expect(panel).toMatch(/\{f\.age && <AgeSection /);
    expect(src('components/workshop/bible/TraitSections.tsx')).toMatch(/data-bible-kept-not-sent/);
  });
});

describe('ADV2-14 · relations', () => {
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); vi.advanceTimersByTime(1000); });
  afterEach(() => { S().clearAll(); vi.advanceTimersByTime(1000); vi.useRealTimers(); });
  it('a relation to a Character on the canvas is saved with its node id, one labelled step', () => {
    usePipelineStore.setState({
      nodes: [withBible(node('a', 'character-profile'), mara()) as PipelineNode, withBible(node('b', 'character-profile'), { ...fromLegacy({ name: 'Jonas' }) }) as PipelineNode],
      edges: [],
    });
    vi.advanceTimersByTime(1000);
    const depth = S().undoDepth;
    const ok = editBible('a', (n) => `Added ${n} brother of Jonas`, (x) => addRelation(x, 'brother of', { nodeId: 'b', name: 'Jonas' }));
    vi.advanceTimersByTime(1000);
    expect(ok).toBe(true);
    const b = bibleOf(S().nodes.find((n) => n.id === 'a')!);
    expect(b.relations).toEqual([expect.objectContaining({ kind: 'brother of', to: { nodeId: 'b', name: 'Jonas' } })]);
    expect(S().undoDepth).toBe(depth + 1);
  });
  it('the Is field starts empty; targets are buttons (no native select); empty word = "related to"', () => {
    const t = src('components/workshop/bible/TraitSections.tsx');
    const body = t.slice(t.indexOf('export function RelationsBody'), t.indexOf('// ── Save (CH-12)'));
    expect(body).toMatch(/const \[kind, setKindWord\] = useState\(''\)/);
    expect(body).not.toMatch(/<select/);
    expect(body).toMatch(/role="radiogroup"[^>]*data-bible-relation-to/);
    expect(body).toMatch(/kind\.trim\(\) \|\| 'related to'/);
  });
});

describe('ADV2-15 / ADV2-07 / inspector length', () => {
  it('the prompt title never doubles "Character Sheet"', () => {
    expect(promptTitle({ source: 'sheet', sheetName: 'Character Sheet' })).toBe("What 'Character Sheet' will send");
    expect(promptTitle({ source: 'sheet', sheetName: 'Character Sheet 2' })).toBe("What 'Character Sheet 2' will send");
    expect(promptTitle({ source: 'sheet', sheetName: 'Sheet 1' })).toBe("What the Character Sheet 'Sheet 1' will send");
    expect(promptTitle({ source: 'sheet', sheetName: '' })).toBe("What 'Character Sheet' will send");
  });
  it('the hero pill is one line', () => {
    const face = src('components/workshop/bible/BibleCardFace.tsx');
    expect(face).toMatch(/<span>\{HERO_PENDING_SHORT\}<\/span>/);
    expect(src('components/workshop/bible/Bible.module.css')).toMatch(/\.heroPendingBtn span \{[^}]*white-space: nowrap;/);
  });
  it('empty Body / Looks start folded; the user\'s choice still wins; Identity / References stay open', () => {
    const st = { open: {} };
    expect(isSectionOpen(st, 'n', 'body', true)).toBe(false);
    expect(isSectionOpen(st, 'n', 'looks', true)).toBe(false);
    expect(isSectionOpen(st, 'n', 'body', false)).toBe(true);
    expect(isSectionOpen(st, 'n', 'identity', true)).toBe(true);
    expect(isSectionOpen(st, 'n', 'refs', true)).toBe(true);
    expect(isSectionOpen({ open: { n: { body: true } } }, 'n', 'body', true)).toBe(true);
  });
});
