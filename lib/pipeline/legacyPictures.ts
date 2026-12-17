// ─────────────────────────────────────────────────────────────────────────────
// R15.2 lane INGEST (CH-9c, decision E3) — pure rules for LEGACY data-URL pictures.
//
// Old canvases (and the pre-R15.2 canvas drop) stored pictures inline as `data:image/…` URLs. A Character must not
// store those (STW-03), so a wired picture that is still a data URL used to be refused — and an already accepted
// wired ref was DROPPED (data loss). Now such a picture is promoted ONCE to a library file (`/generated/imp-…`) and the
// card version is rewritten to that URL; meanwhile the wired ref is kept and the Character says it is waiting.
//
//   legacyPicturesToPromote(nodes, edges)  → which versions to promote (Import cards + anything wired into refs)
//   waitingRefsOf(charId, nodes, edges)    → wired pictures of a Character still waiting for the library
//   promotedVariant(variant, file)         → the rewritten version (image = file URL, data moved, never re-labelled)
//   libraryNameFor(variant, title)         → a clean upload name ("imp-6b43…-Portrait.webp" → "Portrait.webp")
//   heldUploadFor(held, key)               → the copy the held-pictures recorder already uploaded (reuse, no new file)
// ─────────────────────────────────────────────────────────────────────────────

import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

/** Node types whose pictures are imports (their data URLs are legacy and are moved to the library). */
export const IMPORT_PICTURE_TYPES: ReadonlySet<string> = new Set(['import', 'image-import', 'moodboard-import']);
/** The Character input whose wired pictures become bible references (BIBLE_REFS_PORT, kept literal: no lib/bible import). */
const REFS_PORT = 'refs';

/** A picture stored inline (only these are promoted; blob: URLs die with the tab and cannot be). */
export function isDataPicture(url: unknown): url is string {
  return typeof url === 'string' && /^data:image\//i.test(url.trim());
}

/** A URL the library already serves (nothing to do). */
export function isLibraryUrl(url: unknown): boolean {
  return typeof url === 'string' && url.startsWith('/generated/');
}

export interface LegacyPicture {
  nodeId: string;
  variantId: string;
  /** The inline picture (kept until the server answered). */
  dataUrl: string;
  /** Upload name, e.g. "Portrait_Louis.webp". */
  name: string;
  /** Characters whose `refs` input carries this version (wired references waiting for it). */
  feeds: string[];
}

const frontOf = (n: PipelineNode) => n.variants.find((v) => v.id === n.activeVariantId) ?? n.variants[0];

/** Versions a wire into a Character's refs input carries (mirror of lib/bible/edit.ts `wiredBibleInputs`). */
function carriedVersions(src: PipelineNode): NodeVariant[] {
  const all = src.type === 'import' || !!src.outputAll;
  return (all ? src.variants : [frontOf(src)]).filter((v): v is NodeVariant => !!v);
}

const IMP_PREFIX = /^imp-[0-9a-f]{8,}-/i;

/**
 * The name to upload a legacy picture under: the version's own name/label, else the card title — without a library
 * prefix the label may already carry (an Explorer drag labelled the version with the file name "imp-<sha>-x.webp").
 */
export function libraryNameFor(v: Pick<NodeVariant, 'label' | 'meta'>, title?: string): string {
  const raw = (typeof v.meta?.name === 'string' && v.meta.name) || (v.label && !/^v\d+$/i.test(v.label) ? v.label : '') || title || 'picture';
  let name = raw.trim().replace(IMP_PREFIX, '');
  // Twice: the held recorder once produced "imp-afe2…-imp-6b43…-x.webp".
  name = name.replace(IMP_PREFIX, '');
  return name || 'picture';
}

/**
 * Every data-URL picture to move into the library, in canvas order: all pictures of Import cards (any kind), and any
 * other card's version carried by a wire into a Character's refs input. Each version once.
 */
export function legacyPicturesToPromote(nodes: PipelineNode[], edges: PipelineEdge[]): LegacyPicture[] {
  const out = new Map<string, LegacyPicture>();
  const add = (n: PipelineNode, v: NodeVariant, feeds?: string) => {
    if (!isDataPicture(v.image) || v.meta?.kind === 'video') return;
    const key = `${n.id}\u0000${v.id}`;
    const item = out.get(key) ?? { nodeId: n.id, variantId: v.id, dataUrl: v.image, name: libraryNameFor(v, n.title), feeds: [] };
    if (feeds && !item.feeds.includes(feeds)) item.feeds.push(feeds);
    out.set(key, item);
  };
  for (const n of nodes) if (IMPORT_PICTURE_TYPES.has(n.type)) for (const v of n.variants) add(n, v);
  for (const e of edges) {
    if (e.toPort !== REFS_PORT) continue;
    const to = nodes.find((n) => n.id === e.to);
    const src = nodes.find((n) => n.id === e.from);
    if (!to || !src || to.type !== 'character-profile') continue;
    for (const v of carriedVersions(src)) add(src, v, to.id);
  }
  return [...out.values()];
}

