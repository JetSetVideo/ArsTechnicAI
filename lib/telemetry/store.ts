/**
 * W5H log store — server-only, append-only JSON Lines on disk (lane `archivist`).
 *
 * ── Where the data lives ──────────────────────────────────────────────────────
 *   <root>/logs/<stream>-YYYY-MM-DD.jsonl           first segment of a day
 *   <root>/logs/<stream>-YYYY-MM-DD.<n>.jsonl       rotated segments, n = 1, 2, …
 *   <root> = $ARS_DATA_DIR or <cwd>/.ars-data (same root as pages/api/workspace/*);
 *   $ARS_LOGS_DIR overrides the logs directory outright.
 *   stream ∈ user | agent | perf | error. The day is the UTC day of `event.when.ts`.
 *   One line = one W5HEvent (lib/telemetry/types.ts, frozen), serialised once.
 *
 * ── Rules ─────────────────────────────────────────────────────────────────────
 *   • Append-only. Nothing in this module rewrites or truncates a line or a file.
 *   • Validation before write: all six W5H keys (when/where/what/why/how/who) plus
 *     v === 1, id, stream; serialised size ≤ W5H_LIMITS.maxEventBytes; what.detail
 *     ≤ W5H_LIMITS.maxDetailKeys keys; when.ts within [now − retention, now + 24 h].
 *   • Idempotency key = event.id. The last 10 000 ids are held in memory (seeded
 *     from today's active segments at first write); a repeat is skipped and counted
 *     as `duplicate`, never written twice. Older repeats are not detected.
 *   • PII redaction before write: what.detail values under secret-like keys
 *     (password, token, api key, authorization, cookie, secret, credential) become
 *     "[redacted]"; in every free-text string, data: URLs, e-mail addresses,
 *     `Bearer …` and `sk-…` keys are masked.
 *   • Rotation: per day (file name) and per size — a segment that would pass
 *     maxFileBytes (default 20 MB) closes; the next line opens `.<n+1>.jsonl`.
 *   • Retention: 30 days (ARS_LOG_RETENTION_DAYS). Expired files are REPORTED by
 *     stats().expired and never deleted here — PROGRAM.md rule 2, "never delete by
 *     script": removal is a human act, one file at a time.
 *   • No path input from callers: file names are built only from the stream enum
 *     and a computed date, so a request cannot steer a write outside <root>/logs.
 *   • Concurrency: writes inside one process are serialised by a promise chain;
 *     every write is a whole number of lines opened O_APPEND, so another process
 *     (tools/logs/agentlog.ts, one line per call) lands between batches, not inside
 *     a line, on a local disk. The dedupe window is per process: an id first seen
 *     by another process is only caught after that process's line is on disk and
 *     this one restarts (seed()).
 */
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { W5H_LIMITS, type W5HEvent, type W5HStream } from './types.ts';

export const STREAMS: readonly W5HStream[] = ['user', 'agent', 'perf', 'error'];
const OUTCOMES = new Set(['ok', 'noop', 'error', 'cancel']);
const INPUTS = new Set(['mouse', 'keyboard', 'touch', 'pen', 'programmatic']);
const ACTORS = new Set(['user', 'agent']);
const W5H_KEYS = ['when', 'where', 'what', 'why', 'how', 'who'] as const;

export const DEFAULT_MAX_FILE_BYTES = 20 * 1024 * 1024;
export const DEFAULT_RETENTION_DAYS = 30;
export const DEFAULT_DEDUPE_WINDOW = 10_000;
const DAY_MS = 86_400_000;
const MAX_FUTURE_MS = DAY_MS;
const FILE_RE = /^(user|agent|perf|error)-(\d{4}-\d{2}-\d{2})(?:\.(\d+))?\.jsonl$/;
const ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;

// ── Validation ────────────────────────────────────────────────────────────────

export type ValidationResult = { ok: true; event: W5HEvent; redacted: number } | { ok: false; id: string | null; reason: string };

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown, max: number, min = 1) => typeof x === 'string' && x.length >= min && x.length <= max;
const isNum = (x: unknown) => typeof x === 'number' && Number.isFinite(x);

const SECRET_KEY_RE = /(pass(word|wd)?|secret|token|api[_-]?key|authori[sz]ation|cookie|credential|private[_-]?key)/i;
const DATA_URL_RE = /data:[a-z0-9.+-]+\/[a-z0-9.+-]+(;[a-z0-9=.+-]+)*(;base64)?,[A-Za-z0-9+/=%._-]*/gi;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const SK_RE = /\bsk-[A-Za-z0-9_-]{16,}/g;

