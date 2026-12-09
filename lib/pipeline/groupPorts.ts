// ─────────────────────────────────────────────────────────────────────────────
// W8 G5 — group border ports.
//
// A link whose two cards do not sit in the same innermost group CROSSES borders: it leaves every
// group around its source that the target is not in (out-ports, right edge, innermost first) and
// enters every group around its target that the source is not in (in-ports, left edge, outermost
// first). Each crossing passes through a widget on that plate's border. A folded group swallows
// everything inside it: the link starts / ends on the folded plate's widget instead.
//
// Per group, `open` (GroupInfo.portsOpen) picks: one widget per inner port (expanded, labelled)
// or one bundled widget per side with a count (retracted). Pure functions, no React.
// ─────────────────────────────────────────────────────────────────────────────

export type PortSide = 'in' | 'out';

export interface Pt { x: number; y: number }

/** A plate as DRAWN (folded plates: their folded size; drag offsets already applied). */
export interface PortPlateRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Header height: widgets sit below it. */
  header: number;
  collapsed: boolean;
  /** GroupInfo.portsOpen — expanded (one widget per inner port) vs bundled. */
  open: boolean;
  /** 0 = top-level group. Deeper plates place their widgets first; outer ones step around them. */
  depth?: number;
}

export interface PortLink {
  id: string;
  from: string;
  fromPort: string;
  to: string;
  toPort: string;
  type: string;
}

/** A card port's drawn point plus what to call it. */
export interface CardPort extends Pt {
  type: string;
  label: string;
  cardTitle: string;
}

export interface Crossing {
  /** Both ends are hidden inside the same folded group: draw nothing. */
  hidden: boolean;
  /** Groups the link leaves, innermost first (out-ports). */
  exits: string[];
  /** Groups the link enters, outermost first (in-ports). */
  entries: string[];
  /** The source is hidden: the link starts on this folded group's out-port. */
  fromFold?: string;
  /** The target is hidden: the link ends on this folded group's in-port. */
  toFold?: string;
}

/**
 * Which borders a link crosses. Chains are group ids, OUTERMOST first (chainOf order).
 * Only the part of each chain below the common prefix is crossed; a folded group cuts the chain
 * there (anything deeper is hidden in it).
 */
export function crossingOf(
  fromChain: readonly string[],
  toChain: readonly string[],
  isFolded: (groupId: string) => boolean,
): Crossing {
  let k = 0;
  while (k < fromChain.length && k < toChain.length && fromChain[k] === toChain[k]) k += 1;
  if (fromChain.slice(0, k).some(isFolded)) return { hidden: true, exits: [], entries: [] };
  const own = (chain: readonly string[]) => {
    const rest = chain.slice(k);
    const fold = rest.findIndex(isFolded);
    return fold >= 0 ? { groups: rest.slice(0, fold + 1), fold: rest[fold] } : { groups: rest, fold: undefined };
  };
  const src = own(fromChain);
  const dst = own(toChain);
  return {
    hidden: false,
    exits: [...src.groups].reverse(),
    entries: dst.groups,
    ...(src.fold ? { fromFold: src.fold } : {}),
    ...(dst.fold ? { toFold: dst.fold } : {}),
  };
}

// ── Widget slots ────────────────────────────────────────────────────────────

export const PORT_SLOT_GAP = 26;

/** Widgets stay readable below 100 % zoom: counter-scaled up to 1.8× (never shrunk above 100 %). */
export function portScale(zoom: number): number {
  return Math.min(1.8, Math.max(1, 1 / (zoom || 1)));
}
/** Below the header, so the first widget never covers the header tools. */
export const PORT_SLOT_TOP = 18;
export const PORT_SLOT_BOTTOM = 16;
/** Widget centre sits this far OUTSIDE the border (× scale), clear of the cards' own port dots. */
export const PORT_OUTSET = 5;

/**
 * Places widgets along one plate edge: each as close as possible to its wanted y (straight inner
 * wires), at least `gap` apart, inside [top, bottom]. Input must be sorted by wanted y. When they
 * do not fit: 'spread' squeezes them evenly over the edge; 'extend' keeps the gap and runs on past
 * `bottom` (small folded plates: labels must stay readable).
 */
