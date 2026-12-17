// R15 lane CAST (CH-6, D9) — Explorer section "Characters": every Character card of the open canvas. Click a row →
// the card is selected and brought on screen (revealCards, the Film "reveal" helper). The name edits inline (pencil
// or double-click): Enter / leaving the field = ONE labelled undo step "Renamed character to X" (store bibleEdit).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useShallow } from 'zustand/react/shallow';
import { ChevronDown, ChevronRight, Pencil, User } from 'lucide-react';
import { BIBLE_NODE_TYPE } from '@/lib/bible';
import { usePipelineStore } from '@/stores/pipelineStore';
import { revealCards } from '../film/links/revealCards';
import { characterRows, cleanName, NAME_MAX, renameLabel, renameProblem, UNNAMED, type CharacterRow } from './castListModel';
import styles from './CharacterList.module.css';

export function CharacterList(): React.ReactElement | null {
  const router = useRouter();
  const onCanvas = (router?.pathname ?? '').startsWith('/project');
  const cards = usePipelineStore(useShallow((s) => s.nodes.filter((n) => n.type === BIBLE_NODE_TYPE)));
  const selectedId = usePipelineStore((s) => s.selectedId);
  const rows = useMemo(() => characterRows(cards), [cards]);
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);

  if (!onCanvas || rows.length === 0) return null;

  const show = (id: string) => {
    usePipelineStore.getState().select(id);
    revealCards([id]);
  };

  return (
    <section className={styles.section} data-character-list aria-label="Characters">
      <button
        type="button"
        className={styles.head}
        aria-expanded={open}
        title={open ? 'Hide the characters' : 'Show the characters'}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={styles.chevron} aria-hidden>{open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</span>
        <span className={styles.headTitle}>Characters</span>
        <span className={styles.count}>{rows.length}</span>
      </button>
      {open && (
        <ul className={styles.list}>
          {rows.map((row) => (
            <Row
              key={row.id}
              row={row}
              selected={row.id === selectedId}
              editing={editing === row.id}
              others={rows.filter((r) => r.id !== row.id).map((r) => r.name)}
              onShow={() => show(row.id)}
              onEdit={(on) => setEditing(on ? row.id : null)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function Row({ row, selected, editing, others, onShow, onEdit }: {
  row: CharacterRow; selected: boolean; editing: boolean; others: string[];
  onShow: () => void; onEdit: (on: boolean) => void;
}) {
  const label = row.name || UNNAMED;
  return (
    <li className={styles.row} data-character-row data-node-id={row.id} data-selected={selected ? 'true' : undefined}>
      {editing ? (
        <RenameField row={row} others={others} onDone={() => onEdit(false)} />
      ) : (
        <>
          <button
            type="button"
            className={styles.pick}
            aria-current={selected ? 'true' : undefined}
            title={`Show ${label} on the canvas (double-click to rename)`}
            onClick={onShow}
            onDoubleClick={() => onEdit(true)}
          >
            <Avatar url={row.avatar} />
            <span className={`${styles.name} ${row.name ? '' : styles.unnamed}`} data-character-name>{label}</span>
          </button>
          <button
            type="button"
            className={styles.rename}
            aria-label={`Rename ${label}`}
            title={`Rename ${label}`}
            data-character-rename
            onClick={() => onEdit(true)}
          >
            <Pencil size={12} aria-hidden />
          </button>
        </>
      )}
    </li>
  );
}

function Avatar({ url }: { url?: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  return (
    <span className={styles.avatar} aria-hidden>
      {url && !broken ? <img src={url} alt="" draggable={false} onError={() => setBroken(true)} /> : <User size={14} />}
    </span>
  );
}

function RenameField({ row, others, onDone }: { row: CharacterRow; others: string[]; onDone: () => void }) {
  const [draft, setDraft] = useState(row.name);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const settled = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  /** Returns false when the name is refused (the field stays open with the reason). */
  const commit = (): boolean => {
    const name = cleanName(draft);
    if (!name || name === row.name) return true;
    const problem = renameProblem(name, others);
    if (problem) { setError(problem); return false; }
    usePipelineStore.getState().bibleEdit(row.id, renameLabel(name), (b) => (b.name === name ? b : { ...b, name }));
    return true;
  };
  const finish = (save: boolean) => {
    if (settled.current) return;
    if (save && !commit()) return;
    settled.current = true;
    onDone();
  };

  return (
    <div className={styles.editWrap}>
      <span className={styles.editRow}>
        <Avatar url={row.avatar} />
        <input
          ref={inputRef}
          className={styles.input}
          value={draft}
          maxLength={NAME_MAX}
          aria-label={`Name of ${row.name || UNNAMED}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `cast-err-${row.id}` : undefined}
          placeholder="Character name"
          data-character-rename-input
          onChange={(e) => { setDraft(e.target.value); setError(null); }}
          onKeyDown={(e) => {
            // Keys stay in the field: the canvas shortcuts (Delete card, ⌘Z…) listen on window.
            e.stopPropagation();
            if (e.key === 'Enter') { e.preventDefault(); finish(true); }
            if (e.key === 'Escape') { e.preventDefault(); finish(false); }
          }}
          // Leaving the field saves; a refused name keeps the field open with the reason (never a silent drop).
          onBlur={() => finish(true)}
        />
      </span>
      {error && <span id={`cast-err-${row.id}`} className={styles.error} role="alert" data-character-rename-error>{error}</span>}
    </div>
  );
}
