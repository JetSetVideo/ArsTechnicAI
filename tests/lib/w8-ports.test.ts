import { describe, it, expect } from 'vitest';
import {
  avoidSlots, crossingOf, hopPath, layoutGroupPorts, portScale, routePath, spreadSlots, PORT_OUTSET as O, PORT_SLOT_GAP, PORT_SLOT_TOP, PORT_STEP_X,
  type CardPort, type PortLink, type PortPlateRect, type PortSide,
} from '@/lib/pipeline/groupPorts';
import { chainOf, nestIntoGroup, setGroupCollapsed } from '@/lib/pipeline/groupTree';
import type { PipelineNode } from '@/types/pipeline';

const none = () => false;

describe('crossingOf', () => {
  it('a link inside one group crosses nothing', () => {
    expect(crossingOf(['G'], ['G'], none)).toEqual({ hidden: false, exits: [], entries: [] });
    expect(crossingOf(['G', 'S'], ['G', 'S'], none)).toEqual({ hidden: false, exits: [], entries: [] });
  });

  it('free card → card in a group enters that group only', () => {
    expect(crossingOf([], ['G'], none)).toEqual({ hidden: false, exits: [], entries: ['G'] });
    expect(crossingOf(['G'], [], none)).toEqual({ hidden: false, exits: ['G'], entries: [] });
  });

  it('nested: leaves inner then outer, enters outer then inner; the shared parent is not crossed', () => {
    // A in G/S/T, B in G/U/V: leaves T, S; enters U, V. G is common.
    const c = crossingOf(['G', 'S', 'T'], ['G', 'U', 'V'], none);
    expect(c.exits).toEqual(['T', 'S']);
    expect(c.entries).toEqual(['U', 'V']);
  });

  it('parent card → card in its own subgroup enters the subgroup only', () => {
    expect(crossingOf(['G'], ['G', 'S'], none)).toEqual({ hidden: false, exits: [], entries: ['S'] });
  });

  it('folded source group: starts on the OUTERMOST folded plate, deeper borders are hidden', () => {
    const folded = (id: string) => id === 'S';
    const c = crossingOf(['S', 'T'], ['X'], folded);
    expect(c).toEqual({ hidden: false, exits: ['S'], entries: ['X'], fromFold: 'S' });
    // Folded subgroup inside an open parent: the parent border is still crossed after the folded one.
    const d = crossingOf(['G', 'S', 'T'], [], folded);
    expect(d.exits).toEqual(['S', 'G']);
    expect(d.fromFold).toBe('S');
  });

  it('folded target group ends on its in-port', () => {
    const c = crossingOf([], ['G', 'S'], (id) => id === 'G');
    expect(c).toEqual({ hidden: false, exits: [], entries: ['G'], toFold: 'G' });
  });

  it('both ends inside the same folded group: hidden', () => {
    expect(crossingOf(['G', 'S'], ['G'], (id) => id === 'G').hidden).toBe(true);
  });

  it('a folded subgroup below the common parent is not "both hidden"', () => {
    const c = crossingOf(['G', 'S'], ['G'], (id) => id === 'S');
    expect(c).toEqual({ hidden: false, exits: ['S'], entries: [], fromFold: 'S' });
  });
});

describe('spreadSlots', () => {
  it('keeps wanted positions when they fit', () => {
    expect(spreadSlots([100, 200], 50, 400)).toEqual([100, 200]);
  });
  it('clamps into the edge', () => {
    expect(spreadSlots([0], 50, 400)).toEqual([50]);
    expect(spreadSlots([999], 50, 400)).toEqual([400]);
  });
  it('pushes collisions apart by the gap, and back up from the bottom', () => {
    expect(spreadSlots([100, 100, 100], 50, 400)).toEqual([100, 100 + PORT_SLOT_GAP, 100 + 2 * PORT_SLOT_GAP]);
    expect(spreadSlots([400, 400], 50, 400)).toEqual([400 - PORT_SLOT_GAP, 400]);
  });
  it("'extend' keeps the gap past the bottom (small folded plates)", () => {
    expect(spreadSlots([0, 0, 0], 0, 30, 26, 'extend')).toEqual([0, 26, 52]);
  });
  it('spreads evenly when they cannot fit', () => {
    const ys = spreadSlots([0, 0, 0, 0, 0], 0, 40);
    expect(ys).toEqual([0, 10, 20, 30, 40]);
  });
});

// ── Layout ──────────────────────────────────────────────────────────────────

const plate = (id: string, x: number, y: number, w: number, h: number, extra: Partial<PortPlateRect> = {}): PortPlateRect => ({
  id, x, y, w, h, header: 36, collapsed: false, open: false, ...extra,
});

