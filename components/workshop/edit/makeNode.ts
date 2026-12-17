/**
 * W9 Edit tab — "Make a node": add the tool's node wired after this one (image out → image in) and carry the form
 * values (+ the painted mask for Edit a part). One engine, two doors: the node re-runs on every new upstream picture.
 */
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { PIPELINE_NODE_DEFS, portsCompatible } from '@/lib/pipeline/catalog';
import { nodeOutputs, typePorts } from '@/lib/pipeline/nodePorts';
import { MASK_PARAMS } from '@/lib/nb3/nodeOps';
import { pictureSize, saveMaskCanvas } from '@/lib/nb3/client';
import { EDIT_TOOL_BY_ID, filterToDef, makeNodeParams } from './editTools';
import { revealCards } from '../film/links/revealCards';
import { usableCanvasRect } from '../flow/useViewGlide';

export interface MadeNode { id: string; dropped: string[]; maskCarried: boolean }

/** Params set without a def entry: the hidden mask of nb3-edit and Camera Angle's panel-owned angle list. */
const ALWAYS = [MASK_PARAMS.url, MASK_PARAMS.size, MASK_PARAMS.for, 'angles'];

export async function spawnEditNode(
  node: PipelineNode,
  type: string,
  params: Record<string, unknown>,
  opts: { mask?: HTMLCanvasElement | null; picture?: string; variantId?: string } = {},
): Promise<MadeNode | { error: string }> {
  const store = usePipelineStore.getState();
  const def = PIPELINE_NODE_DEFS[type];
  if (!def) return { error: `The “${type}” node is not available in this build yet.` };
  const out = nodeOutputs(node).find((o) => portsCompatible(o.type, 'image'));
  const inPort = typePorts(type).inputs.find((i) => portsCompatible('image', i.type) && i.type === 'image')?.id ?? 'image';
  const id = out ? store.spawnLinkedNode({ type, newPortId: inPort, sourceId: node.id, sourcePortId: out.id, sourceSide: 'out' }) : null;
  if (!id) return { error: 'This node has no picture output to wire from.' };
  const { kept, dropped } = filterToDef(def, params, ALWAYS);
  for (const [k, v] of Object.entries(kept)) store.setParam(id, k, v);
  let maskCarried = false;
  if (opts.mask && opts.picture) {
    const saved = await saveMaskCanvas(opts.mask).catch(() => null);
    const d = await pictureSize(opts.picture).catch(() => null);
    if (saved && d) {
      store.setParam(id, MASK_PARAMS.url, saved.url);
      store.setParam(id, MASK_PARAMS.size, `${d.w}x${d.h}`);
      if (opts.variantId) store.setParam(id, MASK_PARAMS.for, opts.variantId);
      maskCarried = true;
    }
  }
  store.select(id);
  return { id, dropped, maskCarried };
}

/**
 * R15 SH-2 (D5): an Edit tab tool button = make the tool's node, wired from this card, with the tool's first mode,
 * selected with its inspector on Params (its own form + Run). Nothing runs and nothing is spent here. One undo step
 * (spawnLinkedNode + the mode param land within the store's undo group).
 */
export async function spawnToolNode(node: PipelineNode, toolId: string): Promise<MadeNode | { error: string }> {
  const tool = EDIT_TOOL_BY_ID[toolId];
  if (!tool) return { error: `There is no “${toolId}” edit tool.` };
  // R15 FIX ADV-07: always wire from the card whose Edit tab this is — read by ITS id from the store (never another
  // selected / picked card, never a stale copy).
  const source = usePipelineStore.getState().nodes.find((n) => n.id === node.id) ?? node;
  const made = await spawnEditNode(source, tool.id, makeNodeParams(tool, tool.modes[0], {}));
  if (!('error' in made)) {
    usePipelineStore.getState().openInspectorTab?.(made.id, 'params');
    revealMadeCard(source.id, made.id);
  }
  return made;
}

/** Screen px a made card keeps from the usable canvas edges before we move the view. */
const REVEAL_PAD = 16;
/** The new card renders one tick after the store write (setTimeout, not rAF: a hidden tab never fires rAF). */
const REVEAL_WAIT_MS = 60;

/** Pure: is `box` inside `view` with `pad` to spare? */
export function shownInside(box: { left: number; top: number; right: number; bottom: number }, view: { left: number; top: number; right: number; bottom: number }, pad = REVEAL_PAD): boolean {
  return box.left >= view.left + pad && box.top >= view.top + pad && box.right <= view.right - pad && box.bottom <= view.bottom - pad;
}

/**
 * R15 FIX ADV-06: the made card is brought on screen (outside the inspector and the film dock) with the existing
 * reveal helper (revealCards: the source too when both fit at a readable zoom, else the new card). A card that is
 * already in view leaves the view alone (no zoom jump on every make).
 */
export function revealMadeCard(sourceId: string, madeId: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.setTimeout(() => {
    const root = document.querySelector<HTMLElement>('[aria-roledescription="canvas"]');
    const el = root?.querySelector<HTMLElement>(`[data-node][data-node-id="${CSS.escape(madeId)}"]`);
    if (!root || !el) return;
    if (shownInside(el.getBoundingClientRect(), usableCanvasRect(root))) return;
    revealCards([sourceId, madeId], madeId);
  }, REVEAL_WAIT_MS);
}
