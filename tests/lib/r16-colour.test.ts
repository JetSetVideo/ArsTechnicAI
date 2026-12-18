// R16 lane COLOUR — GN-5 / H8: one colour + one port shape per DATA FAMILY, ≥ 4.5:1 on every workshop surface.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  cardFamilies, contrastRatio, FAMILY_COLORS, FAMILY_INK, FAMILY_OF_TYPE, FAMILY_SHAPES, familyColor, familyDotStyle,
  familyOf, familyShape, GENERATE_GRADIENT, TYPE_FAMILIES, typeColor, WORKSHOP_SURFACES,
} from '@/lib/pipeline/typeFamily';
import { PORT_COLORS } from '@/components/workshop/geometry';
import type { PipelineNode, PipelinePortType } from '@/types/pipeline';

const ALL_TYPES: PipelinePortType[] = ['image', 'image-set', 'video', 'audio', 'text', 'script', 'shotlist', 'storyboard',
  'character', 'location', 'palette', 'style', 'mask', 'subtitle', 'timeline', 'format', 'data', 'any', '3d', 'media'];

const node = (id: string, type: string, params: Record<string, unknown> = {}) =>
  ({ id, type, title: id, stage: 'visual', params, status: 'idle', variants: [] } as unknown as PipelineNode);

describe('GN-5 family map (NODE-SENTENCE §4)', () => {
  it('every port type has a family; the spec hexes', () => {
    for (const t of ALL_TYPES) expect(TYPE_FAMILIES).toContain(familyOf(t));
    expect(Object.keys(FAMILY_OF_TYPE).sort()).toEqual([...ALL_TYPES].sort());
    expect(FAMILY_COLORS).toEqual({ picture: '#fbbf24', text: '#38bdf8', character: '#fb7185', audio: '#34d399', video: '#a78bfa', other: '#a1a1aa' });
    expect(familyOf('nope')).toBe('other');
    expect(familyOf(undefined)).toBe('other');
  });
  it('picture family = ONE hue (DIG-02: Pictures amber vs Sketch purple is gone)', () => {
    const pics = ['image', 'image-set', 'palette', 'style', 'mask', 'storyboard'];
    expect(new Set(pics.map((t) => PORT_COLORS[t]))).toEqual(new Set(['#fbbf24']));
    expect(new Set(['text', 'script', 'shotlist', 'subtitle'].map((t) => PORT_COLORS[t]))).toEqual(new Set(['#38bdf8']));
    expect(PORT_COLORS.character).toBe(PORT_COLORS.location);
    expect(PORT_COLORS.media).toBe('#a78bfa');
  });
  it('PORT_COLORS (ports, wires, sockets, dots) = familyColor(familyOf(type)) for every type', () => {
    for (const t of ALL_TYPES) expect(PORT_COLORS[t]).toBe(typeColor(t));
  });
  it('each family has a distinct shape (colour-blind cue)', () => {
    const shapes = TYPE_FAMILIES.map(familyShape);
    expect(new Set(shapes).size).toBe(TYPE_FAMILIES.length);
    expect(FAMILY_SHAPES.picture).toBe('square');
    expect(FAMILY_SHAPES.text).toBe('circle');
    for (const f of TYPE_FAMILIES) expect(familyDotStyle(f)).toBeTruthy();
  });
});

describe('H8 contrast ≥ 4.5:1', () => {
  it('every family colour on canvas / card / inspector / menu', () => {
    for (const f of TYPE_FAMILIES) {
      for (const [where, bg] of Object.entries(WORKSHOP_SURFACES)) {
        const r = contrastRatio(familyColor(f), bg);
        expect(r, `${f} on ${where} = ${r.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('the Generate gradient stops (and their midpoint) pass too', () => {
    const [a, b] = [FAMILY_COLORS.picture, FAMILY_COLORS.text];
    expect(GENERATE_GRADIENT).toContain(a);
    expect(GENERATE_GRADIENT).toContain(b);
    const mix = (x: string, y: string) => {
      const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
      return [0, 1, 2].map((i) => Math.round((p(x, i) + p(y, i)) / 2)) as [number, number, number];
    };
    for (const bg of Object.values(WORKSHOP_SURFACES)) expect(contrastRatio(mix(a, b), bg)).toBeGreaterThanOrEqual(4.5);
  });
  it('dark ink on a family fill ≥ 7:1', () => {
    for (const f of TYPE_FAMILIES) expect(contrastRatio(FAMILY_INK, familyColor(f))).toBeGreaterThanOrEqual(7);
  });
  it('known values match NODE-SENTENCE (picture on canvas 11.85, character on menu 5.88)', () => {
    expect(contrastRatio('#fbbf24', '#0a0a0b')).toBeCloseTo(11.85, 1);
    expect(contrastRatio('#fb7185', '#222228')).toBeCloseTo(5.88, 1);
    // DIG-06 failures that are gone: old image purple on the menu.
    expect(contrastRatio('#a855f7', '#222228')).toBeLessThan(4.5);
  });
});

describe('cardFamilies (card accent = output family)', () => {
  it('Generate follows params.mode and carries the gradient', () => {
    const g = cardFamilies(node('g', 'generate', { mode: 'image' }));
    expect(g.accent).toBe('picture');
    expect(g.gradient).toBe(GENERATE_GRADIENT);
    const t = cardFamilies(node('g2', 'generate', { mode: 'text' }));
    expect(t.accent).toBe('text');
    expect(t.color).toBe('#38bdf8');
  });
  it('Prompt = text, Character = character, Film = video; Import follows kind', () => {
    expect(cardFamilies(node('p', 'prompt')).accent).toBe('text');
    expect(cardFamilies(node('c', 'character-profile')).accent).toBe('character');
    expect(cardFamilies(node('f', 'film')).accent).toBe('video');
    expect(cardFamilies(node('i', 'import', { kind: 'picture' })).accent).toBe('picture');
    expect(cardFamilies(node('p', 'prompt')).gradient).toBeUndefined();
  });
  it('memoised per node object + params', () => {
    const n = node('m', 'prompt');
    expect(cardFamilies(n)).toBe(cardFamilies(n));
  });
});

describe('source gates', () => {
  const root = resolve(__dirname, '../..');
  const read = (p: string) => readFileSync(resolve(root, p), 'utf8');
  it('tag chips use the family, not the stage', () => {
    const src = read('components/workshop/prompt/PromptText.tsx');
    expect(src).toContain('cardFamilies');
    expect(src).not.toMatch(/STAGES\[/);
  });
  it('card CSS: accent reads --family-color, ports carry family shapes', () => {
    const css = read('components/workshop/WorkshopFlow.module.css');
    expect(css).toContain('--card-accent: var(--family-color, var(--stage-color))');
    expect(css).toMatch(/\.port\.port\[data-port-type='character'\]::after/);
    expect(css).toMatch(/\.port\.portIn\[data-port-type='audio'\]/);
  });
});
