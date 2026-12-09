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
  /** The drawn parent plate (null/undefined = top level). Wires route inside their own plate. */
  parentId?: string | null;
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

/** Vertical distance between two widgets on one edge (× scale): a label pill (≈17 px) sits on each socket's own
 *  baseline, so neighbours need label height + air, and a diamond (≈20 px tall) never touches the label above it. */
export const PORT_SLOT_GAP = 24;

/** Widgets stay readable below 100 % zoom: counter-scaled up to 1.8× (never shrunk above 100 %). */
export function portScale(zoom: number): number {
  return Math.min(1.8, Math.max(1, 1 / (zoom || 1)));
}
/** Below the header, so the first widget never covers the header tools. */
export const PORT_SLOT_TOP = 18;
export const PORT_SLOT_BOTTOM = 16;
/** Folded plates: widgets may use the whole edge (they sit outside the border, the header tools inside). */
export const PORT_FOLD_INSET = 14;
/** Widget centre sits this far OUTSIDE the border (× scale), clear of the cards' own port dots. */
export const PORT_OUTSET = 5;
/** A widget lined up with a nested one right beside it sits at least this far from the nested border's notch (× scale). */
export const PORT_STEP_X = 18;

/**
 * Places widgets along one plate edge: each as close as possible to its wanted y (straight inner
 * wires), at least `gap` apart, inside [top, bottom]. Input must be sorted by wanted y. When they
 * do not fit: 'spread' squeezes them evenly over the edge; 'extend' keeps the gap and runs on past
 * `bottom`.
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
  /** Bundled only because the expanded widgets do not fit on this edge (zoom in / unfold to see each). */
  autoBundled?: boolean;
  /** The plate is folded (its cards are hidden). */
  folded: boolean;
  x: number;
  y: number;
  /** Distinct port types behind the widget, in first-seen order. */
  types: string[];
  /** Expanded: the port label; bundled: the count as text. */
  label: string;
  /** The next border on the same line carries the wire right beside it: its label (or ring) says it. */
  labelHidden?: boolean;
  /** A notch ON the border: an outer widget right beside it on the same line carries the socket and the label. */
  compact?: boolean;
  /** Tooltip / aria: every inner port behind the widget. */
  title: string;
  /** Inner ports behind the widget (1 when expanded). */
  count: number;
  /** Links passing through. */
  linkIds: string[];
}

/** A point a wire passes: a card port or a border widget. */
export interface WirePoint extends Pt {
  /** Card id (card port) or plate id (border widget): that box never blocks the wire's first/last few px. */
  owner?: string;
  /** The drawn plate the point sits in (null = canvas). */
  region: string | null;
}

export interface PortRoute {
  linkId: string;
  type: string;
  /** Source point, every border widget in order, target point. */
  points: WirePoint[];
  widgetKeys: string[];
}

/** A drawn card: wires do not run behind it. `region` = innermost drawn plate holding it. */
export interface CardBox extends Rect {
  id: string;
  region: string | null;
}

export interface GroupPortsInput {
  links: readonly PortLink[];
  /** The node's group chain, outermost first; [] when free; null when the node is unknown. */
  chainOf: (nodeId: string) => readonly string[] | null;
  plates: ReadonlyMap<string, PortPlateRect>;
  /** A card port's drawn point. `side` 'out' = an output (link source). */
  portOf: (nodeId: string, portId: string, side: PortSide) => CardPort | null;
  /** Drawn cards (obstacles for widget lanes). */
  cards?: readonly CardBox[];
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
  /** The card port on this side (used when there is no deeper border on the way). */
  port: Pt | null;
  /** The adjacent deeper border on the same side (placed first): the widget lines up with it. */
  inner?: string;
  type: string;
  name: string;
  label: string;
}

const widgetKey = (groupId: string, side: PortSide, inner: string) => `${groupId}|${side}|${inner}`;

/** Innermost drawn plate of a chain (null = free). */
function regionOfChain(chain: readonly string[], plates: ReadonlyMap<string, PortPlateRect>): string | null {
  for (let i = chain.length - 1; i >= 0; i -= 1) if (plates.has(chain[i])) return chain[i];
  return null;
}

