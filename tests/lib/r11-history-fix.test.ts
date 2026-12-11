/**
 * R11 HISTORY-FIX: the History list mirrors the undo/redo stacks (B3), Clear list is per project (B4),
 * and the pure wording / placement helpers behind the toolbar control (B2, B6, B11, A9, empty states).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { usePipelineStore } from '@/stores/pipelineStore';
import { redoTargetIndex, useLogStore } from '@/stores/logStore';
import { useUserStore } from '@/stores/userStore';
import type { ActionLogEntry } from '@/types';
import {
  ariaKeyShortcuts, emptyStateCopy, popoverLeft, stepsToUndoPhrase, REDO_SHORTCUT, VIEWPORT_MARGIN_PX,
} from '@/components/layout/history/historyModel';

const UNDO_GROUP_SETTLE_MS = 220;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function projectId(): string | undefined {
  return useUserStore.getState().currentProject.id;
}

function editLines() {
  return useLogStore.getState().getEntriesForCurrentProject()
    .filter((entry) => entry.type === 'workshop_edit')
    .map((entry) => ({ text: entry.description, undone: entry.data?.undone === true }));
}

async function addCard() {
  usePipelineStore.getState().addNode('image-edit');
  await wait(UNDO_GROUP_SETTLE_MS);
}

describe('History list mirrors undo/redo (B3)', () => {
  // The undo stacks are module state shared by every test: settle the reset write, then start from an empty list.
  // Each test undoes no more steps than it adds, so older stack entries are never reached.
  beforeEach(async () => {
    usePipelineStore.setState({ nodes: [], edges: [], currentProjectId: 'p-history', isLoadingProject: false } as never);
    await wait(UNDO_GROUP_SETTLE_MS);
    useLogStore.getState().clearLog();
  });

  it('redo re-applies the original line; undo/redo round trips never grow the list', async () => {
    await addCard();
    await addCard();
    await addCard();
    const before = editLines();
    expect(before).toHaveLength(3);
    expect(before.every((line) => !line.undone)).toBe(true);

    for (let round = 0; round < 5; round += 1) {
      usePipelineStore.getState().undo();
      usePipelineStore.getState().undo();
      usePipelineStore.getState().redo();
      usePipelineStore.getState().undo();
      usePipelineStore.getState().redo();
      usePipelineStore.getState().redo();
    }
    const after = editLines();
    expect(after).toHaveLength(3);
    expect(after.some((line) => line.text.startsWith('Redid'))).toBe(false);
    expect(after.every((line) => !line.undone)).toBe(true);

    usePipelineStore.getState().undo();
    usePipelineStore.getState().undo();
    expect(editLines().map((line) => line.undone)).toEqual([true, true, false]);
    usePipelineStore.getState().redo();
    // the OLDER of the two undone lines comes back first (stack order)
    expect(editLines().map((line) => line.undone)).toEqual([true, false, false]);
  });

  it('a new edit discards the redo branch: its undone lines are skipped by later redos', async () => {
    await addCard();
    await addCard();
    usePipelineStore.getState().undo(); // line 2 undone, redoable
    await addCard(); // forks: line 2 discarded
    usePipelineStore.getState().undo(); // line 3 undone
    usePipelineStore.getState().undo(); // line 1 undone
    expect(editLines().map((line) => line.undone)).toEqual([true, true, true]);
    usePipelineStore.getState().redo(); // re-applies line 1
    expect(editLines().map((line) => line.undone)).toEqual([true, true, false]);
    usePipelineStore.getState().redo(); // re-applies line 3, not the discarded line 2
    expect(editLines().map((line) => line.undone)).toEqual([false, true, false]);
    expect(usePipelineStore.getState().redoDepth).toBe(0);
  });

  it('undo inside the grouping window still marks a line, and redo re-applies it', () => {
    usePipelineStore.getState().addNode('image-edit');
    usePipelineStore.getState().undo(); // before the 160 ms group closes
    expect(editLines()).toEqual([{ text: expect.any(String), undone: true }]);
    usePipelineStore.getState().redo();
    expect(editLines().map((line) => line.undone)).toEqual([false]);
    expect(usePipelineStore.getState().nodes).toHaveLength(1);
  });
});

describe('redoTargetIndex', () => {
  const line = (id: string, data?: Record<string, unknown>): ActionLogEntry => ({
    id, type: 'workshop_edit', timestamp: 0, description: id, undoable: !data?.undone, data, projectId: 'p',
  });

  it('picks the oldest redoable line above the newest applied one, ignoring other projects and activity', () => {
    const entries: ActionLogEntry[] = [
      line('e4', { undone: true }),
      { ...line('other', { undone: true }), projectId: 'q' },
      { id: 'gen', type: 'generation_complete', timestamp: 0, description: 'g', undoable: false, projectId: 'p' },
      line('e3', { undone: true, discarded: true }),
      line('e2', { undone: true }),
      line('e1'),
      line('e0', { undone: true }),
    ];
    expect(redoTargetIndex(entries, 'p')).toBe(4);
    expect(redoTargetIndex([line('e1')], 'p')).toBe(-1);
  });
});

describe('Clear list is per project (B4)', () => {
  it('keeps other projects\' entries', () => {
    useLogStore.getState().clearLog();
    useLogStore.getState().log('workshop_edit', 'here', undefined, true);
    useLogStore.setState((state) => ({
      entries: [...state.entries, { id: 'x', type: 'workshop_edit', timestamp: 1, description: 'elsewhere', undoable: true, projectId: 'another-project' }],
    }));
    useLogStore.getState().clearProjectHistory();
    const remaining = useLogStore.getState().entries;
    expect(remaining.map((entry) => entry.description)).toEqual(['elsewhere']);
    expect(remaining.every((entry) => entry.projectId !== projectId())).toBe(true);
  });
});

describe('History wording and placement helpers', () => {
  it('counts steps from the undo depth', () => {
    expect(stepsToUndoPhrase(0)).toBe('0 steps to undo');
    expect(stepsToUndoPhrase(1)).toBe('1 step to undo');
    expect(stepsToUndoPhrase(40)).toBe('40 steps to undo');
  });

  it('never claims "No edits yet" while undo steps remain (after Clear list)', () => {
    expect(emptyStateCopy('all', 7).title).toBe('List cleared — 7 steps can still be undone');
    expect(emptyStateCopy('edits', 1).title).toBe('List cleared — 1 step can still be undone');
    expect(emptyStateCopy('all', 0).title).toBe('Nothing yet');
    expect(emptyStateCopy('edits', 0).title).toBe('No edits yet');
    expect(emptyStateCopy('activity', 3).title).toBe('No other activity yet');
  });

  it('maps Settings chords to aria-keyshortcuts per platform', () => {
    expect(ariaKeyShortcuts('mod+z', true)).toBe('Meta+Z');
    expect(ariaKeyShortcuts(REDO_SHORTCUT, true)).toBe('Meta+Shift+Z');
    expect(ariaKeyShortcuts(REDO_SHORTCUT, false)).toBe('Control+Shift+Z');
  });

  it('keeps the popover inside the window at any width', () => {
    const width = 360;
    expect(popoverLeft(600, 632, width, 1440)).toBe(600); // room: left-aligned with the control
    expect(popoverLeft(1300, 1332, width, 1440)).toBe(1332 - width); // flips to end at the control's right edge
    expect(popoverLeft(100, 132, width, 600 - 0)).toBe(100);
    expect(popoverLeft(300, 332, width, 600)).toBe(600 - VIEWPORT_MARGIN_PX - width); // clamped right
    expect(popoverLeft(10, 42, 404, 420)).toBe(VIEWPORT_MARGIN_PX); // wider than the window: pinned left
    expect(popoverLeft(-50, -18, width, 1440)).toBe(VIEWPORT_MARGIN_PX); // never off the left edge
  });
});
