// Generate node panel ('generate') — W10 lane `generate`. Replaces the generic form (ownsRun: the card button is
// "Set up"; spending happens only here, with the price in sight).
//
// Everything shown comes from ONE pure plan — generatePlan(node, inputs) — the same call the runner makes:
// inputs + role chips, regions, the batch formula, file names (first + last), "Show exact prompt" with the pictures,
// the input checks, and the price on "Run first item" / "Run all". Above the node's limit (default $1) a confirm
// dialog asks first; only then the runner gets an approval (lib/pipeline/runners/generate.ts).
import React, { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, ChevronRight, FolderOpen, Loader2, Play, RotateCcw, Square, Wrench } from 'lucide-react';
import type { ParamDef, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import { generatePlan, runInputsFromGraph, TEXT_PRESETS, type GeneratePlan } from '@/lib/pipeline/generatePlan';
import { GenerateInputList } from '../prompt/GenerateInputList';
import { approveGenerateRun, confirmLimit, needsConfirm, pendingRun, planBlockers, saveFolderProblem, scopeUsd, type RunScope } from '@/lib/pipeline/runners/generate';
import { NAME_TOKENS } from '@/lib/files/outputName';
import { formatUsd } from '@/lib/usage/pricing';
import { requestExpandStop } from '@/lib/expand/client';
import { activeVariantOf } from '../LayerSystem';
import wf from '../WorkshopFlow.module.css';
import s from './GeneratePanel.module.css';
import { registerCardNote, registerNodePanel, type NodePanelProps } from './registry';
import { ModelFixNote, useGenerateRunState, useModelFixFocus, useModelOptionNotes } from './GenerateRunState';
import { cardModel, isModelUnavailableMessage, modelBlocked, modelFailureFor, modelFailuresVersion, subscribeModelFailures } from '@/lib/pipeline/runState';
import rs from './GenerateRunState.module.css';

const DEF = () => PIPELINE_NODE_DEFS.generate;
const paramDef = (id: string): ParamDef | undefined => DEF()?.params.find((p) => p.id === id);
const val = (node: PipelineNode, id: string) => node.params[id] ?? paramDef(id)?.default;

/** Plain field for one param of the def (labels / options / help stay in lib/pipeline/nodes/generate.ts). */
const ParamField: React.FC<{
  node: PipelineNode; id: string; extra?: React.ReactNode; showHelp?: boolean;
  /** R12 PWR-7: a suffix for an option (“ — not available to your key”). */
  optionNote?: (value: string) => string | undefined;
}> = ({ node, id, extra, showHelp = true, optionNote }) => {
  const p = paramDef(id);
  const fid = useId();
  const setParam = usePipelineStore((st) => st.setParam);
  if (!p) return null;
  const v = val(node, id);
  const set = (x: unknown) => setParam(node.id, id, x);
  let input: React.ReactNode;
  if (p.widget === 'select' || p.widget === 'aspect') {
    input = (
      <select id={fid} className={wf.selectInput} value={String(v ?? '')} onChange={(e) => set(e.target.value)} data-gen-param={id}>
        {(p.options ?? []).map((o) => <option key={o.value} value={o.value} data-model-tried={optionNote?.(String(o.value)) ? '' : undefined}>{o.label}{optionNote?.(String(o.value)) ?? ''}</option>)}
      </select>
    );
  } else if (p.widget === 'slider') {
    input = (
      <div className={wf.sliderRow}>
        <input id={fid} type="range" className={wf.slider} min={p.min ?? 0} max={p.max ?? 1} step={p.step ?? 0.05} value={Number(v ?? 0)}
          onChange={(e) => set(Number(e.target.value))} data-gen-param={id} />
        <span className={wf.sliderValue}>{String(v ?? 0)}</span>
      </div>
    );
  } else if (p.widget === 'toggle') {
    return (
      <label className={s.check} data-gen-param={id} title={p.help}>
        <input type="checkbox" checked={v === true} onChange={(e) => set(e.target.checked)} /> {p.label}
      </label>
    );
  } else if (p.widget === 'number' || p.widget === 'seed') {
    input = <input id={fid} type="number" className={wf.input} value={Number(v ?? 0)} min={p.min} max={p.max} step={p.step ?? 1}
      onChange={(e) => set(Number(e.target.value))} data-gen-param={id} />;
  } else if (p.widget === 'textarea') {
    input = <textarea id={fid} className={wf.textarea} rows={3} value={String(v ?? '')} placeholder={p.placeholder} onChange={(e) => set(e.target.value)} data-gen-param={id} />;
  } else {
    input = <input id={fid} type="text" className={wf.input} value={String(v ?? '')} placeholder={p.placeholder} onChange={(e) => set(e.target.value)} data-gen-param={id} />;
  }
  return (
    <div className={wf.field}>
      <label className={wf.fieldLabel} htmlFor={fid}>{p.label}</label>
      {input}
      {extra}
      {p.help && showHelp && <div className={wf.fieldHelp}>{p.help}</div>}
    </div>
  );
};

const Section: React.FC<{ title: string; count?: string; open?: boolean; children: React.ReactNode }> = ({ title, count, open: start = true, children }) => {
  const [open, setOpen] = useState(start);
  return (
    <div className={wf.section}>
      <button type="button" className={wf.sectionToggle} aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronRight size={11} style={{ transform: open ? 'rotate(90deg)' : undefined, transition: 'transform 0.15s' }} />
        <span className={wf.sectionTitle} style={{ marginBottom: 0 }}>{title}</span>
        {count && <small className={wf.sectionCount}>{count}</small>}
      </button>
      {open && children}
    </div>
  );
};

/** Hook: inputs + plan for a node, recomputed when its wires or their sources change. */
function usePlan(node: PipelineNode, apiKey: string): { plan: GeneratePlan; inputs: ReturnType<typeof runInputsFromGraph> } {
  const nodes = usePipelineStore((st) => st.nodes);
  const edges = usePipelineStore((st) => st.edges);
  const project = useUserStore((st) => st.currentProject?.name);
  const inputs = useMemo(() => runInputsFromGraph(node.id, nodes, edges), [node.id, nodes, edges]);
  const plan = useMemo(() => generatePlan(node, inputs, { project, hasKey: !!apiKey, graph: { nodes, edges } }), [node, inputs, project, apiKey, nodes, edges]);
  return { plan, inputs };
}

export function GeneratePanel({ node, apiKey }: NodePanelProps) {
  const def = DEF();
  const setParam = usePipelineStore((st) => st.setParam);
  const runNode = usePipelineStore((st) => st.runNode);
  const running = usePipelineStore((st) => st.runningNodeIds.includes(node.id));
  const { plan, inputs } = usePlan(node, apiKey);
  const [confirm, setConfirm] = useState<RunScope | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickNote, setPickNote] = useState<string | null>(null);
  // W10 FIX safety (J-critic D4): the dialog opens on CANCEL; Enter never spends (click or Space on Spend only).
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (confirm) cancelRef.current?.focus(); }, [confirm]);
  // R12 R1/R3: the same run state as the card button; the card's "Fix model" focuses the Model field here.
  const rootRef = useRef<HTMLDivElement>(null);
  const run = useGenerateRunState(node, plan, running, apiKey);
  useModelFixFocus(node.id, rootRef);
  const optionNote = useModelOptionNotes(node, apiKey);
  // R12 LK7: Retry on a model the key cannot reach is refused (like the toolbar) — the note says why and offers a switch.
  const [retryRefused, setRetryRefused] = useState(false);
  useEffect(() => { if (run.state !== 'failed:model') setRetryRefused(false); }, [run.state]);
  // A15: one polite line when a run finishes (the visual “done” state alone says nothing to a screen reader).
  const [finished, setFinished] = useState('');
  const wasRunning = useRef(running);
  useEffect(() => {
    if (wasRunning.current && !running) {
      const n = node.variants.length;
      setFinished(node.status === 'error' ? 'Generate stopped with an error — see the message below' : `Generate finished · ${n} version${n === 1 ? '' : 's'}`);
    }
    wasRunning.current = running;
  }, [running, node.status, node.variants.length]);
  if (!def) return null;

  const mode = plan.mode;
  const saveTo = String(val(node, 'saveTo') ?? 'project');
  const limit = confirmLimit(node.params);
  const first = plan.items[0];

  // W10 FIX safety: the folder is checked before paying (same rules as save-output); a retry after a failure
  // resumes — items already saved are not paid again (pendingRun), and the price/label say so.
  const folderProblem = saveFolderProblem(plan, node.params);
  const blockers = planBlockers(plan, node.params);
  const canRun = plan.ok && !folderProblem && !running;
  const pendingAll = pendingRun(node, plan, 'all');
  const start = (scope: RunScope) => {
    if (!canRun) return;
    if (needsConfirm(plan, scope, node.params, node)) { setConfirm(scope); return; }
    approveGenerateRun(node.id, scope, scopeUsd(plan, scope, node));
    void runNode(node.id, apiKey);
  };
  const confirmed = () => {
    const scope = confirm;
    setConfirm(null);
    if (!scope || !canRun) return;
    approveGenerateRun(node.id, scope, scopeUsd(plan, scope, node));
    void runNode(node.id, apiKey);
  };

  const pickFolder = async () => {
    setPicking(true);
    setPickNote(null);
    try {
      const resp = await fetch('/api/expand/pick', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'folder' }) });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) setPickNote(data.error || `The folder dialog failed (${resp.status})`);
      else if (Array.isArray(data.paths) && data.paths[0]) setParam(node.id, 'folder', data.paths[0]);
    } catch (err) {
      setPickNote(err instanceof Error ? err.message : String(err));
    } finally {
      setPicking(false);
    }
  };

  const insertToken = (tok: string) => {
    const cur = String(val(node, 'nameTemplate') ?? '');
    setParam(node.id, 'nameTemplate', `${cur}${cur && !/[_\-\s]$/.test(cur) ? '_' : ''}{${tok}}`);
  };

  const listNames = Object.keys(first?.vars ?? {});
  const sentTo = `Sent to ${plan.call.route === 'nb3' ? 'Nano Banana 3' : run.model?.short ?? (mode === 'text' ? 'Gemini 3.8 Flash' : 'Nano Banana 2')}`
    + `${(first?.masked ?? plan.call.masked) ? ' with a hard mask from the change regions (outside stays pixel-identical)' : ''}`
    + `${first?.seed !== undefined ? ` · seed ${first.seed}` : ''}`;
  const runAllLabel = pendingAll.resuming
    ? `Retry the ${pendingAll.items.length} not saved · ≈ ${formatUsd(pendingAll.usd)}`
    : `${run.state === 'failed:other' ? 'Retry all' : 'Run all'} · ${plan.counts.runs} run${plan.counts.runs === 1 ? '' : 's'} · ≈ ${formatUsd(plan.usdTotal)}`;
  // Centre the field: a plain focus() scrolls it to the bottom edge, under the sticky run block (SF-6).
  const fixModel = () => {
    const field = rootRef.current?.querySelector<HTMLElement>('[data-gen-param="model"], [data-gen-param="textModel"], [data-gen-model-fix]');
    field?.scrollIntoView({ block: 'center' });
    field?.focus({ preventScroll: true });
  };
  const refuseRetry = () => {
    setRetryRefused(true);
    setTimeout(() => {
      const note = rootRef.current?.querySelector<HTMLElement>('[data-gen-model-fix]');
      note?.scrollIntoView({ block: 'center' });
      note?.focus({ preventScroll: true });
    }, 0);
  };
  const hasPicture = inputs.some((i) => i.port === 'pictures' || i.port === 'annotated');
  const modelNote = run.state === 'failed:model' ? (
    <ModelFixNote node={node} failure={run.failure} model={run.model} error={node.error} apiKey={apiKey} hasPicture={hasPicture}
      notice={retryRefused ? `Not run: this key already failed on ${run.model?.short ?? 'this model'}, so Retry would pay to learn it again. Pick another model below, or change the key in Settings → AI Provider (the card unblocks itself).` : undefined} />
  ) : null;
  const confirmRuns = (scope: RunScope) => pendingRun(node, plan, scope).items.length;
  const latest = node.variants[0];

  return (
    <div ref={rootRef} className={s.panel} data-w10-panel="generate" data-gen-mode={mode} data-run-state={run.state}>
      <div className={s.modeRow} role="radiogroup" aria-label="Make">
        {(['image', 'text'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} className={`${s.chip} ${mode === m ? s.chipOn : ''}`}
            data-gen-mode-btn={m} onClick={() => setParam(node.id, 'mode', m)}>
            {m === 'image' ? 'Pictures' : 'Text'}
          </button>
        ))}
        <span className={s.modeNote}>{plan.modelLabel}</span>
      </div>

      <Section title="Inputs" count={String(inputs.length)}>
        {/* R12 P5/P6 (lane PROMPT): interactive list; the exact prompt sits inside the Prompt entry. */}
        <GenerateInputList node={node} inputs={inputs} plan={plan} sentTo={sentTo} />
        {inputs.some((i) => i.port === 'sketch') && <ParamField node={node} id="sketchStrength" />}
      </Section>

      <Section title={mode === 'image' ? 'Picture' : 'Text'}>
        {mode === 'image' ? (
          <>
            <ParamField node={node} id="model" optionNote={optionNote} extra={modelNote} />
            <div className={s.twoCol}>
              <ParamField node={node} id="aspectRatio" showHelp={false} />
              <ParamField node={node} id="imageSize" showHelp={false} />
            </div>
            <ParamField node={node} id="variantCount" />
            <ParamField node={node} id="seed" />
            <ParamField node={node} id="seedLock" />
          </>
        ) : (
          <>
            <ParamField node={node} id="textModel" optionNote={optionNote} extra={modelNote} />
            <ParamField node={node} id="textPreset" />
            <ParamField node={node} id="textFormat" />
            {val(node, 'textFormat') === 'json' && <ParamField node={node} id="jsonFields"
              extra={<small className={s.note}>Fields: {plan.jsonFields.join(', ')}</small>} />}
            <ParamField node={node} id="variantCount" />
            <small className={s.note}>{TEXT_PRESETS[String(val(node, 'textPreset')) as keyof typeof TEXT_PRESETS]?.task}</small>
          </>
        )}
        <ParamField node={node} id="instruction" />
      </Section>

      <Section title="Batch" count={plan.formula}>
        <div className={s.formula} data-gen-formula>{plan.formula}</div>
        <div className={s.note}>
          {plan.counts.sets > 1 ? `${plan.counts.sets} pictures` : '1 picture or prompt'} × {plan.counts.lists > 1 ? `${plan.counts.lists} list values (${listNames.map((n) => `{${n}}`).join(' ')})` : '1 (no list variable)'} × {plan.counts.count} each
        </div>
      </Section>

      <Section title="Save">
        <ParamField node={node} id="nameTemplate" extra={(
          <>
            <div className={s.tokens} aria-label="Insert a name token">
              {[...NAME_TOKENS, ...listNames.filter((n) => !(NAME_TOKENS as readonly string[]).includes(n))].map((t) => (
                <button key={t} type="button" className={`${s.chip} ${s.chipSmall}`} onClick={() => insertToken(t)}>{`{${t}}`}</button>
              ))}
            </div>
            <div className={s.names} data-gen-names>
              <div>→ <b data-gen-name-first>{plan.names.first || '—'}</b></div>
              {plan.counts.runs > 1 && <div>… <b data-gen-name-last>{plan.names.last}</b> <span className={s.dim}>(+{plan.counts.runs - 1} more)</span></div>}
              <div className={s.dim}>in <span data-gen-folder>{plan.folderLabel}</span> · never overwrites (a taken name gets _2)</div>
            </div>
          </>
        )} />
        <ParamField node={node} id="subfolder" extra={saveTo === 'project'
          ? <small className={s.note}>In the project folder a sub-folder becomes a name prefix (shop-…), so the files stay in {plan.folderLabel}.</small>
          : undefined} />
        {mode === 'image' && <ParamField node={node} id="format" />}
        <ParamField node={node} id="confirmAbove" />
      </Section>

      {(blockers.length > 0 || plan.warnings.length > 0) && (
        <div className={s.checks} data-gen-checks>
          {blockers.map((b) => (
            <div key={b} className={s.blocker} role="alert" data-gen-blocker data-gen-folder-blocker={b === folderProblem && !plan.blockers.includes(b) ? '' : undefined}>
              <AlertTriangle size={12} /> {b}
            </div>
          ))}
          {plan.warnings.map((w) => <div key={w} className={s.warning} data-gen-warning>{w}</div>)}
        </div>
      )}


      {/* R12 R3: the run block — where the files go, next to the buttons that make them; same run state as the card. */}
      <div className={rs.runBlock} data-gen-run-block data-run-state={run.state}>
        <span className="sr-only" role="status" data-gen-finished>{finished}</span>

        <ParamField node={node} id="saveTo" showHelp={false} extra={<div className={rs.saveDest} data-gen-save-dest>→ {plan.folderLabel}</div>} />
        {saveTo === 'folder' && (
          <ParamField node={node} id="folder" extra={(
            <div className={s.row}>
              <button type="button" className={wf.layerAddBtn} disabled={picking} onClick={() => void pickFolder()}>
                {picking ? <Loader2 size={11} className={wf.spin} /> : <FolderOpen size={11} />} Choose folder…
              </button>
              {pickNote && <span className={s.bad}>{pickNote}</span>}
            </div>
          )} />
        )}
        {/* SF-6: a one-line reason that jumps to the explained error, right above the buttons. */}
        <div className={rs.runActions} data-gen-run-actions>
        {run.state === 'failed:model' && (
          <button type="button" className={rs.reason} data-gen-run-reason onClick={fixModel}>
            <AlertTriangle size={11} aria-hidden="true" /> {run.model?.short ?? 'The model'} is not available to your key — see Model
          </button>
        )}
        <div className={s.runRow}>
          {run.state === 'failed:model' ? (
            <>
              <button type="button" className={`${wf.tbtn} ${rs.fixBtn}`} data-gen-run="fix-model" onClick={fixModel}
                title={`${run.model?.short ?? 'The model'} is not available to your key — pick another model or change the key`}>
                <Wrench size={12} /> Fix model
              </button>
              {/* R12 LK7: the same key would fail again — Retry refuses (nothing sent) and points at the switch. */}
              <button type="button" className={`${wf.tbtn} ${rs.retrySecondary}`} data-gen-run="retry-first" onClick={refuseRetry}
                aria-describedby={`${node.id}-retry-why`}>
                <RotateCcw size={12} /> Retry
              </button>
              <span id={`${node.id}-retry-why`} className="sr-only">Not sent: this key already failed on this model. Pick another model, or change the key in Settings.</span>
            </>
          ) : (
            <>
              <button type="button" className={`${wf.tbtn} ${s.runFirst}`} data-gen-run="first" disabled={!canRun}
                title={canRun ? 'One run only — check it before paying for the batch' : plan.blockers[0] ?? folderProblem ?? undefined} onClick={() => start('first')}>
                <Play size={12} /> Run first item · ≈ {formatUsd(scopeUsd(plan, 'first', node))}
              </button>
              <button type="button" className={`${wf.tbtn} ${wf.runBtn} ${wf.inspectorRun}`} data-gen-run="all" disabled={!canRun}
                data-gen-resume={pendingAll.resuming ? pendingAll.saved : undefined}
                title={canRun ? (pendingAll.resuming
                  ? `${pendingAll.saved} of ${plan.counts.runs} already saved — only the rest is sent and paid`
                  : `${plan.formula} — asks first above ${formatUsd(limit)}`) : plan.blockers[0] ?? folderProblem ?? undefined} onClick={() => start('all')}>
                {running ? <Loader2 size={13} className={wf.spin} /> : run.state === 'failed:other' ? <RotateCcw size={13} /> : <Play size={13} />}
                {running ? `Generating… ${typeof node.progress === 'number' ? `${Math.round(node.progress * 100)}%` : ''}` : runAllLabel}
              </button>
            </>
          )}
          {running && (
            <button type="button" className={wf.tbtn} onClick={() => requestExpandStop(node.id)} aria-label="Stop after the current run" title="Stop after the current run"><Square size={12} /></button>
          )}
        </div>
        </div>
      </div>

      {confirm && (
        <div className={s.confirm} role="alertdialog" aria-modal="false" aria-labelledby={`${node.id}-confirm`} data-gen-confirm
          onKeyDown={(e) => {
            if (e.key === 'Escape') setConfirm(null);
            // Enter never spends: on Spend it does nothing, anywhere else it cancels.
            if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (e.target !== e.currentTarget.querySelector('[data-gen-confirm-yes]')) setConfirm(null); }
          }}>
          <div id={`${node.id}-confirm`} className={s.confirmTitle}>
            Spend ≈ {formatUsd(scopeUsd(plan, confirm, node))} on {confirmRuns(confirm)} run{confirmRuns(confirm) === 1 ? '' : 's'}?
          </div>
          <div className={s.note}>That is over your {formatUsd(limit)} limit for this node. {confirm === 'all' ? `${plan.formula}, ${plan.modelLabel}.` : ''}{confirm === 'all' && pendingAll.resuming ? ` ${pendingAll.saved} already saved are not paid again.` : ''} Files go to {plan.folderLabel}.</div>
          <div className={s.row}>
            <button type="button" ref={cancelRef} className={wf.tbtn} data-gen-confirm-no onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" className={`${wf.tbtn} ${wf.runBtn}`} data-gen-confirm-yes onClick={confirmed}>
              Spend ≈ {formatUsd(scopeUsd(plan, confirm, node))}
            </button>
          </div>
        </div>
      )}

      {/* A model failure is shown on the Model field (ModelFixNote); other failures stay here. */}
      {/* A15: a run that failed on a blocker listed above is announced there once, not again here. */}
      {node.status === 'error' && node.error && !running && run.state === 'failed:other' && (
        <div className={wf.errorText} role={blockers.some((b) => node.error!.includes(b)) ? undefined : 'alert'} data-gen-error>{node.error}</div>
      )}
      {node.status === 'done' && node.error && !running && <div className={s.warning} role="status">{node.error}</div>}
      {latest?.meta?.outputPath ? (
        <div className={s.note} data-gen-last>Last saved: {String(latest.meta.outputPath)}</div>
      ) : null}
    </div>
  );
}

