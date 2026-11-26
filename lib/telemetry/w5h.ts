/**
 * W5H producer — every event answers WHERE / WHEN / WHAT / WHY / HOW / WHO
 * (contract: lib/telemetry/types.ts, frozen; store: POST /api/telemetry/logs).
 *
 * Layers:
 *  1. Pure core (no DOM, no globals): redact(), buildEvent(), RingBuffer,
 *     parseActor(), describeElement(). Unit-tested in tests/lib/telemetry/w5h.test.ts.
 *  2. createW5H(env): a client with an injectable clock / transport / timers.
 *  3. `w5h` singleton: lazily binds the browser env on first use; a no-op on the
 *     server (typeof window / document check), so it is safe to import anywhere.
 *
 * Causality: span ids and parent ids travel in `what.detail.spanId` /
 * `what.detail.parentId` (the frozen contract has no top-level slot; see
 * docs/swarm/boards/chronicler.md, Requests @PARENT).
 */

import type { W5HEvent, W5HStream } from './types';
import { W5H_LIMITS } from './types';

// ─── Constants ────────────────────────────────────────────────────────────

export const W5H_ENDPOINT = '/api/telemetry/logs';
export const RING_CAPACITY = 500;
export const FLUSH_INTERVAL_MS = 5_000;
/** Pending-queue cap: beyond it the oldest unsent events are dropped (back-pressure). */
export const QUEUE_CAPACITY = 1_000;
export const MAX_STRING = 256;
export const MAX_ARRAY = 20;
export const MAX_DEPTH = 4;
/** POST body budget (archivist returns 413 above 1 MB). */
export const MAX_POST_BYTES = 900 * 1024;
/** sendBeacon / keepalive bodies share a ~64 KB in-flight quota in browsers. */
export const MAX_BEACON_BYTES = 60 * 1024;
export const ACTOR_KEY = 'ars-actor';
export const SESSION_KEY = 'ars-w5h-session';
export const DEFAULT_INTENT = 'browse';

type Input = NonNullable<W5HEvent['how']['input']>;
type Outcome = W5HEvent['how']['outcome'];
export type W5HWho = { actor: 'user' | 'agent'; name?: string };

// ─── Redaction ────────────────────────────────────────────────────────────

