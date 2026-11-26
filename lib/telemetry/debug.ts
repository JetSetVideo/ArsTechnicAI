/**
 * Debug mode — performance facts for agents (and the DebugHud).
 *
 * On when `?debug=1` (persisted to localStorage) or localStorage['ars-debug']==='1';
 * `?debug=0` turns it off. When off, nothing is observed and nothing is allocated:
 * installDebug() returns null and no PerformanceObserver is created.
 *
 * Agents read `window.__ars.debug.snapshot()` (plain JSON) — long tasks, LCP, CLS,
 * INP-ish (worst event-timing durations), heap, DOM node count, React render
 * counts (from useW5H/countRender), plus W5H client stats.
 */

import { getW5H } from './w5h';

export const DEBUG_KEY = 'ars-debug';
const MAX_SAMPLES = 200;

// ─── Pure helpers (unit-tested) ───────────────────────────────────────────

/** p50/p95/max over a sample list (nearest-rank). */
export function summarize(values: number[]): { n: number; p50: number; p95: number; max: number } {
  if (!values.length) return { n: 0, p50: 0, p95: 0, max: 0 };
  const s = [...values].sort((a, b) => a - b);
  const rank = (p: number) => s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))];
  const r = (x: number) => Math.round(x * 10) / 10;
  return { n: s.length, p50: r(rank(0.5)), p95: r(rank(0.95)), max: r(s[s.length - 1]) };
}

/** CLS per web-vitals: largest session window (gap < 1 s, window ≤ 5 s) of shifts without recent input. */
export function clsFromShifts(shifts: { value: number; startTime: number; hadRecentInput?: boolean }[]): number {
  let best = 0;
  let cur = 0;
  let first = -Infinity;
  let last = -Infinity;
  for (const s of shifts) {
    if (s.hadRecentInput) continue;
    if (s.startTime - last < 1000 && s.startTime - first < 5000) {
      cur += s.value;
    } else {
      cur = s.value;
      first = s.startTime;
    }
    last = s.startTime;
    best = Math.max(best, cur);
  }
  return Math.round(best * 10000) / 10000;
}

export function debugFlag(search: string, stored: string | null): boolean {
  let q: string | null = null;
  try { q = new URLSearchParams(search).get('debug'); } catch { /* ignore */ }
  if (q === '1' || q === 'true') return true;
  if (q === '0' || q === 'false') return false;
  return stored === '1';
}

// ─── Render counts (cheap: a Map increment, and only when debug is on) ────

let debugOn = false;
const renders = new Map<string, number>();
/** Called from useW5H on every render; a single boolean check when debug is off. */
export function countRender(name: string): void {
  if (!debugOn) return;
  renders.set(name, (renders.get(name) ?? 0) + 1);
}

// ─── Browser collector ────────────────────────────────────────────────────

export interface DebugSnapshot {
  at: number;
  route: string;
  uptimeMs: number;
  nav?: { dclMs: number; loadMs: number; ttfbMs: number };
  paint: { fcpMs?: number; lcpMs?: number; lcpElement?: string };
  cls: number;
  longTasks: { count: number; totalMs: number; summary: ReturnType<typeof summarize>; recent: { at: number; ms: number }[] };
  inp: { worstMs: number; summary: ReturnType<typeof summarize>; worst: { name: string; ms: number; target?: string }[] };
  heap?: { usedMB: number; totalMB: number; limitMB: number };
  dom: { nodes: number; maxDepthSample?: number };
  renders: Record<string, number>;
  w5h?: { stats: unknown; ringSize: number; intent: unknown; actor: unknown };
  unsupported: string[];
}

export interface DebugApi {
  snapshot(): DebugSnapshot;
  reset(): void;
  stop(): void;
}

let api: DebugApi | null = null;

export function isDebugOn(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  let stored: string | null = null;
  try { stored = window.localStorage.getItem(DEBUG_KEY); } catch { /* ignore */ }
  return debugFlag(window.location.search, stored);
}

function label(node: unknown): string | undefined {
  const el = node as Element | null | undefined;
  if (!el || typeof el.tagName !== 'string') return undefined;
  const id = el.id ? `#${el.id}` : '';
  const cls = typeof el.className === 'string' && el.className ? `.${el.className.split(/\s+/)[0]}` : '';
  return `${el.tagName.toLowerCase()}${id}${cls}`.slice(0, 80);
}

