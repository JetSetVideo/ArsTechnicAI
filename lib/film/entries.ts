// ─────────────────────────────────────────────────────────────────────────────
// R13 Film — entries ⇔ graph (lane CORE). Pure.
//   • reconcileFilmEntries: a wire into `media` ⇒ one entry for its card (appended, SPEC D6); wire gone ⇒ that card's
//     entries gone; a group entry whose group is gone ⇒ gone. Same doc back when nothing changes.
//   • resolveEntries: which pictures/videos each entry shows, LIVE (SPEC D4): a multi-picture Import → all pictures in
//     file order; a batch (`outputAll`) card → its last batch; otherwise the active version; a pinned `variantId`
//     → exactly that version. Video versions are clips (real length `meta.durationSec`, poster as thumb).
//     Groups → their cards in reading order with subgroup brackets (groupAssets.ts).
// ─────────────────────────────────────────────────────────────────────────────

import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { portPicture } from '@/lib/pipeline/nodePorts';
import { activeVariantIn } from '@/lib/pipeline/lineage';
import { groupCards, groupExists, groupTitle, type PositionOf } from './groupAssets';
import {
  clipKey, FILM_MEDIA_PORT, FILM_TYPE, filmDocOf, newEntryId, withFilmDoc,
  type ClipMedia, type FilmBracket, type FilmDoc, type FilmEntry,
} from './model';

/** A clip before timing (what the source shows). */
export interface FilmAsset {
  key: string;
  nodeId: string;
  variantId: string;
  media: ClipMedia;
  src: string;
  thumb?: string;
  label: string;
  groupPath: string[];
  /** Video length in seconds when probed (`meta.durationSec`). */
  durationSec?: number;
}

