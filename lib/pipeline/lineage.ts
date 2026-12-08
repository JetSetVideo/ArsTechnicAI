/**
 * W7 D10 — Linked assets both ways (P-graph-1 ≡ P-critic-3).
 *
 * Pure: no store, no React. Given the graph, answer for one node (and one of its versions):
 *   - madeFrom: what this version came from — incoming wires ∪ `meta.from` of the version ∪ a source path
 *               that matches another node's saved file (Expand stamps `meta.source`, imports carry `meta.path`).
 *   - usedBy:   what consumes this node — outgoing wires ∪ every version on another node whose `meta.from`
 *               points here (so deleting the wire keeps the link).
 *   - versionOf / versions: derivations inside the same node (`parentVariantId`, or a same-node `meta.from`).
 * One hop only (no traversal), so cycles (A→B→A) are harmless.
 */
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

export type LineageVia = 'edge' | 'meta' | 'path';

export interface LineageRow {
  /** The OTHER node (source for madeFrom, consumer for usedBy). */
  nodeId: string;
  /** Version on the other node to open when the row is clicked (when known). */
  variantId?: string;
  /** Input port on the consuming side (this node for madeFrom, the other node for usedBy). */
  port?: string;
  /** Output port on the producing side, when a wire says so. */
  fromPort?: string;
  /** For usedBy: which of THIS node's versions the consumer used (from its meta.from). */
  ownVariantId?: string;
  /** Every source of evidence for the row, in order of discovery. */
  via: LineageVia[];
  /** Live wire id when one exists (lets the UI offer Disconnect). */
  edgeId?: string;
  /** The other node no longer exists (only possible for meta/path rows). */
  nodeMissing?: boolean;
  /** The named version no longer exists on the other node (evicted by the 24-cap or deleted). */
  variantMissing?: boolean;
}

export interface LinkedAssets {
  madeFrom: LineageRow[];
  usedBy: LineageRow[];
  /** Same-node parent of the version. */
  versionOf?: { variantId: string; missing: boolean };
  /** Same-node versions derived from the version. */
  versions: string[];
}

interface FromRef { nodeId: string; variantId?: string; port?: string }

/** `meta.from` read defensively (old drafts, hand-edited JSON). */
export function metaFromOf(variant: NodeVariant | undefined): FromRef[] {
  const raw = variant?.meta?.from;
  if (!Array.isArray(raw)) return [];
  const out: FromRef[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const { nodeId, variantId, port } = r as Record<string, unknown>;
    if (typeof nodeId !== 'string' || !nodeId) continue;
    out.push({
      nodeId,
      variantId: typeof variantId === 'string' && variantId ? variantId : undefined,
      port: typeof port === 'string' && port ? port : undefined,
    });
  }
  return out;
}

/** Active version as the inspector shows it: explicit active id, else newest (variants[0]). */
export function activeVariantIn(node: PipelineNode | undefined): NodeVariant | undefined {
  if (!node || node.variants.length === 0) return undefined;
  return node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
}

function stringMeta(v: NodeVariant, key: string): string | undefined {
  const x = v.meta?.[key];
  return typeof x === 'string' && x.trim() ? x.trim() : undefined;
}

/** File paths a version is saved as (its own output). */
function savedPathsOf(v: NodeVariant): string[] {
  return ['path', 'outputPath', 'url'].map((k) => stringMeta(v, k)).filter((x): x is string => !!x);
}

function rowKey(nodeId: string, port?: string): string {
  return `${nodeId}\u0000${port ?? ''}`;
}

/** Merge `row` into `rows` by (nodeId, port); a port-less meta ref merges into the first row of the same node. */
function upsert(rows: LineageRow[], row: LineageRow): void {
  let hit = rows.find((r) => rowKey(r.nodeId, r.port) === rowKey(row.nodeId, row.port));
  if (!hit) hit = rows.find((r) => r.nodeId === row.nodeId && (!r.port || !row.port));
  if (!hit) { rows.push({ ...row, via: [...row.via] }); return; }
  for (const v of row.via) if (!hit.via.includes(v)) hit.via.push(v);
  // Meta is more precise than a wire: it names the exact version.
  if (row.variantId && !hit.variantId) { hit.variantId = row.variantId; hit.variantMissing = row.variantMissing; }
  if (row.ownVariantId && !hit.ownVariantId) hit.ownVariantId = row.ownVariantId;
  if (row.port && !hit.port) hit.port = row.port;
  if (row.fromPort && !hit.fromPort) hit.fromPort = row.fromPort;
  if (row.edgeId && !hit.edgeId) hit.edgeId = row.edgeId;
}