/** Mask PII/secrets in free text; returns the new string and how many masks were applied. */
export function redactString(s: string): { text: string; n: number } {
  let n = 0;
  const count = (rep: string) => () => {
    n++;
    return rep;
  };
  const text = s
    .replace(DATA_URL_RE, count('[data-url]'))
    .replace(BEARER_RE, count('Bearer [redacted]'))
    .replace(SK_RE, count('[api-key]'))
    .replace(EMAIL_RE, count('[email]'));
  return { text, n };
}

function redactValue(v: unknown, key: string | null, counter: { n: number }, depth = 0): unknown {
  if (key !== null && SECRET_KEY_RE.test(key) && v !== null && v !== undefined && v !== '') {
    counter.n++;
    return '[redacted]';
  }
  if (typeof v === 'string') {
    const r = redactString(v);
    counter.n += r.n;
    return r.text;
  }
  if (depth > 8) return v;
  if (Array.isArray(v)) return v.map((x) => redactValue(x, null, counter, depth + 1));
  if (isObj(v)) {
    const out: Obj = {};
    for (const [k, x] of Object.entries(v)) out[k] = redactValue(x, k, counter, depth + 1);
    return out;
  }
  return v;
}

const byteLength = (s: string) => Buffer.byteLength(s, 'utf8');

export interface ValidateOptions {
  now?: number;
  retentionDays?: number;
}

/** Field-group validators return a failure reason string, or null when valid. */
type FieldFail = string | null;

function validateEnvelope(input: Obj): FieldFail {
  for (const k of ['v', 'id', 'stream', ...W5H_KEYS]) if (!(k in input)) return `missing:${k}`;
  if (input.v !== 1) return 'bad:v';
  if (typeof input.id !== 'string' || !ID_RE.test(input.id)) return 'bad:id';
  if (!STREAMS.includes(input.stream as W5HStream)) return 'bad:stream';
  return null;
}

function validateWhen(when: unknown): FieldFail {
  if (!isObj(when) || !isNum(when.ts) || (when.ts as number) <= 0) return 'bad:when.ts';
  if (when.sinceLoadMs !== undefined && !(isNum(when.sinceLoadMs) && (when.sinceLoadMs as number) >= 0)) {
    return 'bad:when.sinceLoadMs';
  }
  return null;
}

function validateWhere(where: unknown): FieldFail {
  if (!isObj(where) || !isStr(where.route, 2048) || !isStr(where.surface, 128)) return 'bad:where';
  if (where.element !== undefined && !isStr(where.element, 256, 0)) return 'bad:where.element';
  if (where.viewport !== undefined) {
    const vp = where.viewport;
    if (!isObj(vp) || !isNum(vp.w) || !isNum(vp.h) || !isNum(vp.dpr)) return 'bad:where.viewport';
  }
  return null;
}

function validateWhat(what: unknown): FieldFail {
  if (!isObj(what) || !isStr(what.action, 128)) return 'bad:what.action';
  if (what.detail !== undefined) {
    if (!isObj(what.detail)) return 'bad:what.detail';
    if (Object.keys(what.detail).length > W5H_LIMITS.maxDetailKeys) return 'too-many-detail-keys';
  }
  return null;
}

function validateWhy(why: unknown): FieldFail {
  if (!isObj(why) || !isStr(why.intent, 128)) return 'bad:why.intent';
  if (why.step !== undefined && !isStr(why.step, 128, 0)) return 'bad:why.step';
  return null;
}

function validateHow(how: unknown): FieldFail {
  if (!isObj(how) || !OUTCOMES.has(how.outcome as string)) return 'bad:how.outcome';
  if (how.input !== undefined && !INPUTS.has(how.input as string)) return 'bad:how.input';
  if (how.durationMs !== undefined && !(isNum(how.durationMs) && (how.durationMs as number) >= 0)) {
    return 'bad:how.durationMs';
  }
  if (how.error !== undefined && typeof how.error !== 'string') return 'bad:how.error';
  return null;
}

function validateWho(who: unknown): FieldFail {
  if (!isObj(who) || !ACTORS.has(who.actor as string) || !isStr(who.session, 128)) return 'bad:who';
  if (who.name !== undefined && !isStr(who.name, 128, 0)) return 'bad:who.name';
  return null;
}

function validateTsRange(ts: number, opts: ValidateOptions): FieldFail {
  const now = opts.now ?? Date.now();
  const retentionMs = (opts.retentionDays ?? DEFAULT_RETENTION_DAYS) * DAY_MS;
  if (ts < now - retentionMs || ts > now + MAX_FUTURE_MS) return 'ts-out-of-range';
  return null;
}

