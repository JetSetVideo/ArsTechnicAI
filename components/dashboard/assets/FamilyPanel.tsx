/**
 * FamilyPanel — the lineage tree of one home-library asset (round 10, lane ASSETS).
 * Parents ("Made from") above, the asset itself, children ("Used to make") below; each level indents one step further
 * from the asset. Clicking a row re-roots the tree on that asset and scrolls the grid to its card.
 * Links come from lib/assets/lineage.ts (recorded evidence only); the panel says so when there are none.
 */
import React, { useEffect, useRef } from 'react';
import { GitBranch, X, ArrowUp, ArrowDown, EyeOff } from 'lucide-react';
import { LINK_VIA_LABEL, type FamilyNode, type FamilyTree } from '@/lib/assets/lineage';
import styles from './FamilyPanel.module.css';

export interface FamilyAsset {
  id: string;
  name: string;
  thumbnail?: string;
  type: string;
}

interface Props {
  root: FamilyAsset;
  tree: FamilyTree;
  assetsById: ReadonlyMap<string, FamilyAsset>;
  /** Ids currently drawn in the grid (others are hidden by filters or a folded group). */
  visibleIds: ReadonlySet<string>;
  loading: boolean;
  onJump: (id: string) => void;
  onClose: () => void;
}

function Thumb({ asset }: { asset?: FamilyAsset }) {
  if (asset?.thumbnail && (asset.type === 'image' || asset.thumbnail.startsWith('data:image'))) {
    return <img className={styles.thumb} src={asset.thumbnail} alt="" loading="lazy" />;
  }
  return <span className={styles.thumb} aria-hidden="true" />;
}

function Rows({ nodes, depth, up, props }: { nodes: FamilyNode[]; depth: number; up: boolean; props: Props }) {
  if (nodes.length === 0) return null;
  return (
    <ul className={styles.list} role="group">
      {nodes.map((node) => {
        const asset = props.assetsById.get(node.assetId);
        const hidden = !props.visibleIds.has(node.assetId);
        return (
          <li key={`${node.assetId}-${depth}`} role="treeitem" aria-expanded={node.next.length ? true : undefined}>
            <button
              type="button"
              className={styles.row}
              style={{ ['--depth' as string]: depth }}
              data-family-node={node.assetId}
              onClick={() => props.onJump(node.assetId)}
              title={`${up ? 'Made from' : 'Used to make'} — via ${node.via.map((v) => LINK_VIA_LABEL[v]).join(', ')}`}
            >
              {up ? <ArrowUp size={11} className={styles.dir} /> : <ArrowDown size={11} className={styles.dir} />}
              <Thumb asset={asset} />
              <span className={styles.name}>{asset?.name ?? node.assetId}</span>
              {hidden && <EyeOff size={11} className={styles.hidden} aria-label="hidden by the current filters" />}
              {node.repeat && <span className={styles.tag}>cycle</span>}
              {node.truncated && <span className={styles.tag}>more…</span>}
              <span className={styles.via}>{node.via.map((v) => LINK_VIA_LABEL[v]).join(' · ')}</span>
            </button>
            <Rows nodes={node.next} depth={depth + 1} up={up} props={props} />
          </li>
        );
      })}
    </ul>
  );
}

export function FamilyPanel(props: Props) {
  const { root, tree, loading, onClose } = props;
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <aside className={styles.panel} aria-label={`Family tree of ${root.name}`} data-family-panel="">
      <header className={styles.head}>
        <GitBranch size={14} />
        <strong>Family</strong>
        <span className={styles.count}>{tree.size} linked</span>
        <button ref={closeRef} type="button" className={`${styles.close} gn-icon-btn`} aria-label="Close family tree" onClick={onClose}>
          <X size={14} />
        </button>
      </header>
      <div className={styles.body} role="tree" aria-label="Asset family">
        <div className={styles.sectionLabel}>Made from</div>
        {tree.ancestors.length
          ? <Rows nodes={tree.ancestors} depth={1} up props={props} />
          : <div className={styles.none}>No recorded parent.</div>}
        <div className={styles.rootRow} role="treeitem" aria-current="true">
          <Thumb asset={root} />
          <span className={styles.name}>{root.name}</span>
        </div>
        <div className={styles.sectionLabel}>Used to make</div>
        {tree.descendants.length
          ? <Rows nodes={tree.descendants} depth={1} up={false} props={props} />
          : <div className={styles.none}>No recorded child.</div>}
      </div>
      <footer className={styles.foot}>
        {loading ? 'Reading Workshop drafts… links may still appear.' : (
          <>
            Links are only the ones the app recorded: canvas wires, a version&apos;s &ldquo;made from&rdquo;, Expand/Resize
            source files, import copies (<code>imp-…</code>) and app file-name suffixes (<code>_expanded_</code>,
            <code>_resize_</code>, <code>flattened</code>). Drawing Studio results and plain folder files do not record their
            source, so they show no family.
          </>
        )}
      </footer>
    </aside>
  );
}
