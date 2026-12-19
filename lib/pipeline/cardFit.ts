// ─────────────────────────────────────────────────────────────────────────────
// R15 lane CARD — "Expand to fit content" for face cards + no-overlap rule. PURE.
//
// Blind judges (A11): ⤢ on a Character card fitted it to its hero picture's portrait ratio → a tall narrow card that
// cut off its own text ("Unnamed c…", "Not appr…") and grew over the Style DNA card beside it. Two rules:
//  1. A FACE card (registry `Card` face, no card Run) fits its face, not its picture: at least FACE_FIT_W wide and
//     FACE_FIT_H tall, so the face's name / chips / counts read in full.
//  2. A fit never grows the card over a neighbour: growth to the right / down stops a gap before the first card in
//     the way (never below the card's minimum). If even that would overlap, the card keeps its current size.
// ─────────────────────────────────────────────────────────────────────────────

export interface Rect { x: number; y: number; w: number; h: number }
export interface Size { w: number; h: number }

/** Width / height at which the Character Bible face shows its name, chips and the 2-column counts in full. */
export const FACE_FIT_W = 320;
export const FACE_FIT_H = 232;
/** Air kept between a fitted card and its neighbours (scene px). */
export const FIT_GAP = 16;

/** The size a face card fits to: the face's own floor, never below the card's minimum, never shrinking it. */
export function faceFitSize(current: Size, min: Size): Size {
  return {
    w: Math.max(FACE_FIT_W, min.w, Math.min(current.w, 480)),
    h: Math.max(FACE_FIT_H, min.h, Math.min(current.h, 420)),
  };
}

/** R17 GX-3 / L4 — the card size whose picture box has the picture's natural ratio. Implemented by GEO (pure, in
 * nodeSizing); re-exported here because the SPEC contract names it in cardFit. */
export { pictureFitSize, resizeKeepingPicture, type PictureLock } from './nodeSizing';
import { pictureFitSize } from './nodeSizing';

// ── R17 FIX M5 — the picture always gets the room (ADV-01, ADV-02, BRK-05, BRK-06) ──────────────────────────────

/** Bands (px) a fitted picture may keep: rounding only. */
export const PICTURE_BAND_TOLERANCE = 2;
/** A picture fit never makes the card taller than this share of the visible canvas (at the current zoom). */
export const VISIBLE_FIT_SHARE = 0.8;
/** Below this picture-box height (scene px) the first picture always refits the card, even a hand-sized one. */
export const FIRST_PICTURE_SLIVER = 96;

/** Widest empty band (px) around a picture drawn `contain` in `box` (0 = it fills the box). Pure. */
export function pictureBands(box: Size, natural: Size): number {
  if (!(box.w > 0 && box.h > 0 && natural.w > 0 && natural.h > 0)) return 0;
  const k = Math.min(box.w / natural.w, box.h / natural.h);
  return Math.max(box.w - natural.w * k, box.h - natural.h * k);
}

/**
 * ADV-02: the tallest card (scene px) a picture fit may make — `share` of the visible canvas height (screen px, the
 * canvas minus the film dock) at `zoom`. undefined when the canvas is not measured (vitest, hidden tab).
 */
export function visibleFitMaxH(canvasH: number, zoom: number, share = VISIBLE_FIT_SHARE): number | undefined {
  if (!(canvasH > 0) || !(zoom > 0)) return undefined;
  return Math.floor((canvasH * share) / zoom);
}

/**
 * ADV-01: should the first picture of a run refit the card? A sliver box always refits; otherwise the card refits when
 * the picture would show bands wider than PICTURE_BAND_TOLERANCE — unless the user sized the card by hand (their size
 * wins; the corner double-click is one gesture away).
 */
export function firstPictureFits(o: { box: Size; natural: Size; userSized: boolean }): boolean {
  if (o.box.h < FIRST_PICTURE_SLIVER) return true;
  if (o.userSized) return false;
  return pictureBands(o.box, o.natural) > PICTURE_BAND_TOLERANCE;
}

