// R15 lane CAST (CH-6, D9) — distinct generated Character names, the Explorer Characters list model, the add-time
// naming subscriber (same undo step as the add) and the Asset Creator / Cast defaults.
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHARACTER_NAMES, isPlaceholderName, nextCharacterName, nextCharacterNames } from '@/lib/bible/names';
import { bibleOf, emptyBible, withBible } from '@/lib/bible';
import { characterNamesOf, installCharacterNames, nameNewCharacters } from '@/components/workshop/cast/characterNames';
import { characterRows, cleanName, renameLabel, renameProblem } from '@/components/workshop/cast/castListModel';
import { ASSET_CREATOR_DEFAULTS, compileAssetCreatorToBlueprint, defaultAssetName, studioToBible } from '@/lib/assets/assetCreatorGraph';
import { castNameSuggestions, newCastRow, withSuggestedNames } from '@/components/home/cast/castModel';
import { usePipelineStore } from '@/stores/pipelineStore';
import { mara, node } from './bible-fixtures';

const repo = resolve(__dirname, '../..');
const src = (p: string) => readFileSync(resolve(repo, p), 'utf8');
let seq = 0;
const newId = () => `v-${++seq}`;

describe('nextCharacterName (lib/bible/names.ts)', () => {
  it('is deterministic for a seed and varies with the seed', () => {
    expect(nextCharacterName([], 42)).toBe(nextCharacterName([], 42));
    const firsts = new Set(Array.from({ length: 20 }, (_, i) => nextCharacterName([], i)));
    expect(firsts.size).toBeGreaterThan(5);
  });
  it('never returns a name already on the canvas (case, spaces, first word of a full name)', () => {
    const first = nextCharacterName([], 7);
    expect(nextCharacterName([first.toUpperCase()], 7)).not.toBe(first);
    expect(nextCharacterName([`  ${first}   Voss `], 7)).not.toBe(first);
  });
  it('N names in a row are all different and never a placeholder', () => {
    const names = nextCharacterNames(30, [], 3);
    expect(new Set(names).size).toBe(30);
    for (const n of names) expect(isPlaceholderName(n)).toBe(false);
    expect(names).not.toContain('New character');
  });
  it('the curated list is culturally varied, unique, and placeholders do not take names', () => {
    expect(new Set(CHARACTER_NAMES).size).toBe(CHARACTER_NAMES.length);
    expect(CHARACTER_NAMES.length).toBeGreaterThanOrEqual(50);
    expect(nextCharacterName(['', 'Character', 'New character', 'Unnamed character'], 1)).toBe(nextCharacterName([], 1));
  });
  it('falls back to "Character N" (smallest free N ≥ 2) when every curated name is taken', () => {
    expect(nextCharacterName([...CHARACTER_NAMES], 9)).toBe('Character 2');
    expect(nextCharacterName([...CHARACTER_NAMES, 'Character 2'], 9)).toBe('Character 3');
  });
});

