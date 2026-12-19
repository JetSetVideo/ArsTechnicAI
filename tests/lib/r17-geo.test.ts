import { describe, it, expect, beforeEach } from 'vitest';
import {
  computeResizedRect, foldedSize, foldedSocketCount, foldedSocketOffset, nodeSize, openNodeSize, pictureFitSize,
  resizeKeepingPicture, FOLDED_CARD_H, FOLDED_SOCKET_Y, MAX_NODE_H, MAX_NODE_W, type PictureLock,
} from '@/lib/pipeline/nodeSizing';
import { foldedSocketPos, inputPortPos, outputPortPos, PORT_SPACING, PORT_TOP } from '@/components/workshop/geometry';
import { usePipelineStore } from '@/stores/pipelineStore';
import { nodePorts } from '@/lib/pipeline/nodePorts';
import { fitGroup, groupInfo, nestIntoGroup, patchGroup } from '@/lib/pipeline/groupTree';
import { CLUSTER_PAD_BOTTOM, CLUSTER_PAD_TOP } from '@/lib/pipeline/clusterLayout';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';

const card = (id: string, type: string, x: number, y: number, extra: Partial<PipelineNode> = {}): PipelineNode => ({
  id, type, stage: 'visual', title: id, params: {}, status: 'idle', variants: [], inLane: false, x, y, slot: 0, ...extra,
} as unknown as PipelineNode);
const edge = (id: string, from: string, fromPort: string, to: string, toPort: string, type = 'image'): PipelineEdge =>
  ({ id, from, fromPort, to, toPort, type } as unknown as PipelineEdge);

/** Body ratio (h/w) of the picture box of a card of size w×h with the given chrome. */
const boxRatio = (s: { w: number; h: number }, l: PictureLock) => (s.h - l.chromeH) / (s.w - l.chromeW);

describe('R17 GEO · GX-4 folded size', () => {
  it('folded card = header height, same width; stored size untouched so unfolding restores it', () => {
    const open = card('a', 'image-edit', 0, 0, { width: 384, height: 375 });
    const folded = { ...open, cardFolded: true } as PipelineNode;
    expect(nodeSize(open)).toEqual({ w: 384, h: 375 });
    expect(nodeSize(folded)).toEqual({ w: 384, h: FOLDED_CARD_H });
    expect(foldedSize(open)).toEqual({ w: 384, h: FOLDED_CARD_H });
    expect(openNodeSize(folded)).toEqual({ w: 384, h: 375 });
    expect(FOLDED_CARD_H).toBeLessThanOrEqual(56); // SPEC accept: header only, ≤ 56 px
    expect(folded.width).toBe(384);
    expect(folded.height).toBe(375);
  });

  it('a folded card with many ports is NOT held tall by the port floor (Generate default size)', () => {
    const gen = card('g', 'generate', 0, 0);
    const openH = nodeSize(gen).h;
    expect(openH).toBeGreaterThan(FOLDED_CARD_H);
    expect(nodeSize({ ...gen, cardFolded: true } as PipelineNode).h).toBe(FOLDED_CARD_H);
  });

  it('socket offsets: in on the left edge, out on the right edge, both at header mid-height', () => {
    const n = card('a', 'image-edit', 0, 0, { width: 300 });
    expect(foldedSocketOffset(n, 'in')).toEqual({ x: 0, y: FOLDED_SOCKET_Y });
    expect(foldedSocketOffset(n, 'out')).toEqual({ x: 300, y: FOLDED_SOCKET_Y });
    expect(FOLDED_SOCKET_Y).toBeLessThan(FOLDED_CARD_H);
  });

  it('socket count per side ("3 in")', () => {
    const edges = [{ from: 'p', to: 'g' }, { from: 'i', to: 'g' }, { from: 'c', to: 'g' }, { from: 'g', to: 'x' }];
    expect(foldedSocketCount('g', edges, 'in')).toBe(3);
    expect(foldedSocketCount('g', edges, 'out')).toBe(1);
    expect(foldedSocketCount('none', edges, 'in')).toBe(0);
  });
});

