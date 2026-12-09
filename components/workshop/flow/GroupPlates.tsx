import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Boxes, FoldVertical, UnfoldVertical } from 'lucide-react';
import { nodePosition, usePipelineStore } from '@/stores/pipelineStore';
import { fitGroup, foldedDeck, foldedPlateSize, groupInfo, groupMembers, FOLD_MAX_PEEKS, FOLD_PEEK, FOLD_TILE_H, FOLD_TILE_W } from '@/lib/pipeline/groupTree';
import { CLUSTER_HEADER, CLUSTER_PAD_X, minClusterSize, plateAround, resizeClusterFrame, type ClusterEdgeName } from '@/lib/pipeline/clusterLayout';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import { PIPELINE_NODE_DEFS, STAGES } from '@/lib/pipeline/catalog';
import type { GroupLayout, PipelineNode, PipelineStageId } from '@/types/pipeline';
import { setGroupDragPreview, clearDragPreview, useDragPreview } from '../dragPreview';
import { nodeIcon } from '../PipelineNodeCard';
import { GroupToolbar } from './GroupToolbar';
import styles from '../WorkshopFlow.module.css';
import css from './Groups.module.css';

export interface Plate {
  id: string;
  stage: PipelineStageId;
  title: string;
  icon: string;
  collapsed: boolean;
  memberIds: string[];
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0 = top-level group; subgroups are deeper and drawn over their parent. */
  depth?: number;
  parentId?: string | null;
  layout?: GroupLayout;
  subgroupCount?: number;
}

/** Actions of the in-header group tools that need the canvas selection (WorkshopFlow wires them). */
export interface GroupToolActions {
  onSelectMembers: (clusterId: string) => void;
  onSelectParent: (parentId: string) => void;
  onUngroup: () => void;
  onDelete?: () => void;
  onClear: () => void;
}

const EDGES: ClusterEdgeName[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
const CORNERS = new Set<ClusterEdgeName>(['ne', 'nw', 'se', 'sw']);
const HANDLE_CLASS: Record<ClusterEdgeName, string> = {
  n: styles.clusterN, s: styles.clusterS, e: styles.clusterE, w: styles.clusterW,
  ne: styles.clusterNE, nw: styles.clusterNW, se: styles.clusterSE, sw: styles.clusterSW,
};

interface Props {
  clusters: Plate[];
  nodes: PipelineNode[];
  zoom: number;
  apiKey: string;
  selectedClusterId: string | null;
  stageColor: (stage: PipelineStageId) => string;
  onSelect: (clusterId: string) => void;
  /** a plate edge is being dragged (the scene disables transitions meanwhile) */
  onResizing: (resizing: boolean) => void;
  /** G1: the selected group's tools (absent → no tools drawn). */
  tools?: GroupToolActions;
  /** hide the tools (marquee drawn, a card dragged…) */
  toolsHidden?: boolean;
}

/** Snaps the plate (subgroups first) around its children — one store write, one undo step. */
export function fitGroupPlate(clusterId: string) {
  const state = usePipelineStore.getState();
  const nodes = fitGroup(state.nodes, clusterId);
  if (nodes !== state.nodes) usePipelineStore.setState({ nodes });
}

const activeImage = (node: PipelineNode) =>
  (node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0])?.image;

