// R19 lane CUT-UI — the "Cuts" list (CUT-DESIGN §3 numeric entry): one row per cut in drawing order.
//   Line       horizontal at ‹y› / vertical at ‹x›, else from ‹x, y› to ‹x, y› + its angle
//   Grid       ‹rows› × ‹columns› (1–12)
//   Rectangle  x, y, w, h · Ellipse centre x, y, w, h · Freehand: point count + "Edit on the picture"
//   Unit toggle % | px (stored relative; px = the picture on the stage). Shapes: keep / remove chip. Delete button.
// A number commits on Enter or when the field loses focus → ONE labelled undo step per edit.
// Also the pieces strip: one chip per piece, a click = "skip this piece" (aria-checked = kept).
import React, { useEffect, useId, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { CutMark, CutShape, CutSpec, Size } from '@/lib/cut/types';
import { GRID_MAX } from '@/lib/cut/types';
import { linePx } from '@/lib/cut/geometry';
import {
  boxOfPts, fieldUndo, freehandPts, gestureLabel, isCircleBox, lineAngle, lineFields, lineOrientation, markName, shapeBox, shapeFields, toPct, fromPct,
  borderToBorder,
} from './editorRules';
import { cardWord, commitCuts, commitCutParams, liveMarks } from './cutCommit';
import styles from './Cut.module.css';

export type CutUnit = '%' | 'px';

/**
 * A number field that commits on Enter / blur (never per keystroke).
 * R19 FIX Q8 / ADV-02: ⌘Z / ⇧⌘Z here undo / redo the FIELD TEXT only — the browser's own text history is blocked
 * (keys + Edit-menu `historyUndo`), so a reverted value can never be committed on blur as a new step.
 */
function NumField({ label, value, unit, onCommit, min, max, step = 1, hook, aria, title }: {
  label: string; value: number; unit: string; onCommit: (v: number) => void; min?: number; max?: number; step?: number; hook?: string;
  aria?: string; title?: string;
}) {
  const shown = Math.round(value * 10) / 10;
  const [text, setText] = useState(String(shown));
  const typed = useRef<string | null>(null);
  useEffect(() => { setText(String(shown)); typed.current = null; }, [shown]);
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const block = (e: InputEvent) => { if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') e.preventDefault(); };
    el.addEventListener('beforeinput', block);
    return () => el.removeEventListener('beforeinput', block);
  }, []);
  const commit = () => {
    const v = Number(text.replace(',', '.'));
    if (!Number.isFinite(v)) { setText(String(shown)); return; }
    const c = Math.max(min ?? -Infinity, Math.min(max ?? Infinity, v));
    if (Math.abs(c - shown) > 1e-9) onCommit(c); else setText(String(shown));
  };
  return (
    <label className={styles.num} htmlFor={id}>
      <span>{label}</span>
      <input ref={ref} id={id} type="number" value={text} step={step} min={min} max={max} data-cut-num={hook}
        aria-label={aria ?? `${label} (${unit})`} title={title}
        onChange={(e) => { setText(e.target.value); typed.current = null; }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); commit(); (e.currentTarget as HTMLInputElement).select(); }
          if (e.key === 'Escape') { setText(String(shown)); }
          const u = fieldUndo({ z: e.key.toLowerCase() === 'z', shift: e.shiftKey, mod: e.metaKey || e.ctrlKey }, text, String(shown), typed.current);
          if (u.act !== 'none') e.preventDefault();
          if (u.act === 'revert') { typed.current = u.typed; setText(u.text); }
          else if (u.act === 'redo') { typed.current = null; setText(u.text); }
          e.stopPropagation();
        }} />
      <span>{unit}</span>
    </label>
  );
}

function replaceMark(nodeId: string, next: CutMark, label: string): void {
  const marks = liveMarks(nodeId);
  commitCuts(nodeId, marks.map((m) => (m.id === next.id ? next : m)), label);
}

