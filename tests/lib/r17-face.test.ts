// R17 lane FACE — L5 prompt head, L7 version rows (batch / time / file / place), L2 model word, L10 failure line.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { batchText, versionLine, versionRows, whenText } from '@/lib/pipeline/versionInfo';
import { faceFailure, faceModel, facePrompt, faceSentence, fieldSelector, promptHead, PROMPT_HEAD_CHARS, type FacePlan } from '@/components/workshop/nodePanels/generateFaceModel';
import { parentPaths, revealCandidates } from '@/components/layout/explorerReveal';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';

const T2 = new Date(2026, 11, 19, 11, 52).getTime();
const T1 = new Date(2026, 11, 19, 11, 48).getTime();

/** The user's card (CARTO): v2 newest in front (16:9 PNG, batch …mxuask89), v1 (4:3 WebP, batch …mxuanh4u). */
const userCard = (): Pick<PipelineNode, 'variants' | 'activeVariantId'> => ({
  activeVariantId: 'v2',
  variants: [
    { id: 'v2', label: 'New-character---Asset-Graph_generate_1.png', createdAt: T2, image: '/generated/New-character---Asset-Graph_generate_1.png',
      meta: { name: 'New-character---Asset-Graph_generate_1.png', url: '/generated/New-character---Asset-Graph_generate_1.png', width: 1344, height: 756,
        model: 'gemini-nano-banana-3', __prompt: 'A Renault 1910 car', batchRun: 'g-mxuask89', batchTotal: 1, run: 1 } },
    { id: 'v1', label: 'New-character---Asset-Graph_generate_1_2.webp', createdAt: T1, image: '/generated/New-character---Asset-Graph_generate_1_2.webp',
      meta: { name: 'New-character---Asset-Graph_generate_1_2.webp', url: '/generated/New-character---Asset-Graph_generate_1_2.webp', width: 1152, height: 864,
        batchRun: 'g-mxuanh4u', batchTotal: 1, run: 1 } },
  ] as NodeVariant[],
});

describe('L7 versionRows — batch n of m, time, file, place (pure)', () => {
  it('user card: newest first, 2 batches, Library, front flagged', () => {
    const rows = versionRows(userCard());
    expect(rows.map((r) => [r.id, r.n, r.of, r.batch, r.batchOf, r.front, r.where, r.w, r.h])).toEqual([
      // R17 FIX M7: the project's own folder is "Project folder".
      ['v2', 2, 2, 2, 2, true, 'Project folder', 1344, 756],
      ['v1', 1, 2, 1, 2, false, 'Project folder', 1152, 864],
    ]);
    expect(rows[0].name).toBe('New-character---Asset-Graph_generate_1.png');
    expect(rows[0].prompt).toBe('A Renault 1910 car');
    expect(versionLine(rows[0], T2 + 60_000)).toBe('2 / 2 · Batch 2 of 2 · today 11:52 · Project folder · New-character---Asset-Graph_generate_1.png');
    expect(versionLine(rows[1], T2 + 86_400_000)).toBe('1 / 2 · Batch 1 of 2 · yesterday 11:48 · Project folder · New-character---Asset-Graph_generate_1_2.webp');
  });
  it('one batch of 3 pictures: picture k of 3; resumed batch keeps its batchRun; legacy versions = own batch', () => {
    const v = (id: string, at: number, batchRun?: string): NodeVariant => ({ id, label: `${id}.png`, createdAt: at, image: `/generated/${id}.png`,
      meta: { name: `${id}.png`, url: `/generated/${id}.png`, ...(batchRun ? { batchRun, batchTotal: 3 } : {}) } });
    const rows = versionRows({ activeVariantId: undefined, variants: [v('c', 30, 'b2'), v('b', 20, 'b2'), v('a', 10, 'b2'), v('old', 1)] });
    expect(rows.map((r) => [r.id, r.batch, r.batchOf, r.pictureInBatch, r.batchSize])).toEqual([
      ['c', 2, 2, 3, 3], ['b', 2, 2, 2, 3], ['a', 2, 2, 1, 3], ['old', 1, 2, 1, 1],
    ]);
    expect(rows[0].front).toBe(true); // no activeVariantId → variants[0] is shown
    expect(batchText(rows[0])).toBe('Batch 2 of 2 · picture 3 of 3');
    expect(batchText(rows[3])).toBe('Batch 1 of 2');
  });
  it('folder saves name the folder and the full path', () => {
    const rows = versionRows({ variants: [{ id: 'f', label: 'x.png', createdAt: 5, image: '/api/pipeline/output?p=1',
      meta: { name: 'x.png', folder: '/Users/me/Shots', outputPath: '/Users/me/Shots/x.png', url: '/api/pipeline/output?p=1' } }] as NodeVariant[] });
    expect(rows[0]).toMatchObject({ where: '/Users/me/Shots', library: false, path: '/Users/me/Shots/x.png', name: 'x.png' });
  });
  it('no versions → no rows; text versions are rows without a picture', () => {
    expect(versionRows({ variants: [] })).toEqual([]);
    expect(versionRows(null)).toEqual([]);
    expect(versionRows({ variants: [{ id: 't', label: 'desc', createdAt: 1, text: 'hello' }] as NodeVariant[] })[0]).toMatchObject({ text: true, name: 'desc' });
  });
  it('whenText: other days print the date, other years the year', () => {
    const now = new Date(2026, 11, 19, 12).getTime();
    expect(whenText(new Date(2026, 11, 3, 9, 5).getTime(), now)).toBe('3 Dec 09:05');
    expect(whenText(new Date(2025, 0, 2, 23, 0).getTime(), now)).toBe('2 Jan 2025 23:00');
  });
});

