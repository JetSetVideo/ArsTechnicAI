// R14 CORE — CB-01: the bible → prompt compiler and the Character Sheet request (fixed order, no empty slots,
// identity and style once, the wired Character's age / wardrobe / identity lock).
import { describe, expect, it } from 'vitest';
import { PHRASE_ORDER, bibleLine, compileBible, identityPhrase, lightPhrase, lookPhrase, scalePhrase, viewPhrase } from '../../lib/bible/compile';
import { compileStyle } from '../../lib/bible/style';
import { withBible, fromLegacy } from '../../lib/bible/legacy';
import { emptyBible } from '../../lib/bible/model';
import { buildPrompt, PIPELINE_NODE_DEFS, defaultParams } from '../../lib/pipeline/catalog';
import { sheetPlan } from '../../lib/pipeline/runners/characterSheet';
import { LEGACY_PARAMS, mara, node } from './bible-fixtures';

const count = (s: string, sub: string) => s.split(sub).length - 1;
const BAD = [', years old', 'Wearing .', 'Pose: .', ' .', '..'];

describe('R14 compile · phrases', () => {
  it('identity: name, "20 years old", descriptors, identity lock — once', () => {
    const t = identityPhrase(mara({ skinTone: 3, eyes: 'green', hair: 'short silver bob' }));
    expect(t).toBe('Character: Mara Voss, 20 years old, woman; skin tone Monk 3, green eyes, short silver bob hair. Identity lock (never change): freckles across the nose; left eyebrow scar; green eyes.');
  });
  it('age stage: "Same person at 70 years old: …. Keep the identity lock."', () => {
    const t = identityPhrase(mara({ ageStages: [{ id: 's', years: 70, delta: 'white hair, deep wrinkles' }] }), { age: 70 });
    expect(t).toContain('Same person at 70 years old: white hair, deep wrinkles. Keep the identity lock.');
    expect(t).not.toContain('20 years old');
  });
  it('scale in cm + ft/in, heads tall, build', () => {
    expect(scalePhrase(mara())).toBe('172 cm (5′8″) tall, 7.5 heads tall, athletic build.');
    expect(scalePhrase(emptyBible())).toBe('');
  });
  it('look: wardrobe without a doubled "wearing"; nothing when the look is empty', () => {
    expect(lookPhrase(mara({ looks: [{ id: 'a', name: 'A', wardrobe: 'Wearing a yellow raincoat.' }] }))).toBe('wearing a yellow raincoat.');
    expect(lookPhrase(mara({ looks: [{ id: 'a', name: 'A' }] }))).toBe('');
  });
  it('view / light words', () => {
    expect(viewPhrase({ view: 'front-left', lens: 85 })).toBe('three-quarter left view (45°), eye level, 85 mm lens.');
    expect(viewPhrase({ view: 'back', pitch: 20, lens: 'ortho' })).toBe('back view (180°), high angle, camera 20° above eye level, orthographic.');
    expect(lightPhrase({ light: { setup: 'rembrandt', azimuth: 45, elevation: 30, keyFill: 2, kelvin: 5600 } }))
      .toBe('Rembrandt lighting, key from front-right at 30°, key-to-fill 2:1, 5600 K.');
  });
  it('fixed order identity → scale → look → view → expression → light → style → layout', () => {
    const c = compileBible(mara(), { view: 'front', expression: { id: 'joy', intensity: 3 }, light: 'rembrandt', layout: 'Layout: turnaround' },
      compileStyle({ artStyle: 'watercolor', keywords: ['soft pastel'], avoid: ['photo'] }));
    expect(c.phrases.map((p) => p.key)).toEqual([...PHRASE_ORDER]);
    const at = (s: string) => c.text.indexOf(s);
    expect(at('Character:')).toBe(0);
    expect(at('172 cm')).toBeLessThan(at('yellow raincoat'));
    expect(at('yellow raincoat')).toBeLessThan(at('Front view'));
    expect(at('Front view')).toBeLessThan(at('Strong joy expression'));
    expect(at('Strong joy expression')).toBeLessThan(at('Rembrandt lighting'));
    expect(at('Rembrandt lighting')).toBeLessThan(at('Style: watercolor'));
    expect(at('Style: watercolor')).toBeLessThan(at('Layout: turnaround'));
    expect(c.negatives).toEqual(['photo']);
    expect(c.text).not.toContain('photo');
  });
  it('an empty bible compiles to no empty slots', () => {
    const c = compileBible(emptyBible(), {});
    for (const bad of BAD) expect(c.text).not.toContain(bad);
    expect(c.text).toBe('Character: the character.');
  });
  it('bibleLine = compact version text', () => {
    expect(bibleLine(mara())).toBe('Mara Voss — 20 years old, woman; wearing yellow raincoat');
  });
});

