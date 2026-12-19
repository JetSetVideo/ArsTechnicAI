// ─────────────────────────────────────────────────────────────────────────────
// R19 CATALOG (P2) — saved wires out of the three cards whose output became honest.
//
// Until 360eed5 three cards claimed what they never made: Animate Image sent a still on a `video` port, Music and
// SFX & Ambience sent a text brief on an `audio` port. The catalog now says the truth (picture / text). Port IDS
// did not change ('video', 'audio'), so a saved wire still finds its end; only its TYPE is re-checked, with the
// same rule the store uses when a param retypes a card (W10 core `reconcileNodeEdges` / `edgeFit`):
//   • a wire that still fits (Animate → Film media takes a picture; Music brief → a Prompt / Script input takes
//     text) is KEPT and its frozen `edge.type` refreshed — wire type is not part of any fingerprint, so no card
//     goes stale and nothing re-pays;
//   • a wire that no longer fits (Animate → Stabilize · Video, Music → Mix · Music) is REMOVED and announced
//     ("2 links removed" + which ones). Every possible target of those wires is a free card (Mix, Stabilize,
//     Interpolate, Transcode, Publish… — tests/lib/r19-catalog.test.ts proves it), so a removed wire never makes a
//     paid card re-run.
// Without this pass nothing breaks on load either: the old wire stays until the first retype/wire edit on either
// card, which drops it with the store's own toast + one undo step (W10 rule). Running it in `loadedGraph` makes that
// visible at once instead of on an unrelated edit. Pure: no store, no toast.
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { droppedLinksMessage, edgeFit, findPort, type PortNode } from '@/lib/pipeline/nodePorts';

/** Card types whose output TYPE changed in R19 (port ids unchanged). */
export const HONEST_OUTPUT_TYPES: readonly string[] = ['image-to-video', 'music-gen', 'sfx-gen'];

export interface HonestOutputsResult {
  /** Same array back when nothing changed. */
  edges: PipelineEdge[];
  dropped: PipelineEdge[];
  retyped: number;
  /** Toast text when wires were removed (title + plain detail naming each one), else null. */
  notice: { title: string; detail: string } | null;
}

const cardTitle = (n: PipelineNode | undefined): string => n?.title || (n && PIPELINE_NODE_DEFS[n.type]?.title) || 'a card';

/** Re-check every wire leaving an Animate Image / Music / SFX card (pure, idempotent). */
export function reconcileHonestOutputs(nodes: readonly PipelineNode[], edges: readonly PipelineEdge[]): HonestOutputsResult {
  const byId = new Map<string, PipelineNode>(nodes.map((n) => [n.id, n]));
  const portNodes = byId as unknown as ReadonlyMap<string, PortNode>;
  const dropped: PipelineEdge[] = [];
  const next: PipelineEdge[] = [];
  let retyped = 0;
  for (const edge of edges) {
    const src = byId.get(edge.from);
    if (!src || !HONEST_OUTPUT_TYPES.includes(src.type)) { next.push(edge); continue; }
    const fit = edgeFit(edge, portNodes);
    if (!fit.ok) {
      // A missing node/port is not ours to judge (other passes own dangling wires): keep it as it was.
      if (fit.reason === 'type') { dropped.push(edge); continue; }
      next.push(edge);
      continue;
    }
    if (fit.type !== edge.type) { next.push({ ...edge, type: fit.type }); retyped += 1; } else next.push(edge);
  }
  if (!dropped.length && !retyped) return { edges: edges as PipelineEdge[], dropped, retyped, notice: null };
  const notice = dropped.length
    ? {
      title: droppedLinksMessage(dropped.length),
      detail: `${dropped.map((e) => {
        const to = byId.get(e.to);
        const port = to ? findPort(to, e.toPort, 'in')?.label : undefined;
        return `${cardTitle(byId.get(e.from))} → ${cardTitle(to)}${port ? ` · ${port}` : ''}`;
      }).join('; ')}. Animate Image makes a still picture and Music / SFX write a text brief — none of them makes video or audio, so these links could not carry anything.`,
    }
    : null;
  return { edges: next, dropped, retyped, notice };
}
