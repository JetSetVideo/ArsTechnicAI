// ─────────────────────────────────────────────────────────────────────────────
// Drawing Studio document model — PURE layer-tree operations (lane `layerwright`).
//
// Order convention (types.ts): `doc.layers` is bottom → top, and a group's
// children follow the group entry CONTIGUOUSLY, in pre-order:
//     [ paper, G, G/a (bottom), G/b, G/b/x, top ]
// i.e. the group's own entry sits at the BOTTOM of its block; the block's
// z-position in the parent is the group's slot. (The workshop model in
// lib/pipeline/layerTree.ts stores the group AFTER its subtree — do not mix.)
//
// Every op returns a new DrawDoc (unchanged layer objects are shared), bumps
// `updatedAt`, and returns the SAME doc reference when nothing changes, so the
// caller can skip an undo entry. No React, DOM or store imports.
// ─────────────────────────────────────────────────────────────────────────────

import type { DrawDoc, GroupLayer, Layer, LayerKind, RasterLayer, TextLayer, TextStyle } from '../types';

// ───────────────────────────── ids & time ─────────────────────────────

let fallbackCounter = 0;
export function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  fallbackCounter += 1;
  return `l-${Date.now().toString(36)}-${fallbackCounter.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Monotonic-ish clock: never goes backwards relative to the doc, so updatedAt always bumps. */
function stamp(doc: DrawDoc): number {
  return Math.max(Date.now(), doc.updatedAt + 1);
}

// ───────────────────────────── tree index ─────────────────────────────

const ROOT = '\u0000root';
const keyOf = (parentId: string | null) => (parentId === null ? ROOT : parentId);

interface Index {
  byId: Map<string, Layer>;
  pos: Map<string, number>;
  /** parent key → child ids bottom → top. */
  kids: Map<string, string[]>;
}

function indexDoc(doc: DrawDoc): Index {
  const byId = new Map<string, Layer>();
  const pos = new Map<string, number>();
  const kids = new Map<string, string[]>([[ROOT, []]]);
  doc.layers.forEach((layer, i) => {
    byId.set(layer.id, layer);
    pos.set(layer.id, i);
  });
  for (const layer of doc.layers) {
    const parent = layer.parentId !== null ? byId.get(layer.parentId) : undefined;
    const key = parent && parent.kind === 'group' ? parent.id : ROOT;
    const list = kids.get(key);
    if (list) list.push(layer.id);
    else kids.set(key, [layer.id]);
    if (layer.kind === 'group' && !kids.has(layer.id)) kids.set(layer.id, []);
  }
  return { byId, pos, kids };
}

function cloneKids(kids: Map<string, string[]>): Map<string, string[]> {
  return new Map([...kids].map(([k, v]) => [k, [...v]]));
}

/** Re-serialise a kids map in pre-order, fixing parentId where it changed (structural sharing otherwise). */
function serialize(kids: Map<string, string[]>, byId: Map<string, Layer>, now: number, touched?: Set<string>): Layer[] {
  const out: Layer[] = [];
  const visit = (key: string, parentId: string | null) => {
    for (const id of kids.get(key) ?? []) {
      let layer = byId.get(id);
      if (!layer) continue;
      if (layer.parentId !== parentId || touched?.has(id)) layer = { ...layer, parentId, updatedAt: now } as Layer;
      out.push(layer);
      if (layer.kind === 'group') visit(id, id);
    }
  };
  visit(ROOT, null);
  return out;
}

function parentKeyOf(index: Index, id: string): string {
  const layer = index.byId.get(id);
  if (!layer || layer.parentId === null) return ROOT;
  const parent = index.byId.get(layer.parentId);
  return parent && parent.kind === 'group' ? parent.id : ROOT;
}

/** Ids of `id` and everything below it in the tree (pre-order). */
export function subtreeIds(doc: DrawDoc, id: string): string[] {
  const i = doc.layers.findIndex((l) => l.id === id);
  if (i < 0) return [];
  const out = [id];
  const inside = new Set(out);
  for (let j = i + 1; j < doc.layers.length; j++) {
    const l = doc.layers[j];
    if (l.parentId !== null && inside.has(l.parentId)) {
      out.push(l.id);
      inside.add(l.id);
    } else break;
  }
  return out;
}

export function getLayer(doc: DrawDoc, id: string | null | undefined): Layer | undefined {
  if (!id) return undefined;
  return doc.layers.find((l) => l.id === id);
}

function ancestorsOf(doc: DrawDoc, id: string): Layer[] {
  const byId = new Map(doc.layers.map((l) => [l.id, l] as const));
  const out: Layer[] = [];
  const seen = new Set<string>([id]);
  let cur = byId.get(id);
  while (cur && cur.parentId !== null && !seen.has(cur.parentId)) {
    seen.add(cur.parentId);
    cur = byId.get(cur.parentId);
    if (cur) out.push(cur);
  }
  return out;
}

// ───────────────────────────── invariants ─────────────────────────────

/** Throws with a precise message when `doc` breaks the layer-array invariants. */
export function assertDocInvariants(doc: DrawDoc): void {
  const seen = new Map<string, Layer>();
  for (const l of doc.layers) {
    if (seen.has(l.id)) throw new Error(`duplicate layer id ${l.id}`);
    seen.set(l.id, l);
  }
  // Pre-order contiguity: a stack of open groups; each layer's parent must be on the stack.
  const stack: string[] = [];
  doc.layers.forEach((l, i) => {
    if (l.parentId !== null) {
      const p = seen.get(l.parentId);
      if (!p) throw new Error(`layer ${l.id} @${i}: parentId ${l.parentId} does not exist`);
      if (p.kind !== 'group') throw new Error(`layer ${l.id} @${i}: parent ${l.parentId} is not a group`);
    }
    while (stack.length && stack[stack.length - 1] !== l.parentId) stack.pop();
    if (l.parentId !== null && stack[stack.length - 1] !== l.parentId) {
      throw new Error(`layer ${l.id} @${i}: not contiguous after its group ${l.parentId}`);
    }
    if (l.kind === 'group') stack.push(l.id);
  });
  if (doc.activeLayerId !== null && !seen.has(doc.activeLayerId)) {
    throw new Error(`activeLayerId ${doc.activeLayerId} does not exist`);
  }
}

// ───────────────────────────── factories ─────────────────────────────

/** Minimal text style used when the caller passes none (the text lane's DEFAULT_TEXT_STYLE should normally be passed). */
export const FALLBACK_TEXT_STYLE: TextStyle = {
  fontId: 'system-sans', weight: 400, italic: false, underline: false, strike: false, size: 48, color: '#111111',
  letterSpacing: 0, lineHeight: 1.2, align: 'left', transform: 'none', stroke: null, shadow: null, glow: null,
  background: null, frenchSpacing: false,
};

function nextName(doc: DrawDoc, base: string): string {
  const re = new RegExp(`^${base} (\\d+)$`);
  let max = 0;
  for (const l of doc.layers) {
    const m = re.exec(l.name);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${base} ${max + 1}`;
}

