// Generate node panel ('generate') — W10 lane `generate`, R16 lane PANEL, R17 lane PANEL (GX-5/6/8, GX-2 chip, GX-10).
//
// The panel CONFIGURES; the toolbar RUNS (H4): no run row, no spend confirm here (it lives with Run in
// flow/RunTargetButton.tsx), and NO price anywhere in the panel (R17 L1: prices = toolbar Run/confirm + model menu).
//
// Order (R17 L8), top → bottom:
//   top  Make (Pictures | Text) + the model chip (L2, `ModelChip placement="panel"`), status (running + Stop / failure)
//   1. What will be sent — OPEN by default: the exact words of each run (‹ run k of M ›) + every picture with its role
//   2. Inputs — grouped Text · Pictures · Sketch · Characters · Style · Layers · Earlier results, one role line each
//   3. Model & picture — model, shape, size (chips), how many, thinking, background, grounding, safety (MODEL_OPTIONS)
//   4. Output — where + file name line, format (chips, default marked), name tokens, Save to, sub-folder, spend limit
//   5. Results — every version: batch, time, file, where; click = show it on the card
// Every section folds; folds are remembered per card TYPE (`usePanelSections('generate')`, persisted).
// Everything shown comes from ONE pure plan — generatePlan(node, inputs) — the same call the runner makes.
import React, { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, Check, ChevronRight, FolderOpen, Loader2, Square } from 'lucide-react';
import type { ParamDef, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import { runInputsFromGraph, TEXT_PRESETS, type GeneratePlan } from '@/lib/pipeline/generatePlan';
import { planFromGraph } from '@/lib/pipeline/planCache';
import { AddInputChips, GenerateInputList, radioStep, requestSummary, WhatWillBeSent } from '../prompt/GenerateInputList';
import { planBlockers, saveFolderProblem } from '@/lib/pipeline/runners/generate';
import { NAME_TOKENS, outputLine } from '@/lib/files/outputName';
import { MODEL_OPTIONS, modelIdOf, modelTakes, ratioOptionsFor, sizeOptionsFor, thinkingFor } from '@/lib/pipeline/generateModels';
import { versionRows, batchText, whenText, lastSaved, type VersionRow } from '@/lib/pipeline/versionInfo';
import { placeText, placeWord, PROJECT_PLACE, revealInExplorer } from '@/components/layout/explorerReveal';
import { requestExpandStop } from '@/lib/expand/client';
import wf from '../WorkshopFlow.module.css';
import s from './GeneratePanel.module.css';
import { registerNodePanel, type NodePanelProps } from './registry';
import { GenerateCardFace } from './GenerateCardFace';
import { useCheckedNames } from './nextNames';
import { currentGenerateField, subscribeGenerateField } from './generateFaceModel';
import { ModelFixNote, useGenerateRunState, useModelFixFocus } from './GenerateRunState';
import { ModelChip } from './ModelChip';
import { stepCount } from './GenerateCardFaceCount';
import { usePanelSections } from './panelSections';

const DEF = () => PIPELINE_NODE_DEFS.generate;
const paramDef = (id: string): ParamDef | undefined => DEF()?.params.find((p) => p.id === id);
const val = (node: PipelineNode, id: string) => node.params[id] ?? paramDef(id)?.default;

type Option = { value: string | number | boolean; label: string };

/** R17 L1: the panel never shows a price — a help sentence that quotes one ("$14 per 1,000") is dropped. */
export const withoutPrice = (help: string): string =>
  help.split(/(?<=[.!?])\s+/).filter((x) => !/\$\s?\d/.test(x)).join(' ');

/** Plain field for one param of the def (labels / options / help stay in lib/pipeline/nodes/generate.ts). */
const ParamField: React.FC<{
  node: PipelineNode; id: string; extra?: React.ReactNode; showHelp?: boolean;
  /** R12 PWR-7: a suffix for an option (“ — not available to your key”). */
  optionNote?: (value: string) => string | undefined;
  /** R16 H5: the options THIS model accepts (replaces the def's list). */
  options?: Option[];
  describedBy?: string;
  /** R17 integrate (OPTIONS P5): the value really SENT when it differs from stored ?? def default (thinkingFor). */
  shown?: unknown;
}> = ({ node, id, extra, showHelp = true, optionNote, options, describedBy, shown }) => {
  const p = paramDef(id);
  const fid = useId();
  const setParam = usePipelineStore((st) => st.setParam);
  if (!p) return null;
  const v = shown !== undefined ? shown : val(node, id);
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
      {p.help && showHelp && withoutPrice(p.help) && <div className={wf.fieldHelp}>{withoutPrice(p.help)}</div>}
    </div>
  );
};

