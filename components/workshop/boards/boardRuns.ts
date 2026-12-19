// R14 FIX (BRK-07 / BRK-15 / A11Y-07) — board batches live HERE, keyed by the Character card id, not in the panel.
// Closing and reopening the inspector unmounts BibleBoards; the batch keeps running, so the run state, Stop and the
// result must outlive the panel: a reopened panel shows the progress + Stop, and Run stays aria-disabled. The guard
// is taken synchronously before the first await, so a double click or a second panel can never start the same
// Character's boards twice (one quote → one batch → the quoted number of paid calls).
import { create } from 'zustand';
import { flushPipelineSave, usePipelineStore } from '@/stores/pipelineStore';
import { acquireRunLock, otherTabRun, RUNNING_ELSEWHERE } from '@/lib/pipeline/tabLock';
import { useSettingsStore } from '@/stores';
import { useUserStore } from '@/stores/userStore';
import { useToastStore } from '@/stores/toastStore';
import { asDataUrl } from '@/lib/pipeline/layers';
import {
  boardLimit, planBoards, quoteBoards, runBoardPlans, type BoardId, type BoardOptions, type BoardRunResult,
} from '@/lib/pipeline/bibleBoards';
import { bibleNameOf } from '../bible/bibleWrites';

export interface BoardRunState { done: number; total: number; label: string }

interface BoardRunsState {
  /** Character id → the batch in flight. */
  runs: Record<string, BoardRunState>;
  /** Character id → last refusal / failure (shown by the panel, cleared by the next run). */
  errors: Record<string, string>;
  /** Character id → start / finish sentence for the panel's polite status region (never per picture). */
  status: Record<string, string>;
}

export const useBoardRuns = create<BoardRunsState>(() => ({ runs: {}, errors: {}, status: {} }));

const STOPS = new Set<string>();
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

const patch = (key: keyof BoardRunsState, nodeId: string, value: BoardRunState | string | undefined) =>
  useBoardRuns.setState((s) => {
    const next = { ...s[key] } as Record<string, BoardRunState | string>;
    if (value === undefined) delete next[nodeId]; else next[nodeId] = value;
    return { [key]: next } as Partial<BoardRunsState>;
  });

export const isBoardRunning = (nodeId: string): boolean => !!useBoardRuns.getState().runs[nodeId];

/** Stop after the current picture (the pictures already made are kept). */
export function stopBoardRun(nodeId: string): void {
  if (isBoardRunning(nodeId)) STOPS.add(nodeId);
}

/**
 * Run the boards `ids` of Character `nodeId`, re-planned from the store at call time. Returns null when a batch of
 * this Character is already running (nothing sent). `approvedUsd` = the confirmed quote (the runner re-checks it).
 */
export async function startBoardRun(nodeId: string, ids: BoardId[], opts: BoardOptions, approvedUsd?: number): Promise<BoardRunResult | null> {
  if (isBoardRunning(nodeId)) return null;
  const s = usePipelineStore.getState();
  // R19 FIX SPEND (Q1/Q2): one spender at a time — never beside a toolbar run, never while another tab runs this project.
  if (s.isRunning || s.runningNodeIds.length > 0) return null;
  const pid = s.currentProjectId;
  if (otherTabRun(pid)) {
    const msg = `${RUNNING_ELSEWHERE} — boards are off here until it finishes. Nothing was sent.`;
    patch('errors', nodeId, msg);
    useToastStore.getState().addToast({ type: 'warning', title: 'Boards not run', message: msg, duration: 6000 });
    return { added: 0, calls: 0, perBoard: {}, refused: msg };
  }
  const lock = acquireRunLock(pid, 'Character boards');
  if (!lock) return null;
  // The Character card reads as running: the toolbar (Run off, "A card is running…"), runAll's busy guard and every
  // "Run this card" see the board batch too.
  usePipelineStore.setState((st) => ({ runningNodeIds: st.runningNodeIds.includes(nodeId) ? st.runningNodeIds : [...st.runningNodeIds, nodeId] }));
  const limit = boardLimit(s.nodes);
  const plans = planBoards(nodeId, { nodes: s.nodes, edges: s.edges }, opts, ids);
  const q = quoteBoards(plans, limit);
  const name = bibleNameOf(nodeId);
  STOPS.delete(nodeId);
  patch('runs', nodeId, { done: 0, total: q.runs, label: 'Starting…' });
  patch('errors', nodeId, undefined);
  patch('status', nodeId, `Running ${q.summary} for ${name}.`);
  const settings = useSettingsStore.getState().settings;
  let out: BoardRunResult;
  try {
    out = await runBoardPlans(plans, {
      fetch: (...a) => window.fetch(...a),
      toDataUrl: (u) => asDataUrl(u),
      addRefs: (refs, label) => usePipelineStore.getState().addRefsToBible(nodeId, refs, label),
      apiKey: settings.aiProvider.apiKeys?.GOOGLE_IMAGEN || settings.aiProvider.apiKey || '',
      projectId: s.currentProjectId ?? useUserStore.getState().currentProject?.id, name, limit,
      stopped: () => STOPS.has(nodeId),
      gone: () => !usePipelineStore.getState().nodes.some((n) => n.id === nodeId),
      onProgress: (done, total, item) => patch('runs', nodeId, { done, total, label: item.label }),
    }, approvedUsd);
  } catch (err) {
    out = { added: 0, calls: 0, perBoard: {}, error: err instanceof Error ? err.message : String(err) };
  } finally {
    STOPS.delete(nodeId);
    patch('runs', nodeId, undefined);
    usePipelineStore.setState((st) => ({ runningNodeIds: st.runningNodeIds.filter((x) => x !== nodeId) }));
    // The other tabs adopt these pictures before their Run comes back on.
    void flushPipelineSave().finally(lock);
  }
  const toast = useToastStore.getState().addToast;
  if (out.refused) {
    patch('errors', nodeId, out.refused);
    patch('status', nodeId, `Boards not run: ${out.refused}`);
    toast({ type: 'warning', title: 'Boards not run', message: out.refused, duration: 6000 });
    return out;
  }
  if (out.error) patch('errors', nodeId, out.error);
  const title = out.added ? `Added ${plural(out.added, 'picture')} to ${name}` : 'No pictures added';
  const message = out.error ? `Stopped: ${out.error}` : out.stopped ? 'Stopped — the pictures already made are kept.' : `${q.summary}.`;
  patch('status', nodeId, `${title}. ${message}`);
  toast({ type: out.error ? 'warning' : 'success', duration: out.error ? 8000 : 4000, title, message });
  return out;
}
