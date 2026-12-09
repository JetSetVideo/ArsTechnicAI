import { describe, it, expect } from 'vitest';
import {
  hopWire, layoutGroupPorts, orthoRoute, roundedPath, wirePath, PORT_SLOT_GAP,
  type CardBox, type CardPort, type PortLink, type PortPlateRect, type PortSide, type Pt, type WirePoint, type WireWorld,
} from '@/lib/pipeline/groupPorts';

// ── A tiny SVG path sampler (M, L, Q, C — what the wire layer draws) ──────────
function sample(d: string, step = 2): Pt[] {
  const tok = d.match(/[MLQC]|-?\d+(?:\.\d+)?/g) ?? [];
  const out: Pt[] = [];
  let i = 0;
  let cur: Pt = { x: 0, y: 0 };
  const num = () => Number(tok[i++]);
  const bez = (pts: Pt[]) => {
    const len = pts.slice(1).reduce((s, p, k) => s + Math.hypot(p.x - pts[k].x, p.y - pts[k].y), 0);
    const n = Math.max(4, Math.ceil(len / step));
    for (let k = 1; k <= n; k += 1) {
      const t = k / n;
      // de Casteljau
      let q = pts.map((p) => ({ ...p }));
      while (q.length > 1) q = q.slice(1).map((p, j) => ({ x: q[j].x + (p.x - q[j].x) * t, y: q[j].y + (p.y - q[j].y) * t }));
      out.push(q[0]);
    }
  };
  while (i < tok.length) {
    const c = tok[i++];
    if (c === 'M') { cur = { x: num(), y: num() }; out.push(cur); }
    else if (c === 'L') { const p = { x: num(), y: num() }; bez([cur, p]); cur = p; }
    else if (c === 'Q') { const c1 = { x: num(), y: num() }; const p = { x: num(), y: num() }; bez([cur, c1, p]); cur = p; }
    else if (c === 'C') { const c1 = { x: num(), y: num() }; const c2 = { x: num(), y: num() }; const p = { x: num(), y: num() }; bez([cur, c1, c2, p]); cur = p; }
  }
  return out;
}

const inRect = (p: Pt, r: PortPlateRect) => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h;

/** Every point where the wire crosses a plate border. */
function crossings(d: string, plates: Iterable<PortPlateRect>): { plate: string; at: Pt }[] {
  const pts = sample(d);
  const out: { plate: string; at: Pt }[] = [];
  for (const r of plates) for (let k = 1; k < pts.length; k += 1) if (inRect(pts[k - 1], r) !== inRect(pts[k], r)) out.push({ plate: r.id, at: pts[k] });
  return out;
}

// ── The J-graph scene (scene px, measured from the browser) ─────────────────
// Grade = {Edit1, Edit4, Mask = {Key, Edit2}}; free: Import, Prompt, Out (top right), Back (bottom right, wired back in).
const CARD = { w: 292, h: 200 };
const at: Record<string, { x: number; y: number; chain: string[] }> = {
  Import: { x: 0, y: 100, chain: [] },
  Prompt: { x: 0, y: 640, chain: [] },
  Edit1: { x: 520, y: 120, chain: ['G'] },
  Edit4: { x: 520, y: 720, chain: ['G'] },
  Key: { x: 1000, y: 120, chain: ['G', 'M'] },
  Edit2: { x: 1000, y: 520, chain: ['G', 'M'] },
  Out: { x: 1750, y: 160, chain: [] },
  Back: { x: 1750, y: 760, chain: [] },
};
const IN: Record<string, number> = { image: 0, reference: 1, prompt: 0, sketch: 1 };
const portOf = (id: string, port: string, side: PortSide): CardPort => {
  const c = at[id];
  return { x: side === 'out' ? c.x + CARD.w : c.x, y: c.y + 52 + (side === 'out' ? 0 : IN[port] * 22), type: port === 'prompt' || port === 'prompts' ? 'text' : 'image', label: port, cardTitle: id };
};
const L = (id: string, from: string, fromPort: string, to: string, toPort: string): PortLink => ({ id, from, fromPort, to, toPort, type: fromPort === 'prompts' ? 'text' : 'image' });
const LINKS: PortLink[] = [
  L('import-key', 'Import', 'image', 'Key', 'sketch'),
  L('prompt-key', 'Prompt', 'prompts', 'Key', 'prompt'),
  L('import-e1', 'Import', 'image', 'Edit1', 'image'),
  L('e1-e2', 'Edit1', 'image', 'Edit2', 'image'),
  L('key-e2', 'Key', 'image', 'Edit2', 'reference'), // inside Mask
  L('e1-e4', 'Edit1', 'image', 'Edit4', 'image'), // inside Grade, Edit4 straight below Edit1
  L('e2-out', 'Edit2', 'image', 'Out', 'image'),
  L('key-e4', 'Key', 'image', 'Edit4', 'reference'), // leaves Mask, backward inside Grade
  L('e4-back', 'Edit4', 'image', 'Back', 'image'),
  L('back-e1', 'Back', 'image', 'Edit1', 'reference'), // BACKWARD: enters Grade from the right
];

