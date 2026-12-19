// R16 lane CARD — GN-4 (card = runnable sentence, no Run/Set up), GN-6 (output line, H9 "Library · <name>"), text/contrast.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { outputLine } from '@/lib/files/outputName';
import { faceModel, faceSentence, faceStatus, fieldSelector, currentGenerateField, requestGenerateField, subscribeGenerateField, type FacePlan } from '@/components/workshop/nodePanels/generateFaceModel';
import { generatePlan } from '@/lib/pipeline/generatePlan';
import type { PipelineNode } from '@/types/pipeline';

const plan = (over: Partial<FacePlan> = {}): FacePlan => ({
  mode: 'image', blockers: [], counts: { sets: 1, lists: 1, count: 1, runs: 1 }, formula: '1 × 1 × 1 = 1 run',
  names: { first: 'Paris_Generate_1.webp', last: 'Paris_Generate_1.webp', repeats: 0 }, folderLabel: 'Paris/Generated',
  items: [{ name: 'Paris_Generate_1', ext: 'webp', pictures: [] }], ...over,
});

describe('GN-6 outputLine — one truth for card + panel (H9)', () => {
  it('names the flat library, never <project>/Generated', () => {
    const l = outputLine(plan(), { saveTo: 'project' });
  // R17 FIX M7 (panel P3): a project save is the "Project folder" (Explorer › Projects › <project>), not the shared Library.
    expect(l).toMatchObject({ name: 'Paris_Generate_1.webp', where: 'Project folder', text: 'Project folder · Paris_Generate_1.webp', files: 1, library: true });
    expect(l.text).not.toContain('Generated');
    expect(l.title).toContain('nothing is overwritten');
  });
  it('defaults to the library when saveTo is unset', () => {
    expect(outputLine(plan()).where).toBe('Project folder');
  });
  it('a batch shows first … last and the count', () => {
    const l = outputLine(plan({ names: { first: 'a_1.webp', last: 'a_6.webp', repeats: 0 }, items: Array.from({ length: 6 }, () => ({ name: 'a', ext: 'webp' })) }), {});
    expect(l.text).toBe('Project folder · a_1.webp … a_6.webp');
    expect(l.files).toBe(6);
    expect(l.title).toContain('(6)');
  });
  it('real folders keep their place; same/sub-folder without a picture folder = library', () => {
    expect(outputLine(plan(), { saveTo: 'folder', folder: '/Users/x/out' }).text).toBe('/Users/x/out · Paris_Generate_1.webp');
    expect(outputLine(plan({ items: [{ name: 'p', ext: 'webp', originPath: '/Users/x/shots' }] }), { saveTo: 'same' }).where).toBe('the picture’s folder');
    expect(outputLine(plan({ items: [{ name: 'p', ext: 'webp', originPath: '/Users/x/shots' }] }), { saveTo: 'subfolder', subfolder: 'shop/' }).where).toBe('sub-folder “shop” beside the picture');
    expect(outputLine(plan(), { saveTo: 'same' }).library).toBe(true);
  });
  it('nothing to save yet → says so', () => {
    expect(outputLine(plan({ names: { first: '', last: '', repeats: 0 }, items: [] }), {}).text).toBe('Project folder · no file yet');
  });
});

