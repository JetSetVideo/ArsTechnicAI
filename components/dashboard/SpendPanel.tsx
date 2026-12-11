/**
 * SpendPanel — what each AI model cost: calls, tokens (input / output image / output text + thinking) and USD at
 * list prices, coloured by model family (Google, Anthropic, OpenAI, xAI, DeepSeek, Qwen, Nous, open source…).
 * Lives in Settings › AI Models and Settings › Usage. Data: GET /api/usage (the server ledger every model route writes).
 * Interactive: hover a bar for the breakdown, click a family chip to hide/show it, click a model row to focus it.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Coins, RefreshCw } from 'lucide-react';
import { formatTokens, formatUsd } from '@/lib/usage/pricing';
import type { ModelSpend, SpendRange, SpendSummary } from '@/lib/usage/summary';
import { FAMILY_ORDER, MODEL_FAMILIES, familyOf, shadeFor, type ModelFamily } from '@/lib/usage/providers';
import styles from './SpendPanel.module.css';

const RANGES: { id: SpendRange; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
  { id: 'month', label: 'This month' },
  { id: 'all', label: 'All time' },
];
const RANGE_KEY = 'ars:spend-panel:range';

interface ModelRow extends ModelSpend { family: ModelFamily; color: string }

/** Colour every model: its family colour, shaded by rank inside the family. */
function colourModels(byModel: ModelSpend[]): ModelRow[] {
  const seen: Partial<Record<ModelFamily, number>> = {};
  return byModel.map((m) => {
    const family = familyOf(m.model, m.provider);
    const i = seen[family] ?? 0; seen[family] = i + 1;
    return { ...m, family, color: shadeFor(family, i) };
  });
}

/** 1-2-5 step above `max` for the y axis. */
function niceMax(max: number): number {
  if (max <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(max)));
  for (const k of [1, 2, 2.5, 5, 10]) if (k * p >= max) return k * p;
  return 10 * p;
}