export interface ResolvedEntry {
  entry: FilmEntry;
  label: string;
  assets: FilmAsset[];
  brackets: FilmBracket[];
  missing: boolean;
}

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|avi)(\?|#|$)/i;

function metaStr(v: NodeVariant, key: string): string | undefined {
  const x = v.meta?.[key];
  return typeof x === 'string' && x.trim() ? x.trim() : undefined;
}

export function isVideoVariant(v: NodeVariant): boolean {
  if (v.meta?.kind === 'video') return true;
  const url = metaStr(v, 'url');
  return !!url && VIDEO_EXT.test(url);
}

function baseName(path: string | undefined): string | undefined {
  if (!path) return undefined;
  const name = path.split(/[\\/]/).pop()?.trim();
  return name || undefined;
}

/** File / picture label of a version (never "v3"). Undefined when the version carries no name. */
export function versionName(v: NodeVariant): string | undefined {
  return metaStr(v, 'name') ?? baseName(metaStr(v, 'path')) ?? baseName(metaStr(v, 'outputPath'))
    ?? (v.label && !/^v\d+$/i.test(v.label.trim()) && !/\bv\d+\b/.test(v.label) ? v.label.trim() : undefined);
}

/** True when the card hands over ALL its pictured versions (an Import, or a card set to send every version). */
export function carriesAllVersions(node: PipelineNode): boolean {
  return PIPELINE_NODE_DEFS[node.type]?.execution === 'import' || !!node.outputAll;
}

function hasMedia(v: NodeVariant, fromPort?: string): boolean {
  return isVideoVariant(v) || !!(fromPort ? portPicture(v, fromPort) : v.image);
}

/** Versions added within this many ms of each other belong to one import (one synchronous addVariant loop). */
export const IMPORT_BATCH_GAP_MS = 1000;

/**
 * An Import's pictures in play order. Each import adds its files in REVERSE (variants[0] = first file of the newest
 * import), so a later import would otherwise jump in front of the older files (SB-J4). Split the stack into imports
 * by `createdAt` gaps, then play the oldest import first, each in file order.
 */
export function importOrder(media: NodeVariant[]): NodeVariant[] {
  const batches: NodeVariant[][] = [];
  for (let i = media.length - 1; i >= 0; i -= 1) {
    const v = media[i];
    const head = batches[0];
    const prev = head?.[0];
    const gap = prev && typeof v.createdAt === 'number' && typeof prev.createdAt === 'number'
      ? v.createdAt - prev.createdAt : 0;
    if (head && gap <= IMPORT_BATCH_GAP_MS) head.unshift(v);
    else batches.unshift([v]);
  }
  return batches.reverse().flat();
}

/** The versions a card contributes to a film, in play order (SPEC D4). */
export function sourceVersions(node: PipelineNode, pinned?: string, fromPort?: string): NodeVariant[] {
  if (pinned) {
    const v = node.variants.find((item) => item.id === pinned);
    return v && hasMedia(v, fromPort) ? [v] : [];
  }
  const media = node.variants.filter((v) => hasMedia(v, fromPort));
  if (carriesAllVersions(node) && media.length > 1) {
    // Imports: file order inside each import batch, batches in import order (DF10 — a later import appends).
    // Batch cards stack newest first: last batch, oldest first.
    if (PIPELINE_NODE_DEFS[node.type]?.execution === 'import') return importOrder(media);
    const run = media[0] ? metaStr(media[0], 'batchRun') : undefined;
    const batch = run ? media.filter((v) => metaStr(v, 'batchRun') === run) : media;
    return [...batch].reverse();
  }
  const active = activeVariantIn(node);
  if (active && hasMedia(active, fromPort)) return [active];
  return media[0] ? [media[0]] : [];
}

/** Assets of one card. */
export function sourceAssets(node: PipelineNode, opts: { pinned?: string; fromPort?: string; groupPath?: string[] } = {}): FilmAsset[] {
  const versions = sourceVersions(node, opts.pinned, opts.fromPort);
  return versions.map((v, i) => {
    const video = isVideoVariant(v);
    const picture = opts.fromPort ? portPicture(v, opts.fromPort) : v.image;
    const duration = v.meta?.durationSec;
    const name = versionName(v) ?? (versions.length > 1 ? `${node.title} ${i + 1}` : node.title);
    return {
      key: clipKey(node.id, v.id),
      nodeId: node.id,
      variantId: v.id,
      media: video ? 'video' : 'image',
      src: video ? (metaStr(v, 'url') as string) : (picture as string),
      thumb: video ? (metaStr(v, 'poster') ?? v.image) : picture,
      label: name,
      groupPath: opts.groupPath ?? [],
      ...(video && typeof duration === 'number' && duration > 0 ? { durationSec: duration } : {}),
    };
  });
}

function mediaEdgesInto(filmId: string, edges: readonly PipelineEdge[]): PipelineEdge[] {
  return edges.filter((e) => e.to === filmId && e.toPort === FILM_MEDIA_PORT);
}

/** Entries follow wires and groups (see header). Same doc back when nothing changes. */
export function reconcileFilmEntries(
  doc: FilmDoc,
  filmId: string,
  nodes: readonly PipelineNode[],
  edges: readonly PipelineEdge[],
  newId: () => string = newEntryId,
): FilmDoc {
  const wired = mediaEdgesInto(filmId, edges);
  const wiredIds = new Set(wired.map((e) => e.from));
  const nodeIds = new Set(nodes.map((n) => n.id));
  let changed = false;
  const entries: FilmEntry[] = [];
  for (const entry of doc.entries) {
    const src = entry.source;
    const keep = src.kind === 'group'
      ? groupExists(nodes, src.id)
      : wiredIds.has(src.id) || (!!entry.unwired && nodeIds.has(src.id));
    if (!keep) { changed = true; continue; }
    if (src.kind === 'node' && entry.unwired && wiredIds.has(src.id)) {
      const { unwired: _drop, ...rest } = entry;
      entries.push(rest);
      changed = true;
      continue;
    }
    entries.push(entry);
  }
  const linked = new Set(entries.filter((e) => e.source.kind === 'node').map((e) => e.source.id));
  for (const edge of wired) {
    if (linked.has(edge.from) || !nodeIds.has(edge.from)) continue;
    linked.add(edge.from);
    entries.push({ id: newId(), source: { kind: 'node', id: edge.from }, timing: 'auto', transition: 'cut' });
    changed = true;
  }
  return changed ? { ...doc, entries } : doc;
}

/** Every Film node reconciled. Same array back when nothing changes. */
export function consistentFilmNodes(nodes: PipelineNode[], edges: readonly PipelineEdge[], newId?: () => string): PipelineNode[] {
  let out: PipelineNode[] | null = null;
  nodes.forEach((node, i) => {
    if (node.type !== FILM_TYPE) return;
    const doc = filmDocOf(node);
    const next = reconcileFilmEntries(doc, node.id, nodes, edges, newId);
    if (next === doc) return;
    out ??= [...nodes];
    out[i] = withFilmDoc(node, next);
  });
  return out ?? nodes;
}

function bracketsOf(assets: FilmAsset[]): FilmBracket[] {
  const out: FilmBracket[] = [];
  assets.forEach((a, i) => {
    const label = a.groupPath.join(' › ');
    if (!label) return;
    const last = out[out.length - 1];
    if (last && last.label === label && last.to === i - 1) last.to = i;
    else out.push({ label, from: i, to: i });
  });
  return out;
}

/** What each entry shows right now (SPEC D4), hidden clips removed. */
export function resolveEntries(
  doc: FilmDoc,
  filmId: string,
  nodes: readonly PipelineNode[],
  edges: readonly PipelineEdge[],
  opts: { positionOf?: PositionOf } = {},
): ResolvedEntry[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const wired = mediaEdgesInto(filmId, edges);
  return doc.entries.map((entry) => {
    const hidden = new Set(entry.hidden ?? []);
    let label: string;
    let assets: FilmAsset[];
    if (entry.source.kind === 'group') {
      label = groupTitle(nodes, entry.source.id);
      assets = groupCards(nodes, entry.source.id, { positionOf: opts.positionOf, skip: (n) => n.type === FILM_TYPE })
        .flatMap((card) => sourceAssets(card.node, { groupPath: card.path }));
    } else {
      const node = byId.get(entry.source.id);
      const sourceId = entry.source.id;
      label = node?.title ?? 'Missing card';
      const edge = wired.find((e) => e.from === sourceId);
      assets = node ? sourceAssets(node, { pinned: entry.variantId, fromPort: edge?.fromPort }) : [];
    }
    assets = assets.filter((a) => !hidden.has(a.key));
    return { entry, label, assets, brackets: bracketsOf(assets), missing: assets.length === 0 };
  });
}
