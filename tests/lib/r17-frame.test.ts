// R17 lane FRAME — L1 call site, L3 fold icon on every card, L4 corner fit to the picture + hand resize keeps it whole.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { usePipelineStore } from '@/stores/pipelineStore';
import { bindFitStore, markFitted, pictureFitSize, relabelFit, resizeKeepingPicture } from '@/lib/pipeline/cardFit';
import { cardName } from '@/lib/pipeline/nodeDisplay';
import { foldIconText } from '@/components/workshop/PipelineNodeCard';

const CARD = readFileSync(join(process.cwd(), 'components/workshop/PipelineNodeCard.tsx'), 'utf8');
const STORE = readFileSync(join(process.cwd(), 'stores/pipelineStore.ts'), 'utf8');
const CSS = readFileSync(join(process.cwd(), 'components/workshop/WorkshopFlow.module.css'), 'utf8');

describe('L4 · corner double-click fits the picture (user card: 384 wide, v2 1344×756)', () => {
  // Chrome measured on the R16 card: header ≈ 50 + face band ≈ 86 + margins 8 → ≈ 144 high, 8 wide.
  const chrome = { chromeW: 8, chromeH: 144 };
  it('keeps the width and gives the picture box the exact 16:9 ratio (± 1 px)', () => {
    const r = pictureFitSize({ natural: { w: 1344, h: 756 }, ...chrome, current: { w: 384, h: 375 }, min: { w: 220, h: 120 } });
    expect(r.w).toBe(384);
    const box = { w: r.w - chrome.chromeW, h: r.h - chrome.chromeH };
    expect(Math.abs(box.h - box.w * 756 / 1344)).toBeLessThanOrEqual(1);
  });
  it('a portrait (9:16) solves from the max height when the width would make it too tall', () => {
    const r = pictureFitSize({ natural: { w: 768, h: 1365 }, ...chrome, current: { w: 600, h: 300 }, min: { w: 220, h: 120 } });
    expect(r.h).toBeLessThanOrEqual(820);
    expect(Math.abs((r.h - chrome.chromeH) - (r.w - chrome.chromeW) * 1365 / 768)).toBeLessThanOrEqual(1.5);
  });
  it('the 3-px default card (292 × 200) grows to show the picture whole', () => {
    const r = pictureFitSize({ natural: { w: 1344, h: 768 }, chromeW: 8, chromeH: 197, current: { w: 292, h: 200 }, min: { w: 220, h: 120 } });
    expect(r.h - 197).toBeGreaterThan(150);
  });
});

describe('L4 · hand resize keeps the picture whole', () => {
  it('a corner drag keeps the box ratio; an edge drag stays free', () => {
    const lock = { natural: { w: 1344, h: 756 }, chromeW: 8, chromeH: 144 };
    const r = resizeKeepingPicture({ x: 0, y: 0, w: 384, h: 344 }, 'se', 150, 10, { w: 220, h: 120 }, lock);
    expect(Math.abs((r.h - 144) - (r.w - 8) * 756 / 1344)).toBeLessThanOrEqual(1);
    const e = resizeKeepingPicture({ x: 0, y: 0, w: 384, h: 344 }, 'e', 150, 10, { w: 220, h: 120 }, lock);
    expect(e.h).toBe(344);
  });
  it('the card measures the lock at press and passes it to resizeKeepingPicture (⇧ = free)', () => {
    expect(CARD).toMatch(/const lock = handle\.length === 2 \? pictureLock\(\) : null;/);
    expect(CARD).toMatch(/r\.lock && !e\.shiftKey\s+\? resizeKeepingPicture\(r\.orig, r\.handle, dx, dy, minNodeSize\(node\), r\.lock\)/);
    // chrome measured in layout px (offset sizes ignore the canvas zoom), from the face picture for Generate
    expect(CARD).toMatch(/chromeW: root\.offsetWidth - img\.offsetWidth, chromeH: root\.offsetHeight - img\.offsetHeight/);
    expect(CARD).toMatch(/img\[data-gen-face-picture\]/);
  });
  it('the first picture of a run refits a sliver preview (before J03: 3 px) — once, never on load', () => {
    // R17 FIX M5: the sliver constant moved to cardFit (FIRST_PICTURE_SLIVER = 96, pure `firstPictureFits`, which also
    // refits on bands > 2 px — ADV-01) and the state is cardFit's FirstPictureState (re-armed on picture loss, BRK-05).
    expect(CARD).toMatch(/firstPictureFits\(\{ box:/);
    expect(CARD).toMatch(/useRef<FirstPictureState>\(active\?\.image \? 'had' : 'none'\)/);
  });
});

describe('L4 · fit labels', () => {
  const S = () => usePipelineStore.getState();
  const settle = () => vi.advanceTimersByTime(1000);
  beforeEach(() => {
    vi.useFakeTimers(); S().clearAll(); settle();
    bindFitStore(usePipelineStore as never, (id) => cardName(S().nodes.find((n) => n.id === id)!));
  });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); });
  it('a picture fit = ONE step "Fitted Generate to its picture" (the late settle keeps the label)', () => {
    const id = S().addNode('generate', { at: { x: 0, y: 0 } })!.id;
    settle();
    const depth = S().undoDepth;
    S().setNodeRect(id, { width: 384, height: 360 });
    markFitted(id, { width: undefined, height: undefined }, [], 'picture');
    S().setNodeRect(id, { width: 384, height: 362 });
    relabelFit(id, 'picture');
    settle();
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().undoLabel).toBe('Fitted Generate to its picture');
  });
});

