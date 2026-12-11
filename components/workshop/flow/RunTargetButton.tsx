// W10 FIX safety + R12 R2 + R12 FIX — the toolbar's ONE Run button for the run target: the selected cards (+ their
// unmet upstream, per quoteRun) or, with no selection, the whole pipeline.
//
// It prices the run first (lib/pipeline/runQuote.ts), shows it on the button, asks ONCE above the project limit (the
// lowest Generate "Ask before spending more than", $1 by default), skips cards that are done and unchanged, and is
// off while anything runs. R12 FIX:
//   • Nothing to run → the button is disabled with the reason in its tooltip (NB-02/NB-03/PWR-6/SF-10).
//   • Blocked cards (model out of reach, set up first, caught in a loop of wires) are never sent: the button refuses
//     with a dialog that names each card + why, and offers "Run the other N cards · ≈ $x" (LK2/LK3/PWR-1).
//   • The label has a fixed width: count + price sit on a compact second line, so the toolbar never reflows (SF-8).
//   • The refusal dialog is described, closes on focus-out and gives focus back to Run (A12); badge contrast ≥ 4.5 (A14).
// The confirm opens on Cancel; Enter never spends.
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, Loader2, Play } from 'lucide-react';
import type { PipelineNode, PipelineStageId } from '@/types/pipeline';
import { STAGES } from '@/lib/pipeline/catalog';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import {
  nothingToRunReason, partialRunIds, partialRunUsd, quoteKey, quoteRun, type QuoteNode, type RunQuote,
} from '@/lib/pipeline/runQuote';
import { modelBlocked, modelFailuresVersion, requestModelFix, subscribeModelFailures } from '@/lib/pipeline/runState';
import { formatUsd } from '@/lib/usage/pricing';
import styles from '../WorkshopFlow.module.css';
import rp from './RunPipeline.module.css';

const stageOrder = (n: { stage: PipelineStageId }) => STAGES[n.stage]?.order ?? 0;

const BLOCK_LABEL: Record<NonNullable<QuoteNode['blockKind']>, string> = {
  model: 'model unavailable', setup: 'set up first', loop: 'loop of wires',
};

/** Card → inspector (on its model field for a model block). */
function openBlocked(b: QuoteNode) {
  const store = usePipelineStore.getState();
  store.select(b.id);
  store.openInspectorTab(b.id, 'params');
  if (b.blockKind === 'model') requestModelFix(b.id);
}

/** What the refusal dialog shows: the blocked cards and the run that is still possible without them. */
interface Refusal { blocked: QuoteNode[]; rest: string[]; restUsd: number }
/** What the over-the-limit confirm is for: the quote and the scope it covers. */
interface Ask { quote: RunQuote; only?: readonly string[] }

