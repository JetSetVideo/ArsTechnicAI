import React from 'react';
import { ChevronRight } from 'lucide-react';
import { LANE_WIDTH, laneX } from '@/stores/pipelineStore';
import { STAGES } from '@/lib/pipeline/catalog';
import type { PipelineGroup, PipelineNode, PipelineStageId } from '@/types/pipeline';
import { COLLAPSED_HEADER } from '../laneFrames';
import { cyclePointForStage, wiringFor } from '../groupCycles';
import { PORT_COLORS } from '../geometry';
import { PipelineNodeCard, nodeIcon } from '../PipelineNodeCard';
import styles from '../WorkshopFlow.module.css';

export type LaneGroup = PipelineGroup;
export type Wiring = ReturnType<typeof wiringFor>;

interface LaneFramesProps {
  laneGroups: LaneGroup[];
  laneHeights: Partial<Record<PipelineStageId, number>>;
  collapsedWiring: Map<PipelineStageId, Wiring>;
  nodes: PipelineNode[];
  zoom: number;
  apiKey: string;
  dragOverStage: PipelineStageId | null;
  selectedLane: PipelineStageId | null;
  openStages: PipelineStageId[];
  stageColor: (stage: PipelineStageId) => string;
  onSelectLane: (stage: PipelineStageId) => void;
  onToggle: (stage: PipelineStageId) => void;
  onDismiss: (stage: PipelineStageId) => void;
}

/** Stage lanes — the auto-formed groups (header, count, fold chevron, folded card stack). */
export function LaneFrames(p: LaneFramesProps) {
  return (
    <>
      {p.laneGroups.map((group) => {
        const stage = STAGES[group.stage];
        const wiring = group.collapsed ? p.collapsedWiring.get(group.stage) : undefined;
        return (
          <div
            key={group.id}
            className={`${styles.lane} ${group.collapsed ? styles.laneCollapsed : ''} ${p.dragOverStage === group.stage ? styles.laneHot : ''}`}
            style={{
              left: laneX(group.stage),
              top: 0,
              width: LANE_WIDTH,
              height: p.laneHeights[group.stage],
              ['--stage-color' as string]: p.stageColor(group.stage),
            }}
            data-lane-stage={group.stage}
            data-state={p.selectedLane === group.stage ? 'selected' : undefined}
            data-folded-group={group.collapsed ? '' : undefined}
            onPointerDown={(event) => { if (group.collapsed) event.stopPropagation(); }}
            onClick={() => {
              if (!group.collapsed) return;
              p.onSelectLane(group.stage);
              p.onToggle(group.stage);
            }}
          >
            {group.collapsed && group.nodeIds.map((id, index) => {
              const member = p.nodes.find((node) => node.id === id);
              if (!member) return null;
              return (
                <PipelineNodeCard
                  key={id}
                  node={member}
                  zoom={p.zoom}
                  apiKey={p.apiKey}
                  foldIndex={index}
                  foldCount={group.nodeIds.length}
                />
              );
            })}
            <div
              className={styles.laneHeader}
              data-group-header
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(event) => {
                // A click selects the stage; the chevron folds it; a double-click zooms onto it.
                event.stopPropagation();
                p.onSelectLane(group.stage);
              }}
            >
              <span className={styles.laneIcon}>{nodeIcon(stage.icon, 16)}</span>
              <div>
                <div className={styles.laneTitle}>{stage.title}</div>
                <div className={styles.laneTagline}>
                  {wiring ? `${wiring.external} external · ${wiring.internal} internal` : stage.tagline}
                </div>
              </div>
              <span className={styles.laneCount}>{group.nodeIds.length}</span>
              {p.openStages.includes(group.stage) && group.nodeIds.length === 0 && (
                <button
                  type="button"
                  className={styles.laneDismiss}
                  title="Remove this empty group"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => { event.stopPropagation(); p.onDismiss(group.stage); }}
                >
                  ×
                </button>
              )}
              <button
                type="button"
                className={styles.groupFoldBtn}
                aria-label={group.collapsed ? `Unfold ${stage.title}` : `Fold ${stage.title}`}
                aria-expanded={!group.collapsed}
                title={group.collapsed ? 'Unfold' : 'Fold'}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => { event.stopPropagation(); p.onToggle(group.stage); }}
              >
                <ChevronRight size={14} className={styles.laneChevron} />
              </button>
            </div>
          </div>
        );
      })}
    </>
  );
}

/** The port "cycles" on a folded lane's edges: open, internal and external links. */
export function LaneCycles({ laneGroups, laneHeights, collapsedWiring }: Pick<LaneFramesProps, 'laneGroups' | 'laneHeights' | 'collapsedWiring'>) {
  return (
    <>
      {laneGroups.map((group) => {
        const wiring = collapsedWiring.get(group.stage);
        if (!wiring) return null;
        return [...wiring.inputs, ...wiring.outputs].map((cycle) => {
          const list = cycle.side === 'in' ? wiring.inputs : wiring.outputs;
          const index = list.indexOf(cycle);
          const at = cyclePointForStage(group.stage, laneHeights[group.stage] ?? COLLAPSED_HEADER, cycle.side, index, list.length);
          return (
            <span
              key={`${group.stage}-${cycle.key}`}
              className={`${styles.laneCycle} ${cycle.role === 'empty' ? styles.laneCycleEmpty : styles.laneCycleOn} ${cycle.role === 'internal' ? styles.laneCycleInternal : ''}`}
              data-role={cycle.role}
              style={{
                left: at.x,
                top: at.y,
                ['--port-color' as string]: PORT_COLORS[cycle.type] ?? '#8a8aa2',
              }}
              title={cycle.role === 'empty' ? 'Open port' : cycle.role === 'internal' ? 'Internal link' : 'External link'}
            />
          );
        });
      })}
    </>
  );
}
