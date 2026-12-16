// R13 FX-WIRE DF7 (RC-J5, FT-J8): a Film card added from Add node lands in free space at its REAL size (560 px wide)
// and clear of group plates (headers included). The generic toolbar path sizes every card NODE_W × NODE_H and only
// avoids cards, so a Film covered the "Imported files" plate or another Film. With a wire pending, the generic path
// (linked card at the wire end) still runs.
import { usePipelineStore } from '@/stores/pipelineStore';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import { newNodeSpot, type Box } from '@/lib/pipeline/placement';
import { FILM_TYPE } from '@/lib/film/model';
import { usableCanvasRect } from '../../flow/useViewGlide';
import { announce } from '../../flow/canvasAnnouncer';
import { revealCards } from './revealCards';

/** Screen px kept free inside the visible canvas edge (same as the generic path). */
const VIEW_PAD = 24;

/** Drawn size of a fresh card of this type (defaultWidth honoured), in scene px. */
export function freshCardSize(type: string): { w: number; h: number } {
  const size = nodeSize({ type, inLane: false, width: PIPELINE_NODE_DEFS[type]?.defaultWidth });
  return { w: size.w, h: size.h };
}

/**
 * Add a Film card at a free, visible spot. Returns false (caller falls back to the generic add) when a wire is
 * pending or held by the link wheel, or the canvas is not mounted.
 */
export function addFilmCardHere(): boolean {
  const store = usePipelineStore.getState();
  if (store.pendingEdge || document.querySelector('[data-pending-wire]')) return false;
  const root = document.querySelector<HTMLElement>('[aria-roledescription="canvas"]');
  if (!root) return false;
  const bounds = root.getBoundingClientRect();
  const vp = store.viewport;
  const toScene = (r: DOMRect): Box => ({
    x: (r.left - bounds.left - vp.x) / vp.zoom, y: (r.top - bounds.top - vp.y) / vp.zoom, w: r.width / vp.zoom, h: r.height / vp.zoom,
  });
  const cards = [...root.querySelectorAll<HTMLElement>('[data-node][data-node-id]')];
  const plates = [...root.querySelectorAll<HTMLElement>('[data-cluster-id]')].flatMap((plate) => {
    const header = plate.querySelector<HTMLElement>('[data-group-header]');
    return [plate, ...(header ? [header] : [])];
  });
  const taken = [...cards, ...plates].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0).map(toScene);
  const anchorEl = store.selectedId ? cards.find((el) => el.dataset.nodeId === store.selectedId) : undefined;
  const u = usableCanvasRect(root, true);
  const view: Box = {
    x: (u.left - bounds.left + VIEW_PAD - vp.x) / vp.zoom, y: (u.top - bounds.top + VIEW_PAD - vp.y) / vp.zoom,
    w: Math.max(1, (u.right - u.left - VIEW_PAD * 2) / vp.zoom), h: Math.max(1, (u.bottom - u.top - VIEW_PAD * 2) / vp.zoom),
  };
  const at = newNodeSpot({ taken, size: freshCardSize(FILM_TYPE), view, anchor: anchorEl ? toScene(anchorEl.getBoundingClientRect()) : null });
  const film = store.addNode(FILM_TYPE, { at });
  if (!film) return false;
  revealCards([film.id], film.id);
  announce('Added Film card');
  return true;
}