export function spreadSlots(wanted: readonly number[], top: number, bottom: number, gap = PORT_SLOT_GAP, overflow: 'spread' | 'extend' = 'spread'): number[] {
  const n = wanted.length;
  if (n === 0) return [];
  const lo = top;
  const hi = Math.max(top, bottom);
  if ((n - 1) * gap > hi - lo) {
    if (overflow === 'extend') return wanted.map((_, i) => lo + i * gap);
    if (n === 1) return [lo];
    const step = (hi - lo) / (n - 1);
    return wanted.map((_, i) => lo + i * step);
  }
  const out = wanted.map((w) => Math.min(hi, Math.max(lo, w)));
  for (let i = 1; i < n; i += 1) out[i] = Math.max(out[i], out[i - 1] + gap);
  if (out[n - 1] > hi) {
    out[n - 1] = hi;
    for (let i = n - 2; i >= 0; i -= 1) out[i] = Math.min(out[i], out[i + 1] - gap);
  }
  return out;
}

// ── Layout ──────────────────────────────────────────────────────────────────

export interface PortWidget {
  /** `${groupId}|${side}|${innerKey or 'bundle'}` */
  key: string;
  groupId: string;
  side: PortSide;
  bundled: boolean;
  /** The plate is folded (its cards are hidden). */
  folded: boolean;
  x: number;
  y: number;
  /** Distinct port types behind the widget, in first-seen order. */
  types: string[];
  /** Expanded: the port label; bundled: the count as text. */
  label: string;
  /** The next border on the same side carries the same port right beside it: its label says it. */
  labelHidden?: boolean;
  /** Tooltip / aria: every inner port behind the widget. */
  title: string;
  /** Inner ports behind the widget (1 when expanded). */
  count: number;
  /** Links passing through. */
  linkIds: string[];
}

export interface PortRoute {
  linkId: string;
  type: string;
  /** Source point, every border widget in order, target point. */
  points: Pt[];
  widgetKeys: string[];
}

export interface GroupPortsInput {
  links: readonly PortLink[];
  /** The node's group chain, outermost first; [] when free; null when the node is unknown. */
  chainOf: (nodeId: string) => readonly string[] | null;
  plates: ReadonlyMap<string, PortPlateRect>;
  /** A card port's drawn point. `side` 'out' = an output (link source). */
  portOf: (nodeId: string, portId: string, side: PortSide) => CardPort | null;
  /** Widgets are drawn `scale`× (counter-scaled below 100 % zoom): gaps grow with them. */
  scale?: number;
}

export interface GroupPortsLayout {
  widgets: PortWidget[];
  /** Only links that cross at least one border. */
  routes: Map<string, PortRoute>;
  /** Links drawn nowhere (both ends hidden in one folded group). */
  hidden: Set<string>;
}

interface Request {
  linkId: string;
  innerKey: string;
  wantY: number;
  type: string;
  name: string;
  label: string;
  /** The card is hidden in this folded (deeper) group: line up with its widget instead. */
  via?: string;
}

const widgetKey = (groupId: string, side: PortSide, inner: string) => `${groupId}|${side}|${inner}`;

