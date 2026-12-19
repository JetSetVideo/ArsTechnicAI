import React from 'react';
import { Unlink } from 'lucide-react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { PIPELINE_NODE_DEFS, STAGE_ORDER, STAGES, type LinkCandidate } from '@/lib/pipeline/catalog';
import { DELETE_WIRE_LABEL } from '@/lib/pipeline/wireGesture';
import { MY_WORKFLOWS_SLICE, groupWheelOptions, wheelPlacement, workflowWheelSlice, type WheelSlice } from '@/lib/pipeline/wheelSlices';
import { useCustomWorkflowStore } from '@/stores/customWorkflowStore';
import { NEUTRAL_UI, typeFamilyColor } from '@/lib/pipeline/typeFamily';
import type { PipelineStageId } from '@/types/pipeline';
import { ChoiceWheel } from '../ChoiceWheel';
import styles from '../WorkshopFlow.module.css';
import wireStyles from './WireGesture.module.css';
import type { LinkWheelState } from './useWireDrag';
import { filmDockTop } from './useViewGlide';

/**
 * R17 LOOK (L10): the colour of stage chrome — lanes, group plates, link-wheel slices. Neutral grey (a stage is only a
 * name, R16 K9) unless the user picked a colour for that stage in Settings ▸ Appearance (`stageLaneColors`).
 */
export function laneColorOf(stage: PipelineStageId, userColors?: Record<string, string> | null): string {
  const picked = userColors?.[stage];
  return typeof picked === 'string' && picked.trim() ? picked : NEUTRAL_UI.lane;
}

/**
 * One slice per stage; a crowded slice folds its node families (Banana 3, Light & camera) into drill rows.
 * R17 LOOK: the slice takes the (neutral) lane colour; each card row takes the FAMILY colour of what it makes (the Add
 * menu rule, R16 K9), so a colour on the wheel always means the same data family as on ports and wires.
 */
export function linkWheelSlices(choices: LinkCandidate[], colorOf: (stage: PipelineStageId) => string): WheelSlice[] {
  const groups = new Map<PipelineStageId, LinkCandidate[]>();
  for (const choice of choices) {
    const list = groups.get(choice.stage) ?? [];
    list.push(choice);
    groups.set(choice.stage, list);
  }
  return STAGE_ORDER.filter((stageId) => groups.has(stageId)).map((stageId) => {
    const stage = STAGES[stageId];
    const color = colorOf(stageId);
    const items = groups.get(stageId) ?? [];
    return {
      id: stageId,
      label: stage.title,
      icon: stage.icon,
      color,
      options: groupWheelOptions(items.map((item) => ({
        id: item.type,
        label: item.title,
        hint: PIPELINE_NODE_DEFS[item.type]?.subtitle,
        icon: item.icon,
        color: typeFamilyColor(item.type),
      }))),
    };
  });
}

interface Props {
  canvasRef: React.RefObject<HTMLDivElement>;
  wheel: LinkWheelState;
  size: number;
  colorOf: (stage: PipelineStageId) => string;
  /** The wheel closed after a pick. */
  onClose: () => void;
  /** Delete wire (centre button), Esc or the ✕ path: the wire is dropped. */
  onDeleteWire: () => void;
  /** Called with the new node's id (the canvas reveals it). */
  onSpawned?: (id: string) => void;
}

/**
 * The link wheel, opened when a wire is dropped on empty canvas or when empty canvas is clicked while a wire is
 * pending: spawn a linked card, or Delete wire at the centre.
 * The disc stays above the open Film dock with room for a docked submenu (wheelPlacement); when it had to move away
 * from the drop point a dot + leader mark where the wire was dropped.
 */
export function LinkWheelOverlay({ canvasRef, wheel, size, colorOf, onClose, onDeleteWire, onSpawned }: Props) {
  const root = canvasRef.current;
  const rect = root?.getBoundingClientRect();
  const dockTop = root ? filmDockTop(root) : null;
  // The inspector floats over the canvas's right side (P-ux-9): chips and the disc stay left of it.
  const inspectorLeft = root?.parentElement?.querySelector('[data-inspector-panel]')?.getBoundingClientRect().left;
  const drop = rect ? { x: wheel.clientX - rect.left, y: wheel.clientY - rect.top } : { x: wheel.clientX, y: wheel.clientY };
  const placed = rect
    ? wheelPlacement(drop, {
        width: rect.width,
        height: rect.height,
        usableBottom: dockTop != null ? dockTop - rect.top : rect.height,
        usableRight: inspectorLeft != null && inspectorLeft > rect.left ? Math.min(rect.width, inspectorLeft - rect.left) : rect.width,
      }, size)
    : null;
  const left = placed?.x ?? drop.x;
  const top = placed?.y ?? drop.y;
  // W10: saved workflows whose exposed ports fit the dropped wire get their own slice.
  const myWorkflows = useCustomWorkflowStore((s) => s.workflows);
  React.useEffect(() => { void useCustomWorkflowStore.getState().load(); }, []);
  const mine = workflowWheelSlice(myWorkflows, { type: wheel.portType, side: wheel.side }, NEUTRAL_UI.lane);
  const slices = linkWheelSlices(wheel.choices, colorOf);
  return (
    <>
      {placed?.moved && (
        <svg className={styles.wheelDropMark} aria-hidden data-wheel-drop>
          <line x1={drop.x} y1={drop.y} x2={left} y2={top} />
          <circle cx={drop.x} cy={drop.y} r={3} />
        </svg>
      )}
      <ChoiceWheel
        slices={mine ? [...slices, mine] : slices}
        style={{ left, top, width: size, height: size }}
        size={size}
        space={placed?.space}
        onCancel={onDeleteWire}
        centre={{ label: DELETE_WIRE_LABEL, icon: <Unlink size={15} aria-hidden />, className: wireStyles.deleteWire, onPress: onDeleteWire }}
        onPick={(stageId, type) => {
          if (stageId === MY_WORKFLOWS_SLICE) {
            onClose();
            void useCustomWorkflowStore.getState().insert(type, {
              near: wheel.scene,
              wire: { nodeId: wheel.nodeId, portId: wheel.portId, side: wheel.side, type: wheel.portType },
            });
            return;
          }
          const choice = wheel.choices.find((item) => item.type === type && item.stage === stageId);
          if (!choice) return;
          const id = usePipelineStore.getState().spawnLinkedNode({
            type: choice.type,
            newPortId: choice.portId,
            sourceId: wheel.nodeId,
            sourcePortId: wheel.portId,
            sourceSide: wheel.side,
            at: wheel.scene,
          });
          onClose();
          if (id) onSpawned?.(id);
        }}
      />
    </>
  );
}
