import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { useUserStore } from '@/stores/userStore';
import { quoteKey, quoteRun, type RunQuote } from '@/lib/pipeline/runQuote';
import { formatUsd } from '@/lib/usage/pricing';
import rp from './RunPipeline.module.css';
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

const stageOrder = (n: { stage: PipelineStageId }) => STAGES[n.stage]?.order ?? 0;

/**
 * W10 FIX safety (J-critic D2/D3, filmshop #3): Run pipeline prices the WHOLE run first (lib/pipeline/runQuote.ts),
 * shows it on the button, asks ONCE above the project limit (the lowest Generate "Ask before spending more than",
 * $1 by default), skips nodes that are done and unchanged, and is off while anything runs. The confirm opens on
 * Cancel; Enter never spends.
 */
function RunPipelineButton({ apiKey, nodeCount }: { apiKey: string; nodeCount: number }) {
  const isRunning = usePipelineStore((s) => s.isRunning);
  const anyRunning = usePipelineStore((s) => s.isRunning || s.runningNodeIds.length > 0);
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const project = useUserStore((s) => s.currentProject?.name);
  const key = useMemo(() => quoteKey(nodes, edges), [nodes, edges]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on quoteKey (positions do not change the price)
  const quote = useMemo(() => quoteRun(nodes, edges, { project, hasKey: !!apiKey, stageOrder }), [key, project, apiKey]);
  const [ask, setAsk] = useState<RunQuote | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (ask) cancelRef.current?.focus(); }, [ask]);
  useEffect(() => { if (anyRunning) setAsk(null); }, [anyRunning]);

  const run = async () => {
    if (anyRunning) return;
    if (quote.needsConfirm) { setAsk(quote); return; }
    const r = await usePipelineStore.getState().runAll(apiKey);
    if (r.status === 'needs-confirm') setAsk(r.quote);
  };
  const confirmed = () => {
    const q = ask;
    setAsk(null);
    if (q) void usePipelineStore.getState().runAll(apiKey, { approvedUsd: q.usd });
  };
  const paidLines = ask ? Object.values(ask.nodes).filter((n) => n.action === 'run' && n.paid && n.runs > 0) : [];
  const priced = quote.usd > 0;
  return (
    <div className={rp.wrap}>
      <button
        type="button"
        className={`${styles.tbtn} ${styles.runBtn}`}
        disabled={nodeCount === 0 || anyRunning}
        aria-busy={anyRunning || undefined}
        onClick={() => void run()}
        title={`Run the whole pipeline left → right · ${quote.summary}${quote.needsConfirm ? ` · asks first (over your ${formatUsd(quote.limit)} limit)` : ''}`}
        aria-describedby={apiKey ? undefined : 'workshop-key-warning'}
        data-run-pipeline
        data-run-usd={quote.usd.toFixed(4)}
      >
        {anyRunning ? <Loader2 size={14} className={styles.spin} /> : <Play size={14} />}
        {isRunning ? 'Running…' : anyRunning ? 'A node is running…' : priced ? `Run pipeline · ≈ ${formatUsd(quote.usd)}` : 'Run pipeline'}
      </button>
      {ask && (
        <div
          className={rp.confirm}
          role="alertdialog"
          aria-modal="false"
          aria-labelledby="run-pipeline-confirm"
          data-run-confirm
          data-roving-skip
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') setAsk(null);
            // Enter never spends: on Spend it does nothing, anywhere else it cancels.
            if (e.key === 'Enter') { e.preventDefault(); if (!(e.target as HTMLElement).closest('[data-run-confirm-yes]')) setAsk(null); }
          }}
        >
          <div id="run-pipeline-confirm" className={rp.title}>
            Spend ≈ {formatUsd(ask.usd)} on {ask.runs} run{ask.runs === 1 ? '' : 's'}?
          </div>
          <div className={rp.note}>
            The whole pipeline is over your {formatUsd(ask.limit)} limit (the lowest “Ask before spending more than” of your
            Generate nodes).{ask.paidSkipped ? ` ${ask.paidSkipped} paid node${ask.paidSkipped === 1 ? ' is' : 's are'} up to date and skipped.` : ''}
          </div>
          <ul className={rp.list} data-run-confirm-list>
            {paidLines.map((n) => (
              <li key={n.id}><span>{n.title}</span><span>{n.runs} run{n.runs === 1 ? '' : 's'} · ≈ {formatUsd(n.usd)}{n.resuming ? ' (rest of a batch)' : ''}</span></li>
            ))}
          </ul>
          <div className={rp.row}>
            <button type="button" ref={cancelRef} className={styles.tbtn} data-run-confirm-no onClick={() => setAsk(null)}>Cancel</button>
            <button type="button" className={`${styles.tbtn} ${styles.runBtn}`} data-run-confirm-yes onClick={confirmed}>
              Spend ≈ {formatUsd(ask.usd)}
            </button>
          </div>
        </div>
      )}
    </div>
  );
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
      <RunPipelineButton apiKey={props.apiKey} nodeCount={props.nodeCount} />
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