export function layoutGroupPorts({ links, chainOf, plates, portOf, scale = 1 }: GroupPortsInput): GroupPortsLayout {
  const gap = PORT_SLOT_GAP * Math.max(1, scale);
  /** Two widgets on borders closer than this (x) would overlap: the outer one steps aside (y). */
  const near = 30 * Math.max(1, scale);
  const hidden = new Set<string>();
  const plans: { link: PortLink; crossing: Crossing; src: CardPort; dst: CardPort }[] = [];
  // groupId|side → requests
  const requests = new Map<string, Request[]>();
  const ask = (groupId: string, side: PortSide, req: Request) => {
    const k = `${groupId}|${side}`;
    const list = requests.get(k);
    if (list) list.push(req); else requests.set(k, [req]);
  };
  const isFolded = (id: string) => !!plates.get(id)?.collapsed;

  for (const link of links) {
    const fromChain = chainOf(link.from);
    const toChain = chainOf(link.to);
    if (!fromChain || !toChain) continue;
    const crossing = crossingOf(fromChain, toChain, isFolded);
    if (crossing.hidden) { hidden.add(link.id); continue; }
    const exits = crossing.exits.filter((id) => plates.has(id));
    const entries = crossing.entries.filter((id) => plates.has(id));
    if (exits.length === 0 && entries.length === 0) continue;
    const src = portOf(link.from, link.fromPort, 'out');
    const dst = portOf(link.to, link.toPort, 'in');
    if (!src || !dst) continue;
    plans.push({ link, crossing: { ...crossing, exits, entries }, src, dst });
    for (const g of exits) {
      ask(g, 'out', {
        linkId: link.id, innerKey: `${link.from}:${link.fromPort}`, wantY: src.y, type: src.type || link.type,
        name: `${src.cardTitle} · ${src.label}`, label: src.label,
        ...(crossing.fromFold && crossing.fromFold !== g ? { via: crossing.fromFold } : {}),
      });
    }
    for (const g of entries) {
      ask(g, 'in', {
        linkId: link.id, innerKey: `${link.to}:${link.toPort}`, wantY: dst.y, type: dst.type || link.type,
        name: `${dst.cardTitle} · ${dst.label}`, label: dst.label,
        ...(crossing.toFold && crossing.toFold !== g ? { via: crossing.toFold } : {}),
      });
    }
  }

  // Widgets per plate side.
  const widgets: PortWidget[] = [];
  const widgetOf = new Map<string, PortWidget>(); // `${group}|${side}|${linkId}` → widget
  // Deepest plates first: an outer border whose edge runs right beside an inner one steps around it.
  const order = [...requests.entries()].sort((a, b) => (plates.get(b[0].split('|')[0])!.depth ?? 0) - (plates.get(a[0].split('|')[0])!.depth ?? 0));
  for (const [k, list] of order) {
    const [groupId, sideRaw] = k.split('|');
    const side = sideRaw as PortSide;
    const plate = plates.get(groupId)!;
    const slots = new Map<string, Request[]>();
    for (const r of list) {
      const inner = plate.open ? r.innerKey : 'bundle';
      const s = slots.get(inner);
      if (s) s.push(r); else slots.set(inner, [r]);
    }
    const entries = [...slots.entries()].map(([inner, reqs]) => {
      const innerKeys = [...new Set(reqs.map((r) => r.innerKey))];
      // Hidden cards: follow the folded subgroup's widget (placed first: it is deeper).
      const wantOf = (r: Request) => (r.via ? widgetOf.get(`${r.via}|${side}|${r.linkId}`)?.y ?? r.wantY : r.wantY);
      const want = plate.collapsed ? 0 : reqs.reduce((s, r) => s + wantOf(r), 0) / reqs.length;
      return { inner, reqs, innerKeys, want };
    }).sort((a, b) => a.want - b.want || (a.inner < b.inner ? -1 : a.inner > b.inner ? 1 : 0));
    const top = plate.y + plate.header + PORT_SLOT_TOP * Math.max(1, scale);
    const bottom = plate.y + plate.h - PORT_SLOT_BOTTOM * Math.max(1, scale);
    const outset = PORT_OUTSET * Math.max(1, scale);
    const edgeX = side === 'in' ? plate.x - outset : plate.x + plate.w + outset;
    const blocked = widgets.filter((w) => w.side === side && Math.abs(w.x - edgeX) < near).map((w) => w.y);
    const ys = avoidSlots(spreadSlots(entries.map((e) => e.want), top, bottom, gap, plate.collapsed ? 'extend' : 'spread'), blocked, top, bottom, gap);
    entries.forEach((e, i) => {
      const types = [...new Set(e.reqs.map((r) => r.type))];
      const names = [...new Set(e.reqs.map((r) => r.name))];
      const bundled = e.inner === 'bundle';
      const w: PortWidget = {
        key: widgetKey(groupId, side, e.inner),
        groupId,
        side,
        bundled,
        folded: plate.collapsed,
        x: edgeX,
        y: Math.round(ys[i]),
        types,
        label: bundled ? String(e.innerKeys.length) : e.reqs[0].label,
        title: `${side === 'in' ? 'In' : 'Out'}: ${names.join(', ')}`,
        count: e.innerKeys.length,
        linkIds: [...new Set(e.reqs.map((r) => r.linkId))],
      };
      widgets.push(w);
      for (const r of e.reqs) widgetOf.set(`${groupId}|${side}|${r.linkId}`, w);
    });
  }

  const routes = new Map<string, PortRoute>();
  for (const { link, crossing, src, dst } of plans) {
    const points: Pt[] = [];
    const keys: string[] = [];
    if (!crossing.fromFold) points.push({ x: src.x, y: src.y });
    for (const g of crossing.exits) {
      const w = widgetOf.get(`${g}|out|${link.id}`);
      if (w) { points.push({ x: w.x, y: w.y }); keys.push(w.key); }
    }
    for (const g of crossing.entries) {
      const w = widgetOf.get(`${g}|in|${link.id}`);
      if (w) { points.push({ x: w.x, y: w.y }); keys.push(w.key); }
    }
    if (!crossing.toFold) points.push({ x: dst.x, y: dst.y });
    if (points.length >= 2) routes.set(link.id, { linkId: link.id, type: link.type, points, widgetKeys: keys });
  }

  // Expanded widgets chained along one side (S out → G out, G in → S in) name the same port twice,
  // and the inner label would sit under the outer widget: keep only the outer label.
  const byKey = new Map(widgets.map((w) => [w.key, w]));
  const innerOf = (w: PortWidget) => w.key.slice(w.groupId.length + w.side.length + 2);
  const quiet = new Map<string, boolean>();
  for (const r of routes.values()) {
    for (let i = 0; i + 1 < r.widgetKeys.length; i += 1) {
      const a = byKey.get(r.widgetKeys[i])!;
      const b = byKey.get(r.widgetKeys[i + 1])!;
      if (a.side !== b.side || a.bundled || b.bundled || innerOf(a) !== innerOf(b)) continue;
      if (Math.abs(a.x - b.x) > 120 * Math.max(1, scale)) continue;
      const inner = a.side === 'out' ? a : b;
      quiet.set(inner.key, quiet.get(inner.key) ?? true);
    }
  }
  for (const w of widgets) if (quiet.get(w.key)) w.labelHidden = true;
  return { widgets, routes, hidden };
}

