// R19 lane FACE (SPEC P4 · audit fixes 5 + 10): sentence face of the 12 picture-edit tools.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  editFacts, editSentence, editSentenceText, optionWord, PICTURE_EDIT_FAMILY,
} from '@/lib/nb3/editModes';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('editSentence — one sentence per tool (P4)', () => {
  it('Restyle reads like the SPEC example', () => {
    expect(editSentenceText(editSentence('edit-restyle', {}))).toBe('Restyle to watercolor at 2K');
    const s = editSentence('edit-restyle', { style: 'oil-painting', size: '4K' })!;
    expect(editSentenceText(s)).toBe('Restyle to oil painting at 4K');
    // defaults print dim (S3), set values do not
    expect(editSentence('edit-restyle', {})!.words.filter((w) => w.dim).map((w) => w.field)).toEqual(['style', 'size']);
    expect(s.words.filter((w) => w.dim)).toHaveLength(0);
  });

  it('every one of the 12 tools has a sentence that starts with a verb chip and opens real fields', () => {
    expect(PICTURE_EDIT_FAMILY).toHaveLength(12);
    for (const type of PICTURE_EDIT_FAMILY) {
      const s = editSentence(type, {});
      expect(s, type).not.toBeNull();
      expect(s!.words[0].verb, type).toBe(true);
      const ids = new Set(PIPELINE_NODE_DEFS[type].params.map((p) => p.id));
      for (const w of s!.words) {
        if (w.plain) continue;
        // a word names a real param (Camera Angle's `angles` lives outside the def params) and carries an aria label
        if (!(type === 'camera-angle' && w.field === 'angles')) expect(ids.has(w.field), `${type}:${w.field}`).toBe(true);
        expect(w.label.length).toBeGreaterThan(4);
      }
    }
  });

  it('mode switches change the verb (multi-mode tools)', () => {
    expect(editSentenceText(editSentence('nb3-edit', { action: 'add', what: 'a brass telescope' }))).toBe('Add a brass telescope in the most natural place at 2K');
    expect(editSentenceText(editSentence('nb3-cutout', { mode: 'remove-bg' }))).toBe('Remove the background onto transparency at 2K');
    expect(editSentenceText(editSentence('nb3-cutout', { mode: 'replace-bg', bg: 'a beach' }))).toBe('Replace the background with a beach at 2K');
    expect(editSentenceText(editSentence('upscale', { mode: 'upscale', target: '4K' }))).toBe('Upscale to 4K');
    expect(editSentenceText(editSentence('upscale', { mode: 'enhance' }))).toBe('Enhance detail by 50 % at the same size');
    expect(editSentenceText(editSentence('nb3-depth', { mode: 'refocus', subject: 'the cat' }))).toBe('Refocus on the cat with a shallow depth of field at 2K');
  });

  it('an empty slot is a question in dim type, never an error (S4)', () => {
    const s = editSentence('nb3-edit', {})!;
    const q = s.words.find((w) => w.field === 'prompt')!;
    expect(q.dim).toBe(true);
    expect(q.text).toMatch(/^what\? — say what should change$/);
    expect(editSentenceText(editSentence('edit-time-weather', { time: 'keep', weather: 'keep' }))).toMatch(/pick a time or a weather/);
    expect(editSentenceText(editSentence('edit-character', {}))).toBe('Replace the main character with whom? — wire a Character, or describe a look or an expression at 2K');
    expect(editSentenceText(editSentence('edit-character', {}, { wiredCharacter: 'Len Ancestor' }))).toBe('Replace the main character with Len Ancestor at 2K');
  });

  it('wired words / masks change the sentence (the request carries them)', () => {
    expect(editSentenceText(editSentence('nb3-edit', {}, { wiredText: true }))).toBe('Edit the wired words at 2K');
    expect(editSentenceText(editSentence('nb3-edit', { prompt: 'make the sky stormy' }, { masked: true }))).toBe('Edit make the sky stormy in the painted area only at 2K');
  });

  it('long user text is clipped on the face, full in the label', () => {
    const long = 'a very long description of the change that keeps going for a while longer than the card';
    const w = editSentence('nb3-edit', { prompt: long })!.words.find((x) => x.field === 'prompt')!;
    expect(w.text.length).toBeLessThanOrEqual(38);
    expect(w.text.endsWith('…')).toBe(true);
    expect(w.label).toContain(long);
  });

  it('option words: sentence case, names and acronyms kept, parentheses dropped', () => {
    expect(optionWord('edit-time-weather', 'time', 'golden-hour')).toBe('golden hour');
    expect(optionWord('nb3-depth', 'dof', 'shallow')).toBe('shallow');
    expect(optionWord('edit-restyle', 'size', '2K')).toBe('2K');
  });

  it('non-edit types have no sentence', () => {
    expect(editSentence('generate', {})).toBeNull();
    expect(editFacts('generate', {})).toBe('');
  });
});