/** Cards are 100 × 80 at (x, y); ports at y + 20 (out on the right). */
const cards: Record<string, { x: number; y: number; chain: string[] }> = {
  a: { x: 20, y: 60, chain: ['G'] },
  b: { x: 20, y: 200, chain: ['G'] },
  c: { x: 500, y: 60, chain: [] },
  d: { x: 500, y: 300, chain: ['H'] },
};
const portOf = (id: string, port: string, side: PortSide): CardPort | null => {
  const c = cards[id];
  if (!c) return null;
  return { x: side === 'out' ? c.x + 100 : c.x, y: c.y + 20, type: port === 'mask' ? 'mask' : 'image', label: port, cardTitle: id.toUpperCase() };
};
const link = (id: string, from: string, to: string, fromPort = 'image', toPort = 'image'): PortLink => ({
  id, from, fromPort, to, toPort, type: fromPort === 'mask' ? 'mask' : 'image',
});

describe('layoutGroupPorts', () => {
  const plates = (open = false, folded = false) => new Map([
    ['G', plate('G', 0, 0, 140, 320, { open, collapsed: folded })],
    ['H', plate('H', 480, 240, 140, 160)],
  ]);
  const base = { chainOf: (id: string) => cards[id]?.chain ?? null, portOf };

  it('a link inside one group gets no route and no widget', () => {
    const out = layoutGroupPorts({ ...base, links: [link('ab', 'a', 'b')], plates: plates() });
    expect(out.routes.size).toBe(0);
    expect(out.widgets).toEqual([]);
  });

  it('a crossing link is routed card → out-port on the right edge → card', () => {
    const out = layoutGroupPorts({ ...base, links: [link('ac', 'a', 'c')], plates: plates() });
    const w = out.widgets[0];
    expect(w).toMatchObject({ groupId: 'G', side: 'out', x: 140 + O, y: 80, bundled: true, label: '1', types: ['image'] });
    expect(out.routes.get('ac')!.points.map(({ x, y }) => ({ x, y }))).toEqual([{ x: 120, y: 80 }, { x: 140 + O, y: 80 }, { x: 500, y: 80 }]);
    // Each point knows its box (never blocks its own first px) and the plate it sits in.
    expect(out.routes.get('ac')!.points.map((p) => [p.owner, p.region])).toEqual([['a', 'G'], ['G', null], ['c', null]]);
  });

  it('group to group: out-port of the source plate, then in-port (left edge) of the target plate', () => {
    const out = layoutGroupPorts({ ...base, links: [link('ad', 'a', 'd')], plates: plates() });
    const r = out.routes.get('ad')!;
    expect(r.widgetKeys).toEqual(['G|out|bundle', 'H|in|bundle']);
    expect(r.points.map((p) => p.x)).toEqual([120, 140 + O, 480 - O, 500]); // widgets sit just outside each border
  });

  it('retracted: one bundle per side with a count; expanded: one labelled widget per inner port', () => {
    const links = [link('ac', 'a', 'c'), link('bc', 'b', 'c', 'mask', 'mask'), link('ac2', 'a', 'd')];
    const closed = layoutGroupPorts({ ...base, links, plates: plates(false) });
    const gOut = closed.widgets.filter((w) => w.groupId === 'G');
    expect(gOut).toHaveLength(1);
    expect(gOut[0]).toMatchObject({ bundled: true, count: 2, label: '2', types: ['image', 'mask'] });
    expect(gOut[0].linkIds.sort()).toEqual(['ac', 'ac2', 'bc']);

    const open = layoutGroupPorts({ ...base, links, plates: plates(true) });
    const gOpen = open.widgets.filter((w) => w.groupId === 'G').sort((p, q) => p.y - q.y);
    expect(gOpen.map((w) => w.label)).toEqual(['image', 'mask']);
    expect(gOpen.map((w) => w.y)).toEqual([80, 220]); // level with their card ports: straight inner wires
    expect(gOpen[0].linkIds.sort()).toEqual(['ac', 'ac2']); // one inner port fanning out = one widget
    expect(gOpen[0].title).toContain('A · image');
  });

  it('widgets sit below the header and never leave the plate edge', () => {
    const high: typeof cards = { ...cards, a: { x: 20, y: -100, chain: ['G'] } };
    const out = layoutGroupPorts({
      links: [link('ac', 'a', 'c')], plates: plates(true), chainOf: (id) => high[id]?.chain ?? null,
      portOf: (id, port, side) => (id === 'a' ? { x: 120, y: -80, type: 'image', label: port, cardTitle: 'A' } : portOf(id, port, side)),
    });
    expect(out.widgets[0].y).toBe(36 + PORT_SLOT_TOP);
  });

  it('a folded group keeps its widgets and wires attach to them (hidden card port skipped)', () => {
    const out = layoutGroupPorts({ ...base, links: [link('ac', 'a', 'c'), link('ab', 'a', 'b')], plates: plates(false, true) });
    expect(out.hidden.has('ab')).toBe(true);
    const r = out.routes.get('ac')!;
    // Centred on the folded plate's edge.
    expect(r.points[0]).toMatchObject({ x: 140 + O, y: 160 });
    expect(r.points).toHaveLength(2);
    expect(out.widgets[0].folded).toBe(true);
  });
});

