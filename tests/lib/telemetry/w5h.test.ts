import { describe, it, expect } from 'vitest';
import {
  createW5H, buildEvent, redact, RingBuffer, parseActor, formatActor, readActor,
  describeElement, surfaceOf, capEvent, eventBytes, w5h, takeNew, batchSize, MAX_POST_BYTES, MAX_BEACON_BYTES,
  type W5HEnv, type BuildContext, type ElementLike,
} from '@/lib/telemetry/w5h';
import { summarize, clsFromShifts, debugFlag } from '@/lib/telemetry/debug';
import { W5H_LIMITS, type W5HEvent } from '@/lib/telemetry/types';

const SIX = ['when', 'where', 'what', 'why', 'how', 'who'] as const;

function fakeEnv(over: Partial<W5HEnv> = {}) {
  let t = 1_700_000_000_000;
  let p = 100;
  const sent: W5HEvent[][] = [];
  const beacons: W5HEvent[][] = [];
  const env: W5HEnv = {
    now: () => t,
    perfNow: () => p,
    route: () => '/home',
    viewport: () => ({ w: 1440, h: 900, dpr: 2 }),
    send: async (events) => { sent.push(events); return { ok: true, accepted: events.length, rejected: 0 }; },
    beacon: (events) => { beacons.push(events); return true; },
    session: 'sess-1',
    random: () => 0.5,
    ...over,
  };
  return { env, sent, beacons, tick: (ms: number) => { t += ms; p += ms; } };
}

function assertComplete(ev: W5HEvent) {
  expect(ev.v).toBe(1);
  expect(typeof ev.id).toBe('string');
  expect(ev.id.length).toBeGreaterThan(0);
  expect(['user', 'agent', 'perf', 'error']).toContain(ev.stream);
  for (const k of SIX) expect(ev[k], `missing ${k}`).toBeTruthy();
  expect(typeof ev.when.ts).toBe('number');
  expect(ev.where.route).toBeTruthy();
  expect(ev.where.surface).toBeTruthy();
  expect(ev.what.action).toBeTruthy();
  expect(ev.why.intent).toBeTruthy();
  expect(['ok', 'noop', 'error', 'cancel']).toContain(ev.how.outcome);
  expect(['user', 'agent']).toContain(ev.who.actor);
  expect(ev.who.session).toBeTruthy();
}

function el(attrs: Record<string, string>, text = '', surface?: string, tag = 'BUTTON'): ElementLike {
  const host: ElementLike | null = surface ? { getAttribute: (n) => (n === 'data-surface' ? surface : null) } : null;
  return {
    tagName: tag,
    textContent: text,
    getAttribute: (n) => attrs[n] ?? null,
    closest: (sel) => (sel === '[data-surface]' ? host : null),
  };
}

describe('schema completeness', () => {
  it('every event carries all six keys, even from a bare action', () => {
    const { env } = fakeEnv();
    const c = createW5H(env);
    const evs = [
      c.track({ action: 'x' }),
      c.track({ action: 'y', outcome: 'cancel', stream: 'perf' }),
      c.track({ action: 'z', error: new Error('boom') }),
      c.span('s').end(),
    ];
    for (const ev of evs) assertComplete(ev!);
    expect(evs[2]!.stream).toBe('error');
    expect(evs[2]!.how).toMatchObject({ outcome: 'error', error: 'Error: boom' });
  });

  it('buildEvent is pure and fills defaults', () => {
    const ctx: BuildContext = { id: 'i1', ts: 5, route: '', defaultSurface: '', intent: { intent: '' }, who: { actor: 'user' }, session: 's' };
    const ev = buildEvent({ action: 'a' }, ctx);
    assertComplete(ev);
    expect(ev.where).toEqual({ route: '/', surface: 'app' });
    expect(ev.why.intent).toBe('browse');
  });

  it('WHERE: surface from closest [data-surface], element from aria-label then text', () => {
    const { env } = fakeEnv();
    const c = createW5H(env);
    const a = c.track({ action: 'click', target: el({ 'aria-label': 'Close dialog' }, 'X', 'create-project-modal') })!;
    expect(a.where).toMatchObject({ route: '/home', surface: 'create-project-modal', element: 'Close dialog', viewport: { w: 1440, h: 900, dpr: 2 } });
    expect(describeElement(el({}, '  New   Project '))).toBe('New Project');
    expect(describeElement(el({}, 'typed secret', undefined, 'INPUT'))).toBe('input');
    expect(surfaceOf(el({}))).toBeUndefined();
    // explicit surface wins over DOM
    expect(c.track({ action: 'k', surface: 'dash', target: el({}, 't', 'modal') })!.where.surface).toBe('dash');
  });

  it('WHEN: epoch ts plus sinceLoadMs', () => {
    const { env } = fakeEnv();
    const ev = createW5H(env).track({ action: 'x' })!;
    expect(ev.when).toEqual({ ts: 1_700_000_000_000, sinceLoadMs: 100 });
  });

  it('ids are unique', () => {
    const c = createW5H(fakeEnv().env);
    const ids = new Set(Array.from({ length: 300 }, () => c.track({ action: 'x' })!.id));
    expect(ids.size).toBe(300);
  });
});

