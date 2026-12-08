import React, { useRef } from 'react';
import { ChevronRight } from 'lucide-react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { CLUSTER_HEADER, minClusterSize, resizeClusterFrame, type ClusterEdgeName } from '@/lib/pipeline/clusterLayout';
import type { PipelineNode, PipelineStageId } from '@/types/pipeline';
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
    const ids = live.nodes.filter((node) => node.clusterId === clusterId).map((node) => node.id);
    const idSet = new Set(ids);
    resize.current = {
      id: clusterId,
      edge,
      x: event.clientX,
      y: event.clientY,
      frame,
      min: minClusterSize(ids, live.edges.filter((link) => idSet.has(link.from) && idSet.has(link.to))),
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

  return (
    <>
      {clusters.map((cluster) => {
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
              left: cluster.x,
              top: cluster.y,
              width: cluster.collapsed ? closed.w : cluster.w,
              height: cluster.collapsed ? closed.h : cluster.h,
              ['--stage-color' as string]: stageColor(cluster.stage),
            }}
            data-cluster-id={cluster.id}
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
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                // A click selects the group; the chevron folds it; a double-click zooms onto it.
                event.stopPropagation();
                onSelect(cluster.id);
              }}
            >
              <span className={styles.clusterIcon}>{nodeIcon(cluster.icon, 13)}</span>
              <div className={styles.clusterTitle}>{cluster.title}</div>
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