/** Starts collectors when debug mode is on; returns null (and does nothing) otherwise. */
export function installDebug(): DebugApi | null {
  if (api) return api;
  if (!isDebugOn()) return null;
  // Persist ?debug=1 so the next navigation stays in debug mode.
  try {
    const q = new URLSearchParams(window.location.search).get('debug');
    if (q === '1') window.localStorage.setItem(DEBUG_KEY, '1');
    if (q === '0') window.localStorage.removeItem(DEBUG_KEY);
  } catch { /* ignore */ }
  debugOn = true;

  const longTasks: { at: number; ms: number }[] = [];
  const events: { name: string; ms: number; target?: string }[] = [];
  const shifts: { value: number; startTime: number; hadRecentInput?: boolean }[] = [];
  let lcp: { ms: number; el?: string } | undefined;
  const observers: PerformanceObserver[] = [];
  const unsupported: string[] = [];
  const w = getW5H();

  const observe = (type: string, cb: (entries: PerformanceEntry[]) => void, extra: Record<string, unknown> = {}) => {
    try {
      const po = new PerformanceObserver((list) => cb(list.getEntries()));
      po.observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
      observers.push(po);
    } catch {
      unsupported.push(type);
    }
  };
  const push = <T,>(arr: T[], v: T) => { arr.push(v); if (arr.length > MAX_SAMPLES) arr.shift(); };

  observe('longtask', (es) => es.forEach((e) => {
    push(longTasks, { at: Math.round(e.startTime), ms: Math.round(e.duration) });
    if (e.duration >= 100) w?.track({ action: 'perf.longtask', stream: 'perf', durationMs: e.duration, detail: { at: Math.round(e.startTime) } });
  }));
  observe('largest-contentful-paint', (es) => {
    const last = es[es.length - 1] as PerformanceEntry & { element?: Element; renderTime?: number; loadTime?: number };
    if (last) lcp = { ms: Math.round(last.startTime), el: label(last.element) };
  });
  observe('layout-shift', (es) => es.forEach((e) => {
    const s = e as PerformanceEntry & { value: number; hadRecentInput: boolean };
    push(shifts, { value: s.value, startTime: s.startTime, hadRecentInput: s.hadRecentInput });
  }));
  observe('event', (es) => es.forEach((e) => {
    const ev = e as PerformanceEntry & { target?: Node | null; interactionId?: number };
    if (ev.interactionId === 0) return; // only real interactions count toward INP
    push(events, { name: e.name, ms: Math.round(e.duration), target: label(ev.target) });
    if (e.duration >= 200) w?.track({ action: 'perf.slow-interaction', stream: 'perf', durationMs: e.duration, detail: { event: e.name, target: label(ev.target) } });
  }), { durationThreshold: 16 });

  const t0 = Date.now() - performance.now();
  const self: DebugApi = {
    snapshot() {
      const navE = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const fcp = performance.getEntriesByName('first-contentful-paint')[0];
      const mem = (performance as Performance & { memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
      const mb = (b: number) => Math.round((b / 1048576) * 10) / 10;
      const ltMs = longTasks.map((l) => l.ms);
      const evMs = events.map((e) => e.ms);
      const worst = [...events].sort((a, b) => b.ms - a.ms).slice(0, 5);
      return {
        at: Date.now(),
        route: window.location.pathname,
        uptimeMs: Math.round(Date.now() - t0),
        nav: navE ? { dclMs: Math.round(navE.domContentLoadedEventEnd), loadMs: Math.round(navE.loadEventEnd), ttfbMs: Math.round(navE.responseStart) } : undefined,
        paint: { fcpMs: fcp ? Math.round(fcp.startTime) : undefined, lcpMs: lcp?.ms, lcpElement: lcp?.el },
        cls: clsFromShifts(shifts),
        longTasks: { count: longTasks.length, totalMs: ltMs.reduce((a, b) => a + b, 0), summary: summarize(ltMs), recent: longTasks.slice(-10) },
        inp: { worstMs: worst[0]?.ms ?? 0, summary: summarize(evMs), worst },
        heap: mem ? { usedMB: mb(mem.usedJSHeapSize), totalMB: mb(mem.totalJSHeapSize), limitMB: mb(mem.jsHeapSizeLimit) } : undefined,
        dom: { nodes: document.getElementsByTagName('*').length },
        renders: Object.fromEntries(renders),
        w5h: w ? { stats: w.stats(), ringSize: w.events().length, intent: w.getIntent(), actor: w.getActor() } : undefined,
        unsupported: [...unsupported],
      };
    },
    reset() {
      longTasks.length = 0;
      events.length = 0;
      shifts.length = 0;
      renders.clear();
    },
    stop() {
      observers.forEach((o) => o.disconnect());
      debugOn = false;
      api = null;
    },
  };
  api = self;
  const ars = ((window as unknown as { __ars?: Record<string, unknown> }).__ars ??= {});
  ars.debug = self;
  return self;
}
