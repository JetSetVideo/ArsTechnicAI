// R18 FIX lane UX (O8 the card says why · O9 findable results · O10 crop vs extend at a glance).
// Repros: ~/.hermes/cache/scratch/r18/review/advocate.md ADV-01…ADV-14 (walk scripts review/adv/).
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PipelineNode } from '@/types/pipeline';
import {
  clearModelFailure, clearSaveChecks, clearUnreachableModels, modelBlocked, modelFailureFix, noteModelFailure, noteSaveCheck,
  resizeFailure, resizeRunNote, resizeSaveKey, saveRefusalFor, shortFolder, MODEL_UNAVAILABLE,
} from '@/lib/pipeline/runState';
import { quoteRun } from '@/lib/pipeline/runQuote';
import { revealCandidates, revealMissText } from '@/components/layout/explorerReveal';
import { frameLegend, frameNote, plannedFrame, resizeFacts, resizeFactsShort } from '@/components/workshop/nodePanels/resizeFaceModel';

const ROOT = join(__dirname, '..', '..');
const read = (f: string) => readFileSync(join(ROOT, f), 'utf8');

const NB3 = 'gemini-nano-banana-3';
const PRO = 'gemini-3-pro-image';
const SRC = { w: 1344, h: 756 };

function resize(params: Record<string, unknown>, extra: Partial<PipelineNode> = {}): PipelineNode {
  return {
    id: extra.id ?? 'rs1', type: 'image-expand', title: 'Resize', position: { x: 0, y: 0 }, status: 'idle',
    params: { fit: 'extend', ratio: '1:1', outputSize: '2K', model: NB3, saveTo: 'library', ...params },
    variants: [], activeVariantId: undefined, ...extra,
  } as unknown as PipelineNode;
}

beforeEach(() => { clearModelFailure('rs1'); clearUnreachableModels(); clearSaveChecks(); });