/** R17 L8: the five sections, in order; `fields` = the face words / fix requests that open (reveal) each one. */
export const GENERATE_SECTIONS = [
  { key: 'sent', title: 'What will be sent', fields: ['prompt'] },
  { key: 'inputs', title: 'Inputs', fields: ['inputs'] },
  { key: 'model', title: 'Model & picture', fields: ['aspectRatio', 'imageSize', 'variantCount', 'textPreset', 'textFormat', 'thinking', 'background', 'grounding', 'safety'] },
  { key: 'output', title: 'Output', fields: ['nameTemplate', 'saveTo', 'format'] },
  { key: 'results', title: 'Results', fields: ['results'] },
] as const;
export type GenerateSectionKey = typeof GENERATE_SECTIONS[number]['key'];
/**
 * R17 FIX M9 (panel was 4 screens): the FIRST open of a Generate shows What will be sent + Inputs; the rest start folded
 * with a one-line summary on their header. A section the user opened or folded keeps that choice (per card type).
 */
export const SECTION_OPEN: Record<GenerateSectionKey, boolean> = { sent: true, inputs: true, model: false, output: false, results: false };

/** M9: "Nano Banana 3 · 1:1 · 1K · think medium" — the folded Model & picture header. Pure. */
export function modelSectionSummary(a: { mode: 'image' | 'text'; model?: string; aspect?: string; size?: string; thinking?: string; count?: number; textPreset?: string }): string {
  const each = a.count && a.count > 1 ? `${a.count} each` : '';
  if (a.mode === 'text') return [a.model, a.textPreset, each].filter(Boolean).join(' · ');
  const shape = !a.aspect ? '' : a.aspect === 'source' ? 'as the source shape' : a.aspect;
  const think = a.thinking && a.thinking !== 'off' && a.thinking !== 'none' ? `think ${a.thinking}` : '';
  return [a.model, shape, a.size, think, each].filter(Boolean).join(' · ');
}
/** M9: "PNG · Project folder · next R17_Generate_1.png" — the folded Output header. Pure. */
export function outputSectionSummary(a: { format?: string; where: string; next?: string }): string {
  const fmt = a.format ? (a.format === 'jpg' ? 'JPEG' : a.format.toUpperCase()) : '';
  return [fmt, a.where, a.next ? `next ${a.next}` : ''].filter(Boolean).join(' · ');
}
/** M9: "3 results · newest today 13:13" — the folded Results header. Pure. */
export function resultsSectionSummary(rows: readonly Pick<VersionRow, 'at'>[], now = Date.now()): string {
  if (!rows.length) return 'none yet';
  const newest = Math.max(...rows.map((r) => r.at || 0));
  return [`${rows.length} result${rows.length === 1 ? '' : 's'}`, newest ? `newest ${whenText(newest, now)}` : ''].filter(Boolean).join(' · ');
}
/** M6: the panel's output line — "Saved <last file> · next <name>" (the next name alone before the first save). Pure. */
export function savedNextLine(last: string | undefined, next: string, where: string): string {
  const n = next ? `next ${next}` : 'no file yet';
  return last ? `Saved ${last} · ${n} · in ${where}` : `${n.charAt(0).toUpperCase()}${n.slice(1)} · in ${where}`;
}
/** The section a face word / field request opens (pure). */
export const sectionOfField = (field: string): GenerateSectionKey | undefined =>
  GENERATE_SECTIONS.find((x) => (x.fields as readonly string[]).includes(field))?.key;

/**
 * A foldable section. Open/closed is remembered per card TYPE (`usePanelSections`), so folding Inputs on one Generate
 * folds it on every Generate (and after a reload). A face word for one of its fields opens it (a reveal: not a choice).
 */