/**
 * Steps slots off `blocked` y's (widgets of a nested border right beside this one) by moving them
 * down — or up when there is no room below. Order is kept; gives up (returns the input) if it cannot fit.
 */
export function avoidSlots(ys: readonly number[], blocked: readonly number[], top: number, bottom: number, gap = PORT_SLOT_GAP): number[] {
  if (blocked.length === 0 || ys.length === 0) return [...ys];
  const hits = (y: number) => blocked.some((b) => Math.abs(b - y) < gap - 0.5);
  const tryDir = (dir: 1 | -1): number[] | null => {
    const out: number[] = [];
    const seq = dir === 1 ? ys.map((y, i) => [y, i] as const) : ys.map((y, i) => [y, i] as const).reverse();
    let prev: number | null = null;
    for (const [y0] of seq) {
      let y: number = prev === null ? y0 : dir === 1 ? Math.max(y0, prev + gap) : Math.min(y0, prev - gap);
      for (let guard = 0; hits(y) && guard < 64; guard += 1) {
        const b = blocked.filter((v) => Math.abs(v - y) < gap - 0.5);
        y = dir === 1 ? Math.max(...b) + gap : Math.min(...b) - gap;
      }
      if (y < top - 0.5 || y > bottom + 0.5 || hits(y)) return null;
      out.push(y);
      prev = y;
    }
    return dir === 1 ? out : out.reverse();
  };
  return tryDir(1) ?? tryDir(-1) ?? [...ys];
}

/**
 * One hop of a routed wire. Long forward hops use the canvas curve (`edgePath` maths); short ones
 * (card port → its own border, border → nested border) get a short tangent so they don't loop back.
 */
export function hopPath(a: Pt, b: Pt): string {
  const dxAbs = Math.abs(b.x - a.x);
  const forward = b.x >= a.x;
  const c = forward && dxAbs < 96 ? Math.max(4, dxAbs / 2) : Math.max(48, dxAbs * 0.45);
  const r = (v: number) => Math.round(v * 10) / 10;
  return `M ${r(a.x)} ${r(a.y)} C ${r(a.x + c)} ${r(a.y)}, ${r(b.x - c)} ${r(b.y)}, ${r(b.x)} ${r(b.y)}`;
}

/** One SVG path through every point (a bezier per hop, horizontal tangents at each point). */
export function routePath(points: readonly Pt[], hop: (a: Pt, b: Pt) => string): string {
  const parts: string[] = [];
  for (let i = 1; i < points.length; i += 1) parts.push(hop(points[i - 1], points[i]));
  return parts.join(' ');
}