describe('with real group chains (groupTree)', () => {
  const card = (id: string, x: number, y: number): PipelineNode => ({
    id, type: 'image-edit', stage: 'visual', title: id, params: {}, status: 'idle', variants: [], inLane: false, x, y,
  } as unknown as PipelineNode);

  it('chains through every nested border: S out → G out → (outside) → H in', () => {
    let nodes = [card('a', 0, 0), card('b', 400, 0), card('x', 1200, 0), card('y', 1600, 0)];
    nodes = nestIntoGroup(nodes, ['a', 'b'], { id: 'G', title: 'G' });
    nodes = nestIntoGroup(nodes, ['a'], { id: 'S', title: 'S' });
    nodes = nestIntoGroup(nodes, ['x', 'y'], { id: 'H', title: 'H' });
    const chain = (id: string) => { const n = nodes.find((m) => m.id === id); return n ? chainOf(n).map((g) => g.id) : null; };
    expect(chain('a')).toEqual(['G', 'S']);
    const plates = new Map([
      ['G', plate('G', -40, -60, 900, 400)],
      ['S', plate('S', -20, -40, 400, 300)],
      ['H', plate('H', 1160, -60, 800, 400)],
    ]);
    const out = layoutGroupPorts({
      links: [link('ax', 'a', 'x'), link('ab', 'a', 'b')], plates, chainOf: chain,
      portOf: (id, port, side) => ({ x: side === 'out' ? 300 : 0, y: 50, type: 'image', label: port, cardTitle: id }),
    });
    expect(out.routes.get('ax')!.widgetKeys).toEqual(['S|out|bundle', 'G|out|bundle', 'H|in|bundle']);
    // a → b leaves S only (b is directly in G).
    expect(out.routes.get('ab')!.widgetKeys).toEqual(['S|out|bundle']);

    // Fold S: the a→x wire now starts on S's border widget.
    const folded = setGroupCollapsed(nodes, 'S', true);
    expect(chainOf(folded.find((n) => n.id === 'a')!).find((g) => g.id === 'S')!.collapsed).toBe(true);
    const fp = new Map(plates); fp.set('S', { ...plates.get('S')!, collapsed: true });
    const out2 = layoutGroupPorts({
      links: [link('ax', 'a', 'x')], plates: fp, chainOf: chain,
      portOf: (id, port, side) => ({ x: side === 'out' ? 300 : 0, y: 50, type: 'image', label: port, cardTitle: id }),
    });
    expect(out2.routes.get('ax')!.points[0]).toMatchObject({ x: 380 + O, y: -40 + 150 });
  });
});

describe('routePath', () => {
  it('one hop per consecutive pair', () => {
    const d = routePath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 5 }], (a, b) => `M${a.x},${a.y}L${b.x},${b.y}`);
    expect(d).toBe('M0,0L10,0 M10,0L20,5');
  });
});

describe('nested borders side by side', () => {
  // S sits inside G with its right edge 16 px from G's: their out widgets would overlap.
  const plates = new Map([
    ['G', plate('G', 0, 0, 400, 400, { open: true, depth: 0 })],
    ['S', plate('S', 16, 40, 368, 300, { open: true, depth: 1 })],
  ]);
  const chains: Record<string, string[]> = { a: ['G', 'S'], z: [] };
  const pOf = (id: string, port: string, side: PortSide): CardPort => (
    id === 'a' ? { x: 360, y: 150, type: 'image', label: 'Image', cardTitle: 'A' } : { x: 700, y: 150, type: 'image', label: 'Image', cardTitle: 'Z' }
  );
  const out = layoutGroupPorts({ links: [link('az', 'a', 'z')], plates, chainOf: (id) => chains[id] ?? null, portOf: pOf });

  it('the outer widget lines up with the inner one and steps out in x: one straight line, no kink, no overlap', () => {
    const s = out.widgets.find((w) => w.groupId === 'S')!;
    const g = out.widgets.find((w) => w.groupId === 'G')!;
    expect(s.y).toBe(150);
    expect(g.y).toBe(150);
    expect(g.x - s.x).toBeGreaterThanOrEqual(PORT_STEP_X);
    expect(g.x).toBeGreaterThanOrEqual(400 + O); // never inside its own border
  });

  it('the same port named twice side by side: only the outer widget keeps its label', () => {
    expect(out.widgets.find((w) => w.groupId === 'S')!.labelHidden).toBe(true);
    expect(out.widgets.find((w) => w.groupId === 'G')!.labelHidden).toBeFalsy();
  });

  it('the step grows with the counter-scale', () => {
    const big = layoutGroupPorts({ links: [link('az', 'a', 'z')], plates, chainOf: (id) => chains[id] ?? null, portOf: pOf, scale: 1.8 });
    const [s, g] = ['S', 'G'].map((id) => big.widgets.find((w) => w.groupId === id)!);
    expect(g.y).toBe(s.y);
    expect(g.x - s.x).toBeGreaterThanOrEqual(PORT_STEP_X * 1.8 - 0.01);
  });
});

