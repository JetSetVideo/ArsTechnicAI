import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Square, ZoomIn, ZoomOut, Maximize, Trash2, Scan, FolderClock, LocateFixed, AlertTriangle,
} from 'lucide-react';
import { usePipelineStore } from '@/stores/pipelineStore';
import type { PipelineStageId } from '@/types/pipeline';
import { BUTTON_ZOOM_STEP } from '@/lib/canvas/gestures';
import { Toolbar } from '@/components/ui/primitives';
import { HistoryControl } from '@/components/layout/history/HistoryControl';
import { RunTargetButton } from './RunTargetButton';
import styles from '../WorkshopFlow.module.css';
import { AddNodeMenu } from './AddNodeMenu';

interface Props {
  apiKey: string;
  nodeCount: number;
  /** R12 run target: selected card ids (empty = the whole pipeline). */
  selectedIds: readonly string[];
  zoom: number;
  undoShortcut: string;
  viewFitted: boolean;
  deleteLabel: string | null;
  canCenter: boolean;
  laneStages: PipelineStageId[];
  stageColor: (stage: PipelineStageId) => string;
  onWorkflows: () => void;
  /** Add a free node next to the selection / in view (WorkshopFlow places it). */
  onAddNode: (type: string) => void;
  onZoom: (factor: number) => void;
  onFitToggle: () => void;
  onDelete: () => void;
  onCenter: () => void;
}

/** Toolbar group boundary: the previous 1 px divider look, announced as a separator. */
const Divider = () => <div className={styles.divider} role="separator" aria-orientation="vertical" />;

/**
 * The workshop toolbar: create/run · workflows · history · view · selection.
 * Keyboard model from the `Toolbar` primitive (one tab stop, arrow keys); the look is the
 * workshop's own (.tbtn / gradient Run button), which the primitives' neutral buttons flattened.
 * Undo / Redo live in the History popover's header (HistoryControl); ⌘Z / ⇧⌘Z stay global (useProjectLifecycle).
 */
export function CanvasToolbar(props: Props) {
  const isRunning = usePipelineStore((s) => s.isRunning);
  const fitLabel = props.viewFitted ? 'Precise view' : 'Fit whole pipeline in view';
  return (
    <Toolbar label="Workshop tools" wrap className={styles.toolbar}>
      <AddNodeMenu stageColor={props.stageColor} laneStages={props.laneStages} onAddNode={props.onAddNode} />
      <RunTargetButton apiKey={props.apiKey} nodeCount={props.nodeCount} selectedIds={props.selectedIds} />
      {isRunning && (
        <button type="button" className={styles.tbtn} data-run-stop aria-label="Stop the run" title="Stop the run (nothing more is sent)"
          onClick={() => usePipelineStore.getState().stopRun()}>
          <Square size={13} aria-hidden="true" /> Stop
        </button>
      )}
      {!props.apiKey && (
        <span
          id="workshop-key-warning"
          role="status"
          className={styles.keyWarning}
          title="No Google API key in Settings: Generate makes placeholders"
        >
          <AlertTriangle size={12} aria-hidden="true" />
          <span className={styles.keyWarningText}>No Google API key</span>
        </span>
      )}

      <Divider />

      <button type="button" className={styles.tbtn} onClick={props.onWorkflows} title="Starting graphs, saved copies, and graphs you named">
        <FolderClock size={14} /> <span className={styles.tbLabel}>Workflows</span>
      </button>
      <HistoryControl buttonClassName={`${styles.tbtn} ${styles.tbIcon}`} undoShortcut={props.undoShortcut} />

      <Divider />

      <div className={styles.zoomGroup} role="group" aria-label="Zoom">
        <button type="button" className={`${styles.tbtn} ${styles.tbIcon}`} onClick={() => props.onZoom(BUTTON_ZOOM_STEP)} title="Zoom in (pinch out, or ⌘/Ctrl + scroll)" aria-label="Zoom in">
          <ZoomIn size={14} />
        </button>
        <span className={styles.zoomLabel} aria-live="polite">{Math.round(props.zoom * 100)}%</span>
        <button type="button" className={`${styles.tbtn} ${styles.tbIcon}`} onClick={() => props.onZoom(1 / BUTTON_ZOOM_STEP)} title="Zoom out (pinch in, or ⌘/Ctrl + scroll)" aria-label="Zoom out">
          <ZoomOut size={14} />
        </button>
        <button type="button" className={`${styles.tbtn} ${styles.tbIcon}`} onClick={props.onFitToggle} title={fitLabel} aria-label={fitLabel}>
          {props.viewFitted ? <Maximize size={14} /> : <Scan size={14} />}
        </button>
      </div>

      <div className={styles.spacer} aria-hidden="true" />

      <button
        type="button"
        className={`${styles.tbtn} ${styles.tbIcon}`}
        style={{ color: '#f87171' }}
        disabled={!props.deleteLabel}
        title={props.deleteLabel ? `Delete ${props.deleteLabel}` : 'Select a node or a group'}
        aria-label={props.deleteLabel ? `Delete ${props.deleteLabel}` : 'Delete selection'}
        onClick={props.onDelete}
      >
        <Trash2 size={14} />
      </button>
      <button
        type="button"
        className={`${styles.tbtn} ${styles.tbIcon}`}
        disabled={!props.canCenter}
        onClick={props.onCenter}
        title="Center the view on the selection (keeps the zoom). Double-click a node or group header to zoom onto it."
        aria-label="Center on selection"
      >
        <LocateFixed size={14} />
      </button>
    </Toolbar>
  );
}