export function SpendPanel({ compact = false }: { compact?: boolean }) {
  const [range, setRange] = useState<SpendRange>('month');
  const [data, setData] = useState<SpendSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [hidden, setHidden] = useState<Set<ModelFamily>>(new Set());
  const [focus, setFocus] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const [chartW, setChartW] = useState(640);

  useEffect(() => {
    try {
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

  useEffect(() => {
    const el = chartRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setChartW(Math.max(280, el.clientWidth)));
    ro.observe(el); return () => ro.disconnect();
  }, [data]);

  const pick = (r: SpendRange) => {
    setRange(r); setHover(null);
    try { localStorage.setItem(RANGE_KEY, r); } catch { /* ignore */ }
  };

  const models = useMemo(() => colourModels(data?.byModel ?? []), [data]);
  const familyOfModel = useMemo(() => Object.fromEntries(models.map((m) => [m.model, m.family])), [models]);
  const shown = (model: string) => !hidden.has(familyOfModel[model] ?? 'other') && (!focus || focus === model);

  const families = useMemo(() => {
    const out = new Map<ModelFamily, { cost: number; calls: number }>();
    for (const m of models) {
      const f = out.get(m.family) ?? { cost: 0, calls: 0 };
      f.cost += m.cost; f.calls += m.calls; out.set(m.family, f);
    }
    return FAMILY_ORDER.filter((f) => out.has(f)).map((f) => ({ id: f, ...out.get(f)! }));
  }, [models]);
  const visibleCost = models.filter((m) => shown(m.model)).reduce((s, m) => s + m.cost, 0);
  const totalCost = data?.cost ?? 0;

  const toggleFamily = (f: ModelFamily) => setHidden((cur) => {
    const next = new Set(cur); if (next.has(f)) next.delete(f); else next.add(f); return next;
  });

  // ── chart geometry ──
  const series = data?.series ?? [];
  const H = compact ? 120 : 170, padL = 48, padB = 22, padT = 8;
  const plotW = Math.max(40, chartW - padL - 8), plotH = H - padB - padT;
  const stackOf = (i: number) => {
    const b = series[i]; if (!b) return [];
    return models.filter((m) => shown(m.model) && (b.models[m.model] ?? 0) > 0)
      .map((m) => ({ model: m.model, label: m.label, color: m.color, cost: b.models[m.model] ?? 0 }));
  };
  const visibleTotals = series.map((_, i) => stackOf(i).reduce((s, x) => s + x.cost, 0));
  const yMax = niceMax(Math.max(0, ...visibleTotals));
  const slot = series.length ? plotW / series.length : plotW;
  const barW = Math.max(2, Math.min(28, slot * 0.7));
  const labelEvery = Math.max(1, Math.ceil(series.length / Math.max(2, Math.floor(plotW / 64))));
  const xLabel = (key: string) => (data?.bucket === 'hour' ? key : key.slice(5).replace('-', '/'));

  const groups = families.map((f) => ({ ...f, rows: models.filter((m) => m.family === f.id) }));
  const hb = hover !== null ? series[hover] : null;
  const hStack = hover !== null ? stackOf(hover).sort((a, b) => b.cost - a.cost) : [];
  const topCost = Math.max(1e-6, ...models.map((m) => m.cost));

  return (
    <section className={styles.panel} aria-label="AI spend per model" data-spend-panel data-compact={compact || undefined}>
      <header className={styles.header}>
        <span className={styles.titleRow}><Coins size={14} aria-hidden="true" /><span className={styles.title}>AI spend</span></span>
        <span className={styles.total} data-spend-total>{data ? formatUsd(totalCost) : '—'}</span>
        <span className={styles.sub}>
          {data ? `${data.calls} call${data.calls === 1 ? '' : 's'} · ${formatTokens(data.totalTokens)} tokens` : ''}
          {data && data.unpricedCalls > 0 ? ` · ${data.unpricedCalls} unpriced` : ''}
          {data && Math.abs(visibleCost - totalCost) > 1e-6 ? ` · ${formatUsd(visibleCost)} shown` : ''}
        </span>
        <div className={styles.ranges} role="group" aria-label="Period">
          {RANGES.map((r) => (
            <button key={r.id} type="button" className={styles.range} aria-pressed={range === r.id} onClick={() => pick(r.id)}>{r.label}</button>
          ))}
        </div>
        <button type="button" className={styles.refresh} onClick={() => void load(range)} title="Refresh" aria-label="Refresh spend">
          <RefreshCw size={12} className={loading ? styles.spin : undefined} />
        </button>
      </header>

      {error && <p className={styles.error}>Could not read spend: {error}</p>}
      {data && models.length === 0 && !error && (
        <p className={styles.empty}>No model calls in this period. Generate, retouch or run a Banana 3 tool and it shows here.</p>
      )}

      {data && models.length > 0 && (
        <>
          {/* Family share: one proportional strip + toggle chips */}
          <div className={styles.share} aria-hidden="true">
            {families.filter((f) => !hidden.has(f.id) && f.cost > 0).map((f) => (
              <span key={f.id} style={{ flexGrow: f.cost, background: MODEL_FAMILIES[f.id].color }} title={`${MODEL_FAMILIES[f.id].label} ${formatUsd(f.cost)}`} />
            ))}
          </div>
          <div className={styles.legend} role="group" aria-label="Model families (click to hide or show)">
            {families.map((f) => (
              <button key={f.id} type="button" className={styles.chip} aria-pressed={!hidden.has(f.id)} onClick={() => toggleFamily(f.id)}
                data-family={f.id} title={hidden.has(f.id) ? `Show ${MODEL_FAMILIES[f.id].label}` : `Hide ${MODEL_FAMILIES[f.id].label}`}>
                <span className={styles.dot} style={{ background: MODEL_FAMILIES[f.id].color }} />
                {MODEL_FAMILIES[f.id].label}
                <b>{formatUsd(f.cost)}</b>
                <small>{totalCost > 0 ? `${Math.round((f.cost / totalCost) * 100)}%` : `${f.calls}`}</small>
              </button>
            ))}
            {focus && <button type="button" className={styles.chipClear} onClick={() => setFocus(null)}>Show all models</button>}
          </div>

          {/* Stacked bars per hour/day */}
          <div className={styles.chart} ref={chartRef} onMouseLeave={() => setHover(null)} data-spend-chart>
            <svg width={chartW} height={H} role="img" aria-label={`Spend per ${data.bucket}, stacked by model`}>
              {[0, 0.5, 1].map((k) => (
                <g key={k}>
                  <line x1={padL} x2={padL + plotW} y1={padT + plotH * (1 - k)} y2={padT + plotH * (1 - k)} className={styles.grid} />
                  <text x={padL - 6} y={padT + plotH * (1 - k) + 3} className={styles.axis} textAnchor="end">{formatUsd(yMax * k)}</text>
                </g>
              ))}
              {series.map((b, i) => {
                const x = padL + i * slot + (slot - barW) / 2;
                let y = padT + plotH;
                const stack = stackOf(i);
                return (
                  <g key={b.at} data-bucket={b.key} opacity={hover === null || hover === i ? 1 : 0.45}>
                    <rect x={padL + i * slot} y={padT} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)}
                      onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${b.key}: ${formatUsd(visibleTotals[i])}`} />
                    {stack.map((s) => {
                      const h = (s.cost / yMax) * plotH; y -= h;
                      return <rect key={s.model} x={x} y={y} width={barW} height={Math.max(h, 0.5)} rx={Math.min(3, barW / 3)} fill={s.color} pointerEvents="none" />;
                    })}
                    {i % labelEvery === 0 && (
                      <text x={padL + i * slot + slot / 2} y={H - 6} className={styles.axis} textAnchor="middle">{xLabel(b.key)}</text>
                    )}
                  </g>
                );
              })}
            </svg>
            {hb && (
              <div className={styles.tip} style={{ left: Math.min(chartW - 216, Math.max(0, padL + (hover! + 0.5) * slot - 108)) }} role="status">
                <div className={styles.tipHead}><b>{data.bucket === 'hour' ? `Today ${hb.key}` : hb.key}</b><span>{formatUsd(visibleTotals[hover!])}</span></div>
                {hStack.length === 0 && <div className={styles.tipRow}><span>No priced calls</span></div>}
                {hStack.slice(0, 6).map((s) => (
                  <div key={s.model} className={styles.tipRow}><span className={styles.dot} style={{ background: s.color }} /><span>{s.label}</span><b>{formatUsd(s.cost)}</b></div>
                ))}
                <div className={styles.tipFoot}>{hb.calls} call{hb.calls === 1 ? '' : 's'}</div>
              </div>
            )}
          </div>

          {/* Table grouped by family */}
          <div className={styles.body}>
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
              {groups.map((g) => (
                <tbody key={g.id} data-family={g.id} className={hidden.has(g.id) ? styles.dim : undefined}>
                  <tr className={styles.familyRow}>
                    <th colSpan={5} scope="rowgroup"><span className={styles.dot} style={{ background: MODEL_FAMILIES[g.id].color }} />{MODEL_FAMILIES[g.id].label}</th>
                    <th className={styles.num}>{formatUsd(g.cost)}</th>
                  </tr>
                  {g.rows.map((m) => (
                    <tr key={m.model} data-spend-model={m.model} className={`${styles.modelRow} ${focus === m.model ? styles.focused : ''} ${focus && focus !== m.model ? styles.dim : ''}`}
                      onClick={() => setFocus((f) => (f === m.model ? null : m.model))} tabIndex={0}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFocus((f) => (f === m.model ? null : m.model)); } }}
                      aria-selected={focus === m.model} title="Click to show only this model in the chart">
                      <td>
                        <div className={styles.model}>
                          <span className={styles.swatch} style={{ background: m.color }} />
                          <b>{m.label}</b>
                          <code>{m.model}</code>
                        </div>
                        <div className={styles.bar}><span style={{ width: `${Math.max(2, (m.cost / topCost) * 100)}%`, background: m.color }} /></div>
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
              ))}
            </table>
          </div>
        </>
      )}
      <p className={styles.foot}>List prices, Standard tier. Tokens as reported by each provider; your invoice is the reference.</p>
    </section>
  );
}

export default SpendPanel;