// ── Card notes ───────────────────────────────────────────────────────────────

const noteCache = new Map<string, { key: string; text: string; bad: boolean }>();

/** Cheap key: the node's params + every wired source's version state (ignores positions, so drags don't recompute). */
function noteKey(node: PipelineNode, nodes: PipelineNode[], edges: { from: string; to: string; toPort: string; fromPort: string }[]): string {
  const parts = [JSON.stringify(node.params)];
  for (const e of edges) {
    if (e.to !== node.id) continue;
    const src = nodes.find((n) => n.id === e.from);
    const v = src ? activeVariantOf(src) : undefined;
    parts.push(`${e.toPort}<${e.from}:${e.fromPort}:${src?.variants.length ?? 0}:${v?.id ?? ''}:${v?.updatedAt ?? ''}:${src?.outputAll ? 1 : 0}:${(v?.layers ?? []).length}:${(v?.text ?? '').length}:${JSON.stringify(v?.meta?.lists ?? '')}`);
  }
  return parts.join('|');
}

export const GenerateCardNote: React.FC<{ node: PipelineNode }> = ({ node }) => {
  const project = useUserStore((st) => st.currentProject?.name);
  const note = usePipelineStore((st) => {
    const key = `${noteKey(node, st.nodes, st.edges)}|${project ?? ''}`;
    const hit = noteCache.get(node.id);
    if (hit && hit.key === key) return hit;
    const plan = generatePlan(node, runInputsFromGraph(node.id, st.nodes, st.edges), { project, graph: { nodes: st.nodes, edges: st.edges } });
    const base = plan.blockers.length ? `${plan.counts.runs} run${plan.counts.runs === 1 ? '' : 's'} · ${plan.blockers.length} to fix`
      : `${plan.formula} · ≈ ${formatUsd(plan.usdTotal)}`;
    const extra = (plan as { cardNotes?: string[] }).cardNotes ?? [];
    const text = extra.length ? `${base} · ${extra.join(' · ')}` : base;
    const next = { key, text, bad: plan.blockers.length > 0 };
    noteCache.set(node.id, next);
    return next;
  });
  // A refused / failed run must be visible on the card even when older pictures cover the preview.
  // R12 R1: a model failure reads as such, also after a reload (the footer button says "Fix model").
  // A15: card notes are visual only (no live role) — the inspector's field-attached message is the one announcement.
  useSyncExternalStore(subscribeModelFailures, modelFailuresVersion, modelFailuresVersion);
  const failure = modelFailureFor(node.id);
  if (modelBlocked(node)) {
    return <div className={`${s.cardNote} ${s.cardNoteBad}`} data-card-note="generate" title={failure?.message ?? node.error}>Model unavailable · {cardModel(node)?.short ?? 'this model'}</div>;
  }
  if (node.status === 'error' && node.error && !failure && !isModelUnavailableMessage(node.error)) {
    return <div className={`${s.cardNote} ${s.cardNoteBad}`} data-card-note="generate" title={node.error}>{node.error}</div>;
  }
  return <div className={`${s.cardNote} ${note.bad ? s.cardNoteBad : ''}`} data-card-note="generate" title="Runs and price of Run all (open the node to run)">{note.text}</div>;
};

registerNodePanel('generate', { Panel: GeneratePanel, replaceForm: true, ownsRun: true });
registerCardNote('generate', GenerateCardNote);
