// ─────────────────────────────────────────────────────────────────────────────
// AI spend — ledger entry shape + aggregation (pure, client-safe).
// ─────────────────────────────────────────────────────────────────────────────

import { costOf, priceOf, type UsageTokens } from './pricing';

/** One billed model call, as appended to .ars-data/usage/usage-YYYY-MM.jsonl. */
export interface UsageEntry {
  /** ms epoch. */
  at: number;
  model: string;
  provider: string;
  /** Which feature spent it: pipeline-image, pipeline-text, nb3-layers, expand, draw-edit… */
  feature: string;
  tokens: UsageTokens;
  /** Pictures returned. */
  images: number;
  /** USD; null = model not in the price table. */
  cost: number | null;
  /** True when tokens were not reported by the provider and come from a per-image estimate. */
  estimated?: boolean;
}

export interface ModelSpend {
  model: string;
  label: string;
  provider: string;
  calls: number;
  images: number;
  input: number;
  outputText: number;
  outputImage: number;
  thoughts: number;
  /** R14 FIX STW-08: speech (TTS) output tokens. */
  outputAudio: number;
  totalTokens: number;
  /** Sum of the priced calls. */
  cost: number;
  /** Calls with no price (cost unknown). */
  unpricedCalls: number;
  estimatedCalls: number;
  lastAt: number;
  features: Record<string, number>;
}

export interface SpendSummary {
  since: number | null;
  until: number;
  calls: number;
  images: number;
  totalTokens: number;
  cost: number;
  unpricedCalls: number;
  byModel: ModelSpend[];
  /** YYYY-MM-DD → USD, oldest first. */
  byDay: { day: string; cost: number; calls: number }[];
  /** Time buckets for the chart (hours for one day, days otherwise), oldest first, gaps filled with zeros. */
  series: SpendBucket[];
  bucket: 'hour' | 'day';
}

export interface SpendBucket {
  /** ms epoch of the bucket start. */
  at: number;
  /** "14:00" or "2026-12-08". */
  key: string;
  cost: number;
  calls: number;
  /** model id → USD in this bucket. */
  models: Record<string, number>;
}

export type SpendRange = 'today' | '7d' | '30d' | 'month' | 'all';

export function rangeStart(range: SpendRange, now = Date.now()): number | null {
  const d = new Date(now);
  switch (range) {
    case 'today': return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    case '7d': return now - 7 * 86400000;
    case '30d': return now - 30 * 86400000;
    case 'month': return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    default: return null;
  }
}

const dayOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Build a ledger entry, pricing it from the table. */
export function makeEntry(e: Omit<UsageEntry, 'cost' | 'at'> & { at?: number; inputImageTokens?: number }): UsageEntry {
  const { inputImageTokens, ...rest } = e;
  return {
    ...rest,
    at: e.at ?? Date.now(),
    cost: costOf(e.model, e.tokens, { images: e.images, inputImageTokens }),
  };
}

const startOfDay = (ms: number) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const startOfHour = (ms: number) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()).getTime(); };
const bucketKey = (ms: number, b: 'hour' | 'day') => (b === 'hour' ? `${String(new Date(ms).getHours()).padStart(2, '0')}:00` : dayOf(ms));
const nextBucket = (ms: number, b: 'hour' | 'day') => {
  const d = new Date(ms);
  return b === 'hour' ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime() : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
};

export function summarize(entries: UsageEntry[], since: number | null, until = Date.now(), o: { bucket?: 'hour' | 'day' } = {}): SpendSummary {
  const bucket = o.bucket ?? (since !== null && until - since <= 86400000 ? 'hour' : 'day');
  const floor = bucket === 'hour' ? startOfHour : startOfDay;
  const buckets = new Map<number, SpendBucket>();
  const rows = new Map<string, ModelSpend>();
  const days = new Map<string, { cost: number; calls: number }>();
  let calls = 0; let images = 0; let totalTokens = 0; let cost = 0; let unpriced = 0;
  for (const e of entries) {
    if (!e || typeof e.at !== 'number') continue;
    if (since !== null && e.at < since) continue;
    if (e.at > until) continue;
    const t = e.tokens ?? { input: 0, outputText: 0, outputImage: 0, thoughts: 0 };
    // R14 FIX STW-08: TTS audio tokens count too (priced at record time, now also summed).
    const tokens = (t.input || 0) + (t.outputText || 0) + (t.outputImage || 0) + (t.thoughts || 0) + (t.outputAudio || 0);
    let row = rows.get(e.model);
    if (!row) {
      row = {
        model: e.model, label: priceOf(e.model)?.label ?? e.model, provider: e.provider,
        calls: 0, images: 0, input: 0, outputText: 0, outputImage: 0, thoughts: 0, outputAudio: 0, totalTokens: 0,
        cost: 0, unpricedCalls: 0, estimatedCalls: 0, lastAt: 0, features: {},
      };
      rows.set(e.model, row);
    }
    row.calls += 1; row.images += e.images || 0;
    row.input += t.input || 0; row.outputText += t.outputText || 0;
    row.outputImage += t.outputImage || 0; row.thoughts += t.thoughts || 0;
    row.outputAudio += t.outputAudio || 0;
    row.totalTokens += tokens;
    if (typeof e.cost === 'number') row.cost += e.cost; else row.unpricedCalls += 1;
    if (e.estimated) row.estimatedCalls += 1;
    row.lastAt = Math.max(row.lastAt, e.at);
    row.features[e.feature] = (row.features[e.feature] ?? 0) + 1;

    calls += 1; images += e.images || 0; totalTokens += tokens;
    if (typeof e.cost === 'number') cost += e.cost; else unpriced += 1;
    const day = days.get(dayOf(e.at)) ?? { cost: 0, calls: 0 };
    day.cost += typeof e.cost === 'number' ? e.cost : 0; day.calls += 1;
    days.set(dayOf(e.at), day);
    const bAt = floor(e.at);
    const bk = buckets.get(bAt) ?? { at: bAt, key: bucketKey(bAt, bucket), cost: 0, calls: 0, models: {} };
    const c = typeof e.cost === 'number' ? e.cost : 0;
    bk.cost += c; bk.calls += 1; bk.models[e.model] = (bk.models[e.model] ?? 0) + c;
    buckets.set(bAt, bk);
  }
  // Continuous axis: every bucket from the first (range start, or first call for "all") to now; capped at 400.
  const series: SpendBucket[] = [];
  const firstAt = since !== null ? floor(since) : (buckets.size ? Math.min(...buckets.keys()) : floor(until));
  for (let t = firstAt, n = 0; t <= until && n < 400; t = nextBucket(t, bucket), n++) {
    series.push(buckets.get(t) ?? { at: t, key: bucketKey(t, bucket), cost: 0, calls: 0, models: {} });
  }
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  return {
    since, until, calls, images, totalTokens, cost: round(cost), unpricedCalls: unpriced,
    byModel: [...rows.values()]
      .map((r) => ({ ...r, cost: round(r.cost) }))
      .sort((a, b) => b.cost - a.cost || b.calls - a.calls),
    byDay: [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, cost: round(v.cost), calls: v.calls })),
    series: series.map((s) => ({ ...s, cost: round(s.cost), models: Object.fromEntries(Object.entries(s.models).map(([k, v]) => [k, round(v)])) })),
    bucket,
  };
}
