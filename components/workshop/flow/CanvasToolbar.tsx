import React, { useEffect, useRef, useState } from 'react';
import {
  Plus, ChevronDown, Play, Square, ZoomIn, ZoomOut, Maximize, Trash2, Scan, Undo2, Redo2, FolderClock, LocateFixed, AlertTriangle, Loader2,
} from 'lucide-react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { STAGES, STAGE_ORDER, nodesForStage } from '@/lib/pipeline/catalog';
import { PICTURE_EDIT_FAMILY, PICTURE_EDIT_FAMILY_LABEL } from '@/lib/pipeline/nodes/editNodes';
import { isAddable, matchesNodeSearch } from '@/lib/pipeline/nodeDisplay';
import { useCustomWorkflowStore } from '@/stores/customWorkflowStore';
import { exposedHint, matchesWorkflow } from '@/lib/pipeline/customWorkflow';
import type { PipelineStageId } from '@/types/pipeline';
import { formatShortcut } from '@/lib/shortcuts';
import { BUTTON_ZOOM_STEP } from '@/lib/canvas/gestures';
import { Toolbar } from '@/components/ui/primitives';
import { nodeIcon } from '../PipelineNodeCard';
import styles from '../WorkshopFlow.module.css';

/** Add-node menu: groups (stages) and their node types, filtered by a query. */
function CanvasAddMenu({ stageColor, laneStages, onAddNode }: {
  stageColor: (stage: PipelineStageId) => string;
  laneStages: PipelineStageId[];
  onAddNode: (type: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const openStages = usePipelineStore((s) => s.openStages);
  // W10: groups saved with "Save as workflow" (lane workflows) sit on top as "My workflows".
  const myWorkflows = useCustomWorkflowStore((s) => s.workflows);
  useEffect(() => { if (open) void useCustomWorkflowStore.getState().load(); }, [open]);

  // Close on outside click and on Escape.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const close = () => { setOpen(false); setQuery(''); };
  const q = query.trim().toLowerCase();
  return (
    <div ref={wrapRef} className={styles.addMenuWrap}>
      <button type="button" className={styles.tbtn} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((v) => !v)}>
        <Plus size={15} /> Add node <ChevronDown size={11} aria-hidden="true" />
      </button>
      {open && (
        <div className={styles.addMenu} role="menu" aria-label="Add a group or a node" data-roving-skip>
          <input
            className={styles.addMenuSearch}
            value={query}
            placeholder="Find a group or a node"
            aria-label="Find a group or a node"
            onChange={(event) => setQuery(event.target.value)}
            autoFocus
          />
          {myWorkflows.some((wf) => matchesWorkflow(wf, q)) && (
            <div className={styles.addMenuStage} data-add-family="my-workflows">
              <div role="presentation" className={styles.addMenuItemSub}
                style={{ padding: '8px 10px 2px', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                My workflows
              </div>
              {myWorkflows.filter((wf) => matchesWorkflow(wf, q)).map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  role="menuitem"
                  className={styles.addMenuItem}
                  data-add-workflow={wf.id}
                  onClick={() => { void useCustomWorkflowStore.getState().insert(wf.id); close(); }}
                >
                  <span className={styles.addMenuItemIcon} aria-hidden="true">{nodeIcon((wf.icon ?? 'boxes').toLowerCase(), 14)}</span>
                  <span className={styles.addMenuItemCopy}>
                    <span>{wf.name}</span>
                    <span className={styles.addMenuItemSub}>{exposedHint(wf)}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {STAGE_ORDER.map((stageId) => {
            const stage = STAGES[stageId];
            const groupMatch = !q || `${stage.title} ${stage.tagline}`.toLowerCase().includes(q);
            // W10: old import nodes are hidden (still loadable); search also reads tags + synonyms (nodeDisplay).
            const defs = nodesForStage(stageId).filter((def) => isAddable(def) && (
              !q || groupMatch || matchesNodeSearch(def, q)
                || ((PICTURE_EDIT_FAMILY as readonly string[]).includes(def.type) && PICTURE_EDIT_FAMILY_LABEL.toLowerCase().includes(q))
            ));
            if (q && !groupMatch && defs.length === 0) return null;
            const opened = openStages.includes(stageId) || laneStages.includes(stageId);
            return (
              <div key={stageId} className={styles.addMenuStage} style={{ ['--stage-color' as string]: stageColor(stageId) }}>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.addMenuStageTitle}
                  onClick={() => { usePipelineStore.getState().openStage(stageId); close(); }}
                  title={`Open the ${stage.title} group on the canvas`}
                >
                  <span className={styles.addMenuStageIcon} aria-hidden="true">{nodeIcon(stage.icon, 16)}</span>
                  <span>
                    <span className={styles.addMenuGroupName}>{stage.title}</span>
                    <span className={styles.addMenuItemSub}>{stage.tagline}</span>
                  </span>
                  <span className={styles.addMenuOpen}>{opened ? 'On canvas' : 'Add group'}</span>
                </button>
                {defs.map((def, i) => (
                  <React.Fragment key={def.type}>
                  {/* W9: the 12 picture-edit nodes sit together under one heading. */}
                  {(PICTURE_EDIT_FAMILY as readonly string[]).includes(def.type)
                    && !(PICTURE_EDIT_FAMILY as readonly string[]).includes(defs[i - 1]?.type ?? '') && (
                    <div role="presentation" className={styles.addMenuItemSub} data-add-family="edit"
                      style={{ padding: '8px 10px 2px', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                      {PICTURE_EDIT_FAMILY_LABEL}
                    </div>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.addMenuItem}
                    onClick={() => { onAddNode(def.type); close(); }}
                  >
                    <span className={styles.addMenuItemIcon} aria-hidden="true">{nodeIcon(def.icon, 14)}</span>
                    <span className={styles.addMenuItemCopy}>
                      <span>{def.title}</span>
                      <span className={styles.addMenuItemSub}>{def.subtitle}</span>
                    </span>
                  </button>
                  </React.Fragment>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface Props {
  apiKey: string;
  nodeCount: number;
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
 * The workshop toolbar: create/run · workflows · history + view · selection.
 * Keyboard model from the `Toolbar` primitive (one tab stop, arrow keys); the look is the
 * workshop's own (.tbtn / gradient Run button), which the primitives' neutral buttons flattened.
 */
export function CanvasToolbar(props: Props) {
  const isRunning = usePipelineStore((s) => s.isRunning);
  const undoDepth = usePipelineStore((s) => s.undoDepth);
  const redoDepth = usePipelineStore((s) => s.redoDepth);
  const redoLabel = usePipelineStore((s) => s.redoLabel);
  const undoLabel = usePipelineStore((s) => s.undoLabel);
  const undoKeys = formatShortcut(props.undoShortcut);
  const fitLabel = props.viewFitted ? 'Precise view' : 'Fit whole pipeline in view';
  return (
    <Toolbar label="Workshop tools" wrap className={styles.toolbar}>
      <CanvasAddMenu stageColor={props.stageColor} laneStages={props.laneStages} onAddNode={props.onAddNode} />
      <button
        type="button"
        className={`${styles.tbtn} ${styles.runBtn}`}
        disabled={props.nodeCount === 0 || isRunning}
        aria-busy={isRunning || undefined}
        onClick={() => void usePipelineStore.getState().runAll(props.apiKey)}
        title="Run the whole pipeline left → right"
        aria-describedby={props.apiKey ? undefined : 'workshop-key-warning'}
      >
        {isRunning ? <Loader2 size={14} className={styles.spin} /> : <Play size={14} />}
        {isRunning ? 'Running…' : 'Run pipeline'}
      </button>
      {isRunning && (
        <button type="button" className={styles.tbtn} onClick={() => usePipelineStore.getState().stopRun()}>
          <Square size={13} /> Stop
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

      <Divider />

      <button
        type="button"
        className={`${styles.tbtn} ${styles.tbIcon}`}
        disabled={undoDepth === 0}
        onClick={() => usePipelineStore.getState().undo()}
        title={undoLabel ? `Undo: ${undoLabel} (${undoKeys})` : `Undo (${undoKeys})`}
        aria-label="Undo"
      >
        <Undo2 size={14} />
      </button>
      <button
        type="button"
        className={`${styles.tbtn} ${styles.tbIcon}`}
        disabled={redoDepth === 0}
        onClick={() => usePipelineStore.getState().redo()}
        title={redoLabel ? `Redo: ${redoLabel} (⇧⌘Z)` : 'Redo (⇧⌘Z)'}
        aria-label="Redo"
        data-redo
      >
        <Redo2 size={14} />
      </button>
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