interface RowProps { nodeId: string; m: CutMark; marks: CutMark[]; i: number; size: Size; unit: CutUnit; selected: boolean; onSelect(id: string, add: boolean): void; onEditFreehand?(): void }

function CutRow({ nodeId, m, marks, i, size, unit, selected, onSelect, onEditFreehand }: RowProps) {
  const name = markName(m, marks);
  const card = cardWord(nodeId);
  const X = (px: number) => (unit === '%' ? toPct(px, size.w) : px);
  const Y = (px: number) => (unit === '%' ? toPct(px, size.h) : px);
  const fromX = (v: number) => (unit === '%' ? fromPct(v, size.w) : v);
  const fromY = (v: number) => (unit === '%' ? fromPct(v, size.h) : v);
  const u = unit;
  let fields: React.ReactNode = null;
  if (m.kind === 'line') {
    const seg = linePx(m, size);
    const [a, b] = seg ?? [{ x: 0, y: 0 }, { x: 0, y: 0 }];
    const o = lineOrientation(a, b);
    const setLine = (na: { x: number; y: number }, nb: { x: number; y: number }) => {
      const e = borderToBorder(na, nb, size);
      if (e) replaceMark(nodeId, { ...m, ...lineFields(e[0], e[1], size) }, gestureLabel('numbers', name, card));
    };
    fields = o.kind === 'horizontal' ? (
      <><span>horizontal at</span><NumField label="y" unit={u} value={Y(o.at)} hook="line-y" onCommit={(v) => setLine({ x: 0, y: fromY(v) }, { x: size.w, y: fromY(v) })} /></>
    ) : o.kind === 'vertical' ? (
      <><span>vertical at</span><NumField label="x" unit={u} value={X(o.at)} hook="line-x" onCommit={(v) => setLine({ x: fromX(v), y: 0 }, { x: fromX(v), y: size.h })} /></>
    ) : (
      <>
        <span>from</span>
        <NumField label="x" unit={u} value={X(a.x)} hook="line-ax" onCommit={(v) => setLine({ ...a, x: fromX(v) }, b)} />
        <NumField label="y" unit={u} value={Y(a.y)} hook="line-ay" onCommit={(v) => setLine({ ...a, y: fromY(v) }, b)} />
        <span>to</span>
        <NumField label="x" unit={u} value={X(b.x)} hook="line-bx" onCommit={(v) => setLine(a, { ...b, x: fromX(v) })} />
        <NumField label="y" unit={u} value={Y(b.y)} hook="line-by" onCommit={(v) => setLine(a, { ...b, y: fromY(v) })} />
        <span title="Angle (0° = horizontal)">{lineAngle(a, b)}°</span>
      </>
    );
  } else if (m.kind === 'grid') {
    fields = (
      <>
        <NumField label="rows" unit="" value={m.rows} min={1} max={GRID_MAX} hook="grid-rows"
          onCommit={(v) => replaceMark(nodeId, { ...m, rows: Math.round(v) }, gestureLabel('grid', `grid to ${Math.round(v)} × ${m.cols}`, card).replace('the grid to', 'the grid to'))} />
        <span>×</span>
        <NumField label="columns" unit="" value={m.cols} min={1} max={GRID_MAX} hook="grid-cols"
          onCommit={(v) => replaceMark(nodeId, { ...m, cols: Math.round(v) }, gestureLabel('grid', `grid to ${m.rows} × ${Math.round(v)}`, card))} />
        <span>equal pieces</span>
      </>
    );
  } else if (m.kind === 'freehand') {
    const n = (m.points ?? []).length;
    const b = boxOfPts(freehandPts(m, size));
    fields = (
      <>
        <span>{n} points · {Math.round(b.w)} × {Math.round(b.h)} px</span>
        {onEditFreehand && <button type="button" className={styles.link} onClick={onEditFreehand} data-cut-edit-freehand>Edit on the picture</button>}
      </>
    );
  } else {
    const b = shapeBox(m, size);
    const ell = m.kind === 'ellipse';
    const set = (nb: { x: number; y: number; w: number; h: number }) => {
      if (!(nb.w > 0 && nb.h > 0)) return;
      replaceMark(nodeId, { ...m, ...shapeFields(nb, size) }, gestureLabel('numbers', name, card));
    };
    const circle = ell && isCircleBox(b);
    fields = circle ? (
      // ADV-09: a circle reads as ONE diameter ("⌀ 45 %"); typing it keeps the circle round.
      <>
        <span>centre</span>
        <NumField label="x" unit={u} value={X(b.x + b.w / 2)} hook="shape-cx" onCommit={(v) => set({ ...b, x: fromX(v) - b.w / 2 })} />
        <NumField label="y" unit={u} value={Y(b.y + b.h / 2)} hook="shape-cy" onCommit={(v) => set({ ...b, y: fromY(v) - b.h / 2 })} />
        <NumField label="⌀" unit={u} value={X(b.w)} min={0} hook="shape-d" aria={`Diameter (${u === '%' ? '% of the picture width' : 'px'})`}
          title={u === '%' ? `Diameter — % of the picture width (${Math.round(b.w)} px)` : 'Diameter in px'}
          onCommit={(v) => { const d = fromX(v); const cx = b.x + b.w / 2; const cy = b.y + b.h / 2; set({ x: cx - d / 2, y: cy - d / 2, w: d, h: d }); }} />
      </>
    ) : ell ? (
      <>
        <span>centre</span>
        <NumField label="x" unit={u} value={X(b.x + b.w / 2)} hook="shape-cx" onCommit={(v) => set({ ...b, x: fromX(v) - b.w / 2 })} />
        <NumField label="y" unit={u} value={Y(b.y + b.h / 2)} hook="shape-cy" onCommit={(v) => set({ ...b, y: fromY(v) - b.h / 2 })} />
        <NumField label="w" unit={u} value={X(b.w)} min={0} hook="shape-w" onCommit={(v) => { const w = fromX(v); set({ ...b, x: b.x + b.w / 2 - w / 2, w }); }} />
        <NumField label="h" unit={u} value={Y(b.h)} min={0} hook="shape-h" onCommit={(v) => { const h = fromY(v); set({ ...b, y: b.y + b.h / 2 - h / 2, h }); }} />
      </>
    ) : (
      <>
        <NumField label="x" unit={u} value={X(b.x)} hook="shape-x" onCommit={(v) => set({ ...b, x: fromX(v) })} />
        <NumField label="y" unit={u} value={Y(b.y)} hook="shape-y" onCommit={(v) => set({ ...b, y: fromY(v) })} />
        <NumField label="w" unit={u} value={X(b.w)} min={0} hook="shape-w" onCommit={(v) => set({ ...b, w: fromX(v) })} />
        <NumField label="h" unit={u} value={Y(b.h)} min={0} hook="shape-h" onCommit={(v) => set({ ...b, h: fromY(v) })} />
      </>
    );
  }
  const shape = m.kind === 'rect' || m.kind === 'ellipse' || m.kind === 'freehand' ? (m as CutShape) : null;
  return (
    <li className={styles.row} data-selected={selected} data-cut-row={m.kind} data-cut-row-id={m.id}>
      <div className={styles.rowHead}>
        <span className={styles.rowNum} aria-hidden>{i + 1}</span>
        <button type="button" className={styles.rowName} onClick={(e) => onSelect(m.id, e.shiftKey)} aria-pressed={selected} title={`Select ${name}`}>{name}</button>
        {shape && (
          <span className={styles.seg} role="radiogroup" aria-label={`${name}: keep or remove`}>
            {(['keep', 'remove'] as const).map((k) => {
              const on = (k === 'keep') === shape.keep;
              return (
                <button key={k} type="button" role="radio" aria-checked={on} data-cut-keep-chip={k}
                  className={`${styles.chip} ${k === 'remove' ? styles.chipRemove : ''}`}
                  title={k === 'keep' ? 'Keep the inside as its own piece' : 'Cut a hole (removed)'}
                  onClick={() => { if (!on) replaceMark(nodeId, { ...shape, keep: k === 'keep' }, gestureLabel(k, name, card)); }}>
                  {k}
                </button>
              );
            })}
          </span>
        )}
        <button type="button" className={styles.iconBtn} aria-label={`Delete ${name}`} title={`Delete ${name} (Delete)`} data-cut-delete={m.id}
          onClick={() => commitCuts(nodeId, liveMarks(nodeId).filter((x) => x.id !== m.id), gestureLabel('delete', name, card))}>
          <Trash2 size={13} aria-hidden />
        </button>
      </div>
      <div className={styles.fields}>{fields}</div>
    </li>
  );
}