describe('redaction', () => {
  it('drops secrets by key and by value shape', () => {
    const out = redact({
      apiKey: 'abc', password: 'p', Authorization: 'Bearer x', token: 't', nested: { geminiApiKey: 'zzz', ok: 1 },
      note: 'used sk-ant-abcdefghijklmnopqrstuvwx and AIzaSyA1234567890abcdefghijk',
      url: 'https://x.test/a?token=SECRET&page=2',
      header: 'Bearer abcdefghijklmnop',
    }) as Record<string, any>;
    expect(out.apiKey).toBe('[redacted]');
    expect(out.password).toBe('[redacted]');
    expect(out.Authorization).toBe('[redacted]');
    expect(out.token).toBe('[redacted]');
    expect(out.nested).toEqual({ geminiApiKey: '[redacted]', ok: 1 });
    expect(out.note).not.toMatch(/sk-ant|AIza/);
    expect(out.url).toBe('https://x.test/a?token=[redacted]&page=2');
    expect(out.header).not.toContain('abcdefghijklmnop');
    expect(JSON.stringify(out)).not.toMatch(/SECRET|zzz/);
  });

  it('replaces data: URLs, truncates long strings, caps arrays/keys/depth, survives cycles', () => {
    const big = 'data:image/png;base64,' + 'A'.repeat(100_000);
    const cyc: any = { a: 1 };
    cyc.self = cyc;
    const many = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`k${i}`, i]));
    const out = redact({ img: big, long: 'x'.repeat(1000), arr: Array.from({ length: 50 }, (_, i) => i), cyc, many, deep: { a: { b: { c: { d: { e: 1 } } } } }, fn: () => 1 }) as Record<string, any>;
    expect(out.img).toBe(`[data-url image/png ${big.length}b]`);
    expect(out.long.length).toBeLessThan(300);
    expect(out.arr).toHaveLength(21);
    expect(out.cyc.self).toBe('[cycle]');
    expect(Object.keys(out.many)).toHaveLength(W5H_LIMITS.maxDetailKeys); // incl. the '…' marker
    expect(JSON.stringify(out.deep)).toContain('[depth]');
    expect('fn' in out).toBe(false);
  });

  it('track() redacts detail and error; events stay under maxEventBytes', () => {
    const c = createW5H(fakeEnv().env);
    const ev = c.track({ action: 'gen', detail: { apiKey: 'k', src: 'data:image/png;base64,AAAA' }, error: 'failed with key sk-abcdefghijklmnopqrstuvwxyz' })!;
    expect(ev.what.detail).toEqual({ apiKey: '[redacted]', src: '[data-url image/png 26b]' });
    expect(ev.how.error).not.toContain('sk-abc');
    const huge = c.track({ action: 'h', detail: Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`k${i}`, 'y'.repeat(250)])) })!;
    expect(eventBytes(huge)).toBeLessThanOrEqual(W5H_LIMITS.maxEventBytes);
    expect(huge.what.detail).toMatchObject({ truncated: true });
  });

  it('store limits: ≤ maxDetailKeys even with parentId; intent/name/surface ≤ 128 chars', () => {
    const c = createW5H(fakeEnv().env);
    c.setIntent('i'.repeat(300), 's'.repeat(300));
    c.setActor({ actor: 'agent', name: 'n'.repeat(300) });
    const s = c.span('big');
    const ev = s.track({ action: 'a', surface: 'x'.repeat(300), detail: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, i])) })!;
    expect(Object.keys(ev.what.detail!).length).toBeLessThanOrEqual(W5H_LIMITS.maxDetailKeys);
    expect(ev.what.detail!.parentId).toBe(s.id);
    for (const v of [ev.why.intent, ev.why.step!, ev.who.name!, ev.where.surface]) expect(v.length).toBeLessThanOrEqual(128);
  });

  it('capEvent leaves small events untouched', () => {
    const ev = createW5H(fakeEnv().env).track({ action: 'a', detail: { x: 1 } })!;
    expect(capEvent(ev)).toBe(ev);
  });
});

