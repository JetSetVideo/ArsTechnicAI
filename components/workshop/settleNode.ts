import { LANE_HEADER, NODE_GAP, NODE_H, NODE_W, nodePosition, nodeSize, usePipelineStore } from '@/stores/pipelineStore';
import { insertionIndex, laneMembers, rectsOverlap, stageAtPoint } from '@/lib/pipeline/lanes';
import { visibleLaneFrames } from './laneFrames';
import { freeSpot } from '@/lib/pipeline/placement';

/** After a drag or a drop, insert into the lane under the card, group two pictures, or stay free. */
export function settleNode(id: string): void {
  const store = usePipelineStore.getState();
  const self = store.nodes.find((item) => item.id === id);
  let stage = store.dragOverStage;
  let index = store.dragInsertIndex;
  store.setDragTarget(null, null);
  store.setDraggingNode(null);
  if (!self || self.x === undefined || self.y === undefined) return;

  const selfSize = nodeSize(self);
  const customSized = self.width !== undefined || self.height !== undefined;

  if (stage == null && !customSized) {
    const frames = visibleLaneFrames(store.nodes, {
      collapsed: store.collapsedStages,
      pinned: store.openStages,
      excludeId: id,
    });
    stage = stageAtPoint(self.x + selfSize.w / 2, self.y + selfSize.h / 2, frames, NODE_H * 0.35);
    if (stage) {
      const count = laneMembers(store.nodes.filter((node) => node.id !== id), stage).length;
      index = insertionIndex(self.y + selfSize.h / 2, count, LANE_HEADER, NODE_H, NODE_GAP);
    }
  }

  if (stage != null && index != null && !customSized) {
    store.joinLane(id, stage, index);
    store.releaseSparseMoodboard();
    return;
  }

  const card = { x: self.x, y: self.y, w: selfSize.w, h: selfSize.h };
  const hit = store.nodes.find((other) => {
    if (other.id === self.id) return false;
    const at = nodePosition(other);
    const os = nodeSize(other);
    return rectsOverlap(card, { x: at.x, y: at.y, w: os.w, h: os.h });
  });
  if (hit && hit.inLane !== false && !customSized) {
    const count = laneMembers(store.nodes.filter((node) => node.id !== id), hit.stage).length;
    const at = insertionIndex(self.y + selfSize.h / 2, count, LANE_HEADER, NODE_H, NODE_GAP);
    store.joinLane(id, hit.stage, at);
    store.releaseSparseMoodboard();
    return;
  }
  // Two free cards dropped on each other slide cleanly to the nearest free spot.
  if (hit) {
    const taken = store.nodes.filter((other) => other.id !== id).map((other) => ({ ...nodePosition(other), ...nodeSize(other) }));
    const spot = freeSpot({ x: self.x, y: self.y }, selfSize, taken);
    store.placeFree(id, spot.x, spot.y);
    store.releaseSparseMoodboard();
    return;
  }
  store.placeFree(id, self.x, self.y);
  store.releaseSparseMoodboard();
}