/** Keys whose VALUES are never recorded. */
const SECRET_KEY = /(pass(word|wd|phrase)?|secret|token|api[-_]?key|apikey|auth(orization)?|cookie|credential|private[-_]?key|signature|^key$|bearer)/i;
/** Secret-looking VALUES, wherever they appear (OpenAI/Anthropic/Google keys, JWTs, bearer headers). */
const SECRET_VALUE = [
  /\bsk-(ant-)?[A-Za-z0-9_-]{16,}/g,
  /\bAIza[0-9A-Za-z_-]{20,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\b(ghp|gho|github_pat|xox[abpr])_[A-Za-z0-9_]{10,}/g,
];

function redactString(s: string): string {
  if (/^\s*data:/i.test(s)) {
    const mime = /^\s*data:([^;,]*)/i.exec(s)?.[1] || 'unknown';
    return `[data-url ${mime} ${s.length}b]`;
  }
  let out = s;
  for (const re of SECRET_VALUE) out = out.replace(re, '[redacted]');
  // Query-string secrets inside URLs: ?token=…&key=…
  out = out.replace(/([?&](?:token|key|api_key|apikey|secret|password|auth)=)[^&#\s]+/gi, '$1[redacted]');
  if (out.length > MAX_STRING) out = `${out.slice(0, MAX_STRING)}…[+${out.length - MAX_STRING}]`;
  return out;
}

/**
 * Deep-copies `value` into something safe to ship: no secrets (by key or by
 * shape), no data: URLs, strings ≤ MAX_STRING, arrays ≤ MAX_ARRAY, objects ≤
 * W5H_LIMITS.maxDetailKeys keys, depth ≤ MAX_DEPTH, no functions/cycles.
 */
export function redact(value: unknown, depth = 0, seen: WeakSet<object> = new WeakSet()): unknown {
  if (value === null || value === undefined) return value;
  const t = typeof value;
  if (t === 'string') return redactString(value as string);
  if (t === 'number') return Number.isFinite(value as number) ? value : String(value);
  if (t === 'boolean') return value;
  if (t === 'bigint') return String(value);
  if (t === 'function' || t === 'symbol') return undefined;
  if (value instanceof Error) return redactString(`${value.name}: ${value.message}`);
  if (value instanceof Date) return value.toISOString();
  const obj = value as object;
  if (seen.has(obj)) return '[cycle]';
  if (depth >= MAX_DEPTH) return '[depth]';
  seen.add(obj);
  // DOM nodes / Blobs / class instances with no plain shape: describe, never walk.
  if (typeof (obj as { nodeType?: unknown }).nodeType === 'number') return '[node]';
  if (typeof Blob !== 'undefined' && obj instanceof Blob) return `[blob ${obj.type || 'unknown'} ${obj.size}b]`;
  if (Array.isArray(obj)) {
    const arr = obj.slice(0, MAX_ARRAY).map((v) => redact(v, depth + 1, seen));
    if (obj.length > MAX_ARRAY) arr.push(`[+${obj.length - MAX_ARRAY}]`);
    return arr;
  }
  const out: Record<string, unknown> = {};
  const keys = Object.keys(obj);
  let kept = 0;
  for (const k of keys) {
    // Reserve one slot for the overflow marker so the total never exceeds maxDetailKeys.
    if (kept >= W5H_LIMITS.maxDetailKeys - 1 && keys.length > W5H_LIMITS.maxDetailKeys) {
      out['…'] = `+${keys.length - kept} keys`;
      break;
    }
    if (SECRET_KEY.test(k)) {
      out[k] = '[redacted]';
    } else {
      const v = redact((obj as Record<string, unknown>)[k], depth + 1, seen);
      if (v === undefined) continue;
      out[k] = v;
    }
    kept++;
  }
  return out;
}

// ─── Actor (WHO) ──────────────────────────────────────────────────────────

/** 'user' | 'agent' | 'agent:<name>' | '<name>' (= agent named so) | JSON {actor,name}. */
export function parseActor(raw: string | null | undefined): W5HWho | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;
  if (s.startsWith('{')) {
    try {
      const j = JSON.parse(s) as Partial<W5HWho>;
      if (j.actor === 'user' || j.actor === 'agent') return { actor: j.actor, name: j.name ? String(j.name).slice(0, 64) : undefined };
    } catch { /* fall through */ }
    return null;
  }
  if (s === 'user') return { actor: 'user' };
  if (s === 'agent') return { actor: 'agent' };
  const name = (s.startsWith('agent:') ? s.slice(6) : s).replace(/[^\w.@-]/g, '').slice(0, 64);
  return { actor: 'agent', name: name || undefined };
}

export function formatActor(who: W5HWho): string {
  return who.actor === 'agent' && who.name ? `agent:${who.name}` : who.actor;
}

// ─── WHERE helpers ────────────────────────────────────────────────────────

/** Minimal element shape so the core stays DOM-free (tests pass plain objects). */
export interface ElementLike {
  closest?: (sel: string) => ElementLike | null;
  getAttribute?: (name: string) => string | null;
  textContent?: string | null;
  tagName?: string;
  id?: string;
}

/** Surface = closest [data-surface] ancestor's value. */
export function surfaceOf(el: ElementLike | null | undefined): string | undefined {
  const host = el?.closest?.('[data-surface]');
  return host?.getAttribute?.('data-surface') || undefined;
}

/** Element label: aria-label → title → visible text (≤60) → tag#id. Never input values. */
export function describeElement(el: ElementLike | null | undefined): string | undefined {
  if (!el) return undefined;
  const attr = (n: string) => el.getAttribute?.(n)?.trim() || '';
  const label = attr('aria-label') || attr('data-w5h') || attr('title');
  if (label) return redactString(label).slice(0, 60);
  const tag = (el.tagName || '').toLowerCase();
  if (tag !== 'input' && tag !== 'textarea') {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) return redactString(text).slice(0, 60);
  }
  if (tag) return el.id ? `${tag}#${el.id}` : tag;
  return undefined;
}

// ─── Ring buffer ──────────────────────────────────────────────────────────

export class RingBuffer<T> {
  private buf: (T | undefined)[];
  private head = 0;
  private count = 0;
  constructor(readonly capacity: number) {
    this.buf = new Array(capacity);
  }
  push(item: T): void {
    this.buf[(this.head + this.count) % this.capacity] = item;
    if (this.count < this.capacity) this.count++;
    else this.head = (this.head + 1) % this.capacity;
  }
  get size(): number {
    return this.count;
  }
  /** Oldest → newest. */
  toArray(): T[] {
    const out: T[] = [];
    for (let i = 0; i < this.count; i++) out.push(this.buf[(this.head + i) % this.capacity] as T);
    return out;
  }
  clear(): void {
    this.buf = new Array(this.capacity);
    this.head = 0;
    this.count = 0;
  }
}

// ─── Event construction ───────────────────────────────────────────────────

/** What callers pass to track(). Only `action` is required. */
export interface W5HInput {
  action: string;
  detail?: Record<string, unknown>;
  stream?: W5HStream;
  /** WHERE overrides; `target` is resolved to surface + element label. */
  surface?: string;
  element?: string;
  target?: ElementLike | EventTarget | null;
  /** WHY overrides (default: the current setIntent()). */
  intent?: string;
  step?: string;
  /** HOW. */
  input?: Input;
  outcome?: Outcome;
  durationMs?: number;
  error?: unknown;
  /** Causality. */
  parentId?: string;
}

export interface BuildContext {
  id: string;
  ts: number;
  sinceLoadMs?: number;
  route: string;
  viewport?: { w: number; h: number; dpr: number };
  defaultSurface: string;
  intent: { intent: string; step?: string };
  who: W5HWho;
  session: string;
  input?: Input;
}

/** Store limit for surface / intent / step / name / session (lib/telemetry/store.ts validate). */
const clip = (s: string) => String(s).slice(0, 128);

/** Pure: fills every one of the six keys; redacts detail/error; caps the event at maxEventBytes. */
export function buildEvent(p: W5HInput, ctx: BuildContext): W5HEvent {
  const target = (p.target ?? null) as ElementLike | null;
  const error = p.error === undefined ? undefined : String(redact(p.error) ?? '');
  const outcome: Outcome = p.outcome ?? (error ? 'error' : 'ok');
  const stream: W5HStream = p.stream ?? (outcome === 'error' ? 'error' : ctx.who.actor === 'agent' ? 'agent' : 'user');
  // parentId first so the key cap (store rejects > maxDetailKeys) never cuts causality.
  let detail = p.detail ? (redact(p.parentId ? { parentId: p.parentId, ...p.detail } : p.detail) as Record<string, unknown>) : undefined;
  if (p.parentId && !detail) detail = { parentId: p.parentId };

  const how: W5HEvent['how'] = { outcome };
  const input = p.input ?? ctx.input;
  if (input) how.input = input;
  if (typeof p.durationMs === 'number' && Number.isFinite(p.durationMs)) how.durationMs = Math.max(0, Math.round(p.durationMs * 10) / 10);
  if (error) how.error = error;

  const where: W5HEvent['where'] = {
    route: redactString(ctx.route || '/'),
    surface: clip(p.surface || surfaceOf(target) || ctx.defaultSurface || 'app'),
  };
  const element = p.element ? redactString(p.element).slice(0, 60) : describeElement(target);
  if (element) where.element = element;
  if (ctx.viewport) where.viewport = ctx.viewport;

  const why: W5HEvent['why'] = { intent: clip(p.intent || ctx.intent.intent || DEFAULT_INTENT) };
  const step = p.step ?? (p.intent ? undefined : ctx.intent.step);
  if (step) why.step = clip(step);

  const who: W5HEvent['who'] = { actor: ctx.who.actor, session: clip(ctx.session) };
  if (ctx.who.name) who.name = clip(ctx.who.name);

  const when: W5HEvent['when'] = { ts: ctx.ts };
  if (typeof ctx.sinceLoadMs === 'number') when.sinceLoadMs = Math.round(ctx.sinceLoadMs * 10) / 10;

  const what: W5HEvent['what'] = { action: String(p.action || 'unknown').slice(0, 80) };
  if (detail && Object.keys(detail).length) what.detail = detail;

  const ev: W5HEvent = { v: 1, id: ctx.id, stream, when, where, what, why, how, who };
  return capEvent(ev);
}

export function eventBytes(ev: W5HEvent): number {
  const s = JSON.stringify(ev);
  return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : s.length * 2;
}

/** Keeps the event under W5H_LIMITS.maxEventBytes by dropping detail first. */
export function capEvent(ev: W5HEvent): W5HEvent {
  const bytes = eventBytes(ev);
  if (bytes <= W5H_LIMITS.maxEventBytes) return ev;
  const parentId = ev.what.detail?.parentId;
  const slim: W5HEvent = { ...ev, what: { action: ev.what.action, detail: { truncated: true, bytes, ...(parentId ? { parentId } : {}) } } };
  if (slim.how.error && slim.how.error.length > MAX_STRING) slim.how = { ...slim.how, error: slim.how.error.slice(0, MAX_STRING) };
  return slim;
}

let idCounter = 0;
export function newId(now: number = Date.now()): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  idCounter = (idCounter + 1) % 1_000_000;
  return `${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}-${idCounter}`;
}

