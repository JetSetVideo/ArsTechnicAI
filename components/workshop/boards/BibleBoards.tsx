// R14 lane SHEET+STYLE — the Character Bible's boards section (SPEC §4, CB-08/CB-10). Mounted by BIBLE-PANEL inside
// the bible inspector after Style lock (`<BibleBoards nodeId />`, keep the name + props).
// Each board = one click, priced before spending; several boards = ONE quote and ONE confirm above the user's limit
// (boardLimit = the project limit Run all uses). R14 FIX (BRK-07): the batch itself runs in boardRuns.ts, keyed by the
// Character, so closing/reopening the inspector shows its progress + Stop and can never start it twice. Results land
// in the bible as references (`board` id, axis tags, hero key) through ONE `addRefsToBible` per board (own history
// label). Boards made from an earlier hero master show as stale. Plans/prices/gate: lib/pipeline/bibleBoards.ts.
import React, { useMemo, useRef, useState } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { bibleOf, LIGHT_SETUPS, EXPRESSIONS, type CharacterBible } from '@/lib/bible';
import {
  DEFAULT_EXPRESSIONS, DEFAULT_LIGHT_SETUPS, boardLimit, formatBoardUsd, planBoards, quoteBoards,
  type BoardId, type BoardOptions, type BoardPlan, type BoardQuote,
} from '@/lib/pipeline/bibleBoards';
import { isDeliberateConfirm } from '@/lib/pipeline/runQuote';
import { approveHero } from '../bible/bibleWrites';
import { startBoardRun, stopBoardRun, useBoardRuns } from './boardRuns';
import { CanvasLineup } from '../lineup/CanvasLineup';
import styles from './Boards.module.css';

