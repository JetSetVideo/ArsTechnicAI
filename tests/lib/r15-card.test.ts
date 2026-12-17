// R15 lane CARD — CR-1 (no card Run on Character / Sheet), CS-1 (model subtitle + versions badge), CH-1 chrome,
// PT-1 render wiring, A11 (face-card fit never cuts the face nor covers a neighbour), text ≥ 11 px.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GENERATE_MODELS } from '@/lib/pipeline/generatePlan';
import { cardModel, cardModelFor, cardSubtitle, versionsLabel } from '@/lib/pipeline/runState';
import { FACE_FIT_H, FACE_FIT_W, faceFitSize, faceNeedsFit, fitWithoutOverlap, nudgeNeighbours } from '@/lib/pipeline/cardFit';

const CARD = readFileSync('components/workshop/PipelineNodeCard.tsx', 'utf8');
const CSS = readFileSync('components/workshop/WorkshopFlow.module.css', 'utf8');

describe('CS-1 cardSubtitle — model name + status, never a price', () => {
  const nb2 = cardModelFor(GENERATE_MODELS.nb2.apiModel);
  const nb3 = cardModelFor(GENERATE_MODELS.nb3.apiModel);

  it('names the model (Sheet) or keeps the card subtitle (Character, no model)', () => {
    expect(cardSubtitle({ base: 'x', state: 'ready', model: nb2 }).text).toBe('Nano Banana 2');
    expect(cardSubtitle({ base: 'Character Bible — look, references, voice', state: 'idle' }).text).toBe('Character Bible — look, references, voice');
  });

  it('keeps the fallback wording (D6)', () => {
    const s = cardSubtitle({ base: 'x', state: 'done', model: nb2, answered: nb3 });
    expect(s.text).toBe('Nano Banana 3 (fallback)');
    expect(s.title).toContain('Nano Banana 3 (fallback — the card asks for Nano Banana 2)');
    expect(s.tone).toBe('fallback');
  });

  it('carries the status the removed Run button showed (D2)', () => {
    expect(cardSubtitle({ base: 'x', state: 'running', model: nb2, progress: 0.5 }).text).toBe('Running 50%… · Nano Banana 2');
    expect(cardSubtitle({ base: 'x', state: 'needs-setup', model: nb2, blocker: 'wire a Character' }).text).toBe('Set up first: wire a Character');
    expect(cardSubtitle({ base: 'x', state: 'failed:model', model: nb2 }).text).toBe('Model unavailable · Nano Banana 2');
    expect(cardSubtitle({ base: 'x', state: 'failed:other', model: nb2, error: 'boom' }).title).toContain('boom');
  });

  it('never shows a price', () => {
    for (const state of ['ready', 'done', 'running', 'needs-setup', 'failed:model', 'failed:other'] as const) {
      const s = cardSubtitle({ base: 'x', state, model: nb2 });
      expect(s.text + s.title).not.toMatch(/\$/);
    }
  });

  it('the Sheet names the model it really sends (params.model)', () => {
    expect(cardModel({ type: 'character-sheet-gen', params: {} })?.short).toBe('Nano Banana 2');
    expect(cardModel({ type: 'character-sheet-gen', params: { model: 'nb3' } })?.short).toBe('Nano Banana 3');
    expect(cardModel({ type: 'character-sheet-gen', params: { model: GENERATE_MODELS.nb3.apiModel } })?.short).toBe('Nano Banana 3');
  });

  it('versions badge has a visible meaning', () => {
    expect(versionsLabel(0)).toBe('No versions yet');
    expect(versionsLabel(1)).toBe('1 version');
    expect(versionsLabel(3)).toBe('3 versions');
  });
});