export function linkedAssets(
  nodeId: string,
  nodes: PipelineNode[],
  edges: PipelineEdge[],
  variantId?: string,
): LinkedAssets {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const self = byId.get(nodeId);
  const variant = variantId ? self?.variants.find((v) => v.id === variantId) : activeVariantIn(self);

  // ── Made from ────────────────────────────────────────────────────────────
  const madeFrom: LineageRow[] = [];
  for (const ref of metaFromOf(variant)) {
    if (ref.nodeId === nodeId) continue; // same-node derivation → versionOf
    const other = byId.get(ref.nodeId);
    upsert(madeFrom, {
      nodeId: ref.nodeId,
      variantId: ref.variantId,
      port: ref.port,
      via: ['meta'],
      nodeMissing: !other || undefined,
      variantMissing: (other && ref.variantId && !other.variants.some((v) => v.id === ref.variantId)) || undefined,
    });
  }
  for (const e of edges) {
    if (e.to !== nodeId || e.from === nodeId) continue;
    const src = byId.get(e.from);
    if (!src) continue;
    upsert(madeFrom, {
      nodeId: e.from,
      variantId: activeVariantIn(src)?.id,
      port: e.toPort,
      fromPort: e.fromPort,
      edgeId: e.id,
      via: ['edge'],
    });
  }
  // Path stamp: a version saved from a source file that another node owns (Expand: meta.source).
  const sourcePath = variant ? stringMeta(variant, 'source') ?? stringMeta(variant, 'sourcePath') : undefined;
  if (sourcePath) {
    for (const n of nodes) {
      if (n.id === nodeId) continue;
      const v = n.variants.find((x) => savedPathsOf(x).includes(sourcePath));
      if (v) upsert(madeFrom, { nodeId: n.id, variantId: v.id, via: ['path'] });
    }
  }

  // ── Used by ──────────────────────────────────────────────────────────────
  const usedBy: LineageRow[] = [];
  for (const e of edges) {
    if (e.from !== nodeId || e.to === nodeId) continue;
    if (!byId.has(e.to)) continue;
    upsert(usedBy, { nodeId: e.to, port: e.toPort, fromPort: e.fromPort, edgeId: e.id, via: ['edge'] });
  }
  const ownPaths = new Set(self ? self.variants.flatMap(savedPathsOf) : []);
  for (const n of nodes) {
    if (n.id === nodeId) continue;
    for (const v of n.variants) {
      const refs = metaFromOf(v).filter((r) => r.nodeId === nodeId);
      for (const r of refs) {
        upsert(usedBy, { nodeId: n.id, variantId: v.id, port: r.port, ownVariantId: r.variantId, via: ['meta'] });
      }
      const src = stringMeta(v, 'source') ?? stringMeta(v, 'sourcePath');
      if (src && ownPaths.has(src) && refs.length === 0) {
        upsert(usedBy, { nodeId: n.id, variantId: v.id, via: ['path'] });
      }
    }
  }

  // ── Same-node versions ───────────────────────────────────────────────────
  let versionOf: LinkedAssets['versionOf'];
  const versions: string[] = [];
  if (self && variant) {
    const selfRef = metaFromOf(variant).find((r) => r.nodeId === nodeId && r.variantId && r.variantId !== variant.id);
    const parentId = variant.parentVariantId ?? selfRef?.variantId;
    if (parentId && parentId !== variant.id) {
      versionOf = { variantId: parentId, missing: !self.variants.some((v) => v.id === parentId) };
    }
    for (const v of self.variants) {
      if (v.id === variant.id) continue;
      const derived = v.parentVariantId === variant.id
        || metaFromOf(v).some((r) => r.nodeId === nodeId && r.variantId === variant.id);
      if (derived) versions.push(v.id);
    }
  }

  return { madeFrom, usedBy, versionOf, versions };
}

/** "v3 · label" for a version id on a node; "removed version" when it is gone. */
export function versionLabel(node: PipelineNode | undefined, variantId: string | undefined): string {
  if (!node || !variantId) return '';
  const v = node.variants.find((x) => x.id === variantId);
  if (!v) return 'removed version';
  const n = v.version ?? node.variants.length - node.variants.indexOf(v);
  return v.label && v.label !== `v${n}` ? `v${n} · ${v.label}` : `v${n}`;
}

/** Compact phrase for a row's evidence, for titles/tooltips. */
export function viaText(row: LineageRow): string {
  const parts: string[] = [];
  if (row.via.includes('edge')) parts.push('wired');
  if (row.via.includes('meta')) parts.push('recorded on the version');
  if (row.via.includes('path')) parts.push('same file');
  return parts.join(' · ');
}