/**
 * Check one candidate against the frozen W5HEvent contract and return a redacted
 * copy ready to serialise. Unknown extra keys are kept (the contract allows new
 * OPTIONAL fields) but count toward the size limit.
 */
export function validate(input: unknown, opts: ValidateOptions = {}): ValidationResult {
  const id = isObj(input) && typeof input.id === 'string' ? input.id.slice(0, 128) : null;
  const fail = (reason: string): ValidationResult => ({ ok: false, id, reason });
  if (!isObj(input)) return fail('not-object');

  const envelopeFail = validateEnvelope(input);
  if (envelopeFail) return fail(envelopeFail);

  let raw: string;
  try {
    raw = JSON.stringify(input);
  } catch {
    return fail('not-serialisable');
  }
  if (byteLength(raw) > W5H_LIMITS.maxEventBytes) return fail('oversize');

  const { when, where, what, why, how, who } = input as Record<(typeof W5H_KEYS)[number], unknown>;
  const fieldFail =
    validateWhen(when) ||
    validateWhere(where) ||
    validateWhat(what) ||
    validateWhy(why) ||
    validateHow(how) ||
    validateWho(who);
  if (fieldFail) return fail(fieldFail);

  const tsFail = validateTsRange((when as Obj).ts as number, opts);
  if (tsFail) return fail(tsFail);

  // Redact on a deep copy; structural ids (id, session, route) are left verbatim.
  const event = JSON.parse(raw) as W5HEvent;
  const counter = { n: 0 };
  if (event.what.detail) event.what.detail = redactValue(event.what.detail, null, counter) as Record<string, unknown>;
  if (typeof event.how.error === 'string') event.how.error = redactValue(event.how.error, null, counter) as string;
  if (typeof event.where.element === 'string') event.where.element = redactValue(event.where.element, null, counter) as string;
  return { ok: true, event, redacted: counter.n };
}

// ── Store ─────────────────────────────────────────────────────────────────────

export interface StoreOptions {
  /** Logs directory. Default: $ARS_LOGS_DIR or ($ARS_DATA_DIR | <cwd>/.ars-data)/logs. */
  dir?: string;
  /** Rotation threshold per segment (bytes). Default 20 MB. Injectable for tests. */
  maxFileBytes?: number;
  retentionDays?: number;
  dedupeWindow?: number;
  now?: () => number;
}

export interface AppendResult {
  accepted: number;
  duplicate: number;
  redacted: number;
  rejected: { id: string | null; reason: string }[];
  files: string[];
}

export interface QueryOptions {
  stream?: W5HStream | W5HStream[];
  /** Inclusive epoch-ms bounds on when.ts. */
  from?: number;
  to?: number;
  actor?: 'user' | 'agent';
  /** who.name (agent name). */
  name?: string;
  intent?: string;
  action?: string;
  session?: string;
  limit?: number;
  /** 'asc' = file order from the oldest day (default); 'desc' = the newest `limit`, newest first. */
  order?: 'asc' | 'desc';
}

export interface FileStat {
  file: string;
  stream: W5HStream;
  day: string;
  segment: number;
  bytes: number;
  lines?: number;
}

export interface StoreStats {
  dir: string;
  maxFileBytes: number;
  retentionDays: number;
  files: FileStat[];
  totals: { files: number; bytes: number; byStream: Record<W5HStream, number> };
  /** Files whose day is older than the retention window — candidates for a human to remove. */
  expired: string[];
  dedupeIds: number;
}

export function defaultLogsDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.ARS_LOGS_DIR?.trim()) return path.resolve(env.ARS_LOGS_DIR.trim());
  const root = env.ARS_DATA_DIR?.trim() ? path.resolve(env.ARS_DATA_DIR.trim()) : path.join(process.cwd(), '.ars-data');
  return path.join(root, 'logs');
}

export const dayOf = (ts: number) => new Date(ts).toISOString().slice(0, 10);
const segmentName = (stream: string, day: string, seg: number) => (seg === 0 ? `${stream}-${day}.jsonl` : `${stream}-${day}.${seg}.jsonl`);

export function parseLogName(file: string): { stream: W5HStream; day: string; segment: number } | null {
  const m = FILE_RE.exec(file);
  return m ? { stream: m[1] as W5HStream, day: m[2]!, segment: m[3] ? Number(m[3]) : 0 } : null;
}