export function RunTargetButton({ apiKey, nodeCount, selectedIds }: { apiKey: string; nodeCount: number; selectedIds: readonly string[] }) {
  const isRunning = usePipelineStore((s) => s.isRunning);
  const anyRunning = usePipelineStore((s) => s.isRunning || s.runningNodeIds.length > 0);
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const project = useUserStore((s) => s.currentProject?.name);
  const failures = useSyncExternalStore(subscribeModelFailures, modelFailuresVersion, modelFailuresVersion);
  const key = useMemo(() => quoteKey(nodes, edges), [nodes, edges]);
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
  const [ask, setAsk] = useState<Ask | null>(null);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const runRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (ask) cancelRef.current?.focus(); }, [ask]);
  useEffect(() => { if (refused) closeRef.current?.focus(); }, [refused]);
  useEffect(() => { if (anyRunning) { setAsk(null); setRefused(null); } }, [anyRunning]);

  const selection = quote.target !== null;
  const selectedCount = selection ? selectedIds.filter((id) => quote.nodes[id]).length : 0;
  const upstreamCount = selection ? quote.target!.length - selectedCount : 0;
  const nothing = nothingToRunReason(quote, nodes, selectedIds);
  const off = nodeCount === 0 || anyRunning || !!nothing;
  const blocked = quote.blocked;
  const modelBlockedCount = blocked.filter((b) => b.blockKind === 'model').length;

  /** Dialogs close back onto the Run button (A3/A12). */
  const closeDialogs = () => { setAsk(null); setRefused(null); setTimeout(() => runRef.current?.focus(), 0); };
  const runScope = async (scope: readonly string[] | undefined, q: RunQuote) => {
    if (q.needsConfirm) { setAsk({ quote: q, only: scope }); return; }
    const r = await usePipelineStore.getState().runAll(apiKey, scope ? { only: scope } : {});
    if (r.status === 'needs-confirm') setAsk({ quote: r.quote, only: scope });
  };
  const run = async () => {
    if (off) return;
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
    if (q.blocked.length) { setRefused({ blocked: q.blocked, rest: [], restUsd: 0 }); return; }
    await runScope(rest, q);
  };
  const confirmed = () => {
    const a = ask;
    setAsk(null);
    if (a) void usePipelineStore.getState().runAll(apiKey, { ...(a.only ? { only: a.only } : {}), approvedUsd: a.quote.usd });
  };
  // A12: Tab out of a dialog closes it (Esc no longer reaches it once focus has left).
  const closeOnFocusOut = (e: React.FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) { setAsk(null); setRefused(null); }
  };

  const paidLines = ask ? Object.values(ask.quote.nodes).filter((n) => n.action === 'run' && !n.blocker && n.paid && n.runs > 0) : [];
  const what = selection ? `Run selection · ${selectedCount} card${selectedCount === 1 ? '' : 's'}` : 'Run pipeline';
  // The price never includes blocked cards (they are not sent); what they would cost is in the tooltip.
  const sub = quote.usd > 0 ? `≈ ${formatUsd(quote.usd)}` : '';
  const title = [
    nothing ?? (selection
      ? `Run the ${selectedCount} selected card${selectedCount === 1 ? '' : 's'}${upstreamCount ? ` + ${upstreamCount} upstream card${upstreamCount === 1 ? '' : 's'} they need` : ''}`
      : 'Run the whole pipeline left → right (select cards to run only those)'),
    quote.summary,
    quote.needsConfirm ? `asks first (over your ${formatUsd(quote.limit)} limit)` : '',
    blocked.length ? `Blocked (not sent${quote.blockedUsd > 0 ? `, ≈ ${formatUsd(quote.blockedUsd)}` : ''}): ${blocked.map((b) => `${b.title} (${BLOCK_LABEL[b.blockKind ?? 'setup']})`).join(', ')}` : '',
  ].filter(Boolean).join(' · ');
  const refusedTitle = refused && (refused.blocked.every((b) => b.blockKind === 'model')
    ? `Not run: ${refused.blocked.length === 1 ? 'a model is' : `${refused.blocked.length} models are`} not available to your key`
    : `Not run: ${refused.blocked.length} card${refused.blocked.length === 1 ? ' is' : 's are'} blocked`);
  return (
    <div className={rp.wrap}>
      <button
        type="button"
        ref={runRef}
        className={`${styles.tbtn} ${styles.runBtn} ${rp.runTarget} ${modelBlockedCount ? rp.blocked : ''} ${nothing && !anyRunning ? rp.idle : ''}`}
        disabled={nodeCount === 0 || anyRunning}
        aria-disabled={off || undefined}
        aria-busy={anyRunning || undefined}
        onClick={() => void run()}
        title={title}
        aria-label={`${isRunning ? 'Running…' : anyRunning ? 'A card is running…' : what}${sub ? ` · ${sub}` : ''}${blocked.length ? ` · ${blocked.length} blocked` : ''}${nothing ? ` — ${nothing}` : ''}`}
        aria-describedby={apiKey ? undefined : 'workshop-key-warning'}
        data-run-pipeline
        data-run-target={selection ? 'selection' : 'pipeline'}
        data-run-blocked={blocked.length || undefined}
        data-run-nothing={nothing ? '' : undefined}
        data-run-usd={quote.usd.toFixed(4)}
      >
        {anyRunning ? <Loader2 size={14} className={styles.spin} /> : modelBlockedCount ? <AlertTriangle size={14} /> : <Play size={14} />}
        <span className={rp.labels}>
          <span className={rp.labelMain}>{isRunning ? 'Running…' : anyRunning ? 'A card is running…' : what}</span>
          {!anyRunning && (sub || blocked.length > 0) && (
            <span className={rp.labelSub}>
              {sub}
              {blocked.length > 0 && <span className={rp.badge}>{blocked.length} blocked</span>}
            </span>
          )}
        </span>
      </button>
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
                  <small>{b.blocker}</small>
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
            Spend ≈ {formatUsd(ask.quote.usd)} on {ask.quote.runs} run{ask.quote.runs === 1 ? '' : 's'}?
          </div>
          <div id="run-pipeline-confirm-note" className={rp.note}>
            {ask.only ? 'The selection' : 'The whole pipeline'} is over your {formatUsd(ask.quote.limit)} limit (the lowest “Ask before spending more than” of your
            Generate cards).{ask.quote.paidSkipped ? ` ${ask.quote.paidSkipped} paid card${ask.quote.paidSkipped === 1 ? ' is' : 's are'} up to date and skipped.` : ''}
          </div>
          <ul className={rp.list} data-run-confirm-list>
            {paidLines.map((n) => (
              <li key={n.id}><span>{n.title}</span><span>{n.runs} run{n.runs === 1 ? '' : 's'} · ≈ {formatUsd(n.usd)}{n.resuming ? ' (rest of a batch)' : ''}</span></li>
            ))}
          </ul>
          <div className={rp.row}>
            <button type="button" ref={cancelRef} className={styles.tbtn} data-run-confirm-no onClick={closeDialogs}>Cancel</button>
            <button type="button" className={`${styles.tbtn} ${styles.runBtn}`} data-run-confirm-yes onClick={confirmed}>
              Spend ≈ {formatUsd(ask.quote.usd)}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