// ─── Client ───────────────────────────────────────────────────────────────

export interface FlushResult { ok: boolean; accepted?: number; rejected?: number; /** 429 Retry-After, ms. */ retryAfterMs?: number }

/** Pure: how many events from the head fit in `maxCount` and `maxBytes` (≥1 so one event always moves). */
export function batchSize(events: readonly W5HEvent[], maxCount: number, maxBytes: number): number {
  let bytes = 12; // {"events":[]}
  let n = 0;
  for (const ev of events) {
    if (n >= maxCount) break;
    const b = JSON.stringify(ev).length + 1;
    if (n > 0 && bytes + b > maxBytes) break;
    bytes += b;
    n++;
  }
  return n;
}

export interface W5HEnv {
  now(): number;
  /** ms since page load (performance.now()). */
  perfNow?(): number;
  route?(): string;
  viewport?(): { w: number; h: number; dpr: number } | undefined;
  /** Network: POST { events } — resolves with the archivist's { ok, accepted, rejected }. */
  send?(events: W5HEvent[]): Promise<FlushResult>;
  /** Unload path: navigator.sendBeacon; returns false when the UA refused it. */
  beacon?(events: W5HEvent[]): boolean;
  setInterval?(fn: () => void, ms: number): unknown;
  clearInterval?(h: unknown): void;
  random?(): number;
  session?: string;
  who?: W5HWho;
}

