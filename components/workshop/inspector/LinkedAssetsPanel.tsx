/**
 * W7 D10 — "Made from" / "Used by" (P-graph-1 ≡ P-critic-3). Every row is a button: it selects the other node,
 * picks the exact version when the lineage names one, and pans the canvas just enough to show the card.
 */
import React, { useMemo } from 'react';
import { ArrowDownRight, ArrowUpLeft, FileText, GitBranch, Image as ImageIcon, X } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { activeVariantIn, linkedAssets, versionLabel, viaText, type LineageRow } from '@/lib/pipeline/lineage';
import { usableCanvasRect } from '../flow/useViewGlide';
import css from './Inspector.module.css';

/** Select a node (and version) from the inspector, then pan so its card is visible beside the inspector. */
export function goToLinked(nodeId: string, variantId?: string): void {
  const st = usePipelineStore.getState();
  if (!st.nodes.some((n) => n.id === nodeId)) return;
  st.select(nodeId);
  if (variantId && st.nodes.find((n) => n.id === nodeId)?.variants.some((v) => v.id === variantId)) {
    st.selectVariant(nodeId, variantId);
  }
  if (typeof document === 'undefined' || typeof requestAnimationFrame === 'undefined') return;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const root = document.querySelector<HTMLElement>('[aria-roledescription="canvas"]');
    const el = root?.querySelector<HTMLElement>(`[data-node][data-node-id="${CSS.escape(nodeId)}"]`);
    if (!root || !el) return;
    const u = usableCanvasRect(root);
    const box = el.getBoundingClientRect();
    const pad = 16;
    const shift = (lo: number, hi: number, a: number, b: number) => {
      if (b - a > hi - lo) return (lo + hi) / 2 - (a + b) / 2;
      if (a < lo) return lo - a;
      if (b > hi) return hi - b;
      return 0;
    };
    const dx = shift(u.left + pad, u.right - pad, box.left, box.right);
    const dy = shift(u.top + pad, u.bottom - pad, box.top, box.bottom);
    if (dx === 0 && dy === 0) return;
    const vp = usePipelineStore.getState().viewport;
    usePipelineStore.getState().setViewport({ ...vp, x: vp.x + dx, y: vp.y + dy });
  }));
}

const Row: React.FC<{
  row: LineageRow;
  dir: 'from' | 'to';
  other?: PipelineNode;
  self: PipelineNode;
  onDisconnect?: (edgeId: string) => void;
}> = ({ row, dir, other, self, onDisconnect }) => {
  const shown = other
    ? (row.variantId ? other.variants.find((v) => v.id === row.variantId) : undefined) ?? (dir === 'from' ? activeVariantIn(other) : undefined)
    : undefined;
  const title = other?.title ?? 'Removed node';
  const vLabel = other && row.variantId ? versionLabel(other, row.variantId) : '';
  const ownLabel = dir === 'to' && row.ownVariantId ? versionLabel(self, row.ownVariantId) : '';
  const port = row.port ? (dir === 'from' ? `→ ${row.port}` : `into ${row.port}`) : '';
  const sub = [vLabel, ownLabel && `uses ${ownLabel}`, port, row.via.includes('edge') ? '' : 'wire removed'].filter(Boolean).join(' · ');
  const disabled = !other;
  return (
    <li className={css.linkItem}>
      <button
        type="button"
        className={css.linkRow}
        aria-disabled={disabled || undefined}
        data-lineage-row={dir}
        data-lineage-node={row.nodeId}
        title={disabled ? 'This node was deleted' : `Select ${title}${vLabel ? ` (${vLabel})` : ''} — ${viaText(row)}`}
        onClick={() => { if (!disabled) goToLinked(row.nodeId, row.variantId); }}
      >
        {shown?.image
          ? <img className={css.linkThumb} src={shown.image} alt="" />
          : <span className={css.linkIcon} aria-hidden="true">{shown?.text ? <FileText size={12} /> : <ImageIcon size={12} />}</span>}
        <span className={css.linkText}>
          <span className={css.linkTitle}>{title}</span>
          {sub && <span className={css.linkSub}>{sub}</span>}
        </span>
      </button>
      {row.edgeId && onDisconnect && (
        <button
          type="button"
          className={css.linkSide}
          aria-label={`Disconnect ${title}`}
          title={`Disconnect the wire (the version keeps its lineage)`}
          onClick={() => onDisconnect(row.edgeId!)}
        >
          <X size={11} />
        </button>
      )}
    </li>
  );
};

export const LinkedAssetsPanel: React.FC<{ node: PipelineNode; compact?: boolean }> = ({ node }) => {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const variantId = activeVariantIn(node)?.id;
  const links = useMemo(() => linkedAssets(node.id, nodes, edges, variantId), [node.id, nodes, edges, variantId]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const removeEdge = usePipelineStore.getState().removeEdge;
  const selectVariant = usePipelineStore.getState().selectVariant;
  const headFrom = `insp-made-from-${node.id}`;
  const headTo = `insp-used-by-${node.id}`;

  return (
    <div className={css.links} data-linked-assets>
      <section className={css.linkGroup} aria-labelledby={headFrom}>
        <h4 id={headFrom} className={css.linkHead}><ArrowUpLeft size={10} aria-hidden="true" /> Made from ({links.madeFrom.length})</h4>
        {links.madeFrom.length > 0 ? (
          <ul className={css.linkList}>
            {links.madeFrom.map((r) => (
              <Row key={`f-${r.nodeId}-${r.port ?? ''}`} row={r} dir="from" other={byId.get(r.nodeId)} self={node} onDisconnect={removeEdge} />
            ))}
          </ul>
        ) : <p className={css.linkEmpty}>Nothing upstream — this version was made here.</p>}
      </section>
      <section className={css.linkGroup} aria-labelledby={headTo}>
        <h4 id={headTo} className={css.linkHead}><ArrowDownRight size={10} aria-hidden="true" /> Used by ({links.usedBy.length})</h4>
        {links.usedBy.length > 0 ? (
          <ul className={css.linkList}>
            {links.usedBy.map((r) => (
              <Row key={`t-${r.nodeId}-${r.port ?? ''}`} row={r} dir="to" other={byId.get(r.nodeId)} self={node} onDisconnect={removeEdge} />
            ))}
          </ul>
        ) : <p className={css.linkEmpty}>No node uses this one yet.</p>}
      </section>
      {(links.versionOf || links.versions.length > 0) && (
        <section className={css.linkGroup} aria-label="Versions in this node">
          <h4 className={css.linkHead}><GitBranch size={10} aria-hidden="true" /> In this node</h4>
          <ul className={css.linkList}>
            {links.versionOf && (
              <li className={css.linkItem}>
                <button
                  type="button"
                  className={css.linkRow}
                  data-lineage-row="version-of"
                  aria-disabled={links.versionOf.missing || undefined}
                  onClick={() => { if (!links.versionOf!.missing) selectVariant(node.id, links.versionOf!.variantId); }}
                >
                  <span className={css.linkText}>
                    <span className={css.linkTitle}>Version of {versionLabel(node, links.versionOf.variantId)}</span>
                  </span>
                </button>
              </li>
            )}
            {links.versions.map((id) => (
              <li key={id} className={css.linkItem}>
                <button type="button" className={css.linkRow} data-lineage-row="version" onClick={() => selectVariant(node.id, id)}>
                  <span className={css.linkText}>
                    <span className={css.linkTitle}>Made from this: {versionLabel(node, id)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