export interface CutListProps {
  nodeId: string;
  spec: CutSpec;
  size: Size | null;
  pieces: number;
  unit: CutUnit;
  onUnit(u: CutUnit): void;
  selected: readonly string[];
  onSelect(id: string, add: boolean): void;
  onEditFreehand?(): void;
}

export function CutList({ nodeId, spec, size, pieces, unit, onUnit, selected, onSelect, onEditFreehand }: CutListProps) {
  const card = cardWord(nodeId);
  const marks = spec.marks;
  const sz = size && size.w && size.h ? size : null;
  return (
    <div className={styles.list} data-cut-list>
      <div className={styles.listHead}>
        <span data-cut-count>{marks.length ? `${marks.length} cut${marks.length === 1 ? '' : 's'}` : 'No cuts yet'}</span>
        <span className={styles.seg} role="radiogroup" aria-label="Units">
          {(['%', 'px'] as const).map((x) => (
            <button key={x} type="button" role="radio" aria-checked={unit === x} className={styles.chip} data-cut-unit={x}
              title={x === '%' ? 'Percent of the picture (what is stored — fits every picture)' : 'Pixels of the picture on the stage'}
              onClick={() => onUnit(x)}>{x}</button>
          ))}
        </span>
      </div>
      {!marks.length && <p className={styles.muted}>Draw a line, a grid or a shape on the picture — or press <b>\</b> Line, <b>G</b> Grid, <b>M</b> Shape, <b>L</b> Freehand.</p>}
      {marks.length > 0 && !sz && <p className={styles.muted}>Wire a picture to see the numbers in place.</p>}
      {sz && marks.length > 0 && (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {marks.map((m, i) => (
            <CutRow key={m.id} nodeId={nodeId} m={m} marks={marks} i={i} size={sz} unit={unit} selected={selected.includes(m.id)}
              onSelect={onSelect} onEditFreehand={onEditFreehand} />
          ))}
        </ol>
      )}
      {pieces > 0 && (
        <div data-cut-pieces-strip>
          <div className={styles.listHead}><span>Pieces — click one to skip it</span></div>
          <div className={styles.pieces} role="group" aria-label="Pieces to save">
            {Array.from({ length: Math.min(pieces, 256) }, (_, i) => i + 1).map((n) => {
              const kept = !spec.skip.includes(n);
              return (
                <button key={n} type="button" role="checkbox" aria-checked={kept} className={styles.pieceChip} data-cut-piece-chip={n}
                  title={kept ? `Piece ${n} — click to skip it` : `Piece ${n} is skipped — click to keep it`}
                  onClick={() => commitCutParams(nodeId, { skip: kept ? [...spec.skip, n].sort((a, b) => a - b) : spec.skip.filter((x) => x !== n) },
                    `${kept ? 'Skipped' : 'Kept'} piece ${n} on ${card}`)}>{n}</button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
