// Generate node panel ('generate') — W10 lane `generate`. Replaces the generic form (ownsRun: the card button is
// "Set up"; spending happens only here, with the price in sight).
//
// Everything shown comes from ONE pure plan — generatePlan(node, inputs) — the same call the runner makes:
// inputs + role chips, regions, the batch formula, file names (first + last), "Show exact prompt" with the pictures,
// the input checks, and the price on "Run first item" / "Run all". Above the node's limit (default $1) a confirm
// dialog asks first; only then the runner gets an approval (lib/pipeline/runners/generate.ts).
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ChevronRight, FolderOpen, Loader2, Play, Square } from 'lucide-react';
import type { ParamDef, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import {
  generatePlan, runInputsFromGraph, roleOf, regionInstructions, PICTURE_ROLES, TEXT_PRESETS,
  type GeneratePlan, type PictureRole,
} from '@/lib/pipeline/generatePlan';
import { approveGenerateRun, confirmLimit, needsConfirm, pendingRun, saveFolderProblem, scopeUsd, type RunScope } from '@/lib/pipeline/runners/generate';
import { NAME_TOKENS } from '@/lib/files/outputName';
import { formatUsd } from '@/lib/usage/pricing';
import { requestExpandStop } from '@/lib/expand/client';
import { activeVariantOf } from '../LayerSystem';
import wf from '../WorkshopFlow.module.css';
import s from './GeneratePanel.module.css';
import { registerCardNote, registerNodePanel, type NodePanelProps } from './registry';

const DEF = () => PIPELINE_NODE_DEFS.generate;
const paramDef = (id: string): ParamDef | undefined => DEF()?.params.find((p) => p.id === id);
const val = (node: PipelineNode, id: string) => node.params[id] ?? paramDef(id)?.default;

/** Plain field for one param of the def (labels / options / help stay in lib/pipeline/nodes/generate.ts). */
const ParamField: React.FC<{ node: PipelineNode; id: string; extra?: React.ReactNode; showHelp?: boolean }> = ({ node, id, extra, showHelp = true }) => {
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
        {(p.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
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

const PORT_ORDER = ['prompt', 'pictures', 'sketch', 'annotated', 'characters', 'location', 'style', 'palette', 'documents'];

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
  if (!def) return null;

  const mode = plan.mode;
  const roles = (node.params.roles && typeof node.params.roles === 'object' ? node.params.roles : {}) as Record<string, string>;
  const setRole = (srcId: string, role: PictureRole) => setParam(node.id, 'roles', { ...roles, [srcId]: role });
  const saveTo = String(val(node, 'saveTo') ?? 'project');
  const limit = confirmLimit(node.params);
  const first = plan.items[0];

  // W10 FIX safety: the folder is checked before paying (same rules as save-output); a retry after a failure
  // resumes — items already saved are not paid again (pendingRun), and the price/label say so.
  const folderProblem = saveFolderProblem(plan, node.params);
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
  const byPort = [...inputs].sort((a, b) => PORT_ORDER.indexOf(a.port) - PORT_ORDER.indexOf(b.port));
  const pictureWires = inputs.filter((i) => i.port === 'pictures');
  const annotated = inputs.find((i) => i.port === 'annotated');
  const regions = regionInstructions(annotated?.variant?.layers);
  const runAllLabel = pendingAll.resuming
    ? `Retry the ${pendingAll.items.length} not saved · ≈ ${formatUsd(pendingAll.usd)}`
    : `Run all · ${plan.counts.runs} run${plan.counts.runs === 1 ? '' : 's'} · ≈ ${formatUsd(plan.usdTotal)}`;
  const confirmRuns = (scope: RunScope) => pendingRun(node, plan, scope).items.length;
  const latest = node.variants[0];

  return (
    <div className={s.panel} data-w10-panel="generate" data-gen-mode={mode}>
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
        {inputs.length === 0 && <div className={s.note}>Nothing wired yet: drag a Prompt, pictures, a sketch or a document onto this node’s inputs — or just write an Instruction below.</div>}
        <ul className={s.inputs} data-gen-inputs>
          {byPort.map((i) => {
            const port = def.inputs.find((p) => p.id === i.port);
            const pics = i.variants.filter((v) => v.image);
            const v = i.variant;
            const empty = plan.blockers.some((b) => b.includes(`“${i.source.title}” is wired but empty`));
            const idx = pictureWires.indexOf(i);
            return (
              <li key={i.edge.id} className={`${s.input} ${empty ? s.inputEmpty : ''}`} data-gen-input={i.port} data-source={i.source.id}>
                <div className={s.inputThumb}>{v?.image ? <img src={v.image} alt="" /> : null}</div>
                <div className={s.inputBody}>
                  <div className={s.inputHead}><b>{port?.label ?? i.port}</b> · {i.source.title}{pics.length > 1 ? <span className={s.count}> · {pics.length} pictures</span> : null}</div>
                  {empty && <div className={s.bad}>Wired but empty</div>}
                  {!empty && v?.text && <div className={s.inputText}>{v.text.slice(0, 140)}{v.text.length > 140 ? '…' : ''}</div>}
                  {i.port === 'pictures' && (
                    <div className={s.roleRow} role="radiogroup" aria-label={`Role of ${i.source.title}`}>
                      {PICTURE_ROLES.map((r) => {
                        const on = roleOf(node.params, i.source.id, idx) === r.id;
                        return (
                          <button key={r.id} type="button" role="radio" aria-checked={on} title={r.hint} data-role={r.id}
                            className={`${s.chip} ${s.chipSmall} ${on ? s.chipOn : ''}`} onClick={() => setRole(i.source.id, r.id)}>{r.label}</button>
                        );
                      })}
                    </div>
                  )}
                  {i.port === 'annotated' && regions.lines.length > 0 && (
                    <ol className={s.regions} data-gen-regions>
                      {regions.lines.map((l) => <li key={l}>{l}</li>)}
                    </ol>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {inputs.some((i) => i.port === 'sketch') && <ParamField node={node} id="sketchStrength" />}
      </Section>

      <Section title={mode === 'image' ? 'Picture' : 'Text'}>
        {mode === 'image' ? (
          <>
            <ParamField node={node} id="model" />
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
            <div className={s.names} data-gen-names aria-live="polite">
              <div>→ <b data-gen-name-first>{plan.names.first || '—'}</b></div>
              {plan.counts.runs > 1 && <div>… <b data-gen-name-last>{plan.names.last}</b> <span className={s.dim}>(+{plan.counts.runs - 1} more)</span></div>}
              <div className={s.dim}>in <span data-gen-folder>{plan.folderLabel}</span> · never overwrites (a taken name gets _2)</div>
            </div>
          </>
        )} />
        <ParamField node={node} id="saveTo" />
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
        <ParamField node={node} id="subfolder" extra={saveTo === 'project'
          ? <small className={s.note}>In the project folder a sub-folder becomes a name prefix (shop-…), so the files stay in {plan.folderLabel}.</small>
          : undefined} />
        {mode === 'image' && <ParamField node={node} id="format" />}
        <ParamField node={node} id="confirmAbove" />
      </Section>

      {(plan.blockers.length > 0 || plan.warnings.length > 0 || folderProblem) && (
        <div className={s.checks} data-gen-checks>
          {plan.blockers.map((b) => <div key={b} className={s.blocker} role="alert" data-gen-blocker><AlertTriangle size={12} /> {b}</div>)}
          {folderProblem && !plan.blockers.includes(folderProblem) && (
            <div className={s.blocker} role="alert" data-gen-blocker data-gen-folder-blocker><AlertTriangle size={12} /> {folderProblem}</div>
          )}
          {plan.warnings.map((w) => <div key={w} className={s.warning} data-gen-warning>{w}</div>)}
        </div>
      )}

      {first && (
        <details className={s.exact} data-gen-exact>
          <summary>Show exact prompt{first.pictures.length ? ` + ${first.pictures.length} picture${first.pictures.length > 1 ? 's' : ''}` : ''} (run 1 of {plan.counts.runs})</summary>
          <pre className={s.prompt} data-gen-prompt>{first.prompt}</pre>
          {first.pictures.length > 0 && (
            <ol className={s.sent}>
              {first.pictures.map((p, k) => (
                <li key={`${p.variantId}-${k}`}>
                  <img src={p.src} alt="" />
                  <span>{k + 1}. {p.label}<small> · {p.role}</small></span>
                </li>
              ))}
            </ol>
          )}
          <div className={s.dim}>{plan.call.route === 'nb3' ? 'Sent to Nano Banana 3' : mode === 'text' ? 'Sent to Gemini 3.8 Flash' : 'Sent to Nano Banana 2'}{(first.masked ?? plan.call.masked) ? ' with a hard mask from the change regions (outside stays pixel-identical)' : ''}{first.seed !== undefined ? ` · seed ${first.seed}` : ''} · ≈ {formatUsd(first.usd)} per run</div>
        </details>
      )}

      <div className={s.runRow}>
        <button type="button" className={`${wf.tbtn} ${s.runFirst}`} data-gen-run="first" disabled={!canRun}
          title={canRun ? 'One run only — check it before paying for the batch' : plan.blockers[0] ?? folderProblem ?? undefined} onClick={() => start('first')}>
          <Play size={12} /> Run first item · ≈ {formatUsd(scopeUsd(plan, 'first', node))}
        </button>
        <button type="button" className={`${wf.tbtn} ${wf.runBtn} ${wf.inspectorRun}`} data-gen-run="all" disabled={!canRun}
          data-gen-resume={pendingAll.resuming ? pendingAll.saved : undefined}
          title={canRun ? (pendingAll.resuming
            ? `${pendingAll.saved} of ${plan.counts.runs} already saved — only the rest is sent and paid`
            : `${plan.formula} — asks first above ${formatUsd(limit)}`) : plan.blockers[0] ?? folderProblem ?? undefined} onClick={() => start('all')}>
          {running ? <Loader2 size={13} className={wf.spin} /> : <Play size={13} />}
          {running ? `Generating… ${typeof node.progress === 'number' ? `${Math.round(node.progress * 100)}%` : ''}` : runAllLabel}
        </button>
        {running && (
          <button type="button" className={wf.tbtn} onClick={() => requestExpandStop(node.id)} aria-label="Stop after the current run" title="Stop after the current run"><Square size={12} /></button>
        )}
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

      {node.status === 'error' && node.error && !running && <div className={wf.errorText} role="alert" data-gen-error>{node.error}</div>}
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
  if (node.status === 'error' && node.error) {
    return <div className={`${s.cardNote} ${s.cardNoteBad}`} data-card-note="generate" role="status" title={node.error}>{node.error}</div>;
  }
  return <div className={`${s.cardNote} ${note.bad ? s.cardNoteBad : ''}`} data-card-note="generate" title="Runs and price of Run all (open the node to run)">{note.text}</div>;
};

registerNodePanel('generate', { Panel: GeneratePanel, replaceForm: true, ownsRun: true });
registerCardNote('generate', GenerateCardNote);
