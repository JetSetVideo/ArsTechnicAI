// R14 lane BIBLE-PANEL — pure helpers of the Character Bible card + inspector (components/workshop/bible/bibleModel.ts).
import { describe, expect, it } from 'vitest';
import { emptyBible, approveHero, type CharacterBible } from '@/lib/bible';
import {
  addLook, cardFacts, dropLabel, heightChip, nextLookName, parseAges, parseHeight, parseLock, refTagLine, rejectedText,
  removeLook, removeRef, removeVoice, setActiveLook, setAgeDelta, setAgeYears, setConsent, setField, setLock, sortBibleDrop,
  tagRef, updateLook,
} from '@/components/workshop/bible/bibleModel';

let seq = 0;
const id = (p: string) => `${p}-${++seq}`;
const file = (name: string, size = 10) => ({ name, size, type: '' });
const withRefs = (): CharacterBible => ({
  ...emptyBible(), name: 'Mara',
  refs: [
    { id: 'r1', url: '/generated/a.webp', tags: {}, source: 'import', name: 'a.png' },
    { id: 'r2', url: '/generated/b.webp', tags: {}, source: 'import', name: 'b.png' },
  ],
});

describe('sortBibleDrop', () => {
  it('sorts 3 pictures + 2 audio and names the .txt', () => {
    const s = sortBibleDrop([file('a.png'), file('v1.wav'), file('b.PNG'), file('notes.txt'), file('v2.mp3'), file('c.jpg')]);
    expect(s.pictures.map((f) => f.name)).toEqual(['a.png', 'b.PNG', 'c.jpg']);
    expect(s.audio.map((f) => f.name)).toEqual(['v1.wav', 'v2.mp3']);
    expect(s.rejected).toHaveLength(1);
    expect(s.rejected[0].name).toBe('notes.txt');
    expect(rejectedText(s.rejected)).toMatch(/^notes\.txt \(document — a character takes pictures and voice samples\)$/);
  });
  it('names unsupported, empty and video files with their reason', () => {
    const s = sortBibleDrop([file('x.psd'), file('e.png', 0), file('clip.mp4')]);
    expect(s.rejected.map((r) => r.reason)).toEqual(['.psd not supported', 'empty file', 'video — a character takes pictures and voice samples']);
  });
  it('drop label', () => {
    expect(dropLabel('Mara', 3, 2)).toBe('Added 3 pictures and 2 voice samples to Mara');
    expect(dropLabel('Mara', 1, 0)).toBe('Added 1 picture to Mara');
  });
});

describe('typed lists', () => {
  it('parseAges', () => {
    expect(parseAges('20, 45, 70')).toEqual([20, 45, 70]);
    expect(parseAges('70 20 20 abc 200')).toEqual([20, 70, 110]);
    expect(parseAges('1,2,3,4,5,6,7,8,9')).toHaveLength(8);
  });
  it('parseLock', () => {
    expect(parseLock(' freckles \n\nscar; green  eyes')).toEqual(['freckles', 'scar', 'green eyes']);
  });
  it('parseHeight reads cm and ft/in', () => {
    expect(parseHeight('172')).toBe(172);
    expect(parseHeight('172 cm')).toBe(172);
    expect(parseHeight('5′8″')).toBeCloseTo(172.7, 1);
    expect(parseHeight("5'8")).toBeCloseTo(172.7, 1);
    expect(parseHeight('5 ft 8 in')).toBeCloseTo(172.7, 1);
    expect(parseHeight('tall')).toBeUndefined();
    expect(heightChip(172)).toBe('172 cm · 5′8″');
  });
});

describe('cardFacts', () => {
  it('first ref until a hero is approved; counts; stale', () => {
    let b = withRefs();
    expect(cardFacts(b)).toMatchObject({ name: 'Mara', heroIsApproved: false, refs: 2, voices: 0, looks: 0, ages: 0, stale: 0 });
    expect(cardFacts(b).hero?.id).toBe('r1');
    b = approveHero(b, 'r2');
    b = { ...b, refs: [...b.refs, { id: 'r3', url: '/generated/c.webp', tags: {}, source: 'board', heroKey: 'old|x' }] };
    const f = cardFacts(b);
    expect(f.hero?.id).toBe('r2');
    expect(f.heroIsApproved).toBe(true);
    expect(f.stale).toBe(1);
  });
});