describe('H3 face sentence — every option word opens its field', () => {
  // R17 L2 (GX-2): a 4th word names the model — the face draws it as the ModelChip.
  it('image: Make ‹N pictures› ‹shape› ‹size› with ‹model›, defaults dim (S3)', () => {
    const w = faceSentence(plan(), {});
    expect(w.map((x) => [x.lead ?? '', x.text, x.field, !!x.dim])).toEqual([
      // R17 FIX M8 (ADV-10): parts separated by " · " — "Make 1 picture · square · 1K · with Nano Banana 2".
      ['Make', '1 picture', 'variantCount', true], ['·', 'square', 'aspectRatio', true], ['·', '1K', 'imageSize', true],
      ['· with', 'Nano Banana 2', 'model', true],
    ]);
    const set = faceSentence(plan({ counts: { sets: 1, lists: 1, count: 2, runs: 2 }, items: [{ pictures: [{}] }], modelLabel: 'Nano Banana 3 · words or pictures → picture' }), { variantCount: 2, aspectRatio: 'source', imageSize: '2K', model: 'nb3' });
    // R17 FIX M8: the source ratio reads "as the source shape" (was "shape of the picture" — broken grammar, ADV-10).
    expect(set.map((x) => x.text)).toEqual(['2 pictures', 'as the source shape', '2K', 'Nano Banana 3']);
    expect(faceSentence(plan(), { aspectRatio: '16:9' })[1]).toMatchObject({ text: '16:9', dim: false });
  });
  it('text: Write ‹task› as ‹format› with ‹text model›', () => {
    const w = faceSentence(plan({ mode: 'text', modelLabel: 'Gemini 3 Flash · reads pictures and documents' }), { textPreset: 'alt', textFormat: 'json' });
    expect(w.map((x) => `${x.lead} ${x.text}`)).toEqual(['Write alt text', 'as JSON fields', 'with Gemini 3 Flash']);
    expect(w[2].field).toBe('textModel');
  });
  it('every word has an accessible name ending in "change it"', () => {
    for (const w of faceSentence(plan(), {})) expect(w.label).toMatch(/— change it$/);
  });
  it('S4: a blocker is a question (short form first); a batch or a single run shows nothing (R17 FIX M8: batch maths in the panel only)', () => {
    expect(faceStatus(plan({ blockers: ['Long blocker sentence'], blockerShort: 'Wire a Prompt or a picture' }))).toMatchObject({ kind: 'question', text: 'Wire a Prompt or a picture', field: 'inputs' });
    expect(faceStatus(plan({ blockers: ['A', 'B'] }))?.text).toBe('A (+1 more in the inspector)');
    // R17 FIX M8 (ADV-10, parent decision): "1 × 1 × 4 = 4 runs" was formula jargon on the face — the panel keeps it.
    expect(faceStatus(plan({ counts: { sets: 3, lists: 2, count: 1, runs: 6 }, formula: '3 × 2 × 1 = 6 runs' }))).toBeNull();
    expect(faceStatus(plan())).toBeNull();
  });
  it('faceModel joins sentence + status + output line', () => {
    const m = faceModel(plan(), { saveTo: 'project' });
    expect(m.output.text).toBe('Project folder · Paris_Generate_1.webp');  // R17 FIX M7
    expect(m.words).toHaveLength(4);
  });
  it('field requests reach subscribers; selectors target the panel fields', () => {
    let seen = 0;
    const off = subscribeGenerateField(() => { seen += 1; });
    requestGenerateField('g1', 'aspectRatio', 5);
    off();
    expect(seen).toBe(1);
    expect(currentGenerateField()).toEqual({ nodeId: 'g1', field: 'aspectRatio', at: 5 });
    expect(fieldSelector('aspectRatio')).toBe('[data-gen-param="aspectRatio"]');
    expect(fieldSelector('inputs')).toContain('[data-gen-inputs]');
  });
});

describe('real plan → face (fresh Generate, no inputs)', () => {
  const node = { id: 'g1', type: 'generate', title: 'Generate', stage: 'visual', params: {}, variants: [], status: 'idle' } as unknown as PipelineNode;
  const p = generatePlan(node, [], { project: 'Paris film' });
  const m = faceModel(p as unknown as FacePlan, node.params);
  it('asks for an input (never red), names the library', () => {
    expect(p.blockers.length).toBeGreaterThan(0);
    expect(m.status?.kind).toBe('question');
    expect(m.output.where).toBe('Project folder');  // R17 FIX M7
    expect(m.output.text).not.toMatch(/Paris film\/Generated/);
  });
});

// ── Source gates: face wiring, sizes, contrast ───────────────────────────────────────────────────────────────
const noComments = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const FACE = noComments(readFileSync('components/workshop/nodePanels/GenerateCardFace.tsx', 'utf8'));
const CSS = noComments(readFileSync('components/workshop/nodePanels/GenerateCardFace.module.css', 'utf8'));

const lum = (hex: string): number => {
  const v = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('face look — text ≥ 11 px, colours ≥ 4.5:1, targets ≥ 24 px', () => {
  it('no font-size under 11 px', () => {
    const sizes = [...CSS.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11);
    expect(CSS).not.toMatch(/font-size:\s*[\d.]+rem/);
  });
  it('every text colour on the face surface rgb(19,17,33) is ≥ 4.5:1', () => {
    expect(CSS).toContain('background: rgb(19, 17, 33)');
    const colours = [...CSS.matchAll(/(?<![-\w])color:\s*(#[0-9a-fA-F]{6})/g)].map((m) => m[1]);
    expect(colours.length).toBeGreaterThanOrEqual(8);
    for (const c of colours) expect(ratio(c, '#131121'), c).toBeGreaterThanOrEqual(4.5);
  });
  it('words are ≥ 24 px tall buttons; band rises over the version scrubber (z 3)', () => {
    expect(CSS).toMatch(/\.word \{[^}]*min-height: 24px/);
    expect(CSS).toMatch(/\.band \{[^}]*z-index: 4/);
    expect(CSS).not.toMatch(/\.face \{[^}]*z-index/);
  });
  it('the face has no Run / Set up control and reads the cached plan', () => {
    expect(FACE).not.toMatch(/Set up|CardRunButton|runNode\(/);
    expect(FACE).toContain('planFromGraph');
    expect(FACE).toContain('data-gen-output-line');
  });
});