describe('R17 GEO · GX-4 wire ends on folded cards (geometry.ts)', () => {
  beforeEach(() => usePipelineStore.setState({ nodes: [], edges: [] }));

  it('every output wire of a folded card leaves its ONE right socket; unfolding restores the per-port rows', () => {
    const src = card('src', 'image-edit', 100, 200, { width: 320, height: 260 });
    const outs = nodePorts(src).outputs;
    expect(outs.length).toBeGreaterThan(0);
    const open = outputPortPos(src, outs[0].id)!;
    expect(open).toEqual({ x: 420, y: 200 + PORT_TOP });
    const folded = { ...src, cardFolded: true } as PipelineNode;
    for (const p of outs) expect(outputPortPos(folded, p.id)).toEqual({ x: 420, y: 200 + FOLDED_SOCKET_Y });
    expect(foldedSocketPos(folded, 'out')).toEqual({ x: 420, y: 200 + FOLDED_SOCKET_Y });
    // the socket sits inside the drawn (folded) rect
    expect(200 + FOLDED_SOCKET_Y).toBeLessThan(200 + nodeSize(folded).h);
    // unknown port still has no end (wire not drawn), folded or not
    expect(outputPortPos(folded, 'nope')).toBeNull();
  });

  it('adaptive Generate card: all wired inputs share the left socket when folded, keep their rows when open', () => {
    const gen = card('g', 'generate', 600, 100);
    const p = card('p', 'prompt', 0, 0);
    const i = card('i', 'image-import', 0, 300);
    const edges = [edge('e1', 'p', 'text', 'g', 'prompt', 'text'), edge('e2', 'i', 'image', 'g', 'pictures')];
    usePipelineStore.setState({ nodes: [gen, p, i], edges });
    const promptOpen = inputPortPos(gen, 'prompt');
    const picsOpen = inputPortPos(gen, 'pictures');
    expect(promptOpen).not.toBeNull();
    expect(picsOpen).not.toBeNull();
    expect(promptOpen!.x).toBe(600);
    expect(picsOpen!.y - promptOpen!.y).toBe(PORT_SPACING); // adaptive rows: only wired inputs, one row apart
    const folded = { ...gen, cardFolded: true } as PipelineNode;
    usePipelineStore.setState({ nodes: [folded, p, i], edges });
    const want = { x: 600, y: 100 + FOLDED_SOCKET_Y };
    expect(inputPortPos(folded, 'prompt')).toEqual(want);
    expect(inputPortPos(folded, 'pictures')).toEqual(want);
    expect(foldedSocketCount('g', edges, 'in')).toBe(2);
    // a Generate output on the folded card ends on the right socket of the folded (header-high) rect
    const out = nodePorts(folded).outputs[0];
    expect(outputPortPos(folded, out.id)).toEqual({ x: 600 + nodeSize(folded).w, y: 100 + FOLDED_SOCKET_Y });
  });
});

describe('R17 GEO · GX-4 folded cards inside group plates', () => {
  it('fitGroup hugs the folded card at header height (plates read nodeSize)', () => {
    const a = card('a', 'image-edit', 0, 0, { width: 300, height: 300 });
    let nodes = nestIntoGroup([a], ['a'], { id: 'G', title: 'G' });
    nodes = patchGroup(nodes, 'G', (g) => ({ ...g, frame: { x: -500, y: -500, w: 3000, h: 3000 } }));
    const openFrame = groupInfo(fitGroup(nodes, 'G'), 'G')!.frame!;
    expect(openFrame.h).toBe(300 + CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM);
    const folded = nodes.map((n) => (n.id === 'a' ? { ...n, cardFolded: true } : n)) as PipelineNode[];
    const foldedFrame = groupInfo(fitGroup(folded, 'G'), 'G')!.frame!;
    expect(foldedFrame.h).toBe(FOLDED_CARD_H + CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM);
    expect(foldedFrame.w).toBe(openFrame.w);
  });
});

