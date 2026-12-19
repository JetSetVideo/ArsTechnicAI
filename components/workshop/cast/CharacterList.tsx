// R15 lane CAST (CH-6, D9) + R15.2 lane LIBRARY (CH-12, CH-13) — Explorer section "Characters": ONE list in 4 groups.
//   On this canvas — every Character card of the open canvas: name + short id ("Mara · #EBE7", the same id as the card
//     header). Click → the card is selected and brought on screen (revealCards). The name edits inline (pencil or
//     double-click): Enter / leaving the field = ONE labelled undo step "Renamed character to X" (store bibleEdit).
//   Saved in this project · Other projects (their cards are read-only) · Library (app-wide) — each row says where it is
//     saved / used and has "Place" = a new Character on the visible canvas, ONE undo step "Placed <name> on the canvas".
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useShallow } from 'zustand/react/shallow';
import { ChevronDown, ChevronRight, Pencil, Plus, User } from 'lucide-react';
import { BIBLE_NODE_TYPE } from '@/lib/bible';
import { usePipelineStore } from '@/stores/pipelineStore';
import { revealCards } from '../film/links/revealCards';
import { cleanName, NAME_MAX, renameLabel, renameProblem, UNNAMED } from './castListModel';
import {
  GROUP_ORDER, GROUP_TITLES, ROW_CAP, groupOpenByDefault, groupsTotal, libraryGroups, rowLabel,
  type CanvasCharacterRow, type LibraryGroupId, type SavedCharacterRow,
} from './libraryModel';
import { LIBRARY_PARAM } from '@/lib/assets/bibleFiles';
import { fetchLibrary, LIBRARY_CHANGED_EVENT, placeCharacter, placeFromProject, type LibraryData } from './libraryClient';
import styles from './CharacterList.module.css';

/** The saved copies + other projects' cards; refreshed on project change, after a save / link change and on focus. */
function useLibrary(projectId: string | null, linkKey: string): { data: LibraryData | null; failed: boolean } {
  const [data, setData] = useState<LibraryData | null>(null);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);
  const refresh = useCallback(() => {
    if (!projectId) return;
    const mine = ++seq.current;
    fetchLibrary(projectId).then(
      (d) => { if (mine === seq.current) { setData(d); setFailed(false); } },
      () => { if (mine === seq.current) setFailed(true); },
    );
  }, [projectId]);
  useEffect(() => { refresh(); }, [refresh, linkKey]);
  useEffect(() => {
    const on = () => refresh();
    window.addEventListener(LIBRARY_CHANGED_EVENT, on);
    window.addEventListener('focus', on);
    return () => { window.removeEventListener(LIBRARY_CHANGED_EVENT, on); window.removeEventListener('focus', on); };
  }, [refresh]);
  return { data, failed };
}

const emptyText: Readonly<Record<LibraryGroupId, string>> = {
  canvas: 'No Character on this canvas.',
  project: 'Nothing saved in this project yet.',
  others: 'No characters in other projects.',
  library: 'No shared characters yet.',
};

