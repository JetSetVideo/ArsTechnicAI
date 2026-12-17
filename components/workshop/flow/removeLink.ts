// R15.2 FIX ADV2-02 — remove a link by mouse: the words for a link and its one-step removal (EdgeLayer's selected
// wire: Delete / Backspace or the "Remove link" button). Kept out of EdgeLayer.tsx so vitest can import it.
import { usePipelineStore } from '@/stores/pipelineStore';
import { findPort } from '@/lib/pipeline/nodePorts';
import { cardName } from '@/lib/pipeline/nodeDisplay';
import { announce } from './canvasAnnouncer';

/** "Style DNA → Character Sheet · Style" — the words History and the button use for a link. */
export function linkName(edgeId: string): string {
  const { nodes, edges } = usePipelineStore.getState();
  const e = edges.find((x) => x.id === edgeId);
  if (!e) return 'link';
  const a = nodes.find((n) => n.id === e.from);
  const b = nodes.find((n) => n.id === e.to);
  const port = b ? findPort(b, e.toPort, 'in') : undefined;
  return `${a ? cardName(a) : 'card'} → ${b ? cardName(b) : 'card'}${port?.label ? ` · ${port.label}` : ''}`;
}

/** Remove one link: ONE store write = one undo step, labelled "Removed link A → B · Port". */
export function removeLink(edgeId: string): boolean {
  const store = usePipelineStore.getState();
  if (!store.edges.some((e) => e.id === edgeId)) return false;
  const name = linkName(edgeId);
  store.removeEdge(edgeId);
  usePipelineStore.getState().labelLastEdit(`Removed link ${name}`);
  announce(`Removed link ${name}.`);
  return true;
}