/** A card's size was set by a hand resize (not the default size, not a fit's). */
export const isUserSized = (n: { width?: number; height?: number; sizeBeforeFit?: FitMemory }): boolean =>
  (n.width !== undefined || n.height !== undefined) && !n.sizeBeforeFit;

/** BRK-05: the first-picture fit re-arms whenever the card loses its picture (⌘Z of a run, every version deleted). */
export type FirstPictureState = 'none' | 'waiting' | 'had';
export function nextFirstPictureState(prev: FirstPictureState, hasPicture: boolean): FirstPictureState {
  if (!hasPicture) return 'none';
  return prev === 'none' ? 'waiting' : prev;
}

/**
 * BRK-06: an inexact fit (1:8, 8:1, or a fit capped by the visible canvas) says so instead of claiming the fit.
 * 'picture' = bands ≤ 2 px; 'tall' / 'wide' = the picture is shown whole with bands at the sides / above and below.
 */
export type PictureFitKind = 'picture' | 'tall' | 'wide' | 'capped';
export function pictureFitKind(exact: boolean, natural: Size): PictureFitKind {
  if (exact) return 'picture';
  return natural.h >= natural.w ? 'tall' : 'wide';
}
export function pictureFitNote(kind: PictureFitKind): string {
  if (kind === 'tall') return 'Very tall picture: shown whole with bands at the sides (the card cannot get narrower or taller here).';
  if (kind === 'wide') return 'Very wide picture: shown whole with bands above and below (the card cannot get wider or shorter here).';
  if (kind === 'capped') return 'Picture shown whole with bands at the sides: the card stops at 80 % of the visible canvas. Zoom out, then double-click a corner to give it the full height.';
  return '';
}

/**
 * The size a picture fit writes (planned fit, settle frames, batch follow): `pictureFitSize` + two R17 FIX rules —
 *  • `max` = the visible-canvas cap (ADV-02); when the cap is what stops the fit, kind = 'capped' (said, never claimed);
 *  • an inexact fit never makes the card NARROWER than it is: a narrow card wraps its words and the picture loses the
 *    height it was meant to win (walk: 3:4 capped → 204 px card, 182 px bands). Width stays, height = what the cap gives.
 */
export function pictureFitTarget(opts: Parameters<typeof pictureFitSize>[0]): Size & { exact: boolean; kind: PictureFitKind } {
  const cap = opts.max?.h;
  const want = pictureFitSize(opts);
  if (cap !== undefined) {
    const free = pictureFitSize({ ...opts, max: { ...opts.max, h: undefined } });
    if (free.h > cap + 1) {
      // The cap is what stops the fit: keep the width (an exact but narrower card re-wraps its words and loses the
      // picture's height again) and take all the height the cap gives — the picture is whole, with side bands.
      const h = Math.max(want.h, Math.min(cap, free.h));
      return { w: Math.max(want.w, Math.round(opts.current.w)), h, exact: false, kind: free.exact ? 'capped' : pictureFitKind(false, opts.natural) };
    }
  }
  if (want.exact) return { w: want.w, h: want.h, exact: true, kind: 'picture' };
  return { w: Math.max(want.w, Math.round(opts.current.w)), h: want.h, exact: false, kind: pictureFitKind(false, opts.natural) };
}

/** Does the face card need a fit at all (the ⤢ button shows only then)? */
export function faceNeedsFit(current: Size): boolean {
  return current.w < FACE_FIT_W - 1 || current.h < FACE_FIT_H - 1;
}

/**
 * A face card that NEEDS its full face size (A11: a clamped fit still cut "Unnamed c…") takes it and nudges the cards in
 * the way: a card to the right of the original card moves right, any other moves down, just past the fitted card + gap.
 * Moved cards push the cards they now cover the same way (cascade). Cards the original card already overlapped stay.
 * Returns the moves only (id → new top-left); empty when nothing is in the way.
 */
