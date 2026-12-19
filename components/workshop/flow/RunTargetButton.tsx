// W10 FIX safety + R12 R2 + R12 FIX — the toolbar's ONE Run button for the run target: the selected cards (+ their
// unmet upstream, per quoteRun) or, with no selection, the whole pipeline.
//
// It prices the run first (lib/pipeline/runQuote.ts), shows it on the button, asks ONCE above the project limit (the
// lowest Generate "Ask before spending more than", $1 by default), skips cards that are done and unchanged, and is
// off while anything runs. R12 FIX:
//   • Nothing to run → the button is disabled with the reason in its tooltip (NB-02/NB-03/PWR-6/SF-10).
//   • Blocked cards (model out of reach, set up first, caught in a loop of wires) are never sent: the button refuses
//     with a dialog that names each card + why, and offers "Run the other N cards · ≈ $x" (LK2/LK3/PWR-1).
//   • Count + price sit on a compact second line; R15 D3: the button hugs its text (min-width), no fixed 14rem.
//   • R15 RP-1 (D1): an up-to-date target is not a dead button — it offers "Run again · N cards" and ALWAYS asks first
//     when that costs anything (each card listed "already done — paid again" + price). Spend takes only a
//     deliberate press (isDeliberateConfirm: not the 2nd click of a double-click, not within 400 ms of opening).
//   • R15 RP-2: one `data-run-state` = ready | again | nothing | blocked | confirm | running, each with its own look;
//     the blocked count sits beside the label and the tooltip / aria-label name each blocked card and why.
//   • The refusal dialog is described, closes on focus-out and gives focus back to Run (A12); badge contrast ≥ 4.5 (A14).
// The confirm opens on Cancel; Enter never spends.
// R16 RUN (H4 — the toolbar runs, the panel configures; the Generate panel's run row is gone):
//   • GN-3: blocked with nothing else to run → line 2 says which card + what to do ("Generate: add a prompt or a
//     picture"); a click points at it (selects it, opens its settings, brings it into view) instead of a dialog.
//   • STR-09: "Run selection · N cards" counts what really runs; upstream cards it adds read "1 upstream".
//   • A11Y-01: focus never falls to <body>: Spend / dialogs give it back to Run, the end of a run too.
//   • A11Y-04: every run (toolbar or card) is announced in the canvas live region: started, finished, failed.
//   • Generate's spend approval (approveGenerateRun / confirmAbove) is given by runAll from THIS quote after this
//     confirm (stores/pipelineStore runAll) — the w10-safety source gate checks this file's confirm.
// R16 FIX MONEY:
//   • K1: a run that only re-makes pictures taken off the card (undo, delete) or re-runs a failed card reads "Run again"
//     and always asks first (each card says why: "made before, taken off the card — paid again").
//   • K2: one Generate selected whose batch has > 1 item → a second action "Try 1 first · ≈ $x" (same quote, same
//     confirm, same approval; the item is then made, so the full run pays only the rest).
//   • K4: the blocked fix line, its tooltip and the refusal dialog all read `shortFix` (Generate: `plan.blockerShort`);
//     label and tooltip count the same cards (what runs).
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, Loader2, Play, RotateCcw } from 'lucide-react';
import type { PipelineNode, PipelineStageId } from '@/types/pipeline';
import { STAGES } from '@/lib/pipeline/catalog';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import {
  blockedLine, isDeliberateConfirm, LAST_FAILED, MADE_GONE, nothingToRunReason, partialRunIds, partialRunUsd, quoteKey, quoteRun, runButtonState,
  runEndLine, runStartLine, shortFix, UP_TO_DATE_REASON, type QuoteNode, type RunButtonState, type RunQuote, type RunResult,
} from '@/lib/pipeline/runQuote';
import { cardLabels, modelBlocked, modelFailureFix, modelFailureFor, modelFailuresVersion, requestModelFix, resizeFailure, subscribeModelFailures } from '@/lib/pipeline/runState';
import { useKeyModels } from '@/lib/ai/keyModels';
import { folderCountsVersion, subscribeFolderCounts } from '@/lib/expand/client';
import { announce } from './canvasAnnouncer';
import { revealCards } from '../film/links/revealCards';
import { formatUsd } from '@/lib/usage/pricing';
import styles from '../WorkshopFlow.module.css';
import rp from './RunPipeline.module.css';