describe('ring buffer', () => {
  it('keeps the last N in order', () => {
    const r = new RingBuffer<number>(3);
    [1, 2, 3, 4, 5].forEach((n) => r.push(n));
    expect(r.toArray()).toEqual([3, 4, 5]);
    expect(r.size).toBe(3);
  });

  it('client ring caps at 500 by default', () => {
    const c = createW5H(fakeEnv({ send: undefined }).env);
    for (let i = 0; i < 620; i++) c.track({ action: `a${i}` });
    const evs = c.events();
    expect(evs).toHaveLength(500);
    expect(evs[0].what.action).toBe('a120');
    expect(evs[499].what.action).toBe('a619');
  });
});

describe('batching and transport', () => {
  it('flush sends queued events in ≤200 batches and empties the queue', async () => {
    const { env, sent } = fakeEnv();
    const c = createW5H(env, { maxBatch: 200 });
    for (let i = 0; i < 150; i++) c.track({ action: 'x' });
    expect(sent).toHaveLength(0);
    await c.flush();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toHaveLength(150);
    expect(c.stats()).toMatchObject({ sent: 150, queued: 0 });
  });

  it('auto-flushes when the queue reaches maxBatch', async () => {
    const { env, sent } = fakeEnv();
    const c = createW5H(env);
    for (let i = 0; i < 200; i++) c.track({ action: 'x' });
    await Promise.resolve();
    expect(sent[0]).toHaveLength(W5H_LIMITS.maxBatch);
  });

  it('timer flushes every interval via env.setInterval', () => {
    let fn: (() => void) | null = null;
    let ms = 0;
    const { env, sent } = fakeEnv({ setInterval: (f, m) => { fn = f; ms = m; return 1; }, clearInterval: () => { fn = null; } });
    const c = createW5H(env);
    c.start();
    expect(ms).toBe(5000);
    c.track({ action: 'x' });
    fn!();
    expect(sent).toHaveLength(1);
    c.stop();
    expect(fn).toBeNull();
  });

  it('failed flush re-queues the same ids (idempotent retry) and backs off', async () => {
    let fail = true;
    const { env, sent, tick } = fakeEnv();
    const send = env.send!;
    env.send = async (evs) => (fail ? { ok: false } : send(evs));
    const c = createW5H(env);
    const ids = [c.track({ action: 'a' })!.id, c.track({ action: 'b' })!.id];
    expect((await c.flush()).ok).toBe(false);
    expect(c.stats()).toMatchObject({ queued: 2, failures: 1 });
    fail = false;
    expect((await c.flush()).ok).toBe(false); // still inside backoff
    tick(60_000);
    await c.flush();
    expect(sent[0].map((e) => e.id)).toEqual(ids);
    expect(c.stats().queued).toBe(0);
  });

  it('flushBeacon drains the queue (pagehide path) in ≤maxBatch chunks', () => {
    // send undefined: isolate the beacon path from the size-triggered auto-flush.
    const { env, beacons } = fakeEnv({ send: undefined });
    const c = createW5H(env, { maxBatch: 50 });
    for (let i = 0; i < 120; i++) c.track({ action: 'x' });
    expect(c.flushBeacon()).toBe(true);
    expect(beacons.map((b) => b.length)).toEqual([50, 50, 20]);
    expect(c.stats().queued).toBe(0);
  });

  it('batches respect byte budgets: POST ≤ 900 KB (store 413s at 1 MB), beacon ≤ 60 KB', async () => {
    const { env, sent, beacons } = fakeEnv();
    const c = createW5H(env, { maxBatch: 1000 });
    const fat = () => c.track({ action: 'fat', detail: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, 'y'.repeat(200)])) });
    for (let i = 0; i < 199; i++) fat();
    await c.flush();
    expect(JSON.stringify({ events: sent[0] }).length).toBeLessThanOrEqual(MAX_POST_BYTES);
    expect(sent[0].length).toBeLessThan(199);
    for (let i = 0; i < 20; i++) fat();
    c.flushBeacon();
    for (const b of beacons) expect(JSON.stringify({ events: b }).length).toBeLessThanOrEqual(MAX_BEACON_BYTES);
    expect(batchSize([], 10, 10)).toBe(0);
  });

  it('honours 429 Retry-After as the minimum backoff', async () => {
    const { env, tick, sent } = fakeEnv();
    env.send = async () => ({ ok: false, retryAfterMs: 120_000 });
    const c = createW5H(env);
    c.track({ action: 'a' });
    expect((await c.flush()).retryAfterMs).toBe(120_000);
    env.send = async (evs) => { sent.push(evs); return { ok: true, accepted: evs.length }; };
    tick(60_000);
    await c.flush();
    expect(sent).toHaveLength(0);
    tick(61_000);
    await c.flush();
    expect(sent).toHaveLength(1);
  });

  it('queue is bounded (back-pressure drops oldest)', () => {
    const c = createW5H(fakeEnv({ send: undefined }).env, { queueCapacity: 10 });
    for (let i = 0; i < 25; i++) c.track({ action: 'x' });
    expect(c.stats()).toMatchObject({ queued: 10, dropped: 15 });
  });

  it('sampling drops non-error events at rate, never errors', () => {
    const c = createW5H(fakeEnv({ random: () => 0.9 }).env, { sample: { perf: 0.25, user: 0.25 } });
    expect(c.track({ action: 'p', stream: 'perf' })).toBeNull();
    expect(c.track({ action: 'e', outcome: 'error', error: 'x' })).not.toBeNull();
    expect(c.stats().sampledOut).toBe(1);
  });

  it('disabled client records nothing', () => {
    const c = createW5H(fakeEnv().env, { enabled: false });
    expect(c.track({ action: 'x' })).toBeNull();
    expect(c.events()).toHaveLength(0);
  });
});