describe('editFacts — the facts subtitle (no price)', () => {
  it('says what goes in and what comes out', () => {
    expect(editFacts('edit-restyle', {}, { wired: 1, used: 1 })).toBe('1 picture in → 1 picture · thinking medium · strength 80 %');
    expect(editFacts('upscale', {}, { wired: 4, used: 1 })).toBe('Uses 1 of 4 pictures → 1 picture');
    expect(editFacts('nb3-depth', { maps: ['depth', 'normals'] }, { wired: 4, used: 4 })).toBe('4 pictures in → 8 maps (2 each) · thinking high');
    expect(editFacts('upscale', {}, {})).toBe('No picture wired yet → 1 picture');
    expect(editFacts('camera-angle', { angles: [{}, {}, {}] }, { wired: 1, used: 1 })).toBe('1 picture in → 3 angles');
  });
  it('never prints a price', () => {
    for (const t of PICTURE_EDIT_FAMILY) expect(editFacts(t, {}, { wired: 2, used: 2 })).not.toMatch(/\$|≈/);
  });
});

describe('card wiring (source gates)', () => {
  const card = read('components/workshop/PipelineNodeCard.tsx');
  const face = read('components/workshop/nodePanels/SentenceFace.tsx');
  it('the card merges the sentence face into the registry entry (no second registrar)', () => {
    expect(card).toMatch(/withSentenceCard\(node\.type, nodePanelFor\(node\.type\)\)/);
    expect(face).not.toMatch(/registerNodePanel\(/);
    expect(face).toMatch(/cardRun: false/);
  });
  it('the 12 tools show the whole picture and no hover scrubber', () => {
    expect(card).toMatch(/for \(const t of SENTENCE_FACE_TYPES\) WHOLE_PICTURE_TYPES\.add\(t\)/);
    expect(card).toMatch(/!SENTENCE_FACE_TYPES\.has\(node\.type\) && node\.type !== 'generate' && node\.type !== RESIZE_TYPE && node\.type !== 'cut' && <VersionScrubber/);
  });
  it('no price and no run on the face', () => {
    expect(face).not.toMatch(/formatUsd|estimatePlanUsd|runNode\(|nodeRunEstimate/);
  });
  it('face text is ≥ 11 px (fix 10) and the generic card text too', () => {
    const css = read('components/workshop/nodePanels/SentenceFace.module.css');
    for (const m of css.matchAll(/font-size:\s*([\d.]+)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(11);
    const wf = read('components/workshop/WorkshopFlow.module.css');
    for (const sel of ['.previewEmpty', '.previewText', '.nodeBtn', '.pictureDeck', '.deckCardLabel']) {
      const block = wf.slice(wf.indexOf(`${sel} {`), wf.indexOf('}', wf.indexOf(`${sel} {`)));
      expect(block, sel).toMatch(/font-size: 11px/);
    }
    expect(wf).toMatch(/\.errorText \{[^}]*font-size: 11px/);
  });
});