const Section: React.FC<{ nodeId: string; type: string; k: GenerateSectionKey; title?: string; count?: string; summary?: string; children: React.ReactNode }> = ({ nodeId, type, k, title, count, summary, children }) => {
  const sections = usePanelSections(type);
  const open = sections.isOpen(k, SECTION_OPEN[k]);
  const def = GENERATE_SECTIONS.find((x) => x.key === k)!;
  const bodyId = useId();
  const request = useSyncExternalStore(subscribeGenerateField, currentGenerateField, () => null);
  useEffect(() => {
    if (request && request.nodeId === nodeId && sectionOfField(String(request.field)) === k && !open) sections.reveal(k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, nodeId, k]);
  const label = title ?? def.title;
  return (
    <div className={`${wf.section} ${s.section}`} data-gen-section={label} data-gen-section-key={k}>
      <button type="button" className={`${wf.sectionToggle} ${s.sectionToggle}`} aria-expanded={open} aria-controls={bodyId}
        data-gen-section-toggle={k} onClick={() => sections.setOpen(k, !open)}
        title={open ? `Fold ${label} (remembered for every ${type === 'generate' ? 'Generate' : type} card)` : `Open ${label}`}>
        <ChevronRight size={12} aria-hidden style={{ transform: open ? 'rotate(90deg)' : undefined, transition: 'transform 0.15s' }} />
        <span className={s.sectionTitle}>{label}</span>
        {/* M9: a folded section says what it holds in one line ("Nano Banana 3 · 1:1 · 1K · think medium"). */}
        {!open && summary ? <small className={s.sectionSummary} data-gen-section-summary>{summary}</small>
          : count && <small className={s.sectionCount}>{count}</small>}
      </button>
      <div id={bodyId} hidden={!open} className={s.sectionBody}>{open && children}</div>
    </div>
  );
};

/**
 * R17 FIX M8 (ADV-11): How many = a stepper (− n +), never a slider — one click changes it by exactly one, the number
 * can be typed, and the face word / a fix request focuses the number (`data-gen-param` on the input).
 */
const CountStepper: React.FC<{ node: PipelineNode; id: string; extra?: React.ReactNode }> = ({ node, id, extra }) => {
  const p = paramDef(id);
  const fid = useId();
  const setParam = usePipelineStore((st) => st.setParam);
  const min = p?.min ?? 1;
  const max = p?.max ?? 6;
  const value = Math.min(max, Math.max(min, Math.round(Number(val(node, id) ?? min)) || min));
  const [draft, setDraft] = useState<string | null>(null);
  const set = (n: number) => { const v = Math.min(max, Math.max(min, Math.round(n))); if (v !== value) setParam(node.id, id, v); };
  // R17 FIX M8 (face P2): ONE stepper for How many — this one; − / + move by exactly one (`stepCount`, shared rule).
  const step = (d: -1 | 1) => set(stepCount(value, d, min, max));
  const commit = () => { if (draft !== null) { const n = Number(draft); if (Number.isFinite(n) && draft.trim() !== '') set(n); setDraft(null); } };
  if (!p) return null;
  const unit = value === 1 ? 'picture each' : 'pictures each';
  return (
    <div className={wf.field}>
      <label className={wf.fieldLabel} htmlFor={fid}>{p.label}</label>
      <div className={s.stepper} role="group" aria-label={`${p.label}: ${value}`} data-gen-stepper={id}>
        <button type="button" className={s.stepBtn} aria-label={`One fewer (${Math.max(min, value - 1)})`} title={value <= min ? `At least ${min}` : 'One fewer'}
          aria-disabled={value <= min || undefined} data-gen-step="-1" onClick={() => { if (value > min) step(-1); }}>−</button>
        <input id={fid} className={s.stepValue} type="text" inputMode="numeric" pattern="[0-9]*" size={2} value={draft ?? String(value)}
          data-gen-param={id} aria-describedby={undefined}
          onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') { e.preventDefault(); commit(); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setDraft(null); set(value + 1); }
            else if (e.key === 'ArrowDown') { e.preventDefault(); setDraft(null); set(value - 1); }
            else if (e.key === 'Escape') setDraft(null);
          }} />
        <button type="button" className={s.stepBtn} aria-label={`One more (${Math.min(max, value + 1)})`} title={value >= max ? `At most ${max}` : 'One more'}
          aria-disabled={value >= max || undefined} data-gen-step="1" onClick={() => { if (value < max) step(1); }}>+</button>
        <span className={s.stepUnit}>{unit}</span>
      </div>
      {extra}
      {p.help && withoutPrice(p.help) && <div className={wf.fieldHelp}>{withoutPrice(p.help)}</div>}
    </div>
  );
};

