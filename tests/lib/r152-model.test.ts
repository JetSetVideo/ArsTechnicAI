// R15.2 lane MODEL — CH-9a name mirror (E1), CH-10 colour data, CH-11 kinds/sizes/states/relations/looks over time,
// E2 golden: every existing bible prompt byte-identical (compileBible, bibleLine, sheetPlan().prompt incl. the user scene).
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  BIBLE_KINDS, EYE_COLOURS, HAIR_COLOURS, KIND_FIELDS, MONK_SCALE, bibleLine, bibleOf, compileBible, emptyBible,
  kindLabel, largestDimensionCm, lookOfState, monkStep, namedColour, nearestMonk, nearestNamed, normalizeBible,
  normalizeHex, parseSizeText, formatSizeCm, statesOf, withBible, bibleFor, heightCmOf, type CharacterBible,
} from '../../lib/bible';
import { sheetPlan } from '../../lib/pipeline/runners/characterSheet';
import { mara, node } from './bible-fixtures';
import { goldenNow, USER_CHARACTER_PARAMS } from './r152-golden-cases';

const ROOT = resolve(__dirname, '../..');
const GOLDEN = JSON.parse(readFileSync(resolve(__dirname, 'r152-model.golden.json'), 'utf8')) as Record<string, string>;

describe('E2 · golden: existing prompts are byte-identical', () => {
  const now = goldenNow();
  it('covers every golden key (bibles × requests, lines, Sheet prompts incl. the user scene)', () => {
    expect(Object.keys(now).sort()).toEqual(Object.keys(GOLDEN).sort());
    expect(Object.keys(GOLDEN).length).toBeGreaterThanOrEqual(270);
    expect(Object.keys(GOLDEN).filter((k) => k.startsWith('sheet:user-')).length).toBeGreaterThanOrEqual(7);
  });
  it.each(Object.keys(GOLDEN))('%s', (k: string) => { expect(now[k]).toBe(GOLDEN[k]); });
  it('an explicit kind "person" compiles exactly like no kind', () => {
    const b = mara({ skinTone: 3, eyes: 'green', hair: 'auburn', ageStages: [{ id: 'a', years: 45, delta: 'grey' }] });
    for (const req of [{}, { age: 45 }, { view: 'front' as const, lens: 'ortho' as const }]) {
      expect(compileBible({ ...b, kind: 'person' }, req).text).toBe(compileBible(b, req).text);
    }
    expect(bibleLine({ ...b, kind: 'person' })).toBe(bibleLine(b));
  });
  it('colours / relations / savedId / sizeUnit never change the prompt (hex never sent)', () => {
    const b = mara({ eyes: 'green', hair: 'auburn', skinTone: 4 });
    const extra: CharacterBible = {
      ...b, colours: { eyes: '#4f7a3a', hair: '#8a3b1e', skin: '#eadaba' }, sizeUnit: 'ft', savedId: 'bib-1',
      relations: [{ id: 'r', kind: 'sister of', to: { name: 'Ana' } }],
    };
    expect(compileBible(extra, { view: 'front' }).text).toBe(compileBible(b, { view: 'front' }).text);
    expect(compileBible(extra).text).not.toMatch(/#[0-9a-f]{6}/i);
    expect(bibleLine(extra)).toBe(bibleLine(b));
  });
});

describe('CH-9a · withBible mirrors bible.name → params.name (E1)', () => {
  it('withBible(n, {...b, name: "Mara"}).params.name === "Mara"', () => {
    const n = node('c', 'character-profile', [], { params: { name: 'New character' } });
    expect(withBible(n, { ...emptyBible(), name: 'Mara' }).params.name).toBe('Mara');
  });
  it('the user card ("New characte" vs "New character") converges on its next bible write, never on read', () => {
    const n = node('ebe74ef4', 'character-profile', [], { title: 'Character', params: JSON.parse(JSON.stringify(USER_CHARACTER_PARAMS)) });
    expect(bibleOf(n).name).toBe('New characte');
    expect(n.params.name).toBe('New character'); // no load-time repair (user renames it)
    const next = withBible(n, { ...bibleOf(n), name: 'Louis' });
    expect(next.params.name).toBe('Louis');
    expect(bibleOf(next).name).toBe('Louis');
  });
  it('same node back only when bible AND name already agree', () => {
    const b = { ...emptyBible(), name: 'Mara' };
    const n = withBible(node('c', 'character-profile'), b);
    expect(withBible(n, b)).toBe(n);
    const stale = { ...n, params: { ...n.params, name: 'Other' } };
    expect(withBible(stale, b)).not.toBe(stale);
  });
  it('source gate: no other writer of a Character params.name', () => {
    const allowed = new Set([
      'components/workshop/cast/characterNames.ts', // add-time default names (bible cards via withBible)
      'lib/pipeline/characterLegacy.ts', // legacy cards WITHOUT a bible only (bible cards → bibleEdit → withBible)
    ]);
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(f)) files.push(p.slice(ROOT.length + 1));
      }
    };
    for (const d of ['components', 'lib', 'stores', 'hooks', 'pages']) walk(join(ROOT, d));
    const bad: string[] = [];
    const patterns = [/setParam\([^)]*['"]name['"]/, /params\.name\s*=[^=]/, /\.\.\.[\w.?]*params\s*,\s*name\b/, /\[\s*['"]name['"]\s*\]\s*=[^=]/];
    for (const f of files) {
      if (f.startsWith('lib/bible/') || allowed.has(f)) continue;
      const src = readFileSync(join(ROOT, f), 'utf8');
      if (!/character-profile|BIBLE_NODE_TYPE|bible/i.test(src)) continue;
      for (const re of patterns) if (re.test(src)) bad.push(`${f} ${re}`);
    }
    expect(bad).toEqual([]);
  });
});