describe('A11 face-card fit', () => {
  const min = { w: 204, h: 140 };

  it('fits the face, not the hero picture: never narrower than the face needs', () => {
    expect(faceFitSize({ w: 198, h: 136 }, min)).toEqual({ w: FACE_FIT_W, h: FACE_FIT_H });
    expect(faceFitSize({ w: 400, h: 300 }, min)).toEqual({ w: 400, h: 300 });
    expect(faceNeedsFit({ w: 198, h: 136 })).toBe(true);
    expect(faceNeedsFit({ w: FACE_FIT_W, h: FACE_FIT_H })).toBe(false);
  });

  it('stops before a neighbour on the right (Style DNA beside the Character)', () => {
    const card = { x: 0, y: 0, w: 198, h: 136 };
    const styleDna = { x: 290, y: 0, w: 292, h: 200 };
    const r = fitWithoutOverlap(card, { w: FACE_FIT_W, h: FACE_FIT_H }, [styleDna], min);
    expect(r.x + r.w).toBeLessThanOrEqual(styleDna.x - 16);
    expect(r.h).toBe(FACE_FIT_H);
  });

  it('stops before a neighbour below', () => {
    const card = { x: 0, y: 0, w: 300, h: 150 };
    const below = { x: 0, y: 200, w: 292, h: 200 };
    const r = fitWithoutOverlap(card, { w: FACE_FIT_W, h: FACE_FIT_H }, [below], min);
    expect(r.y + r.h).toBeLessThanOrEqual(below.y - 16);
    expect(r.w).toBe(FACE_FIT_W);
  });

  it('keeps the current size when no fit avoids the neighbours', () => {
    const card = { x: 0, y: 0, w: 210, h: 150 };
    const right = { x: 215, y: 0, w: 100, h: 100 };
    const below = { x: 0, y: 155, w: 100, h: 100 };
    const diag = { x: 215, y: 155, w: 100, h: 100 };
    expect(fitWithoutOverlap(card, { w: 400, h: 400 }, [right, below, diag], { w: 260, h: 200 })).toEqual(card);
  });

  it('face fit nudges the card on the right (and what it then covers), never one already overlapped', () => {
    const card = { x: 400, y: 120, w: 198, h: 136 };
    const fitted = { x: 400, y: 120, w: FACE_FIT_W, h: FACE_FIT_H };
    const moves = nudgeNeighbours(card, fitted, [
      { id: 'dna', x: 640, y: 120, w: 292, h: 200 },
      { id: 'gen', x: 960, y: 120, w: 292, h: 200 },
      { id: 'far', x: 2000, y: 0, w: 100, h: 100 },
      { id: 'under', x: 410, y: 130, w: 50, h: 50 },
    ]);
    expect(moves).toEqual([{ id: 'dna', x: 400 + FACE_FIT_W + 16, y: 120 }, { id: 'gen', x: 400 + FACE_FIT_W + 16 + 292 + 16, y: 120 }]);
    const below = nudgeNeighbours(card, fitted, [{ id: 'sheet', x: 400, y: 300, w: 292, h: 200 }]);
    expect(below).toEqual([{ id: 'sheet', x: 400, y: 120 + FACE_FIT_H + 16 }]);
  });

  it('free space: the wanted size as is', () => {
    expect(fitWithoutOverlap({ x: 0, y: 0, w: 100, h: 100 }, { w: 320, h: 232 }, [{ x: 1000, y: 0, w: 10, h: 10 }], min))
      .toEqual({ x: 0, y: 0, w: 320, h: 232 });
  });
});

describe('card source gates (CR-1, CS-1, CH-1, PT-1)', () => {
  it('reads the registry flag, not a type list', () => {
    expect(CARD).toMatch(/cardRun === false/);
    expect(CARD).not.toMatch(/'character-profile'|'character-sheet-gen'/);
  });
  it('no footer (CardRunButton) on cards without a card Run; badge inside the preview', () => {
    expect(CARD).toMatch(/\{!picture && !noCardRun && \(/);
    expect(CARD).toMatch(/data-preview-badge/);
  });
  it('PT-1: unrolled only on collapsePorts cards, from hover / keyboard focus', () => {
    // R15.2 FIX CARD2: an open connector (now outside the card) also keeps the rows unrolled, so its row never jumps.
    expect(CARD).toMatch(/unrolled: collapse && \(hovered \|\| focusWithin \|\| connectorOpen\)/);
    // R15.2 E7: the slot text comes from the pure addSlotText(row, collapse) (one text, "+2 inputs").
    expect(CARD).toMatch(/addSlotText\(row, collapse\)/);
  });
  it('text ≥ 11 px on subtitles and badges', () => {
    expect(CSS).toMatch(/\.nodeSubtitle \{[^}]*font-size: 11px/);
    expect(CSS).toMatch(/\.previewBadge \{[^}]*font-size: 11px/);
    expect(CSS).toMatch(/\.variantBadge \{[^}]*font-size: 11px/);
  });
});