/**
 * R17 L6: a short list as radio chips (all options visible, the default marked). `data-gen-param` sits on the group
 * (face words / fixes focus it; focus moves on to the checked chip). Arrow keys move + select (roving tab stop).
 */
const ChipRadios: React.FC<{
  node: PipelineNode; id: string; options: Option[]; label?: string;
  /** value → reason it cannot be picked now (aria-disabled + title). */
  disabledWhy?: (value: string) => string | undefined;
  help?: React.ReactNode;
}> = ({ node, id, options, label, disabledWhy, help }) => {
  const p = paramDef(id);
  const setParam = usePipelineStore((st) => st.setParam);
  const labelId = useId();
  const stored = String(val(node, id) ?? '');
  const dflt = String(p?.default ?? '');
  const missing = stored !== '' && !options.some((o) => String(o.value) === stored);
  const list: Option[] = missing ? [{ value: stored, label: `${stored} — not for this model` }, ...options] : options;
  const current = Math.max(0, list.findIndex((o) => String(o.value) === stored));
  const pick = (value: string, el?: HTMLElement | null) => {
    if (disabledWhy?.(value)) return;
    if (value !== stored) setParam(node.id, id, value);
    const group = el?.closest('[role="radiogroup"]');
    window.setTimeout(() => group?.querySelector<HTMLElement>(`[data-chip-value="${CSS.escape(value)}"]`)?.focus({ preventScroll: true }), 0);
  };
  return (
    <div className={wf.field}>
      <div className={wf.fieldLabel} id={labelId}>{label ?? p?.label ?? id}</div>
      <div className={s.chipRow} role="radiogroup" aria-labelledby={labelId} data-gen-param={id} tabIndex={-1}
        onFocus={(e) => { if (e.target === e.currentTarget) e.currentTarget.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true }); }}>
        {list.map((o, i) => {
          const v = String(o.value);
          const on = v === stored;
          const why = disabledWhy?.(v);
          return (
            <button key={v} type="button" role="radio" aria-checked={on} tabIndex={i === current ? 0 : -1} data-chip-value={v}
              aria-disabled={why ? true : undefined} title={why ?? (v === dflt ? `${o.label} (default)` : o.label)}
              className={`${s.chip} ${on ? s.chipOn : ''}`}
              onClick={(e) => pick(v, e.currentTarget)}
              onKeyDown={(e) => {
                const next = radioStep(e.key, i, list.length);
                if (next === null) return;
                e.preventDefault();
                e.stopPropagation();
                pick(String(list[next].value), e.currentTarget);
              }}>
              {on && <Check size={11} aria-hidden />}{o.label}
              {v === dflt && <small className={s.dflt} data-chip-default>default</small>}
            </button>
          );
        })}
      </div>
      {help ?? (p?.help && withoutPrice(p.help) ? <div className={wf.fieldHelp}>{withoutPrice(p.help)}</div> : null)}
    </div>
  );
};

/** Duck-typed (R17 OPTIONS extends MODEL_OPTIONS): the model's own value list for an option, if it declares one. */
function modelField(model: string, field: string): unknown {
  return (MODEL_OPTIONS as unknown as Record<string, Record<string, unknown>>)[model]?.[field];
}
/** Does the card's model take this option? (Known flags via modelTakes; new OPTIONS fields by presence in the table.) */
function takesOption(model: string, field: string): boolean {
  if (field === 'thinking' || field === 'background' || field === 'grounding' || field === 'safety') return modelTakes(model as never, field as never);
  const v = modelField(model, field);
  if (v === undefined) return true; // not a per-model option: the def's visibleWhen decides
  if (Array.isArray(v)) return v.length > 0;
  return !!v;
}
/** The def param's visibleWhen against the card's params. */
function visibleFor(node: PipelineNode, p: ParamDef): boolean {
  if (!p.visibleWhen) return true;
  return p.visibleWhen.in.includes(val(node, p.visibleWhen.param));
}
/** A model-specific list narrows the def's options (values the model declares). */
function narrowed(model: string, id: string): Option[] | undefined {
  const v = modelField(model, id);
  const def = paramDef(id)?.options as Option[] | undefined;
  if (!def || !Array.isArray(v) || !v.every((x) => typeof x === 'string')) return undefined;
  const allowed = new Set(v as string[]);
  const out = def.filter((o) => allowed.has(String(o.value)));
  return out.length ? out : undefined;
}

