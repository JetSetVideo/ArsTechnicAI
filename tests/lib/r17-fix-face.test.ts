// R17 FIX lane FACE — M5 (the picture always gets the room), M6 card side (findable results), M8 (face words + stepper).
// Each block names the finding it pins; every one fails on 59b4c98 (functions absent or the old rule — see HANDOFF).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { middleEllipsis, nameParts, outputLine, type OutputLinePlan } from '@/lib/files/outputName';
import { isFileMissing, lastSaved, missingText, noteFileMissing, versionRows } from '@/lib/pipeline/versionInfo';
import {
  firstPictureFits, fitLabel, isUserSized, nextFirstPictureState, pictureBands, pictureFitKind, pictureFitNote,
  pictureFitSize, pictureFitTarget, visibleFitMaxH, PICTURE_BAND_TOLERANCE,
} from '@/lib/pipeline/cardFit';
import { faceSentence, faceStatus, type FacePlan } from '@/components/workshop/nodePanels/generateFaceModel';
import { countWords, stepCount } from '@/components/workshop/nodePanels/GenerateCardFaceCount';
import type { NodeVariant } from '@/types/pipeline';

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const CARD = src('components/workshop/PipelineNodeCard.tsx');
const FACE = src('components/workshop/nodePanels/GenerateCardFace.tsx');
const STRIP = src('components/workshop/nodePanels/GenerateVersionStrip.tsx');

