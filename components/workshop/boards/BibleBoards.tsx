// R14 lane SHEET+STYLE — the Character Bible's boards section (SPEC §4, CB-08/CB-10). Mounted by BIBLE-PANEL inside
// the bible inspector after Style lock (`<BibleBoards nodeId />`, keep the name + props).
// Each board = one click, priced before spending; several boards = ONE quote and ONE confirm above the user's limit
// (boardLimit = the project limit Run all uses). R14 FIX (BRK-07): the batch itself runs in boardRuns.ts, keyed by the
// Character, so closing/reopening the inspector shows its progress + Stop and can never start it twice. Results land
// in the bible as references (`board` id, axis tags, hero key) through ONE `addRefsToBible` per board (own history
// label). Boards made from an earlier hero master show as stale. Plans/prices/gate: lib/pipeline/bibleBoards.ts.
// R19 FIX SPEND (Q1, BRK-01): board buttons are "Run this board" — the toolbar's way (runThisBoard): a made board reads
// "Run again" and ALWAYS asks ("already made — paid again"), above the limit asks, and the confirm is the toolbar's.
// Nothing here spends by itself any more; while another tab runs this project the buttons are off (Q2).
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { bibleOf, LIGHT_SETUPS, EXPRESSIONS, type CharacterBible } from '@/lib/bible';
import {
  DEFAULT_EXPRESSIONS, DEFAULT_LIGHT_SETUPS, boardLimit, formatBoardUsd, planBoards, quoteBoards,
  type BoardId, type BoardOptions, type BoardPlan,
} from '@/lib/pipeline/bibleBoards';
import { elsewhereLine, otherTabRun, RUNNING_ELSEWHERE, subscribeTabLock, tabLockVersion } from '@/lib/pipeline/tabLock';
import { approveHero } from '../bible/bibleWrites';
import { stopBoardRun, useBoardRuns } from './boardRuns';
import { runThisBoard } from '../flow/RunTargetButton';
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
  const stopBtnRef = useRef<HTMLButtonElement>(null);
  const anyRunning = usePipelineStore((s) => s.isRunning || s.runningNodeIds.length > 0);
  const pid = usePipelineStore((s) => s.currentProjectId);
  useSyncExternalStore(subscribeTabLock, tabLockVersion, tabLockVersion);
  const elsewhere = otherTabRun(pid);

  const bible = node ? bibleOf(node) : undefined;
  const limit = boardLimit(nodes);
  const plans = useMemo(() => planBoards(nodeId, { nodes, edges }, opts), [nodeId, nodes, edges, opts]);
  const byId = (ids: BoardId[]) => plans.filter((p) => ids.includes(p.id));
  const batch = quoteBoards(byId(picked), limit);
  const staleIds = plans.filter((p) => p.stale && !p.blocker).map((p) => p.id);
  /** Why every board button is off right now (another tab runs, a run is on), else ''. */
  const offWhy = elsewhere ? elsewhereLine(elsewhere) : running ? 'These boards are running — Stop is below' : anyRunning ? 'A card is running — Run is off until it finishes' : '';

  /** The toolbar's way: Run again / over the limit open the toolbar's confirm; nothing is sent from here. */
  const start = async (ids: BoardId[]) => {
    if (offWhy || !ids.length) return;
    const run = runThisBoard(nodeId, ids, opts);
    // A batch that started shows Stop: focus it (a confirm keeps focus on its Cancel).
    setTimeout(() => stopBtnRef.current?.focus(), 50);
    await run;
  };
  // Boards a finished batch made leave the batch selection.
  useEffect(() => {
    if (running || !/^Added /.test(status)) return;
    setPicked((l) => l.filter((id) => !(bible?.refs ?? []).some((r) => r.board === id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a batch finishes
  }, [status, running]);

  if (!node || !bible) return <section data-bible-boards={nodeId} hidden />;
  return (
    <section className={styles.section} data-bible-boards={nodeId} aria-labelledby={`boards-${nodeId}`}>
      <h4 id={`boards-${nodeId}`} className={styles.title}>
        Boards{staleIds.length > 0 && <span className={styles.badge}>{plural(staleIds.length, 'stale board')}</span>}
      </h4>
      <p className={styles.hint}>Each board changes one thing from the hero master and adds its pictures to the references, tagged. Prices are estimates; a board already made asks before it pays again (the toolbar's confirm).</p>
      <ol className={styles.list}>
        {plans.map((p) => {
          const st = statusOf(p);
          const blocked = !!p.blocker;
          const one = quoteBoards([p], limit);
          const runLabel = offWhy ? `Run ${p.title} board — ${offWhy}`
            : blocked ? `${p.title}: ${p.blocker}`
            : p.made ? `Run ${p.title} board again · ${plural(p.runs, 'picture')} · ≈ ${formatBoardUsd(p.usd)} — already made, so it asks before paying again (toolbar confirm)`
            : `Run ${p.title} board · ${plural(p.runs, 'picture')} · ≈ ${formatBoardUsd(p.usd)}${one.needsConfirm ? ' — over your limit, asks first (toolbar confirm)' : ''}`;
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
                  <button type="button" className={styles.run} aria-disabled={blocked || !!offWhy} aria-label={runLabel} title={runLabel} data-board-run={p.id}
                    data-board-run-state={offWhy ? (elsewhere ? 'elsewhere' : 'busy') : blocked ? 'blocked' : p.made ? 'again' : one.needsConfirm ? 'confirm' : 'ready'}
                    onClick={(e) => { e.stopPropagation(); if (!blocked && e.detail < 2) void start([p.id]); }}>
                    {/* Short on the button (the board name keeps its room); the tooltip / label say it asks first. */}
                    {elsewhere ? RUNNING_ELSEWHERE : p.made ? 'Run again' : 'Run this board'}{!elsewhere && p.runs ? ` · ${formatBoardUsd(p.usd)}` : ''}{!elsewhere && !blocked && !p.made && one.needsConfirm ? ' · asks' : ''}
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
          <button type="button" className={styles.primary} aria-disabled={!batch.runs || !!offWhy} data-board-run-batch
            data-board-run-state={offWhy ? (elsewhere ? 'elsewhere' : 'busy') : !batch.runs ? 'nothing' : batch.againUsd > 0 ? 'again' : batch.needsConfirm ? 'confirm' : 'ready'}
            onClick={(e) => { if (e.detail < 2) void start(picked); }}
            title={offWhy || (batch.runs ? `Run ${batch.summary}${batch.needsConfirm ? (batch.againUsd > 0 ? ' — some are already made, so it asks before paying again' : ' — over your limit, asks first') : ''}` : 'Tick the boards to run together')}>
            {elsewhere ? RUNNING_ELSEWHERE : batch.runs ? `Run ${batch.summary}${batch.needsConfirm ? ' · asks first' : ''}` : 'Run selected boards'}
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