export interface BibleBoardsProps { nodeId: string }

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const toggle = <T,>(list: readonly T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function Chip({ on, label, onClick, hint }: { on: boolean; label: string; onClick: () => void; hint?: string }) {
  return <button type="button" className={styles.chip} aria-pressed={on} title={hint} onClick={onClick}>{label}</button>;
}

/** Per-board options: views, expressions, light set-ups × looks × ages. */
function BoardOptionsRow({ plan, bible, opts, setOpts }: { plan: BoardPlan; bible: CharacterBible; opts: BoardOptions; setOpts: (o: BoardOptions) => void }) {
  if (plan.id === 'turnaround') {
    return (
      <div className={styles.chips} role="group" aria-label="Turnaround views">
        {([5, 8] as const).map((n) => <Chip key={n} on={(opts.turnaroundViews ?? 5) === n} label={`${n} views`} onClick={() => setOpts({ ...opts, turnaroundViews: n })} />)}
      </div>
    );
  }
  if (plan.id === 'expressions') {
    const list = opts.expressions ?? DEFAULT_EXPRESSIONS;
    return (
      <div className={styles.chips} role="group" aria-label="Expressions (pick up to 3)">
        {EXPRESSIONS.map((e) => (
          <Chip key={e} on={list.includes(e)} label={e} hint={list.length >= 3 && !list.includes(e) ? 'Up to 3 expressions — remove one first' : undefined}
            onClick={() => { if (list.includes(e) || list.length < 3) setOpts({ ...opts, expressions: toggle(list, e) }); }} />
        ))}
      </div>
    );
  }
  if (plan.id === 'lighting') {
    const setups = opts.lightSetups ?? DEFAULT_LIGHT_SETUPS;
    const looks = opts.lightLooks ?? [];
    const ages = opts.lightAges ?? [];
    return (
      <>
        <span className={styles.optLabel}>Light set-ups</span>
        <div className={styles.chips} role="group" aria-label="Light set-ups">
          {LIGHT_SETUPS.map((s) => <Chip key={s.id} on={setups.includes(s.id)} label={s.label} onClick={() => setOpts({ ...opts, lightSetups: toggle(setups, s.id) })} />)}
        </div>
        {bible.looks.length > 1 && (
          <>
            <span className={styles.optLabel}>Looks (none = default look)</span>
            <div className={styles.chips} role="group" aria-label="Looks in the lighting matrix">
              {bible.looks.map((l) => <Chip key={l.id} on={looks.includes(l.id)} label={l.name} onClick={() => setOpts({ ...opts, lightLooks: toggle(looks, l.id) })} />)}
            </div>
          </>
        )}
        {bible.ageStages.length > 0 && (
          <>
            <span className={styles.optLabel}>Ages (none = the character&apos;s age)</span>
            <div className={styles.chips} role="group" aria-label="Ages in the lighting matrix">
              {bible.ageStages.map((a) => <Chip key={a.id} on={ages.includes(a.years)} label={`${a.years}`} onClick={() => setOpts({ ...opts, lightAges: toggle(ages, a.years) })} />)}
            </div>
          </>
        )}
      </>
    );
  }
  return null;
}

/** Hero board: its pictures with \"Approve\" (1 of 4 becomes the hero master; boards 2-9 then use it first). */
function HeroPicks({ nodeId, bible }: { nodeId: string; bible: CharacterBible }) {
  const picks = bible.refs.filter((r) => r.board === 'hero');
  if (!picks.length) return null;
  return (
    <div className={styles.thumbs}>
      {picks.map((r, i) => {
        const hero = bible.heroRefId === r.id;
        return (
          <div key={r.id} className={`${styles.thumb} ${hero ? styles.thumbHero : ''}`} data-board-pick={r.id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={r.url} alt={`Hero candidate ${i + 1}`} />
            <button type="button" className={styles.thumbBtn} aria-pressed={hero} data-board-approve={r.id}
              aria-label={hero ? `Candidate ${i + 1} is the hero master` : `Approve candidate ${i + 1} as the hero master`}
              title={hero ? 'Hero master' : 'Approve as hero master'}
              onClick={() => { if (!hero) approveHero(nodeId, r.id); }}>{hero ? '★ Hero' : 'Approve'}</button>
          </div>
        );
      })}
    </div>
  );
}

function statusOf(plan: BoardPlan): { cls: string; text: string } {
  if (!plan.made) return { cls: styles.statusNone, text: 'Not made' };
  if (plan.stale) return { cls: styles.statusStale, text: `Stale — ${plan.staleCount} of ${plan.made} made from an earlier hero master` };
  return { cls: styles.status, text: `${plural(plan.made, 'picture')} in the bible` };
}

export function BibleBoards({ nodeId }: BibleBoardsProps) {
  const node = usePipelineStore((s) => s.nodes.find((n) => n.id === nodeId));
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const running = useBoardRuns((s) => s.runs[nodeId]);
  const lastError = useBoardRuns((s) => s.errors[nodeId] ?? '');
  const status = useBoardRuns((s) => s.status[nodeId] ?? '');
  const [opts, setOpts] = useState<BoardOptions>({});
  const [picked, setPicked] = useState<BoardId[]>([]);
  const [confirm, setConfirm] = useState<{ ids: BoardId[]; quote: BoardQuote; at: number } | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const stopBtnRef = useRef<HTMLButtonElement>(null);
  /** The button that opened the confirm / started the run: focus goes back there (A11Y-01). */
  const openerRef = useRef<HTMLElement | null>(null);

  const bible = node ? bibleOf(node) : undefined;
  const limit = boardLimit(nodes);
  const plans = useMemo(() => planBoards(nodeId, { nodes, edges }, opts), [nodeId, nodes, edges, opts]);
  const byId = (ids: BoardId[]) => plans.filter((p) => ids.includes(p.id));
  const batch = quoteBoards(byId(picked), limit);
  const staleIds = plans.filter((p) => p.stale && !p.blocker).map((p) => p.id);

  const refocusOpener = () => setTimeout(() => {
    const el = openerRef.current;
    if (el?.isConnected) el.focus(); else document.querySelector<HTMLElement>(`[data-bible-boards="${nodeId}"] [data-board-run-batch]`)?.focus();
  }, 0);

  const closeConfirm = () => { setConfirm(null); refocusOpener(); };

  const go = async (ids: BoardId[], approvedUsd?: number) => {
    setConfirm(null);
    // The batch runs outside this panel (boardRuns.ts), re-planned from the store at click time; the approval
    // covers that exact price ±5 % and the runner checks it before any call.
    const run = startBoardRun(nodeId, ids, opts, approvedUsd);
    setTimeout(() => stopBtnRef.current?.focus(), 0);
    const out = await run;
    if (out?.added) setPicked((p) => p.filter((id) => !(id in out.perBoard)));
    refocusOpener();
  };

  const start = (ids: BoardId[], opener: HTMLElement) => {
    if (running) return;
    const q = quoteBoards(byId(ids), limit);
    if (!q.runs) return;
    openerRef.current = opener;
    if (q.needsConfirm) { setConfirm({ ids, quote: q, at: Date.now() }); setTimeout(() => confirmRef.current?.focus(), 0); return; }
    void go(ids);
  };

  if (!node || !bible) return <section data-bible-boards={nodeId} hidden />;
  return (
    <section className={styles.section} data-bible-boards={nodeId} aria-labelledby={`boards-${nodeId}`}>
      <h4 id={`boards-${nodeId}`} className={styles.title}>
        Boards{staleIds.length > 0 && <span className={styles.badge}>{plural(staleIds.length, 'stale board')}</span>}
      </h4>
      <p className={styles.hint}>Each board changes one thing from the hero master and adds its pictures to the references, tagged. Prices are estimates; nothing is sent until you press Run.</p>
      <ol className={styles.list}>
        {plans.map((p) => {
          const st = statusOf(p);
          const blocked = !!p.blocker;
          const runLabel = blocked ? `${p.title}: ${p.blocker}` : `Run ${p.title} board · ${plural(p.runs, 'picture')} · ≈ ${formatBoardUsd(p.usd)}`;
          return (
            <li key={p.id} className={styles.board} data-bible-board data-board={p.id} data-stale={p.stale ? '1' : '0'}
              data-usd={p.usd.toFixed(4)} data-runs={p.runs} data-blocked={blocked ? '1' : '0'}>
              <span className={styles.check}>
                <input type="checkbox" checked={picked.includes(p.id)} aria-disabled={blocked} aria-label={`Include ${p.title} in the batch`} title={blocked ? p.blocker : undefined}
                  onChange={() => { if (!blocked) setPicked((l) => toggle(l, p.id)); }} />
              </span>
              <div className={styles.body}>
                <div className={styles.head}>
                  <span className={styles.boardName}>{p.n} · {p.title}</span>
                  <button type="button" className={styles.run} aria-disabled={blocked || !!running} aria-label={runLabel} title={runLabel} data-board-run={p.id}
                    onClick={(e) => { if (!blocked) start([p.id], e.currentTarget); }}>
                    {p.made ? 'Re-run' : 'Run'}{p.runs ? ` · ${formatBoardUsd(p.usd)}` : ''}
                  </button>
                </div>
                <span className={styles.axis}>{p.axis}{p.runs ? ` · ${plural(p.runs, 'picture')}` : ''}</span>
                <span className={st.cls} data-board-status>{st.text}</span>
                {blocked && <p className={styles.warn}>{p.blocker}</p>}
                <BoardOptionsRow plan={p} bible={bible} opts={opts} setOpts={setOpts} />
                {p.id === 'hero' && <HeroPicks nodeId={nodeId} bible={bible} />}
                {/* R14 (STUDIO P1, CB-07): the free lineup picture of every Character on the canvas. */}
                {p.id === 'lineup' && <CanvasLineup />}
              </div>
            </li>
          );
        })}
      </ol>

      {confirm && (
        <div className={styles.confirm} role="alertdialog" aria-labelledby={`boards-confirm-${nodeId}`} data-board-confirm
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); closeConfirm(); } }}>
          <p id={`boards-confirm-${nodeId}`} className={styles.confirmText}>
            {confirm.quote.summary} — above your {formatBoardUsd(confirm.quote.limit)} limit. Run it?
          </p>
          <div className={styles.foot}>
            <button ref={confirmRef} type="button" className={styles.primary} data-board-confirm-run
              onClick={(e) => { if (confirm && isDeliberateConfirm(confirm.at, Date.now(), e.detail)) void go(confirm.ids, confirm.quote.usd); }}>Run · ≈ {formatBoardUsd(confirm.quote.usd)}</button>
            <button type="button" className={styles.btn} onClick={closeConfirm} title="Cancel (Esc)">Cancel</button>
          </div>
        </div>
      )}

      {/* A11Y-07: start / finish only (never per picture); Stop sits outside the live region. */}
      <span className={styles.srOnly} role="status" data-board-status-live>{status}</span>
      {running ? (
        <div className={styles.progress} data-board-progress={`${running.done}/${running.total}`}>
          <span>{running.done} of {running.total} · {running.label}</span>
          <span className={styles.bar} aria-hidden="true"><span className={styles.barFill} style={{ width: `${running.total ? (running.done / running.total) * 100 : 0}%` }} /></span>
          <button ref={stopBtnRef} type="button" className={styles.btn} data-board-stop onClick={() => stopBoardRun(nodeId)} title="Stop after the current picture">Stop</button>
        </div>
      ) : (
        <div className={styles.foot}>
          <button type="button" className={styles.primary} aria-disabled={!batch.runs} data-board-run-batch
            onClick={(e) => start(picked, e.currentTarget)} title={batch.runs ? `Run ${batch.summary}` : 'Tick the boards to run together'}>
            {batch.runs ? `Run ${batch.summary}` : 'Run selected boards'}
          </button>
          {staleIds.length > 0 && (
            <button type="button" className={styles.btn} data-board-select-stale onClick={() => setPicked(staleIds)}>
              Select stale boards ({staleIds.length})
            </button>
          )}
        </div>
      )}
      {batch.blocked.length > 0 && <p className={styles.hint}>Not run: {batch.blocked.map((b) => b.id).join(', ')} (set up first).</p>}
      {lastError && <p className={styles.error} role="alert">{lastError}</p>}
    </section>
  );
}