export function nudgeNeighbours(
  card: Rect, fitted: Rect, others: readonly (Rect & { id: string })[], gap = FIT_GAP,
): { id: string; x: number; y: number }[] {
  const pos = new Map<string, Rect & { id: string }>();
  others.forEach((o) => pos.set(o.id, { ...o }));
  const fixed = new Set(others.filter((o) => hits(card, o)).map((o) => o.id));
  const moved = new Map<string, { x: number; y: number }>();
  const pushers: Rect[] = [fitted];
  for (let pass = 0; pass < 12 && pushers.length; pass += 1) {
    const by = pushers.shift()!;
    for (const o of pos.values()) {
      if (fixed.has(o.id) || o === by) continue;
      if (!hits({ x: by.x - gap, y: by.y - gap, w: by.w + gap * 2, h: by.h + gap * 2 }, o)) continue;
      const right = o.x >= card.x + card.w - 1;
      if (right) o.x = by.x + by.w + gap; else o.y = by.y + by.h + gap;
      moved.set(o.id, { x: o.x, y: o.y });
      pushers.push(o);
    }
  }
  return [...moved].map(([id, p]) => ({ id, ...p }));
}

const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Grow (or shrink) `card` toward `want` from its top-left corner without covering any of `others`. Cards the card
 * ALREADY overlaps are ignored (not ours to fix here). Returns the rect to apply — `card` itself when no size fits.
 */
export function fitWithoutOverlap(card: Rect, want: Size, others: readonly Rect[], min: Size, gap = FIT_GAP): Rect {
  // A neighbour already closer than `gap` keeps its present distance (a fit never makes the card smaller for it).
  const blockers = others.filter((o) => !hits(card, o)).map((o) => {
    const dist = Math.max(o.x - (card.x + card.w), card.x - (o.x + o.w), o.y - (card.y + card.h), card.y - (o.y + o.h), 0);
    return { ...o, g: Math.min(gap, dist) };
  });
  const near = (r: Rect, o: Rect & { g: number }) => hits(r, { x: o.x - o.g, y: o.y - o.g, w: o.w + o.g * 2, h: o.h + o.g * 2 });
  let w = Math.max(min.w, want.w);
  let h = Math.max(min.h, want.h);
  for (let pass = 0; pass < 4; pass += 1) {
    const grown = { x: card.x, y: card.y, w, h };
    const inWay = blockers.filter((o) => near(grown, o));
    if (!inWay.length) return grown;
    for (const o of inWay) {
      const maxW = o.x - o.g - card.x; // stop before a card on the right
      const maxH = o.y - o.g - card.y; // stop before a card below
      const rightOk = maxW >= min.w && o.x >= card.x + Math.min(card.w, w) - 1;
      const downOk = maxH >= min.h && o.y >= card.y + Math.min(card.h, h) - 1;
      // Cut the side that loses the least area.
      if (rightOk && downOk) {
        if ((w - maxW) * h <= (h - maxH) * w) w = Math.min(w, maxW); else h = Math.min(h, maxH);
      } else if (rightOk) w = Math.min(w, maxW);
      else if (downOk) h = Math.min(h, maxH);
      else return card;
    }
  }
  const last = { x: card.x, y: card.y, w, h };
  return blockers.some((o) => near(last, o)) ? card : last;
}

// ── R15.2 SP-2: the card icon IS the fit toggle (fit ⇄ back to the user's own size) ──────────────────────────────
// State lives on the node: `sizeBeforeFit` = the free size the card had before the last fit (width/height undefined =
// the default size). Set by a fit, cleared by any manual resize, restored by the second press. Each press = one undo
// step with its own History label.

/** What the header icon says and does. */
export interface FitToggleView {
  pressed: boolean;
  /** aria-label (short). */
  label: string;
  /** Hover title (the label + the mouse alternative, or the reason it is off). */
  title: string;
  disabled: boolean;
}

/**
 * R15.2 FIX F5 — the icon state is MEASURED, never assumed:
 *  • fitted (the card is at a size its last fit gave it, and going back would change something) → "Back to your size";
 *  • free + a fit WOULD change the size (`canFit`, measured by the card from the planned fit) → "Fit card to its content";
 *  • free + a fit would change nothing → disabled, the reason in BOTH the tooltip and the accessible name.
 * `overflow` is the R15.2 name of `canFit` (kept for old callers). No key shortcut is named (F / N / / are the Film's).
 */