const stageOrder = (n: { stage: PipelineStageId }) => STAGES[n.stage]?.order ?? 0;

const BLOCK_LABEL: Record<NonNullable<QuoteNode['blockKind']>, string> = {
  model: 'model unavailable', setup: 'set up first', loop: 'loop of wires',
};

/** Card → inspector (on its model field for a model block); R16 GN-3: brought into view and said aloud. */
function openBlocked(b: QuoteNode) {
  const store = usePipelineStore.getState();
  store.select(b.id);
  store.openInspectorTab(b.id, 'params');
  if (b.blockKind === 'model') requestModelFix(b.id);
  if (typeof document !== 'undefined') revealCards([b.id]);
  // After the selection announcer's "Selected <card>" (same tick), or it overwrites this line.
  const line = `${blockedLine(b)} — its settings are open. Nothing was sent.`;
  if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') window.setTimeout(() => announce(line), 150);
  else announce(line);
}

/** What a run started from: each card's version ids, to count what it added (versions are capped, so ids not lengths). */
interface Watch { ids: Set<string>; before: Map<string, Set<string>>; stopped: boolean }
const versionIds = (nodes: readonly PipelineNode[]) => new Map(nodes.map((n) => [n.id, new Set(n.variants.map((v) => v.id))]));

/** What the refusal dialog shows: the blocked cards and the run that is still possible without them. */
interface Refusal { blocked: QuoteNode[]; rest: string[]; restUsd: number }
/** What the confirm is for: the quote, the scope it covers, whether it is a Run again, and when it opened. */
interface Ask { quote: RunQuote; only?: readonly string[]; again?: boolean; first?: boolean; openedAt: number; /** R18 FIX P-PARENT-1: the price the click showed when the run grew since. */ grewFrom?: number }

/** One confirm row's right side: "already done — paid again · 1 run · ≈ $0.07" / "already done — free". */
function confirmLine(n: QuoteNode): string {
  const cost = n.paid && n.runs > 0 ? `${n.runs} run${n.runs === 1 ? '' : 's'} · ≈ ${formatUsd(n.usd)}${n.resuming && n.why !== MADE_GONE ? ' (rest of a batch)' : ''}` : '';
  // R16 FIX K1/K4: say WHY it is paid again (pictures taken off the card / a failed last run).
  if (n.again && (n.why === MADE_GONE || n.why === LAST_FAILED)) {
    const why = n.why === MADE_GONE ? 'taken off the card — paid again' : 'last run failed — paid again';
    return cost ? `${why} · ${cost}` : why;
  }
  if (n.again) return cost ? `already done — paid again · ${cost}` : 'already done — free';
  return cost || 'free';
}

/** R15 RP-2: data-run-state → its CSS class (prefixed: `.confirm` is the dialog's class). */
const STATE_CLASS: Record<RunButtonState, string> = {
  ready: 'stReady', again: 'stAgain', nothing: 'stNothing', blocked: 'stBlocked', confirm: 'stConfirm', running: 'stRunning',
};

const cards = (n: number) => `${n} card${n === 1 ? '' : 's'}`;

/** R16 FIX K1: why a run under the limit still asks — what it pays for again, in plain words. */
function repayLine(q: RunQuote): string {
  const gone = Object.values(q.nodes).filter((n) => n.action === 'run' && !n.blocker && n.why === MADE_GONE);
  const pics = gone.reduce((sum, n) => sum + (n.againRuns ?? n.runs), 0);
  if (gone.length && gone.length === q.againCount) {
    return `${pics === 1 ? '1 picture was' : `${pics} pictures were`} made before and taken off the card (undo or delete) — making ${pics === 1 ? 'it' : 'them'} again pays again`;
  }
  return `${cards(q.againCount)} already ran on the same inputs and would be paid again`;
}
/** runAll options incl. R15 `again` (passed as a variable: the store's option type gains `again` via the hub). */
type RunAllOpts = { approvedUsd?: number; only?: readonly string[]; again?: boolean; first?: boolean };
const runAll = (apiKey: string, opts: RunAllOpts) => usePipelineStore.getState().runAll(apiKey, opts);