export interface W5HOptions {
  ringCapacity?: number;
  flushIntervalMs?: number;
  maxBatch?: number;
  queueCapacity?: number;
  /** Per-stream sampling rate 0..1 (default 1). Errors are never sampled out. */
  sample?: Partial<Record<W5HStream, number>>;
  enabled?: boolean;
}

export interface W5HSpan {
  readonly id: string;
  readonly name: string;
  /** Emits one event with how.durationMs = elapsed; idempotent (second call returns null). */
  end(outcome?: Outcome, extra?: Partial<W5HInput>): W5HEvent | null;
  /** Child event carrying parentId = this span. */
  track(p: W5HInput): W5HEvent | null;
  span(name: string, meta?: Partial<W5HInput>): W5HSpan;
}

export interface W5HStats { tracked: number; sampledOut: number; dropped: number; sent: number; rejected: number; failures: number; queued: number }

export interface W5HClient {
  track(p: W5HInput): W5HEvent | null;
  span(name: string, meta?: Partial<W5HInput>): W5HSpan;
  setIntent(intent: string, step?: string): void;
  getIntent(): { intent: string; step?: string };
  setActor(who: W5HWho): void;
  getActor(): W5HWho;
  setInput(input: Input): void;
  setEnabled(on: boolean): void;
  setSample(stream: W5HStream, rate: number): void;
  flush(): Promise<FlushResult>;
  flushBeacon(): boolean;
  events(): W5HEvent[];
  subscribe(fn: (ev: W5HEvent) => void): () => void;
  stats(): W5HStats;
  start(): void;
  stop(): void;
}