function makeLayer(doc: DrawDoc, kind: LayerKind, patch: Partial<Layer> | undefined, now: number): Layer {
  const base = {
    id: newId(), parentId: null, visible: true, locked: false, alphaLocked: false, opacity: 1,
    blend: 'normal' as const, clipToBelow: false, createdAt: now, updatedAt: now,
  };
  if (kind === 'raster') {
    const l: RasterLayer = { ...base, kind: 'raster', name: nextName(doc, 'Layer'), x: 0, y: 0, width: doc.width, height: doc.height, origin: { by: 'user', at: now } };
    return { ...l, ...(patch as Partial<RasterLayer>), kind: 'raster' } as RasterLayer;
  }
  if (kind === 'text') {
    const w = Math.round(doc.width * 0.6), h = Math.round(doc.height * 0.2);
    const l: TextLayer = {
      ...base, kind: 'text', name: nextName(doc, 'Text'), text: '', lang: 'en',
      box: { x: Math.round((doc.width - w) / 2), y: Math.round((doc.height - h) / 2), w, h },
      style: FALLBACK_TEXT_STYLE, origin: { by: 'user', at: now },
    };
    const merged = { ...l, ...(patch as Partial<TextLayer>), kind: 'text' } as TextLayer;
    if (!(patch as Partial<TextLayer> | undefined)?.name && merged.text.trim()) merged.name = merged.text.trim().slice(0, 32);
    return merged;
  }
  const g: GroupLayer = { ...base, kind: 'group', name: nextName(doc, 'Group'), collapsed: false, passThrough: true };
  return { ...g, ...(patch as Partial<GroupLayer>), kind: 'group' } as GroupLayer;
}

