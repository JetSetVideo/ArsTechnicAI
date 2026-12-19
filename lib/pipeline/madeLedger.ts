// ─────────────────────────────────────────────────────────────────────────────
// R19 P5 — the shared MADE LEDGER (lane LEDGER). Extracted from Generate (R16 FIX K1, R17 FIX M3) and Resize
// (R18 N4) with NO behaviour change; the Nano Banana 3 tools (runners/nb3.ts) use the same pieces.
//
// Two records say "this item was paid for":
//   • on the card — each version carries `meta.itemKey` (the item it made) + `meta.doneItems` (every item of its batch
//     saved so far, so a batch past the 24-version cap is still known) → `onCardKeys`;
//   • in the card's ledger — `params.__made = { of: <card id>, keys }` (outside versions: undo, deletes and the cap
//     never lose it) → `madeKeys` / `withMade`. A ledger key whose version is gone = made before, paid again if re-run.
// An item key hashes only what is SENT (never names, folders, titles), so renaming never re-pays.
//
// Pure + dependency-free (types only): safe for the store, the toolbar quote and every runner.
// ─────────────────────────────────────────────────────────────────────────────

import type { NodeVariant } from '@/types/pipeline';

/** Small stable hash (FNV-1a, base 36). The item/batch key hash of every ledger. */
export function hashKey(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  let h2 = 5381;
  for (let i = 0; i < text.length; i += 1) h2 = (Math.imul(h2, 33) ^ text.charCodeAt(i)) | 0;
  return `${(h >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

// ── The card's ledger (`params.__made`) ─────────────────────────────────────

/** R16 FIX K1: the node-level ledger of made item keys (outside versions: survives undo, deletes and the 24 cap). */
export const MADE_PARAM = '__made';
/** Oldest keys drop first past this many (≈ 30 bytes each). */
export const MADE_CAP = 2000;

/** The card's ledger (only when it was written for THIS card: a duplicated / pasted card starts empty). */
export function madeKeys(node: { id: string; params?: Record<string, unknown> }): string[] {
  const raw = node.params?.[MADE_PARAM] as { of?: unknown; keys?: unknown } | undefined;
  if (!raw || raw.of !== node.id || !Array.isArray(raw.keys)) return [];
  return raw.keys.filter((k): k is string => typeof k === 'string');
}

/**
 * R17 FIX M3 (BRK-03/04): the ledger keys written BEFORE R17 FIX code ran on this card — the only ones an R16
 * compatibility key may match. `r17` = the first key this code added (keys are appended in order, so every key before
 * it is older); no marker = every key is older; a marker no longer in the list (cap dropped it) = none is.
 */
export function madeKeysBefore17(node: { id: string; params?: Record<string, unknown> }): string[] {
  const keys = madeKeys(node);
  const mark = (node.params?.[MADE_PARAM] as { r17?: unknown } | undefined)?.r17;
  if (typeof mark !== 'string') return keys;
  const at = keys.indexOf(mark);
  return at < 0 ? [] : keys.slice(0, at);
}

/** The ledger with `keys` added (same object when nothing is new). Capped by count, oldest dropped. */
export function withMade(node: { id: string; params: Record<string, unknown> }, keys: readonly string[]): Record<string, unknown> {
  const have = madeKeys(node);
  const set = new Set(have);
  const add = keys.filter((k) => typeof k === 'string' && k && !set.has(k) && (set.add(k), true));
  if (!add.length) return node.params;
  const all = [...have, ...add];
  const prev = (node.params?.[MADE_PARAM] as { of?: unknown; r17?: unknown } | undefined);
  // M3: mark where the keys made by this code start (kept once set; `__made` is out of every key).
  const r17 = prev?.of === node.id && typeof prev.r17 === 'string' ? prev.r17 : add[0];
  return { ...node.params, [MADE_PARAM]: { of: node.id, keys: all.length > MADE_CAP ? all.slice(all.length - MADE_CAP) : all, r17 } };
}

// ── Which cards keep a ledger ───────────────────────────────────────────────

const LEDGER_TYPES = new Set<string>(['generate', 'image-expand']);

/**
 * R19 P5: card types whose versions carry item keys (Generate, Resize, and every type a keyed runner registers —
 * the NB3 tools register theirs in runners/nb3.ts). The store's `addVariant` / undo `carryMade` read this.
 */
export function keepsMadeLedger(type: string | undefined): boolean {
  return !!type && LEDGER_TYPES.has(type);
}

export function registerMadeLedger(...types: readonly string[]): void {
  for (const t of types) LEDGER_TYPES.add(t);
}

/** The ledger keys one new version adds (its `meta.itemKey`), or null for a card type that keeps no ledger. */
export function madeOfVersion(type: string | undefined, v: { meta?: Record<string, unknown> }): string[] | null {
  return keepsMadeLedger(type) && typeof v.meta?.itemKey === 'string' ? [v.meta.itemKey] : null;
}

// ── On the card (version meta) ──────────────────────────────────────────────

export const metaStr = (v: NodeVariant | undefined, k: string): string | undefined =>
  typeof v?.meta?.[k] === 'string' ? (v.meta[k] as string) : undefined;

export const metaList = (v: NodeVariant | undefined, k: string): string[] => {
  const raw = v?.meta?.[k];
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
};

/** Item keys whose picture is on the card: each kept version's own key + the `doneItems` it carries (24-cap safe). */
export function onCardKeys(variants: readonly NodeVariant[]): Set<string> {
  const on = new Set<string>();
  for (const v of variants) {
    const k = metaStr(v, 'itemKey');
    if (k) on.add(k);
    for (const d of metaList(v, 'doneItems')) on.add(d);
  }
  return on;
}

/**
 * One keyed item list against a card: what is on it (made, 0 calls), what is left to pay, and — of what is left — what
 * was made before and taken off the card (in the ledger, not on the card: paying it again is always asked first).
 * `up to date` = every item is on the card. Generic form of Generate's `pendingRun` / Resize's `resizeQuote` sets.
 */
export interface MadeState<T extends { key: string }> {
  made: T[];
  pending: T[];
  again: T[];
  upToDate: boolean;
}

export function madeState<T extends { key: string }>(
  node: { id: string; params?: Record<string, unknown>; variants?: readonly NodeVariant[] },
  items: readonly T[],
): MadeState<T> {
  const on = onCardKeys(node.variants ?? []);
  const made: T[] = [];
  const pending: T[] = [];
  for (const it of items) (on.has(it.key) ? made : pending).push(it);
  const ledger = pending.length ? new Set(madeKeys(node)) : new Set<string>();
  return { made, pending, again: ledger.size ? pending.filter((it) => ledger.has(it.key)) : [], upToDate: items.length > 0 && pending.length === 0 };
}

// ── Picture identity (what a picture IS, not which version holds it) ─────────

/** Same digest as canvasPictures `pictureKey` (kept here so the ledger stays dependency-free): FNV over the string. */
const DIGESTS = new Map<string, string>();
function srcDigest(src: string): string {
  // Memoised per string (data URLs are megabytes; quotes ask per store change). Oldest entry drops past 256.
  let d = DIGESTS.get(src);
  if (d) return d;
  d = `${src.length.toString(36)}-${hashKey(src)}`;
  if (DIGESTS.size >= 256) DIGESTS.delete(DIGESTS.keys().next().value as string);
  DIGESTS.set(src, d);
  return d;
}

/**
 * Content identity of a picture for an item key: `imp-<sha>` of an imported file, else a digest of the file URL /
 * data URL; a version with layers adds a digest of its layers (the run sends the flattened picture).
 * NB: Resize keeps its own R18 identity (runQuote `pictureIdentity`, pictureKey digest) — its keys must not move.
 */
export function pictureIdentityOf(v: { image?: unknown; layers?: unknown } | undefined, fallbackSrc?: string): string | undefined {
  const src = typeof v?.image === 'string' && v.image ? v.image : fallbackSrc ?? '';
  if (!src) return undefined;
  const imp = /(?:^|\/)imp-([0-9a-f]{16})-/.exec(src.split('?')[0]);
  const base = imp ? `imp:${imp[1]}` : `src:${srcDigest(src)}`;
  const layers = Array.isArray(v?.layers) && v.layers.length ? `+l:${hashKey(JSON.stringify(v.layers))}` : '';
  return base + layers;
}
