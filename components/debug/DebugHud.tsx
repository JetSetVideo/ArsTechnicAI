/**
 * DebugHud — live performance snapshot, bottom-left glass panel.
 * Renders null (no observers, no timers) unless debug mode is on
 * (`?debug=1` or localStorage['ars-debug']='1'). Collapsible; agents read the
 * same data as JSON via window.__ars.debug.snapshot().
 */

import { useEffect, useState } from 'react';
import { installDebug, type DebugSnapshot } from '@/lib/telemetry/debug';
import styles from './DebugHud.module.css';

const fmt = (n: number | undefined, unit = 'ms') => (n === undefined ? '—' : `${n}${unit}`);

export function DebugHud() {
  const [snap, setSnap] = useState<DebugSnapshot | null>(null);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    // Decided after mount so SSR and first client render match (both null).
    const api = installDebug();
    if (!api) return;
    setSnap(api.snapshot());
    const h = window.setInterval(() => setSnap(api.snapshot()), 1000);
    return () => window.clearInterval(h);
  }, []);

  if (!snap) return null;

  const rows: [string, string, boolean?][] = [
    ['LCP', fmt(snap.paint.lcpMs), (snap.paint.lcpMs ?? 0) > 2500],
    ['CLS', String(snap.cls), snap.cls > 0.1],
    ['INP~', fmt(snap.inp.worstMs), snap.inp.worstMs > 200],
    ['Long tasks', `${snap.longTasks.count} · ${snap.longTasks.totalMs}ms`, snap.longTasks.summary.max > 200],
    ['Heap', snap.heap ? `${snap.heap.usedMB} / ${snap.heap.limitMB} MB` : 'n/a'],
    ['DOM', String(snap.dom.nodes), snap.dom.nodes > 3000],
  ];
  const stats = (snap.w5h?.stats ?? {}) as { tracked?: number; queued?: number; failures?: number };
  const topRenders = Object.entries(snap.renders).sort((a, b) => b[1] - a[1]).slice(0, 4);

  return (
    <aside className={styles.hud} data-surface="debug-hud" data-canvas-overlay aria-label="Debug performance panel">
      <button type="button" className={styles.head} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={styles.dot} aria-hidden /> debug · {snap.route}
      </button>
      {open && (
        <dl className={styles.grid}>
          {rows.map(([k, v, bad]) => (
            <div key={k} className={styles.row}>
              <dt>{k}</dt>
              <dd className={bad ? styles.bad : undefined}>{v}</dd>
            </div>
          ))}
          <div className={styles.row}>
            <dt>W5H</dt>
            <dd className={stats.failures ? styles.bad : undefined}>
              {stats.tracked ?? 0} ev · q{stats.queued ?? 0}{stats.failures ? ` · ✕${stats.failures}` : ''}
            </dd>
          </div>
          {topRenders.length > 0 && (
            <div className={styles.row}>
              <dt>Renders</dt>
              <dd>{topRenders.map(([n, c]) => `${n}:${c}`).join(' ')}</dd>
            </div>
          )}
        </dl>
      )}
    </aside>
  );
}

export default DebugHud;
