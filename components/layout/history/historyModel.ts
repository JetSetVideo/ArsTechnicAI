/**
 * Action history — pure presentation model (no React, no stores).
 * Feeds the history popover (components/layout/ActionLog.tsx): which entries a filter shows, the
 * time sections they fall under (Just now / Earlier today / Yesterday / Last 7 days / Older), the
 * relative time printed on each line, and the category word for each action type.
 * Tested in tests/lib/historyModel.test.ts.
 */
import type { ActionLogEntry, ActionType } from '@/types';

/** Which slice of the project's history the popover lists. */
export type HistoryFilter = 'all' | 'edits' | 'activity';

/** Time sections, newest first. */
export type TimeBucket = 'just-now' | 'earlier-today' | 'yesterday' | 'last-7-days' | 'older';

/** Visual family of a category (drives the icon colour in the popover). */
export type CategoryTone = 'edit' | 'generation' | 'error' | 'file' | 'canvas' | 'settings' | 'neutral';

export interface HistoryCategory {
  label: string;
  tone: CategoryTone;
}

export interface HistorySection {
  bucket: TimeBucket;
  label: string;
  entries: ActionLogEntry[];
}

/** Redo has no Settings entry: the workshop handles ⇧⌘Z / Shift+Ctrl+Z (and Ctrl+Y) in useProjectLifecycle. */
export const REDO_SHORTCUT = 'mod+shift+z';

/** An entry younger than this sits under "Just now". */
export const JUST_NOW_MS = 5 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export const HISTORY_FILTER_LABEL: Record<HistoryFilter, string> = {
  all: 'All',
  edits: 'Edits',
  activity: 'Other activity',
};

export const TIME_BUCKET_LABEL: Record<TimeBucket, string> = {
  'just-now': 'Just now',
  'earlier-today': 'Earlier today',
  yesterday: 'Yesterday',
  'last-7-days': 'Last 7 days',
  older: 'Older',
};

const CATEGORY_BY_TYPE: Record<ActionType, HistoryCategory> = {
  workshop_edit: { label: 'Edit', tone: 'edit' },
  generation_start: { label: 'Generation started', tone: 'generation' },
  generation_complete: { label: 'Generated', tone: 'generation' },
  generation_fail: { label: 'Generation failed', tone: 'error' },
  file_import: { label: 'Import', tone: 'file' },
  file_export: { label: 'Export', tone: 'file' },
  folder_create: { label: 'Folder created', tone: 'file' },
  folder_open: { label: 'Folder opened', tone: 'file' },
  canvas_add: { label: 'Added', tone: 'canvas' },
  canvas_remove: { label: 'Removed', tone: 'error' },
  canvas_move: { label: 'Moved', tone: 'canvas' },
  canvas_resize: { label: 'Resized', tone: 'canvas' },
  prompt_save: { label: 'Prompt saved', tone: 'generation' },
  settings_change: { label: 'Settings', tone: 'settings' },
  search: { label: 'Search', tone: 'neutral' },
};

/** "1 step" / "7 steps". */
export function stepsPhrase(stepCount: number): string {
  return `${stepCount} step${stepCount === 1 ? '' : 's'}`;
}

/** "1 step to undo" / "7 steps to undo": the History control's count, read from the store's undo depth. */
export function stepsToUndoPhrase(undoDepth: number): string {
  return `${stepsPhrase(undoDepth)} to undo`;
}

/** `aria-keyshortcuts` value for a Settings chord ('mod+shift+z' → 'Meta+Shift+Z' on macOS, 'Control+Shift+Z' elsewhere). */
export function ariaKeyShortcuts(shortcut: string, mac: boolean): string {
  return shortcut.split('+').map((part) => part.trim().toLowerCase()).filter(Boolean).map((token) => {
    if (token === 'mod') return mac ? 'Meta' : 'Control';
    if (token === 'cmd' || token === 'meta') return 'Meta';
    if (token === 'ctrl') return 'Control';
    if (token === 'shift') return 'Shift';
    if (token === 'alt') return 'Alt';
    return token.length === 1 ? token.toUpperCase() : token;
  }).join('+');
}

export interface EmptyStateCopy {
  title: string;
  hint: string;
}

/**
 * Empty-state wording per filter. After "Clear list" the canvas can still be undone, so the panel says
 * how many steps remain instead of claiming there are no edits.
 */
export function emptyStateCopy(filter: HistoryFilter, undoDepth: number): EmptyStateCopy {
  if (filter === 'activity') {
    return { title: 'No other activity yet', hint: 'Generations, imports and settings changes are listed here.' };
  }
  if (undoDepth > 0) {
    return {
      title: `List cleared — ${stepsPhrase(undoDepth)} can still be undone`,
      hint: 'New canvas edits are listed here again as you make them.',
    };
  }
  if (filter === 'edits') {
    return { title: 'No edits yet', hint: 'Each canvas edit is listed here as a sentence, newest first, in the same order as Undo.' };
  }
  return { title: 'Nothing yet', hint: 'Canvas edits, generations and imports are listed here, newest first.' };
}

/** Minimum gap between a toolbar popover and the window edge. */
export const VIEWPORT_MARGIN_PX = 8;

/**
 * Left edge (viewport px) of a popover anchored under a toolbar control: aligned with the control's left
 * edge, flipped to its right edge when that overflows, and always clamped inside the window margins.
 */