export function createW5H(env: W5HEnv, opts: W5HOptions = {}): W5HClient {
  const ring = new RingBuffer<W5HEvent>(opts.ringCapacity ?? RING_CAPACITY);
  const maxBatch = Math.min(opts.maxBatch ?? W5H_LIMITS.maxBatch, W5H_LIMITS.maxBatch);
  const queueCap = opts.queueCapacity ?? QUEUE_CAPACITY;
  const interval = opts.flushIntervalMs ?? FLUSH_INTERVAL_MS;
  const sample: Partial<Record<W5HStream, number>> = { ...(opts.sample ?? {}) };
  const rand = env.random ?? Math.random;
  const listeners = new Set<(ev: W5HEvent) => void>();
  let queue: W5HEvent[] = [];
  let enabled = opts.enabled ?? true;
  let intent: { intent: string; step?: string } = { intent: DEFAULT_INTENT };
  let who: W5HWho = env.who ?? { actor: 'user' };
  const session = env.session ?? newId(env.now());
  let lastInput: { input: Input; at: number } | null = null;
  let timer: unknown = null;
  let inFlight = false;
  let backoffUntil = 0;
  const st: W5HStats = { tracked: 0, sampledOut: 0, dropped: 0, sent: 0, rejected: 0, failures: 0, queued: 0 };

  function currentInput(at: number): Input | undefined {
    // An input event within the last second explains this action; else it was code.
    if (lastInput && at - lastInput.at <= 1_000) return lastInput.input;
    return undefined;
  }

  function enqueue(ev: W5HEvent) {
    queue.push(ev);
    if (queue.length > queueCap) {
      st.dropped += queue.length - queueCap;
      queue = queue.slice(queue.length - queueCap);
    }
    st.queued = queue.length;
    if (queue.length >= maxBatch) void client.flush();
  }

  function track(p: W5HInput): W5HEvent | null {
    if (!enabled) return null;
    const ts = env.now();
    const ev = buildEvent(p, {
      id: newId(ts),
      ts,
      sinceLoadMs: env.perfNow?.(),
      route: env.route?.() ?? '/',
      viewport: env.viewport?.(),
      defaultSurface: 'app',
      intent,
      who,
      session,
      input: currentInput(ts) ?? (who.actor === 'agent' ? 'programmatic' : undefined),
    });
    const rate = ev.stream === 'error' ? 1 : sample[ev.stream] ?? 1;
    if (rate < 1 && rand() >= rate) {
      st.sampledOut++;
      return null;
    }
    st.tracked++;
    ring.push(ev);
    enqueue(ev);
    listeners.forEach((fn) => { try { fn(ev); } catch { /* a listener never breaks tracking */ } });
    return ev;
  }

  function span(name: string, meta: Partial<W5HInput> = {}, parentId?: string): W5HSpan {
    const id = newId(env.now());
    const t0 = env.perfNow ? env.perfNow() : env.now();
    let done = false;
    const self: W5HSpan = {
      id,
      name,
      end(outcome = 'ok', extra = {}) {
        if (done) return null;
        done = true;
        const t1 = env.perfNow ? env.perfNow() : env.now();
        return track({
          ...meta,
          ...extra,
          action: extra.action ?? meta.action ?? name,
          outcome,
          durationMs: t1 - t0,
          parentId: parentId ?? meta.parentId,
          detail: { spanId: id, ...(meta.detail ?? {}), ...(extra.detail ?? {}) },
        });
      },
      track: (p) => track({ ...p, parentId: id }),
      span: (childName, childMeta) => span(childName, childMeta, id),
    };
    return self;
  }

  const client: W5HClient = {
    track,
    span: (name, meta) => span(name, meta),
    setIntent(i, step) { intent = { intent: i || DEFAULT_INTENT, step }; },
    getIntent: () => ({ ...intent }),
    setActor(w) { who = { actor: w.actor, name: w.name }; },
    getActor: () => ({ ...who }),
    setInput(input) { lastInput = { input, at: env.now() }; },
    setEnabled(on) { enabled = on; if (!on) { queue = []; st.queued = 0; } },
    setSample(stream, rate) { sample[stream] = Math.max(0, Math.min(1, rate)); },
    async flush() {
      if (!env.send || inFlight || queue.length === 0) return { ok: true, accepted: 0, rejected: 0 };
      if (env.now() < backoffUntil) return { ok: false };
      const batch = queue.slice(0, batchSize(queue, maxBatch, MAX_POST_BYTES));
      queue = queue.slice(batch.length);
      st.queued = queue.length;
      inFlight = true;
      let retryAfterMs = 0;
      try {
        const res = await env.send(batch);
        if (!res.ok) { retryAfterMs = res.retryAfterMs ?? 0; throw new Error('not ok'); }
        st.sent += res.accepted ?? batch.length;
        st.rejected += res.rejected ?? 0;
        st.failures = 0;
        backoffUntil = 0;
        return res;
      } catch {
        // Retry later with the same ids (the store dedupes on id); exponential backoff ≤ 60 s.
        queue = batch.concat(queue).slice(-queueCap);
        st.queued = queue.length;
        st.failures++;
        backoffUntil = env.now() + Math.max(retryAfterMs, Math.min(60_000, interval * 2 ** Math.min(st.failures, 4)));
        return { ok: false, retryAfterMs: retryAfterMs || undefined };
      } finally {
        inFlight = false;
      }
    },
    flushBeacon() {
      if (!env.beacon || queue.length === 0) return false;
      let sentAny = false;
      while (queue.length) {
        const batch = queue.slice(0, batchSize(queue, maxBatch, MAX_BEACON_BYTES));
        if (!env.beacon(batch)) break;
        queue = queue.slice(batch.length);
        st.sent += batch.length;
        sentAny = true;
      }
      st.queued = queue.length;
      return sentAny;
    },
    events: () => ring.toArray(),
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    stats: () => ({ ...st, queued: queue.length }),
    start() {
      if (timer || !env.setInterval) return;
      timer = env.setInterval(() => { void client.flush(); }, interval);
    },
    stop() {
      if (timer && env.clearInterval) env.clearInterval(timer);
      timer = null;
    },
  };
  return client;
}