export function createDoc(o: { width: number; height: number; name?: string; background?: string | null; source?: DrawDoc['source'] }): DrawDoc {
  const now = Date.now();
  const width = Math.max(1, Math.round(o.width));
  const height = Math.max(1, Math.round(o.height));
  const shell: DrawDoc = {
    v: 1, id: newId(), name: o.name ?? 'Untitled', width, height,
    background: o.background === undefined ? '#ffffff' : o.background,
    layers: [], activeLayerId: null, selection: null, createdAt: now, updatedAt: now,
    ...(o.source ? { source: o.source } : {}),
  };
  const layer = makeLayer(shell, 'raster', { name: 'Layer 1' }, now);
  return { ...shell, layers: [layer], activeLayerId: layer.id };
}

// ───────────────────────────── ops ─────────────────────────────

/**
 * Insert a new layer. Position: `at.into` → top of that group; `at.above` → directly above that layer
 * (and its subtree) in the same parent; default → above the active layer, or the top of the active
 * group when the active layer is a group (Photoshop). The new layer becomes active.
 */
export function addLayer<K extends LayerKind>(
  doc: DrawDoc, kind: K, patch?: Partial<Extract<Layer, { kind: K }>>, at?: { above?: string; into?: string },
): { doc: DrawDoc; layer: Extract<Layer, { kind: K }> } {
  const now = stamp(doc);
  const index = indexDoc(doc);
  const draft = makeLayer(doc, kind, patch as Partial<Layer>, now);
  const layer = (index.byId.has(draft.id) ? { ...draft, id: newId() } : draft) as Layer;
  const kids = cloneKids(index.kids);
  if (layer.kind === 'group') kids.set(layer.id, []);

  let parentKey = ROOT;
  let slot = kids.get(ROOT)!.length; // top of root
  const intoGroup = at?.into ? index.byId.get(at.into) : undefined;
  const aboveId = at?.above ?? (at?.into ? undefined : doc.activeLayerId ?? undefined);
  const above = aboveId ? index.byId.get(aboveId) : undefined;
  if (intoGroup && intoGroup.kind === 'group') {
    parentKey = intoGroup.id;
    slot = kids.get(parentKey)!.length;
  } else if (above && !at?.above && above.kind === 'group') {
    parentKey = above.id;
    slot = kids.get(parentKey)!.length;
  } else if (above) {
    parentKey = parentKeyOf(index, above.id);
    slot = kids.get(parentKey)!.indexOf(above.id) + 1;
  }
  kids.get(parentKey)!.splice(slot, 0, layer.id);
  const byId = new Map(index.byId).set(layer.id, layer);
  const layers = serialize(kids, byId, now);
  const placed = layers.find((l) => l.id === layer.id)!;
  return { doc: { ...doc, layers, activeLayerId: placed.id, updatedAt: now }, layer: placed as Extract<Layer, { kind: K }> };
}

const FROZEN_KEYS = new Set(['id', 'kind', 'parentId', 'createdAt']);

/** Shallow patch (id, kind, parentId, createdAt are ignored — use moveLayer to re-parent). Same doc back if nothing changes. */
export function updateLayer(doc: DrawDoc, id: string, patch: Partial<Layer>): DrawDoc {
  const i = doc.layers.findIndex((l) => l.id === id);
  if (i < 0) return doc;
  const cur = doc.layers[i] as unknown as Record<string, unknown>;
  const clean: Record<string, unknown> = {};
  let changed = false;
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    if (FROZEN_KEYS.has(k) || k === 'updatedAt') continue;
    clean[k] = v;
    if (cur[k] !== v) changed = true;
  }
  if (!changed) return doc;
  const now = stamp(doc);
  if (typeof clean.opacity === 'number') clean.opacity = Math.min(1, Math.max(0, clean.opacity as number));
  const layers = doc.layers.slice();
  layers[i] = { ...(doc.layers[i] as object), ...clean, updatedAt: now } as Layer;
  return { ...doc, layers, updatedAt: now };
}

