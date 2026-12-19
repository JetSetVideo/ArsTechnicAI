// R18 lane PANEL (N6): every Resize panel gesture (a frame drag, a key nudge, a mode / shape switch) = ONE store write
// (`retypeNode`, all params of the gesture together) + ONE labelled undo step (`labelLastEdit`). Nothing is written when
// nothing changes (a click on the frame without moving is not an undo step).
import { usePipelineStore } from '@/stores/pipelineStore';

export function commitPatch(nodeId: string, patch: Record<string, unknown>, label: string): boolean {
  const st = usePipelineStore.getState();
  const node = st.nodes.find((n) => n.id === nodeId);
  if (!node) return false;
  const changed = Object.entries(patch).some(([k, v]) => JSON.stringify(node.params[k]) !== JSON.stringify(v));
  if (!changed) return false;
  st.retypeNode(nodeId, patch);
  st.labelLastEdit(label);
  return true;
}
