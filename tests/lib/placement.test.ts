import { beforeEach, describe, expect, it } from 'vitest';
import { freeSpot, newNodeSpot } from '@/lib/pipeline/placement';
import { NODE_H, NODE_W, usePipelineStore } from '@/stores/pipelineStore';
import { settleNode } from '@/components/workshop/settleNode';

const size = { w: 300, h: 200 };

describe('freeSpot', () => {
  it('keeps the preferred spot when it is free and steps down past a card', () => {
    expect(freeSpot({ x: 0, y: 0 }, size, [])).toEqual({ x: 0, y: 0 });
    const taken = [{ x: 0, y: 0, w: 300, h: 200 }];
    const spot = freeSpot({ x: 10, y: 10 }, size, taken);
    expect(spot.x).toBe(10);
    expect(spot.y).toBeGreaterThanOrEqual(200);
  });
});

describe('newNodeSpot', () => {
  const view = { x: 0, y: 0, w: 1600, h: 900 };
  it('goes right of the selected card, same row', () => {
    const anchor = { x: 100, y: 120, w: 300, h: 200 };
    const at = newNodeSpot({ taken: [anchor], size, view, anchor });
    expect(at.y).toBe(120);
    expect(at.x).toBeGreaterThan(400);
    expect(at.x).toBeLessThan(600);
  });
  it('goes left when the right side is out of view (under the inspector)', () => {
    const anchor = { x: 1200, y: 120, w: 300, h: 200 };
    const at = newNodeSpot({ taken: [anchor], size, view, anchor });
    expect(at.x + size.w).toBeLessThanOrEqual(1200);
    expect(at.y).toBe(120);
  });
  it('uses the middle of the view without a selection', () => {
    const at = newNodeSpot({ taken: [], size, view, anchor: null });
    expect(at).toEqual({ x: 650, y: 350 });
  });
});

describe('store placement', () => {
  beforeEach(() => {
    usePipelineStore.setState({ nodes: [], edges: [], pendingEdge: null, selectedId: null, openStages: [], collapsedStages: [] });
  });

  it('addNode with a position makes a free card (no stage lane, e.g. no Moodboard)', () => {
    const node = usePipelineStore.getState().addNode('moodboard-import', { at: { x: 40.4, y: 60 } });
    const stored = usePipelineStore.getState().nodes.find((n) => n.id === node!.id)!;
    expect(stored.inLane).toBe(false);
    expect([stored.x, stored.y]).toEqual([40, 60]);
  });

  it('a wire dropped on the canvas puts the new card where it was dropped, even from a lane node', () => {
    const store = usePipelineStore.getState();
    const source = store.addNode('image-import'); // lane member (old behaviour of addNode without a position)
    const id = store.spawnLinkedNode({
      type: 'image-edit', newPortId: 'image', sourceId: source!.id, sourcePortId: 'image', sourceSide: 'out',
      at: { x: 5000, y: 3000 },
    });
    const created = usePipelineStore.getState().nodes.find((n) => n.id === id)!;
    expect(created.inLane).toBe(false);
    expect(created.x).toBe(5000);
    expect(created.y).toBe(3000 - 52);
  });

  it('two free pictures dropped on each other stay free and stop overlapping', () => {
    const store = usePipelineStore.getState();
    const a = store.addNode('image-import', { at: { x: 0, y: 0 } })!;
    const b = store.addNode('image-import', { at: { x: 2000, y: 0 } })!;
    store.setNodePosition(b.id, 20, 10);
    settleNode(b.id);
    const nodes = usePipelineStore.getState().nodes;
    const nb = nodes.find((n) => n.id === b.id)!;
    expect(nodes.every((n) => n.inLane === false)).toBe(true);
    expect(nodes.every((n) => n.stage !== 'concept')).toBe(true);
    const apart = Math.abs(nb.x! - 0) >= NODE_W || Math.abs(nb.y! - 0) >= NODE_H;
    expect(apart).toBe(true);
    expect(a.id).not.toBe(b.id);
  });

  it('an import node keeps a whole folder of pictures (generated nodes keep 24)', () => {
    const store = usePipelineStore.getState();
    const imp = store.addNode('image-import', { at: { x: 0, y: 0 } })!;
    const gen = store.addNode('image-edit', { at: { x: 400, y: 0 } })!;
    for (let i = 0; i < 40; i += 1) {
      store.addVariant(imp.id, { label: `p${i}`, image: `/generated/p${i}.webp` });
      store.addVariant(gen.id, { label: `g${i}`, image: `/generated/g${i}.webp` });
    }
    const nodes = usePipelineStore.getState().nodes;
    expect(nodes.find((n) => n.id === imp.id)!.variants).toHaveLength(40);
    expect(nodes.find((n) => n.id === gen.id)!.variants).toHaveLength(24);
  });
});
