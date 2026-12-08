import React from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { PIPELINE_NODE_DEFS, STAGE_ORDER, STAGES, type LinkCandidate } from '@/lib/pipeline/catalog';
import type { WheelSlice } from '@/lib/pipeline/wheelSlices';
import type { PipelineStageId } from '@/types/pipeline';
import { ChoiceWheel } from '../ChoiceWheel';
import type { LinkWheelState } from './useWireDrag';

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
      options: items.map((item) => ({
        id: item.type,
        label: item.title,
        hint: PIPELINE_NODE_DEFS[item.type]?.subtitle,
        icon: item.icon,
        color,
      })),
    };
  });
}

function placeWheel(client: number, origin: number, limit: number, padStart: number, padEnd: number): number {
  const min = padStart;
  const max = Math.max(min, limit - padEnd);
  return Math.min(Math.max(client - origin, min), max);
}

interface Props {
  canvasRef: React.RefObject<HTMLDivElement>;
  wheel: LinkWheelState;
  size: number;
  colorOf: (stage: PipelineStageId) => string;
  onClose: () => void;
  /** Called with the new node's id (the canvas reveals it). */
  onSpawned?: (id: string) => void;
}

/** The choice wheel opened when a wire is dropped on empty canvas: spawn a linked node. */
export function LinkWheelOverlay({ canvasRef, wheel, size, colorOf, onClose, onSpawned }: Props) {
  const rect = canvasRef.current?.getBoundingClientRect();
  const room = 28;
  const left = rect ? placeWheel(wheel.clientX, rect.left, rect.width, size / 2 + room, size / 2 + room) : wheel.clientX;
  const top = rect ? placeWheel(wheel.clientY, rect.top, rect.height, size / 2 + room, size / 2 + room) : wheel.clientY;
  const edge = 16;
  const stripTop = canvasRef.current?.querySelector('[data-film-strip]')?.getBoundingClientRect().top;
  const usableBottom = rect && stripTop != null ? Math.min(rect.bottom, stripTop) : rect?.bottom;
  const space = rect && usableBottom != null ? {
    minX: edge - (left - size / 2),
    minY: edge - (top - size / 2),
    maxX: rect.width - edge - (left - size / 2),
    maxY: usableBottom - rect.top - edge - (top - size / 2),
  } : undefined;
  return (
    <ChoiceWheel
      slices={linkWheelSlices(wheel.choices, colorOf)}
      style={{ left, top, width: size, height: size }}
      space={space}
      onCancel={onClose}
      onPick={(stageId, type) => {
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
  );
}
