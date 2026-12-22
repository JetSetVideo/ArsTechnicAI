// R18 lane FACE (SPEC N5: RS-2, RS-3, RS-4) — the Resize card face: sentence, facts line, planned frame, result,
// "Can't show it here" state, model chip + versions badge at the top, no price, no card Run.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import {
  cantShowReason, cantShowText, frameNote, plannedFrame, resizeFacts, resizeMode, resizeSentence, resizeSourceKey,
} from '@/components/workshop/nodePanels/resizeFaceModel';
import { planLine, resizeLayout, resizeSettings } from '@/lib/expand/resize';

const ROOT = join(__dirname, '..', '..');
const FACE = readFileSync(join(ROOT, 'components/workshop/nodePanels/ResizeCardFace.tsx'), 'utf8');
const MODEL = readFileSync(join(ROOT, 'components/workshop/nodePanels/resizeFaceModel.ts'), 'utf8');
const CARD = readFileSync(join(ROOT, 'components/workshop/PipelineNodeCard.tsx'), 'utf8');

// The user's card (CARTO RS-1): Extend 16:9 2K, free placement at 90 %, Pro, source 1344 × 756.
const USER = { fit: 'extend', ratio: '16:9', outputSize: '2K', anchor: 'free', model: 'gemini-3-pro-image', placement: { x: 0.5, y: 0.5, scale: 0.8988 } };
const SRC = { w: 1344, h: 756 };

