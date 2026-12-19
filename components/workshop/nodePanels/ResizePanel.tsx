// Resize node inspector ('image-expand') — W7 lane `resize`, R18 lane PANEL (N6, N7).
//
// The panel CONFIGURES; the toolbar RUNS and prices (no Run button, no price, no "Expand & save" — N6). Order (N6):
//   status  running (with Stop) / failure / older-settings switch
//   1. What will be made — the sentence ("Fit ‹picture› to ‹16:9› ‹2K› · free"), the facts line (planLine), the next file
//   2. Source — the wired picture(s) or pictures/folders paths
//   3. Frame & mode — Extend · Fit · Zoom · Scale chips, shape (+ portrait/landscape swap), size chips, the drag editor ON
//      the picture (./expand/FrameEditor.tsx: each drag = one labelled undo step; the stage shows Source or Result)
//   4. Model — Extend only: the model chip (same ModelChip as Generate), original pixels, alternatives, new-area words
//   5. Output — Generate's Output block: saved/next line, format chips, file name + tokens, Save to (stored `library` is
//      shown as "Project folder" and never rewritten), Choose folder…
// "Last saved" lives in the Versions tab (N7, ../expand/ResizeVersionsHead.tsx). Creativity and Seed are not shown
// (not sent — do-not-add list). Folds are remembered per card TYPE (`usePanelSections('image-expand')`).
import React, { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { Check, ChevronRight, FolderOpen, Loader2, Square } from 'lucide-react';
import type { ParamDef, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { usePipelineStore } from '@/stores/pipelineStore';
import { outputExtension, renderName, RESIZE_NAME_TEMPLATE } from '@/lib/expand/geometry';
import { DEFAULT_EXPAND_MODEL, EXPAND_MODELS, normalizeFillMode } from '@/lib/expand/prompt';
import { OUTPUT_SIZES, planLine, resizeLayout, resizeSettings, SHAPE_RATIOS } from '@/lib/expand/resize';
import { checkExpandTarget, requestExpandStop } from '@/lib/expand/client';
import { useKeyModels } from '@/lib/ai/keyModels';
import { modelFailuresVersion, noteSaveCheck, resizeFailure, resizeRunNote, resizeSaveKey, saveRefusalFor, subscribeModelFailures } from '@/lib/pipeline/runState';
import { useUserStore } from '@/stores/userStore';
import { lastSaved, versionRows } from '@/lib/pipeline/versionInfo';
import { placeWord } from '@/components/layout/explorerReveal';
import { ExpandPlacementField, ExpandSourcesField } from '../expand/ExpandFields';
import { useExpandSources } from '../expand/useExpandSources';
import { FrameEditor } from '../expand/FrameEditor';
import { commitPatch } from '../expand/frameCommit';
import { ResizeVersionsHead } from '../expand/ResizeVersionsHead';
import {
  frameSummary, HIDDEN_PARAMS, modeLabel, RESIZE_MODES, RESIZE_SECTION_OPEN, RESIZE_SECTIONS,
  resizeModelSummary, resizeModeOf, resizeModePatch, resizeOutputSummary, saveToWord,
  currentResizeField, sectionOfResizeField, subscribeResizeField,
  type ResizeMode, type ResizeSectionKey,
} from '../expand/frameRules';
import { radioStep } from '../prompt/GenerateInputList';
import { ModelChip } from './ModelChip';
import { usePanelSections } from './panelSections';
import wf from '../WorkshopFlow.module.css';
import styles from '../expand/ExpandFields.module.css';
import s from './GeneratePanel.module.css';
import { registerNodePanel, type NodePanelEntry, type NodePanelProps } from './registry';
import { ResizeCardFace, ResizeCardSubtitle } from './ResizeCardFace';

const TYPE = 'image-expand';
const FIELD_ID = (node: PipelineNode, p: ParamDef) => `resize-${node.id}-${p.id}`;
const DEF = () => PIPELINE_NODE_DEFS[TYPE];
const paramDef = (id: string): ParamDef | undefined => DEF()?.params.find((p) => p.id === id);
const val = (node: PipelineNode, id: string) => node.params[id] ?? paramDef(id)?.default;

function visible(params: Record<string, unknown>, p: ParamDef | undefined): boolean {
  if (!p) return false;
  if (!p.visibleWhen) return true;
  const v = params[p.visibleWhen.param] ?? paramDef(p.visibleWhen.param)?.default;
  return p.visibleWhen.in.includes(v as never);
}

/** Space on a panel control acts on that control, not the canvas pan (same rule as the Generate panel, A11Y-03). */
const SPACE_KEEPERS = 'button, summary, select, [role="radio"], [role="checkbox"], [role="switch"], [role="button"], [tabindex]';
function keepSpace(e: React.KeyboardEvent): void {
  if (e.key !== ' ' && e.code !== 'Space') return;
  const t = e.target as Element | null;
  if (t && typeof t.closest === 'function' && t.closest(SPACE_KEEPERS)) e.stopPropagation();
}

const Field: React.FC<{ node: PipelineNode; param: ParamDef; options?: { value: string; label: string; disabled?: string }[] }> = ({ node, param, options }) => {
  const setParam = usePipelineStore((st) => st.setParam);
  const id = FIELD_ID(node, param);
  const raw = node.params[param.id];
  const value = param.id === 'fillMode' ? normalizeFillMode(raw) : raw ?? param.default;
  const set = (v: unknown) => setParam(node.id, param.id, v);
  const helpId = param.help ? `${id}-help` : undefined;
  let input: React.ReactNode;
  switch (param.widget) {
    case 'select': {
      const list: { value: string; label: string; disabled?: string }[] = options ?? (param.options ?? []).map((o) => ({ value: String(o.value), label: o.label }));
      const stored = String(value ?? '');
      const missing = stored !== '' && !list.some((o) => o.value === stored);
      input = (
        <select id={id} className={wf.selectInput} value={stored} aria-describedby={helpId} onChange={(e) => set(e.target.value)} data-resize-param={param.id}>
          {missing && <option value={stored}>{stored}</option>}
          {list.map((o) => (
            <option key={o.value} value={o.value} disabled={!!o.disabled} title={o.disabled}>{o.label}{o.disabled ? ' — unavailable' : ''}</option>
          ))}
        </select>
      );
      break;
    }
    case 'number':
      input = <input id={id} type="number" className={wf.input} value={Number(value ?? 0)} min={param.min} max={param.max} step={param.step ?? 1}
        aria-describedby={helpId} onChange={(e) => set(Number(e.target.value))} data-resize-param={param.id} />;
      break;
    case 'slider':
      input = (
        <div className={wf.sliderRow}>
          <input id={id} type="range" className={wf.slider} value={Number(value ?? 0)} min={param.min ?? 0} max={param.max ?? 1} step={param.step ?? 0.05}
            aria-describedby={helpId} onChange={(e) => set(Number(e.target.value))} data-resize-param={param.id} />
          <span className={wf.sliderValue}>{String(value ?? 0)}</span>
        </div>
      );
      break;
    case 'textarea':
      input = <textarea id={id} className={wf.textarea} rows={2} value={String(value ?? '')} placeholder={param.placeholder} aria-describedby={helpId} onChange={(e) => set(e.target.value)} data-resize-param={param.id} />;
      break;
    case 'toggle':
      return (
        <label className={s.check} data-resize-param={param.id}>
          <input type="checkbox" checked={value === true} onChange={(e) => set(e.target.checked)} /> {param.label}
        </label>
      );
    case 'color':
      input = <input id={id} type="color" value={String(value ?? '#000000')} aria-describedby={helpId} onChange={(e) => set(e.target.value)} data-resize-param={param.id} />;
      break;
    default:
      input = <input id={id} type="text" className={wf.input} value={String(value ?? '')} placeholder={param.placeholder} aria-describedby={helpId} onChange={(e) => set(e.target.value)} data-resize-param={param.id} />;
  }
  return (
    <div className={wf.field} data-resize-field={param.id}>
      <label className={wf.fieldLabel} htmlFor={id}>{param.label}</label>
      {input}
      {param.help && <div id={helpId} className={wf.fieldHelp}>{param.help}</div>}
    </div>
  );
};

/** A param of the def, drawn only when its visibleWhen holds and it exists. */
const P: React.FC<{ node: PipelineNode; id: string; options?: { value: string; label: string; disabled?: string }[] }> = ({ node, id, options }) => {
  const p = paramDef(id);
  if (!p || !visible(node.params, p)) return null;
  return <Field node={node} param={p} options={options} />;
};

type Chip = { value: string; label: string; note?: string; why?: string };

/** Radio chips (all options visible, the default marked); arrows move + pick (roving tab stop). */
const Chips: React.FC<{ label: string; value: string; options: Chip[]; dflt?: string; onPick: (v: string) => void; hook?: string }> = ({ label, value, options, dflt, onPick, hook }) => {
  const labelId = useId();
  const list = options.some((o) => o.value === value) || !value ? options : [{ value, label: value }, ...options];
  const current = Math.max(0, list.findIndex((o) => o.value === value));
  const pick = (v: string, el?: HTMLElement | null) => {
    if (list.find((o) => o.value === v)?.why) return;
    if (v !== value) onPick(v);
    const group = el?.closest('[role="radiogroup"]');
    window.setTimeout(() => group?.querySelector<HTMLElement>(`[data-chip-value="${CSS.escape(v)}"]`)?.focus({ preventScroll: true }), 0);
  };
  return (
    <div className={wf.field}>
      <div className={wf.fieldLabel} id={labelId}>{label}</div>
      <div className={s.chipRow} role="radiogroup" aria-labelledby={labelId} data-resize-chips={hook} data-resize-param={hook} tabIndex={-1}
        onFocus={(e) => { if (e.target === e.currentTarget) e.currentTarget.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true }); }}>
        {list.map((o, i) => {
          const on = o.value === value;
          return (
            <button key={o.value} type="button" role="radio" aria-checked={on} tabIndex={i === current ? 0 : -1} data-chip-value={o.value}
              aria-disabled={o.why ? true : undefined} title={o.why ?? (o.value === dflt ? `${o.label} (default)` : o.label)}
              className={`${s.chip} ${on ? s.chipOn : ''}`}
              onClick={(e) => pick(o.value, e.currentTarget)}
              onKeyDown={(e) => {
                const next = radioStep(e.key, i, list.length);
                if (next === null) return;
                e.preventDefault();
                e.stopPropagation();
                pick(list[next].value, e.currentTarget);
              }}>
              {on && <Check size={11} aria-hidden />}{o.label}
              {o.note && <small className={styles.modeWord}>{o.note}</small>}
              {o.value === dflt && <small className={s.dflt}>default</small>}
            </button>
          );
        })}
      </div>
    </div>
  );
};

