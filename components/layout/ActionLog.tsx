import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle, ChevronDown, ChevronUp, Clock, FolderPlus, History, Image, ListX, Move, PencilLine, Redo2, RotateCcw,
  Search, Settings, Sparkles, Trash2, Undo2, X, XCircle,
} from 'lucide-react';
import { listTrash, purgeFromTrash, restoreFromTrash, TRASH_CHANGED, type TrashRecord } from '@/lib/storage/trashClient';
import { useLogStore } from '@/stores';
import { usePipelineStore } from '@/stores/pipelineStore';
import { formatShortcut } from '@/lib/shortcuts';
import type { ActionLogEntry } from '@/types';
import {
  absoluteTime, ariaKeyShortcuts, categoryOf, emptyStateCopy, entryDetails, filterEntries, groupByTime, isUndone,
  isWorkshopEdit, relativeTime, stepsToUndoPhrase, HISTORY_FILTER_LABEL, REDO_SHORTCUT, type HistoryFilter,
} from './history/historyModel';
import styles from './ActionLog.module.css';

/** Relative times ("5 min ago") refresh at this pace while the popover is open. */
const CLOCK_TICK_MS = 30_000;
const HISTORY_FILTERS: HistoryFilter[] = ['all', 'edits', 'activity'];
const CLEAR_LIST_CONFIRM = 'Clear this project\'s history list?\n\n'
  + 'Only the list is emptied: canvas edits stay as they are, Undo and Redo keep working, '
  + 'and other projects\' lists are kept.';

const ENTRY_ICON: Partial<Record<ActionLogEntry['type'], React.ReactNode>> = {
  workshop_edit: <PencilLine size={12} />,
  generation_start: <Clock size={12} />,
  generation_complete: <CheckCircle size={12} />,
  generation_fail: <XCircle size={12} />,
  file_import: <FolderPlus size={12} />,
  file_export: <Image size={12} />,
  canvas_add: <Image size={12} />,
  canvas_remove: <Trash2 size={12} />,
  canvas_move: <Move size={12} />,
  canvas_resize: <Move size={12} />,
  settings_change: <Settings size={12} />,
  search: <Search size={12} />,
  prompt_save: <Sparkles size={12} />,
};

function isMacPlatform(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform);
}

/** The current project's entries (raw + digests), newest first, re-read whenever the log changes. */
export function useProjectHistory(): ActionLogEntry[] {
  // Subscribing to the raw entries re-renders on every new/compressed line; the project slice is derived from them.
  useLogStore((state) => state.entries);
  return useLogStore.getState().getEntriesForCurrentProject();
}

/** Category word on a line: workshop edits need none (the sentence says it) unless undone. */
function categoryWord(entry: ActionLogEntry): string | null {
  const category = categoryOf(entry.type);
  if (entry.isDigest) return `${entry.digestCount ?? 0}× ${category.label}`;
  if (isUndone(entry)) return 'Undone';
  return isWorkshopEdit(entry) ? null : category.label;
}

function HistoryEntry({ entry, now, isNextUndo }: { entry: ActionLogEntry; now: number; isNextUndo: boolean }) {
  const category = categoryOf(entry.type);
  const word = categoryWord(entry);
  const details = entry.isDigest || entry.type === 'search' ? [] : entryDetails(entry.data);
  const digestSamples = (entry.data?.samples as { description: string }[] | undefined) ?? [];
  return (
    <li
      className={styles.entry}
      data-history-entry={entry.id}
      data-tone={category.tone}
      data-undone={isUndone(entry) || undefined}
      data-digest={entry.isDigest || undefined}
      title={entry.isDigest ? digestSamples.map((sample) => sample.description).join('\n') : undefined}
    >
      <span className={styles.entryIcon} aria-hidden="true">{ENTRY_ICON[entry.type] ?? <History size={12} />}</span>
      <div className={styles.entryBody}>
        <div className={styles.entryMeta}>
          {word && <span className={styles.entryCategory}>{word}</span>}
          {isNextUndo && <span className={styles.nextUndo}>Next undo</span>}
          <time className={styles.entryTime} dateTime={new Date(entry.timestamp).toISOString()} title={absoluteTime(entry.timestamp)}>
            {relativeTime(entry.timestamp, now)}
          </time>
        </div>
        <div className={styles.entryDescription}>{entry.description}</div>
        {details.length > 0 && (
          <div className={styles.entryDetails}>
            {details.map((detail) => <span key={detail} className={styles.detail}>{detail}</span>)}
          </div>
        )}
      </div>
    </li>
  );
}