/** Params the panel draws in fixed places; anything else the def puts in the Picture section is drawn generically. */
const PLACED = new Set(['mode', 'model', 'aspectRatio', 'imageSize', 'thinking', 'background', 'grounding', 'safety', 'variantCount',
  'sketchStrength', 'textModel', 'textPreset', 'textFormat', 'jsonFields', 'instruction', 'roles', 'nameTemplate', 'saveTo', 'folder',
  'subfolder', 'format', 'confirmAbove', 'seed', 'seedLock']);

/** "Up to 4 people · 10 objects" from the model table's documented reference limits (R17 L9), else "Up to N pictures". */
export function pictureLimitText(model: string): string | undefined {
  const refs = modelField(model, 'refs') as { objects?: number; characters?: number; style?: number } | undefined;
  const parts = refs ? [
    typeof refs.characters === 'number' ? `${refs.characters} people` : '',
    typeof refs.objects === 'number' ? `${refs.objects} objects` : '',
    typeof refs.style === 'number' ? `${refs.style} style pictures` : '',
  ].filter(Boolean) : [];
  if (parts.length) return `Up to ${parts.join(' · ')}`;
  const max = modelField(model, 'maxPictures');
  return typeof max === 'number' ? `Up to ${max} pictures per run` : undefined;
}

/** R17 L9: a hard mask never comes back above 2K — say so when 4K/8K is asked with change regions. */
export function maskSizeNotice(plan: Pick<GeneratePlan, 'items' | 'call' | 'warnings'>, size: string): string | undefined {
  const masked = plan.items.some((i) => i.masked) || !!plan.call?.masked;
  if (!masked || !/^(4K|8K)$/i.test(size)) return undefined;
  if (plan.warnings.some((w) => /masked edits run at 2K/i.test(w))) return undefined;
  return `Masked edits run at 2K: with change regions the ${size.toUpperCase()} size is not used.`;
}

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

/** M6: "File missing — <name>" (+ where it was). */
export const missingText = (r: Pick<VersionRow, 'name' | 'where' | 'library'>): string =>
  `File missing — ${r.name} (not in ${r.library ? 'the project folder' : r.where} any more)`;