export function fitToggleView(state: { fitted: boolean; canFit?: boolean; overflow?: boolean }): FitToggleView {
  const canFit = state.canFit ?? state.overflow ?? false;
  if (state.fitted) {
    return { pressed: true, label: 'Back to your size', title: 'Back to your size — the size the card had before it was fitted', disabled: false };
  }
  if (canFit) {
    return { pressed: false, label: 'Fit card to its content', title: 'Fit card to its content (or double-click a corner)', disabled: false };
  }
  return { pressed: false, label: 'Already fits its content', title: 'Already fits its content', disabled: true };
}

/** A neighbour a fit nudged: where it was (raw x/y, undefined = lane-placed) and where the fit put it. */
export interface FitMove { id: string; from: { x?: number; y?: number }; to: { x: number; y: number } }
/** What a fitted card remembers (`node.sizeBeforeFit`): its free size + the cards its fit pushed away. */
export interface FitMemory { width?: number; height?: number; moved?: FitMove[] }

/** Would a planned fit change anything? (≥ 1 px on either side, or a neighbour to move.) */
export function fitChangesSomething(current: Size, planned: Size, moves: readonly unknown[] = []): boolean {
  return Math.abs(planned.w - current.w) >= 1 || Math.abs(planned.h - current.h) >= 1 || moves.length > 0;
}

type SizedNode = { width?: number; height?: number; x?: number; y?: number; sizeBeforeFit?: FitMemory };

/**
 * Is this card at the size its last fit gave it — MEASURED: a memory exists AND pressing "Back" would change
 * something (the remembered size differs from the present one, or a nudged neighbour is still where the fit put it).
 * `sizeOf` resolves undefined width/height to the drawn default (the card passes `nodeSize`); without it the raw
 * fields are compared.
 */
export function isCardFitted(
  node: SizedNode | undefined,
  sizeOf?: (n: { width?: number; height?: number }) => Size,
  posOf?: (id: string) => { x?: number; y?: number } | undefined,
): boolean {
  const mem = node?.sizeBeforeFit;
  if (!node || !mem) return false;
  if (movesStillInPlace(mem, posOf).length > 0) return true;
  if (sizeOf) {
    const now = sizeOf(node);
    const back = sizeOf({ ...node, width: mem.width, height: mem.height });
    return Math.abs(now.w - back.w) >= 1 || Math.abs(now.h - back.h) >= 1;
  }
  return mem.width !== node.width || mem.height !== node.height;
}

/** The nudged neighbours that still sit where the fit put them (the user did not move them since). */
function movesStillInPlace(mem: FitMemory, posOf?: (id: string) => { x?: number; y?: number } | undefined): FitMove[] {
  if (!mem.moved?.length || !posOf) return [];
  return mem.moved.filter((m) => {
    const at = posOf(m.id);
    return !!at && at.x === m.to.x && at.y === m.to.y;
  });
}

type FitNode = { id: string; x?: number; y?: number; width?: number; height?: number; sizeBeforeFit?: FitMemory };
type FitStore = {
  getState: () => { nodes: FitNode[]; labelLastEdit: (label: string) => void };
  setState: (partial: { nodes: FitNode[] }) => void;
};

/** The store is passed in by the card (keeps this module free of the store import for pure tests); see `bindFitStore`. */
let fitStore: FitStore | null = null;
let nameOf: (id: string) => string = () => 'the card';

/** The workshop binds the pipeline store + the name reader once (PipelineNodeCard does it at module load). */
export function bindFitStore(store: FitStore, names: (id: string) => string): void {
  fitStore = store;
  nameOf = names;
}

/** The History label of a fit: "Fitted Generate to its picture" / "… as close as it goes (very tall picture)". */
export function fitLabel(name: string, what: 'content' | PictureFitKind = 'content'): string {
  if (what === 'tall' || what === 'wide') return `Fitted ${name} as close as it goes (very ${what} picture)`;
  if (what === 'capped') return `Fitted ${name} to the visible canvas (picture shown whole)`;
  return `Fitted ${name} to its ${what}`;
}