export function CharacterList(): React.ReactElement | null {
  const router = useRouter();
  const onCanvas = (router?.pathname ?? '').startsWith('/project');
  const cards = usePipelineStore(useShallow((s) => s.nodes.filter((n) => n.type === BIBLE_NODE_TYPE)));
  const ids = usePipelineStore(useShallow((s) => s.nodes.map((n) => n.id)));
  const selectedId = usePipelineStore((s) => s.selectedId);
  const projectId = usePipelineStore((s) => s.currentProjectId);
  // A card gaining / losing its saved link (Save from the Character panel) re-lists.
  const linkKey = cards.map((c) => `${(c.params?.bible as { savedId?: string } | undefined)?.savedId ?? ''}:${JSON.stringify(c.params?.[LIBRARY_PARAM] ?? '')}`).join('|');
  const { data, failed } = useLibrary(onCanvas ? projectId : null, linkKey);
  const groups = useMemo(
    () => libraryGroups({ nodes: cards, ids, projectId, saved: data?.saved ?? null, drafts: data?.drafts ?? null }),
    [cards, ids, projectId, data],
  );
  const [open, setOpen] = useState(true);
  const [shut, setShut] = useState<Partial<Record<LibraryGroupId, boolean>>>({});
  const [all, setAll] = useState<Partial<Record<LibraryGroupId, boolean>>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (!onCanvas || groupsTotal(groups) === 0) return null;
  const total = groupsTotal(groups);

  const show = (id: string) => {
    usePipelineStore.getState().select(id);
    revealCards([id]);
  };
  const place = async (row: SavedCharacterRow) => {
    if (!row.place || busy) return;
    setBusy(row.key);
    setMessage(null);
    try {
      if (row.place.kind === 'saved') await placeCharacter(row.place.savedId);
      else await placeFromProject(row.place.projectId, row.place.nodeId);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not place this character.');
    } finally {
      setBusy(null);
    }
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
        <span className={styles.count} title={`${total} character${total === 1 ? '' : 's'} in all`}>{total}</span>
      </button>
      {open && (
        <div className={styles.groups}>
          {message && <p className={styles.error} role="alert" data-character-library-error>{message}</p>}
          {GROUP_ORDER.map((gid) => {
            const rows = groups[gid];
            const pending = gid !== 'canvas' && !data;
            // ADV2-18: a long "Other projects" list starts folded so the Library stays reachable at 1280×720.
            const closed = shut[gid] ?? (pending ? false : !groupOpenByDefault(gid, rows.length));
            const capped = gid !== 'canvas' && !all[gid] && rows.length > ROW_CAP + 1;
            const shown = capped ? rows.slice(0, ROW_CAP) : rows;
            return (
              <div key={gid} className={styles.group} data-character-group={gid}>
                <button
                  type="button"
                  className={styles.groupHead}
                  aria-expanded={!closed}
                  title={`${closed ? 'Show' : 'Hide'}: ${GROUP_TITLES[gid]}`}
                  onClick={() => setShut((s) => ({ ...s, [gid]: !closed }))}
                  data-character-group-toggle
                >
                  <span className={styles.chevron} aria-hidden>{closed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}</span>
                  <span className={styles.groupTitle}>{GROUP_TITLES[gid]}</span>
                  <span className={styles.count} data-character-group-count>{pending && !failed ? '…' : rows.length}</span>
                </button>
                {!closed && (rows.length === 0 ? (
                  <p className={styles.empty}>{pending ? (failed ? 'Could not load the saved characters.' : 'Loading…') : emptyText[gid]}</p>
                ) : gid === 'canvas' ? (
                  <ul className={styles.list}>
                    {(shown as CanvasCharacterRow[]).map((row) => (
                      <Row
                        key={row.id}
                        row={row}
                        selected={row.id === selectedId}
                        editing={editing === row.id}
                        others={groups.canvas.filter((r) => r.id !== row.id).map((r) => r.name)}
                        onShow={() => show(row.id)}
                        onEdit={(on) => setEditing(on ? row.id : null)}
                      />
                    ))}
                  </ul>
                ) : (
                  <ul className={styles.list}>
                    {(shown as SavedCharacterRow[]).map((row) => (
                      <SavedRow key={row.key} row={row} busy={busy === row.key} onPlace={() => void place(row)} />
                    ))}
                    {capped && (
                      <li className={styles.moreRow}>
                        <button type="button" className={styles.more} data-character-more={gid} onClick={() => setAll((a) => ({ ...a, [gid]: true }))}>
                          Show all {rows.length}
                        </button>
                      </li>
                    )}
                  </ul>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Row({ row, selected, editing, others, onShow, onEdit }: {
  row: CanvasCharacterRow; selected: boolean; editing: boolean; others: string[];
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
            aria-label={`Show ${rowLabel(row.name, row.shortId)} on the canvas${row.where ? ` — ${row.where.toLowerCase()}` : ''}`}
            title={`Show ${label} on the canvas (double-click to rename)${row.where ? ` · ${row.where}` : ''}`}
            onClick={onShow}
            onDoubleClick={() => onEdit(true)}
          >
            <Avatar url={row.avatar} />
            <span className={`${styles.name} ${row.name ? '' : styles.unnamed}`} data-character-name>{row.label}</span>
            <span className={styles.idChip} data-card-id={row.shortId} aria-hidden>{row.shortId}</span>
            {row.mark && <span className={styles.savedMark} aria-hidden data-character-saved={row.mark}>{row.mark}</span>}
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

function SavedRow({ row, busy, onPlace }: { row: SavedCharacterRow; busy: boolean; onPlace: () => void }) {
  const label = row.name || UNNAMED;
  const can = !!row.place && !busy;
  const title = row.place
    ? `Place a copy of ${label} on the canvas${row.onCanvas ? ' (already there once: the copy gets a number)' : ''}`
    : row.blocked ?? `${label} cannot be placed yet`;
  return (
    <li className={`${styles.row} ${styles.savedRow}`} data-character-saved-row={row.key}>
      <span className={styles.savedInfo} title={`${label} · ${row.where}`}>
        <Avatar url={row.avatar} />
        <span className={styles.savedText}>
          <span className={`${styles.name} ${row.name ? '' : styles.unnamed}`} data-character-name>{row.label}</span>
          <span className={styles.where} data-character-where>{row.where}</span>
        </span>
      </span>
      <button
        type="button"
        className={styles.place}
        aria-label={row.place ? `Place ${label} on the canvas` : title}
        title={title}
        aria-disabled={can ? undefined : 'true'}
        data-character-place
        onClick={() => { if (can) onPlace(); }}
      >
        <Plus size={12} aria-hidden />
        <span>{busy ? 'Placing…' : 'Place'}</span>
      </button>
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

function RenameField({ row, others, onDone }: { row: CanvasCharacterRow; others: string[]; onDone: () => void }) {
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