function scene(opts: { open?: boolean; maskFolded?: boolean; gradeFolded?: boolean; scale?: number } = {}) {
  const { open = false, maskFolded = false, gradeFolded = false, scale = 1 } = opts;
  const plates = new Map<string, PortPlateRect>();
  plates.set('G', gradeFolded
    ? { id: 'G', x: 504, y: 12, w: 332, h: 140, header: 36, collapsed: true, open, depth: 0, parentId: null }
    : { id: 'G', x: 504, y: 12, w: 820, h: 922, header: 36, collapsed: false, open, depth: 0, parentId: null });
  if (!gradeFolded) {
    plates.set('M', maskFolded
      ? { id: 'M', x: 984, y: 66, w: 332, h: 133, header: 36, collapsed: true, open, depth: 1, parentId: 'G' }
      : { id: 'M', x: 984, y: 66, w: 324, h: 668, header: 36, collapsed: false, open, depth: 1, parentId: 'G' });
  }
  // A card inside a folded plate is not drawn.
  const hiddenIn = (chain: string[]) => chain.some((g) => plates.get(g)?.collapsed);
  const cards: CardBox[] = Object.entries(at)
    .filter(([, c]) => !hiddenIn(c.chain.filter((g) => plates.has(g))))
    .map(([id, c]) => {
      const drawn = c.chain.filter((g) => plates.has(g));
      return { id, x: c.x, y: c.y, ...CARD, region: drawn[drawn.length - 1] ?? null };
    });
  const chainOf = (id: string) => at[id]?.chain ?? null;
  const layout = layoutGroupPorts({ links: LINKS, chainOf, plates, portOf, cards, scale });
  const world: WireWorld = { plates, cards, widgets: layout.widgets, scale };
  const regionOf = (id: string) => cards.find((c) => c.id === id)?.region;
  // Every drawn wire, as EdgeLayer draws it.
  const wires = new Map<string, string>();
  for (const l of LINKS) {
    if (layout.hidden.has(l.id)) continue;
    const r = layout.routes.get(l.id);
    if (r) { wires.set(l.id, wirePath(r.points, world)); continue; }
    const ra = regionOf(l.from); const rb = regionOf(l.to);
    if (ra === undefined || rb === undefined) continue;
    const a: WirePoint = { ...portOf(l.from, l.fromPort, 'out'), owner: l.from, region: ra };
    const b: WirePoint = { ...portOf(l.to, l.toPort, 'in'), owner: l.to, region: rb };
    wires.set(l.id, hopWire(a, b, ra === null ? { plates, scale } : world, 'edge'));
  }
  return { plates, layout, wires, scale };
}

/** Distance from each border crossing to the nearest widget of the crossed plate (the judge's probe, in scene px). */
function audit(sc: ReturnType<typeof scene>) {
  const bad: string[] = [];
  let total = 0;
  for (const [id, d] of sc.wires) {
    for (const c of crossings(d, sc.plates.values())) {
      total += 1;
      const ws = sc.layout.widgets.filter((w) => w.groupId === c.plate);
      const best = Math.min(Infinity, ...ws.map((w) => Math.hypot(w.x - c.at.x, w.y - c.at.y)));
      if (!(best <= 12 * Math.max(1, sc.scale) + 2)) bad.push(`${id} ${c.plate} @${Math.round(c.at.x)},${Math.round(c.at.y)} ${Math.round(best)}px`);
    }
  }
  return { total, bad };
}

