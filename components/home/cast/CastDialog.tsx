// R14 lane STUDIO-BRIDGE — Cast dialog (CB-11): type each character once (name, height, age, wardrobe), see the
// lineup live, then “Create cast” puts N Character Bibles + ONE Generate (characters wired) on the canvas.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/router';
import { Plus, Trash2, X, Users } from 'lucide-react';
import { LineupBoard } from '@/components/workshop/lineup/LineupBoard';
import { useUserStore } from '@/stores/userStore';
import { CAST_MAX, castLineupMembers, castProblems, castToBlueprint, isBlankRow, newCastRow, type CastRow } from './castModel';
import { openBlueprintInWorkshop } from './studioBridge';
import styles from './Cast.module.css';

export interface CastDialogProps { open: boolean; onClose: () => void }

const START_ROWS = 3;
const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])';

/** A11Y-03: where Tab goes from `active` inside `root` — the wrapped-around control at either end, else null (browser default). */
export function trapTab(root: HTMLElement, active: Element | null, back: boolean): HTMLElement | null {
  const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.hasAttribute('disabled') && el.getClientRects().length > 0);
  if (items.length === 0) return null;
  const at = active ? items.indexOf(active as HTMLElement) : -1;
  if (at === -1) return back ? items[items.length - 1] : items[0];
  if (back && at === 0) return items[items.length - 1];
  if (!back && at === items.length - 1) return items[0];
  return null;
}

export function CastDialog({ open, onClose }: CastDialogProps) {
  const router = useRouter();
  const hasProject = useUserStore((s) => Boolean(s.currentProject?.id));
  const [rows, setRows] = useState<CastRow[]>(() => Array.from({ length: START_ROWS }, (_, i) => newCastRow(i)));
  const [target, setTarget] = useState<'current' | 'new'>('new');
  const firstRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const problems = useMemo(() => castProblems(rows), [rows]);
  const members = useMemo(() => castLineupMembers(rows), [rows]);
  const named = rows.filter((r) => !isBlankRow(r) && r.name.trim()).length;
  const blocked = named === 0 || problems.length > 0;

  const edit = (id: string, patch: Partial<CastRow>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const addRow = () => setRows((rs) => (rs.length >= CAST_MAX ? rs : [...rs, newCastRow(Math.max(...rs.map((r) => Number(r.id.split('-').pop()) || 0)))]));
  const removeRow = (id: string) => setRows((rs) => (rs.length <= 1 ? rs : rs.filter((r) => r.id !== id)));
  const create = () => {
    if (blocked) return;
    openBlueprintInWorkshop(castToBlueprint(rows), router, { target: hasProject ? target : 'new', tags: ['cast'] });
    onCloseRef.current();
  };

  // A11Y-03: focus starts on the first field, Tab / Shift+Tab cycle inside the dialog (aria-modal), and closing
  // (Esc, ✕, Cancel, Create) puts focus back on the control that opened it.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    firstRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const next = trapTab(dialogRef.current, document.activeElement, e.shiftKey);
      if (!next) return;
      e.preventDefault();
      next.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div className={styles.backdrop} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="cast-dialog-title" data-cast-dialog>
        <header className={styles.head}>
          <h2 id="cast-dialog-title" className={styles.title}><Users size={15} /> New cast</h2>
          <button type="button" className={styles.iconBtn} aria-label="Close (Esc)" title="Close (Esc)" onClick={onClose}><X size={14} /></button>
        </header>
        <p className={styles.hint}>Type each character once. Each row becomes a Character Bible; one Generate takes the whole cast.</p>
        <div className={styles.grid} role="group" aria-label="Cast">
          <div className={styles.rowHead} aria-hidden="true">
            <span>Name</span><span>Height (cm or 5′8″)</span><span>Age</span><span>Wardrobe</span><span />
          </div>
          {rows.map((r, i) => (
            <div key={r.id} className={styles.row} role="group" aria-label={`Character ${i + 1}${r.name.trim() ? ` — ${r.name.trim()}` : ''}`} data-cast-row={i + 1}>
              <input ref={i === 0 ? firstRef : undefined} className={styles.input} aria-label={`Name, row ${i + 1}`} value={r.name} onChange={(e) => edit(r.id, { name: e.target.value })} placeholder="Mara Voss" data-cast-field="name" />
              <input className={styles.input} aria-label={`Height, row ${i + 1}`} value={r.heightCm} onChange={(e) => edit(r.id, { heightCm: e.target.value })} placeholder="172" inputMode="decimal" data-cast-field="height" />
              <input className={styles.input} aria-label={`Age, row ${i + 1}`} value={r.age} onChange={(e) => edit(r.id, { age: e.target.value })} placeholder="20" inputMode="numeric" data-cast-field="age" />
              <input className={styles.input} aria-label={`Wardrobe, row ${i + 1}`} value={r.wardrobe} onChange={(e) => edit(r.id, { wardrobe: e.target.value })} placeholder="yellow raincoat" data-cast-field="wardrobe" />
              <button type="button" className={styles.iconBtn} aria-label={`Remove row ${i + 1}`} title={`Remove row ${i + 1}`} aria-disabled={rows.length <= 1} onClick={() => removeRow(r.id)}><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
        <button type="button" className="gn-btn" data-variant="ghost" data-size="sm" aria-disabled={rows.length >= CAST_MAX} onClick={addRow}>
          <Plus size={13} /> <span>Add character</span>
        </button>
        <LineupBoard members={members} width={520} height={150} caption="Cast lineup" />
        {problems.length > 0 && (
          <ul className={styles.problems} role="alert">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        )}
        <footer className={styles.foot}>
          {hasProject && (
            <div className={styles.segment} role="group" aria-label="Where the cast goes">
              <button type="button" aria-pressed={target === 'current'} onClick={() => setTarget('current')}>Current project</button>
              <button type="button" aria-pressed={target === 'new'} onClick={() => setTarget('new')}>New project</button>
            </div>
          )}
          <button type="button" className="gn-btn" data-variant="ghost" data-size="sm" onClick={onClose}>Cancel</button>
          <button type="button" className="gn-btn" data-variant="primary" data-size="sm" data-cast-create aria-disabled={blocked} onClick={create}>
            Create cast{named ? ` (${named})` : ''}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
