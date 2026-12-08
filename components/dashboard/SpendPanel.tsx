/**
 * SpendPanel — home page counter of what each AI model cost: calls, tokens
 * (input / output image / output text + thinking) and USD at list prices.
 * Data: GET /api/usage (the server ledger every model route writes to).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Coins, RefreshCw } from 'lucide-react';
import { formatTokens, formatUsd } from '@/lib/usage/pricing';
import type { SpendRange, SpendSummary } from '@/lib/usage/summary';
import styles from './SpendPanel.module.css';

const RANGES: { id: SpendRange; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 days' },
  { id: 'month', label: 'This month' },
  { id: 'all', label: 'All time' },
];

const OPEN_KEY = 'ars:spend-panel:open';
const RANGE_KEY = 'ars:spend-panel:range';

export function SpendPanel() {
  const [open, setOpen] = useState(true);
  const [range, setRange] = useState<SpendRange>('month');
  const [data, setData] = useState<SpendSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      const o = localStorage.getItem(OPEN_KEY);
      if (o !== null) setOpen(o === '1');
      const r = localStorage.getItem(RANGE_KEY) as SpendRange | null;
      if (r && RANGES.some((x) => x.id === r)) setRange(r);
    } catch { /* private mode */ }
  }, []);

  const load = useCallback(async (r: SpendRange) => {
    setLoading(true);
    try {
      const resp = await fetch(`/api/usage?range=${r}`, { cache: 'no-store' });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json?.error?.message ?? json?.error ?? `HTTP ${resp.status}`);
      setData(json as SpendSummary);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(range);
    const t = setInterval(() => void load(range), 30_000);
    const onFocus = () => void load(range);
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); };
  }, [range, load]);

  const toggle = () => {
    setOpen((v) => {
      try { localStorage.setItem(OPEN_KEY, v ? '0' : '1'); } catch { /* ignore */ }
      return !v;
    });
  };
  const pick = (r: SpendRange) => {
    setRange(r);
    try { localStorage.setItem(RANGE_KEY, r); } catch { /* ignore */ }
  };

  const maxCost = Math.max(0.000001, ...(data?.byModel ?? []).map((m) => m.cost));

  return (
    <section className={styles.panel} aria-label="AI spend per model" data-spend-panel>
      <header className={styles.header}>
        <button className={styles.toggle} onClick={toggle} aria-expanded={open}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <Coins size={14} />
          <span className={styles.title}>AI spend</span>
        </button>
        <span className={styles.total} data-spend-total>{data ? formatUsd(data.cost) : '—'}</span>
        <span className={styles.sub}>
          {data ? `${data.calls} call${data.calls === 1 ? '' : 's'} · ${formatTokens(data.totalTokens)} tokens` : ''}
          {data && data.unpricedCalls > 0 ? ` · ${data.unpricedCalls} unpriced` : ''}
        </span>
        <div className={styles.ranges} role="group" aria-label="Period">
          {RANGES.map((r) => (
            <button key={r.id} className={`${styles.range} ${range === r.id ? styles.rangeOn : ''}`} aria-pressed={range === r.id} onClick={() => pick(r.id)}>
              {r.label}
            </button>
          ))}
        </div>
        <button className={styles.refresh} onClick={() => void load(range)} title="Refresh" aria-label="Refresh spend">
          <RefreshCw size={12} className={loading ? styles.spin : undefined} />
        </button>
      </header>

      {open && (
        <div className={styles.body}>
          {error && <p className={styles.error}>Could not read spend: {error}</p>}
          {data && data.byModel.length === 0 && !error && (
            <p className={styles.empty}>No model calls in this period. Generate, retouch or run a Banana 3 tool and it shows here.</p>
          )}
          {data && data.byModel.length > 0 && (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Model</th>
                  <th className={styles.num}>Calls</th>
                  <th className={styles.num} title="Prompt tokens: text + reference pictures">Input</th>
                  <th className={styles.num} title="Picture output tokens">Out · image</th>
                  <th className={styles.num} title="Text + thinking output tokens">Out · text</th>
                  <th className={styles.num}>Cost</th>
                </tr>
              </thead>
              <tbody>
                {data.byModel.map((m) => (
                  <tr key={m.model} data-spend-model={m.model}>
                    <td>
                      <div className={styles.model}>
                        <b>{m.label}</b>
                        <code>{m.model}</code>
                      </div>
                      <div className={styles.bar}><span style={{ width: `${Math.max(2, (m.cost / maxCost) * 100)}%` }} /></div>
                    </td>
                    <td className={styles.num}>{m.calls}{m.images ? <small> · {m.images} img</small> : null}</td>
                    <td className={styles.num}>{formatTokens(m.input)}</td>
                    <td className={styles.num}>{formatTokens(m.outputImage)}</td>
                    <td className={styles.num}>{formatTokens(m.outputText + m.thoughts)}</td>
                    <td className={styles.num}>
                      <b>{m.unpricedCalls === m.calls ? 'unpriced' : formatUsd(m.cost)}</b>
                      {m.estimatedCalls > 0 && <small title="Some calls had no token report: priced per image"> ~est.</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className={styles.foot}>List prices, Standard tier (Google Gemini API, OpenAI). Tokens as reported by each provider; your invoice is the reference.</p>
        </div>
      )}
    </section>
  );
}

export default SpendPanel;
