// R13 lane WIRING: after "Make a film" / F the Film card (and its sources) must be on screen, so Play is one click
// away (F-09). FX-WIRE DF7 / FT-J2: the view never shrinks below READABLE_ZOOM to fit everything — when the cards
// cannot all fit at that zoom it pans to the focus card (the Film) instead, and the sources may go partly off-screen.
import { usePipelineStore } from '@/stores/pipelineStore';
import { usableCanvasRect } from '../../flow/useViewGlide';
import { focusCard } from '../../flow/canvasAnnouncer';

/** Screen px kept free around the revealed cards. */
const PAD = 32;
/** Cards render one tick after the store write. setTimeout, not rAF: a hidden tab never fires rAF. */
const RENDER_WAIT_MS = 60;
/** Lowest zoom a reveal lands on: the Film face (11 px text, 24 px targets) stays legible (DF7). */
export const READABLE_ZOOM = 0.9;

interface Rect { left: number; top: number; right: number; bottom: number }

/**
 * Pure: the viewport that shows `box` (screen px) inside `view`, or null when it is already shown at a readable zoom.
 * Zoom = the user's zoom (never below READABLE_ZOOM), lowered to fit the box but never below READABLE_ZOOM; when the
 * box cannot fit at READABLE_ZOOM, `focus` (the Film card) is centred instead of the whole box.
 */
export function revealViewport(
  viewport: { x: number; y: number; zoom: number }, canvas: { left: number; top: number }, view: Rect, box: Rect, focus: Rect | null,
): { x: number; y: number; zoom: number } | null {
  const inside = box.left >= view.left + PAD && box.right <= view.right - PAD && box.top >= view.top + PAD && box.bottom <= view.bottom - PAD;
  if (inside && viewport.zoom >= READABLE_ZOOM) return null;
  const roomW = view.right - view.left - PAD * 2;
  const roomH = view.bottom - view.top - PAD * 2;
  const fit = viewport.zoom * Math.min(roomW / (box.right - box.left), roomH / (box.bottom - box.top));
  const zoom = Math.max(READABLE_ZOOM, Math.min(Math.max(viewport.zoom, READABLE_ZOOM), fit));
  const target = fit < READABLE_ZOOM && focus ? focus : box;
  const cx = ((target.left + target.right) / 2 - canvas.left - viewport.x) / viewport.zoom;
  const cy = ((target.top + target.bottom) / 2 - canvas.top - viewport.y) / viewport.zoom;
  const tx = (view.left + view.right) / 2 - canvas.left;
  const ty = (view.top + view.bottom) / 2 - canvas.top;
  return { x: tx - cx * zoom, y: ty - cy * zoom, zoom };
}

/** Bring `ids` into the visible canvas (see revealViewport); focus `focusId` (its title / port) afterwards. */
export function revealCards(ids: string[], focusId?: string): void {
  window.setTimeout(() => {
    const root = document.querySelector<HTMLElement>('[aria-roledescription="canvas"]');
    if (!root) return;
    const rectOf = (id: string) => root.querySelector<HTMLElement>(`[data-node][data-node-id="${CSS.escape(id)}"]`)?.getBoundingClientRect();
    const rects = ids.map(rectOf).filter((r): r is DOMRect => !!r && r.width > 0);
    if (rects.length === 0) return;
    const box = {
      left: Math.min(...rects.map((r) => r.left)), top: Math.min(...rects.map((r) => r.top)),
      right: Math.max(...rects.map((r) => r.right)), bottom: Math.max(...rects.map((r) => r.bottom)),
    };
    const focus = (focusId && rectOf(focusId)) || null;
    const { viewport, setViewport } = usePipelineStore.getState();
    const next = revealViewport(viewport, root.getBoundingClientRect(), usableCanvasRect(root), box, focus);
    if (next) setViewport(next);
    if (focusId) focusCard(root, focusId);
  }, RENDER_WAIT_MS);
}
