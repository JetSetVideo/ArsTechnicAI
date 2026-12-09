import React, { useState } from 'react';
import {
  Wand2, User, Clock, Sun, Droplet, Camera, PlusCircle, Eraser, Cloud,
  Brush, Mountain, Smile, Sparkles, Play, Loader2, ChevronLeft, Focus, GitBranchPlus,
  type LucideIcon,
} from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { RETOUCH_OPS, buildRetouchInstruction, type RetouchOp } from '@/lib/pipeline/retouch';
import { usePipelineStore } from '@/stores/pipelineStore';
import { activeVariantOf } from './LayerSystem';
import styles from './WorkshopFlow.module.css';
import nb3css from './Nb3Panel.module.css';

const OP_ICONS: Record<string, LucideIcon> = {
  wand: Wand2, user: User, clock: Clock, sun: Sun, droplet: Droplet,
  camera: Camera, 'plus-circle': PlusCircle, eraser: Eraser, cloud: Cloud,
  brush: Brush, mountain: Mountain, smile: Smile, sparkle: Sparkles, focus: Focus,
};

/**
 * One-click AI retouch: pick an operation (character, time, lighting, camera,
 * color, add/remove object…), fill its short form, apply — the edited picture
 * stacks as a new version on the node.
 */
export interface RetouchPanelProps {
  node: PipelineNode;
  apiKey: string;
  /** W9 Edit tab: open straight on this op (no op grid, no own back/header). */
  fixedOp?: string;
  /** W9 Edit tab: show "Make a node"; receives the form values with field defaults filled in. Returns an error text or null. */
  onMakeNode?: (op: RetouchOp, values: Record<string, string | number>) => Promise<string | null>;
}

/** Form values with every field's default filled in (what the instruction and a spawned node see). */
export function retouchValuesWithDefaults(op: RetouchOp, values: Record<string, string | number>): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const f of op.fields) {
    const v = values[f.id] ?? f.default;
    if (v !== undefined) out[f.id] = v;
  }
  return out;
}

export const RetouchPanel: React.FC<RetouchPanelProps> = ({ node, apiKey, fixedOp, onMakeNode }) => {
  const { retouchVariant } = usePipelineStore.getState();
  const [op, setOp] = useState<RetouchOp | null>(() => RETOUCH_OPS.find((o) => o.id === fixedOp) ?? null);
  const [values, setValues] = useState<Record<string, string | number>>({});
  const [makeError, setMakeError] = useState<string | null>(null);
  const embedded = !!fixedOp;
  const variant = activeVariantOf(node);
  const isRunning = node.status === 'running';

  if (!variant?.image) {
    return (
      <div className={styles.layerEmptyHint}>
        Retouch works on a generated or imported picture. Run Generate (or import) first,
        then swap characters, relight, change time of day, move the camera, add or remove
        objects — each edit stacks as a new version.
      </div>
    );
  }

  if (!op) {
    return (
      <div className={styles.retouchGrid}>
        {RETOUCH_OPS.map((o) => {
          const Icon = OP_ICONS[o.icon] ?? Wand2;
          return (
            <button
              key={o.id}
              className={styles.retouchChip}
              title={o.hint}
              onClick={() => { setOp(o); setValues({}); }}
            >
              <Icon size={15} />
              <span>{o.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  const Icon = OP_ICONS[op.icon] ?? Wand2;
  const instruction = buildRetouchInstruction(op, values);

  return (
    <div className={styles.retouchForm} data-retouch-form={op.id}>
      {!embedded && (
        <>
          <button className={styles.retouchBack} onClick={() => setOp(null)}>
            <ChevronLeft size={12} /> All operations
          </button>
          <div className={styles.retouchHeader}>
            <Icon size={14} />
            <b>{op.label}</b>
            <small>{op.hint}</small>
          </div>
        </>
      )}

      {op.fields.map((f) => {
        // D11: labels linked to their inputs.
        const fid = `retouch-${node.id}-${op.id}-${f.id}`.replace(/[^A-Za-z0-9_-]/g, '_');
        return (
        <div key={f.id} className={styles.field}>
          <label htmlFor={fid} className={styles.fieldLabel}>{f.label}</label>
          {f.widget === 'textarea' && (
            <textarea
              id={fid}
              className={styles.textarea}
              placeholder={f.placeholder}
              value={(values[f.id] as string) ?? ''}
              onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}
            />
          )}
          {f.widget === 'text' && (
            <input
              id={fid}
              className={styles.input}
              placeholder={f.placeholder}
              value={(values[f.id] as string) ?? (f.default as string) ?? ''}
              onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}
            />
          )}
          {f.widget === 'select' && (
            <select
              id={fid}
              className={styles.selectInput}
              value={(values[f.id] as string) ?? (f.default as string) ?? ''}
              onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}
            >
              {(f.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          )}
          {f.widget === 'slider' && (
            <div className={styles.sliderRow}>
              <input
                id={fid}
                type="range"
                className={styles.slider}
                min={f.min ?? 0} max={f.max ?? 1} step={f.step ?? 0.1}
                value={(values[f.id] as number) ?? (f.default as number) ?? 0.5}
                onChange={(e) => setValues((v) => ({ ...v, [f.id]: Number(e.target.value) }))}
              />
              <span className={styles.sliderValue}>{String(values[f.id] ?? f.default ?? 0.5)}</span>
            </div>
          )}
        </div>
        );
      })}

      <div className={styles.field}>
        <div id={`retouch-${node.id}-instr`} className={styles.fieldLabel}>Instruction sent to banana2</div>
        <div className={styles.promptBox} role="note" aria-labelledby={`retouch-${node.id}-instr`}>{instruction}</div>
      </div>

      <button
        className={styles.flattenBtn}
        disabled={isRunning || !apiKey}
        title={apiKey ? 'Apply this edit — result stacks as a new version' : 'Add your Google API key in Settings first'}
        data-retouch-run
        onClick={() => void retouchVariant(node.id, variant.id, op.label, instruction, apiKey)}
      >
        {isRunning ? <Loader2 size={12} className={styles.spin} /> : <Play size={12} />}
        Apply → new version{apiKey ? '' : ' (needs API key)'}
      </button>
      {onMakeNode && (
        <button
          type="button"
          className={nb3css.chip}
          data-make-node
          title="Add the matching node wired after this one, with these settings — it runs again on every new upstream picture"
          onClick={() => {
            setMakeError(null);
            void onMakeNode(op, retouchValuesWithDefaults(op, values)).then((err) => { if (err) setMakeError(err); });
          }}
        >
          <GitBranchPlus size={12} aria-hidden /> Make a node
        </button>
      )}
      {makeError && <div className={styles.errorText} role="alert">{makeError}</div>}
      {node.status === 'error' && <div className={styles.errorText}>{node.error}</div>}
    </div>
  );
};
