// R15 lane SHEET (SH-1, SH-3, D6, D10) — the Character Sheet inspector (Params tab). Replaces the generic form:
// it shows ONLY the fields the run reads, in run order (`sheetFields`, lib/pipeline/runners/characterSheet.ts),
// names ONE model (the same `sheetModelText` the card line uses, with the fallback wording), and owns the
// \"Save to\" block (name template + folder, checked before any paid call by the runner). No Run button here: the
// card has none either (`cardRun: false`, D2) — the toolbar runs it, priced and confirmed there.
import React, { useId, useMemo, useRef, useState } from 'react';
import { AlertTriangle, FolderOpen, Loader2 } from 'lucide-react';
import type { ParamDef, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import { BIBLE_NODE_TYPE, bibleOf, negativeText } from '@/lib/bible';
import {
  CHARACTER_SHEET_TYPE, SHEET_NAME_TEMPLATE, sheetFields, sheetFolderLabel, sheetModelText, sheetNextName, sheetPlan,
  sheetSaveOf, sheetSaveProblem, sheetStyle, sheetWiresFromGraph, type SheetField,
} from '@/lib/pipeline/runners/characterSheet';
import { registerNodePanel, type NodePanelProps } from './registry';
import boards from '../boards/Boards.module.css';
import wf from '../WorkshopFlow.module.css';
import css from './SheetPanel.module.css';

const DEF = () => PIPELINE_NODE_DEFS[CHARACTER_SHEET_TYPE];
const paramDef = (id: string): ParamDef | undefined => DEF()?.params.find((p) => p.id === id);
const val = (node: PipelineNode, id: string) => node.params[id] ?? paramDef(id)?.default;

/** Plain labels: the \"(if no input)\" / \"(if no Style DNA)\" caveats are gone because those fields only show then. */
const LABELS: Record<string, string> = {
  name: 'Name', appearance: 'Appearance', layout: 'Layout', pose: 'Pose / attitude', emotion: 'Emotion',
  emotionIntensity: 'Emotion intensity', artStyle: 'Art style', aspectRatio: 'Aspect ratio', imageSize: 'Output quality',
  variantCount: 'Pictures per run',
};
/** Short words for the Layout segmented choice (the full option label is the button title). */
const LAYOUT_SHORT: Record<string, string> = { turnaround: 'Turnaround', expressions: 'Expressions', poses: 'Poses', closeup: 'Close-up', 'full-outfits': 'Outfits' };
const SECTION_TITLES: Record<SheetField['section'], string> = { Character: 'Character', Sheet: 'Sheet', Style: 'Style', Picture: 'Picture' };

/** Sources block (R14 FIX STUDIO, moved from StyleDnaPanel): which style and which character the run sends. */
export function SheetSourcesPanel({ node }: NodePanelProps) {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const wires = useMemo(() => sheetWiresFromGraph(node, nodes, edges), [node, nodes, edges]);
  const { style, source } = sheetStyle(node.params, wires.style);
  const styleCard = typeof wires.style === 'object' ? wires.style : undefined;
  const character = wires.character?.type === BIBLE_NODE_TYPE ? (bibleOf(wires.character).name.trim() || wires.character.title) : '';
  const headingId = `sheet-sources-${node.id}`;
  const sent = style.positive.replace(/^Style:\s*/, '');
  const styleLine = source === 'style-dna'
    ? `Style from Style DNA${styleCard?.title && styleCard.title !== 'Style DNA' ? ` (${styleCard.title})` : ''}: ${sent || 'nothing set yet — add an art style or keywords on the Style DNA card.'}`
    : source === 'wired-text'
      ? `Style from the wired text: ${sent}`
      : sent ? `Style from this Sheet’s Art style: ${sent}` : 'No style — the model picks one.';
  return (
    <section className={boards.style} data-sheet-sources={node.id} data-sheet-style-source={source} aria-labelledby={headingId}>
      <h4 className={boards.title} id={headingId}>Sent with this sheet</h4>
      <p className={boards.styleText} data-sheet-style>{styleLine}</p>
      {style.negatives.length > 0 && <p className={boards.styleNeg} data-style-negative>Avoid: {negativeText(style.negatives)}</p>}
      <p className={boards.hint}>
        {source === 'own' ? 'Wire a Style DNA into Style to share one look across cards.' : 'The style comes from the wire, so this sheet has no Art style field.'}
        {' '}{character ? `Character from ${character}’s bible.` : 'No Character wired — Name and Appearance below describe the person.'}
      </p>
    </section>
  );
}

/** One catalog param as a plain field (labels / options from the Sheet def). */
const Field: React.FC<{ node: PipelineNode; id: string }> = ({ node, id }) => {
  const p = paramDef(id);
  const fid = useId();
  const setParam = usePipelineStore((st) => st.setParam);
  if (!p) return null;
  const v = val(node, id);
  const set = (x: unknown) => setParam(node.id, id, x);
  const label = LABELS[id] ?? p.label;
  let input: React.ReactNode;
  if (p.widget === 'select' || p.widget === 'aspect') {
    input = (
      <select id={fid} className={wf.selectInput} value={String(v ?? '')} onChange={(e) => set(e.target.value)} data-sheet-param={id}>
        {(p.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  } else if (p.widget === 'slider') {
    input = (
      <div className={wf.sliderRow}>
        <input id={fid} type="range" className={wf.slider} min={p.min ?? 0} max={p.max ?? 1} step={p.step ?? 1} value={Number(v ?? 0)}
          onChange={(e) => set(Number(e.target.value))} data-sheet-param={id} />
        <span className={wf.sliderValue}>{String(v ?? 0)}</span>
      </div>
    );
  } else if (p.widget === 'textarea') {
    input = <textarea id={fid} className={wf.textarea} rows={3} value={String(v ?? '')} placeholder={p.placeholder} onChange={(e) => set(e.target.value)} data-sheet-param={id} />;
  } else {
    input = <input id={fid} type="text" className={wf.input} value={String(v ?? '')} placeholder={p.placeholder} onChange={(e) => set(e.target.value)} data-sheet-param={id} />;
  }
  return (
    <div className={wf.field}>
      <label className={wf.fieldLabel} htmlFor={fid}>{label}</label>
      {input}
    </div>
  );
};

/** Layout as a segmented choice (radiogroup, arrows move + select, one tab stop). */
const LayoutChoice: React.FC<{ node: PipelineNode }> = ({ node }) => {
  const p = paramDef('layout');
  const setParam = usePipelineStore((st) => st.setParam);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const labelId = useId();
  const options = p?.options ?? [];
  const current = String(val(node, 'layout') ?? 'turnaround');
  const pick = (i: number) => {
    const o = options[i];
    if (!o) return;
    if (o.value !== current) setParam(node.id, 'layout', o.value);
    refs.current[i]?.focus();
  };
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = options.length;
    const next = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + n) % n
        : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (next === null) return;
    e.preventDefault();
    pick(next);
  };
  return (
    <div className={wf.field}>
      <span className={wf.fieldLabel} id={labelId}>Layout</span>
      <div className={css.segments} role="radiogroup" aria-labelledby={labelId} data-sheet-param="layout">
        {options.map((o, i) => {
          const on = o.value === current;
          return (
            <button key={o.value} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={on}
              tabIndex={on ? 0 : -1} className={css.segment} title={o.label} data-sheet-layout={o.value}
              onClick={() => pick(i)} onKeyDown={(e) => onKey(e, i)}>
              {LAYOUT_SHORT[o.value] ?? o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

/** SH-3: Save to — file name template (+ preview) and folder, the Generate rules. Panel-owned params. */
const SaveBlock: React.FC<{ node: PipelineNode; characterName: string }> = ({ node, characterName }) => {
  const setParam = usePipelineStore((st) => st.setParam);
  const project = useUserStore((st) => st.currentProject?.name);
  const save = sheetSaveOf(node.params);
  const problem = sheetSaveProblem(node.params);
  const ids = { name: useId(), to: useId(), folder: useId(), format: useId(), err: useId() };
  const [picking, setPicking] = useState(false);
  const [pickNote, setPickNote] = useState<string | null>(null);
  const next = sheetNextName(node, { project, name: characterName });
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
  return (
    <section className={css.section} aria-labelledby={`sheet-save-${node.id}`} data-sheet-save>
      <h4 className={css.sectionTitle} id={`sheet-save-${node.id}`}>Save to</h4>
      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={ids.name}>File name</label>
        <input id={ids.name} type="text" className={wf.input} value={String(node.params.nameTemplate ?? SHEET_NAME_TEMPLATE)}
          placeholder={SHEET_NAME_TEMPLATE} onChange={(e) => setParam(node.id, 'nameTemplate', e.target.value)} data-sheet-param="nameTemplate"
          aria-describedby={`${ids.name}-help`} />
        <div className={wf.fieldHelp} id={`${ids.name}-help`}>
          Words in braces are filled in: {'{name}'} the character, {'{project}'}, {'{v}'} the next free version, {'{n}'} the run number, {'{date}'}.
        </div>
      </div>
      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={ids.to}>Folder</label>
        <select id={ids.to} className={wf.selectInput} value={save.saveTo} onChange={(e) => setParam(node.id, 'saveTo', e.target.value)} data-sheet-param="saveTo">
          <option value="project">Project folder ({project || 'Project'}/Generated)</option>
          <option value="folder">Another folder… (owner only)</option>
        </select>
      </div>
      {save.saveTo === 'folder' && (
        <div className={wf.field}>
          <label className={wf.fieldLabel} htmlFor={ids.folder}>Folder path</label>
          <input id={ids.folder} type="text" className={wf.input} value={save.folder} placeholder="~/Pictures/Sheets"
            onChange={(e) => setParam(node.id, 'folder', e.target.value)} data-sheet-param="folder"
            aria-invalid={problem ? true : undefined} aria-describedby={problem ? ids.err : undefined} />
          <div className={css.row}>
            <button type="button" className={wf.layerAddBtn} aria-disabled={picking || undefined} onClick={() => { if (!picking) void pickFolder(); }} data-sheet-pick-folder>
              {picking ? <Loader2 size={11} className={wf.spin} /> : <FolderOpen size={11} />} Choose folder…
            </button>
            {pickNote && <span className={css.bad}>{pickNote}</span>}
          </div>
        </div>
      )}
      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={ids.format}>Format</label>
        <select id={ids.format} className={wf.selectInput} value={save.format} onChange={(e) => setParam(node.id, 'format', e.target.value)} data-sheet-param="format">
          <option value="png">PNG</option>
          <option value="webp">WebP</option>
          <option value="jpg">JPEG</option>
        </select>
      </div>
      {problem
        ? <p className={css.blocker} role="alert" id={ids.err} data-sheet-save-problem><AlertTriangle size={12} aria-hidden /> {problem}</p>
        : <p className={css.names} data-sheet-next-name>Next file: <b>{next}</b> in {sheetFolderLabel(node.params, project)} · never overwrites (a taken name gets _2). Name and folder apply to the next run — changing them does not run the card again.</p>}
    </section>
  );
};

export function SheetPanel({ node, apiKey }: NodePanelProps) {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const wires = useMemo(() => sheetWiresFromGraph(node, nodes, edges), [node, nodes, edges]);
  const plan = useMemo(() => sheetPlan(node, wires), [node, wires]);
  const hasCharacter = wires.character?.type === BIBLE_NODE_TYPE;
  // Same decision as the run: the Art style field shows only when the style comes from this sheet.
  const fields = sheetFields(node.params, { character: hasCharacter, style: sheetStyle(node.params, wires.style).source !== 'own' });
  const model = sheetModelText(node);
  const characterName = plan.name || String(node.params.name ?? '').trim() || node.title;
  const sections = fields.reduce<{ section: SheetField['section']; ids: string[] }[]>((acc, f) => {
    const last = acc[acc.length - 1];
    if (last?.section === f.section) last.ids.push(f.id); else acc.push({ section: f.section, ids: [f.id] });
    return acc;
  }, []);
  return (
    <div className={css.panel} data-sheet-panel={node.id}>
      <p className={css.model} data-sheet-model data-sheet-model-fallback={model.fallback ? '' : undefined}>
        Model: <b>{model.text}</b>{model.shown ? ` · ${model.shown.provider.label}` : ''}
      </p>
      <SheetSourcesPanel node={node} apiKey={apiKey} />
      {sections.map((s) => (
        <section key={s.section} className={css.section} aria-labelledby={`sheet-${s.section}-${node.id}`} data-sheet-section={s.section}>
          <h4 className={css.sectionTitle} id={`sheet-${s.section}-${node.id}`}>{SECTION_TITLES[s.section]}</h4>
          {s.ids.map((id) => (id === 'layout' ? <LayoutChoice key={id} node={node} /> : <Field key={id} node={node} id={id} />))}
        </section>
      ))}
      {plan.warnings.length > 0 && (
        <div className={css.warnings} data-sheet-warnings>
          {plan.warnings.map((w) => <p key={w} className={css.warning}>{w}</p>)}
        </div>
      )}
      <SaveBlock node={node} characterName={characterName} />
      <p className={css.runNote} data-sheet-run-note>
        To make the sheet, use Run in the toolbar (this card selected) — it shows the price first.
      </p>
    </div>
  );
}

registerNodePanel(CHARACTER_SHEET_TYPE, { Panel: SheetPanel, replaceForm: true, ownsRun: true, cardRun: false }, 'nodePanels/SheetPanel');