// ─── Store bridge helper (pure) ───────────────────────────────────────────

/**
 * Returns the entries not yet seen, oldest first, and marks them seen. Lists are
 * newest-first (logStore / errorStore prepend), so the scan stops at the first
 * already-seen id: O(new entries) per store update, not O(list).
 */
export function takeNew<T extends { id: string }>(newestFirst: readonly T[], seen: Set<string>): T[] {
  const fresh: T[] = [];
  for (const e of newestFirst) {
    if (seen.has(e.id)) break;
    seen.add(e.id);
    fresh.push(e);
  }
  return fresh.reverse();
}

// ─── Browser binding (singleton) ──────────────────────────────────────────

const isBrowser = () => typeof window !== 'undefined' && typeof document !== 'undefined' && typeof document.addEventListener === 'function';

function readSession(): string {
  try {
    const s = window.sessionStorage.getItem(SESSION_KEY);
    if (s) return s;
    const id = newId();
    window.sessionStorage.setItem(SESSION_KEY, id);
    return id;
  } catch {
    return newId();
  }
}

/** WHO from ?actor= (persisted to localStorage) or localStorage['ars-actor']; default user. */
export function readActor(search: string, stored: string | null): W5HWho {
  let q: string | null = null;
  try { q = new URLSearchParams(search).get('actor'); } catch { /* ignore */ }
  return parseActor(q) ?? parseActor(stored) ?? { actor: 'user' };
}

function pointerInput(t: string): Input {
  return t === 'touch' ? 'touch' : t === 'pen' ? 'pen' : 'mouse';
}