/** A foldable section; open/closed is remembered per card TYPE. A folded section says what it holds in one line. */
const Section: React.FC<{ nodeId: string; k: ResizeSectionKey; summary?: string; children: React.ReactNode }> = ({ nodeId, k, summary, children }) => {
  const sections = usePanelSections(TYPE);
  const open = sections.isOpen(k, RESIZE_SECTION_OPEN[k]);
  // A card-face word for a field in this section opens it (a reveal, not a remembered fold choice).
  const request = useSyncExternalStore(subscribeResizeField, currentResizeField, () => null);
  useEffect(() => {
    if (request && request.nodeId === nodeId && sectionOfResizeField(request.field) === k && !open) sections.reveal(k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, nodeId, k]);
  const title = RESIZE_SECTIONS.find((x) => x.key === k)!.title;
  const bodyId = useId();
  return (
    <div className={`${wf.section} ${s.section}`} data-resize-section={k}>
      <button type="button" className={`${wf.sectionToggle} ${s.sectionToggle}`} aria-expanded={open} aria-controls={bodyId}
        data-resize-section-toggle={k} onClick={() => sections.setOpen(k, !open)}
        title={open ? `Fold ${title} (remembered for every Resize card)` : `Open ${title}`}>
        <ChevronRight size={12} aria-hidden style={{ transform: open ? 'rotate(90deg)' : undefined, transition: 'transform 0.15s' }} />
        <span className={s.sectionTitle}>{title}</span>
        {!open && summary ? <small className={s.sectionSummary} data-resize-section-summary>{summary}</small> : null}
      </button>
      <div id={bodyId} hidden={!open} className={s.sectionBody}>{open && children}</div>
    </div>
  );
};

/** Old Expand params → Resize params (same shape where the old preset was a ratio). */
function migrateLegacy(params: Record<string, unknown>): Record<string, unknown> {
  const m = typeof params.size === 'string' ? /^ratio-(\d+)-(\d+)$/.exec(params.size) : null;
  const r = m ? (m[1] === '239' ? '2.39:1' : `${m[1]}:${m[2]}`) : 'keep';
  return {
    outputSize: 'source',
    ratio: SHAPE_RATIOS.some((x) => x.value === r) ? r : 'keep',
    fit: 'extend', anchor: 'free', originalPixels: params.keepOriginal === false ? 'redetail' : 'keep',
    fillMode: normalizeFillMode(params.fillMode),
  };
}

/** "Nano Banana 3" for the stored Extend model (the chip owns the full menu). */
function modelShort(params: Record<string, unknown>): string {
  const id = String(params.model ?? DEFAULT_EXPAND_MODEL);
  const row = (EXPAND_MODELS as readonly { value: string; label: string }[]).find((m) => m.value === id);
  return row ? row.label.split(/ — | \(/)[0].trim() : id;
}

const NAME_TOKENS = ['name', 'node', 'v', 'w', 'h', 'ratio', 'q', 'date', 'time', 'model', 'n'] as const;
const CONTENT = ['fillMode', 'framing', 'subjectNote', 'prompt', 'lighting', 'artStyle', 'negative'];

/**
 * R18 FIX O8 (ADV-10): a refused save folder is flagged as soon as it is chosen — one free check-only call (no picture
 * read, no model, nothing written) per folder, after typing settles. The answer goes to runState (`noteSaveCheck`), so
 * the toolbar blocks the card at once and the Output line says why.
 */
function useSaveCheck(node: PipelineNode, sourcePath: string | undefined): { state: 'idle' | 'checking' | 'ok' | 'refused'; reason?: string } {
  const key = resizeSaveKey(node.params);
  const projectId = useUserStore((st) => (st.currentProject as { id?: string } | null | undefined)?.id);
  const [state, setState] = useState<{ key: string; state: 'checking' | 'ok' | 'refused'; reason?: string } | null>(null);
  useEffect(() => {
    if (!key) { setState(null); return undefined; }
    const p = node.params;
    const to = String(p.saveTo ?? 'library');
    if (to === 'folder' && !String(p.folder ?? '').trim()) { setState(null); return undefined; }
    if ((to === 'same' || to === 'subfolder') && !sourcePath) { setState(null); return undefined; }
    let alive = true;
    setState({ key, state: 'checking' });
    const t = window.setTimeout(() => {
      void checkExpandTarget({
        saveTo: to, folder: typeof p.folder === 'string' ? p.folder : undefined, subfolder: typeof p.subfolder === 'string' ? p.subfolder : undefined,
        source: { path: sourcePath, originPath: sourcePath }, ...(projectId ? { projectId } : {}),
      }).then(() => {
        if (!alive) return;
        noteSaveCheck(node.id, key, null);
        setState({ key, state: 'ok' });
      }).catch((err: unknown) => {
        if (!alive) return;
        const why = (err instanceof Error ? err.message : String(err)).trim() || 'the folder was refused';
        noteSaveCheck(node.id, key, why);
        setState({ key, state: 'refused', reason: why });
      });
    }, 500);
    return () => { alive = false; window.clearTimeout(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, sourcePath, projectId, node.id]);
  if (!state || state.key !== key) return { state: 'idle' };
  return { state: state.state, reason: state.reason };
}

/** O8: the panel's failure = the card's ONE plain sentence; the raw server text only under Details (ADV-11: short). */
const FailureBlock: React.FC<{ node: PipelineNode; apiKey?: string }> = ({ node, apiKey }) => {
  const km = useKeyModels(apiKey || undefined);
  useSyncExternalStore(subscribeModelFailures, modelFailuresVersion, modelFailuresVersion);
  const failed = node.status === 'error';
  const f = failed ? resizeFailure(node, { apiKey: apiKey || undefined, served: km.served, worked: km.worked }) : null;
  const note = failed ? null : resizeRunNote(node);
  const text = f?.text ?? note?.text;
  const details = f?.details ?? note?.details ?? '';
  if (!text) return null;
  return (
    <div className={`${styles.summary} ${failed ? styles.summaryError : ''}`} role="status" data-resize-error data-resize-error-kind={f?.kind ?? note?.kind}>
      <div data-resize-error-text>{text}</div>
      {details && details !== text && (
        <details className={s.request} data-resize-error-details>
          <summary>Details</summary>
          <pre style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 96, overflow: 'auto', font: '11px/1.3 Menlo, ui-monospace, monospace' }}>{details}</pre>
        </details>
      )}
    </div>
  );
};

export const ResizePanel: React.FC<NodePanelProps> = ({ node, apiKey }) => {
  const def = DEF();
  const setParam = usePipelineStore((st) => st.setParam);
  const isRunning = usePipelineStore((st) => st.runningNodeIds.includes(node.id));
  const found = useExpandSources(node);
  const [picking, setPicking] = useState(false);
  const [pickNote, setPickNote] = useState<string | null>(null);
  const saveCheck = useSaveCheck(node, found.sources[0]?.path);
  if (!def) return null;
  const params = node.params;
  const settings = resizeSettings(params);
  const mode: ResizeMode = resizeModeOf(params);
  const title = node.title || 'Resize';

  // Live name preview: same renderName the server uses; {v} = next version of this node.
  const source = found.sources[0];
  const src = source ? { w: source.width, h: source.height } : { w: 1600, h: 1200 };
  const layout = resizeLayout(src, settings, params.resolution);
  const stem = source ? source.label.replace(/\.[^.]+$/, '') : 'picture';
  const srcExt = source ? (source.label.split('.').pop() ?? 'png') : 'png';
  const outSize = settings.outputSize === 'source' || settings.outputSize === 'exact' ? `${layout.canvas.w}x${layout.canvas.h}` : settings.outputSize;
  const fileName = `${renderName(params.nameTemplate ?? RESIZE_NAME_TEMPLATE, {
    name: stem, node: node.title, v: node.variants.length + 1, w: layout.canvas.w, h: layout.canvas.h,
    preset: settings.ratio, model: String(params.model ?? ''), n: 1, q: settings.legacy ? layout.tier : outSize,
  })}.${outputExtension(params.format, srcExt)}`;
  const noFolder = found.fromWire && !source?.path;
  const saveTo = String(params.saveTo ?? 'library');
  const projectPlace = saveToWord('library');
  const where = saveTo === 'folder'
    ? (String(params.folder ?? '').trim() || 'the folder you choose')
    : saveTo === 'library' || saveTo === 'project' || noFolder || !source?.folder
      ? projectPlace
      : saveTo === 'subfolder' ? `${source.folder}/${String(params.subfolder || 'resized')}` : source.folder;
  const noFolderReason = 'this picture has no folder — it came through a wire';
  const rows = versionRows(node);
  const last = lastSaved(rows);
  const refusal = saveCheck.state === 'refused' ? saveCheck.reason : saveCheck.state === 'idle' ? saveRefusalFor(node) : undefined;
  const refusalText = refusal ? resizeFailure({ ...node, status: 'error', error: refusal }).text : null;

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
    const cur = String(params.nameTemplate ?? RESIZE_NAME_TEMPLATE);
    setParam(node.id, 'nameTemplate', `${cur}${cur && !/[_\-\s]$/.test(cur) ? '_' : ''}{${tok}}`);
  };

  const count = found.sources.length;
  const what = count > 1 ? `${count} pictures` : source ? stem : 'your picture';
  const shape = settings.ratio === 'keep' ? 'its own shape' : settings.ratio === 'custom' ? `${settings.customRatio[0]}:${settings.customRatio[1]}` : settings.ratio;
  const sizeWord = settings.outputSize === 'source' ? 'source pixels' : settings.outputSize === 'exact' ? `${layout.canvas.w} × ${layout.canvas.h}` : settings.outputSize;
  const sentence = settings.legacy
    ? `Resize ${what} (older Expand settings)`
    : mode === 'scale' ? `Scale ${what} to ${sizeWord}` : `${modeLabel(mode)} ${what} to ${shape} · ${sizeWord}`;
  const progress = typeof node.progress === 'number' ? ` ${Math.round(node.progress * 100)} %` : '';
  const variantCount = Number(val(node, 'variantCount') ?? 1);

  // Save to: stored `library` (or Generate's `project`) is shown as "Project folder" and never rewritten.
  const saveToOptions = ((paramDef('saveTo')?.options ?? []) as { value: string | number | boolean; label: string }[]).map((o) => {
    const v = String(o.value);
    const value = v === 'library' && saveTo === 'project' ? 'project' : v;
    return {
      value,
      label: saveToWord(value === 'folder' ? 'folder' : value) + (value === 'folder' ? '…' : ''),
      disabled: noFolder && (v === 'same' || v === 'subfolder') ? noFolderReason : undefined,
    };
  });
  const formatOptions: Chip[] = [
    { value: 'same', label: 'Same as original' }, { value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPEG' }, { value: 'webp', label: 'WebP' },
  ];
  const format = String(val(node, 'format') ?? 'same');
  const sizeChips: Chip[] = OUTPUT_SIZES.map((o) => ({ value: o.value, label: o.value === 'source' ? 'Source' : o.value === 'exact' ? 'Exact' : o.value }));

  return (
    <div className={s.panel} data-resize-panel data-resize-mode={mode} onKeyDown={keepSpace}>
      {/* Status: running (with Stop — toolbar Stop does the same) or the last failure. */}
      {isRunning && (
        <div className={s.status} data-resize-status="running">
          <Loader2 size={12} className={wf.spin} aria-hidden />
          <span>Resizing…{progress}</span>
          <button type="button" className={wf.tbtn} onClick={() => requestExpandStop(node.id)} data-resize-stop
            aria-label="Stop after the current picture" title="Stop after the current picture"><Square size={12} aria-hidden /> Stop</button>
        </div>
      )}
      {node.error && !isRunning && <FailureBlock node={node} apiKey={apiKey} />}
      {settings.legacy && (
        <div className={styles.summary} role="note" data-resize-legacy>
          Saved with the older Expand settings ({String(params.size ?? 'ratio-16-9')}) — they still run as before.{' '}
          <button type="button" className={`${wf.layerAddBtn} ${styles.editorBtn}`} onClick={() => commitPatch(node.id, migrateLegacy(params), `Switched ${title} to Resize settings`)}>Switch to Resize settings</button>
        </div>
      )}

      {/* 1. What will be made */}
      <Section nodeId={node.id} k="made" summary={sentence}>
        <div className={s.outLine} data-resize-sentence>
          <span><b>{sentence}</b>{' · '}{mode === 'extend' ? <>with <b>{modelShort(params)}</b></> : <span data-resize-free>free — no model</span>}</span>
          {/* O10 (ADV-14): the model chip stays reachable in the free modes, greyed — its menu says why no model is used */}
          {mode !== 'extend' && <span className={s.modelChipSlot} data-resize-free-chip><ModelChip node={node} apiKey={apiKey} placement="panel" fieldHook={false} /></span>}
        </div>
        <div className={styles.facts} data-resize-plan>{planLine(src, settings, layout)}{source ? '' : ' (example picture)'}</div>
        <div className={styles.facts} data-resize-made-file>
          → <b>{fileName}</b> in {where}{variantCount > 1 && mode === 'extend' ? ` · ${variantCount} alternatives per picture` : ''}{count > 1 ? ` · ${count} files` : ''}
        </div>
      </Section>

      {/* 2. Source */}
      <Section nodeId={node.id} k="source" summary={found.fromWire ? (count > 1 ? `${count} wired pictures` : `wired: ${source?.label ?? '…'}`) : count ? `${count} picture${count === 1 ? '' : 's'} from folders` : 'none yet'}>
        <div className={wf.field} data-resize-field="sources" data-resize-param="sources">
          <div className={wf.fieldLabel}>{paramDef('sources')?.label ?? 'Pictures or folders'}</div>
          <ExpandSourcesField node={node} value={params.sources} placeholder={paramDef('sources')?.placeholder} onChange={(v) => setParam(node.id, 'sources', v)} />
          <div className={wf.fieldHelp}>Leave empty to resize the picture wired into the Image input.</div>
        </div>
        <P node={node} id="recursive" />
      </Section>

      {/* 3. Frame & mode */}
      <Section nodeId={node.id} k="frame" summary={frameSummary(mode, params)}>
        {settings.legacy ? (
          <div className={wf.field}>
            <div className={wf.fieldLabel}>Original — position and size</div>
            <ExpandPlacementField node={node} value={params.placement} onChange={(v) => setParam(node.id, 'placement', v)} />
          </div>
        ) : (
          <>
            <Chips label="Mode" hook="mode" value={mode} dflt="fit"
              options={RESIZE_MODES.map((m) => ({ value: m.value, label: m.label, note: m.word }))}
              onPick={(v) => commitPatch(node.id, resizeModePatch(v as ResizeMode, params), `Switched ${title} to ${modeLabel(v as ResizeMode)}`)} />
            <div className={wf.fieldHelp} data-resize-mode-help>{RESIZE_MODES.find((m) => m.value === mode)?.help}</div>
            {mode === 'fit' && (
              <Chips label="Where the shapes differ" hook="fit" value={String(params.fit ?? 'crop') === 'fit' ? 'fit' : 'crop'}
                options={[{ value: 'crop', label: 'Cut the edges' }, { value: 'fit', label: 'Keep it all, add bands' }]}
                onPick={(v) => commitPatch(node.id, { fit: v }, v === 'fit' ? `Kept the whole picture on ${title}` : `Cut the edges on ${title}`)} />
            )}
            {mode === 'fit' && <P node={node} id="fitColour" />}
            {mode !== 'scale' && <P node={node} id="ratio" />}
            {mode !== 'scale' && <P node={node} id="customRatioW" />}
            {mode !== 'scale' && <P node={node} id="customRatioH" />}
            {mode === 'extend' && settings.ratio === 'keep' && ['extendTop', 'extendRight', 'extendBottom', 'extendLeft'].map((id) => <P key={id} node={node} id={id} />)}
            <Chips label="Output size" hook="outputSize" value={String(params.outputSize ?? '2K')} dflt={String(paramDef('outputSize')?.default ?? '2K')}
              options={sizeChips} onPick={(v) => setParam(node.id, 'outputSize', v)} />
            <P node={node} id="exactWidth" />
            <P node={node} id="exactHeight" />
            {mode === 'scale' && settings.outputSize === 'source' && <P node={node} id="scalePct" />}
            {mode === 'zoom' && <P node={node} id="zoom" />}
            <FrameEditor node={node} found={found} mode={mode} />
          </>
        )}
      </Section>

      {/* 4. Model — Extend only */}
      {mode === 'extend' && (
        <Section nodeId={node.id} k="model" summary={resizeModelSummary({ model: modelShort(params), originalPixels: val(node, 'originalPixels'), count: variantCount })}>
          <div className={wf.field}>
            <div className={wf.fieldLabel}>Model</div>
            <span className={s.modelChipSlot} data-resize-model data-resize-param="model"><ModelChip node={node} apiKey={apiKey} placement="panel" /></span>
          </div>
          <P node={node} id="originalPixels" />
          <P node={node} id="variantCount" />
          {CONTENT.map((id) => <P key={id} node={node} id={id} />)}
          {def.params.filter((p) => p.section === 'Model' && !HIDDEN_PARAMS.has(p.id) && !['model', 'variantCount', 'feather'].includes(p.id)).map((p) => <P key={p.id} node={node} id={p.id} />)}
          {paramDef('feather') && (
            <details className={s.request} data-resize-details>
              <summary>Details</summary>
              <P node={node} id="feather" />
            </details>
          )}
        </Section>
      )}

      {/* 5. Output — the same block as Generate's */}
      <Section nodeId={node.id} k="output" summary={refusalText ? `⚠ ${refusalText}` : resizeOutputSummary({ format, where, next: fileName })}>
        <div className={s.outLine} data-resize-out title={`${where}/${fileName}`}>
          <span>
            {last && <>Saved <b data-resize-out-last>{last.name}</b>{placeWord(last.where) !== where ? <> in {placeWord(last.where)}</> : null} · </>}
            {last ? 'next' : 'Next'} <b data-resize-out-name>{fileName}</b>{' · in '}<span data-resize-out-where>{where}</span>
          </span>
        </div>

        <Chips label="Format" hook="format" value={format} dflt="same" options={formatOptions} onPick={(v) => setParam(node.id, 'format', v)} />
        {(format === 'jpg' || format === 'webp') && <P node={node} id="quality" />}
        <div className={wf.field} data-resize-field="nameTemplate">
          <label className={wf.fieldLabel} htmlFor={`resize-${node.id}-nameTemplate`}>{paramDef('nameTemplate')?.label ?? 'File name'}</label>
          <input id={`resize-${node.id}-nameTemplate`} type="text" className={wf.input} value={String(params.nameTemplate ?? RESIZE_NAME_TEMPLATE)}
            onChange={(e) => setParam(node.id, 'nameTemplate', e.target.value)} data-resize-param="nameTemplate" />
          <div className={s.tokens} role="group" aria-label="Insert a name token">
            {NAME_TOKENS.map((t) => (
              <button key={t} type="button" className={`${s.chip} ${s.chipSmall}`} onClick={() => insertToken(t)}>{`{${t}}`}</button>
            ))}
          </div>
          <div className={s.names} data-resize-name-preview aria-live="polite">
            <div>→ <b>{fileName}</b></div>
            <div className={s.dim}>in {where} · never overwrites (a taken name gets _2)</div>
          </div>
        </div>
        <P node={node} id="saveTo" options={saveToOptions} />
        {/* O9: why a Save-to choice is unavailable is WRITTEN under the select, not only in an option tooltip */}
        {noFolder && <div className={wf.fieldHelp} data-resize-saveto-why>“Same folder” and “Sub-folder beside it” are unavailable: {noFolderReason}.</div>}
        {noFolder && (saveTo === 'same' || saveTo === 'subfolder') && <div className={styles.warn}>Saving to the {projectPlace.toLowerCase()}: {noFolderReason}.</div>}
        {saveTo === 'folder' && (
          <>
            <P node={node} id="folder" />
            {refusalText && <div className={styles.warn} role="alert" data-resize-save-refused>{refusalText}</div>}
            {saveCheck.state === 'ok' && <div className={wf.fieldHelp} data-resize-save-ok>This folder can be used.</div>}
            <div className={s.row}>
              <button type="button" className={`${wf.layerAddBtn} ${styles.editorBtn}`} aria-disabled={picking || undefined} onClick={() => { if (!picking) void pickFolder(); }}>
                {picking ? <Loader2 size={11} className={wf.spin} /> : <FolderOpen size={11} />} Choose folder…
              </button>
              {pickNote && <span className={s.bad}>{pickNote}</span>}
            </div>
          </>
        )}
        {saveTo === 'subfolder' && <P node={node} id="subfolder" />}
        {saveTo !== 'folder' && refusalText && <div className={styles.warn} role="alert" data-resize-save-refused>{refusalText}</div>}
      </Section>
    </div>
  );
};

// N6: no card Run / price (the toolbar runs and prices Resize); N7: "Last saved" heads the Versions tab;
// N5: the card face (sentence + planned frame + result) and the facts-line subtitle.
const entry: NodePanelEntry = {
  Panel: ResizePanel, replaceForm: true, cardRun: false, versionsHead: ResizeVersionsHead, Card: ResizeCardFace, Subtitle: ResizeCardSubtitle,
};
registerNodePanel(TYPE, entry, 'nodePanels/ResizePanel');