export function layoutGroupPorts({ links, chainOf, plates, portOf, cards = [], scale = 1 }: GroupPortsInput): GroupPortsLayout {
  const s = Math.max(1, scale);
  const gap = PORT_SLOT_GAP * s;
  /** Two widgets on borders closer than this (x) would overlap: the outer one lines up or steps aside. */
  const near = 30 * s;
  const hidden = new Set<string>();
  const plans: { link: PortLink; crossing: Crossing; src: CardPort; dst: CardPort; srcRegion: string | null; dstRegion: string | null }[] = [];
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
    plans.push({ link, crossing: { ...crossing, exits, entries }, src, dst, srcRegion: regionOfChain(fromChain, plates), dstRegion: regionOfChain(toChain, plates) });
    exits.forEach((g, k) => {
      ask(g, 'out', {
        linkId: link.id, innerKey: `${link.from}:${link.fromPort}`, type: src.type || link.type,
        name: `${src.cardTitle} · ${src.label}`, label: src.label,
        port: k === 0 && !crossing.fromFold ? src : null,
        ...(k > 0 ? { inner: exits[k - 1] } : {}),
      });
    });
    entries.forEach((g, k) => {
      ask(g, 'in', {
        linkId: link.id, innerKey: `${link.to}:${link.toPort}`, type: dst.type || link.type,
        name: `${dst.cardTitle} · ${dst.label}`, label: dst.label,
        port: k === entries.length - 1 && !crossing.toFold ? dst : null,
        ...(k < entries.length - 1 ? { inner: entries[k + 1] } : {}),
      });
    });
  }

  const widgets: PortWidget[] = [];
  const widgetOf = new Map<string, PortWidget>(); // `${group}|${side}|${linkId}` → widget
  /** Outer widget key → the nested widget it lines up with (same line, right beside it). */
  const pinnedTo = new Map<string, PortWidget>();
  // Deepest plates first: an outer border whose edge runs right beside an inner one lines up with it.
  const order = [...requests.entries()].sort((a, b) => (plates.get(b[0].split('|')[0])!.depth ?? 0) - (plates.get(a[0].split('|')[0])!.depth ?? 0));
  for (const [k, list] of order) {
    const [groupId, sideRaw] = k.split('|');
    const side = sideRaw as PortSide;
    const plate = plates.get(groupId)!;
    const outset = PORT_OUTSET * s;
    let edgeX = side === 'in' ? plate.x - outset : plate.x + plate.w + outset;
    // A subplate's widget never sits outside its parent's border (a folded subplate can be wider than its open self).
    const parent = plate.parentId ? plates.get(plate.parentId) : undefined;
    if (parent) {
      edgeX = side === 'in'
        ? Math.max(edgeX, Math.min(plate.x, parent.x + 4 * s))
        : Math.min(edgeX, Math.max(plate.x + plate.w, parent.x + parent.w - 4 * s));
    }
    const top = plate.collapsed ? plate.y + PORT_FOLD_INSET * s : plate.y + plate.header + PORT_SLOT_TOP * s;
    const bottom = plate.collapsed ? plate.y + plate.h - PORT_FOLD_INSET * s : plate.y + plate.h - PORT_SLOT_BOTTOM * s;
    const lane = lanesInside(plate, plates, cards, 12 * s);
    // What each request lines up with: the nested widget on its way, else its card port.
    const aim = (r: Request): { at: Pt | null; pin: PortWidget | null } => {
      const w = r.inner ? widgetOf.get(`${r.inner}|${side}|${r.linkId}`) ?? null : null;
      if (w) return { at: w, pin: Math.abs(w.x - edgeX) < near ? w : null };
      return { at: r.port, pin: null };
    };
    // The straight line between the border and the inner point (x range) — cards / subplates must not cut it.
    const rayOf = (at: Pt): [number, number] => (side === 'in' ? [plate.x, at.x] : [at.x, plate.x + plate.w]);
    const wantOf = (r: Request): number | null => {
      const { at, pin } = aim(r);
      if (!at) return null;
      if (pin || plate.collapsed) return at.y;
      return lane.nearest(at.y, ...rayOf(at), top, bottom);
    };
    const group = (bundleAll: boolean) => {
      const slots = new Map<string, Request[]>();
      for (const r of list) {
        const inner = !bundleAll && plate.open ? r.innerKey : 'bundle';
        const sl = slots.get(inner);
        if (sl) sl.push(r); else slots.set(inner, [r]);
      }
      return [...slots.entries()].map(([inner, reqs]) => {
        const wants = reqs.map(wantOf).filter((v): v is number => v !== null);
        const mean = wants.length ? wants.reduce((a, b) => a + b, 0) / wants.length : null;
        const pins = reqs.map((r) => aim(r).pin).filter((w): w is PortWidget => !!w);
        const pin = pins.length ? pins.reduce((best, w) => (mean !== null && Math.abs(w.y - mean) < Math.abs(best.y - mean) ? w : best)) : null;
        // One inner point (expanded): its straight line must stay free wherever the widget ends up.
        const first = aim(reqs[0]).at;
        const free = !pin && !plate.collapsed && first && reqs.every((r) => aim(r).at === first || (aim(r).at?.x === first.x && aim(r).at?.y === first.y))
          ? (y: number) => lane.free(y, ...rayOf(first)) : undefined;
        const edges = first && !plate.collapsed ? lane.edges(...rayOf(first)) : [];
        return { inner, reqs, innerKeys: [...new Set(reqs.map((r) => r.innerKey))], want: pin ? pin.y : mean, pin, free, edges };
      });
    };
    let entries = group(false);
    // Expanded widgets that cannot keep a readable gap on this edge fold into one bundle.
    const autoBundled = entries.length > 1 && (entries.length - 1) * gap > bottom - top;
    if (autoBundled) entries = group(true);
    // Folded plates (no inner points): centre the column on the edge.
    const unplaced = entries.filter((e) => e.want === null);
    unplaced.forEach((e, i) => { e.want = (top + bottom) / 2 + (i - (unplaced.length - 1) / 2) * gap; });
    entries.sort((a, b) => a.want! - b.want! || (a.inner < b.inner ? -1 : a.inner > b.inner ? 1 : 0));
    const partners = new Set(entries.map((e) => e.pin?.key).filter(Boolean));
    const blocked = widgets.filter((w) => w.side === side && Math.abs(w.x - edgeX) < near && !partners.has(w.key)).map((w) => w.y);
    const ys = placeSlots(entries.map((e) => ({ want: e.want!, pinned: !!e.pin, free: e.free, edges: e.edges })), top, bottom, gap, blocked);
    entries.forEach((e, i) => {
      const types = [...new Set(e.reqs.map((r) => r.type))];
      const names = [...new Set(e.reqs.map((r) => r.name))];
      const bundled = e.inner === 'bundle';
      const y = Math.round(ys[i]);
      // Lined up with the nested widget right beside it: one straight line through both borders (no kink). The
      // nested one shrinks to a notch ON its border (see below), this one keeps clear of it.
      const lined = e.pin && Math.abs(e.pin.y - y) < 1 ? e.pin : null;
      let x = edgeX;
      if (lined) {
        const innerPlate = plates.get(lined.groupId)!;
        const notchX = side === 'out' ? innerPlate.x + innerPlate.w : innerPlate.x;
        // Clear of the notch, but close enough to its own border that the wire still crosses it at the socket.
        // A ring (bundle) is wider than a diamond: it steps a little further.
        const reach = 11.5 * s;
        const step = (e.inner === 'bundle' ? PORT_STEP_X + 3 : PORT_STEP_X) * s;
        x = side === 'out'
          ? Math.max(edgeX, Math.min(notchX + step, plate.x + plate.w + reach))
          : Math.min(edgeX, Math.max(notchX - step, plate.x - reach));
      }
      const w: PortWidget = {
        key: widgetKey(groupId, side, e.inner),
        groupId,
        side,
        bundled,
        ...(autoBundled ? { autoBundled: true } : {}),
        folded: plate.collapsed,
        x,
        y,
        types,
        label: bundled ? String(e.innerKeys.length) : e.reqs[0].label,
        title: `${side === 'in' ? 'In' : 'Out'}: ${names.join(', ')}`,
        count: e.innerKeys.length,
        linkIds: [...new Set(e.reqs.map((r) => r.linkId))],
      };
      widgets.push(w);
      if (lined) pinnedTo.set(w.key, lined);
      for (const r of e.reqs) widgetOf.set(`${groupId}|${side}|${r.linkId}`, w);
    });
  }

  // A nested widget with an outer one lined up right beside it shrinks to a notch ON its own border.
  for (const inner of pinnedTo.values()) {
    const p = plates.get(inner.groupId)!;
    inner.labelHidden = true;
    inner.compact = true;
    inner.x = inner.side === 'out' ? p.x + p.w : p.x;
  }

  const routes = new Map<string, PortRoute>();
  for (const { link, crossing, src, dst, srcRegion, dstRegion } of plans) {
    const points: WirePoint[] = [];
    const keys: string[] = [];
    if (!crossing.fromFold) points.push({ x: src.x, y: src.y, owner: link.from, region: srcRegion });
    const at = (g: string, side: PortSide) => {
      const w = widgetOf.get(`${g}|${side}|${link.id}`);
      if (w) { points.push({ x: w.x, y: w.y, owner: g, region: plates.get(g)?.parentId ?? null }); keys.push(w.key); }
    };
    for (const g of crossing.exits) at(g, 'out');
    for (const g of crossing.entries) at(g, 'in');
    if (!crossing.toFold) points.push({ x: dst.x, y: dst.y, owner: link.to, region: dstRegion });
    if (points.length >= 2) routes.set(link.id, { linkId: link.id, type: link.type, points, widgetKeys: keys });
  }

  // Two widgets on one line side by side name the same wire twice: keep only the outer label (the inner one would
  // run under the outer socket). Same for a chain of expanded widgets of the same port a little further apart.
  const byKey = new Map(widgets.map((w) => [w.key, w]));
  const innerOf = (w: PortWidget) => w.key.slice(w.groupId.length + w.side.length + 2);
  for (const r of routes.values()) {
    for (let i = 0; i + 1 < r.widgetKeys.length; i += 1) {
      const a = byKey.get(r.widgetKeys[i])!;
      const b = byKey.get(r.widgetKeys[i + 1])!;
      if (a.side !== b.side || a.bundled || b.bundled || innerOf(a) !== innerOf(b)) continue;
      if (Math.abs(a.x - b.x) > 120 * s) continue;
      (a.side === 'out' ? a : b).labelHidden = true;
    }
  }
  return { widgets, routes, hidden };
}