describe('span', () => {
  it('end() fills how.durationMs and outcome, once', () => {
    const { env, tick } = fakeEnv();
    const c = createW5H(env);
    const s = c.span('project.create', { surface: 'create-project-modal', detail: { formats: ['comic'] } });
    tick(123.4);
    const ev = s.end('ok')!;
    expect(ev.what.action).toBe('project.create');
    expect(ev.how).toMatchObject({ outcome: 'ok', durationMs: 123.4 });
    expect(ev.where.surface).toBe('create-project-modal');
    expect(ev.what.detail).toMatchObject({ formats: ['comic'], spanId: s.id });
    expect(s.end('error')).toBeNull();
  });

  it('children carry parentId (causality)', () => {
    const c = createW5H(fakeEnv().env);
    const s = c.span('modal.session');
    const child = s.track({ action: 'chip.toggle' })!;
    const sub = s.span('upload');
    const subEv = sub.end('cancel')!;
    expect(child.what.detail?.parentId).toBe(s.id);
    expect(subEv.what.detail).toMatchObject({ parentId: s.id, spanId: sub.id });
    expect(subEv.how.outcome).toBe('cancel');
  });
});

describe('actor (WHO) and intent (WHY) propagation', () => {
  it('setIntent applies to following events; explicit intent overrides without inheriting step', () => {
    const c = createW5H(fakeEnv().env);
    expect(c.track({ action: 'a' })!.why).toEqual({ intent: 'browse' });
    c.setIntent('create-project', 'choose-format');
    expect(c.track({ action: 'b' })!.why).toEqual({ intent: 'create-project', step: 'choose-format' });
    expect(c.track({ action: 'c', intent: 'comic-ww2' })!.why).toEqual({ intent: 'comic-ww2' });
  });

  it('setActor marks agent sessions; stream defaults to agent, input to programmatic', () => {
    const c = createW5H(fakeEnv().env);
    expect(c.track({ action: 'a' })!.who).toEqual({ actor: 'user', session: 'sess-1' });
    c.setActor({ actor: 'agent', name: 'cartographer' });
    const ev = c.track({ action: 'b' })!;
    expect(ev.who).toEqual({ actor: 'agent', name: 'cartographer', session: 'sess-1' });
    expect(ev.stream).toBe('agent');
    expect(ev.how.input).toBe('programmatic');
  });

  it('HOW input comes from the last input event within 1 s', () => {
    const { env, tick } = fakeEnv();
    const c = createW5H(env);
    c.setInput('keyboard');
    expect(c.track({ action: 'a' })!.how.input).toBe('keyboard');
    tick(1500);
    expect(c.track({ action: 'b' })!.how.input).toBeUndefined();
    expect(c.track({ action: 'c', input: 'touch' })!.how.input).toBe('touch');
  });

  it('parseActor / readActor: ?actor= wins over localStorage, default user', () => {
    expect(parseActor('agent:optimiser')).toEqual({ actor: 'agent', name: 'optimiser' });
    expect(parseActor('cartographer')).toEqual({ actor: 'agent', name: 'cartographer' });
    expect(parseActor('user')).toEqual({ actor: 'user' });
    expect(parseActor('{"actor":"agent","name":"x"}')).toEqual({ actor: 'agent', name: 'x' });
    expect(parseActor('')).toBeNull();
    expect(readActor('?actor=agent:breaker', 'agent:other')).toEqual({ actor: 'agent', name: 'breaker' });
    expect(readActor('', 'agent:other')).toEqual({ actor: 'agent', name: 'other' });
    expect(readActor('', null)).toEqual({ actor: 'user' });
    expect(formatActor({ actor: 'agent', name: 'n' })).toBe('agent:n');
  });

  it('subscribe sees every tracked event', () => {
    const c = createW5H(fakeEnv().env);
    const seen: string[] = [];
    const off = c.subscribe((e) => seen.push(e.what.action));
    c.track({ action: 'a' });
    off();
    c.track({ action: 'b' });
    expect(seen).toEqual(['a']);
  });
});