function bindBrowser(): W5HClient {
  let stored: string | null = null;
  try { stored = window.localStorage.getItem(ACTOR_KEY); } catch { /* private mode */ }
  const who = readActor(window.location.search, stored);
  try {
    const q = new URLSearchParams(window.location.search).get('actor');
    if (q) window.localStorage.setItem(ACTOR_KEY, formatActor(who));
  } catch { /* ignore */ }

  const toBody = (events: W5HEvent[]) => JSON.stringify({ events });
  const client = createW5H({
    now: () => Date.now(),
    perfNow: () => performance.now(),
    route: () => window.location.pathname,
    viewport: () => ({ w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 }),
    send: async (events) => {
      const res = await fetch(W5H_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: toBody(events), keepalive: true });
      if (!res.ok) {
        const ra = Number(res.headers.get('Retry-After'));
        return { ok: false, retryAfterMs: Number.isFinite(ra) && ra > 0 ? ra * 1000 : undefined };
      }
      // Archivist reply: { ok, accepted, duplicate, redacted, rejected: [{id, reason}] }.
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; accepted?: number; duplicate?: number; rejected?: unknown };
      const rejected = Array.isArray(j.rejected) ? j.rejected.length : typeof j.rejected === 'number' ? j.rejected : 0;
      return { ok: j.ok !== false, accepted: (j.accepted ?? 0) + (j.duplicate ?? 0), rejected };
    },
    beacon: (events) => {
      try {
        return navigator.sendBeacon?.(W5H_ENDPOINT, new Blob([toBody(events)], { type: 'application/json' })) ?? false;
      } catch {
        return false;
      }
    },
    setInterval: (fn, ms) => window.setInterval(fn, ms),
    clearInterval: (h) => window.clearInterval(h as number),
    session: readSession(),
    who,
  });

  // HOW: remember the last input device (capture phase, passive — never blocks).
  const opts = { capture: true, passive: true } as const;
  window.addEventListener('pointerdown', (e) => client.setInput(pointerInput((e as PointerEvent).pointerType)), opts);
  window.addEventListener('keydown', () => client.setInput('keyboard'), opts);
  // Unload: beacon whatever is queued.
  window.addEventListener('pagehide', () => client.flushBeacon());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') client.flushBeacon(); });
  // Uncaught errors → stream 'error'.
  window.addEventListener('error', (e) => client.track({ action: 'window.error', stream: 'error', outcome: 'error', error: (e as ErrorEvent).message || 'error', detail: { source: (e as ErrorEvent).filename, line: (e as ErrorEvent).lineno } }));
  window.addEventListener('unhandledrejection', (e) => client.track({ action: 'window.unhandledrejection', stream: 'error', outcome: 'error', error: (e as PromiseRejectionEvent).reason }));

  client.start();
  const ars = ((window as unknown as { __ars?: Record<string, unknown> }).__ars ??= {});
  Object.defineProperty(ars, 'events', { get: () => client.events(), configurable: true });
  ars.w5h = client;
  if (who.actor === 'agent') client.track({ action: 'session.actor', stream: 'agent', detail: { actor: formatActor(who) } });
  return client;
}

let browserClient: W5HClient | null = null;
/** The browser client, or null on the server. */
export function getW5H(): W5HClient | null {
  if (!isBrowser()) return null;
  if (!browserClient) browserClient = bindBrowser();
  return browserClient;
}

const noopSpan = (name: string): W5HSpan => ({ id: '', name, end: () => null, track: () => null, span: (n) => noopSpan(n) });

/** App-wide facade. Every method is a no-op on the server. */
export const w5h = {
  track: (p: W5HInput): W5HEvent | null => getW5H()?.track(p) ?? null,
  span: (name: string, meta?: Partial<W5HInput>): W5HSpan => getW5H()?.span(name, meta) ?? noopSpan(name),
  setIntent: (intent: string, step?: string): void => getW5H()?.setIntent(intent, step),
  setActor: (who: W5HWho): void => {
    const c = getW5H();
    if (!c) return;
    c.setActor(who);
    try { window.localStorage.setItem(ACTOR_KEY, formatActor(who)); } catch { /* ignore */ }
  },
  flush: (): Promise<FlushResult> => getW5H()?.flush() ?? Promise.resolve({ ok: true, accepted: 0 }),
  events: (): W5HEvent[] => getW5H()?.events() ?? [],
};