/** Deleted files: the app-wide Trash (files deleted from the Explorer in any project), restorable until deleted for good. */
function TrashSection({ now }: { now: number }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<TrashRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const itemCount = items?.length ?? 0;

  const refresh = useCallback(() => {
    listTrash()
      .then((list) => { setItems(list); setError(null); })
      .catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)));
  }, []);

  const runTrashAction = async (id: string, action: (id: string) => Promise<unknown>) => {
    setBusyId(id);
    try {
      await action(id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyId(null);
      refresh();
    }
  };

  useEffect(() => {
    refresh();
    window.addEventListener(TRASH_CHANGED, refresh);
    return () => window.removeEventListener(TRASH_CHANGED, refresh);
  }, [refresh]);

  return (
    <section className={styles.trash} data-trash-section aria-label="Deleted files">
      <button
        className={styles.disclosure}
        onClick={() => setOpen((value) => !value)}
        type="button"
        aria-expanded={open}
        title="Files deleted from the Explorer, in every project (the Trash). Restore them or delete them for good."
      >
        {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        <Trash2 size={12} aria-hidden="true" /> Deleted files ({itemCount})
        <span className={styles.disclosureScope}>all projects</span>
      </button>
      {open && error && <p className={styles.notice} role="alert">{error}</p>}
      {open && !error && itemCount === 0 && <p className={styles.notice}>No deleted files. Files deleted from the Explorer wait here until deleted for good.</p>}
      {open && itemCount > 0 && (
        <ul className={styles.list}>
          {items?.map((item) => (
            <li key={item.id} className={styles.entry} data-tone="error" data-trash-item={item.id}>
              <span className={styles.entryIcon} aria-hidden="true"><Trash2 size={12} /></span>
              <div className={styles.entryBody}>
                <div className={styles.entryMeta}>
                  <span className={styles.entryCategory}>In Trash</span>
                  <time className={styles.entryTime} dateTime={new Date(item.trashedAt).toISOString()} title={absoluteTime(item.trashedAt)}>
                    {relativeTime(item.trashedAt, now)}
                  </time>
                </div>
                <div className={styles.entryDescription} title={`${item.folderPath}/${item.name}`}>{item.name}</div>
                <div className={styles.trashActions}>
                  <button
                    type="button"
                    className={styles.textBtn}
                    disabled={busyId === item.id}
                    title={`Put back in ${item.folderPath}`}
                    aria-label={`Restore ${item.name}`}
                    data-trash-restore={item.id}
                    onClick={() => void runTrashAction(item.id, restoreFromTrash)}
                  >
                    <RotateCcw size={11} /> Restore
                  </button>
                  <button
                    type="button"
                    className={styles.textBtn}
                    disabled={busyId === item.id}
                    title="Delete for good"
                    aria-label={`Delete ${item.name} for good`}
                    data-trash-purge={item.id}
                    onClick={() => {
                      if (window.confirm(`Delete "${item.name}" for good? This cannot be undone.`)) void runTrashAction(item.id, purgeFromTrash);
                    }}
                  >
                    <X size={11} /> Delete for good
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface ActionLogProps {
  /** Id of the popover heading (the toolbar control's popover is labelled by it). */
  headingId: string;
  /** Undo shortcut from Settings ('mod+z'), printed in the Undo tooltip. */
  undoShortcut: string;
  onClose: () => void;
}

/**
 * Action history panel: Undo / Redo / Clear list / Close in the header, the project's entries grouped by time
 * with a filter (All · Edits · Other activity), and the deleted files (Trash). Hosted by the toolbar's History
 * control. The list mirrors the undo stack: Undo strikes a line through, Redo re-applies the same line.
 * Undo, Redo and Clear use `aria-disabled` (never `disabled`), so keyboard focus stays on them when they run out.
 */
export function ActionLog({ headingId, undoShortcut, onClose }: ActionLogProps) {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [now, setNow] = useState(() => Date.now());
  const [announcement, setAnnouncement] = useState('');
  const projectEntries = useProjectHistory();
  const clearProjectHistory = useLogStore((state) => state.clearProjectHistory);
  const undoDepth = usePipelineStore((state) => state.undoDepth);
  const redoDepth = usePipelineStore((state) => state.redoDepth);
  const undoLabel = usePipelineStore((state) => state.undoLabel);
  const redoLabel = usePipelineStore((state) => state.redoLabel);

  const mac = isMacPlatform();
  const undoKeys = formatShortcut(undoShortcut);
  const redoKeys = formatShortcut(REDO_SHORTCUT);
  const canUndo = undoDepth > 0;
  const canRedo = redoDepth > 0;
  const canClear = projectEntries.length > 0;
  const undoName = undoLabel ? `Undo: ${undoLabel}` : 'Undo';
  const redoName = redoLabel ? `Redo: ${redoLabel}` : 'Redo';
  const nextUndoId = canUndo ? projectEntries.find((entry) => isWorkshopEdit(entry) && !isUndone(entry))?.id : undefined;
  const filterCounts: Record<HistoryFilter, number> = {
    all: projectEntries.length,
    edits: filterEntries(projectEntries, 'edits').length,
    activity: filterEntries(projectEntries, 'activity').length,
  };
  const sections = groupByTime(filterEntries(projectEntries, filter), now);
  const emptyCopy = emptyStateCopy(filter, undoDepth);

  const undoStep = () => {
    if (!canUndo) return;
    usePipelineStore.getState().undo();
    setAnnouncement(`Undid: ${undoLabel ?? 'the last edit'}`);
  };
  const redoStep = () => {
    if (!canRedo) return;
    usePipelineStore.getState().redo();
    setAnnouncement(`Redid: ${redoLabel ?? 'the last undone edit'}`);
  };
  const clearHistoryList = () => {
    if (!canClear || !window.confirm(CLEAR_LIST_CONFIRM)) return;
    clearProjectHistory();
    setAnnouncement('History list cleared. Undo and Redo keep working.');
  };

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => { setNow(Date.now()); }, [projectEntries.length]);

  return (
    <div className={styles.panel} data-history-panel>
      <header className={styles.header}>
        <h2 id={headingId} className={styles.title}>
          <History size={14} aria-hidden="true" />
          History
          {canUndo && <span className={styles.count} data-history-depth>{undoDepth} to undo</span>}
        </h2>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.iconBtn}
            aria-disabled={!canUndo}
            onClick={undoStep}
            title={canUndo ? `${undoName} (${undoKeys})` : `Nothing to undo (${undoKeys})`}
            aria-label={canUndo ? undoName : 'Undo: nothing to undo'}
            aria-keyshortcuts={ariaKeyShortcuts(undoShortcut, mac)}
            data-undo
          >
            <Undo2 size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            aria-disabled={!canRedo}
            onClick={redoStep}
            title={canRedo ? `${redoName} (${redoKeys})` : `Nothing to redo (${redoKeys})`}
            aria-label={canRedo ? redoName : 'Redo: nothing to redo'}
            aria-keyshortcuts={ariaKeyShortcuts(REDO_SHORTCUT, mac)}
            data-redo
          >
            <Redo2 size={14} aria-hidden="true" />
          </button>
          <span className={styles.headerDivider} aria-hidden="true" />
          <button
            type="button"
            className={styles.iconBtn}
            aria-disabled={!canClear}
            onClick={clearHistoryList}
            title={canClear
              ? 'Clear list: empties this project\'s history list; canvas edits, Undo and Redo are kept'
              : 'Clear list: the list is already empty'}
            aria-label="Clear this project's history list"
            data-history-clear
          >
            <ListX size={14} aria-hidden="true" />
          </button>
          <button type="button" className={styles.iconBtn} onClick={onClose} title="Close history (Esc)" aria-label="Close history" aria-keyshortcuts="Escape">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className={styles.filters} role="group" aria-label="Show">
        {HISTORY_FILTERS.map((option) => (
          <button
            key={option}
            type="button"
            className={styles.filter}
            aria-pressed={filter === option}
            onClick={() => setFilter(option)}
            data-history-filter={option}
          >
            {HISTORY_FILTER_LABEL[option]} <span className={styles.filterCount}>{filterCounts[option]}</span>
          </button>
        ))}
      </div>

      <div className={styles.scroll}>
        {sections.length === 0 ? (
          <div className={styles.empty} data-history-empty>
            <History size={22} aria-hidden="true" />
            <p>{emptyCopy.title}</p>
            <span>{emptyCopy.hint}</span>
          </div>
        ) : sections.map((section) => (
          <section key={section.bucket} className={styles.section} aria-label={section.label}>
            <h3 className={styles.sectionTitle}>{section.label}</h3>
            <ul className={styles.list}>
              {section.entries.map((entry) => (
                <HistoryEntry key={entry.id} entry={entry} now={now} isNextUndo={entry.id === nextUndoId} />
              ))}
            </ul>
          </section>
        ))}
        <TrashSection now={now} />
      </div>
      <p className={styles.visuallyHidden} role="status" aria-live="polite" data-history-status>{announcement}</p>
    </div>
  );
}
