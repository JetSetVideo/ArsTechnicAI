import { describe, expect, it } from 'vitest';
import type { ActionLogEntry } from '@/types';
import {
  categoryOf, entryDetails, filterEntries, groupByTime, relativeTime, timeBucketOf, JUST_NOW_MS,
} from '@/components/layout/history/historyModel';

// Local-time anchor: Thursday 10 Dec 2026, 15:00.
const NOW = new Date(2026, 11, 10, 15, 0, 0).getTime();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function entry(id: string, timestamp: number, type: ActionLogEntry['type'] = 'workshop_edit'): ActionLogEntry {
  return { id, type, timestamp, description: id, undoable: type === 'workshop_edit' };
}

describe('timeBucketOf', () => {
  it('puts the last five minutes under Just now', () => {
    expect(timeBucketOf(NOW, NOW)).toBe('just-now');
    expect(timeBucketOf(NOW - JUST_NOW_MS + 1, NOW)).toBe('just-now');
    expect(timeBucketOf(NOW - JUST_NOW_MS, NOW)).toBe('earlier-today');
  });

  it('uses calendar days, not 24 h windows', () => {
    const shortlyAfterMidnight = new Date(2026, 11, 10, 0, 10).getTime();
    const lateYesterday = new Date(2026, 11, 9, 23, 50).getTime();
    expect(timeBucketOf(lateYesterday, shortlyAfterMidnight)).toBe('yesterday');
    expect(timeBucketOf(new Date(2026, 11, 10, 0, 0).getTime(), NOW)).toBe('earlier-today');
    expect(timeBucketOf(new Date(2026, 11, 9, 0, 0).getTime(), NOW)).toBe('yesterday');
    expect(timeBucketOf(new Date(2026, 11, 8, 23, 59).getTime(), NOW)).toBe('last-7-days');
    expect(timeBucketOf(new Date(2026, 11, 3, 0, 0).getTime(), NOW)).toBe('last-7-days');
    expect(timeBucketOf(new Date(2026, 11, 2, 23, 59).getTime(), NOW)).toBe('older');
  });
});

describe('groupByTime', () => {
  it('keeps newest-first order and drops empty sections', () => {
    const entries = [
      entry('a', NOW - MINUTE),
      entry('b', NOW - 2 * MINUTE),
      entry('c', NOW - 2 * HOUR),
      entry('d', new Date(2026, 10, 1).getTime()),
    ];
    const sections = groupByTime(entries, NOW);
    expect(sections.map((section) => section.label)).toEqual(['Just now', 'Earlier today', 'Older']);
    expect(sections.map((section) => section.entries.map((item) => item.id))).toEqual([['a', 'b'], ['c'], ['d']]);
  });

  it('returns no sections for an empty history', () => {
    expect(groupByTime([], NOW)).toEqual([]);
  });
});

describe('relativeTime', () => {
  it('reads seconds, minutes and hours within today', () => {
    expect(relativeTime(NOW - 3_000, NOW)).toBe('now');
    expect(relativeTime(NOW - 42_000, NOW)).toBe('42 s ago');
    expect(relativeTime(NOW - 5 * MINUTE, NOW)).toBe('5 min ago');
    expect(relativeTime(NOW - 3 * HOUR - 10 * MINUTE, NOW)).toBe('3 h ago');
  });

  it('never reads a future timestamp as negative', () => {
    expect(relativeTime(NOW + 5_000, NOW)).toBe('now');
  });

  it('switches to clock time from yesterday on, adding the date for Older', () => {
    const yesterday = relativeTime(new Date(2026, 11, 9, 14, 5).getTime(), NOW, 'en-GB');
    expect(yesterday).toBe('14:05');
    const older = relativeTime(new Date(2026, 10, 1, 9, 30).getTime(), NOW, 'en-GB');
    expect(older).toBe('1 Nov, 09:30');
  });
});

describe('filterEntries', () => {
  const entries = [entry('edit', NOW), entry('gen', NOW, 'generation_complete'), entry('edit2', NOW)];

  it('splits workshop edits from other activity', () => {
    expect(filterEntries(entries, 'edits').map((item) => item.id)).toEqual(['edit', 'edit2']);
    expect(filterEntries(entries, 'activity').map((item) => item.id)).toEqual(['gen']);
    expect(filterEntries(entries, 'all')).toHaveLength(3);
  });
});

describe('categoryOf', () => {
  it('names each action type and falls back for legacy types', () => {
    expect(categoryOf('workshop_edit')).toEqual({ label: 'Edit', tone: 'edit' });
    expect(categoryOf('generation_fail').tone).toBe('error');
    expect(categoryOf('something_old')).toEqual({ label: 'Activity', tone: 'neutral' });
  });
});

describe('entryDetails', () => {
  it('reads camelCase keys as words, clips long strings and skips bookkeeping keys', () => {
    const details = entryDetails({
      projectName: 'A very long project name that keeps going',
      nodeCount: 3,
      refs: ['a', 'b'],
      undone: true,
      empty: null,
    });
    expect(details).toEqual(['project name: A very long project name th…', 'node count: 3', 'refs: 2 items']);
  });

  it('stops at the limit', () => {
    expect(entryDetails({ a: 1, b: 2, c: 3 }, 2)).toEqual(['a: 1', 'b: 2']);
  });
});