export class W5HStore {
  readonly dir: string;
  readonly maxFileBytes: number;
  readonly retentionDays: number;
  private readonly dedupeWindow: number;
  private readonly now: () => number;
  private readonly seen = new Set<string>();
  private readonly seenOrder: string[] = [];
  private seeded = false;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(opts: StoreOptions = {}) {
    this.dir = path.resolve(opts.dir ?? defaultLogsDir());
    this.maxFileBytes = opts.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
    this.retentionDays = opts.retentionDays ?? (Number(process.env.ARS_LOG_RETENTION_DAYS) || DEFAULT_RETENTION_DAYS);
    this.dedupeWindow = opts.dedupeWindow ?? DEFAULT_DEDUPE_WINDOW;
    this.now = opts.now ?? Date.now;
  }

  validate(input: unknown): ValidationResult {
    return validate(input, { now: this.now(), retentionDays: this.retentionDays });
  }

  private remember(id: string) {
    if (this.seen.has(id)) return;
    this.seen.add(id);
    this.seenOrder.push(id);
    while (this.seenOrder.length > this.dedupeWindow) this.seen.delete(this.seenOrder.shift()!);
  }

  /** Load ids from today's segments so a restarted server still dedupes recent retries. */
  private async seed() {
    if (this.seeded) return;
    this.seeded = true;
    const today = dayOf(this.now());
    let names: string[] = [];
    try {
      names = await fsp.readdir(this.dir);
    } catch {
      return;
    }
    const todays = names.filter((n) => parseLogName(n)?.day === today).sort(compareNames);
    for (const name of todays) {
      for await (const line of lines(path.join(this.dir, name))) {
        try {
          const id = (JSON.parse(line) as { id?: unknown }).id;
          if (typeof id === 'string') this.remember(id);
        } catch {
          /* malformed line: nothing to remember */
        }
      }
    }
  }

  /** Highest existing segment for (stream, day) and its current size, read from disk each batch. */
  private async activeSegment(stream: string, day: string, names: string[]): Promise<{ seg: number; size: number }> {
    let seg = 0;
    for (const n of names) {
      const p = parseLogName(n);
      if (p && p.stream === stream && p.day === day && p.segment > seg) seg = p.segment;
    }
    try {
      const st = await fsp.stat(path.join(this.dir, segmentName(stream, day, seg)));
      return { seg, size: st.size };
    } catch {
      return { seg, size: 0 };
    }
  }

