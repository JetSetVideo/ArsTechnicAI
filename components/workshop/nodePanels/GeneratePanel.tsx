// Generate node panel ('generate') — W10 lane `generate`, R16 lane PANEL (GN-7, GN-6, H3/H4/H5, A11Y-02/03/10/11).
//
// The panel CONFIGURES; the toolbar RUNS (H4): no run row (the old first-item / all buttons), no spend confirm here (it lives with
// Run in flow/RunTargetButton.tsx). The card has no Run button either (`cardRun: false`, face = GenerateCardFace).
//
// Order (GN-7), top → bottom — the same sentence as the card face:
//   1. where + under which name (GN-6, `outputLine`: "Library · <file>"), Make (Pictures | Text)
//   2. the whole request: "Show exact prompt + N pictures" — every connected picture / document, all runs
//   3. status (running + Stop / model failure → Fix model) — never sticky (A11Y-02)
//   4. Inputs, full width (thumb only on picture rows, role radios on every picture row) + "Add input" chips
//   5. Picture: model (+ its own options: thinking / background), shape, size, how many (+ the batch formula), Save to
//   6. Save: file name + tokens + names, sub-folder, format, ask-before-spending limit
//   7. checks, errors, last saved
// Everything shown comes from ONE pure plan — generatePlan(node, inputs) — the same call the runner makes.
import React, { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, ArrowRight, Check, ChevronRight, FolderOpen, Loader2, Square } from 'lucide-react';
import type { ParamDef, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import { runInputsFromGraph, TEXT_PRESETS, type GeneratePlan } from '@/lib/pipeline/generatePlan';
import { planFromGraph } from '@/lib/pipeline/planCache';
import { AddInputChips, GenerateInputList, radioStep, RequestSummary } from '../prompt/GenerateInputList';
import { planBlockers, saveFolderProblem } from '@/lib/pipeline/runners/generate';
import { NAME_TOKENS, outputLine } from '@/lib/files/outputName';
import { modelIdOf, modelTakes, ratioOptionsFor, sizeOptionsFor } from '@/lib/pipeline/generateModels';
import { requestExpandStop } from '@/lib/expand/client';
import wf from '../WorkshopFlow.module.css';
import s from './GeneratePanel.module.css';
import { registerNodePanel, type NodePanelProps } from './registry';
import { GenerateCardFace } from './GenerateCardFace';
import { useCheckedNames } from './nextNames';
import { currentGenerateField, subscribeGenerateField, type GenerateFaceField } from './generateFaceModel';
import { ModelFixNote, useGenerateRunState, useModelFixFocus, useModelOptionNotes } from './GenerateRunState';
import rs from './GenerateRunState.module.css';

const DEF = () => PIPELINE_NODE_DEFS.generate;
const paramDef = (id: string): ParamDef | undefined => DEF()?.params.find((p) => p.id === id);
const val = (node: PipelineNode, id: string) => node.params[id] ?? paramDef(id)?.default;

type Option = { value: string | number | boolean; label: string };

/** Plain field for one param of the def (labels / options / help stay in lib/pipeline/nodes/generate.ts). */
const ParamField: React.FC<{
  node: PipelineNode; id: string; extra?: React.ReactNode; showHelp?: boolean;
  /** R12 PWR-7: a suffix for an option (“ — not available to your key”). */
  optionNote?: (value: string) => string | undefined;
  /** R16 H5: the options THIS model accepts (replaces the def's list). */
  options?: Option[];
  describedBy?: string;
}> = ({ node, id, extra, showHelp = true, optionNote, options, describedBy }) => {
  const p = paramDef(id);
  const fid = useId();
  const setParam = usePipelineStore((st) => st.setParam);
  if (!p) return null;
  const v = val(node, id);
  const set = (x: unknown) => setParam(node.id, id, x);
  let input: React.ReactNode;
  if (p.widget === 'select' || p.widget === 'aspect') {
    const list = options ?? (p.options ?? []) as Option[];
    // A stored value this model does not take stays listed (marked) so the select never lies about what is set.
    const stored = String(v ?? '');
    const missing = stored !== '' && !list.some((o) => String(o.value) === stored);
    input = (
      <select id={fid} className={wf.selectInput} value={stored} onChange={(e) => set(e.target.value)} data-gen-param={id} aria-describedby={describedBy}>
        {missing && <option value={stored}>{stored} — not for this model</option>}
        {list.map((o) => <option key={String(o.value)} value={String(o.value)} data-model-tried={optionNote?.(String(o.value)) ? '' : undefined}>{o.label}{optionNote?.(String(o.value)) ?? ''}</option>)}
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
      onChange={(e) => set(Number(e.target.value))} data-gen-param={id} aria-describedby={describedBy} />;
  } else if (p.widget === 'textarea') {
    input = <textarea id={fid} className={wf.textarea} rows={3} value={String(v ?? '')} placeholder={p.placeholder} onChange={(e) => set(e.target.value)} data-gen-param={id} />;
  } else {
    input = <input id={fid} type="text" className={wf.input} value={String(v ?? '')} placeholder={p.placeholder} onChange={(e) => set(e.target.value)} data-gen-param={id} aria-describedby={describedBy} />;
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

/** A foldable section. It opens itself when the card face asks for one of its `fields` (a face word was clicked). */
const Section: React.FC<{ nodeId: string; title: string; count?: string; open?: boolean; fields?: GenerateFaceField[]; children: React.ReactNode }> = ({ nodeId, title, count, open: start = true, fields, children }) => {
  const [open, setOpen] = useState(start);
  const bodyId = useId();
  const request = useSyncExternalStore(subscribeGenerateField, currentGenerateField, () => null);
  useEffect(() => {
    if (request && request.nodeId === nodeId && fields?.includes(request.field)) setOpen(true);
  }, [request, nodeId, fields]);
  return (
    <div className={wf.section} data-gen-section={title}>
      <button type="button" className={wf.sectionToggle} aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
        <ChevronRight size={11} aria-hidden style={{ transform: open ? 'rotate(90deg)' : undefined, transition: 'transform 0.15s' }} />
        <span className={wf.sectionTitle} style={{ marginBottom: 0 }}>{title}</span>
        {count && <small className={wf.sectionCount}>{count}</small>}
      </button>
      <div id={bodyId} hidden={!open}>{open && children}</div>
    </div>
  );
};

/** Hook: inputs + plan for a node, recomputed when its wires or their sources change. */
function usePlan(node: PipelineNode, apiKey: string | undefined): { plan: GeneratePlan; inputs: ReturnType<typeof runInputsFromGraph> } {
  const nodes = usePipelineStore((st) => st.nodes);
  const edges = usePipelineStore((st) => st.edges);
  const project = useUserStore((st) => st.currentProject?.name);
  const inputs = useMemo(() => runInputsFromGraph(node.id, nodes, edges), [node.id, nodes, edges]);
  // R16 PERF-05 (P-PANEL-1): the same plan object as the card face/toolbar while this card's inputs are unchanged.
  const plan = planFromGraph(node, nodes, edges, { project, hasKey: !!apiKey });
  return { plan, inputs };
}

/**
 * A11Y-03: Space on a panel control must act on that control. The canvas Space-pan listener (window, bubble) calls
 * preventDefault while the pointer rests over the canvas — and the inspector floats over it. Stopping the key at the
 * panel root (React's root listener runs before window) keeps Space for the button / summary / radio / select.
 */
export const SPACE_KEEPERS = 'button, summary, select, [role="radio"], [role="checkbox"], [role="switch"], [role="button"], [tabindex]';
export function keepSpaceInPanel(e: { key: string; code?: string; target: EventTarget | null; stopPropagation: () => void }): boolean {
  if (e.key !== ' ' && e.code !== 'Space') return false;
  const t = e.target as Element | null;
  if (!t || typeof t.closest !== 'function' || !t.closest(SPACE_KEEPERS)) return false;
  e.stopPropagation();
  return true;
}

const MODES = ['image', 'text'] as const;

export function GeneratePanel({ node, apiKey }: NodePanelProps) {
  const def = DEF();
  const setParam = usePipelineStore((st) => st.setParam);
  const running = usePipelineStore((st) => st.runningNodeIds.includes(node.id));
  const { plan, inputs } = usePlan(node, apiKey);
  const checkedNames = useCheckedNames(plan, node.params);
  const [picking, setPicking] = useState(false);
  const [pickNote, setPickNote] = useState<string | null>(null);
  // R12 R1/R3: the same run state as the card; the card's "Fix model" focuses the Model field here.
  const rootRef = useRef<HTMLDivElement>(null);
  const run = useGenerateRunState(node, plan, running, apiKey);
  useModelFixFocus(node.id, rootRef);
  const optionNote = useModelOptionNotes(node, apiKey);
  const namesId = useId();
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
  const model = modelIdOf(node.params);
  const saveTo = String(val(node, 'saveTo') ?? 'project');
  const first = plan.items[0];
  // R16 FIX K5 (ADV-01/11): the names the next run really writes (server-checked; the plan's guess until then).
  const out = outputLine(plan, node.params, checkedNames);

  const folderProblem = saveFolderProblem(plan, node.params);
  const blockers = planBlockers(plan, node.params);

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
    + `${(first?.masked ?? plan.call.masked) ? ' with a hard mask from the change regions (outside stays pixel-identical)' : ''}`;
  // Centre the field: a plain focus() may scroll it to an edge.
  const fixModel = () => {
    const field = rootRef.current?.querySelector<HTMLElement>('[data-gen-param="model"], [data-gen-param="textModel"], [data-gen-model-fix]');
    field?.scrollIntoView({ block: 'center' });
    field?.focus({ preventScroll: true });
  };
  const hasPicture = inputs.some((i) => i.port === 'pictures' || i.port === 'annotated' || i.port === 'sketch');
  const modelNote = run.state === 'failed:model' ? (
    <ModelFixNote node={node} failure={run.failure} model={run.model} error={node.error} apiKey={apiKey} hasPicture={hasPicture} />
  ) : null;
  const latest = node.variants[0];
  const setMode = (m: typeof MODES[number], el?: HTMLElement | null) => {
    if (m !== mode) setParam(node.id, 'mode', m);
    const group = el?.parentElement;
    window.setTimeout(() => group?.querySelector<HTMLElement>(`[data-gen-mode-btn="${m}"]`)?.focus({ preventScroll: true }), 0);
  };
  // H5: the shapes / sizes this model accepts ("Same as the picture" stays first).
  const shapeOptions: Option[] = [{ value: 'source', label: 'Same as the picture' }, ...ratioOptionsFor(model)];
  const sizeOptions: Option[] = sizeOptionsFor(model);
  // H9: the library is flat — say "Library", never "<project>/Generated" (the def label predates H9).
  const saveToOptions: Option[] = ((paramDef('saveTo')?.options ?? []) as Option[])
    .map((o) => (o.value === 'project' ? { ...o, label: 'Library' } : o));
  const progress = typeof node.progress === 'number' ? ` ${Math.round(node.progress * 100)}%` : '';
  const batchWhy = plan.counts.runs > 1
    ? ` — ${plan.counts.sets > 1 ? `${plan.counts.sets} pictures` : '1 picture or prompt'} × ${plan.counts.lists > 1 ? `${plan.counts.lists} list values (${listNames.map((n) => `{${n}}`).join(' ')})` : '1'} × ${plan.counts.count} each`
    : '';

  return (
    <div ref={rootRef} className={s.panel} data-w10-panel="generate" data-gen-mode={mode} data-run-state={run.state}
      onKeyDown={(e) => { keepSpaceInPanel(e); }}>
      <span className="sr-only" role="status" data-gen-finished>{finished}</span>

      {/* 1. GN-6: where the next file goes and its name (the same line as the card face). */}
      <div className={s.outLine} data-gen-out title={out.title} id={namesId}>
        <ArrowRight size={12} aria-hidden />
        <span><span data-gen-out-where>{out.where}</span>{out.name ? <> · <b data-gen-out-name>{out.name}</b></> : ' · no file yet'}</span>
      </div>

      <div className={s.modeRow} role="radiogroup" aria-label="Make">
        {MODES.map((m, i) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} tabIndex={mode === m ? 0 : -1}
            className={`${s.chip} ${m === 'image' ? s.modeImage : s.modeText} ${mode === m ? s.chipOn : ''}`}
            data-gen-mode-btn={m} onClick={(e) => setMode(m, e.currentTarget)}
            onKeyDown={(e) => {
              const next = radioStep(e.key, i, MODES.length);
              if (next === null) return;
              e.preventDefault();
              e.stopPropagation();
              setMode(MODES[next], e.currentTarget);
            }}>
            {mode === m && <Check size={11} aria-hidden />}{m === 'image' ? 'Pictures' : 'Text'}
          </button>
        ))}
        <span className={s.modeNote}>{plan.modelLabel}</span>
      </div>

      {/* 2. GN-7: the whole request — every connected picture and document, all runs. */}
      <RequestSummary plan={plan} sentTo={sentTo} />

      {/* 3. Status: running (with Stop) or a model the key cannot reach (jumps to the Model field). Not sticky. */}
      {running && (
        <div className={s.status} data-gen-status="running">
          <Loader2 size={12} className={wf.spin} aria-hidden />
          <span>Generating…{progress}</span>
          <button type="button" className={wf.tbtn} onClick={() => requestExpandStop(node.id)} data-gen-stop
            aria-label="Stop after the current run" title="Stop after the current run"><Square size={12} aria-hidden /> Stop</button>
        </div>
      )}
      {!running && run.state === 'failed:model' && (
        <button type="button" className={rs.reason} data-gen-run-reason onClick={fixModel}>
          <AlertTriangle size={11} aria-hidden="true" /> {run.model?.short ?? 'The model'} is not available to your key — see Model
        </button>
      )}

      {/* 4. Inputs, full width. */}
      <Section nodeId={node.id} title="Inputs" count={String(inputs.length)} fields={['inputs']}>
        <GenerateInputList node={node} inputs={inputs} plan={plan}
          sketchField={inputs.some((i) => i.port === 'sketch') ? <ParamField node={node} id="sketchStrength" /> : undefined} />
        <AddInputChips node={node} />
      </Section>

      {/* 5. The picture (or text) to make, how many, and where it is saved. */}
      <Section nodeId={node.id} title={mode === 'image' ? 'Picture' : 'Text'}
        fields={['model', 'textModel', 'aspectRatio', 'imageSize', 'variantCount', 'textPreset', 'textFormat', 'saveTo']}>
        {mode === 'image' ? (
          <>
            <ParamField node={node} id="model" optionNote={optionNote} extra={modelNote} />
            <div className={s.twoCol}>
              <ParamField node={node} id="aspectRatio" showHelp={false} options={shapeOptions} />
              <ParamField node={node} id="imageSize" showHelp={false} options={sizeOptions} />
            </div>
            {modelTakes(model, 'thinking') && <ParamField node={node} id="thinking" />}
            {modelTakes(model, 'background') && <ParamField node={node} id="background" />}
            <ParamField node={node} id="variantCount" extra={<div className={s.note} data-gen-formula>{plan.formula}{batchWhy}</div>} />
          </>
        ) : (
          <>
            <ParamField node={node} id="textModel" optionNote={optionNote} extra={modelNote} />
            <ParamField node={node} id="textPreset" />
            <ParamField node={node} id="textFormat" />
            {val(node, 'textFormat') === 'json' && <ParamField node={node} id="jsonFields"
              extra={<small className={s.note}>Fields: {plan.jsonFields.join(', ')}</small>} />}
            <ParamField node={node} id="variantCount" extra={<div className={s.note} data-gen-formula>{plan.formula}{batchWhy}</div>} />
            <small className={s.note}>{TEXT_PRESETS[String(val(node, 'textPreset')) as keyof typeof TEXT_PRESETS]?.task}</small>
          </>
        )}
        <ParamField node={node} id="saveTo" showHelp={false} describedBy={namesId} options={saveToOptions} />
        {saveTo === 'folder' && (
          <ParamField node={node} id="folder" extra={(
            <div className={s.row}>
              <button type="button" className={wf.layerAddBtn} aria-disabled={picking} onClick={() => { if (!picking) void pickFolder(); }}>
                {picking ? <Loader2 size={11} className={wf.spin} /> : <FolderOpen size={11} />} Choose folder…
              </button>
              {pickNote && <span className={s.bad}>{pickNote}</span>}
            </div>
          )} />
        )}
        <ParamField node={node} id="instruction" />
      </Section>

      {/* 6. Save: the file name. */}
      <Section nodeId={node.id} title="Save" fields={['nameTemplate']}>
        <ParamField node={node} id="nameTemplate" describedBy={namesId} extra={(
          <>
            <div className={s.tokens} role="group" aria-label="Insert a name token">
              {[...NAME_TOKENS, ...listNames.filter((n) => !(NAME_TOKENS as readonly string[]).includes(n))].map((t) => (
                <button key={t} type="button" className={`${s.chip} ${s.chipSmall}`} onClick={() => insertToken(t)}>{`{${t}}`}</button>
              ))}
            </div>
            <div className={s.names} data-gen-names>
              <div>→ <b data-gen-name-first>{plan.names.first || '—'}</b></div>
              {plan.counts.runs > 1 && <div>… <b data-gen-name-last>{plan.names.last}</b> <span className={s.dim}>(+{plan.counts.runs - 1} more)</span></div>}
              <div className={s.dim}>in <span data-gen-folder>{out.where}</span> · never overwrites (a taken name gets _2)</div>
            </div>
          </>
        )} />
        <ParamField node={node} id="subfolder" extra={saveTo === 'project'
          ? <small className={s.note}>In the Library a sub-folder becomes a name prefix (shop-…).</small>
          : undefined} />
        {mode === 'image' && <ParamField node={node} id="format" />}
        <ParamField node={node} id="confirmAbove" />
      </Section>

      {(blockers.length > 0 || plan.warnings.length > 0) && (
        <div className={s.checks} data-gen-checks>
          {blockers.map((b) => (
            <div key={b} className={s.blocker} role="alert" data-gen-blocker data-gen-folder-blocker={b === folderProblem && !plan.blockers.includes(b) ? '' : undefined}>
              <AlertTriangle size={12} aria-hidden /> {b}
            </div>
          ))}
          {plan.warnings.map((w) => <div key={w} className={s.warning} data-gen-warning>{w}</div>)}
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

// H3: the card face is the runnable sentence (lane CARD); no card Run / Set up button, no card note.
registerNodePanel('generate', { Panel: GeneratePanel, replaceForm: true, ownsRun: true, cardRun: false, Card: GenerateCardFace }, 'nodePanels/GeneratePanel');
