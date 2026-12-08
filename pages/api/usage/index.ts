/**
 * GET /api/usage?range=today|7d|30d|month|all — AI spend per model (tokens + USD).
 * → 200 SpendSummary (lib/usage/summary.ts). Read from .ars-data/usage/*.jsonl.
 * Access: machine owner over trusted loopback, or a signed-in user.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { readUsage } from '@/lib/usage/ledger';
import { rangeStart, summarize, type SpendRange } from '@/lib/usage/summary';

const RANGES: SpendRange[] = ['today', '7d', '30d', 'month', 'all'];

async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const raw = String(req.query.range ?? 'month') as SpendRange;
  const range = RANGES.includes(raw) ? raw : 'month';
  const now = Date.now();
  const since = rangeStart(range, now);
  const entries = await readUsage(since);
  return res.status(200).json({ range, ...summarize(entries, since, now) });
}

export default withPrincipal(handler, { allowLocal: true });