describe('R18 FACE — sentence (N5)', () => {
  it('Fit: "‹Fit› to ‹16:9› ‹2K›" + free words, no model chip', () => {
    const s = resizeSentence({ fit: 'crop', ratio: '16:9', outputSize: '2K' });
    expect(s.mode).toBe('fit');
    expect(s.words.map((w) => [w.lead ?? '', w.text])).toEqual([['', 'Fit'], ['to', '16:9'], ['', '2K']]);
    expect(s.words.some((w) => w.field === 'model')).toBe(false);
    expect(s.free).toBe('free — no AI model');
  });
  it('Extend: "‹Extend› to ‹16:9› ‹2K› with ‹model›" — the model word is the chip slot', () => {
    const s = resizeSentence({ fit: 'extend', ratio: '16:9', outputSize: '2K' }, { modelName: 'Nano Banana 3' });
    expect(s.words.map((w) => [w.lead ?? '', w.text])).toEqual([['', 'Extend'], ['to', '16:9'], ['', '2K'], ['with', 'Nano Banana 3']]);
    expect(s.words.at(-1)!.field).toBe('model');
    expect(s.free).toBeUndefined();
  });
  it('Zoom / Scale / a batch of 4 pictures', () => {
    expect(resizeSentence({ fit: 'zoom', ratio: '1:1', outputSize: '1K' }).words.map((w) => w.text)).toEqual(['Zoom', '1:1', '1K']);
    const scale = resizeSentence({ fit: 'scale', ratio: '16:9', outputSize: '4K' });
    expect(scale.words.map((w) => [w.lead ?? '', w.text])).toEqual([['', 'Scale'], ['to', '4K']]);
    expect(resizeSentence({ fit: 'crop', ratio: '9:16', outputSize: '2K' }, { pictures: 4 }).words.map((w) => w.text)).toEqual(['Fit', '4 pictures', '9:16', '2K']);
  });
  it('old cards keep their mode (legacy = Extend, letterbox = Fit)', () => {
    expect(resizeMode({ size: 'x' })).toBe('extend');
    expect(resizeMode({ fit: 'fit', outputSize: '2K' })).toBe('fit');
    expect(resizeMode(USER)).toBe('extend');
  });
  it('no price anywhere on the face (R17 L1 / N5)', () => {
    for (const src of [FACE, MODEL]) {
      expect(src).not.toMatch(/\$\{?\s*(usd|price)|≈ \$|quoteRun|nodeRunEstimate|usePricing/);
    }
  });
});

describe('R18 FACE — facts line replaces the subtitle (RS-2)', () => {
  it('= planLine() for the real settings and the wired size', () => {
    const s = resizeSettings(USER);
    const want = planLine(SRC, s, resizeLayout(SRC, s, undefined, 'gemini-3-pro-image'));
    expect(resizeFacts(USER, SRC)).toBe(want);
    expect(want).toMatch(/^2048 × 1152 px \(2K, 16:9\) · your picture 1344 × 756 → shrunk to 90 %/);
  });
  it('no size yet → what is missing, in plain words', () => {
    expect(resizeFacts({ fit: 'crop', ratio: '16:9', outputSize: '2K' }, null)).toBe('Wire a picture into Image · 16:9 · 2K');
    expect(resizeFacts({ fit: 'crop', ratio: '1:1', outputSize: '1K' }, null, { listed: 3 })).toBe('3 pictures listed in Source · 1:1 · 1K');
  });
  it('the card header renders it for image-expand (not the catalog subtitle)', () => {
    // R18 integrate (P-FACE-2): the facts line comes through the registry's Subtitle slot.
    expect(CARD).toMatch(/panelEntry\?\.Subtitle && !folded\s*\? <panelEntry\.Subtitle node=\{node\} className=\{styles\.nodeSubtitle\} \/>/);
    expect(readFileSync(join(ROOT, 'components/workshop/nodePanels/ResizePanel.tsx'), 'utf8')).toMatch(/Subtitle: ResizeCardSubtitle/);
  });
});

describe('R18 FACE — planned frame (I9)', () => {
  it('Extend: the frame contains the picture; the rest is NEW (hatched)', () => {
    const f = plannedFrame(USER, SRC)!;
    expect(f.area).toBe('new');
    expect(f.frame).toEqual({ x: 0, y: 0, w: 2048, h: 1152 });
    expect(f.picture.w).toBeLessThan(2048);
    expect(f.share).toBeGreaterThan(0.1);
    expect(frameNote(f)).toMatch(/^\d+ % new, made by the model$/);
  });
  it('Fit (cut) on a 4:3 picture → 16:9: the picture reaches past the frame; the overhang is CUT', () => {
    const f = plannedFrame({ fit: 'crop', ratio: '16:9', outputSize: '2K' }, { w: 1200, h: 900 })!;
    expect(f.area).toBe('cut');
    expect(f.view.h).toBeGreaterThan(f.frame.h); // the whole picture stays visible on the card
    expect(frameNote(f)).toMatch(/% trimmed$/); // R19 FIX WORDS P3: cut → trimmed
  });
  it('Fit (keep all) adds bands; Scale of the same shape changes nothing visible', () => {
    expect(plannedFrame({ fit: 'fit', ratio: '16:9', outputSize: '2K' }, { w: 900, h: 1200 })!.area).toBe('bands');
    expect(plannedFrame({ fit: 'scale', ratio: 'keep', outputSize: '4K' }, { w: 1600, h: 900 })!.area).toBe('none');
  });
  it('unknown size → no frame (never a wrong one)', () => {
    expect(plannedFrame(USER, { w: 0, h: 0 })).toBeNull();
  });
});

describe('R18 FACE — result that does not load (N1)', () => {
  it('"Can\'t show it here — <reason>" from the route answer', () => {
    expect(cantShowText(cantShowReason(400, 'System folders are off limits'))).toBe("Can't show it here — the app may not read that folder");
    expect(cantShowReason(404, 'Only pictures this app saved can be shown')).toMatch(/run it again to show it/);
    expect(cantShowReason(404)).toBe('the file is no longer in its folder');
    expect(cantShowReason(403)).toMatch(/only the computer that saved it/);
    expect(cantShowReason(0)).toBe('the picture could not be read');
  });
  it('the face swaps the broken <img> for the visible state + Show in Explorer', () => {
    expect(FACE).toMatch(/onError=\{\(\) => \{ void probeReason\(src\)/);
    expect(FACE).toMatch(/data-resize-face-cant-show/);
    expect(FACE).toMatch(/Show in Explorer/);
    expect(FACE).toMatch(/revealInExplorer\(/);
  });
});

describe('R18 FACE — card wiring (RS-3, RS-4)', () => {
  it('no card Run: image-expand gets cardRun:false + the face, whatever ResizePanel registered', () => {
    // R18 integrate (P-FACE-1): ResizePanel registers the face + cardRun:false itself; the card reads the registry.
    // R19 FACE: the lookup is wrapped by `withSentenceCard` (picture-edit tools only; other types pass through unchanged).
    expect(CARD).toMatch(/const panelEntry = (?:withSentenceCard\(node\.type, )?nodePanelFor\(node\.type\)\)?;/);
    expect(readFileSync(join(ROOT, 'components/workshop/nodePanels/ResizePanel.tsx'), 'utf8')).toMatch(/cardRun: false, versionsHead: ResizeVersionsHead, Card: ResizeCardFace/);
    expect(FACE).toMatch(/cardRun: false/);
  });
  it('versions badge at the top; model chip in the sentence; R17 results strip; no second scrubber', () => {
    expect(CARD).toMatch(/node\.type === RESIZE_TYPE \|\| node\.variants\.filter\(\(v\) => v\.image\)\.length > 1 \? styles\.previewBadgeTop/);
    expect(FACE).toMatch(/<ModelChip node=\{node\} placement="card"/);
    expect(FACE).toMatch(/<GenerateVersionStrip node=\{node\} \/>/);
    expect(CARD).toMatch(/node\.type !== 'generate' && node\.type !== RESIZE_TYPE && node\.type !== 'cut' && <VersionScrubber/);
  });
  it('corner double-click fits the RESULT picture (R17 picture fit reused)', () => {
    expect(CARD).toMatch(/WHOLE_PICTURE_TYPES = new Set\(\['import', 'generate', 'image-expand'\]\)/);
    expect(CARD).toMatch(/img\[data-resize-face-picture\]/);
    expect(FACE).toMatch(/data-resize-face-picture/);
  });
});

describe('R18 FACE — source key (perf: short strings, no data URL)', () => {
  const node = (id: string, type: string, variants: PipelineNode['variants'] = [], activeVariantId?: string) =>
    ({ id, type, title: id, params: {}, variants, activeVariantId, status: 'idle', position: { x: 0, y: 0 } } as unknown as PipelineNode);
  const edge = (from: string, to: string): PipelineEdge => ({ id: `${from}-${to}`, from, to, fromPort: 'out', toPort: 'image', type: 'image' } as PipelineEdge);
  it('wired Generate front: id + meta size, never the URL', () => {
    const big = `data:image/png;base64,${'A'.repeat(5000)}`;
    const g = node('g', 'generate', [{ id: 'v1', image: big, meta: { width: 1344, height: 756 } } as never], 'v1');
    const key = resizeSourceKey('r', {}, [g, node('r', 'image-expand')], [edge('g', 'r')]);
    expect(key).toBe('W|g|v1|1344|756|1');
    expect(key.length).toBeLessThan(40);
  });
  it('listed paths / nothing wired', () => {
    expect(resizeSourceKey('r', { sources: '/a.png\n/b.png' }, [], [])).toBe('L|2');
    expect(resizeSourceKey('r', {}, [], [])).toBe('');
  });
});
