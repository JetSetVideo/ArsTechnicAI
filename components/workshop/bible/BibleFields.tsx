// R14 lane BIBLE-PANEL — fields that commit ONCE (Enter / leaving the field) so each typed change is one undo step
// with its own label; Esc puts the stored value back (and stops there, so the inspector stays open). Plus the
// drop-zone hook shared by the card face and the panel.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { dragHasFiles } from '../nodePanels/importFlow';
import { dropOnBible } from './bibleWrites';
import styles from './Bible.module.css';

interface CommitTextProps {
  label: string;
  value: string;
  /** Return a reason (string) to REFUSE the text: the field keeps it and says why (nothing is written). Other returns are ignored. */
  onCommit: (text: string) => unknown;
  placeholder?: string;
  area?: boolean;
  rows?: number;
  hint?: string;
  /** data-* attributes for walks. */
  data?: Record<string, string | number>;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  className?: string;
  /** Screen-reader name when the visible label is short ("Colour code" → "Eyes colour code"). */
  ariaLabel?: string;
}

/**
 * Text field bound to a draft: commits on Enter (Shift+Enter = new line in areas) or blur; Esc restores.
 * Commits go to the card the field was opened for: the panel is keyed by node id (NodeInspector), and a field that
 * unmounts dirty (the user picked another card mid-typing) commits its draft to its own card (ADVOCATE-07).
 */
export function CommitText({ label, value, onCommit, placeholder, area, rows = 2, hint, data, inputMode, className, ariaLabel }: CommitTextProps) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const live = useRef({ draft, value, onCommit, committed: value });
  live.current.draft = draft;
  live.current.value = value;
  live.current.onCommit = onCommit;
  useEffect(() => { setDraft(value); setError(null); live.current.committed = value; }, [value]);
  // Unmount while dirty (another card selected, inspector closed) = leaving the field: commit to THIS card.
  useEffect(() => () => {
    const l = live.current;
    if (l.draft !== l.value && l.draft !== l.committed) l.onCommit(l.draft);
  }, []);

  const commit = () => {
    const l = live.current;
    if (l.draft === l.value || l.draft === l.committed) return;
    const refused = l.onCommit(l.draft);
    if (typeof refused === 'string') { setError(refused); return; }
    l.committed = l.draft;
    setError(null);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      // Esc always stays in the field (A11Y-11): dirty → restore; clean → nothing (focus kept, never the canvas).
      e.preventDefault(); e.stopPropagation();
      if (draft !== value) { setDraft(value); setError(null); }
      return;
    }
    if (e.key === 'Enter' && !(area && e.shiftKey)) {
      e.preventDefault();
      commit();
    }
  };
  const dataAttrs = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, String(v)]));
  const common = {
    value: draft, placeholder, onKeyDown, 'aria-label': ariaLabel ?? label,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setDraft(e.target.value); if (error) setError(null); },
    onBlur: commit,
    'aria-invalid': error ? true : undefined,
    className: `${styles.input} ${area ? styles.area : ''}`,
    ...dataAttrs,
  };
  return (
    <label className={`${styles.field} ${className ?? ''}`}>
      <span className={styles.fieldLabel}>{label}</span>
      {area ? <textarea rows={rows} {...common} /> : <input type="text" inputMode={inputMode} {...common} />}
      {hint && !error && <span className={styles.hint}>{hint}</span>}
      {error && <span className={styles.warn} role="alert" data-bible-field-error>{error}</span>}
    </label>
  );
}

/** Drop handlers + state for a bible drop zone (`data-bible-drop`, `data-over`). Stops the canvas from importing. */
export function useBibleDrop(nodeId: string) {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const depth = useRef(0);

  const add = useCallback(async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    try { await dropOnBible(nodeId, files); } finally { setBusy(false); }
  }, [nodeId]);

  const handlers = {
    onDragEnter: (e: React.DragEvent) => { if (!dragHasFiles(e.dataTransfer)) return; e.preventDefault(); e.stopPropagation(); depth.current += 1; setOver(true); },
    onDragOver: (e: React.DragEvent) => { if (!dragHasFiles(e.dataTransfer)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; setOver(true); },
    onDragLeave: (e: React.DragEvent) => { e.stopPropagation(); depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); },
    onDrop: (e: React.DragEvent) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault(); e.stopPropagation();
      depth.current = 0; setOver(false);
      void add([...e.dataTransfer.files]);
    },
  };
  return { over, busy, add, handlers };
}