// ── M5 ───────────────────────────────────────────────────────────────────────────────────────────────────────
describe('M5 · ADV-01 — the first picture refits whenever it would show bands, not only a sliver', () => {
  const natural = { w: 1344, h: 768 };
  it('the walk numbers: box 280×105 draws the 16:9 picture 184×105 → 96 px bands → refit (old rule: 105 ≥ 96 → none)', () => {
    expect(Math.round(pictureBands({ w: 280, h: 105 }, natural))).toBe(96);
    expect(firstPictureFits({ box: { w: 280, h: 105 }, natural, userSized: false })).toBe(true);
  });
  it('bands ≤ 2 px → no refit; a sliver always refits; a hand-sized card keeps its size unless it is a sliver', () => {
    expect(firstPictureFits({ box: { w: 280, h: 160 }, natural, userSized: false })).toBe(false); // 280×160 ≈ 16:9
    expect(pictureBands({ w: 280, h: 160 }, natural)).toBeLessThanOrEqual(PICTURE_BAND_TOLERANCE);
    expect(firstPictureFits({ box: { w: 280, h: 3 }, natural, userSized: true })).toBe(true);
    expect(firstPictureFits({ box: { w: 280, h: 105 }, natural, userSized: true })).toBe(false);
    expect(isUserSized({})).toBe(false);
    expect(isUserSized({ width: 300, height: 400 })).toBe(true);
    expect(isUserSized({ width: 300, height: 400, sizeBeforeFit: {} })).toBe(false); // a fit's size, not the user's
  });
  it('the card uses the pure rule and follows the batch inside the run step (never a step of its own)', () => {
    expect(CARD).toMatch(/firstPictureFits\(\{ box: \{ w: size\.w - lock\.chromeW, h: size\.h - lock\.chromeH \}/);
    expect(CARD).toMatch(/const followBatch = useCallback/);
    expect(CARD).toMatch(/joinRunStep\(node\.id, \(\) => usePipelineStore\.getState\(\)\.setNodeRect\(node\.id, \{ width: want\.w, height: want\.h \}\)\)/);
    expect(CARD).toMatch(/if \(joinOnly\) \{ joinRunRef\.current = false; followRef\.current = null; return; \}/);
    // only the face's own picture is measured — a strip thumbnail never becomes "the picture"
    expect(CARD).not.toMatch(/face\.querySelectorAll<HTMLImageElement>\('img'\)/);
  });
});

describe('M5 · BRK-05 — the first-picture fit re-arms after ⌘Z of a run', () => {
  it("'had' → no picture → 'none' → picture → 'waiting' (HEAD kept 'had' forever → 0-px box)", () => {
    expect(nextFirstPictureState('had', false)).toBe('none');
    expect(nextFirstPictureState('none', true)).toBe('waiting');
    expect(nextFirstPictureState('waiting', true)).toBe('waiting');
    expect(nextFirstPictureState('had', true)).toBe('had');
    expect(CARD).toMatch(/firstPictureRef\.current = nextFirstPictureState\(firstPictureRef\.current, !!active\?\.image\)/);
  });
});

describe('M5 · ADV-02 — a fit is capped to 80 % of the visible canvas and the card is revealed whole', () => {
  it('1280×720: visible canvas 620 px at 100 % → card ≤ 496; at 200 % ≤ 248 scene px', () => {
    expect(visibleFitMaxH(620, 1)).toBe(496);
    expect(visibleFitMaxH(620, 2)).toBe(248);
    expect(visibleFitMaxH(0, 1)).toBeUndefined();
  });
  it('a 3:4 picture on a 292-px card: uncapped 715 px tall (ADV-02) → capped 496, said as inexact (tall)', () => {
    const lock = { natural: { w: 768, h: 1024 }, chromeW: 12, chromeH: 340 };
    const free = pictureFitSize({ ...lock, current: { w: 292, h: 447 }, min: { w: 292, h: 200 } });
    expect(free.h).toBeGreaterThan(700);
    const capped = pictureFitSize({ ...lock, current: { w: 292, h: 447 }, min: { w: 292, h: 200 }, max: { h: 496 } });
    expect(capped.h).toBeLessThanOrEqual(496);
    expect(capped.exact).toBe(false);
    expect(pictureFitKind(capped.exact, lock.natural)).toBe('tall');
    // the card's target: never narrower than now (walk w1: the raw capped size shrank the card to 204 px → words wrapped
    // into 5 lines, 182 px bands), height = the cap, and the reason is "capped" (the free fit would be exact)
    const t = pictureFitTarget({ ...lock, current: { w: 292, h: 447 }, min: { w: 204, h: 200 }, max: { h: 496 } });
    expect(t).toMatchObject({ w: 292, exact: false, kind: 'capped' });
    expect(t.h).toBeLessThanOrEqual(496);
    expect(fitLabel('Generate', 'capped')).toBe('Fitted Generate to the visible canvas (picture shown whole)');
    expect(pictureFitNote('capped')).toMatch(/Zoom out, then double-click a corner/);
    expect(CARD).toMatch(/max: fitMax\(\)/);
    expect(CARD).toMatch(/_mapFrame/); // the reveal keeps the corner above the pipeline map
    expect(CARD).toMatch(/const revealWhole = useCallback/);
  });
});

describe('M5 · BRK-06 — inexact fits (1:8 / 8:1) say so instead of claiming the fit', () => {
  it('128×1024 → tall, 1024×128 → wide; labels and the toast sentence name it', () => {
    const tall = pictureFitSize({ natural: { w: 128, h: 1024 }, chromeW: 12, chromeH: 200, current: { w: 292, h: 400 }, min: { w: 204, h: 200 } });
    expect(tall.exact).toBe(false);
    expect(pictureFitKind(tall.exact, { w: 128, h: 1024 })).toBe('tall');
    expect(pictureFitKind(false, { w: 1024, h: 128 })).toBe('wide');
    expect(pictureFitKind(true, { w: 128, h: 1024 })).toBe('picture');
    expect(fitLabel('Generate', 'tall')).toBe('Fitted Generate as close as it goes (very tall picture)');
    expect(fitLabel('Generate', 'picture')).toBe('Fitted Generate to its picture');
    expect(pictureFitNote('tall')).toMatch(/^Very tall picture: shown whole with bands at the sides/);
    expect(CARD).toMatch(/useToastStore\.getState\(\)\.info\(`\$\{cardName\(node\)\}: picture shown whole`, pictureFitNote\(plan\.kind\)\)/);
  });
});

describe('M5 — the face never grows mid-batch: one-line output, no batch formula, the note floats', () => {
  it('CSS: output name on one line; reveal note out of the flow', () => {
    expect(src('components/workshop/nodePanels/GenerateCardFace.module.css')).toMatch(/\.file \{[^}]*white-space: nowrap;/);
    expect(src('components/workshop/nodePanels/GenerateVersionStrip.module.css')).toMatch(/\.note \{\s*position: absolute;/);
  });
});

// ── M6 ───────────────────────────────────────────────────────────────────────────────────────────────────────
describe('M6 · ADV-03 — file names are never cut before the part that differs', () => {
  it('nameParts keeps the run / clash suffix + extension in the tail', () => {
    // tail = the numbers + extension, at least 8 characters ("_4.png" alone is 6 → 2 letters of context)
    expect(nameParts('R17-ADV-sandbox-w1_generate_4.png')).toEqual({ head: 'R17-ADV-sandbox-w1_genera', tail: 'te_4.png' });
    expect(nameParts('P_generate_1_2.webp').tail).toBe('_1_2.webp');
    expect(nameParts('photo.png')).toEqual({ head: 'p', tail: 'hoto.png' }); expect(nameParts('a.png')).toEqual({ head: '', tail: 'a.png' });
    for (const n of ['a_1.png', 'R17-ADV-sandbox-w1_generate_4.png', 'x-y-12-3.jpg', 'noext']) {
      const p = nameParts(n);
      expect(p.head + p.tail).toBe(n);
    }
  });
  it('the 4 names of a batch stay distinct after a middle ellipsis (HEAD cut them to \"R17-ADV-sandbox-w1_generate…\")', () => {
    const names = [1, 2, 3, 4].map((k) => `R17-ADV-sandbox-w1_generate_${k}.png`);
    const cut = names.map((n) => middleEllipsis(n, 22));
    expect(new Set(cut).size).toBe(4);
    expect(cut[3]).toBe('R17-ADV-sandb…te_4.png');
    expect(cut.every((c) => c.length <= 22)).toBe(true);
  });
  it('strip and output line draw names with MidName (head may shrink, tail never)', () => {
    expect(STRIP).toMatch(/export function MidName/);
    expect(STRIP).toMatch(/<MidName name=\{shown\.name\} \/>/);
    expect(FACE).toMatch(/<MidName name=\{output\.saved\}/);
    expect(src('components/workshop/nodePanels/GenerateVersionStrip.module.css')).toMatch(/\.midHead \{[^}]*text-overflow: ellipsis;/);
  });
});

describe('M6 · ADV-06 — output line = "Saved <last file> · next <name>"', () => {
  const plan = (n = 4): OutputLinePlan => ({
    names: { first: 'S_generate_1_2.png', last: `S_generate_${n}_2.png`, repeats: 0 },
    items: Array.from({ length: n }, (_, i) => ({ name: `S_generate_${i + 1}`, stem: `S_generate_${i + 1}`, ext: 'png' })),
  });
  it('a batch after a batch: the last saved file first, the next name labelled, the rest counted', () => {
    const l = outputLine(plan(), {}, null, { name: 'S_generate_4.png', where: 'Project folder' });
    expect(l.text).toBe('Saved S_generate_4.png · next S_generate_1_2.png +3 more');
    expect(l).toMatchObject({ saved: 'S_generate_4.png', next: 'S_generate_1_2.png', more: 3, where: 'Project folder' });  // R17 FIX M7
    expect(l.title).toMatch(/^Last saved: S_generate_4\.png\. Next files \(4\)/);
  });
  it('nothing saved yet → unchanged line (where · next names); one file → no count', () => {
    expect(outputLine(plan(1), {}).text).toBe('Project folder · S_generate_1_2.png');  // R17 FIX M7
    expect(outputLine(plan(1), {}, null, { name: 'S_generate_1.png' }).text).toBe('Saved S_generate_1.png · next S_generate_1_2.png');
  });
  it('lastSaved = the NEWEST picture version, not the shown one', () => {
    const v = (id: string, at: number): NodeVariant => ({ id, label: `${id}.png`, createdAt: at, image: `/generated/${id}.png`, meta: { name: `${id}.png`, url: `/generated/${id}.png` } });
    const rows = versionRows({ activeVariantId: 'old', variants: [v('new', 20), v('old', 10)] });
    expect(lastSaved(rows)).toEqual({ name: 'new.png', where: 'Project folder' });  // R17 FIX M7
    expect(lastSaved([])).toBeNull();
    expect(FACE).toMatch(/outputLine\(plan, node\.params \?\? \{\}, checked \?\? null, saved\)/);
  });
});

describe('M6 · BRK-07 — a version whose file is gone says "File missing — <name>"', () => {
  it('the shared missing-file record (img error → missing, a later load clears it)', () => {
    const url = '/generated/brk-r17-deleted-4.png';
    expect(isFileMissing(url)).toBe(false);
    noteFileMissing(url, true);
    expect(isFileMissing(url)).toBe(true);
    noteFileMissing(url, false);
    expect(isFileMissing(url)).toBe(false);
    expect(missingText('brk-r17-deleted-4.png')).toBe('File missing — brk-r17-deleted-4.png');
  });
  it('face picture, thumbnails and the info line report and read it; Show in Explorer says it too', () => {
    expect(FACE).toMatch(/onError=\{\(\) => noteFileMissing\(src, true\)\}/);
    expect(FACE).toMatch(/data-gen-face-missing/);
    expect(STRIP).toMatch(/onError=\{\(\) => noteFileMissing\(r\.url, true\)\}/);
    expect(STRIP).toMatch(/data-gen-version-missing/);
    expect(STRIP).toMatch(/if \(shownMissing\) \{ setNote\(/);
  });
});

// ── M8 ───────────────────────────────────────────────────────────────────────────────────────────────────────
const plan = (over: Partial<FacePlan> = {}): FacePlan => ({
  mode: 'image', blockers: [], counts: { sets: 1, lists: 1, count: 4, runs: 4 }, formula: '1 × 1 × 4 = 4 runs',
  names: { first: 'a_1.png', last: 'a_4.png' }, items: [{ pictures: [{}], prompt: 'x' }],
  modelLabel: 'Nano Banana 3 · words or pictures → picture', ...over,
});
const sentence = (p: FacePlan, params: Record<string, unknown>) =>
  faceSentence(p, params).map((w) => `${w.lead ? `${w.lead} ` : ''}${w.text}`).join(' ');

describe('M8 · ADV-10 — words on the face', () => {
  it('"Make 4 pictures · as the source shape · 1K · with Nano Banana 3"', () => {
    expect(sentence(plan(), { variantCount: 4, aspectRatio: 'source', imageSize: '1K', model: 'nb3' }))
      .toBe('Make 4 pictures · as the source shape · 1K · with Nano Banana 3');
    expect(sentence(plan({ items: [{ prompt: 'x' }] }), { aspectRatio: '16:9' })).toMatch(/^Make 4 pictures · 16:9 · 1K · with /);
  });
  it('batch maths only in the panel: no "1 × 1 × 4 = 4 runs" on the face', () => {
    expect(faceStatus(plan())).toBeNull();
  });
  it('"This one | All 4" says what it does: the output wire sends this picture / all 4', () => {
    expect(STRIP).toMatch(/aria-label="Send this picture to the next card"/);
    expect(STRIP).toMatch(/aria-label=\{`Send all \$\{pictured\} pictures to the next card`\}/);
    expect(STRIP).toMatch(/<span className=\{s\.switchLead\} aria-hidden>Sends<\/span>/);
  });
});

describe('M8 · ADV-11 — How many is a stepper (− 1 +), never a slider', () => {
  it('one press = exactly one picture more / fewer, clamped 1…6', () => {
    expect(stepCount(3, 1)).toBe(4);
    expect(stepCount(1, -1)).toBe(1);
    expect(stepCount(6, 1)).toBe(6);
    expect(stepCount(Number.NaN, 1)).toBe(2);
    expect(countWords(1)).toBe('1 picture');
    expect(countWords(4)).toBe('4 pictures');
    // R17 fix-integrate: ONE stepper — the panel's CountStepper (it uses stepCount); no slider anywhere.
    const panel = src('components/workshop/nodePanels/GeneratePanel.tsx');
    expect(panel).toMatch(/set\(stepCount\(value, d, min, max\)\)/);
    expect(panel.match(/<CountStepper node=\{node\} id="variantCount"/g)?.length).toBe(2);
    expect(src('components/workshop/nodePanels/GenerateCardFaceCount.tsx')).not.toMatch(/function HowManyStepper/);
  });
});