describe('R17 GEO · GX-3 pictureFitSize (corner double-click)', () => {
  const chrome = { chromeW: 8, chromeH: 120 }; // header + face band + margins (FRAME measures it)

  it("user's card 384 × 375 + 16:9 v2 (1344 × 756) → keeps the width, picture box = 16:9 ± 1 px", () => {
    const s = pictureFitSize({ natural: { w: 1344, h: 756 }, ...chrome, current: { w: 384, h: 375 }, min: { w: 204, h: 132 } });
    expect(s.w).toBe(384);
    expect(s.exact).toBe(true);
    const boxW = s.w - chrome.chromeW;
    expect(Math.abs((s.h - chrome.chromeH) - boxW * 756 / 1344)).toBeLessThanOrEqual(1);
    expect(s.h).toBe(Math.round(376 * 9 / 16 + 120)); // 332
  });

  it('9:16 at 384 wide fits under MAX_NODE_H; a taller need solves from the height cap', () => {
    const tall = pictureFitSize({ natural: { w: 9, h: 16 }, ...chrome, current: { w: 384, h: 300 } });
    expect(tall.exact).toBe(true);
    expect(tall.h).toBeLessThanOrEqual(MAX_NODE_H);
    expect(Math.abs(boxRatio(tall, { natural: { w: 9, h: 16 }, ...chrome }) - 16 / 9)).toBeLessThan(0.01);
    const wide = pictureFitSize({ natural: { w: 9, h: 16 }, ...chrome, current: { w: 700, h: 300 } });
    expect(wide.h).toBe(MAX_NODE_H);
    expect(wide.w).toBe(Math.round((MAX_NODE_H - 120) * 9 / 16 + 8));
    expect(wide.exact).toBe(true);
  });

  it('1:8 (too tall for any readable card) → as close as the limits allow, exact = false, never above caps', () => {
    const s = pictureFitSize({ natural: { w: 1, h: 8 }, ...chrome, current: { w: 384, h: 300 }, min: { w: 204, h: 132 } });
    expect(s.exact).toBe(false);
    expect(s.h).toBeLessThanOrEqual(MAX_NODE_H);
    expect(s.w).toBeGreaterThanOrEqual(204);
    expect(s.w).toBeLessThanOrEqual(MAX_NODE_W);
  });

  it('8:1 panorama: the min height wins over the width cap → exact false, within caps', () => {
    const s = pictureFitSize({ natural: { w: 8, h: 1 }, ...chrome, current: { w: 384, h: 300 }, min: { w: 204, h: 300 } });
    expect(s.exact).toBe(false); // box h ≥ 180 needs box w 1440 > MAX_NODE_W
    expect(s.w).toBe(MAX_NODE_W);
    expect(s.h).toBe(300);
    // reachable panorama (min h 200 → box ≥ 80 × 640) stays exact
    const ok = pictureFitSize({ natural: { w: 8, h: 1 }, ...chrome, current: { w: 384, h: 300 }, min: { w: 204, h: 200 } });
    expect(ok.exact).toBe(true);
    expect(ok.w).toBe(648);
    expect(ok.h).toBe(200);
  });

  it('no usable picture size → the current size, exact false', () => {
    expect(pictureFitSize({ natural: { w: 0, h: 0 }, ...chrome, current: { w: 384, h: 375 } }))
      .toEqual({ w: 384, h: 375, exact: false });
  });
});

describe('R17 GEO · GX-3 resizeKeepingPicture (hand resize)', () => {
  const lock: PictureLock = { natural: { w: 1344, h: 756 }, chromeW: 8, chromeH: 120 };
  const min = { w: 204, h: 132 };
  const orig = { x: 100, y: 100, w: 384, h: 332 };

  it('se corner drag keeps the picture box at 16:9 (± 1 px) and anchors the top-left', () => {
    for (const [dx, dy] of [[120, 10], [-80, 0], [5, 140], [200, 200]]) {
      const r = resizeKeepingPicture(orig, 'se', dx, dy, min, lock);
      expect(r.x).toBe(100);
      expect(r.y).toBe(100);
      expect(Math.abs((r.h - 120) - (r.w - 8) * 9 / 16)).toBeLessThanOrEqual(1);
    }
  });

  it('nw corner drag anchors the bottom-right', () => {
    const r = resizeKeepingPicture(orig, 'nw', -100, -20, min, lock);
    expect(r.x + r.w).toBe(orig.x + orig.w);
    expect(r.y + r.h).toBe(orig.y + orig.h);
    expect(Math.abs((r.h - 120) - (r.w - 8) * 9 / 16)).toBeLessThanOrEqual(1);
  });

  it('dominant axis wins: a mostly vertical drag grows from the height', () => {
    const r = resizeKeepingPicture(orig, 'se', 2, 212, min, lock);
    expect(r.h).toBeGreaterThan(orig.h + 150);
    expect(r.w).toBeGreaterThan(orig.w + 300);
  });

  it('clamped by MAX_NODE_W / min — still keeps the ratio', () => {
    const big = resizeKeepingPicture(orig, 'se', 5000, 0, min, lock);
    expect(big.w).toBeLessThanOrEqual(MAX_NODE_W);
    expect(Math.abs((big.h - 120) - (big.w - 8) * 9 / 16)).toBeLessThanOrEqual(1);
    const small = resizeKeepingPicture(orig, 'se', -5000, 0, min, lock);
    expect(small.w).toBeGreaterThanOrEqual(min.w);
    expect(small.h).toBeGreaterThanOrEqual(min.h);
    expect(Math.abs((small.h - 120) - (small.w - 8) * 9 / 16)).toBeLessThanOrEqual(1);
  });

  it('edge handles and a missing lock fall back to the free resize', () => {
    expect(resizeKeepingPicture(orig, 'e', 50, 30, min, lock)).toEqual(computeResizedRect(orig, 'e', 50, 30, min));
    expect(resizeKeepingPicture(orig, 's', 50, 30, min, lock)).toEqual(computeResizedRect(orig, 's', 50, 30, min));
    expect(resizeKeepingPicture(orig, 'se', 50, 30, min, null)).toEqual(computeResizedRect(orig, 'se', 50, 30, min));
  });
});