describe('Explorer Characters list model', () => {
  it('one row per Character in canvas order; avatar = hero master else first reference', () => {
    const b = mara();
    const withHero = withBible(node('a', 'character-profile'), b);
    const noHero = withBible(node('b', 'character-profile'), { ...emptyBible(), name: 'Tom', refs: [{ id: 'r1', url: '/generated/t.webp', tags: {}, source: 'import' }] });
    const empty = withBible(node('c', 'character-profile'), emptyBible());
    const rows = characterRows([withHero, node('x', 'prompt'), noHero, empty]);
    expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(rows[1].avatar).toBe('/generated/t.webp');
    expect(rows[2]).toEqual({ id: 'c', name: '', refs: 0 });
    if (b.heroRefId) expect(rows[0].avatar).toBe(b.refs.find((r) => r.id === b.heroRefId)!.url);
  });
  it('rename rules: trimmed, 60 chars max, refused when another Character has the name', () => {
    expect(cleanName('  Ada   Lovelace ')).toBe('Ada Lovelace');
    expect(cleanName('x'.repeat(80))).toHaveLength(60);
    expect(renameProblem('mara', ['Mara'])).toBe('Another character is already called mara.');
    expect(renameProblem('Ada', ['Mara'])).toBeNull();
    expect(renameProblem('   ', ['Mara'])).toBeNull();
    expect(renameLabel('Ada')).toBe('Renamed character to Ada');
  });
  it('the list is mounted in the Explorer and renames through bibleEdit with the label', () => {
    expect(src('components/layout/ExplorerPanel.tsx')).toMatch(/\{tab === 'local' && <CharacterList \/>\}/);
    const list = src('components/workshop/cast/CharacterList.tsx');
    expect(list).toMatch(/bibleEdit\(row\.id, renameLabel\(name\)/);
    expect(list).toMatch(/revealCards\(\[id\]\)/);
    expect(list).toMatch(/data-character-list/);
  });
});

describe('nameNewCharacters (pure)', () => {
  it('names only fresh, unnamed Characters, each distinct from the canvas and from each other', () => {
    const named = withBible(node('m', 'character-profile'), { ...emptyBible(), name: CHARACTER_NAMES[0] });
    const nodes = [named, node('a', 'character-profile'), node('b', 'character-profile'), node('old', 'character-profile')];
    const out = nameNewCharacters(nodes, new Set(['a', 'b', 'm']), newId, () => 0);
    const names = out.map((n) => bibleOf(n).name);
    expect(names[0]).toBe(CHARACTER_NAMES[0]);
    expect(new Set(names.slice(0, 3)).size).toBe(3);
    expect(out[3]).toBe(nodes[3]); // not fresh → untouched
    expect(nameNewCharacters(out, new Set(['a', 'b']), newId)).toBe(out); // already named → same array
  });
});

describe('installCharacterNames on the real store: 3 adds → 3 distinct names, each add ONE undo step', () => {
  const S = () => usePipelineStore.getState();
  const settle = () => vi.advanceTimersByTime(1000);
  let off: () => void = () => {};
  beforeAll(() => { off = installCharacterNames(usePipelineStore, { newId, seed: (i) => 11 + i }); });
  afterAll(() => off());
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); });

  it('names each new Character at creation, distinct, never a placeholder', () => {
    const depth0 = S().undoDepth;
    for (let i = 0; i < 3; i += 1) { S().addNode('character-profile'); settle(); }
    const chars = S().nodes.filter((n) => n.type === 'character-profile');
    const names = characterNamesOf(chars);
    expect(names).toHaveLength(3);
    expect(new Set(names).size).toBe(3);
    for (const n of names) expect(isPlaceholderName(n)).toBe(false);
    expect(S().undoDepth - depth0).toBe(3);
    // Undo removes the last add AND its name together (one step), redo brings the named card back.
    const last = chars[2];
    S().undo(); settle();
    expect(S().nodes.some((n) => n.id === last.id)).toBe(false);
    expect(S().undoDepth - depth0).toBe(2);
    S().redo(); settle();
    expect(bibleOf(S().nodes.find((n) => n.id === last.id)!).name).toBe(bibleOf(last).name);
  });

  it('a Character that arrives with a name keeps it; loads are never written', () => {
    usePipelineStore.setState({ nodes: [withBible(node('k', 'character-profile'), { ...emptyBible(), name: 'Kept' })] }); settle();
    expect(bibleOf(S().nodes[0]).name).toBe('Kept');
    usePipelineStore.setState({ isLoadingProject: true });
    usePipelineStore.setState({ nodes: [...S().nodes, node('l', 'character-profile', [], { title: 'Character' })], isLoadingProject: false }); settle();
    expect(S().nodes.find((n) => n.id === 'l')!.params).toEqual({}); // never written on load
  });
});

describe('Asset Creator + Cast defaults (never "New character")', () => {
  it('an unnamed studio character gets a generated name; bible and blueprint agree', () => {
    const state = { ...ASSET_CREATOR_DEFAULTS, assetName: '' };
    const name = defaultAssetName(state);
    expect(isPlaceholderName(name)).toBe(false);
    expect(name).not.toMatch(/^New /);
    expect(studioToBible(state).name).toBe(name);
    const bp = compileAssetCreatorToBlueprint(state, { now: 1 });
    expect(bp.nodes.find((n) => n.moduleId === 'character-profile')!.title).toBe(name);
    expect(defaultAssetName(state, { existing: [name] })).not.toBe(name);
  });
  it('typed names and non-character kinds keep their old behaviour', () => {
    expect(defaultAssetName({ ...ASSET_CREATOR_DEFAULTS, assetName: '  Mara Voss ' })).toBe('Mara Voss');
    expect(defaultAssetName({ ...ASSET_CREATOR_DEFAULTS, assetKind: 'object' })).toBe('New object');
  });
  it('Cast rows: suggestions are distinct from typed names and each other; filled unnamed rows get theirs', () => {
    const rows = [{ ...newCastRow(0), name: 'Mara' }, newCastRow(1), { ...newCastRow(2), heightCm: '170' }];
    const s = castNameSuggestions(rows, 5);
    expect(s[0]).toBe('Mara');
    expect(new Set(s).size).toBe(3);
    const filled = withSuggestedNames(rows, 5);
    expect(filled[1].name).toBe(''); // blank row stays blank (not a cast member)
    expect(filled[2].name).toBe(s[2]);
  });
});