export function RunTargetButton({ apiKey, nodeCount, selectedIds }: { apiKey: string; nodeCount: number; selectedIds: readonly string[] }) {
  const isRunning = usePipelineStore((s) => s.isRunning);
  const anyRunning = usePipelineStore((s) => s.isRunning || s.runningNodeIds.length > 0);
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const project = useUserStore((s) => s.currentProject?.name);
  const failures = useSyncExternalStore(subscribeModelFailures, modelFailuresVersion, modelFailuresVersion);
  // R18 FIX O1 (MONEY P-UX-1): a Source folder's count arriving re-prices the card ("Counting the folder…" → N pictures).
  const folderCounts = useSyncExternalStore(subscribeFolderCounts, folderCountsVersion, folderCountsVersion);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- folderCounts = count record version (read inside quoteKey)
  const key = useMemo(() => quoteKey(nodes, edges), [nodes, edges, folderCounts]);
  const only = selectedIds.join(',');
  const modelBlock = useMemo(
    () => (n: PipelineNode) => (modelBlocked(n, apiKey) ? 'model unavailable to your key' : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- failures = model-failure record version
    [apiKey, failures],
  );
  const quote = useMemo(
    () => quoteRun(nodes, edges, { project, hasKey: !!apiKey, stageOrder, only: only ? only.split(',') : undefined, modelBlock }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on quoteKey (positions do not change the price)
    [key, project, apiKey, only, modelBlock],
  );
  const nothingNow = nothingToRunReason(quote, nodes, selectedIds);
  // R15 RP-1: everything up to date → what "Run again" would run and cost (same scope).
  const againQuote = useMemo(
    () => (nothingNow === UP_TO_DATE_REASON
      ? quoteRun(nodes, edges, { project, hasKey: !!apiKey, stageOrder, only: only ? only.split(',') : undefined, modelBlock, again: true })
      : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on quoteKey like the quote
    [key, project, apiKey, only, modelBlock, nothingNow],
  );
  // R16 FIX K2: one Generate selected, batch > 1 item, nothing upstream to run first → "Try 1 first" (its own quote).
  const tryId = selectedIds.length === 1 && nodes.find((n) => n.id === selectedIds[0])?.type === 'generate' ? selectedIds[0] : null;
  const tryQuote = useMemo(() => {
    const q = tryId ? quote.nodes[tryId] : undefined;
    if (!tryId || !q || q.action !== 'run' || q.blocker || q.waitsFor?.length || q.runs <= 1 || (quote.upstreamRunnable ?? 0) > 0) return null;
    const one = quoteRun(nodes, edges, { project, hasKey: !!apiKey, stageOrder, only: [tryId], modelBlock, first: true });
    const n = one.nodes[tryId];
    return n && n.action === 'run' && !n.blocker && n.runs === 1 && one.runnable === 1 ? one : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on quoteKey like the quote
  }, [key, project, apiKey, tryId, modelBlock, quote]);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const runRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (ask) cancelRef.current?.focus(); }, [ask]);
  useEffect(() => { if (refused) closeRef.current?.focus(); }, [refused]);
  useEffect(() => { if (anyRunning) { setAsk(null); setRefused(null); } }, [anyRunning]);
  // R16 A11Y-04: announce every run (toolbar, card, panel) from here — the toolbar is always mounted.
  const runningIds = usePipelineStore((s) => s.runningNodeIds);
  const watch = useRef<Watch | null>(null);
  useEffect(() => {
    const st = usePipelineStore.getState();
    if (anyRunning) {
      if (!watch.current) {
        watch.current = { ids: new Set(runningIds), before: versionIds(st.nodes), stopped: false };
        if (!st.isRunning) announce(runStartLine(runningIds.map((id) => st.nodes.find((n) => n.id === id)?.title ?? 'A card')));
      } else runningIds.forEach((id) => watch.current!.ids.add(id));
      return;
    }
    const w = watch.current;
    if (!w) return;
    watch.current = null;
    const results: RunResult[] = [...w.ids].map((id) => {
      const n = st.nodes.find((x) => x.id === id);
      const had = w.before.get(id) ?? new Set<string>();
      return { title: n?.title ?? 'A deleted card', error: n?.error || undefined, added: n ? n.variants.filter((v) => !had.has(v.id)).length : 0 };
    });
    announce(runEndLine(results, w.stopped));
    // A11Y-01: the Stop button unmounts / a card button re-renders → focus would sit on <body>: give it back to Run.
    if (typeof document !== 'undefined' && (document.activeElement === document.body || !document.activeElement)) {
      setTimeout(() => runRef.current?.focus({ preventScroll: true }), 0);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runRef is stable
  }, [anyRunning, runningIds]);
  /** Stop pressed (isRunning went false while cards still finish) → the end line says "stopped". */
  const wasRunAll = useRef(false);
  useEffect(() => {
    if (isRunning) wasRunAll.current = true;
    else if (wasRunAll.current) { wasRunAll.current = false; if (watch.current && usePipelineStore.getState().runningNodeIds.length > 0) watch.current.stopped = true; }
  }, [isRunning]);

  // R16 A11Y-01 (RUN proposal): a toolbar run that starts with focus on Run (or on a dialog that hands it back to
  // Run) moves focus to Stop — the one useful key while it runs. The end of the run gives it back to Run (above).
  useEffect(() => {
    if (!isRunning || typeof document === 'undefined') return;
    const t = setTimeout(() => {
      const a = document.activeElement;
      if (!a || a === document.body || a === runRef.current) document.querySelector<HTMLElement>('[data-run-stop]')?.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runRef is stable
  }, [isRunning]);

  const selection = quote.target !== null;
  const selectedCount = selection ? selectedIds.filter((id) => quote.nodes[id]).length : 0;
  const upstreamCount = selection ? quote.target!.length - selectedCount : 0;
  // R16 STR-09: the count is what RUNS (selected + the upstream cards it adds), never just what is picked.
  const upstreamRuns = selection ? quote.upstreamRunnable ?? 0 : 0;
  /** Selected cards that really run (the label's count minus the upstream ones it adds). */
  const selectedRuns = selection ? Math.max(0, quote.runnable - upstreamRuns) : 0;
  const nothing = nothingNow;
  const baseState = runButtonState({ nodeCount, anyRunning, quote, nothing, againQuote });
  // R15 FIX RP-2: while the confirm is open the button really is in its `confirm` look (labels keep the base state).
  const shownState: RunButtonState = ask && baseState !== 'running' ? 'confirm' : baseState;
  const state = baseState;
  const off = state === 'running' || state === 'nothing';
  // R17 FIX M7 (ADV-05): name WHICH card — two cards with one title read "Generate #3F2A" (title + short id).
  const labels = cardLabels(nodes);
  // R17 fix-integrate: a model-blocked card names the SAME one fix as its face and header ("use Nano Banana 2" /
  // "check your key in Settings → AI Models") — never "switch model" when the key serves no other model.
  const km = useKeyModels(apiKey || undefined);
  const modelShort = (b: QuoteNode): string | undefined => {
    if (b.blockKind !== 'model') return undefined;  // quoteRun's generic "switch to a model…" is replaced by the card's own fix
    const n = nodes.find((x) => x.id === b.id);
    if (!n) return undefined;
    const l = modelFailureFix(n, { failure: modelFailureFor(n.id), error: n.error, apiKey: apiKey || undefined, served: km.served, worked: km.worked }).fix.label;
    return l.charAt(0).toLowerCase() + l.slice(1);
  };
  const named = (b: QuoteNode): QuoteNode => {
    const l = labels.get(b.id);
    // R18 FIX O8 (ADV-01/ADV-02): a blocked Resize says the card's own plain sentence — a refused save folder is a
    // set-up block ("can't save to …: …"), a missing model names the served one to use (never the key when one works).
    const rn = b.blockKind === 'model' ? nodes.find((x) => x.id === b.id) : undefined;
    if (rn && rn.type === 'image-expand') {
      const f = resizeFailure(rn, { apiKey: apiKey || undefined, served: km.served, worked: km.worked });
      return { ...b, ...(l && l !== b.title ? { title: l } : {}), short: f.short, blocker: f.text, ...(f.kind === 'folder' ? { blockKind: 'setup' as const } : {}) };
    }
    const short = modelShort(b);
    return l && l !== b.title ? { ...b, title: l, ...(short ? { short } : {}) } : short ? { ...b, short } : b;
  };
  const blocked = quote.blocked.map(named);
  const shown = state === 'again' && againQuote ? againQuote : quote;
  // R15 FIX RP-2: blocked with nothing else to run reads plainly ("Nothing can run · 1 blocked", not "0 cards").
  const nothingCanRun = state === 'blocked' && shown.runnable === 0;
  /** R16 GN-3: the one card to point at (line 2 = which card + what to do; click = open it). */
  const pointAt = nothingCanRun && blocked.length === 1 ? blocked[0] : null;

  /** Dialogs close back onto the Run button (A3/A12). */
  const closeDialogs = () => { setAsk(null); setRefused(null); setTimeout(() => runRef.current?.focus(), 0); };
  const runScope = async (scope: readonly string[] | undefined, q: RunQuote, again = false, first = false) => {
    if (q.needsConfirm) { setAsk({ quote: q, only: scope, again, first, openedAt: Date.now() }); return; }
    announce(runStartLine(runTitles(q), q.usd));
    // R18 FIX P-PARENT-1 (breaker M7): the click approves the price it showed — a run that grew since then asks first.
    const r = await runAll(apiKey, { ...(scope ? { only: scope } : {}), ...(again ? { again } : {}), ...(first ? { first } : {}), approvedUsd: q.usd });
    if (r.status === 'needs-confirm') setAsk({ quote: r.quote, only: scope, again, first, openedAt: Date.now(), ...(!r.quote.needsConfirm ? { grewFrom: q.usd } : {}) });
  };
  /** R16 FIX K2: run ONE item of the selected Generate (confirm when the price or a re-pay asks for it). */
  const tryOne = async () => {
    if (off || ask || !tryQuote || !tryId) return;
    await runScope([tryId], tryQuote, false, true);
  };
  /** Titles of the cards a quote runs (for the start announcement). */
  const runTitles = (q: RunQuote) => q.order.flat().filter((id) => q.nodes[id]?.action === 'run' && !q.nodes[id]?.blocker).map((id) => labels.get(id) ?? q.nodes[id].title);
  const run = async () => {
    // The 2nd click of a double-click lands here again while the confirm is open: never re-open / run.
    if (off || ask) return;
    if (state === 'again' && againQuote) { await runScope(selection ? selectedIds : undefined, againQuote, true); return; }
    // R16 GN-3: ONE blocked card and nothing else to run → point at it (one click less than the dialog).
    if (nothingCanRun && blocked.length === 1) { openBlocked(blocked[0]); return; }
    if (blocked.length) {
      const rest = partialRunIds(quote, edges);
      setRefused({ blocked, rest, restUsd: partialRunUsd(quote, rest) });
      return;
    }
    await runScope(selection ? selectedIds : undefined, quote);
  };
  const runOthers = async () => {
    const rest = refused?.rest ?? [];
    setRefused(null);
    if (!rest.length) return;
    const q = quoteRun(nodes, edges, { project, hasKey: !!apiKey, stageOrder, only: rest, modelBlock });
    if (q.blocked.length) { setRefused({ blocked: q.blocked.map(named), rest: [], restUsd: 0 }); return; }
    await runScope(rest, q);
  };
  const confirmed = (e: React.MouseEvent<HTMLButtonElement>) => {
    const a = ask;
    // R14 FIX / R15 D1: only a deliberate press spends (not a double-click's 2nd click, not < 400 ms after opening).
    if (!a || !isDeliberateConfirm(a.openedAt, Date.now(), e.detail)) return;
    setAsk(null);
    // A11Y-01: the dialog unmounts under the focus — give it back to Run (aria-disabled + busy while it runs).
    setTimeout(() => runRef.current?.focus({ preventScroll: true }), 0);
    announce(runStartLine(runTitles(a.quote), a.quote.usd));
    void runAll(apiKey, { ...(a.only ? { only: a.only } : {}), ...(a.again ? { again: true } : {}), ...(a.first ? { first: true } : {}), approvedUsd: a.quote.usd });
  };
  // A12: Tab out of a dialog closes it (Esc no longer reaches it once focus has left).
  const closeOnFocusOut = (e: React.FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) { setAsk(null); setRefused(null); }
  };

  // Run again lists every card it runs (free ones say so); an over-the-limit confirm lists the paid ones.
  const paidLines = ask
    ? ask.quote.order.flat().map((id) => ask.quote.nodes[id]).filter((n): n is QuoteNode => !!n && n.action === 'run' && !n.blocker && (ask.again || (n.paid && n.runs > 0)))
    : [];
  // R16 FIX K1: a run that only re-makes paid pictures (taken off the card, or a failed last run) IS a Run again.
  const repay = state !== 'again' && !nothingCanRun && quote.againCount > 0 && quote.againCount === quote.runnable && quote.againUsd > 0;
  const what = nothingCanRun ? 'Nothing can run' : state === 'again' || repay ? 'Run again' : selection ? `Run selection · ${cards(state === 'nothing' ? selectedCount : shown.runnable)}` : 'Run pipeline';
  // The price never includes blocked cards (they are not sent); what they would cost is in the tooltip.
  const price = shown.usd > 0 ? `≈ ${formatUsd(shown.usd)}` : state === 'again' ? 'free' : '';
  const count = nothingCanRun ? '' : state === 'again' || repay || (!selection && state !== 'nothing') ? cards(shown.runnable) : '';
  // Nothing can run: the blocked count IS the second line (no badge) — the button stays as narrow as the others.
  const upstreamPart = state !== 'again' && upstreamRuns > 0 ? `${upstreamRuns} upstream` : '';
  // M7: "Nothing can run · <card>: …" always names a blocked card (+N more when several are).
  const sub = state === 'nothing' ? 'nothing to run' : pointAt ? blockedLine(pointAt) : nothingCanRun ? `${blockedLine(blocked[0])} · +${blocked.length - 1} more` : [count, upstreamPart, price].filter(Boolean).join(' · ');
  // R16 STR-09: a card that is not ready yet but whose inputs run first says so (it is not blocked).
  const waitLines = Object.values(quote.nodes).filter((n) => n.action === 'run' && n.waitsFor?.length)
    .map((n) => `${labels.get(n.id) ?? n.title} waits for ${n.waitsFor!.join(', ')} (runs first)`).join('; ');
  // R16 FIX K4 (ADV-07): ONE sentence per fix — the tooltip says what line 2 and the card say (shortFix ← blockerShort).
  const blockedNames = blocked.map((b) => `${b.title} — ${shortFix(b) || BLOCK_LABEL[b.blockKind ?? 'setup']}`).join('; ');
  const mainLabel = isRunning ? 'Running…' : anyRunning ? 'A card is running…' : what;
  const ariaLabel = state === 'running' ? mainLabel
    : state === 'nothing' ? `${what} — ${nothing ?? 'Add a card first — nothing to run'}`
      : pointAt ? `${what} — ${blockedLine(pointAt)}. Press to open ${pointAt.title}${quote.blockedUsd > 0 ? ` (≈ ${formatUsd(quote.blockedUsd)} once set up)` : ''}`
      : `${what}${count ? ` · ${count}` : ''}${upstreamPart ? ` (${upstreamRuns} upstream card${upstreamRuns === 1 ? '' : 's'} run${upstreamRuns === 1 ? 's' : ''} first)` : ''}${price && !nothingCanRun ? ` · ${price}` : ''}${blocked.length ? ` · ${blocked.length} blocked: ${blockedNames}` : ''}`
        + (state === 'again' ? ' — everything is up to date; asks before paying again'
          : state === 'confirm' ? (quote.usd > quote.limit ? ' — asks first (over your limit)' : ' — asks first (pays again for cards that already ran)') : '');
  const title = state === 'running' ? `${mainLabel} — Run is off until it finishes` : [
    state === 'again' ? `Everything is up to date. Run ${cards(shown.runnable)} again${shown.usd > 0 ? ` for ≈ ${formatUsd(shown.usd)} (asks first)` : ' (free)'}`
      : nothing ?? (selection
      // R16 FIX K4 (ADV-08): the tooltip counts what the label counts — the cards that RUN, not every picked card.
      ? `Run ${cards(selectedRuns)} of the selection${upstreamRuns ? ` + ${upstreamRuns} upstream card${upstreamRuns === 1 ? '' : 's'} ${upstreamRuns === 1 ? 'it needs' : 'they need'}` : ''}${selectedCount > selectedRuns ? ` (${selectedCount - selectedRuns} selected ${selectedCount - selectedRuns === 1 ? 'card has' : 'cards have'} nothing to run)` : ''}`
      : 'Run the whole pipeline left → right (select cards to run only those)'),
    state === 'again' ? shown.summary : quote.summary,
    quote.needsConfirm ? (quote.usd > quote.limit ? `asks first (over your ${formatUsd(quote.limit)} limit)` : `asks first: ${repayLine(quote)}`) : '',
    blocked.length ? `Blocked (not sent${quote.blockedUsd > 0 ? `, ≈ ${formatUsd(quote.blockedUsd)}` : ''}): ${blockedNames}` : '',
    waitLines,
    pointAt ? `Click to open ${pointAt.title}` : '',
  ].filter(Boolean).join(' · ');
  const refusedTitle = refused && (refused.blocked.every((b) => b.blockKind === 'model')
    ? `Not run: ${refused.blocked.length === 1 ? 'a model is' : `${refused.blocked.length} models are`} not available to your key`
    : `Not run: ${refused.blocked.length} card${refused.blocked.length === 1 ? ' is' : 's are'} blocked`);
  return (
    <div className={rp.wrap}>
      <button
        type="button"
        ref={runRef}
        className={`${styles.tbtn} ${styles.runBtn} ${rp.runTarget} ${rp[STATE_CLASS[shownState]]}`}
        aria-disabled={off || undefined}
        aria-busy={anyRunning || undefined}
        onClick={() => void run()}
        title={title}
        aria-label={ariaLabel}
        aria-describedby={apiKey ? undefined : 'workshop-key-warning'}
        data-run-pipeline
        data-run-target={selection ? 'selection' : 'pipeline'}
        data-run-blocked={blocked.length || undefined}
        data-run-nothing={nothing ? '' : undefined}
        data-run-state={shownState}
        data-run-points-at={pointAt?.id}
        data-run-upstream={upstreamRuns || undefined}
        aria-expanded={ask || refused ? true : undefined}
        data-run-usd={shown.usd.toFixed(4)}
      >
        {anyRunning ? <Loader2 size={14} className={rp.spinner} /> : blocked.length ? <AlertTriangle size={14} /> : state === 'again' ? <RotateCcw size={14} /> : <Play size={14} />}
        <span className={rp.labels}>
          <span className={rp.labelMain}>{mainLabel}</span>
          {!anyRunning && sub && <span className={rp.labelSub}>{sub}</span>}
        </span>
        {!anyRunning && blocked.length > 0 && !nothingCanRun && <span className={rp.badge} data-run-blocked-badge>{blocked.length} blocked</span>}
      </button>
      {tryQuote && !anyRunning && (state === 'ready' || state === 'confirm') && (
        <button
          type="button"
          className={`${styles.tbtn} ${rp.tryFirst}`}
          aria-disabled={ask ? true : undefined}
          onClick={() => void tryOne()}
          data-run-try-first={tryId ?? undefined}
          data-run-usd={tryQuote.usd.toFixed(4)}
          title={`Try 1 first: run only the first picture of ${tryQuote.nodes[tryId!]?.title ?? 'this card'} (≈ ${formatUsd(tryQuote.usd)}). It stays made — the full run then pays only the rest.${tryQuote.needsConfirm ? ' Asks first.' : ''}`}
          aria-label={`Try 1 first · ≈ ${formatUsd(tryQuote.usd)} — runs only the first picture; the full run then pays only the rest${tryQuote.needsConfirm ? ' (asks first)' : ''}`}
        >
          <span className={rp.labels}>
            <span className={rp.labelMain}>Try 1 first</span>
            <span className={rp.labelSub}>≈ {formatUsd(tryQuote.usd)}</span>
          </span>
        </button>
      )}
      {refused && (
        <div className={rp.confirm} role="alertdialog" aria-modal="false" aria-labelledby="run-target-refused" aria-describedby="run-target-refused-note"
          data-run-refused data-roving-skip onBlur={closeOnFocusOut}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') closeDialogs(); }}>
          <div id="run-target-refused" className={rp.title}>{refusedTitle}</div>
          <div id="run-target-refused-note" className={rp.note}>
            Nothing was sent or spent. Fix {refused.blocked.length === 1 ? 'this card' : 'these cards'}, then run again
            {refused.rest.length ? ` — or run the ${refused.rest.length === 1 ? 'card that does' : `${refused.rest.length} cards that do`} not depend on them.` : '.'}
          </div>
          <ul className={rp.list} data-run-refused-list>
            {refused.blocked.map((b) => (
              <li key={b.id} data-run-refused-card={b.id} data-block-kind={b.blockKind}>
                <span className={rp.blockedWhy}>
                  <span>{b.title}</span>
                  <small title={b.blocker}>{shortFix(b)}</small>
                </span>
                <button type="button" className={styles.tbtn} data-run-fix-model={b.blockKind === 'model' ? b.id : undefined} data-run-open={b.id}
                  aria-label={`${b.blockKind === 'model' ? 'Fix model of' : b.blockKind === 'loop' ? 'Show' : 'Set up'} ${b.title}`}
                  onClick={() => { setRefused(null); openBlocked(b); }}>
                  {b.blockKind === 'model' ? 'Fix model' : b.blockKind === 'loop' ? 'Show' : 'Set up'}
                </button>
              </li>
            ))}
          </ul>
          <div className={rp.row}>
            <button type="button" ref={closeRef} className={styles.tbtn} onClick={closeDialogs}>Close</button>
            {refused.rest.length > 0 && (
              <button type="button" className={`${styles.tbtn} ${styles.runBtn}`} data-run-others onClick={() => void runOthers()}>
                Run the other {refused.rest.length} card{refused.rest.length === 1 ? '' : 's'}{refused.restUsd > 0 ? ` · ≈ ${formatUsd(refused.restUsd)}` : ''}
              </button>
            )}
          </div>
        </div>
      )}
      {ask && (
        <div className={rp.confirm} role="alertdialog" aria-modal="false" aria-labelledby="run-pipeline-confirm" aria-describedby="run-pipeline-confirm-note"
          data-run-confirm data-roving-skip onBlur={closeOnFocusOut}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') closeDialogs();
            // Enter never spends: on Spend it does nothing, anywhere else it cancels.
            if (e.key === 'Enter') { e.preventDefault(); if (!(e.target as HTMLElement).closest('[data-run-confirm-yes]')) closeDialogs(); }
          }}>
          <div id="run-pipeline-confirm" className={rp.title}>
            {ask.again
              ? `Run ${cards(ask.quote.runnable)} again? ≈ ${formatUsd(ask.quote.usd)}`
              : `Spend ≈ ${formatUsd(ask.quote.usd)} on ${ask.quote.runs} run${ask.quote.runs === 1 ? '' : 's'}?`}
          </div>
          <div id="run-pipeline-confirm-note" className={rp.note}>
            {ask.again
              ? `${ask.only ? 'These cards are' : 'Everything is'} done and nothing changed. Running again makes new versions and pays again: ${ask.quote.runs} paid run${ask.quote.runs === 1 ? '' : 's'}.`
              : ask.grewFrom !== undefined
              ? `The price grew from ≈ ${formatUsd(ask.grewFrom)} to ≈ ${formatUsd(ask.quote.usd)} since you pressed Run — an input changed. Nothing was sent.`
              : ask.quote.againUsd > 0 && ask.quote.usd <= ask.quote.limit
              ? `${repayLine(ask.quote).replace(/^./, (c) => c.toUpperCase())}.${/taken off the card/.test(repayLine(ask.quote)) ? '' : ' Running makes new versions and pays again.'}`
              : <>{ask.only ? 'The selection' : 'The whole pipeline'} is over your {formatUsd(ask.quote.limit)} limit (the lowest “Ask before spending more than” of your
                Generate cards).{ask.quote.paidSkipped ? ` ${ask.quote.paidSkipped} paid card${ask.quote.paidSkipped === 1 ? ' is' : 's are'} up to date and skipped.` : ''}</>}
          </div>
          <ul className={rp.list} data-run-confirm-list>
            {paidLines.map((n) => (
              <li key={n.id} data-run-confirm-card={n.id}>
                <span>{labels.get(n.id) ?? n.title}</span>
                <span>{confirmLine(n)}</span>
              </li>
            ))}
          </ul>
          <div className={rp.row}>
            <button type="button" ref={cancelRef} className={styles.tbtn} data-run-confirm-no onClick={closeDialogs}>Cancel</button>
            <button type="button" className={`${styles.tbtn} ${styles.runBtn}`} data-run-confirm-yes onClick={confirmed}
              title="Spend: press once (a double-click or a press right after the dialog opens is ignored)">
              Spend ≈ {formatUsd(ask.quote.usd)}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