/** Remove layers (a group takes its subtree). The active layer falls to the nearest survivor below, else above. */
export function removeLayers(doc: DrawDoc, ids: string[]): DrawDoc {
  const doomed = new Set<string>();
  for (const id of ids) for (const s of subtreeIds(doc, id)) doomed.add(s);
  if (!doomed.size) return doc;
  const now = stamp(doc);
  const layers = doc.layers.filter((l) => !doomed.has(l.id));
  let active = doc.activeLayerId;
  if (active !== null && doomed.has(active)) {
    const at = doc.layers.findIndex((l) => l.id === active);
    active = null;
    for (let j = at - 1; j >= 0; j--) if (!doomed.has(doc.layers[j].id)) { active = doc.layers[j].id; break; }
    if (active === null) for (let j = at + 1; j < doc.layers.length; j++) if (!doomed.has(doc.layers[j].id)) { active = doc.layers[j].id; break; }
  }
  const sel = doc.selection;
  return { ...doc, layers, activeLayerId: active, updatedAt: now, selection: sel };
}

function isInside(doc: DrawDoc, id: string, ancestorId: string): boolean {
  return ancestorsOf(doc, id).some((a) => a.id === ancestorId);
}

/**
 * Move a layer (with its subtree). `above`/`below` → beside that layer in ITS parent; `into` → top of a group;
 * `toTop` → top of the root. Refused (same doc back) for unknown ids, a non-group `into`, or a target
 * inside the moved subtree (a group cannot go into its own descendant).
 */
export function moveLayer(doc: DrawDoc, id: string, to: { above?: string; below?: string; into?: string; toTop?: boolean }): DrawDoc {
  const index = indexDoc(doc);
  if (!index.byId.has(id)) return doc;
  const targetId = to.into ?? to.above ?? to.below;
  if (targetId !== undefined) {
    const target = index.byId.get(targetId);
    if (!target || targetId === id || isInside(doc, targetId, id)) return doc;
    if (to.into !== undefined && target.kind !== 'group') return doc;
  } else if (!to.toTop) return doc;

  const kids = cloneKids(index.kids);
  const fromKey = parentKeyOf(index, id);
  const fromList = kids.get(fromKey)!;
  const fromSlot = fromList.indexOf(id);
  fromList.splice(fromSlot, 1);
  let key: string;
  let slot: number;
  if (to.into !== undefined) { key = to.into; slot = kids.get(key)!.length; }
  else if (to.above !== undefined) { key = parentKeyOf(index, to.above); slot = kids.get(key)!.indexOf(to.above) + 1; }
  else if (to.below !== undefined) { key = parentKeyOf(index, to.below); slot = kids.get(key)!.indexOf(to.below); }
  else { key = ROOT; slot = kids.get(ROOT)!.length; }
  if (key === fromKey && slot === fromSlot) return doc;
  kids.get(key)!.splice(slot, 0, id);
  const now = stamp(doc);
  const layers = serialize(kids, index.byId, now);
  if (layers.every((l, i) => l === doc.layers[i])) return doc;
  return { ...doc, layers, updatedAt: now };
}

/**
 * Wrap layers in a new group. Members keep their relative z-order; ids nested under another member are
 * carried by that member. The group takes the slot (and parent) of the topmost member. No ids → an empty
 * group above the active layer. The group becomes active.
 */
export function groupLayers(doc: DrawDoc, ids: string[], name?: string): { doc: DrawDoc; group: GroupLayer } {
  const index = indexDoc(doc);
  const wanted = new Set(ids.filter((id) => index.byId.has(id)));
  const members = [...wanted]
    .filter((id) => !ancestorsOf(doc, id).some((a) => wanted.has(a.id)))
    .sort((a, b) => index.pos.get(a)! - index.pos.get(b)!);
  if (!members.length) {
    const r = addLayer(doc, 'group', name ? { name } : undefined);
    return { doc: r.doc, group: r.layer };
  }
  const now = stamp(doc);
  const group = makeLayer(doc, 'group', name ? { name } : undefined, now) as GroupLayer;
  const kids = cloneKids(index.kids);
  const top = members[members.length - 1];
  const topKey = parentKeyOf(index, top);
  const topList = kids.get(topKey)!;
  topList.splice(topList.indexOf(top), 1, group.id);
  for (const m of members.slice(0, -1)) {
    const list = kids.get(parentKeyOf(index, m))!;
    list.splice(list.indexOf(m), 1);
  }
  kids.set(group.id, members);
  const byId = new Map(index.byId).set(group.id, group);
  const layers = serialize(kids, byId, now);
  const placed = layers.find((l) => l.id === group.id) as GroupLayer;
  return { doc: { ...doc, layers, activeLayerId: placed.id, updatedAt: now }, group: placed };
}

