// R19 lane CUT-UI — every Cut gesture = ONE store write + ONE labelled undo step (P12), through the shared
// `commitPatch` (retypeNode + labelLastEdit; nothing written when nothing changes).
import type { CutMark } from '@/lib/cut/types';
import { specFromParams } from '@/lib/cut/plan';
import { cardName } from '@/lib/pipeline/nodeDisplay';
import { usePipelineStore } from '@/stores/pipelineStore';
import { commitPatch } from '../expand/frameCommit';

/** The live marks of a Cut card (store state, not a render snapshot). */
export function liveMarks(nodeId: string): CutMark[] {
  const n = usePipelineStore.getState().nodes.find((x) => x.id === nodeId);
  return n ? specFromParams(n.params).marks : [];
}

/** The card's name as said in undo labels ("Cut", or the user's title). */
export function cardWord(nodeId: string): string {
  const n = usePipelineStore.getState().nodes.find((x) => x.id === nodeId);
  if (!n) return 'Cut';
  try { return cardName(n) || n.title || 'Cut'; } catch { return n.title || 'Cut'; }
}

export function commitCuts(nodeId: string, cuts: CutMark[], label: string): boolean {
  return commitPatch(nodeId, { cuts }, label);
}

export function commitCutParams(nodeId: string, patch: Record<string, unknown>, label: string): boolean {
  return commitPatch(nodeId, patch, label);
}