describe('CH-10 · colour data', () => {
  it('MONK_SCALE = the 10 published MST swatches (skintone.google, verified from the official PNGs)', () => {
    expect(MONK_SCALE.map((m) => m.hex)).toEqual([
      '#f6ede4', '#f3e7db', '#f7ead0', '#eadaba', '#d7bd96', '#a07e56', '#825c43', '#604134', '#3a312a', '#292420',
    ]);
    expect(MONK_SCALE.map((m) => m.step)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(MONK_SCALE[0].name).toMatch(/lightest/);
    expect(MONK_SCALE[9].name).toMatch(/deepest/);
  });
  it('curated eye/hair swatches: ~12 each, unique names, valid hex', () => {
    for (const list of [EYE_COLOURS, HAIR_COLOURS]) {
      expect(list.length).toBeGreaterThanOrEqual(10);
      expect(new Set(list.map((c) => c.name)).size).toBe(list.length);
      for (const c of list) expect(normalizeHex(c.hex)).toBe(c.hex);
    }
  });
  it('nearestNamed / nearestMonk / namedColour', () => {
    expect(nearestNamed('#4f7a3a', EYE_COLOURS)?.name).toBe('green');
    expect(nearestNamed('#507b3b', EYE_COLOURS)?.name).toBe('green');
    expect(nearestNamed('#8b3c1f', HAIR_COLOURS)?.name).toBe('auburn');
    expect(nearestNamed('nope', EYE_COLOURS)).toBeUndefined();
    expect(nearestMonk('#2a2521')?.step).toBe(10);
    expect(nearestMonk('#f6ede5')?.step).toBe(1);
    expect(monkStep(6)?.hex).toBe('#a07e56');
    expect(namedColour('Green eyes', EYE_COLOURS)?.hex).toBe('#4f7a3a');
  });
  it('picking a swatch word compiles exactly like typing it', () => {
    const typed = mara({ eyes: 'green' });
    const picked = mara({ eyes: 'green', colours: { eyes: '#4f7a3a' } });
    expect(compileBible(picked).text).toBe(compileBible(typed).text);
  });
  it('normalizeBible keeps valid colours (lower-case #RRGGBB), drops invalid ones', () => {
    const b = normalizeBible({ name: 'X', colours: { eyes: '#4F7A3A', hair: 'red', skin: 'abc', junk: '#000000' } });
    expect(b.colours).toEqual({ eyes: '#4f7a3a', skin: '#aabbcc' });
    expect(normalizeBible({ colours: { eyes: 'x' } }).colours).toBeUndefined();
  });
});

describe('CH-11 · kinds, sizes, states, relations, looks over time', () => {
  it('KIND_FIELDS: person = today; object/vehicle have no age/voice/heads; kindLabel', () => {
    expect(Object.keys(KIND_FIELDS).sort()).toEqual([...BIBLE_KINDS].sort());
    expect(KIND_FIELDS.person).toMatchObject({ head: 'Character', age: true, skinTone: true, headsTall: true, voice: true });
    for (const k of ['object', 'vehicle'] as const) expect(KIND_FIELDS[k]).toMatchObject({ age: false, voice: false, headsTall: false, skinTone: false });
    expect(KIND_FIELDS.animal.skinTone).toBe(false);
    expect(kindLabel('vehicle')).toBe('Vehicle');
    expect(kindLabel(undefined)).toBe('Person');
  });
  it('a vehicle compiles without "years old" or heads, with its dimensions', () => {
    const car: CharacterBible = {
      ...emptyBible(), name: 'Rusty', kind: 'vehicle', species: 'pickup truck', ageYears: 30, gender: 'male', skinTone: 3,
      lengthCm: 450, widthCm: 180, heightCm: 150, headsTall: 7, appearance: 'faded red paint, dented tailgate',
    };
    const t = compileBible(car, { view: 'front' }).text;
    expect(t).not.toMatch(/years old|heads tall|Monk|male/);
    expect(t).toContain('Subject: Rusty, a pickup truck; faded red paint, dented tailgate.');
    expect(t).toContain('4.5 m long, 1.8 m wide, 1.5 m tall.');
    expect(bibleLine(car)).toBe('Rusty — a pickup truck; faded red paint, dented tailgate');
  });
  it('an animal: species, fur, no Monk, length', () => {
    const fox: CharacterBible = { ...emptyBible(), name: 'Vix', kind: 'animal', species: 'red fox', ageYears: 3, eyes: 'amber', hair: 'red', skinTone: 4, lengthCm: 70 };
    expect(compileBible(fox).text).toBe('Subject: Vix, a red fox, 3 years old; amber eyes, red fur. 70 cm long.');
  });
  it('size parser / formatter / largest dimension', () => {
    expect(parseSizeText('4.5 m')).toEqual({ cm: 450 });
    expect(parseSizeText('450')).toEqual({ cm: 450 });
    expect(parseSizeText('18 in')).toEqual({ cm: 45.7 });
    expect(parseSizeText('14,8', 'ft')).toEqual({ cm: 451.1 });
    expect(parseSizeText("5'8\"")).toEqual({ cm: 172.7 });
    expect(parseSizeText('0.1 mm')).toHaveProperty('error');
    expect(parseSizeText('big')).toHaveProperty('error');
    expect(formatSizeCm(45)).toBe('45 cm');
    expect(formatSizeCm(450)).toBe('4.5 m');
    expect(largestDimensionCm({ heightCm: 150, lengthCm: 450 })).toBe(450);
    expect(largestDimensionCm({})).toBeUndefined();
  });
  it('normalizeBible keeps every new field, clamps sizes, drops unknown keys', () => {
    const b = normalizeBible({
      name: 'Rusty', kind: 'vehicle', species: ' pickup  truck ', lengthCm: 450, widthCm: '180', heightCm: 30, sizeUnit: 'ft', savedId: 'bib9abc',
      states: [{ id: 's1', name: 'Wrecked', order: 2, delta: 'crushed bonnet', marks: ['broken windscreen', ''], lookId: 'l1', junk: 1 }, { name: '' }],
      relations: [{ id: 'r1', kind: 'owned by', to: { nodeId: 'c2', name: 'Mara', junk: 2 } }, { kind: 'x', to: {} }],
      looks: [{ id: 'l1', name: 'Rusty red', stateId: 's1' }],
      unknownKey: 'dropped',
    });
    expect(b).toMatchObject({ kind: 'vehicle', species: 'pickup truck', lengthCm: 450, widthCm: 180, heightCm: 30, sizeUnit: 'ft', savedId: 'bib9abc' });
    expect(b.states).toEqual([{ id: 's1', name: 'Wrecked', order: 2, delta: 'crushed bonnet', marks: ['broken windscreen'], lookId: 'l1' }]);
    expect(b.relations).toEqual([{ id: 'r1', kind: 'owned by', to: { nodeId: 'c2', name: 'Mara' } }]);
    expect(b.looks[0].stateId).toBe('s1');
    expect((b as unknown as Record<string, unknown>).unknownKey).toBeUndefined();
    expect(normalizeBible({ kind: 'spaceship' }).kind).toBeUndefined();
    // R15.2 FIX F6: person heights are READ inside 40-250 cm (heightCmOf); the stored value is never rewritten
    expect(normalizeBible({ heightCm: 30 }).heightCm).toBe(30);
    expect(heightCmOf(normalizeBible({ heightCm: 30 }))).toBe(40);
    // round trip is stable
    expect(normalizeBible(JSON.parse(JSON.stringify(b)))).toEqual(b);
  });
  it('an old bible normalises to exactly today (no new keys appear)', () => {
    const b = normalizeBible(mara());
    for (const k of ['kind', 'species', 'lengthCm', 'widthCm', 'sizeUnit', 'colours', 'states', 'relations', 'savedId']) expect(k in b).toBe(false);
  });
  it('statesOf = age stages ("At N", by years) then named states by order', () => {
    const b = mara({
      ageStages: [{ id: 'a70', years: 70, delta: 'white hair' }, { id: 'a45', years: 45 }],
      states: [{ id: 'n2', name: 'Healed', order: 5 }, { id: 'n1', name: 'After the battle', order: 1, marks: ['no left hand'] }],
    });
    expect(statesOf(b).map((s) => [s.id, s.name, s.source])).toEqual([
      ['a45', 'At 45', 'age'], ['a70', 'At 70', 'age'], ['n1', 'After the battle', 'named'], ['n2', 'Healed', 'named'],
    ]);
  });
  it('a named state adds exactly ONE sentence (and an age state = today\'s age request)', () => {
    const b = mara({
      states: [{ id: 'n1', name: 'After the battle', order: 1, delta: 'loses the left hand', marks: ['scar over the left eye'] }],
      ageStages: [{ id: 'a45', years: 45, delta: 'grey temples' }],
    });
    const base = compileBible(b, { view: 'front' }).text;
    const st = compileBible(b, { view: 'front', state: 'n1' }).text;
    const added = 'State “After the battle” (keep the identity lock): loses the left hand; scar over the left eye.';
    expect(st.replace(` ${added}`, '')).toBe(base);
    expect(st.split(added).length).toBe(2);
    expect(compileBible(b, { state: 'a45' }).text).toBe(compileBible(b, { age: 45 }).text);
    expect(compileBible(b, { state: 'missing' }).text).toBe(compileBible(b).text);
  });
  it('looks over time: the state\'s look is worn unless the request asks one', () => {
    const b = mara({
      looks: [{ id: 'a', name: 'Natural', wardrobe: 'yellow raincoat' }, { id: 'b', name: 'Armour', wardrobe: 'battered plate armour', stateId: 'n1' }],
      states: [{ id: 'n1', name: 'After the battle', order: 1 }],
    });
    expect(lookOfState(b, 'n1')?.id).toBe('b');
    expect(compileBible(b, { state: 'n1' }).text).toContain('wearing battered plate armour');
    expect(compileBible(b, { state: 'n1', look: 'a' }).text).toContain('wearing yellow raincoat');
    expect(compileBible(b).text).toContain('wearing yellow raincoat');
  });
  it('relations never reach sheetPlan().prompt nor bibleFor', () => {
    const b = mara({ relations: [{ id: 'r', kind: 'sister of', to: { nodeId: 'x', name: 'Zelda Quill' } }] });
    const ch = withBible(node('c', 'character-profile'), b);
    const plan = sheetPlan({ params: { layout: 'turnaround' } }, { character: ch });
    expect(plan.prompt).not.toMatch(/Zelda|sister/);
    expect(bibleFor(ch, { view: 'front' }).prompt).not.toMatch(/Zelda|sister/);
  });
});
