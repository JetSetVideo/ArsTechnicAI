import React, { useRef } from 'react';
import { ChevronRight } from 'lucide-react';
import { nodePosition, usePipelineStore } from '@/stores/pipelineStore';
import { groupMembers } from '@/lib/pipeline/groupTree';
import { CLUSTER_HEADER, minClusterSize, plateAround, resizeClusterFrame, type ClusterEdgeName } from '@/lib/pipeline/clusterLayout';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import type { GroupLayout, PipelineNode, PipelineStageId } from '@/types/pipeline';
import { setGroupDragPreview, clearDragPreview, useDragPreview } from '../dragPreview';
import { COLLAPSED_HEADER, collapsedClusterSize } from '../laneFrames';
import { PipelineNodeCard, nodeIcon } from '../PipelineNodeCard';
import styles from '../WorkshopFlow.module.css';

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

const EDGES: ClusterEdgeName[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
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
}

/** Group plates (user groups): header, fold chevron, 8 resize handles, folded card stack. */
export function GroupPlates({ clusters, nodes, zoom, apiKey, selectedClusterId, stageColor, onSelect, onResizing }: Props) {
  const resize = useRef<{
    id: string;
    edge: ClusterEdgeName;
    x: number;
    y: number;
    frame: { x: number; y: number; w: number; h: number };
    min: { w: number; h: number };
  } | null>(null);

  const onResizeDown = (event: React.PointerEvent, clusterId: string, edge: ClusterEdgeName, frame: { x: number; y: number; w: number; h: number }) => {
    event.stopPropagation();
    event.preventDefault();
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
    event.currentTarget.setPointerCapture(event.pointerId);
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

  return (
    <>
      {clusters.map((cluster) => {
        // A plate whose cards are all being dragged follows them (header drag or a picked group).
        const follows = !!preview && cluster.memberIds.length > 0 && cluster.memberIds.every((id) => preview.ids.includes(id));
        const offX = follows ? preview!.dx : 0;
        const offY = follows ? preview!.dy : 0;
        const closed = collapsedClusterSize(cluster.memberIds.length);
        const toggle = (event: React.MouseEvent) => {
          event.stopPropagation();
          usePipelineStore.getState().toggleClusterCollapsed(cluster.id);
        };
        return (
          <div
            key={cluster.id}
            className={`${styles.cluster} ${cluster.collapsed ? styles.clusterCollapsed : ''}`}
            style={{
              left: cluster.x + offX,
              top: cluster.y + offY,
              zIndex: cluster.depth ? cluster.depth : undefined,
              width: cluster.collapsed ? closed.w : cluster.w,
              height: cluster.collapsed ? closed.h : cluster.h,
              ['--stage-color' as string]: stageColor(cluster.stage),
            }}
            data-cluster-id={cluster.id}
            data-group-depth={cluster.depth ?? 0}
            data-group-layout={cluster.layout ?? 'free'}
            data-state={selectedClusterId === cluster.id ? 'selected' : undefined}
            data-folded-group={cluster.collapsed ? '' : undefined}
            onPointerDown={(event) => { if (cluster.collapsed) event.stopPropagation(); }}
            onClick={(event) => {
              if (!cluster.collapsed) return;
              onSelect(cluster.id);
              toggle(event);
            }}
          >
            {cluster.collapsed && cluster.memberIds.map((id, index) => {
              const member = nodes.find((node) => node.id === id);
              if (!member) return null;
              return (
                <PipelineNodeCard
                  key={id}
                  node={member}
                  zoom={zoom}
                  apiKey={apiKey}
                  foldIndex={index}
                  foldCount={cluster.memberIds.length}
                />
              );
            })}
            <div
              className={styles.clusterHeader}
              style={{ height: cluster.collapsed ? COLLAPSED_HEADER : CLUSTER_HEADER, zIndex: cluster.collapsed ? 30 : undefined }}
              data-group-header
              title="Drag to move the whole group · click to select it"
              onPointerDown={(event) => onHeaderDown(event, cluster.id)}
              onPointerMove={onHeaderMove}
              onPointerUp={onHeaderUp}
              onPointerCancel={onHeaderUp}
              onClick={(event) => {
                // A click selects the group; the chevron folds it; a double-click zooms onto it.
                event.stopPropagation();
                if (headerDragged.current) { headerDragged.current = false; return; }
                onSelect(cluster.id);
              }}
            >
              <span className={styles.clusterIcon}>{nodeIcon(cluster.icon, 13)}</span>
              <div className={styles.clusterTitle}>{cluster.title}</div>
              {!!cluster.subgroupCount && (
                <span className={styles.clusterMeta} title={`${cluster.subgroupCount} subgroup${cluster.subgroupCount === 1 ? '' : 's'}`}>
                  {cluster.subgroupCount} sub
                </span>
              )}
              {cluster.layout && cluster.layout !== 'free' && (
                <span className={styles.clusterMeta} title={`Arranged in a ${cluster.layout}`}>{cluster.layout}</span>
              )}
              <button
                type="button"
                className={styles.groupFoldBtn}
                aria-label={cluster.collapsed ? `Unfold ${cluster.title}` : `Fold ${cluster.title}`}
                aria-expanded={!cluster.collapsed}
                title={cluster.collapsed ? 'Unfold' : 'Fold'}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={toggle}
              >
                <ChevronRight size={14} className={styles.clusterChevron} />
              </button>
            </div>
            {!cluster.collapsed && EDGES.map((edge) => (
              <div
                key={edge}
                role="button"
                aria-label={`Resize ${cluster.title} ${edge}`}
                className={`${styles.clusterHandle} ${HANDLE_CLASS[edge]}`}
                onPointerDown={(event) => onResizeDown(event, cluster.id, edge, cluster)}
                onPointerMove={onResizeMove}
                onPointerUp={onResizeUp}
                onPointerCancel={onResizeUp}
              />
            ))}
          </div>
        );
      })}
    </>
  );
}
