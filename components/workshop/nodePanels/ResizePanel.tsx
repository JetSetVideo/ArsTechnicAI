// Resize node inspector (W7 lane `resize`: D1 D2 D3) — replaces the generic form for 'image-expand'.
// Order = the user's decisions: Source → Shape → Output size → Content → Model → Save.
// Extras the generic form cannot show: the plan line, the live file-name preview DIRECTLY under the
// name field, the folder picker, Same folder disabled (with the reason) when a wired picture has no folder,
// and a one-click switch for projects saved with the old Expand settings.
import React, { useState } from 'react';
import { ChevronRight, FolderOpen, Loader2 } from 'lucide-react';
import type { ParamDef, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { usePipelineStore } from '@/stores/pipelineStore';
import { outputExtension, renderName, RESIZE_NAME_TEMPLATE } from '@/lib/expand/geometry';
import { normalizeFillMode } from '@/lib/expand/prompt';
import { resizeLayout, resizeSettings, SHAPE_RATIOS } from '@/lib/expand/resize';
import { ExpandPlacementField, ExpandSourcesField } from '../expand/ExpandFields';
import { useExpandSources } from '../expand/useExpandSources';
import wf from '../WorkshopFlow.module.css';
import styles from '../expand/ExpandFields.module.css';
import { registerNodePanel, type NodePanelProps } from './registry';

const FIELD_ID = (node: PipelineNode, p: ParamDef) => `resize-${node.id}-${p.id}`;

function visible(def: { params: ParamDef[] }, params: Record<string, unknown>, p: ParamDef): boolean {
  if (!p.visibleWhen) return true;
  const v = params[p.visibleWhen.param] ?? def.params.find((d) => d.id === p.visibleWhen!.param)?.default;
  return p.visibleWhen.in.includes(v as never);
}

const Field: React.FC<{ node: PipelineNode; param: ParamDef; disabledOptions?: Record<string, string> }> = ({ node, param, disabledOptions }) => {
  const setParam = usePipelineStore((s) => s.setParam);
  const id = FIELD_ID(node, param);
  const raw = node.params[param.id];
  const value = param.id === 'fillMode' ? normalizeFillMode(raw) : raw ?? param.default;
  const set = (v: unknown) => setParam(node.id, param.id, v);
  const helpId = param.help ? `${id}-help` : undefined;
  switch (param.widget) {
    case 'select':
      return (
        <select id={id} className={wf.selectInput} value={String(value ?? '')} aria-describedby={helpId} onChange={(e) => set(e.target.value)}>
          {(param.options ?? []).map((o) => (
            <option key={o.value} value={o.value} disabled={!!disabledOptions?.[o.value]} title={disabledOptions?.[o.value]}>
              {o.label}{disabledOptions?.[o.value] ? ' — unavailable' : ''}
            </option>
          ))}
        </select>
      );
    case 'number':
      return (
        <input id={id} type="number" className={wf.input} value={Number(value ?? 0)} min={param.min} max={param.max} step={param.step ?? 1}
          aria-describedby={helpId} onChange={(e) => set(Number(e.target.value))} />
      );
    case 'slider':
      return (
        <div className={wf.sliderRow}>
          <input id={id} type="range" className={wf.slider} value={Number(value ?? 0)} min={param.min ?? 0} max={param.max ?? 1} step={param.step ?? 0.05}
            aria-describedby={helpId} onChange={(e) => set(Number(e.target.value))} />
          <span className={wf.sliderValue}>{String(value ?? 0)}</span>
        </div>
      );
    case 'textarea':
      return <textarea id={id} className={wf.textarea} rows={3} value={String(value ?? '')} placeholder={param.placeholder} aria-describedby={helpId} onChange={(e) => set(e.target.value)} />;
    case 'toggle':
      return <input id={id} type="checkbox" checked={value === true} aria-describedby={helpId} onChange={(e) => set(e.target.checked)} />;
    case 'color':
      return <input id={id} type="color" value={String(value ?? '#000000')} aria-describedby={helpId} onChange={(e) => set(e.target.value)} />;
    case 'seed':
    default:
      if (param.widget === 'seed') {
        return <input id={id} type="number" className={wf.input} value={Number(value ?? -1)} step={1} aria-describedby={helpId} onChange={(e) => set(Number(e.target.value))} />;
      }
      return <input id={id} type="text" className={wf.input} value={String(value ?? '')} placeholder={param.placeholder} aria-describedby={helpId} onChange={(e) => set(e.target.value)} />;
  }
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

export const ResizePanel: React.FC<NodePanelProps> = ({ node }) => {
  const def = PIPELINE_NODE_DEFS[node.type];
  const setParam = usePipelineStore((s) => s.setParam);
  const isRunning = usePipelineStore((s) => s.runningNodeIds.includes(node.id));
  const found = useExpandSources(node);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [picking, setPicking] = useState(false);
  const [pickNote, setPickNote] = useState<string | null>(null);
  if (!def) return null;
  const params = node.params;
  const settings = resizeSettings(params);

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
  const folder = saveTo === 'folder'
    ? (String(params.folder ?? '').trim() || 'the folder you choose')
    : saveTo === 'library' || noFolder || !source?.folder
      ? 'the project library'
      : saveTo === 'subfolder' ? `${source.folder}/${String(params.subfolder || 'resized')}` : source.folder;
  const noFolderReason = 'this picture has no folder — it came through a wire';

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

  const sections: { title: string; params: ParamDef[] }[] = [];
  for (const p of def.params) {
    if (!visible(def, params, p)) continue;
    if (settings.legacy && p.id === 'outputSize') continue; // shown as the switch banner instead
    const title = p.section ?? 'Settings';
    const s = sections.find((x) => x.title === title);
    if (s) s.params.push(p); else sections.push({ title, params: [p] });
  }

  return (
    <div data-resize-panel>
      <div className={wf.nodeSubtitle} style={{ whiteSpace: 'normal' }}>
        {def.subtitle}{layout.needsModel ? ' · Extend uses your Google key (Nano Banana Pro by default)' : ' · this setting needs no AI call'}
      </div>
      {node.error && !isRunning && (
        <div className={`${styles.summary} ${node.status === 'error' ? styles.summaryError : ''}`} role="status">{node.error}</div>
      )}
      {node.status === 'done' && !node.error && node.variants.length > 0 && (
        <div className={styles.summary} role="status">Last saved: {String(node.variants[0]?.meta?.outputPath ?? node.variants[0]?.label)}</div>
      )}
      {settings.legacy && (
        <div className={styles.summary} role="note" data-resize-legacy>
          Saved with the older Expand settings ({String(params.size ?? 'ratio-16-9')}) — they still run as before.{' '}
          <button type="button" className={wf.layerAddBtn} onClick={() => {
            for (const [k, v] of Object.entries(migrateLegacy(params))) setParam(node.id, k, v);
          }}>Switch to Resize settings</button>
        </div>
      )}

      {sections.map((section, idx) => {
        const isOpen = open[section.title] ?? (idx < 3 || section.title === 'Save' || section.title === 'Content');
        return (
          <div key={section.title} className={wf.section}>
            <button type="button" className={wf.sectionToggle} aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [section.title]: !isOpen }))}>
              <ChevronRight size={11} style={{ transform: isOpen ? 'rotate(90deg)' : undefined, transition: 'transform 0.15s' }} />
              <span className={wf.sectionTitle} style={{ marginBottom: 0 }}>{section.title}</span>
              <small className={wf.sectionCount}>{section.params.length}</small>
            </button>
            {isOpen && section.params.map((param) => {
              const id = FIELD_ID(node, param);
              return (
                <div key={param.id} className={wf.field} data-resize-field={param.id}>
                  <label className={wf.fieldLabel} htmlFor={param.widget === 'placement' || param.widget === 'paths' ? undefined : id}>{param.label}</label>
                  {param.widget === 'placement'
                    ? <ExpandPlacementField node={node} value={params[param.id]} onChange={(v) => setParam(node.id, param.id, v)} />
                    : param.widget === 'paths'
                      ? <ExpandSourcesField node={node} value={params[param.id]} placeholder={param.placeholder} onChange={(v) => setParam(node.id, param.id, v)} />
                      : <Field node={node} param={param} disabledOptions={param.id === 'saveTo' && noFolder ? { same: noFolderReason, subfolder: noFolderReason } : undefined} />}
                  {param.id === 'saveTo' && noFolder && (saveTo === 'same' || saveTo === 'subfolder') && (
                    <div className={styles.warn}>Saving to the project library: {noFolderReason}.</div>
                  )}
                  {param.id === 'folder' && (
                    <div className={styles.row}>
                      <button type="button" className={wf.layerAddBtn} disabled={picking} onClick={() => void pickFolder()}>
                        {picking ? <Loader2 size={11} className={wf.spin} /> : <FolderOpen size={11} />} Choose folder…
                      </button>
                      {pickNote && <span className={styles.warn}>{pickNote}</span>}
                    </div>
                  )}
                  {param.id === 'nameTemplate' && (
                    <div className={styles.outName} data-resize-name-preview aria-live="polite" title={`${folder}/${fileName}`}>
                      → {fileName} <span>in {folder}</span>
                    </div>
                  )}
                  {param.help && <div id={`${id}-help`} className={wf.fieldHelp}>{param.help}</div>}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};

registerNodePanel('image-expand', { Panel: ResizePanel, replaceForm: true });
