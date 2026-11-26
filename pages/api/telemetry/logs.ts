/**
 * W5H logs API (lane `archivist`) — the disk sink for lib/telemetry/w5h.ts and agents.
 *
 *   POST /api/telemetry/logs   body { events: W5HEvent[] }
 *        → 200 { ok, accepted, duplicate, redacted, rejected: [{ id, reason }] }
 *        → 413 when the body exceeds 1 MB or the batch exceeds W5H_LIMITS.maxBatch (200)
 *        → 429 + Retry-After when one client sends more than 60 batches in 10 s
 *        → 400 on malformed JSON / missing `events` array
 *        A repeated event id is idempotent: counted in `duplicate`, not in `rejected`,
 *        so a producer retrying after a network error does not see a failure.
 *   GET  /api/telemetry/logs?stream=agent,user&from=<ms|ISO>&to=<ms|ISO>&actor=&name=&intent=&action=&session=&limit=100&order=asc|desc
 *        → 200 W5HEvent[] (limit default 100, max 5000)
 *   GET  /api/telemetry/logs?stats=1 → 200 StoreStats (files, bytes, expired candidates)
 *
 * Access (lib/auth/requestAuth): the machine owner over trusted loopback, or a signed-in
 * user. Reading logs needs ADMIN when the caller is a user principal — logs span every
 * session. A non-loopback caller without a principal gets 401 on both methods.
 * Storage, rotation, retention and redaction rules: lib/telemetry/store.ts header.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { authenticate, hasAtLeast } from '@/lib/auth/requestAuth';
import { getStore, STREAMS, type QueryOptions } from '@/lib/telemetry/store';
import { W5H_LIMITS, type W5HStream } from '@/lib/telemetry/types';

export const config = { api: { bodyParser: false } };

export const MAX_BODY_BYTES = 1024 * 1024;
export const MAX_QUERY_LIMIT = 5000;
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_BATCHES = 60;

const RATE_KEY = '__arsW5HLogsRate__';
function rateBucket(): Map<string, number[]> {
  const g = globalThis as unknown as Record<string, Map<string, number[]> | undefined>;
  return (g[RATE_KEY] ??= new Map());
}

/** Sliding-window back-pressure per client address; returns seconds to wait, 0 when allowed. */
function throttle(client: string, now = Date.now()): number {
  const bucket = rateBucket();
  const hits = (bucket.get(client) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= RATE_MAX_BATCHES) {
    bucket.set(client, hits);
    return Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - hits[0]!)) / 1000));
  }
  hits.push(now);
  bucket.set(client, hits);
  if (bucket.size > 1000) bucket.delete(bucket.keys().next().value as string);
  return 0;
}

class TooLarge extends Error {}

async function readBody(req: NextApiRequest, max: number): Promise<string> {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > max) throw new TooLarge();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer | string>) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    size += buf.length;
    if (size > max) throw new TooLarge();
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function parseTime(v: string | undefined): number | undefined | null {
  if (v === undefined || v === '') return undefined;
  if (/^\d+$/.test(v)) return Number(v);
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const principal = await authenticate(req, res, { allowLocal: true });
  if (!principal) {
    return res.status(401).json({ ok: false, error: { message: 'Authentication required', code: 'UNAUTHORIZED' } });
  }

  const store = getStore();

  if (req.method === 'GET') {
    if (principal.kind === 'user' && !hasAtLeast(principal.roles, 'ADMIN')) {
      return res.status(403).json({ ok: false, error: { message: 'Insufficient permissions', code: 'FORBIDDEN' } });
    }
    if (one(req.query.stats) === '1') return res.status(200).json(await store.stats());

    const streamParam = one(req.query.stream);
    let stream: W5HStream[] | undefined;
    if (streamParam) {
      const list = streamParam.split(',').map((s) => s.trim()).filter(Boolean);
      const bad = list.filter((s) => !STREAMS.includes(s as W5HStream));
      if (bad.length) return res.status(400).json({ ok: false, error: `unknown stream: ${bad.join(',')}` });
      stream = list as W5HStream[];
    }
    const from = parseTime(one(req.query.from));
    const to = parseTime(one(req.query.to));
    if (from === null || to === null) return res.status(400).json({ ok: false, error: 'from/to must be epoch ms or ISO date' });
    const actor = one(req.query.actor);
    if (actor !== undefined && actor !== 'user' && actor !== 'agent') return res.status(400).json({ ok: false, error: 'actor must be user|agent' });
    const order = one(req.query.order);
    if (order !== undefined && order !== 'asc' && order !== 'desc') return res.status(400).json({ ok: false, error: 'order must be asc|desc' });
    const rawLimit = Number(one(req.query.limit) ?? 100);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(Math.floor(rawLimit), MAX_QUERY_LIMIT)) : 100;

    const q: QueryOptions = {
      stream,
      from,
      to,
      actor,
      name: one(req.query.name) || undefined,
      intent: one(req.query.intent) || undefined,
      action: one(req.query.action) || undefined,
      session: one(req.query.session) || undefined,
      order,
      limit,
    };
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(await store.query(q));
  }

  // POST
  const client = req.socket?.remoteAddress ?? 'unknown';
  const wait = throttle(principal.kind === 'user' ? `u:${principal.userId}` : `ip:${client}`);
  if (wait > 0) {
    res.setHeader('Retry-After', String(wait));
    return res.status(429).json({ ok: false, error: 'Too many batches', retryAfterS: wait });
  }

  let text: string;
  try {
    text = await readBody(req, MAX_BODY_BYTES);
  } catch (e) {
    if (e instanceof TooLarge) return res.status(413).json({ ok: false, error: `Body exceeds ${MAX_BODY_BYTES} bytes` });
    throw e;
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return res.status(400).json({ ok: false, error: 'Body is not JSON' });
  }
  const events = (body as { events?: unknown })?.events;
  if (!Array.isArray(events)) return res.status(400).json({ ok: false, error: 'Expected { events: W5HEvent[] }' });
  if (events.length > W5H_LIMITS.maxBatch) {
    return res.status(413).json({ ok: false, error: `Batch of ${events.length} exceeds ${W5H_LIMITS.maxBatch} events` });
  }

  try {
    const r = await store.append(events);
    return res.status(200).json({ ok: true, accepted: r.accepted, duplicate: r.duplicate, redacted: r.redacted, rejected: r.rejected });
  } catch (e) {
    console.error('[telemetry/logs] append failed:', (e as Error).message);
    return res.status(500).json({ ok: false, error: 'Store write failed' });
  }
}