export function popoverLeft(anchorLeft: number, anchorRight: number, popoverWidth: number, viewportWidth: number,
  margin = VIEWPORT_MARGIN_PX): number {
  const maxLeft = viewportWidth - margin - popoverWidth;
  const endAligned = anchorRight - popoverWidth;
  if (anchorLeft >= margin && anchorLeft <= maxLeft) return anchorLeft;
  if (endAligned >= margin && endAligned <= maxLeft) return endAligned;
  // Neither edge fits: stay as close to the control as the window allows.
  return Math.max(margin, Math.min(anchorLeft, maxLeft));
}

/** Category word + tone for an action type; unknown (legacy persisted) types read "Activity". */
export function categoryOf(type: ActionType | string): HistoryCategory {
  return CATEGORY_BY_TYPE[type as ActionType] ?? { label: 'Activity', tone: 'neutral' };
}

/** Workshop edits are the Undo/Redo trail; everything else is "Other activity". */
export function isWorkshopEdit(entry: ActionLogEntry): boolean {
  return entry.type === 'workshop_edit';
}

/** A workshop edit that has been undone (the line stays, struck through). */
export function isUndone(entry: ActionLogEntry): boolean {
  return entry.data?.undone === true;
}

export function filterEntries(entries: readonly ActionLogEntry[], filter: HistoryFilter): ActionLogEntry[] {
  if (filter === 'edits') return entries.filter(isWorkshopEdit);
  if (filter === 'activity') return entries.filter((entry) => !isWorkshopEdit(entry));
  return entries.slice();
}

function startOfDay(timestamp: number): number {
  const day = new Date(timestamp);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

export function timeBucketOf(timestamp: number, now: number): TimeBucket {
  if (now - timestamp < JUST_NOW_MS) return 'just-now';
  const today = startOfDay(now);
  if (timestamp >= today) return 'earlier-today';
  // Calendar days, not 24 h windows: 23:50 yesterday is "Yesterday" at 00:10 today.
  const yesterday = startOfDay(today - 1);
  if (timestamp >= yesterday) return 'yesterday';
  if (timestamp >= yesterday - 6 * DAY_MS) return 'last-7-days';
  return 'older';
}

/** Consecutive sections in input order (entries arrive newest first); empty sections are omitted. */
export function groupByTime(entries: readonly ActionLogEntry[], now: number): HistorySection[] {
  const sections: HistorySection[] = [];
  for (const entry of entries) {
    const bucket = timeBucketOf(entry.timestamp, now);
    const current = sections[sections.length - 1];
    if (current && current.bucket === bucket) current.entries.push(entry);
    else sections.push({ bucket, label: TIME_BUCKET_LABEL[bucket], entries: [entry] });
  }
  return sections;
}

/**
 * Time printed on an entry line. Within the hour: "now", "42 s ago", "5 min ago"; within today: "3 h ago";
 * yesterday and before: the clock time (the section heading already says the day), with the date for "Older".
 */
export function relativeTime(timestamp: number, now: number, locale?: string): string {
  const elapsedSeconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (elapsedSeconds < 10) return 'now';
  if (elapsedSeconds < 60) return `${elapsedSeconds} s ago`;
  const elapsedMinutes = Math.floor(elapsedSeconds / 60);
  if (elapsedMinutes < 60) return `${elapsedMinutes} min ago`;
  const bucket = timeBucketOf(timestamp, now);
  if (bucket === 'earlier-today') return `${Math.floor(elapsedMinutes / 60)} h ago`;
  const clock = new Date(timestamp).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  if (bucket === 'older') {
    const date = new Date(timestamp).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
    return `${date}, ${clock}`;
  }
  return clock;
}

/** Full date and time for the line's tooltip / `<time>` title. */
export function absoluteTime(timestamp: number, locale?: string): string {
  return new Date(timestamp).toLocaleString(locale, {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
}

/** Data keys the store uses for itself — never printed as a detail line. */
export const HIDDEN_DETAIL_KEYS: ReadonlySet<string> = new Set(['undone', 'discarded', 'samples']);

/**
 * R16 FIX ADV-05: a Generate batch is ONE undo step whose label grows with the batch ("Generated 1 picture with X" →
 * "… 3 pictures …"); the History line was written at the first picture and kept the old count. Rename the newest
 * still-applied workshop edit of the project that reads `from` (the step's old label) to `to`. Same array when
 * nothing matches (store setters can skip the write).
 */
export function relabelEntry<T extends { type: string; description: string; projectId?: string; data?: Record<string, unknown> }>(
  entries: T[], projectId: string | undefined, from: string, to: string,
): T[] {
  if (!from || from === to) return entries;
  const at = entries.findIndex((e) => e.type === 'workshop_edit' && e.projectId === projectId && e.data?.undone !== true && e.description === from);
  if (at < 0) return entries;
  const next = entries.slice();
  next[at] = { ...entries[at], description: to };
  return next;
}

/** Up to `limit` compact "key: value" details for an entry's data (camelCase keys read as words). */
export function entryDetails(data: Record<string, unknown> | undefined, limit = 4): string[] {
  if (!data) return [];
  const details: string[] = [];
  for (const [key, value] of Object.entries(data)) {
    // R16 FIX ADV-05: undo bookkeeping (`undone`, `discarded` = redo branch dropped) is state, not a detail to print.
    if (value === undefined || value === null || HIDDEN_DETAIL_KEYS.has(key)) continue;
    const readableKey = key.replace(/([A-Z])/g, ' $1').toLowerCase().trim();
    details.push(`${readableKey}: ${detailValue(value)}`);
    if (details.length === limit) break;
  }
  return details;
}

function detailValue(value: unknown): string {
  if (typeof value === 'string') return value.length > 30 ? `${value.slice(0, 27)}…` : value;
  if (Array.isArray(value)) return `${value.length} items`;
  if (typeof value === 'object') return '{…}';
  return String(value);
}