const plan = (over: Partial<FacePlan> = {}): FacePlan => ({
  mode: 'image', blockers: [], counts: { sets: 1, lists: 1, count: 1, runs: 1 }, formula: '1 × 1 × 1 = 1 run',
  names: { first: 'a_1.png', last: 'a_1.png', repeats: 0 }, folderLabel: 'Library', modelLabel: 'Nano Banana 3 · words or pictures → picture',
  items: [{ name: 'a_1', ext: 'png', pictures: [], prompt: 'A Renault 1910 car in the street of Paris in a realistic colour style\nCharacter: Louis-Robert, 35 years old; brown eyes.' }], ...over,
});

describe('L5 the exact prompt on the card (pure)', () => {
  it('head = run 1 words, line breaks shown as " · ", full kept, runs = distinct prompts', () => {
    const p = facePrompt(plan())!;
    expect(p.head).toBe('A Renault 1910 car in the street of Paris in a realistic colour style · Character: Louis-Robert, 35 years old; brown eyes.');
    expect(p.full).toContain('\nCharacter:');
    expect(p.runs).toBe(1);
    const list = facePrompt(plan({ items: [{ name: 'a', ext: 'png', prompt: 'red car' }, { name: 'b', ext: 'png', prompt: 'blue car' }, { name: 'c', ext: 'png', prompt: 'red car' }] }))!;
    expect(list).toMatchObject({ head: 'red car', runs: 2 });
  });
  it('long words are cut at a word with an ellipsis, ≤ PROMPT_HEAD_CHARS + 1', () => {
    const long = 'word '.repeat(80);
    const h = promptHead(long);
    expect(h.endsWith('…')).toBe(true);
    expect(h.length).toBeLessThanOrEqual(PROMPT_HEAD_CHARS + 1);
    expect(h).not.toMatch(/\s…$/);
  });
  it('nothing to send → no prompt line; faceModel carries it; the click target is the panel section', () => {
    expect(facePrompt(plan({ items: [] }))).toBeNull();
    expect(facePrompt(plan({ items: [{ name: 'a', ext: 'png', prompt: '   ' }] }))).toBeNull();
    expect(faceModel(plan(), {}).prompt?.runs).toBe(1);
    expect(fieldSelector('prompt')).toContain('[data-gen-exact]');
  });
});