describe('archivist contract (lib/telemetry/store.ts validate)', () => {
  it('every event the client emits is accepted by the store validator', async () => {
    const { validate } = await import('@/lib/telemetry/store');
    const { env } = fakeEnv({ now: () => Date.now() });
    const c = createW5H(env);
    c.setIntent('create-project', 'open');
    c.setActor({ actor: 'agent', name: 'chronicler-test' });
    const s = c.span('modal.session', { surface: 'create-project-modal' });
    const evs = [
      c.track({ action: 'button.click', target: el({ 'aria-label': 'New Project' }, '', 'dashboard') }),
      s.track({ action: 'chip.toggle', detail: { group: 'format', value: 'comic', on: true } }),
      c.track({ action: 'gen.fail', error: new Error('x'), detail: { apiKey: 'k', img: 'data:image/png;base64,AAA' } }),
      c.track({ action: 'many', detail: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`k${i}`, 'v'.repeat(200)])) }),
      s.end('ok'),
    ];
    for (const ev of evs) {
      const r = validate(ev);
      expect(r.ok, JSON.stringify(r)).toBe(true);
    }
  });
});

describe('store bridge', () => {
  it('takeNew yields only unseen entries, oldest first, stopping at the first seen id', () => {
    const seen = new Set<string>(['a']);
    expect(takeNew([{ id: 'c' }, { id: 'b' }, { id: 'a' }, { id: 'z' }], seen).map((e) => e.id)).toEqual(['b', 'c']);
    expect(takeNew([{ id: 'd' }, { id: 'c' }], seen).map((e) => e.id)).toEqual(['d']);
    expect(takeNew([{ id: 'd' }], seen)).toEqual([]);
  });
});

describe('server safety', () => {
  it('facade is a no-op without a DOM (vitest env = node, no document)', () => {
    expect(w5h.track({ action: 'x' })).toBeNull();
    const s = w5h.span('s');
    expect(s.end()).toBeNull();
    expect(w5h.events()).toEqual([]);
  });
});

describe('debug helpers', () => {
  it('summarize gives nearest-rank p50/p95/max', () => {
    expect(summarize([])).toEqual({ n: 0, p50: 0, p95: 0, max: 0 });
    const s = summarize(Array.from({ length: 100 }, (_, i) => i + 1));
    expect(s).toEqual({ n: 100, p50: 50, p95: 95, max: 100 });
  });

  it('clsFromShifts uses session windows and ignores input-driven shifts', () => {
    expect(clsFromShifts([
      { value: 0.05, startTime: 0 }, { value: 0.05, startTime: 500 },
      { value: 0.5, startTime: 600, hadRecentInput: true },
      { value: 0.02, startTime: 3000 },
    ])).toBe(0.1);
  });

  it('debugFlag: ?debug=1 on, ?debug=0 off, else localStorage', () => {
    expect(debugFlag('?debug=1', null)).toBe(true);
    expect(debugFlag('?debug=0', '1')).toBe(false);
    expect(debugFlag('', '1')).toBe(true);
    expect(debugFlag('', null)).toBe(false);
  });
});