  /** Validate, dedupe, redact and append. Serialised within this process. */
  append(inputs: unknown[]): Promise<AppendResult> {
    const run = this.chain.then(() => this.appendNow(inputs));
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async appendNow(inputs: unknown[]): Promise<AppendResult> {
    const result: AppendResult = { accepted: 0, duplicate: 0, redacted: 0, rejected: [], files: [] };
    await fsp.mkdir(this.dir, { recursive: true });
    await this.seed();

    const batchIds = new Set<string>();
    const good: W5HEvent[] = [];
    for (const input of inputs) {
      const v = this.validate(input);
      if (!v.ok) {
        result.rejected.push({ id: v.id, reason: v.reason });
        continue;
      }
      if (this.seen.has(v.event.id) || batchIds.has(v.event.id)) {
        result.duplicate++;
        continue;
      }
      batchIds.add(v.event.id);
      result.redacted += v.redacted;
      good.push(v.event);
    }
    if (good.length === 0) return result;

    const names = await fsp.readdir(this.dir);
    const active = new Map<string, { seg: number; size: number }>();
    const chunks: { file: string; data: string; ids: string[] }[] = [];
    for (const ev of good) {
      const day = dayOf(ev.when.ts);
      const key = `${ev.stream}|${day}`;
      let a = active.get(key);
      if (!a) {
        a = await this.activeSegment(ev.stream, day, names);
        active.set(key, a);
      }
      const line = JSON.stringify(ev) + '\n';
      const bytes = byteLength(line);
      if (a.size > 0 && a.size + bytes > this.maxFileBytes) {
        a.seg++;
        a.size = 0;
      }
      a.size += bytes;
      const file = path.join(this.dir, segmentName(ev.stream, day, a.seg));
      const last = chunks[chunks.length - 1];
      if (last && last.file === file) {
        last.data += line;
        last.ids.push(ev.id);
      } else chunks.push({ file, data: line, ids: [ev.id] });
    }
    for (const c of chunks) {
      await fsp.appendFile(c.file, c.data, { encoding: 'utf8', flag: 'a' });
      for (const id of c.ids) this.remember(id);
      result.accepted += c.ids.length;
      if (!result.files.includes(c.file)) result.files.push(c.file);
    }
    return result;
  }

  /** Log files in (day, segment) order, optionally restricted by stream and day range. */
  async listFiles(streams?: W5HStream[], fromDay?: string, toDay?: string): Promise<string[]> {
    let names: string[];
    try {
      names = await fsp.readdir(this.dir);
    } catch {
      return [];
    }
    return names
      .filter((n) => {
        const p = parseLogName(n);
        if (!p) return false;
        if (streams && !streams.includes(p.stream)) return false;
        if (fromDay && p.day < fromDay) return false;
        if (toDay && p.day > toDay) return false;
        return true;
      })
      .sort(compareNames);
  }

  /** Stream matching events, oldest day first, file order within a day. Malformed lines are skipped. */
  async *scan(q: QueryOptions = {}): AsyncGenerator<W5HEvent> {
    const streams = q.stream === undefined ? undefined : Array.isArray(q.stream) ? q.stream : [q.stream];
    const files = await this.listFiles(streams, q.from !== undefined ? dayOf(q.from) : undefined, q.to !== undefined ? dayOf(q.to) : undefined);
    for (const name of files) {
      for await (const line of lines(path.join(this.dir, name))) {
        let ev: W5HEvent;
        try {
          ev = JSON.parse(line) as W5HEvent;
        } catch {
          continue;
        }
        if (matches(ev, q)) yield ev;
      }
    }
  }

  async query(q: QueryOptions = {}): Promise<W5HEvent[]> {
    const limit = Math.max(0, Math.min(q.limit ?? 1000, 100_000));
    if (limit === 0) return [];
    if (q.order === 'desc') {
      const ring: W5HEvent[] = [];
      for await (const ev of this.scan(q)) {
        ring.push(ev);
        if (ring.length > limit) ring.shift();
      }
      return ring.reverse();
    }
    const out: W5HEvent[] = [];
    for await (const ev of this.scan(q)) {
      out.push(ev);
      if (out.length >= limit) break;
    }
    return out;
  }

  async stats(opts: { countLines?: boolean } = {}): Promise<StoreStats> {
    const files: FileStat[] = [];
    const byStream: Record<W5HStream, number> = { user: 0, agent: 0, perf: 0, error: 0 };
    let bytes = 0;
    const expiredBefore = dayOf(this.now() - this.retentionDays * DAY_MS);
    const expired: string[] = [];
    for (const name of await this.listFiles()) {
      const p = parseLogName(name)!;
      const st = await fsp.stat(path.join(this.dir, name));
      const f: FileStat = { file: name, stream: p.stream, day: p.day, segment: p.segment, bytes: st.size };
      if (opts.countLines) {
        let n = 0;
        for await (const _ of lines(path.join(this.dir, name))) n++;
        f.lines = n;
      }
      files.push(f);
      bytes += st.size;
      byStream[p.stream] += st.size;
      if (p.day < expiredBefore) expired.push(name);
    }
    return {
      dir: this.dir,
      maxFileBytes: this.maxFileBytes,
      retentionDays: this.retentionDays,
      files,
      totals: { files: files.length, bytes, byStream },
      expired,
      dedupeIds: this.seen.size,
    };
  }
}

function compareNames(a: string, b: string): number {
  const pa = parseLogName(a)!;
  const pb = parseLogName(b)!;
  return pa.day.localeCompare(pb.day) || pa.stream.localeCompare(pb.stream) || pa.segment - pb.segment;
}

function matches(ev: W5HEvent, q: QueryOptions): boolean {
  if (!ev || typeof ev !== 'object' || !ev.when) return false;
  if (q.from !== undefined && ev.when.ts < q.from) return false;
  if (q.to !== undefined && ev.when.ts > q.to) return false;
  if (q.actor && ev.who?.actor !== q.actor) return false;
  if (q.name && ev.who?.name !== q.name) return false;
  if (q.session && ev.who?.session !== q.session) return false;
  if (q.intent && ev.why?.intent !== q.intent) return false;
  if (q.action && ev.what?.action !== q.action) return false;
  return true;
}

async function* lines(file: string): AsyncGenerator<string> {
  let stream: fs.ReadStream;
  try {
    await fsp.access(file);
    stream = fs.createReadStream(file, { encoding: 'utf8' });
  } catch {
    return;
  }
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) if (line.trim()) yield line;
  } finally {
    rl.close();
    stream.destroy();
  }
}

// ── Process-wide default (survives Next dev HMR so the dedupe window is kept) ──

const GLOBAL_KEY = '__arsW5HStore__';
export function getStore(): W5HStore {
  const g = globalThis as unknown as Record<string, W5HStore | undefined>;
  if (!g[GLOBAL_KEY]) g[GLOBAL_KEY] = new W5HStore();
  return g[GLOBAL_KEY]!;
}
