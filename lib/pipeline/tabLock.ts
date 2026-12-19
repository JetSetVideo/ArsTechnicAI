// R19 FIX SPEND (Q2, BRK-06) — two tabs on one project never pay twice or lose a paid version.
//
// 1. A cross-tab RUN LOCK per project: a localStorage lease (`ars:run-lock:<project>` = {tab, what, until}, renewed
//    while the run lasts, so a closed / crashed tab frees it after LEASE_MS) + a BroadcastChannel ping so the other
//    tabs repaint at once. The tab that holds it runs; every other tab shows "Running in another tab", quotes nothing
//    and refuses Run / Run this card / boards (nothing sent).
// 2. DRAFT REVISIONS: the store tells the other tabs which draft revision it just saved (`announceSaved`); a tab that
//    is behind adopts the newer draft (stores/pipelineStore.ts) instead of running / saving over versions it has not
//    seen. The server (pages/api/workspace/save.ts) refuses a save based on an older revision (409 stale-draft).
//
// Pure-ish: the environment (storage, channel, clock, tab id) is injectable for tests (`__setTabLockEnv`).

export const LEASE_MS = 15_000;
export const RENEW_MS = 4_000;
const LOCK_PREFIX = 'ars:run-lock:';
const CHANNEL = 'ars-workshop-tabs';

export interface TabLease { tab: string; what: string; until: number }
type Msg = { kind: 'lock'; pid: string } | { kind: 'saved'; pid: string; rev: number; tab: string };

interface Env {
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  channel: { postMessage(m: unknown): void; onmessage: ((e: { data: unknown }) => void) | null; close?(): void } | null;
  now: () => number;
  tabId: string;
}

const randomId = () => {
  try { return globalThis.crypto?.randomUUID?.() ?? `t${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`; } catch { return `t${Math.random().toString(36).slice(2)}`; }
};

let env: Env | null = null;
const listeners = new Set<() => void>();
const savedListeners = new Set<(pid: string, rev: number, tab: string) => void>();
let version = 0;
let expiryTimer: ReturnType<typeof setTimeout> | null = null;

function defaultEnv(): Env {
  let storage: Env['storage'] = null;
  try { storage = typeof localStorage !== 'undefined' ? localStorage : null; } catch { storage = null; }
  let channel: Env['channel'] = null;
  try { channel = typeof BroadcastChannel !== 'undefined' && typeof window !== 'undefined' ? new BroadcastChannel(CHANNEL) as unknown as Env['channel'] : null; } catch { channel = null; }
  // Node (vitest) keeps a process alive while a channel is open.
  (channel as unknown as { unref?: () => void } | null)?.unref?.();
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    // The lease itself lives in localStorage: its `storage` event reaches every other tab of this browser too.
    window.addEventListener('storage', (e) => { if (!e.key || e.key.startsWith(LOCK_PREFIX)) bump(); });
  }
  return { storage, channel, now: () => Date.now(), tabId: randomId() };
}

function E(): Env {
  if (!env) {
    env = defaultEnv();
    wire(env);
  }
  return env;
}

function wire(e: Env) {
  if (!e.channel) return;
  e.channel.onmessage = (ev) => {
    const m = ev?.data as Msg | undefined;
    if (!m || typeof m !== 'object') return;
    if (m.kind === 'lock') bump();
    if (m.kind === 'saved' && m.tab !== e.tabId) savedListeners.forEach((f) => { try { f(m.pid, m.rev, m.tab); } catch { /* listener errors never break the channel */ } });
  };
}

/** Tests: substitute storage / channel / clock / tab id (null = the browser defaults again). */
export function __setTabLockEnv(next: Partial<Env> | null): void {
  if (env?.channel && env.channel.onmessage) env.channel.onmessage = null;
  env = next ? { storage: next.storage ?? null, channel: next.channel ?? null, now: next.now ?? (() => Date.now()), tabId: next.tabId ?? randomId() } : null;
  if (env) wire(env);
  held.clear();
  bump();
}

export const thisTabId = (): string => E().tabId;

function bump() {
  version += 1;
  listeners.forEach((f) => { try { f(); } catch { /* ignore */ } });
}

