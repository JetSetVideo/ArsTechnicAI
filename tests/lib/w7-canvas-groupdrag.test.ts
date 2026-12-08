import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearDragPreview,
  dragSet,
  groupMoveTargets,
  previewPosition,
  setDragPreview,
  setGroupDragPreview,
  useDragPreview,
} from '../../components/workshop/dragPreview';
import { nodePosition, usePipelineStore } from '../../stores/pipelineStore';

describe('W7 D7 · which cards a press drags', () => {
  const exists = () => true;

  it('a press on a picked card drags the whole pick', () => {
    expect(dragSet('b', ['a', 'b', 'c'], exists)).toEqual(['a', 'b', 'c']);
  });

  it('a press on an unpicked card, or a pick of one, is a single drag', () => {
    expect(dragSet('z', ['a', 'b', 'c'], exists)).toBeNull();
    expect(dragSet('a', ['a'], exists)).toBeNull();
    expect(dragSet('a', [], exists)).toBeNull();
  });

  it('drops picked ids whose node is gone', () => {
    expect(dragSet('a', ['a', 'gone', 'b'], (id) => id !== 'gone')).toEqual(['a', 'b']);
    expect(dragSet('a', ['a', 'gone'], (id) => id !== 'gone')).toBeNull();
  });
});

describe('W7 D7 · group preview', () => {
  afterEach(() => clearDragPreview());

  it('every picked card draws at stored + the shared offset; others stay', () => {
    setGroupDragPreview(['a', 'b'], 120, 150);
    const preview = useDragPreview.getState();
    expect(previewPosition({ id: 'a' }, { x: 10, y: 20 }, preview)).toEqual({ x: 130, y: 170 });
    expect(previewPosition({ id: 'b' }, { x: -5, y: 0 }, preview)).toEqual({ x: 115, y: 150 });
    expect(previewPosition({ id: 'c' }, { x: 1, y: 2 }, preview)).toEqual({ x: 1, y: 2 });
  });

  it('a single drag replaces a group preview, and clear resets both', () => {
    setGroupDragPreview(['a', 'b'], 1, 1);
    setDragPreview('c', 5, 6);
    expect(useDragPreview.getState().group).toBeNull();
    clearDragPreview();
    expect(useDragPreview.getState()).toMatchObject({ id: null, group: null });
  });

  it('keeps the same ids array across moves (subscribers compare by reference)', () => {
    const ids = ['a', 'b'];
    setGroupDragPreview(ids, 1, 1);
    const first = useDragPreview.getState().group!.ids;
    setGroupDragPreview(['a', 'b'], 2, 2);
    expect(useDragPreview.getState().group!.ids).toBe(first);
  });
});

describe('W7 D7 · commit: all picked cards move by (+120,+150) in ONE undo step', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    usePipelineStore.getState().clearAll();
    vi.advanceTimersByTime(1000);
  });
  afterEach(() => {
    usePipelineStore.getState().clearAll();
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();
  });

  it('moves three free cards and one lane card; one undo restores all four', () => {
    const store = usePipelineStore.getState();
    const a = store.addNode('prompt-craft', { at: { x: 100, y: 100 } });
    const b = store.addNode('prompt-craft', { at: { x: 500, y: 140 } });
    const c = store.addNode('prompt-craft', { at: { x: 300, y: 520 } });
    const lane = store.addNode('prompt-craft');
    if (!a || !b || !c || !lane) throw new Error('nodes missing');
    vi.advanceTimersByTime(1000); // let the add steps settle into their own undo entries

    const ids = [a.id, b.id, c.id, lane.id];
    const before = new Map(usePipelineStore.getState().nodes.map((node) => [node.id, nodePosition(node)]));
    const depthBefore = usePipelineStore.getState().undoDepth;

    const now = usePipelineStore.getState();
    now.moveNodes(groupMoveTargets(now.nodes, ids, 120, 150, nodePosition));
    now.compactLanes();
    vi.advanceTimersByTime(1000);

    const after = usePipelineStore.getState();
    for (const id of ids) {
      const node = after.nodes.find((item) => item.id === id)!;
      const was = before.get(id)!;
      expect(nodePosition(node)).toEqual({ x: Math.round(was.x + 120), y: Math.round(was.y + 150) });
    }
    expect(after.undoDepth).toBe(depthBefore + 1);

    after.undo();
    const restored = usePipelineStore.getState();
    for (const id of ids) {
      expect(nodePosition(restored.nodes.find((item) => item.id === id)!)).toEqual(before.get(id));
    }
    expect(restored.undoDepth).toBe(depthBefore);
  });
});