describe('O8 / ADV-01 — a missing model points at the served one, never at the key', () => {
  it('Resize Extend NB3 failed, key serves NB3 + Pro → "use Nano Banana Pro" (HEAD: "Check your key in Settings")', () => {
    const node = resize({}, { status: 'error', error: 'Model not available: gemini-nano-banana-3 returned 404 NOT_FOUND' });
    const failure = { code: MODEL_UNAVAILABLE, message: 'Model not available: gemini-nano-banana-3 returned 404 NOT_FOUND', tried: [NB3] } as const;
    const fix = modelFailureFix(node, { failure: { ...failure, tried: [...failure.tried] }, served: [NB3, PRO], apiKey: 'k-adv01' });
    expect(fix.fix).toEqual({ kind: 'switch', id: 'pro', label: 'Use Nano Banana Pro' });
    noteModelFailure('rs1', { ...failure, tried: [...failure.tried] });
    const f = resizeFailure(node, { served: [NB3, PRO], apiKey: 'k-adv01' });
    expect(f.kind).toBe('model');
    expect(f.text).toBe("Nano Banana 3 isn't available — use Nano Banana Pro");
    expect(f.short).not.toMatch(/key/i);
    expect(f.details).toMatch(/404 NOT_FOUND/);
  });
  it('no other served model → the key is the fix (one sentence)', () => {
    const node = resize({}, { status: 'error', error: 'Model not available: gemini-nano-banana-3 returned 404 NOT_FOUND' });
    noteModelFailure('rs1', { code: MODEL_UNAVAILABLE, message: 'x', tried: [NB3] });
    expect(resizeFailure(node, { served: [NB3], apiKey: 'k-only' }).text).toMatch(/^Nano Banana 3 isn't available to your Google key — check the key in Settings/);
  });
  it('free modes have no model alternatives (nothing to switch)', () => {
    expect(modelFailureFix(resize({ fit: 'crop' }), { served: [NB3, PRO] }).fix.kind).toBe('key');
  });
});

describe('O8 / ADV-02 — the card says WHY in one sentence; raw text only in details', () => {
  it('Gemini 500 → "Google had a server error — try again"', () => {
    const raw = 'Gemini error 500: INTERNAL — An internal error has occurred. Please retry or report in https://developers.generativeai.google/guide/troubleshooting';
    const f = resizeFailure(resize({ model: PRO }, { status: 'error', error: raw }));
    expect(f).toMatchObject({ kind: 'server', text: 'Google had a server error — try again', details: raw });
  });
  it('refused folder (runner preflight) → "Can\'t save to <folder>: <reason>"', () => {
    const raw = 'Save to: System folders are off limits. Nothing was sent to the model.';
    const f = resizeFailure(resize({ saveTo: 'folder', folder: '/Users/macmax/Library/LaunchAgents/r18-adv-probe' }, { status: 'error', error: raw }));
    expect(f.kind).toBe('folder');
    expect(f.text).toBe("Can't save to …/LaunchAgents/r18-adv-probe: the app may not write in system folders — choose another folder");
    expect(f.text).not.toMatch(/Nothing was sent|https?:/);
  });
  it('other failures never show the raw text in the sentence', () => {
    const f = resizeFailure(resize({}, { status: 'error', error: 'ECONNRESET socket hang up' }));
    expect(f.text).toBe('The last run failed — nothing was saved for it');
    expect(f.details).toBe('ECONNRESET socket hang up');
  });
  it('shortFolder keeps the last two parts of a long path', () => {
    expect(shortFolder('/Users/me/Pictures/Out')).toBe('~/Pictures/Out');
    expect(shortFolder('/Users/me/Library/CloudStorage/OneDrive/Trip/Out')).toBe('…/Trip/Out');
  });
});

describe('O8 / ADV-10 — a refused folder blocks the card in the toolbar quote as soon as it is checked', () => {
  const folder = '/Users/macmax/Library/LaunchAgents/r18-adv-probe';
  it('check-only refusal → modelBlocked (toolbar + runAll) → quoteRun lists it blocked, $0 priced (HEAD: runnable, priced)', () => {
    const node = resize({ fit: 'crop', saveTo: 'folder', folder, sources: '/Users/macmax/Pictures/a.png' });
    const key = resizeSaveKey(node.params);
    expect(key).toBe(`folder|${folder}|`);
    expect(modelBlocked(node)).toBe(false);
    noteSaveCheck('rs1', key, 'System folders are off limits');
    expect(saveRefusalFor(node)).toBe('System folders are off limits');
    expect(modelBlocked(node)).toBe(true);
    const q = quoteRun([node], [], { modelBlock: (n) => (modelBlocked(n) ? 'blocked' : undefined) });
    expect(q.blocked.map((b) => b.id)).toEqual(['rs1']);
    expect(q.runnable).toBe(0);
  });
  it('choosing another folder lifts the block (key changes); an OK check clears a stale run refusal', () => {
    const node = resize({ fit: 'crop', saveTo: 'folder', folder }, { status: 'error', error: 'Save to: System folders are off limits. Nothing was sent to the model.' });
    expect(modelBlocked(node)).toBe(true); // the last run's refusal still applies to the same folder
    const moved = { ...node, params: { ...node.params, folder: '/Users/macmax/Pictures/Out' } } as PipelineNode;
    noteSaveCheck('rs1', resizeSaveKey(moved.params), null);
    expect(modelBlocked(moved)).toBe(false);
  });
  it('project folder saves are never refused', () => {
    noteSaveCheck('rs1', '', 'x');
    expect(saveRefusalFor(resize({ saveTo: 'library' }))).toBeUndefined();
  });
});

describe('O10 / ADV-08 — the Stop result is drawn on the card', () => {
  it('"1 saved · Stopped after 1 of 3." → "Stopped after 1 of 3 — 1 saved. Run again to make the rest."', () => {
    expect(resizeRunNote({ status: 'done', error: '1 saved · Stopped after 1 of 3.' })).toMatchObject({ kind: 'stopped', text: 'Stopped after 1 of 3 — 1 saved. Run again to make the rest.' });
  });
  it('a partial batch names the plain reason', () => {
    const n = resizeRunNote({ status: 'done', error: '2 saved, 1 failed: c.png: Gemini error 500: INTERNAL' });
    expect(n?.kind).toBe('partial');
    expect(n?.text).toBe('2 saved, 1 failed — google had a server error — try again');
  });
  it('a failed run is not a note', () => { expect(resizeRunNote({ status: 'error', error: 'x' })).toBeNull(); });
});

describe('O10 / ADV-04 ADV-06 ADV-07 — crop vs extend at a glance; captions outside the area', () => {
  it('Extend 1:1 = new area "made by the model"; Fit keep-all 1:1 = flat bands; Fit cut = cut away', () => {
    const ext = plannedFrame({ fit: 'extend', ratio: '1:1', outputSize: '2K', model: NB3 }, SRC);
    const bands = plannedFrame({ fit: 'fit', ratio: '1:1', outputSize: '2K' }, SRC);
    const cut = plannedFrame({ fit: 'crop', ratio: '1:1', outputSize: '2K' }, SRC);
    expect(frameLegend(ext)?.kind).toBe('new');
    expect(frameLegend(ext)?.text).toMatch(/^\d+ % new — made by the model$/);
    expect(frameLegend(bands, { params: { fitColour: '#000000' } })?.text).toMatch(/^\d+ % black bands — nothing trimmed$/); // R19 FIX WORDS P3
    expect(frameLegend(cut)?.text).toMatch(/^\d+ % trimmed$/);
    // the old note words stay (r18-face pins them)
    expect(frameNote(ext)).toMatch(/% new, made by the model$/);
  });
  it('Extend at 1K on the same shape = "Nothing to make — it already fills the frame"', () => {
    const f = plannedFrame({ fit: 'extend', ratio: '16:9', outputSize: '1K', model: NB3 }, SRC);
    expect(f?.area).toBe('none');
    expect(frameLegend(f)?.text).toBe('Nothing to make — it already fills the frame');
  });
  it('Fit to the source\'s own shape says it only enlarges (ADV-06)', () => {
    const f = plannedFrame({ fit: 'crop', ratio: '16:9', outputSize: '2K' }, SRC);
    expect(frameLegend(f, { src: SRC })?.text).toBe('Same shape — nothing trimmed, only enlarged 1.5×');
  });
  it('facts short form fits the card (ADV-05): size + the decisive words, ≤ 34 characters', () => {
    const cases: [Record<string, unknown>, RegExp][] = [
      [{ fit: 'crop', ratio: '1:1', outputSize: '2K' }, /^2048 × 2048 · \d+ % trimmed$/],
      [{ fit: 'extend', ratio: '1:1', outputSize: '2K', model: NB3 }, /^\d+ × \d+ · \d+ % new$/],
      [{ fit: 'fit', ratio: '1:1', outputSize: '2K' }, /^2048 × 2048 · \d+ % bands$/],
      [{ fit: 'crop', ratio: '16:9', outputSize: '2K' }, /^2048 × 1152 · enlarged 1.5×$/],
      [{ fit: 'extend', ratio: '16:9', outputSize: '1K', model: NB3 }, /nothing to make$/],
    ];
    for (const [p, re] of cases) {
      const t = resizeFactsShort(p, SRC);
      expect(t).toMatch(re);
      expect(t.length).toBeLessThanOrEqual(34);
    }
  });
});

describe('MONEY wiring (P-UX-1/2/3) on the card', () => {
  it('a listed folder says its counted pictures, "Counting the folder…" until known (never "1 picture" for a folder of 6)', () => {
    const p = { fit: 'crop', ratio: '1:1', outputSize: '1K' };
    expect(resizeFacts(p, null, { listed: 1, counted: null })).toBe('Counting the folder… · 1:1 · 1K');
    expect(resizeFacts(p, null, { listed: 1, counted: 6 })).toBe('6 pictures in Source · 1:1 · 1K');
    expect(resizeFacts(p, null, { listed: 3 })).toBe('3 pictures listed in Source · 1:1 · 1K'); // r18-face pin kept
  });
  it('toolbar re-quotes on a folder count; chip + face use extendClaim (pixel-exact only with the mask)', () => {
    expect(read('components/workshop/flow/RunTargetButton.tsx')).toMatch(/useSyncExternalStore\(subscribeFolderCounts, folderCountsVersion/);
    expect(read('components/workshop/nodePanels/ModelChip.tsx')).toMatch(/resizePlan\.extendClaim\(/);
    expect(read('components/workshop/nodePanels/ResizeCardFace.tsx')).toMatch(/extendClaim\(node\.params/);
  });
});

describe('O9 / ADV-03 — Show in Explorer finds Resize results', () => {
  it('after the version row, the CARD row is tried (free Resize versions are listed there)', () => {
    expect(revealCandidates({ nodeId: 'n1', variantId: 'v1' }, { id: 'p1' })).toEqual(['/projects/p1/~canvas/n1/v1', '/projects/p1/~canvas/n1']);
  });
  it('no row → one honest sentence (never "Open the Explorer" while it is open)', () => {
    expect(revealMissText({ name: 'a.png', where: 'Library', library: true })).toBe('Not listed in the Explorer — kept in the project folder as a.png');
    expect(revealMissText({ name: 'a.png', where: '~/Pictures/Out' })).toBe('Saved outside the project — in ~/Pictures/Out as a.png (the Explorer lists project files only)');
  });
});

describe('source gates — the surfaces read the one sentence', () => {
  it('card face: resizeFailure + fix + Details, run note, legend under the picture, badge room, Show it here', () => {
    const face = read('components/workshop/nodePanels/ResizeCardFace.tsx');
    expect(face).toMatch(/resizeFailure\(node/);
    expect(face).toMatch(/data-resize-failure-fix/);
    expect(face).toMatch(/<RunNote node=\{node\} \/>/);
    expect(face).toMatch(/data-resize-face-legend/);
    expect(face).not.toMatch(/className=\{s\.planNote\}/);
    expect(face).toMatch(/s\.badgeRoom/);
    expect(face).toMatch(/showItHere\(file/);
    expect(face).toMatch(/resizeFactsShort\(/);
  });
  it('panel: no raw node.error, check-only folder flag, Save-to reason written out, free chip', () => {
    const panel = read('components/workshop/nodePanels/ResizePanel.tsx');
    expect(panel).not.toMatch(/data-resize-error>\{node\.error\}/);
    expect(panel).toMatch(/checkExpandTarget\(/);
    expect(panel).toMatch(/data-resize-saveto-why/);
    expect(panel).toMatch(/data-resize-free-chip/);
  });
  it('toolbar names the Resize sentence; Versions tab hides the generic cropper on Resize; pinned viewer never broken', () => {
    expect(read('components/workshop/flow/RunTargetButton.tsx')).toMatch(/resizeFailure\(rn/);
    expect(read('components/workshop/LayerSystem.tsx')).toMatch(/variant\.image && node\.type !== 'image-expand' &&/);
    expect(read('components/workshop/WorkshopOverview.tsx')).toMatch(/onError=\{\(\) => setBroken\(src\)\}/);
    expect(read('components/workshop/expand/ResizeVersionsHead.tsx')).not.toMatch(/Open the Explorer \(left side bar\)/);
  });
});