describe('R14 compile · Character Sheet request (CB-01)', () => {
  const sheet = node('sheet', 'character-sheet-gen', [], { params: defaultParams(PIPELINE_NODE_DEFS['character-sheet-gen']) });

  it('wired legacy Character + Style DNA: age, wardrobe, identity once, style once, no empty slots, no "cinematic"', () => {
    const legacy = node('char', 'character-profile', [], { params: { ...LEGACY_PARAMS } });
    const style = node('dna', 'style-dna', [], { params: { artStyle: 'watercolor', keywords: ['soft pastel'], avoid: ['photo', 'harsh shadows'] } });
    const plan = sheetPlan(sheet, { character: legacy, style });
    expect(plan.prompt).toContain('20 years old');
    expect(plan.prompt).toContain('yellow raincoat');
    for (const bad of BAD) expect(plan.prompt).not.toContain(bad);
    expect(count(plan.prompt, 'Character:')).toBe(1);
    expect(count(plan.prompt, 'Style:')).toBe(1);
    expect(plan.prompt).not.toMatch(/cinematic/i);
    expect(plan.negative).toBe('photo, harsh shadows');
    expect(plan.pictures.map((p) => p.label)).toEqual([
      'Reference 1 — Mara Voss hero master', 'Reference 2 — Mara Voss reference', 'Reference 3 — Mara Voss reference',
    ]);
  });

  it('bible Character: identity lock + phrases in order + layout last', () => {
    const char = withBible(node('char', 'character-profile'), mara());
    const plan = sheetPlan(sheet, { character: char });
    expect(plan.prompt).toContain('Identity lock (never change): freckles across the nose; left eyebrow scar; green eyes.');
    expect(plan.prompt.indexOf('Identity lock')).toBeLessThan(plan.prompt.indexOf('Front view'));
    expect(plan.prompt.trim().endsWith('Neutral background, consistent identity across views.')).toBe(true);
    // No style wire: the sheet's own art style once (user's own field), never next to a wired one.
    expect(count(plan.prompt, 'Style:')).toBe(1);
  });

  it('fallback template (buildPrompt) has no empty slots and no default style either', () => {
    const def = PIPELINE_NODE_DEFS['character-sheet-gen'];
    const p = buildPrompt(def, defaultParams(PIPELINE_NODE_DEFS['character-sheet-gen']), { character: 'Mara Voss — 20 years old' });
    for (const bad of BAD) expect(p).not.toContain(bad);
    expect(p).not.toMatch(/cinematic style/);
    expect(p).toContain('Mara Voss — 20 years old');
  });

  it('no Character wired: the sheet\'s own name/appearance fields', () => {
    const own = node('s2', 'character-sheet-gen', [], { params: { ...defaultParams(PIPELINE_NODE_DEFS['character-sheet-gen']), name: 'Nia', appearance: 'round glasses' } });
    const plan = sheetPlan(own, {});
    expect(plan.prompt).toContain('Character: Nia; round glasses.');
    expect(fromLegacy({}).name).toBe('');
  });
});