/** Dissolve a group: its children take its slot in its parent, order kept. Same doc for a non-group. */
export function ungroup(doc: DrawDoc, groupId: string): DrawDoc {
  const index = indexDoc(doc);
  const g = index.byId.get(groupId);
  if (!g || g.kind !== 'group') return doc;
  const now = stamp(doc);
  const kids = cloneKids(index.kids);
  const children = kids.get(groupId) ?? [];
  const key = parentKeyOf(index, groupId);
  const list = kids.get(key)!;
  list.splice(list.indexOf(groupId), 1, ...children);
  kids.delete(groupId);
  const byId = new Map(index.byId);
  byId.delete(groupId);
  const layers = serialize(kids, byId, now);
  let active = doc.activeLayerId;
  if (active === groupId) active = children.length ? children[children.length - 1] : (layers[Math.max(0, (index.pos.get(groupId) ?? 0) - 1)]?.id ?? null);
  return { ...doc, layers, activeLayerId: active, updatedAt: now };
}

/**
 * Duplicate a layer and its subtree directly above the original (same parent). Only the root copy is
 * renamed "<name> copy". `idMap` maps every old id → new id so the caller can copy surfaces.
 */
export function duplicateLayer(doc: DrawDoc, id: string): { doc: DrawDoc; layer: Layer; idMap: Record<string, string> } {
  const ids = subtreeIds(doc, id);
  if (!ids.length) throw new Error(`duplicateLayer: no layer ${id}`);
  const now = stamp(doc);
  const idMap: Record<string, string> = {};
  for (const old of ids) idMap[old] = newId();
  const start = doc.layers.findIndex((l) => l.id === id);
  const block = doc.layers.slice(start, start + ids.length);
  const copies = block.map((l, i) => {
    const c = { ...l, id: idMap[l.id], parentId: i === 0 ? l.parentId : idMap[l.parentId!], createdAt: now, updatedAt: now } as Layer;
    if (i === 0) {
      c.name = `${l.name} copy`;
      c.origin = { by: 'copy', at: now, fromLayerId: l.id };
    }
    return c;
  });
  const layers = [...doc.layers.slice(0, start + ids.length), ...copies, ...doc.layers.slice(start + ids.length)];
  return { doc: { ...doc, layers, activeLayerId: copies[0].id, updatedAt: now }, layer: copies[0], idMap };
}

export function setActive(doc: DrawDoc, id: string | null): DrawDoc {
  if (doc.activeLayerId === id) return doc;
  if (id !== null && !doc.layers.some((l) => l.id === id)) return doc;
  return { ...doc, activeLayerId: id, updatedAt: stamp(doc) };
}

/** Direct children, bottom → top (`null` = root). */
export function childrenOf(doc: DrawDoc, groupId: string | null): Layer[] {
  const index = indexDoc(doc);
  return (index.kids.get(keyOf(groupId)) ?? []).map((id) => index.byId.get(id)!);
}

export function isEffectivelyVisible(doc: DrawDoc, id: string): boolean {
  const l = getLayer(doc, id);
  return !!l && l.visible && ancestorsOf(doc, id).every((a) => a.visible);
}

export function isEffectivelyLocked(doc: DrawDoc, id: string): boolean {
  const l = getLayer(doc, id);
  return !!l && (l.locked || ancestorsOf(doc, id).some((a) => a.locked));
}

/** 0 at the root, +1 per enclosing group; -1 for an unknown id. */
export function depthOf(doc: DrawDoc, id: string): number {
  if (!getLayer(doc, id)) return -1;
  return ancestorsOf(doc, id).length;
}

/** The layer directly below `id` in its parent (the Merge Down target), or undefined. */
export function siblingBelow(doc: DrawDoc, id: string): Layer | undefined {
  const l = getLayer(doc, id);
  if (!l) return undefined;
  const sibs = childrenOf(doc, l.parentId);
  const i = sibs.findIndex((s) => s.id === id);
  return i > 0 ? sibs[i - 1] : undefined;
}

/** Replace one layer object wholesale (same id & position) — used by rasterise/merge/trim. */
export function replaceLayer(doc: DrawDoc, layer: Layer): DrawDoc {
  const i = doc.layers.findIndex((l) => l.id === layer.id);
  if (i < 0) return doc;
  const now = stamp(doc);
  const layers = doc.layers.slice();
  layers[i] = { ...layer, parentId: doc.layers[i].parentId, updatedAt: now } as Layer;
  return { ...doc, layers, updatedAt: now };
}