/**
 * Free horizontal lanes inside `plate`: a straight line between x0 and x1 at y must keep `clear` from the cards and
 * subplates it passes.
 */
function lanesInside(plate: PortPlateRect, plates: ReadonlyMap<string, PortPlateRect>, cards: readonly CardBox[], clear: number) {
  const boxes: Rect[] = [
    ...[...plates.values()].filter((p) => (p.parentId ?? null) === plate.id),
    ...cards.filter((c) => c.region === plate.id),
  ];
  const spans = (x0: number, x1: number) => {
    const lo = Math.min(x0, x1) + 1;
    const hi = Math.max(x0, x1) - 1;
    return boxes.filter((b) => b.x < hi && b.x + b.w > lo).map((b) => [b.y - clear, b.y + b.h + clear] as const);
  };
  const free = (y: number, x0: number, x1: number) => !spans(x0, x1).some(([a, b]) => y > a && y < b);
  const edges = (x0: number, x1: number) => spans(x0, x1).flatMap(([a, b]) => [a, b]);
  return {
    free,
    edges,
    /** `want` when its line is free, else the closest free y just above / below what blocks it. */
    nearest(want: number, x0: number, x1: number, top: number, bottom: number): number {
      if (free(want, x0, x1)) return want;
      const candidates = edges(x0, x1).filter((y) => y >= top && y <= bottom && free(y, x0, x1));
      if (!candidates.length) return want;
      return candidates.reduce((best, y) => (Math.abs(y - want) < Math.abs(best - want) ? y : best));
    },
  };
}