/** Names of the pictures wired into a Character's refs that are still data URLs ("1 picture waiting for the library"). */
export function waitingRefsOf(charId: string, nodes: PipelineNode[], edges: PipelineEdge[]): string[] {
  return legacyPicturesToPromote(nodes, edges).filter((p) => p.feeds.includes(charId)).map((p) => p.name);
}

/** A picture's name for people (toasts, history): no library prefix, no extension ("Portrait_Louis"). */
export function pictureDisplayName(name: string): string {
  const clean = libraryNameFor({ label: name }).replace(/\.[a-z0-9]{2,5}$/i, '').trim();
  return clean || 'picture';
}

/** One summary for N moved pictures (R15.2 FIX F1 / BRK2-05): "Moved Portrait to the library" / "3 pictures moved to the library". */
export function movedSummary(names: string[]): string {
  if (names.length === 1) return `Moved ${pictureDisplayName(names[0])} to the library`;
  return `${names.length} pictures moved to the library`;
}

/** One summary for N pictures that could not be moved (named Characters when they feed some). */
export function failedSummary(items: { name: string; feeds: string[] }[], charName: (id: string) => string): string {
  const chars = [...new Set(items.flatMap((i) => i.feeds))].map(charName);
  const what = items.length === 1 ? '1 picture' : `${items.length} pictures`;
  return chars.length ? `${what} could not be added to ${chars.join(', ')}` : `Could not move ${items.length === 1 ? pictureDisplayName(items[0].name) : what} to the library`;
}

/** Status words for a Character with pictures waiting / failed (card subtitle, panel). Empty when nothing to say. */
export function waitingLine(waiting: number, failed: { name: string; reason: string }[] = []): string {
  if (failed.length) return failed.length === 1 ? `1 picture could not be added: ${failed[0].reason}` : `${failed.length} pictures could not be added`;
  if (!waiting) return '';
  return waiting === 1 ? '1 picture waiting for the library…' : `${waiting} pictures waiting for the library…`;
}

/** What /api/import/picture answered (subset). */
export interface LibraryFile {
  url: string; name?: string; width?: number; height?: number; bytes?: number;
  originalWidth?: number; originalHeight?: number;
  masterUrl?: string; masterBytes?: number; masterFormat?: string;
  modelUrl?: string; modelWidth?: number; modelHeight?: number; modelBytes?: number;
}

/**
 * The version after its picture moved to the library: image = the file URL, size/name in meta, `promotedFrom` = the
 * content identity of the inline picture (R15.2 FIX F2: `sha256:<hex>` of the whole data URL; 'data' when unknown).
 * Label, id, createdAt and updatedAt are KEPT — the picture did not change, only where it lives (so nothing downstream
 * looks edited, and the wired ref that follows the version keeps its id).
 */
export function promotedVariant(v: NodeVariant, file: LibraryFile, from = 'data'): NodeVariant {
  const ingest = (v.meta?.ingest ?? {}) as { width?: number; height?: number };
  const meta: Record<string, unknown> = { ...(v.meta ?? {}), promotedFrom: from };
  meta.name = (typeof v.meta?.name === 'string' && v.meta.name) || file.name || libraryNameFor(v);
  const width = file.width ?? (typeof v.meta?.width === 'number' ? v.meta.width : ingest.width);
  const height = file.height ?? (typeof v.meta?.height === 'number' ? v.meta.height : ingest.height);
  if (width) meta.width = width;
  if (height) meta.height = height;
  for (const k of ['bytes', 'originalWidth', 'originalHeight', 'masterUrl', 'masterBytes', 'masterFormat', 'modelUrl', 'modelWidth', 'modelHeight', 'modelBytes'] as const) {
    if (file[k] !== undefined) meta[k] = file[k];
  }
  return { ...v, image: file.url, meta };
}

/**
 * Rewrite one version of one node (SAME array when nothing to do: unknown node/version, or no longer that data URL —
 * the user replaced it meanwhile). `params.file` follows when it held the same data URL (legacy Import cards).
 */
export function withPromotedPicture(nodes: PipelineNode[], nodeId: string, variantId: string, dataUrl: string, file: LibraryFile, from?: string): PipelineNode[] {
  let changed = false;
  const next = nodes.map((n) => {
    if (n.id !== nodeId) return n;
    const v = n.variants.find((x) => x.id === variantId);
    if (!v || v.image !== dataUrl) return n;
    changed = true;
    const params = n.params?.file === dataUrl ? { ...n.params, file: file.url } : n.params;
    return { ...n, params, variants: n.variants.map((x) => (x.id === variantId ? promotedVariant(x, file, from) : x)) };
  });
  return changed ? next : nodes;
}

/** The copy the held-pictures recorder already made of this data picture (record entry `key` = pictureKey(dataUrl)). */
export function heldUploadFor(held: readonly { key: string; src: string; gone?: boolean }[] | undefined, key: string): string | null {
  const hit = (held ?? []).find((h) => h.key === key && !h.gone && isLibraryUrl(h.src));
  return hit ? hit.src : null;
}