describe('J-graph scene: every border crossing lands on a widget', () => {
  for (const variant of [
    { name: 'bundled', open: false },
    { name: 'expanded', open: true },
    { name: 'bundled @52 %', open: false, scale: 1.8 },
    { name: 'expanded @52 %', open: true, scale: 1.8 },
    { name: 'Mask folded', open: true, maskFolded: true },
    { name: 'Mask folded @52 %', open: true, maskFolded: true, scale: 1.8 },
  ]) {
    it(variant.name, () => {
      const sc = scene(variant);
      const { total, bad } = audit(sc);
      expect(bad).toEqual([]);
      expect(total).toBeGreaterThan(5);
    });
  }

  it('wires inside one plate never cross its border nor pass a widget (Key→Edit2 in Mask, Edit1→Edit4 in Grade)', () => {
    for (const open of [false, true]) {
      for (const scale of [1, 1.8]) {
        const sc = scene({ open, scale });
        for (const id of ['key-e2', 'e1-e4']) {
          const d = sc.wires.get(id)!;
          expect(crossings(d, sc.plates.values())).toEqual([]);
          const pts = sample(d);
          const link = LINKS.find((l) => l.id === id)!;
          // A widget of the SAME card port (a fan-out: the wire splits from it) is not "another" widget.
          const same = (l: PortLink) => (l.from === link.from && l.fromPort === link.fromPort) || (l.to === link.to && l.toPort === link.toPort);
          for (const w of sc.layout.widgets) {
            if (w.linkIds.some((lid) => same(LINKS.find((l) => l.id === lid)!))) continue;
            const closest = Math.min(...pts.map((p) => Math.hypot(p.x - w.x, p.y - w.y)));
            expect(closest, `${id} near ${w.key}`).toBeGreaterThan(10 * scale);
          }
        }
      }
    }
  });

  it('the backward link goes AROUND Grade (top or bottom gutter) into its left widget', () => {
    const sc = scene({ open: true });
    const cs = crossings(sc.wires.get('back-e1')!, sc.plates.values());
    expect(cs).toHaveLength(1); // only through Grade's in-widget
    expect(cs[0].plate).toBe('G');
    expect(cs[0].at.x).toBeLessThan(510); // left border
  });

  it('wires do not run behind cards they do not touch', () => {
    const sc = scene({ open: true });
    const cards = Object.entries(at).map(([id, c]) => ({ id, ...c }));
    for (const [id, d] of sc.wires) {
      const link = LINKS.find((l) => l.id === id)!;
      const pts = sample(d);
      for (const c of cards) {
        if (c.id === link.from || c.id === link.to) continue;
        const inside = pts.filter((p) => p.x > c.x + 2 && p.x < c.x + CARD.w - 2 && p.y > c.y + 2 && p.y < c.y + CARD.h - 2);
        expect(inside.length, `${id} behind ${c.id}`).toBe(0);
      }
    }
  });
});

describe('folded plates hold their widget column', () => {
  it('Grade folded @52 %: widgets that do not fit bundle automatically; every widget is inside the plate span', () => {
    const sc = scene({ open: true, gradeFolded: true, scale: 1.8 });
    const g = sc.plates.get('G')!;
    const ws = sc.layout.widgets.filter((w) => w.groupId === 'G');
    for (const w of ws) {
      expect(w.y).toBeGreaterThanOrEqual(g.y);
      expect(w.y).toBeLessThanOrEqual(g.y + g.h);
    }
    const ins = ws.filter((w) => w.side === 'in');
    expect(ins).toHaveLength(1);
    expect(ins[0]).toMatchObject({ bundled: true, autoBundled: true, count: 4 });
  });

  it('Grade folded @100 %: the 4 in-widgets fit, keep the gap and stay on the plate', () => {
    const sc = scene({ open: true, gradeFolded: true });
    const g = sc.plates.get('G')!;
    const ins = sc.layout.widgets.filter((w) => w.groupId === 'G' && w.side === 'in').sort((a, b) => a.y - b.y);
    expect(ins).toHaveLength(4);
    for (let k = 1; k < ins.length; k += 1) expect(ins[k].y - ins[k - 1].y).toBeGreaterThanOrEqual(PORT_SLOT_GAP);
    expect(ins[0].y).toBeGreaterThanOrEqual(g.y);
    expect(ins[3].y).toBeLessThanOrEqual(g.y + g.h);
  });
});