/**
 * Greedy slots on one edge: pinned items first, then by wanted y; each takes the free y closest to its want that is
 * ≥ gap from every placed / blocked y, inside [top, bottom], and (when it has one) keeps its straight line free.
 */
export function placeSlots(
  items: readonly { want: number; pinned?: boolean; free?: (y: number) => boolean; edges?: readonly number[] }[],
  top: number, bottom: number, gap = PORT_SLOT_GAP, blocked: readonly number[] = [],
): number[] {
  const placed = [...blocked];
  const out: number[] = new Array(items.length);
  const order = items.map((_, i) => i).sort((a, b) => Number(!!items[b].pinned) - Number(!!items[a].pinned) || items[a].want - items[b].want);
  for (const i of order) {
    const it = items[i];
    const seeds = [it.want, top, bottom, ...(it.edges ?? []), ...placed];
    const cands = new Set<number>();
    for (const v of seeds) for (let k = -items.length - 1; k <= items.length + 1; k += 1) cands.add(v + k * gap);
    const room = (y: number) => y >= top - 0.5 && y <= bottom + 0.5 && placed.every((p) => Math.abs(p - y) >= gap - 0.5);
    const pick = (ok: (y: number) => boolean) => {
      let best: number | null = null;
      for (const y of cands) if (ok(y) && (best === null || Math.abs(y - it.want) < Math.abs(best - it.want))) best = y;
      return best;
    };
    const y = pick((v) => room(v) && (!it.free || it.free(v))) ?? pick(room) ?? Math.min(bottom, Math.max(top, it.want));
    placed.push(y);
    out[i] = y;
  }
  return out;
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

// ── Wire drawing ────────────────────────────────────────────────────────────

/**
 * One hop of a routed wire. Long forward hops use the canvas curve (`edgePath` maths); short ones
 * (card port → its own border, border → nested border) get a short tangent so they don't loop back.
 */
export function hopPath(a: Pt, b: Pt): string {
  const [c1, c2] = hopControls(a, b);
  const r = (v: number) => Math.round(v * 10) / 10;
  return `M ${r(a.x)} ${r(a.y)} C ${r(c1.x)} ${r(c1.y)}, ${r(c2.x)} ${r(c2.y)}, ${r(b.x)} ${r(b.y)}`;
}

function hopControls(a: Pt, b: Pt): [Pt, Pt] {
  const dxAbs = Math.abs(b.x - a.x);
  const forward = b.x >= a.x;
  const c = forward && dxAbs < 96 ? Math.max(4, dxAbs / 2) : Math.max(48, dxAbs * 0.45);
  return [{ x: a.x + c, y: a.y }, { x: b.x - c, y: b.y }];
}

/** One SVG path through every point (a bezier per hop, horizontal tangents at each point). */
export function routePath(points: readonly Pt[], hop: (a: Pt, b: Pt) => string): string {
  const parts: string[] = [];
  for (let i = 1; i < points.length; i += 1) parts.push(hop(points[i - 1], points[i]));
  return parts.join(' ');
}

export interface Rect { x: number; y: number; w: number; h: number }
interface Box { id: string; x0: number; y0: number; x1: number; y1: number }

/** Everything a wire must respect while it runs inside `region`: that plate's inside and the boxes in it. */
export interface WireWorld {
  plates: ReadonlyMap<string, PortPlateRect>;
  /** Cards to keep wires out from behind (omit for free canvas wires). */
  cards?: readonly CardBox[];
  /** Border widgets: a wire never runs through a socket it does not pass through. */
  widgets?: readonly PortWidget[];
  scale?: number;
}

const depthOf = (world: WireWorld, region: string | null) => (region === null ? -1 : world.plates.get(region)?.depth ?? 0);

/** The inside of a plate below its header (wires never run over the header tools). */
function insideOf(p: PortPlateRect): Box {
  return { id: p.id, x0: p.x, y0: p.y + p.header, x1: p.x + p.w, y1: p.y + p.h };
}

function sceneOf(world: WireWorld, region: string | null, withCards: boolean, ends: readonly Pt[] = []): { container: Box | null; obstacles: Box[]; soft: Box[] } {
  const plate = region ? world.plates.get(region) : undefined;
  const container = plate ? insideOf(plate) : null;
  const obstacles: Box[] = [];
  for (const p of world.plates.values()) {
    if ((p.parentId ?? null) === region && p.id !== region) obstacles.push({ id: p.id, x0: p.x, y0: p.y, x1: p.x + p.w, y1: p.y + p.h });
  }
  if (withCards) for (const c of world.cards ?? []) if (c.region === region) obstacles.push({ id: c.id, x0: c.x, y0: c.y, x1: c.x + c.w, y1: c.y + c.h });
  // Sockets the wire does not pass through: avoided when there is room (tight gutters may have none).
  const soft: Box[] = [];
  const s = Math.max(1, world.scale ?? 1);
  const [a, b] = ends;
  for (const w of world.widgets ?? []) {
    if (ends.some((e) => Math.abs(e.x - w.x) < 0.5 && Math.abs(e.y - w.y) < 0.5)) continue;
    // A widget on an end's own line right beside it carries the same port (a fan-out splits there): not in the way.
    if (a && Math.abs(w.y - a.y) < 0.5 && w.x >= a.x && w.x - a.x < 60 * s) continue;
    if (b && Math.abs(w.y - b.y) < 0.5 && w.x <= b.x && b.x - w.x < 60 * s) continue;
    const r = 11 * s;
    soft.push({ id: `widget:${w.key}`, x0: w.x - r, y0: w.y - r, x1: w.x + r, y1: w.y + r });
    // Its label pill (opaque, above the wires) sits outside the plate on the socket's line: a wire under it vanishes.
    if (!w.bundled && !w.labelHidden && !w.compact) {
      const lw = (Math.min(150, w.label.length * 6.2 + 14) + 13) * s;
      const h = 10 * s;
      soft.push(w.side === 'in'
        ? { id: `label:${w.key}`, x0: w.x - lw, y0: w.y - h, x1: w.x, y1: w.y + h }
        : { id: `label:${w.key}`, x0: w.x, y0: w.y - h, x1: w.x + lw, y1: w.y + h });
    }
  }
  return { container, obstacles, soft };
}

/**
 * The SVG path of a wire through `points` (card port → border widgets → card port). Each hop runs inside the
 * deeper plate of its two ends: the canvas curve when it stays clear of that plate's border, of subplates and of
 * cards it does not touch; otherwise a rounded orthogonal path through the gutters around them.
 */
export function wirePath(points: readonly WirePoint[], world: WireWorld): string {
  const parts: string[] = [];
  for (let i = 1; i < points.length; i += 1) parts.push(hopWire(points[i - 1], points[i], world));
  return parts.join(' ');
}

export function hopWire(a: WirePoint, b: WirePoint, world: WireWorld, shape: 'hop' | 'edge' = 'hop'): string {
  const region = depthOf(world, a.region) >= depthOf(world, b.region) ? a.region : b.region;
  const s = Math.max(1, world.scale ?? 1);
  const scene = sceneOf(world, region, true, [a, b]);
  const bez = shape === 'hop' ? hopControls(a, b) : edgeControls(a, b);
  const curve = shape === 'hop' ? hopPath(a, b) : `M ${a.x} ${a.y} C ${bez[0].x} ${bez[0].y}, ${bez[1].x} ${bez[1].y}, ${b.x} ${b.y}`;
  if (curveClear(a, b, bez, scene.container, [...scene.obstacles, ...scene.soft], 12 * s)) return curve;
  const route = orthoRoute(a, b, scene.container, scene.obstacles, { soft: scene.soft })
    ?? orthoRoute(a, b, scene.container, sceneOf(world, region, false).obstacles, { soft: scene.soft });
  return route ? roundedPath(route, 14) : curve;
}

function edgeControls(a: Pt, b: Pt): [Pt, Pt] {
  const dx = Math.max(48, Math.abs(b.x - a.x) * 0.45);
  return [{ x: a.x + dx, y: a.y }, { x: b.x - dx, y: b.y }];
}

const insideBox = (x: number, y: number, r: Box, m = 0) => x > r.x0 - m && x < r.x1 + m && y > r.y0 - m && y < r.y1 + m;

/**
 * Does the bezier a→b (controls c) stay inside `container` (leaving only right at an end that sits outside it, i.e.
 * through that end's widget) and out of every obstacle except the boxes its ends belong to?
 */
export function curveClear(a: WirePoint, b: WirePoint, c: [Pt, Pt], container: Box | null, obstacles: readonly Box[], tol: number): boolean {
  const N = 48;
  const aOut = container ? !insideBox(a.x, a.y, container) : false;
  const bOut = container ? !insideBox(b.x, b.y, container) : false;
  for (let i = 1; i < N; i += 1) {
    const t = i / N;
    const u = 1 - t;
    const x = u * u * u * a.x + 3 * u * u * t * c[0].x + 3 * u * t * t * c[1].x + t * t * t * b.x;
    const y = u * u * u * a.y + 3 * u * u * t * c[0].y + 3 * u * t * t * c[1].y + t * t * t * b.y;
    if (container && !insideBox(x, y, container)) {
      const nearA = aOut && Math.hypot(x - a.x, y - a.y) < tol;
      const nearB = bOut && Math.hypot(x - b.x, y - b.y) < tol;
      if (!nearA && !nearB) return false;
    }
    for (const o of obstacles) {
      if (!insideBox(x, y, o, 2)) continue;
      if (o.id === a.owner && Math.hypot(x - a.x, y - a.y) < 28) continue;
      if (o.id === b.owner && Math.hypot(x - b.x, y - b.y) < 28) continue;
      return false;
    }
  }
  return true;
}

/**
 * Orthogonal route a → b that leaves a heading right and enters b heading right, stays inside `container` (an end
 * outside it reaches it along its own horizontal line: through its widget) and out of every obstacle. Lanes run
 * through the middle of the gaps between boxes (gutters) or a little outside them. Fewest bends, then shortest.
 * Null when there is no way through.
 */
export function orthoRoute(a: WirePoint, b: WirePoint, container: Box | null, obstaclesIn: readonly Box[], opts: { margin?: number; around?: number; bend?: number; soft?: readonly Box[] } = {}): Pt[] | null {
  const m = opts.margin ?? 3;
  const around = opts.around ?? 36;
  const bend = opts.bend ?? 60;
  /** Soft boxes (sockets): crossing one costs this much — taken only when there is no other way. */
  const soft = opts.soft ?? [];
  const softCost = (x0: number, y0: number, x1: number, y1: number) => {
    let c = 0;
    const lx = Math.min(x0, x1), hx = Math.max(x0, x1), ly = Math.min(y0, y1), hy = Math.max(y0, y1);
    for (const o of soft) if (lx < o.x1 && hx > o.x0 && ly < o.y1 && hy > o.y0) c += 400;
    return c;
  };
  // Only boxes near the two ends matter (keeps the grid small on big canvases).
  const span = { x0: Math.min(a.x, b.x) - 600, y0: Math.min(a.y, b.y) - 600, x1: Math.max(a.x, b.x) + 600, y1: Math.max(a.y, b.y) + 600 };
  const obstacles = obstaclesIn.filter((o) => o.x1 > span.x0 && o.x0 < span.x1 && o.y1 > span.y0 && o.y0 < span.y1).slice(0, 60)
    .map((o) => ({ ...o, x0: o.x0 - m, y0: o.y0 - m, x1: o.x1 + m, y1: o.y1 + m }));
  const aOut = container ? !insideBox(a.x, a.y, container) : false;
  const bOut = container ? !insideBox(b.x, b.y, container) : false;
  const lanes = (lo: (o: Box) => number, hi: (o: Box) => number, ends: number[], c0?: number, c1?: number) => {
    const raw = [...obstacles.flatMap((o) => [lo(o), hi(o)]), ...(c0 !== undefined ? [c0, c1!] : [])].sort((p, q) => p - q);
    const out = new Set<number>(ends);
    for (let i = 1; i < raw.length; i += 1) if (raw[i] - raw[i - 1] > 1) out.add((raw[i] + raw[i - 1]) / 2);
    for (const o of obstacles) { out.add(lo(o) - around); out.add(hi(o) + around); }
    const v = [...out];
    return (c0 !== undefined ? v.filter((x) => ends.includes(x) || (x > c0 && x < c1!)) : v).sort((p, q) => p - q);
  };
  // Lanes beside sockets/labels only near the two ends' box (they cost grid size; far ones only add cost).
  const near = { x0: Math.min(a.x, b.x) - 200, y0: Math.min(a.y, b.y) - 200, x1: Math.max(a.x, b.x) + 200, y1: Math.max(a.y, b.y) + 200 };
  const softNear = soft.filter((o) => o.x1 > near.x0 && o.x0 < near.x1 && o.y1 > near.y0 && o.y0 < near.y1);
  const xs = lanes((o) => o.x0, (o) => o.x1, [a.x, b.x, ...softNear.flatMap((o) => [o.x0 - 2, o.x1 + 2])], container?.x0, container?.x1);
  // A hop that must turn back still leaves / enters heading right: lanes just past each end.
  for (const x of [a.x + 24, b.x - 24]) if (!xs.includes(x) && (!container || (x > container.x0 && x < container.x1))) xs.push(x);
  xs.sort((p, q) => p - q);
  const ys = lanes((o) => o.y0, (o) => o.y1, [a.y, b.y, ...softNear.flatMap((o) => [o.y0 - 2, o.y1 + 2])], container?.y0, container?.y1);
  const ia = xs.indexOf(a.x); const ja = ys.indexOf(a.y);
  const ib = xs.indexOf(b.x); const jb = ys.indexOf(b.y);
  const W = xs.length; const H = ys.length;
  if (W * H > 40000) return null;
  // Runs squeezed against a border or a box (≤ 14 px off) read as part of that border: they cost 2.5× their length,
  // so long runs take the wide channels between card columns and only the last bit uses a tight gutter.
  const tight = (x0: number, y0: number, x1: number, y1: number) => {
    const vertical = x0 === x1;
    const lo = vertical ? Math.min(y0, y1) : Math.min(x0, x1);
    const hi = vertical ? Math.max(y0, y1) : Math.max(x0, x1);
    const at = vertical ? x0 : y0;
    let d = Infinity;
    if (container) d = vertical ? Math.min(at - container.x0, container.x1 - at) : Math.min(at - container.y0, container.y1 - at);
    for (const o of obstacles) {
      const [s0, s1, e0, e1] = vertical ? [o.y0, o.y1, o.x0, o.x1] : [o.x0, o.x1, o.y0, o.y1];
      if (s1 <= lo || s0 >= hi) continue;
      if (at <= e0) d = Math.min(d, e0 - at);
      else if (at >= e1) d = Math.min(d, at - e1);
    }
    return d < 14 ? 1.5 * (hi - lo) : 0;
  };
  // On an end's own line, next to it: its box does not block, and the container may be left (towards that end).
  const exempt = (x: number, y: number, o: Box | null) => {
    if (y === a.y && x >= a.x && x <= a.x + 2 * m + 4 && (o === null ? false : o.id === a.owner)) return true;
    if (y === b.y && x <= b.x && x >= b.x - 2 * m - 4 && (o === null ? false : o.id === b.owner)) return true;
    return false;
  };
  const inContainer = (x: number, y: number) => {
    if (!container) return true;
    if (insideBox(x, y, container) || (x >= container.x0 && x <= container.x1 && y >= container.y0 && y <= container.y1)) return true;
    if (aOut && y === a.y && x >= a.x && x <= container.x0 + 1) return true;
    if (bOut && y === b.y && x <= b.x && x >= container.x1 - 1) return true;
    return false;
  };
  const freePt = (x: number, y: number) => inContainer(x, y) && !obstacles.some((o) => insideBox(x, y, o) && !exempt(x, y, o));
  const segFree = (x0: number, y0: number, x1: number, y1: number) => {
    if (!freePt(x0, y0) || !freePt(x1, y1)) return false;
    const lx = Math.min(x0, x1), hx = Math.max(x0, x1), ly = Math.min(y0, y1), hy = Math.max(y0, y1);
    for (const o of obstacles) {
      const crosses = y0 === y1 ? (y0 > o.y0 && y0 < o.y1 && lx < o.x1 && hx > o.x0) : (x0 > o.x0 && x0 < o.x1 && ly < o.y1 && hy > o.y0);
      if (!crosses) continue;
      // Exempt only the few px of an end's own line beside its own box.
      if (y0 === y1 && o.id === a.owner && y0 === a.y && lx >= a.x && hx <= a.x + 2 * m + 4) continue;
      if (y0 === y1 && o.id === b.owner && y0 === b.y && hx <= b.x && lx >= b.x - 2 * m - 4) continue;
      if (y0 === y1 && (o.id === a.owner || o.id === b.owner)) {
        // Partial overlap of an end's line with its own box: allowed only outside the box.
        const own = o.id === a.owner ? a : b;
        if (y0 === own.y && ((own === a && lx >= o.x1 - 2 * m) || (own === b && hx <= o.x0 + 2 * m))) continue;
      }
      return false;
    }
    return true;
  };
  // Dijkstra over (node, heading). Headings: 0 E, 1 W, 2 S, 3 N.
  const N = W * H * 4;
  const dist = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const heap: [number, number][] = [];
  const push = (d: number, st: number) => {
    heap.push([d, st]);
    let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let k = i;
        if (l < heap.length && heap[l][0] < heap[k][0]) k = l;
        if (r < heap.length && heap[r][0] < heap[k][0]) k = r;
        if (k === i) break;
        [heap[k], heap[i]] = [heap[i], heap[k]]; i = k;
      }
    }
    return top;
  };
  const st = (i: number, j: number, h: number) => ((j * W + i) << 2) | h;
  const start = st(ia, ja, 0);
  dist[start] = 0;
  push(0, start);
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const goal = st(ib, jb, 0);
  while (heap.length) {
    const [d, cur] = pop();
    if (d > dist[cur]) continue;
    if (cur === goal) break;
    const h = cur & 3; const node = cur >> 2; const i = node % W; const j = (node - i) / W;
    for (let nh = 0; nh < 4; nh += 1) {
      if ((h ^ 1) === nh) continue; // no U-turn
      if (cur === start && nh !== 0) continue; // leave a heading right
      const ni = i + DIRS[nh][0]; const nj = j + DIRS[nh][1];
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      if (ni === ib && nj === jb && nh !== 0) continue; // enter b heading right
      if (!segFree(xs[i], ys[j], xs[ni], ys[nj])) continue;
      const nd = d + Math.abs(xs[ni] - xs[i]) + Math.abs(ys[nj] - ys[j]) + (nh !== h ? bend : 0) + (soft.length ? softCost(xs[i], ys[j], xs[ni], ys[nj]) : 0) + tight(xs[i], ys[j], xs[ni], ys[nj]);
      const ns = st(ni, nj, nh);
      if (nd < dist[ns]) { dist[ns] = nd; prev[ns] = cur; push(nd, ns); }
    }
  }
  if (!Number.isFinite(dist[goal])) return null;
  const path: Pt[] = [];
  for (let cur = goal; cur !== -1; cur = prev[cur]) {
    const node = cur >> 2; const i = node % W; const j = (node - i) / W;
    path.push({ x: xs[i], y: ys[j] });
  }
  path.reverse();
  // Drop collinear points.
  const out: Pt[] = [path[0]];
  for (let i = 1; i < path.length - 1; i += 1) {
    const p = out[out.length - 1]; const q = path[i]; const r = path[i + 1];
    if ((p.x === q.x && q.x === r.x) || (p.y === q.y && q.y === r.y)) continue;
    out.push(q);
  }
  out.push(path[path.length - 1]);
  return out;
}

/** A polyline with rounded corners (radius ≤ half of each neighbouring segment). */
export function roundedPath(pts: readonly Pt[], radius: number): string {
  const f = (v: number) => Math.round(v * 10) / 10;
  if (pts.length < 2) return '';
  let d = `M ${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const p = pts[i - 1], q = pts[i], n = pts[i + 1];
    const l1 = Math.hypot(q.x - p.x, q.y - p.y), l2 = Math.hypot(n.x - q.x, n.y - q.y);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    const a = { x: q.x + ((p.x - q.x) / (l1 || 1)) * r, y: q.y + ((p.y - q.y) / (l1 || 1)) * r };
    const b = { x: q.x + ((n.x - q.x) / (l2 || 1)) * r, y: q.y + ((n.y - q.y) / (l2 || 1)) * r };
    d += ` L ${f(a.x)} ${f(a.y)} Q ${f(q.x)} ${f(q.y)}, ${f(b.x)} ${f(b.y)}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L ${f(last.x)} ${f(last.y)}`;
}