describe('avoidSlots / hopPath / portScale', () => {
  it('moves slots off blocked positions, keeping order and the plate edge', () => {
    expect(avoidSlots([100], [100], 0, 400, 26)).toEqual([126]);
    expect(avoidSlots([100, 126], [100], 0, 400, 26)).toEqual([126, 152]);
    expect(avoidSlots([390], [390], 0, 400, 26)).toEqual([364]); // no room below → up
    expect(avoidSlots([100], [], 0, 400, 26)).toEqual([100]);
  });
  it('short forward hops do not loop back; long hops keep the canvas curve', () => {
    expect(hopPath({ x: 0, y: 0 }, { x: 16, y: 10 })).toBe('M 0 0 C 8 0, 8 10, 16 10');
    expect(hopPath({ x: 0, y: 0 }, { x: 200, y: 0 })).toBe('M 0 0 C 90 0, 110 0, 200 0');
    expect(hopPath({ x: 100, y: 0 }, { x: 0, y: 0 })).toBe('M 100 0 C 148 0, -48 0, 0 0');
  });
  it('counter-scales only below 100 %, capped', () => {
    expect(portScale(1)).toBe(1);
    expect(portScale(2)).toBe(1);
    expect(portScale(0.5)).toBe(1.8);
    expect(portScale(0.8)).toBeCloseTo(1.25);
  });
});

describe('folded plate with many inner ports', () => {
  it('expanded widgets on a small folded plate keep their gap (no overlap)', () => {
    const plates = new Map([['G', plate('G', 0, 0, 292, 133, { open: true, collapsed: true })]]);
    const chains: Record<string, string[]> = { a: ['G'], b: ['G'], c: ['G'], z: [] };
    const links = ['a', 'b', 'c'].map((id) => link(id + 'z', id, 'z'));
    const out = layoutGroupPorts({
      links, plates, chainOf: (id) => chains[id] ?? null,
      portOf: (id, port, side) => ({ x: side === 'out' ? 100 : 600, y: 50, type: 'image', label: id, cardTitle: id }),
    });
    const ys = out.widgets.map((w) => w.y).sort((p, q) => p - q);
    expect(ys).toHaveLength(3);
    expect(ys[1] - ys[0]).toBeGreaterThanOrEqual(PORT_SLOT_GAP);
    expect(ys[2] - ys[1]).toBeGreaterThanOrEqual(PORT_SLOT_GAP);
  });
});

describe('folded subgroup inside an open group', () => {
  it("the parent's widget lines up with the folded subgroup's widget, not with the hidden card", () => {
    const plates = new Map([
      ['G', plate('G', 0, 0, 600, 800, { open: true, depth: 0 })],
      ['S', plate('S', 200, 40, 292, 133, { open: true, collapsed: true, depth: 1 })],
    ]);
    const chains: Record<string, string[]> = { a: ['G', 'S'], z: [] };
    const out = layoutGroupPorts({
      links: [link('az', 'a', 'z')], plates, chainOf: (id) => chains[id] ?? null,
      // The hidden card sits far down (stored position 600).
      portOf: (id, port, side) => (id === 'a' ? { x: 400, y: 600, type: 'image', label: 'Image', cardTitle: 'A' } : { x: 900, y: 100, type: 'image', label: 'Image', cardTitle: 'Z' }),
    });
    const s = out.widgets.find((w) => w.groupId === 'S')!;
    const g = out.widgets.find((w) => w.groupId === 'G')!;
    expect(s.y).toBe(Math.round(40 + 133 / 2)); // centred on the folded plate
    expect(g.y).toBe(s.y); // far enough apart in x: no step needed
  });
});