describe('widget placement', () => {
  it('a bundle ring sits at the mean height of its inner ports (or lines up with a nested widget beside it)', () => {
    const sc = scene({ open: false });
    const mIn = sc.layout.widgets.find((w) => w.key === 'M|in|bundle')!;
    // Key.sketch (y 194), Key.prompt (172), Edit2.image (572) → mean 312.7.
    expect(mIn.y).toBeCloseTo((194 + 172 + 572) / 3, 0);
    const mOut = sc.layout.widgets.find((w) => w.key === 'M|out|bundle')!;
    const gOut = sc.layout.widgets.find((w) => w.key === 'G|out|bundle')!;
    expect(gOut.y).toBe(mOut.y); // Grade's right border is 16 px from Mask's: same line
    expect(gOut.x).toBeGreaterThan(mOut.x);
  });

  it("an in-widget whose straight line would hit a card moves to a free lane above/below it", () => {
    const sc = scene({ open: true });
    const keySketch = sc.layout.widgets.find((w) => w.key === 'G|in|Key:sketch')!;
    // Edit1 (y 120–320) stands between Grade's left border and Mask: the widget leaves that band.
    expect(keySketch.y < 120 || keySketch.y > 320).toBe(true);
  });

  it('a nested widget lined up with an outer one hides its label (the outer one names it)', () => {
    const sc = scene({ open: true });
    const mOut = sc.layout.widgets.find((w) => w.key === 'M|out|Edit2:image')!;
    expect(mOut.labelHidden).toBe(true);
    expect(sc.layout.widgets.find((w) => w.key === 'G|out|Edit2:image')!.labelHidden).toBeFalsy();
  });
});

describe('orthoRoute / roundedPath', () => {
  const box = (id: string, x0: number, y0: number, x1: number, y1: number) => ({ id, x0, y0, x1, y1 });
  it('goes around a box between the ends, leaving and entering heading right', () => {
    const r = orthoRoute({ x: 0, y: 50, region: null }, { x: 300, y: 50, region: null }, null, [box('o', 100, 0, 200, 100)])!;
    expect(r[0]).toEqual({ x: 0, y: 50 });
    expect(r[r.length - 1]).toEqual({ x: 300, y: 50 });
    expect(r[1].y).toBe(50); // first move is horizontal
    expect(r[r.length - 2].y).toBe(50); // last move is horizontal
    expect(r.some((p) => p.y < 0 || p.y > 100)).toBe(true);
  });
  it('a backward hop loops round (b left of a)', () => {
    const r = orthoRoute({ x: 300, y: 50, region: null }, { x: 0, y: 50, region: null }, null, [box('o', 100, 0, 200, 100)])!;
    expect(r.length).toBeGreaterThanOrEqual(5);
    expect(r[1].x).toBeGreaterThan(300);
    expect(r[r.length - 2].x).toBeLessThan(0);
  });
  it('stays inside its container; null when there is no way through', () => {
    const c = box('c', -20, -20, 320, 120);
    const r = orthoRoute({ x: 0, y: 50, region: 'c' }, { x: 300, y: 50, region: 'c' }, c, [box('o', 100, -20, 200, 120)]);
    expect(r).toBeNull();
    const ok = orthoRoute({ x: 0, y: 50, region: 'c' }, { x: 300, y: 50, region: 'c' }, c, [box('o', 100, 0, 200, 100)])!;
    for (const p of ok) expect(p.y > -20 && p.y < 120).toBe(true);
  });
  it('rounded corners never exceed half a segment', () => {
    expect(roundedPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 100 }], 14)).toBe('M 0 0 L 5 0 Q 10 0, 10 5 L 10 100');
  });
});