/** R17 L8 section 5: one row per version (newest first) — batch, time, file, where; click = the card shows it. */
const ResultsList: React.FC<{ node: PipelineNode }> = ({ node }) => {
  const rows = useMemo(() => versionRows(node), [node]);
  const selectVariant = usePipelineStore((st) => st.selectVariant);
  const [note, setNote] = useState<{ id: string; text: string } | null>(null);
  // R17 FIX M6 (BRK-07): a version whose file is gone says so (thumbnail error) instead of a blank square.
  const [missing, setMissing] = useState<ReadonlySet<string>>(() => new Set());
  if (!rows.length) return <div className={s.note} data-gen-results-empty>No results yet — Run selection on the toolbar makes the first one.</div>;
  const reveal = async (r: VersionRow) => {
    if (missing.has(r.id)) { setNote({ id: r.id, text: missingText(r) }); return; }
    // M7 (ADV-04): revealed where the Explorer lists it (the project folder for project saves).
    const res = await revealInExplorer({ nodeId: node.id, variantId: r.id, src: r.url });
    setNote(res.ok ? null : { id: r.id, text: res.reason === 'no-row' ? `In ${r.library ? 'the project folder' : r.where} as ${r.name} (no Explorer row lists it).` : 'Open the Explorer (left side bar) to see it.' });
  };
  return (
    <ol className={s.results} data-gen-results aria-label={`Results of ${node.title}`}>
      {rows.map((r) => (
        <li key={r.id} className={`${s.result} ${r.front ? s.resultFront : ''}`} data-gen-result={r.id} data-front={r.front ? '' : undefined}>
          <button type="button" className={s.resultPick} aria-pressed={r.front} data-gen-result-pick
            title={r.front ? 'The card shows this one' : 'Show this one on the card'}
            onClick={() => { if (!r.front) selectVariant(node.id, r.id); }}>
            {r.url && !r.text && !missing.has(r.id)
              ? <img src={r.url} alt="" className={s.resultThumb} onError={() => setMissing((m) => new Set(m).add(r.id))} />
              : <span className={`${s.resultThumb} ${missing.has(r.id) ? s.resultThumbMissing : ''}`} aria-hidden>{missing.has(r.id) ? '?' : null}</span>}
            <span className={s.resultText}>
              <b>{r.n} / {r.of} · {batchText(r)}</b>
              <span>{whenText(r.at)}{r.w && r.h ? ` · ${r.w} × ${r.h}` : ''}</span>
              {missing.has(r.id)
                ? <span className={`${s.resultFile} ${s.resultMissing}`} data-gen-result-missing>{missingText(r)}</span>
                : <span className={s.resultFile}>{placeWord(r.where)} · {r.name}</span>}
            </span>
          </button>
          <button type="button" className={`${s.chip} ${s.chipSmall}`} data-gen-result-reveal onClick={() => { void reveal(r); }}
            aria-label={`Show ${r.name} in Explorer`} title="Show in Explorer">Show in Explorer</button>
          {note?.id === r.id && <div className={s.note} role="status">{note.text}</div>}
        </li>
      ))}
    </ol>
  );
};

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

  const type = node.type;
  const mode = plan.mode;
  const model = modelIdOf(node.params);
  const saveTo = String(val(node, 'saveTo') ?? 'project');
  const first = plan.items[0];
  // R16 FIX K5 (ADV-01/11): the names the next run really writes (server-checked; the plan's guess until then).
  // R17 FIX FACE P3 (M6): the same line as the card — "Saved <last> · next <name>" (title included).
  const out = outputLine(plan, node.params, checkedNames, lastSaved(versionRows(node)));
  // M7: one word per place ("Library" from the shared line → "Project folder" until FACE's outputName says it).
  const outWhere = placeWord(out.where);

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
  const modelShort = mode === 'image' ? (MODEL_OPTIONS[model]?.short ?? run.model?.short) : run.model?.short ?? 'Gemini 3.8 Flash';
  const sentTo = `Sent to ${modelShort}`
    + `${(first?.masked ?? plan.call.masked) ? ' with a hard mask from the change regions (outside stays pixel-identical)' : ''}`;
  // Centre the field: a plain focus() may scroll it to an edge.
  const hasPicture = inputs.some((i) => i.port === 'pictures' || i.port === 'annotated' || i.port === 'sketch');
  const modelNote = run.state === 'failed:model' ? (
    <ModelFixNote node={node} failure={run.failure} model={run.model} error={node.error} apiKey={apiKey} hasPicture={hasPicture} />
  ) : null;
  // M6: newest version (versionRows = newest first) for the output line + Results summary.
  const rows = versionRows(node);
  const lastRow = rows.find((r) => !r.text) ?? rows[0];
  const setMode = (m: typeof MODES[number], el?: HTMLElement | null) => {
    if (m !== mode) setParam(node.id, 'mode', m);
    const group = el?.parentElement;
    window.setTimeout(() => group?.querySelector<HTMLElement>(`[data-gen-mode-btn="${m}"]`)?.focus({ preventScroll: true }), 0);
  };
  // H5: the shapes / sizes this model accepts ("Same as the picture" stays first).
  const shapeOptions: Option[] = [{ value: 'source', label: 'Same as the picture' }, ...ratioOptionsFor(model)];
  const sizeOptions: Option[] = sizeOptionsFor(model).map((o) => ({ ...o, label: String(o.value) }));
  // H9 → R17 FIX M7: "Library" means the app's shared library only; a project save is listed in the project's folder.
  const saveToOptions: Option[] = ((paramDef('saveTo')?.options ?? []) as Option[])
    .map((o) => (o.value === 'project' ? { ...o, label: PROJECT_PLACE } : o));
  const formatOptions: Option[] = (paramDef('format')?.options ?? []) as Option[];
  const transparent = modelTakes(model, 'background') && String(val(node, 'background') ?? '') === 'transparent';
  const formatWhy = (v: string) => (transparent && v === 'jpg' ? 'JPEG has no transparency — choose PNG or WebP, or set Background to Solid' : undefined);
  const size = String(val(node, 'imageSize') ?? '1K');
  const maskNote = mode === 'image' ? maskSizeNotice(plan, size) : undefined;
  const progress = typeof node.progress === 'number' ? ` ${Math.round(node.progress * 100)}%` : '';
  const batchWhy = plan.counts.runs > 1
    ? ` — ${plan.counts.sets > 1 ? `${plan.counts.sets} pictures` : '1 picture or prompt'} × ${plan.counts.lists > 1 ? `${plan.counts.lists} list values (${listNames.map((n) => `{${n}}`).join(' ')})` : '1'} × ${plan.counts.count} each`
    : '';
  // R17 L9: options the model table declares (grounding, safety …) — drawn in place; any other Picture-section param of
  // the def (a new OPTIONS field) is drawn generically after them, only when the card's model takes it.
  const modelOption = (id: string) => {
    const p = paramDef(id);
    if (!p || !visibleFor(node, p) || !takesOption(model, id)) return null;
    // OPTIONS P5: an unset R16 NB3 card sends "minimal" (thinkingFor), not the def default "medium" — show what is sent.
    const shown = id === 'thinking' ? thinkingFor(model, node.params.thinking) : undefined;
    return <ParamField key={id} node={node} id={id} options={narrowed(model, id)} shown={shown} />;
  };
  const extraOptions = (def.params ?? []).filter((p) => p.section === 'Picture' && !PLACED.has(p.id));
  const sum = requestSummary(plan);
  const modelSummary = modelSectionSummary({
    mode, model: modelShort, aspect: String(val(node, 'aspectRatio') ?? ''), size: mode === 'image' ? size : undefined,
    thinking: mode === 'image' && modelTakes(model, 'thinking') ? String(thinkingFor(model, node.params.thinking) ?? '') : undefined,
    count: Number(val(node, 'variantCount') ?? 1),
    textPreset: mode === 'text' ? TEXT_PRESETS[String(val(node, 'textPreset')) as keyof typeof TEXT_PRESETS]?.label : undefined,
  });
  const versions = node.variants.length;

  return (
    <div ref={rootRef} className={s.panel} data-w10-panel="generate" data-gen-mode={mode} data-run-state={run.state}
      onKeyDown={(e) => { keepSpaceInPanel(e); }}>
      <span className="sr-only" role="status" data-gen-finished>{finished}</span>

      {/* top: what the card makes + the model chip (R17 L2: the same chip as the card face). */}
      <div className={s.modeRow} data-gen-top>
        <div className={s.modeGroup} role="radiogroup" aria-label="Make">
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
        </div>
        <span className={s.modeWith}>with</span>
        <span className={s.modelChipSlot} data-gen-panel-model><ModelChip node={node} apiKey={apiKey} placement="panel" /></span>
      </div>

      {/* Status: running (with Stop) or a model the key cannot reach (jumps to the note). Not sticky. */}
      {running && (
        <div className={s.status} data-gen-status="running">
          <Loader2 size={12} className={wf.spin} aria-hidden />
          <span>Generating…{progress}</span>
          <button type="button" className={wf.tbtn} onClick={() => requestExpandStop(node.id)} data-gen-stop
            aria-label="Stop after the current run" title="Stop after the current run"><Square size={12} aria-hidden /> Stop</button>
        </div>
      )}
      {/* R17 L10: a model failure = one plain sentence + the fix, raw text under Details (ModelFixNote). */}
      {!running && modelNote}

      {/* 1. R17 L5: the exact request, open by default. */}
      <Section nodeId={node.id} type={type} k="sent" count={plan.items.length ? sum.title : undefined}>
        <WhatWillBeSent plan={plan} sentTo={sentTo} />
      </Section>

      {/* 2. R17 L8: inputs grouped by kind, each with its role line. */}
      <Section nodeId={node.id} type={type} k="inputs" count={String(inputs.length)}>
        <GenerateInputList node={node} inputs={inputs} plan={plan}
          pictureLimit={mode === 'image' ? pictureLimitText(model) : undefined}
          sketchField={inputs.some((i) => i.port === 'sketch') ? <ParamField node={node} id="sketchStrength" /> : undefined}
          textField={<ParamField node={node} id="instruction" />} />
        <AddInputChips node={node} />
      </Section>

      {/* 3. The model and what it makes. */}
      <Section nodeId={node.id} type={type} k="model" title={mode === 'image' ? 'Model & picture' : 'Model & text'} summary={modelSummary}>
        {mode === 'image' ? (
          <>
            <ParamField node={node} id="aspectRatio" options={shapeOptions} />
            <ChipRadios node={node} id="imageSize" options={sizeOptions}
              help={maskNote ? <div className={s.warning} data-gen-mask-size>{maskNote}</div> : <div className={wf.fieldHelp}>Bigger pictures take longer and cost more (the price is on Run).</div>} />
            <CountStepper node={node} id="variantCount" extra={<div className={s.note} data-gen-formula>{plan.formula}{batchWhy}</div>} />
            {modelOption('thinking')}
            {modelOption('background')}
            {modelOption('grounding')}
            {modelOption('safety')}
            {extraOptions.map((p) => modelOption(p.id))}
          </>
        ) : (
          <>
            <ParamField node={node} id="textPreset" />
            <ParamField node={node} id="textFormat" />
            {val(node, 'textFormat') === 'json' && <ParamField node={node} id="jsonFields"
              extra={<small className={s.note}>Fields: {plan.jsonFields.join(', ')}</small>} />}
            <CountStepper node={node} id="variantCount" extra={<div className={s.note} data-gen-formula>{plan.formula}{batchWhy}</div>} />
            <small className={s.note}>{TEXT_PRESETS[String(val(node, 'textPreset')) as keyof typeof TEXT_PRESETS]?.task}</small>
          </>
        )}
      </Section>

      {/* 4. Output: where, under which name, which format. */}
      <Section nodeId={node.id} type={type} k="output" summary={outputSectionSummary({ format: mode === 'image' ? String(val(node, 'format') ?? '') : undefined, where: outWhere, next: out.name })}>
        {/* GN-6: where the next file goes and its name (the same line as the card face). */}
        {/* M6 (ADV-06): the LAST saved file, then the next name — labelled, so the next names are not read as saves. */}
        <div className={s.outLine} data-gen-out title={placeText(out.title)} id={namesId} aria-label={savedNextLine(lastRow?.name, out.name, outWhere)}>
          <span>
            {lastRow && <>Saved <b data-gen-out-last>{lastRow.name}</b>{placeWord(lastRow.where) !== outWhere ? <> in {placeWord(lastRow.where)}</> : null} · </>}
            {out.name ? <>{lastRow ? 'next' : 'Next'} <b data-gen-out-name>{out.name}</b></> : lastRow ? 'no file yet' : 'No file yet'}
            {' · in '}<span data-gen-out-where>{outWhere}</span>
          </span>
        </div>
        {mode === 'image' && <ChipRadios node={node} id="format" options={formatOptions} disabledWhy={formatWhy} />}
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
              <div className={s.dim}>in <span data-gen-folder>{outWhere}</span> · never overwrites (a taken name gets _2)</div>
            </div>
          </>
        )} />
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
        <ParamField node={node} id="subfolder" extra={saveTo === 'project'
          ? <small className={s.note}>In the project folder a sub-folder becomes a name prefix (shop-…).</small>
          : undefined} />
        <ParamField node={node} id="confirmAbove" />
        {lastRow && !lastRow.library && lastRow.path ? (
          <div className={s.note} data-gen-last>Last saved to {lastRow.path}</div>
        ) : null}
      </Section>

      {/* 5. Results: every version this card holds. */}
      <Section nodeId={node.id} type={type} k="results" count={versions ? String(versions) : undefined} summary={resultsSectionSummary(rows)}>
        <ResultsList node={node} />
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

      {/* A model failure is shown with the Model field (ModelFixNote); other failures stay here. */}
      {/* A15: a run that failed on a blocker listed above is announced there once, not again here. */}
      {node.status === 'error' && node.error && !running && run.state === 'failed:other' && (
        <div className={wf.errorText} role={blockers.some((b) => node.error!.includes(b)) ? undefined : 'alert'} data-gen-error>{node.error}</div>
      )}
      {node.status === 'done' && node.error && !running && <div className={s.warning} role="status">{node.error}</div>}
    </div>
  );
}

// H3: the card face is the runnable sentence (lane CARD); no card Run / Set up button, no card note.
registerNodePanel('generate', { Panel: GeneratePanel, replaceForm: true, ownsRun: true, cardRun: false, Card: GenerateCardFace }, 'nodePanels/GeneratePanel');