/** useSyncExternalStore pair: repaint when a lease is taken / renewed / dropped in any tab. */
export function subscribeTabLock(cb: () => void): () => void {
  E();
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
export const tabLockVersion = (): number => version;

const keyOf = (pid: string) => `${LOCK_PREFIX}${pid}`;

function readLease(pid: string): TabLease | null {
  const s = E().storage;
  if (!s) return null;
  try {
    const raw = s.getItem(keyOf(pid));
    if (!raw) return null;
    const l = JSON.parse(raw) as TabLease;
    return l && typeof l.tab === 'string' && typeof l.until === 'number' ? l : null;
  } catch { return null; }
}

/** Repaint once the other tab's lease runs out (a tab closed mid-run never pings). */
function scheduleExpiry(l: TabLease) {
  if (expiryTimer) clearTimeout(expiryTimer);
  const wait = Math.max(50, l.until - E().now() + 50);
  if (typeof setTimeout === 'function') expiryTimer = setTimeout(() => { expiryTimer = null; bump(); }, wait);
}

/**
 * This tab is loading the result another tab just saved (stores/pipelineStore adoptNewerDraft): until it is shown,
 * Run stays off here too — otherwise the moment between the other tab's lock release and this tab's reload would
 * quote (and pay) its run once more.
 */
const adopting = new Map<string, number>();
export function setAdopting(pid: string, on: boolean): void {
  const n = (adopting.get(pid) ?? 0) + (on ? 1 : -1);
  if (n > 0) adopting.set(pid, n); else adopting.delete(pid);
  bump();
}

/** Another tab of this browser is running something on this project (its live lease), else null. */
export function otherTabRun(pid: string | null | undefined): TabLease | null {
  if (!pid) return null;
  const e = E();
  if (adopting.has(pid) && !held.has(pid)) return { tab: e.tabId, what: 'showing its result here', until: Number.MAX_SAFE_INTEGER };
  const l = readLease(pid);
  if (!l || l.tab === e.tabId || l.until <= e.now()) return null;
  scheduleExpiry(l);
  return l;
}

/** Plain words for the UI: "Running in another tab" (+ what, when known). */
export const RUNNING_ELSEWHERE = 'Running in another tab';
export function elsewhereLine(l: TabLease | null): string {
  return l ? `${RUNNING_ELSEWHERE}${l.what ? ` (${l.what})` : ''} — Run is off here until it finishes, so nothing is paid twice` : '';
}

interface Held { count: number; timer: ReturnType<typeof setInterval> | null; what: string }
const held = new Map<string, Held>();

function writeLease(pid: string, what: string): boolean {
  const e = E();
  if (!e.storage) return true;  // no storage (SSR / locked-down browser): one tab only, nothing to share
  try {
    e.storage.setItem(keyOf(pid), JSON.stringify({ tab: e.tabId, what, until: e.now() + LEASE_MS } satisfies TabLease));
    // Read back: two tabs racing the same millisecond — the one whose write stuck holds it.
    return readLease(pid)?.tab === e.tabId;
  } catch { return true; }
}

function ping(pid: string) {
  try { E().channel?.postMessage({ kind: 'lock', pid } satisfies Msg); } catch { /* closed channel */ }
}

/**
 * Take the run lock of `pid` for this tab. Returns the release function, or null when another tab holds a live lease
 * (nothing may be sent). Re-entrant inside one tab (runAll → runNode → board runs share it).
 */
export function acquireRunLock(pid: string | null | undefined, what = ''): (() => void) | null {
  if (!pid) return () => {};
  if (otherTabRun(pid)) return null;
  const h = held.get(pid);
  if (h) { h.count += 1; return once(() => release(pid)); }
  if (!writeLease(pid, what)) return null;
  const timer = typeof setInterval === 'function' ? setInterval(() => { writeLease(pid, what); }, RENEW_MS) : null;
  held.set(pid, { count: 1, timer, what });
  ping(pid);
  bump();
  return once(() => release(pid));
}

function once(f: () => void): () => void {
  let done = false;
  return () => { if (!done) { done = true; f(); } };
}

function release(pid: string) {
  const h = held.get(pid);
  if (!h) return;
  h.count -= 1;
  if (h.count > 0) return;
  if (h.timer) clearInterval(h.timer);
  held.delete(pid);
  const e = E();
  try { if (readLease(pid)?.tab === e.tabId) e.storage?.removeItem(keyOf(pid)); } catch { /* ignore */ }
  ping(pid);
  bump();
}

/** This tab holds the lock of `pid` (tests / UI). */
export const holdsRunLock = (pid: string): boolean => held.has(pid);

/** Tell the other tabs that this tab just saved draft revision `rev` of `pid`. */
export function announceSaved(pid: string, rev: number): void {
  try { E().channel?.postMessage({ kind: 'saved', pid, rev, tab: E().tabId } satisfies Msg); } catch { /* ignore */ }
}

/** Another tab saved a newer draft revision. */
export function onDraftSaved(cb: (pid: string, rev: number, tab: string) => void): () => void {
  E();
  savedListeners.add(cb);
  return () => { savedListeners.delete(cb); };
}

// ── Draft revisions (pure helpers shared by the store and pages/api/workspace/save.ts) ─────────────────────────────

/** The revision a draft file starts with: `{"rev":N,…` (first bytes only — drafts can be many MB). 0 = none. */
export function revFromHead(head: string): number {
  const m = /^\{"rev":(\d+)[,}]/.exec(head);
  return m ? Number(m[1]) : 0;
}

/** A save based on revision `base` may replace the draft at revision `onDisk` (undefined base = an older client). */
export function saveAllowed(base: unknown, onDisk: number): boolean {
  if (typeof base !== 'number' || !Number.isFinite(base)) return true;
  return base >= onDisk;
}

/** The serialized cache entry with a new revision, without re-serializing the (big) payload. */
export function withRevPrefix(serialized: string, rev: number): string {
  return serialized.replace(/^\{"rev":\d+,/, `{"rev":${rev},`);
}

export interface VersionsCarry<N> { nodes: N[]; carried: number }
/**
 * Adopting a newer draft never drops a version this tab made since its last load / save (`known` = version ids the
 * tab had then): those are put back on the same card (newest first) when the newer draft lacks them.
 */
export function carryOwnNewVersions<N extends { id: string; variants: { id: string }[] }>(disk: N[], local: N[], known: ReadonlySet<string>): VersionsCarry<N> {
  const localById = new Map(local.map((n) => [n.id, n]));
  let carried = 0;
  const nodes = disk.map((d) => {
    const l = localById.get(d.id);
    if (!l) return d;
    const onDisk = new Set(d.variants.map((v) => v.id));
    const mine = l.variants.filter((v) => !known.has(v.id) && !onDisk.has(v.id));
    if (!mine.length) return d;
    carried += mine.length;
    return { ...d, variants: [...mine, ...d.variants] };
  });
  return { nodes, carried };
}
