// R19 FIX integrate (P-CUT-1, BRK-11) — the Cut card's PIECE LIST: every saved piece reaches the next card.
// A Cut card keeps 256 versions (CUT_VARIANT_CAP); pieces the cap pushes off the card are kept in `node.pieceList`
// (compact copies: no paramsSnapshot, no layers, no doneItems — the made ledger lives in the kept versions and
// `params.__made`). Every reader of an "all versions" wire (store inputs/allPictures, toolbar quote, Resize quote,
// Generate plan) asks `carriedVariants(src)` = kept versions + the piece list, so a 300-piece Cut hands on 300.
// Pure, types only.
import type { NodeVariant, PipelineNode } from '@/types/pipeline';

/** Most pieces the list keeps past the kept versions (oldest drop first). 4 pictures at the per-picture max. */
export const PIECE_LIST_MAX = 4096;

/** A dropped version as the list keeps it (what the next card reads: picture, name, size, origin, piece meta). */
export function compactPiece(v: NodeVariant): NodeVariant {
  const meta = v.meta ? { ...v.meta } : undefined;
  if (meta) delete meta.doneItems;
  const { paramsSnapshot: _p, ...rest } = v as NodeVariant & { paramsSnapshot?: unknown };
  void _p;
  return { ...rest, layers: [], ...(meta ? { meta } : {}) } as NodeVariant;
}

/** The piece list after `dropped` (newest first, as they left the card) went off a Cut card. Pictures only. */
export function withDroppedPieces(list: readonly NodeVariant[] | undefined, dropped: readonly NodeVariant[]): NodeVariant[] | undefined {
  const add = dropped.filter((v) => !!v.image).map(compactPiece);
  if (!add.length) return list ? [...list] : undefined;
  const ids = new Set(add.map((v) => v.id));
  const all = [...add, ...(list ?? []).filter((v) => !ids.has(v.id))];
  return all.length > PIECE_LIST_MAX ? all.slice(0, PIECE_LIST_MAX) : all;
}

const CARRIED = new WeakMap<readonly NodeVariant[], { list: readonly NodeVariant[]; out: NodeVariant[] }>();

/**
 * Every version an "all versions" wire from this card carries: the kept versions, then (Cut) the saved pieces past
 * the cap. Same array as `node.variants` when there is no piece list; memoised per (variants, pieceList) identity.
 */
export function carriedVariants(node: Pick<PipelineNode, 'variants'> & { pieceList?: readonly NodeVariant[] }): NodeVariant[] {
  const list = node.pieceList;
  if (!list?.length) return node.variants;
  const hit = CARRIED.get(node.variants);
  if (hit && hit.list === list) return hit.out;
  const kept = new Set(node.variants.map((v) => v.id));
  const out = [...node.variants, ...list.filter((v) => !kept.has(v.id))];
  CARRIED.set(node.variants, { list, out });
  return out;
}