describe('edits return the same bible when nothing changes', () => {
  it('setField clamps and clears', () => {
    const b = emptyBible();
    const h = setField(b, 'heightCm', 172);
    expect(h.heightCm).toBe(172);
    expect(setField(h, 'heightCm', 172)).toBe(h);
    expect(setField(b, 'heightCm', 999).heightCm).toBe(250);
    expect('heightCm' in setField(h, 'heightCm', undefined)).toBe(false);
    expect(setField(b, 'headsTall', 7.3).headsTall).toBe(7.5);
    expect(setField(b, 'eyes', '  ')).toBe(b);
    expect(setField(b, 'name', 'x'.repeat(80)).name).toHaveLength(60);
  });
  it('identity lock + ages keep deltas', () => {
    const b = setLock(emptyBible(), ['a', 'b', 'c']);
    expect(setLock(b, ['a', 'b', 'c'])).toBe(b);
    let a = setAgeYears(b, [20, 45, 70], id);
    a = setAgeDelta(a, a.ageStages[1].id, 'grey temples');
    expect(setAgeYears(a, [20, 45, 70], id)).toBe(a);
    const c = setAgeYears(a, [45, 70, 80], id);
    expect(c.ageStages.map((s) => [s.years, s.delta])).toEqual([[45, 'grey temples'], [70, undefined], [80, undefined]]);
    expect(setAgeDelta(a, a.ageStages[1].id, 'grey temples')).toBe(a);
  });
  it('looks: add / update / default / remove clears ref tags', () => {
    let b = withRefs();
    expect(nextLookName(b)).toBe('Look A');
    const { bible, look } = addLook(b, undefined, id);
    b = updateLook(bible, look.id, { wardrobe: 'yellow raincoat', name: '' });
    expect(b.looks[0]).toMatchObject({ name: 'Look A', wardrobe: 'yellow raincoat' });
    expect(updateLook(b, look.id, { wardrobe: 'yellow raincoat' })).toBe(b);
    expect(nextLookName(b)).toBe('Look B');
    b = setActiveLook(tagRef(b, 'r1', 'look', look.id), look.id);
    const r = removeLook(b, look.id);
    expect(r.looks).toHaveLength(0);
    expect(r.refs[0].tags.look).toBeUndefined();
    expect(r.activeLookId).toBeUndefined();
  });
  it('tags, removal, hero cleared on removal', () => {
    let b = tagRef(withRefs(), 'r1', 'view', 'left');
    b = tagRef(b, 'r1', 'age', '45' as unknown as number);
    expect(b.refs[0].tags).toEqual({ view: 'left', age: 45 });
    expect(refTagLine(b, b.refs[0])).toBe('left · age 45');
    expect(tagRef(b, 'r1', 'view', 'left')).toBe(b);
    expect(tagRef(b, 'r1', 'view', '').refs[0].tags.view).toBeUndefined();
    b = approveHero(b, 'r1');
    const r = removeRef(b, 'r1');
    expect(r.heroRefId).toBeUndefined();
    expect(removeRef(r, 'nope')).toBe(r);
  });
  it('voices + consent', () => {
    let b: CharacterBible = { ...emptyBible(), voice: { samples: [{ id: 'v1', url: '/generated/v.wav' }] } };
    expect(removeVoice(b, 'v1').voice.samples).toHaveLength(0);
    expect(removeVoice(b, 'x')).toBe(b);
    b = setConsent(b, { scope: ['voice'] }, 1000);
    expect(b.consent).toEqual({ scope: ['voice'], recordedAt: 1000 });
    expect(setConsent(b, { scope: ['voice'] }, 2000)).toBe(b);
    b = setConsent(b, { subject: ' Ana ' }, 3000);
    expect(b.consent?.subject).toBe('Ana');
    const cleared = setConsent(setConsent(b, { subject: '' }), { scope: [] });
    expect(cleared.consent).toBeUndefined();
  });
});