describe('L2 the model word sits in the sentence', () => {
  it('4th word = model, from the plan label (short name only)', () => {
    const w = faceSentence(plan(), { model: 'nb3' });
    // R17 FIX M8: the lead carries the " · " separator ("… · 1K · with Nano Banana 3").
    expect(w[3]).toMatchObject({ lead: '· with', text: 'Nano Banana 3', field: 'model', dim: false });
  });
});

describe('L10 a failed run = one plain sentence + fixes; raw text only in details', () => {
  it('model failures name the model and offer the switch first, then the key', () => {
    const f = faceFailure('404 models/gemini-nano-banana-3 is not found for API version v1beta', { modelFailed: true, model: 'Nano Banana 3', alternative: { id: 'nb2', short: 'Nano Banana 2' } });
    expect(f.text).toBe('Nano Banana 3 is not available to your key.');
    // R17 FIX (integrate): ONE fix per failure — the served alternative, else the key (was: switch + key).
    expect(f.fixes.map((x) => x.label)).toEqual(['Use Nano Banana 2']);
    expect(faceFailure('404 not found', { modelFailed: true, model: 'Nano Banana 3' }).fixes.map((x) => x.label)).toEqual(['Check your key in Settings → AI Models']);
    expect(f.details).toContain('v1beta');
    expect(f.text).not.toContain('v1beta');
  });
  it('key, quota and other failures never print the raw text in the sentence', () => {
    expect(faceFailure('API key not valid. Please pass a valid API key.')).toMatchObject({ kind: 'key', text: 'Google refused the key.' });
    expect(faceFailure('429 RESOURCE_EXHAUSTED quota')).toMatchObject({ kind: 'quota' });
    const other = faceFailure('ECONNRESET socket hang up');
    expect(other.kind).toBe('other');
    expect(other.text).not.toContain('ECONNRESET');
    expect(other.details).toBe('ECONNRESET socket hang up');
  });
});

describe('L7 Show in Explorer — row paths (pure)', () => {
  it('candidates = open project path, then /projects/<id>; parents unfold top-down', () => {
    const c = revealCandidates({ nodeId: 'n1', variantId: 'v 2' }, { id: 'p1', path: '/projects/paris' });
    // R18 FIX O9 (ADV-03): then the CARD's row — versions that are not Generate saves (free Resize results) are listed there.
    expect(c).toEqual(['/projects/paris/~canvas/n1/v%202', '/projects/p1/~canvas/n1/v%202', '/projects/paris/~canvas/n1', '/projects/p1/~canvas/n1']);
    expect(parentPaths(c[0])).toEqual(['/projects', '/projects/paris', '/projects/paris/~canvas', '/projects/paris/~canvas/n1']);
  });
});

describe('source gates — the face draws the chip, the prompt, the strip and the failure line', () => {
  const face = readFileSync('components/workshop/nodePanels/GenerateCardFace.tsx', 'utf8');
  const strip = readFileSync('components/workshop/nodePanels/GenerateVersionStrip.tsx', 'utf8');
  it('face', () => {
    expect(face).toContain('<ModelChip node={node} placement="card"');
    expect(face).toContain('data-gen-face-prompt=');
    expect(face).toContain('<GenerateVersionStrip node={node} />');
    expect(face).toContain('data-gen-failure-details');
    // L1: never a price on the card face.
    expect(face).not.toMatch(/≈ \$|usdLabel|\.estimate\(/);
  });
  it('strip: thumbnails are buttons, Show in Explorer, the output switch keeps its hooks', () => {
    expect(strip).toContain('data-gen-reveal');
    expect(strip).toContain('aria-pressed={r.front}');
    expect(strip).toContain('data-output-mode="all"');
    expect(strip).toContain('selectVariant(node.id, r.id)');
  });
});