/**
 * After a fit's own size writes (same tick / same 160 ms undo group): remember the free size the card had BEFORE the
 * fit (`before`; a re-fit of a fitted card keeps the first one) and the neighbours the fit nudged (`moved`, F5: "Back to
 * your size" returns them too), and name the undo step "Fitted <name> to its content".
 */
export function markFitted(
  nodeId: string, before: { width?: number; height?: number }, moved: FitMove[] = [], what: 'content' | PictureFitKind = 'content',
): void {
  if (!fitStore) return;
  const { nodes } = fitStore.getState();
  let changed = false;
  const next = nodes.map((n) => {
    if (n.id !== nodeId) return n;
    if (n.sizeBeforeFit) {
      if (!moved.length) return n;
      const known = new Set((n.sizeBeforeFit.moved ?? []).map((m) => m.id));
      const add = moved.filter((m) => !known.has(m.id));
      // A card nudged again keeps its FIRST position; its new spot replaces the old "to".
      const kept = (n.sizeBeforeFit.moved ?? []).map((m) => {
        const again = moved.find((x) => x.id === m.id);
        return again ? { ...m, to: again.to } : m;
      });
      changed = true;
      return { ...n, sizeBeforeFit: { ...n.sizeBeforeFit, moved: [...kept, ...add] } };
    }
    changed = true;
    const mem: FitMemory = { width: before.width, height: before.height };
    if (moved.length) mem.moved = moved.map((m) => ({ id: m.id, from: { ...m.from }, to: { ...m.to } }));
    return { ...n, sizeBeforeFit: mem };
  });
  if (changed) fitStore.setState({ nodes: next });
  fitStore.getState().labelLastEdit(fitLabel(nameOf(nodeId), what));
}

/** Re-apply the fit label after a late (next-frame) fit write in the same undo group. */
export function relabelFit(nodeId: string, what: 'content' | PictureFitKind = 'content'): void {
  fitStore?.getState().labelLastEdit(fitLabel(nameOf(nodeId), what));
}

/** A manual resize ends the fitted state (call right after the resize's own write: same undo step). */
export function clearFitMemory(nodeId: string): void {
  if (!fitStore) return;
  const { nodes } = fitStore.getState();
  if (!nodes.some((n) => n.id === nodeId && n.sizeBeforeFit)) return;
  fitStore.setState({ nodes: nodes.map((n) => (n.id === nodeId && n.sizeBeforeFit ? { ...n, sizeBeforeFit: undefined } : n)) });
}

/**
 * The icon press. Fitted → back to the remembered size AND the nudged neighbours that still sit where the fit put them
 * go back too (ONE store write, "Back to your size for <name>") and returns 'back'. Free → asks the card to fit
 * (`ars:fit-node-content`, handled synchronously by the card, which writes only when the fit changes something and then
 * calls `markFitted`) and returns 'fit'. 'none' when the card is unknown.
 */
export function toggleCardFit(nodeId: string): 'back' | 'fit' | 'none' {
  if (!fitStore) return 'none';
  const { nodes } = fitStore.getState();
  const node = nodes.find((n) => n.id === nodeId);
  if (!node) return 'none';
  const byId = new Map(nodes.map((n) => [n.id, n]));
  if (node.sizeBeforeFit && isCardFitted(node, undefined, (id) => byId.get(id))) {
    const back = node.sizeBeforeFit;
    const returning = new Map(movesStillInPlace(back, (id) => byId.get(id)).map((m) => [m.id, m.from]));
    fitStore.setState({
      nodes: nodes.map((n) => {
        if (n.id === nodeId) return { ...n, width: back.width, height: back.height, sizeBeforeFit: undefined };
        const from = returning.get(n.id);
        return from ? { ...n, x: from.x, y: from.y } : n;
      }),
    });
    fitStore.getState().labelLastEdit(`Back to your size for ${nameOf(nodeId)}`);
    return 'back';
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ars:fit-node-content', { detail: { nodeId } }));
  }
  return 'fit';
}