/** Group plates (user groups): header + tools, fold button, 8 resize handles, folded deck. */
export function GroupPlates({ clusters, nodes, zoom, selectedClusterId, stageColor, onSelect, onResizing, tools, toolsHidden }: Props) {
  const resize = useRef<{
    id: string;
    edge: ClusterEdgeName;
    x: number;
    y: number;
    frame: { x: number; y: number; w: number; h: number };
    min: { w: number; h: number };
  } | null>(null);

  // Size glide on fold / unfold / fit / layout only (never during a drag): ids animating now.
  const [gliding, setGliding] = useState<Record<string, number>>({});
  const glide = (id: string) => {
    setGliding((prev) => ({ ...prev, [id]: Date.now() }));
    window.setTimeout(() => setGliding((prev) => {
      if (!(id in prev)) return prev;
      const { [id]: _drop, ...rest } = prev;
      return rest;
    }), 320);
  };
  const [flash, setFlash] = useState<string | null>(null);
  const fit = (clusterId: string) => {
    glide(clusterId);
    fitGroupPlate(clusterId);
    setFlash(clusterId);
    window.setTimeout(() => setFlash((cur) => (cur === clusterId ? null : cur)), 460);
  };
  const toggleFold = (clusterId: string) => {
    glide(clusterId);
    usePipelineStore.getState().toggleClusterCollapsed(clusterId);
  };
  /** The header that opened the tools from the keyboard (focus goes to the first tool). */
  const [keyboardFor, setKeyboardFor] = useState<string | null>(null);
  useEffect(() => { if (selectedClusterId !== keyboardFor) setKeyboardFor(null); }, [selectedClusterId]); // eslint-disable-line react-hooks/exhaustive-deps

  const onResizeDown = (event: React.PointerEvent, clusterId: string, edge: ClusterEdgeName, frame: { x: number; y: number; w: number; h: number }) => {
    event.stopPropagation();
    event.preventDefault();
    if (event.detail >= 2) return; // the second press of a double-click fits instead of resizing
    const live = usePipelineStore.getState();
    const members = live.nodes.filter((node) => node.clusterId === clusterId);
    const ids = members.map((node) => node.id);
    const idSet = new Set(ids);
    const sizeOf = (id: string) => {
      const member = members.find((node) => node.id === id);
      return member ? nodeSize(member) : { w: 292, h: 200 };
    };
    const packedMin = minClusterSize(ids, live.edges.filter((link) => idSet.has(link.from) && idSet.has(link.to)), sizeOf);
    const around = plateAround(members.map((member) => {
      const at = nodePosition(member);
      const size = nodeSize(member);
      return { x: at.x, y: at.y, w: size.w, h: size.h };
    }));
    resize.current = {
      id: clusterId,
      edge,
      x: event.clientX,
      y: event.clientY,
      frame,
      // Never allow the plate to shrink below the children it currently wraps.
      min: { w: Math.max(packedMin.w, around.w), h: Math.max(packedMin.h, around.h) },
    };
    onResizing(true);
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* synthetic pointer */ }
  };

  const onResizeMove = (event: React.PointerEvent) => {
    const session = resize.current;
    if (!session) return;
    const z = usePipelineStore.getState().viewport.zoom || 1;
    const next = resizeClusterFrame(session.frame, session.edge, (event.clientX - session.x) / z, (event.clientY - session.y) / z, session.min);
    usePipelineStore.getState().resizeCluster(session.id, next);
  };

  const onResizeUp = () => {
    if (!resize.current) return;
    resize.current = null;
    onResizing(false);
  };

  // ── Drag a whole group by its header (cards, subgroups and plates move together) ──
  const move = useRef<{ id: string; x: number; y: number; ids: string[]; moved: boolean; dx: number; dy: number } | null>(null);
  const preview = useDragPreview((state) => state.group);

  const onHeaderDown = (event: React.PointerEvent, clusterId: string) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    const live = usePipelineStore.getState();
    move.current = {
      id: clusterId, x: event.clientX, y: event.clientY,
      ids: groupMembers(live.nodes, clusterId).map((node) => node.id), moved: false, dx: 0, dy: 0,
    };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* synthetic pointer */ }
  };

  const onHeaderMove = (event: React.PointerEvent) => {
    const session = move.current;
    if (!session) return;
    const z = usePipelineStore.getState().viewport.zoom || 1;
    const dx = (event.clientX - session.x) / z;
    const dy = (event.clientY - session.y) / z;
    if (!session.moved && Math.hypot(dx * z, dy * z) < 4) return;
    if (!session.moved) { session.moved = true; usePipelineStore.setState({ draggingId: session.id }); onResizing(true); }
    session.dx = dx; session.dy = dy;
    setGroupDragPreview(session.ids, dx, dy);
  };

  const onHeaderUp = () => {
    const session = move.current;
    if (!session) return;
    move.current = null;
    if (!session.moved) return;
    headerDragged.current = true;
    // One store write for the whole group → one undo step.
    usePipelineStore.getState().moveGroup(session.id, session.dx, session.dy);
    clearDragPreview();
    usePipelineStore.setState({ draggingId: null });
    onResizing(false);
  };
  /** The click that ends a header drag must not count as "select". */
  const headerDragged = useRef(false);

  // Folded decks: direct children (subgroups as mini plates + cards), front first.
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const decks = useMemo(() => {
    const map = new Map<string, ReturnType<typeof foldedDeck>>();
    for (const cluster of clusters) map.set(cluster.id, foldedDeck(nodes, cluster.id));
    return map;
  }, [clusters, nodes]);

  let toolbar: React.ReactNode = null;

  const plates = clusters.map((cluster) => {
    // A plate whose cards are all being dragged follows them (header drag or a picked group).
    const follows = !!preview && cluster.memberIds.length > 0 && cluster.memberIds.every((id) => preview.ids.includes(id));
    const offX = follows ? preview!.dx : 0;
    const offY = follows ? preview!.dy : 0;
    const deck = decks.get(cluster.id) ?? { items: [], direct: 0, cards: 0, subgroups: 0 };
    const closed = foldedPlateSize(deck.direct);
    const selected = selectedClusterId === cluster.id;
    const toolsOn = selected && !!tools && !toolsHidden && !follows;
    const color = stageColor(cluster.stage);
    const w = cluster.collapsed ? closed.w : cluster.w;
    const h = cluster.collapsed ? closed.h : cluster.h;
    const countsLabel = `${deck.direct} item${deck.direct === 1 ? '' : 's'} inside${deck.subgroups ? ` (${deck.subgroups} subgroup${deck.subgroups === 1 ? '' : 's'})` : ''} · ${deck.cards} card${deck.cards === 1 ? '' : 's'} in all`;

    if (toolsOn && tools) {
      const parent = cluster.parentId ? groupInfo(nodes, cluster.parentId) : undefined;
      const id = cluster.id;
      toolbar = (
        <GroupToolbar
          key={`tools-${id}`}
          groupId={id}
          title={cluster.title}
          box={{ x: cluster.x, y: cluster.y, w }}
          zoom={zoom}
          stageColor={color}
          layout={cluster.layout ?? 'free'}
          folded={cluster.collapsed}
          parentTitle={parent?.title}
          autoFocus={keyboardFor === id}
          onRename={(title) => usePipelineStore.getState().renameCluster(id, title)}
          onLayout={(layout) => { glide(id); usePipelineStore.getState().setGroupLayout(id, layout); }}
          onFit={() => fit(id)}
          onFold={() => toggleFold(id)}
          onSelectMembers={() => tools.onSelectMembers(id)}
          onSelectParent={parent ? () => tools.onSelectParent(parent.id) : undefined}
          onUngroup={tools.onUngroup}
          onDelete={tools.onDelete}
          onClose={tools.onClear}
        />
      );
    }

    return (
      <div
        key={cluster.id}
        className={[
          styles.cluster,
          cluster.collapsed ? styles.clusterCollapsed : '',
          selected ? css.selected : '',
          gliding[cluster.id] ? css.plateAnim : '',
          flash === cluster.id ? css.fitFlash : '',
        ].join(' ')}
        style={{
          left: cluster.x + offX,
          top: cluster.y + offY,
          zIndex: cluster.depth ? cluster.depth : undefined,
          width: w,
          height: h,
          ['--stage-color' as string]: color,
          // Fold button hit area stays ≥ 28 screen px when zoomed out (Groups.module.css .foldBtn::before).
          ['--hit-pad' as string]: `${Math.max(0, (28 / (zoom || 1) - 28) / 2).toFixed(1)}px`,
        }}
        data-cluster-id={cluster.id}
        data-group-depth={cluster.depth ?? 0}
        data-group-layout={cluster.layout ?? 'free'}
        data-state={selected ? 'selected' : undefined}
        data-folded-group={cluster.collapsed ? '' : undefined}
        data-group-items={deck.direct}
        data-group-cards={deck.cards}
        onPointerDown={(event) => { if (cluster.collapsed) event.stopPropagation(); }}
        onClick={(event) => {
          if (!cluster.collapsed) return;
          // A click on the deck opens the group (and selects it).
          event.stopPropagation();
          onSelect(cluster.id);
          toggleFold(cluster.id);
        }}
      >
        {cluster.collapsed && (
          <div className={css.deck} data-group-deck={cluster.id} title={`${countsLabel} — click to open`}>
            {deck.items.slice(0, FOLD_MAX_PEEKS + 1).map((item, index) => {
              const front = index === 0;
              const inset = index * 7;
              const style: React.CSSProperties = {
                left: CLUSTER_PAD_X + inset,
                top: closed.deckTop - index * FOLD_PEEK,
                width: FOLD_TILE_W - inset * 2,
                height: FOLD_TILE_H,
                zIndex: 20 - index,
                opacity: front ? 1 : Math.max(0.45, 0.85 - index * 0.15),
                animationDelay: `${index * 25}ms`,
              };
              const badge = front ? <span className={css.badge} data-group-count={deck.direct} aria-label={countsLabel}>{deck.direct}</span> : null;
              if (item.kind === 'group') {
                const sub = decks.get(item.id);
                const info = groupInfo(nodes, item.id);
                return (
                  <div key={item.id} className={`${css.tile} ${css.tileGroup} ${front ? '' : css.tileBack}`} style={style} data-deck-item="group">
                    {front && (
                      <>
                        <span className={css.thumb}><Boxes size={18} /></span>
                        <span className={css.tileText}>
                          <span className={css.tileTitle}>{info?.title || 'Subgroup'}</span>
                          <span className={css.tileSub}>Subgroup · {sub?.cards ?? groupMembers(nodes, item.id).length} cards</span>
                        </span>
                      </>
                    )}
                    {badge}
                  </div>
                );
              }
              const node = byId.get(item.id);
              if (!node) return null;
              const def = PIPELINE_NODE_DEFS[node.type];
              const image = activeImage(node);
              return (
                <div
                  key={item.id}
                  className={`${css.tile} ${front ? '' : css.tileBack}`}
                  style={{ ...style, ['--tile-color' as string]: STAGES[node.stage]?.color }}
                  data-deck-item="node"
                >
                  {front && (
                    <>
                      <span className={css.thumb}>{image ? <img src={image} alt="" draggable={false} /> : nodeIcon(def?.icon ?? 'box', 18)}</span>
                      <span className={css.tileText}>
                        <span className={css.tileTitle}>{node.title}</span>
                        <span className={css.tileSub}>{def?.title ?? node.type}</span>
                      </span>
                    </>
                  )}
                  {badge}
                </div>
              );
            })}
          </div>
        )}
        <div
          className={`${styles.clusterHeader} ${css.header}`}
          style={{ height: CLUSTER_HEADER, zIndex: cluster.collapsed ? 30 : undefined }}
          data-group-header
          data-tools-open={toolsOn ? '' : undefined}
          // Focusable (Enter = tools) but no role="button": the canvas double-click-to-zoom skips
          // [role=button] targets, and a double-click on a header must keep zooming onto the group.
          tabIndex={0}
          aria-label={`Group ${cluster.title}${cluster.collapsed ? ', folded' : ''}. Enter shows its tools.`}
          title="Drag to move the whole group · click for its tools"
          onPointerDown={(event) => onHeaderDown(event, cluster.id)}
          onPointerMove={onHeaderMove}
          onPointerUp={onHeaderUp}
          onPointerCancel={onHeaderUp}
          onClick={(event) => {
            // A click selects the group (its tools appear here); the fold button folds it.
            event.stopPropagation();
            if (headerDragged.current) { headerDragged.current = false; return; }
            onSelect(cluster.id);
          }}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.stopPropagation();
              setKeyboardFor(cluster.id);
              onSelect(cluster.id);
            }
          }}
        >
          <span className={styles.clusterIcon}>{nodeIcon(cluster.icon, 13)}</span>
          <div className={styles.clusterTitle}>{cluster.title}</div>
          {cluster.collapsed ? (
            <span className={css.counts} title={countsLabel}>{deck.cards} card{deck.cards === 1 ? '' : 's'}</span>
          ) : (
            <>
              {!!cluster.subgroupCount && (
                <span className={styles.clusterMeta} title={`${cluster.subgroupCount} subgroup${cluster.subgroupCount === 1 ? '' : 's'}`}>
                  {cluster.subgroupCount} sub
                </span>
              )}
              {cluster.layout && cluster.layout !== 'free' && (
                <span className={styles.clusterMeta} title={`Arranged in a ${cluster.layout}`}>{cluster.layout}</span>
              )}
            </>
          )}
          <button
            type="button"
            className={css.foldBtn}
            data-group-fold={cluster.collapsed ? 'closed' : 'open'}
            aria-label={cluster.collapsed ? `Open ${cluster.title}` : `Fold ${cluster.title}`}
            aria-expanded={!cluster.collapsed}
            title={cluster.collapsed ? `Open the group — ${countsLabel}` : 'Fold the group into a deck'}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => { event.stopPropagation(); toggleFold(cluster.id); }}
          >
            {cluster.collapsed ? <UnfoldVertical size={14} /> : <FoldVertical size={14} />}
            <span>{cluster.collapsed ? 'Open' : 'Fold'}</span>
          </button>
        </div>
        {!cluster.collapsed && EDGES.map((edge) => {
          const corner = CORNERS.has(edge);
          return (
            <div
              key={edge}
              role="button"
              aria-label={corner ? `Resize ${cluster.title} from the ${edge} corner; double-click to fit` : `Resize ${cluster.title} ${edge}`}
              title={corner ? 'Drag to resize · double-click to fit the plate around its cards' : undefined}
              data-edge={edge}
              data-group-corner={corner ? edge : undefined}
              className={`${styles.clusterHandle} ${HANDLE_CLASS[edge]} ${corner ? css.corner : ''}`}
              onPointerDown={(event) => onResizeDown(event, cluster.id, edge, cluster)}
              onPointerMove={onResizeMove}
              onPointerUp={onResizeUp}
              onPointerCancel={onResizeUp}
              onDoubleClick={corner ? (event) => { event.stopPropagation(); event.preventDefault(); fit(cluster.id); } : undefined}
            />
          );
        })}
      </div>
    );
  });

  return (
    <>
      {plates}
      {toolbar}
    </>
  );
}
