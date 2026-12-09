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
import { filterToDef } from './editTools';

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