describe('L3 · fold icon on every card', () => {
  const S = () => usePipelineStore.getState();
  const settle = () => vi.advanceTimersByTime(1000);
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); });
  it('labels say what a press does', () => {
    expect(foldIconText('Generate', false).label).toBe('Fold Generate to its header');
    expect(foldIconText('Generate', true).label).toBe('Unfold Generate');
  });
  it('fold / unfold keeps the open size', () => {
    const id = S().addNode('import', { at: { x: 0, y: 0 } })!.id;
    S().setNodeRect(id, { width: 333, height: 277 });
    settle();
    S().toggleCardFold(id); settle();
    expect(S().nodes.find((n) => n.id === id)!.cardFolded).toBe(true);
    S().toggleCardFold(id); settle();
    const n = S().nodes.find((x) => x.id === id)!;
    expect([n.cardFolded, n.width, n.height]).toEqual([undefined, 333, 277]);
  });
  // Needs FRAME proposal P1 (store `nodeEdited` compares `cardFolded`); runs as soon as the parent lands it.
  it.skipIf(!STORE.includes('before.cardFolded !== after.cardFolded'))('fold / unfold = one labelled undo step each', () => {
    const id = S().addNode('import', { at: { x: 0, y: 0 } })!.id;
    S().setNodeRect(id, { width: 333, height: 277 });
    settle();
    const depth = S().undoDepth;
    S().toggleCardFold(id); settle();
    expect(S().nodes.find((n) => n.id === id)!.cardFolded).toBe(true);
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().undoLabel).toMatch(/^Folded /);
    S().toggleCardFold(id); settle();
    const n = S().nodes.find((x) => x.id === id)!;
    expect([n.cardFolded, n.width, n.height]).toEqual([undefined, 333, 277]);
    expect(S().undoLabel).toMatch(/^Unfolded /);
  });
  it('folded render: no preview / footer / handles / per-port rows; one socket per side', () => {
    expect(CARD).toMatch(/\{!cardFolded && <div className=\{styles\.nodePreview\}>/);
    expect(CARD).toMatch(/!folded && !cardFolded && RESIZE_HANDLES\.map/);
    expect(CARD).toMatch(/\{!cardFolded && inRows\.map/);
    expect(CARD).toMatch(/\{!cardFolded && ports\.outputs\.map/);
    expect(CARD).toMatch(/data-folded-socket="in"[\s\S]{0,120}data-port-id=\{ADD_SLOT_PORT_ID\}/);
    expect(CARD).toMatch(/data-folded-socket="out"/);
    expect(CSS).toMatch(/\.foldIconBtn\[aria-expanded='false'\]/);
    expect(CSS).not.toMatch(/\.fitIconBtn/);
  });
});

describe('L1 · the card subtitle passes `pending`, never a price', () => {
  it('no price argument, no formatUsd on the card', () => {
    expect(CARD).not.toMatch(/price:\s*usd/);
    expect(CARD).not.toMatch(/formatUsd/);
    expect(CARD).toMatch(/\?\.runs \?\? 0\) > 0 : undefined\)/);
    expect(CARD).toMatch(/^\s+pending,$/m);
  });
});
