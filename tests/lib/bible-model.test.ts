// R14 CORE — Character Bible model, units, lineup maths, hero freshness (CB-05, CB-07, CB-08, CB-13).
import { describe, expect, it } from 'vitest';
import {
  BIBLE_LIMITS, EXPRESSIONS, LIGHT_SETUPS, VIEWS, emptyBible, heroOf, lookFor, normalizeBible,
} from '../../lib/bible/model';
import { cmToFtIn, formatHeight, ftInToCm, headsTallForAge, lineupLayout, lineupRatioError } from '../../lib/bible/lineup';
import { approveHero, heroKeyOf, isBoardStale, isRefStale, staleRefIds } from '../../lib/bible/stale';
import { addRefs, addVoices } from '../../lib/bible/edit';
import { heightCmOf } from '../../lib/bible/kinds';
import { mara } from './bible-fixtures';

let n = 0;
const ids = (p: string) => `${p}-${++n}`;

describe('R14 bible · vocabularies', () => {
  it('8 views at 45° steps, 8 core expressions, 8 light set-ups', () => {
    expect(VIEWS.map((v) => v.yaw)).toEqual([0, 45, 90, 135, 180, 225, 270, 315]);
    expect(EXPRESSIONS).toHaveLength(8);
    expect(LIGHT_SETUPS.map((l) => l.id)).toEqual(['flat', 'three-point', 'rembrandt', 'butterfly', 'split', 'high-key', 'low-key', 'rim']);
  });
});

describe('R14 bible · normalizeBible', () => {
  it('fills a partial record, clamps numbers, drops unknown keys and a dangling hero', () => {
    const b = normalizeBible({ name: '  Mara  ', heightCm: 400, ageYears: -3, skinTone: 12, junk: 1, heroRefId: 'nope',
      refs: [{ url: '/generated/a.webp' }, { nourl: true }], identityLock: ['a', '', 'b'], voice: { samples: [{ url: '/x.wav' }], pitchSt: 3 } });
    // R15.2 FIX F6 (BRK2-07): the stored height keeps any size (a kind flip never rewrites it); a person READS it clamped.
    expect(b).toMatchObject({ v: 1, name: 'Mara', heightCm: 400, ageYears: 0, skinTone: 10, identityLock: ['a', 'b'] });
    expect(heightCmOf(b)).toBe(BIBLE_LIMITS.heightCm.max);
    expect(b.refs).toEqual([{ url: '/generated/a.webp', id: 'ref-1', tags: {}, source: 'import' }]);
    expect(b.voice.samples[0].id).toBe('voice-1');
    expect(b.voice.pitchSt).toBe(3);
    expect('junk' in b).toBe(false);
    expect(b.heroRefId).toBeUndefined();
  });
  it('round-trips through JSON unchanged (CB-05)', () => {
    const b = normalizeBible(mara({ ageStages: [{ id: 'age-1', years: 45, delta: 'grey temples' }], consent: { scope: ['voice'], subject: 'Mara' } }));
    expect(normalizeBible(JSON.parse(JSON.stringify(b)))).toEqual(b);
  });
  it('lookFor: asked → active → first', () => {
    const b = mara({ looks: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], activeLookId: 'b' });
    expect(lookFor(b)?.id).toBe('b');
    expect(lookFor(b, 'a')?.id).toBe('a');
    expect(lookFor(emptyBible())).toBeUndefined();
  });
});

describe('R14 bible · units + lineup (CB-07)', () => {
  it('cm ↔ ft/in', () => {
    expect(cmToFtIn(172).text).toBe('5′8″');
    expect(cmToFtIn(120).text).toBe('3′11″');
    expect(cmToFtIn(195).text).toBe('6′5″');
    expect(cmToFtIn(182.88)).toMatchObject({ ft: 6, inch: 0 });
    expect(formatHeight(165)).toBe('165 cm (5′5″)');
    expect(ftInToCm(5, 8)).toBe(172.7);
  });
  it('heads tall from age: baby 4, child ~5.5, adult 7.5, elderly 7', () => {
    expect(headsTallForAge(0)).toBe(4);
    expect(headsTallForAge(6)).toBe(5.5);
    expect(headsTallForAge(30)).toBe(7.5);
    expect(headsTallForAge(90)).toBe(7);
  });
  it('lineup: heights exactly proportional on one baseline (error < 2 %)', () => {
    const l = lineupLayout([{ id: 'a', name: 'Ada', heightCm: 120 }, { id: 'b', name: 'Bo', heightCm: 165 }, { id: 'c', name: 'Cy', heightCm: 195 }], { widthPx: 900, heightPx: 600 });
    expect(l.maxCm).toBe(195);
    expect(l.items.map((i) => Math.round(i.heightPx))).toEqual([Math.round(120 * l.pxPerCm), Math.round(165 * l.pxPerCm), 568]);
    expect(lineupRatioError(l.items)).toBeLessThan(0.02);
    expect(l.items[2].label).toBe('Cy · 195 cm (6′5″)');
    expect(l.items.map((i) => i.x)).toEqual([0, 300, 600]);
  });
});

describe('R14 bible · hero master + stale (CB-08)', () => {
  it('approving another hero turns board refs made from the old hero stale; imports never are', () => {
    let b = addRefs(mara(), [{ url: '/generated/h1.webp' }, { url: '/generated/h2.webp' }], ids);
    b = approveHero(b, b.refs[0].id);
    const key1 = heroKeyOf(b);
    b = addRefs(b, [{ url: '/generated/board.webp', source: 'board', board: 'turnaround', heroKey: key1 }], ids);
    expect(staleRefIds(b)).toEqual([]);
    expect(heroOf(b)?.url).toBe('/generated/h1.webp');
    const b2 = approveHero(b, b.refs[1].id);
    expect(staleRefIds(b2)).toEqual([b.refs[2].id]);
    expect(isRefStale(b2, b2.refs[0])).toBe(false);
    expect(isBoardStale(b2, { heroKey: key1 })).toBe(true);
    expect(isBoardStale(b2, {})).toBe(false);
    expect(approveHero(b2, b2.refs[1].id)).toBe(b2);
  });
  it('addRefs / addVoices: unique URLs, same bible when nothing new, voice cap 5 names the refused', () => {
    const b = addRefs(mara(), [{ url: '/x.webp' }, { url: '/x.webp' }], ids);
    expect(b.refs).toHaveLength(1);
    expect(addRefs(b, [{ url: '/x.webp' }], ids)).toBe(b);
    const v = addVoices(b, Array.from({ length: 7 }, (_, i) => ({ url: `/v${i}.wav`, label: `v${i}.wav` })), ids);
    expect(v.bible.voice.samples).toHaveLength(5);
    expect(v.refused).toEqual(['v5.wav', 'v6.wav']);
  });
});
