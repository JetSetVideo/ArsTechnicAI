import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { W5HStore, validate, redactString, parseLogName } from '@/lib/telemetry/store';
import type { W5HEvent } from '@/lib/telemetry/types';

const NOW = Date.UTC(2026, 10, 26, 12, 0, 0);
const DAY = 86_400_000;
let n = 0;

function ev(over: Partial<W5HEvent> & { ts?: number } = {}): W5HEvent {
  const { ts, ...rest } = over;
  return {
    v: 1,
    id: `e-${++n}`,
    stream: 'user',
    when: { ts: ts ?? NOW },
    where: { route: '/home', surface: 'dashboard' },
    what: { action: 'project.create' },
    why: { intent: 'create-project' },
    how: { input: 'mouse', outcome: 'ok' },
    who: { actor: 'user', session: 's1' },
    ...rest,
  };
}

let dir: string;
let store: W5HStore;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'w5h-store-'));
  store = new W5HStore({ dir, now: () => NOW });
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true }); // test-owned temp dir only
});

describe('validate', () => {
  it('accepts a complete event', () => {
    expect(validate(ev(), { now: NOW }).ok).toBe(true);
  });

  it.each(['when', 'where', 'what', 'why', 'how', 'who', 'v', 'id', 'stream'])('rejects a missing %s', (key) => {
    const e = ev() as unknown as Record<string, unknown>;
    delete e[key];
    const r = validate(e, { now: NOW });
    expect(r).toMatchObject({ ok: false, reason: `missing:${key}` });
  });

  it('rejects wrong version, bad stream, bad outcome, path-like id', () => {
    expect(validate({ ...ev(), v: 2 }, { now: NOW })).toMatchObject({ ok: false, reason: 'bad:v' });
    expect(validate({ ...ev(), stream: '../etc' }, { now: NOW })).toMatchObject({ ok: false, reason: 'bad:stream' });
    expect(validate({ ...ev(), how: { outcome: 'maybe' } }, { now: NOW })).toMatchObject({ ok: false, reason: 'bad:how.outcome' });
    expect(validate({ ...ev(), id: '../../x' }, { now: NOW })).toMatchObject({ ok: false, reason: 'bad:id' });
  });

  it('rejects oversize events and too many detail keys', () => {
    const big = ev({ what: { action: 'x', detail: { blob: 'a'.repeat(9000) } } });
    expect(validate(big, { now: NOW })).toMatchObject({ ok: false, reason: 'oversize' });
    const keys = Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`k${i}`, i]));
    expect(validate(ev({ what: { action: 'x', detail: keys } }), { now: NOW })).toMatchObject({ ok: false, reason: 'too-many-detail-keys' });
  });

  it('rejects timestamps outside retention or far in the future', () => {
    expect(validate(ev({ ts: NOW - 31 * DAY }), { now: NOW })).toMatchObject({ ok: false, reason: 'ts-out-of-range' });
    expect(validate(ev({ ts: NOW + 2 * DAY }), { now: NOW })).toMatchObject({ ok: false, reason: 'ts-out-of-range' });
  });

  it('redacts secrets, data URLs and e-mails in detail', () => {
    const r = validate(
      ev({ what: { action: 'x', detail: { apiKey: 'abc', note: 'mail a@b.co img data:image/png;base64,AAAA', nested: { token: 't' } } } }),
      { now: NOW }
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.event.what.detail).toEqual({ apiKey: '[redacted]', note: 'mail [email] img [data-url]', nested: { token: '[redacted]' } });
    expect(r.redacted).toBe(4);
    expect(redactString('Authorization: Bearer abc.def').text).toBe('Authorization: Bearer [redacted]');
  });
});

describe('append + query', () => {
  it('writes one JSON line per event into <stream>-YYYY-MM-DD.jsonl', async () => {
    const r = await store.append([ev(), ev({ stream: 'agent', who: { actor: 'agent', name: 'archivist', session: 'a1' } })]);
    expect(r).toMatchObject({ accepted: 2, duplicate: 0, rejected: [] });
    expect(fs.readdirSync(dir).sort()).toEqual(['agent-2026-11-26.jsonl', 'user-2026-11-26.jsonl']);
    const lines = fs.readFileSync(path.join(dir, 'user-2026-11-26.jsonl'), 'utf8').trim().split('\n');
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!).what.action).toBe('project.create');
  });

  it('reports rejects with id and reason while keeping the good ones', async () => {
    const bad = { ...ev(), why: undefined } as unknown;
    const r = await store.append([ev({ id: 'good' }), { ...(bad as object), id: 'bad-1' }]);
    expect(r.accepted).toBe(1);
    expect(r.rejected).toEqual([{ id: 'bad-1', reason: 'bad:why.intent' }]);
  });

  it('filters by stream, time range, actor, name and intent', async () => {
    await store.append([
      ev({ id: 'u-old', ts: NOW - 2 * DAY }),
      ev({ id: 'u-now', ts: NOW }),
      ev({ id: 'a-1', stream: 'agent', ts: NOW - 1000, why: { intent: 'comic-ww2' }, who: { actor: 'agent', name: 'artist', session: 'x' } }),
      ev({ id: 'a-2', stream: 'agent', ts: NOW, why: { intent: 'build' }, who: { actor: 'agent', name: 'archivist', session: 'x' } }),
    ]);
    const ids = (evs: W5HEvent[]) => evs.map((e) => e.id);
    expect(ids(await store.query({ stream: 'user' }))).toEqual(['u-old', 'u-now']);
    expect(ids(await store.query({ from: NOW - DAY }))).toEqual(['a-1', 'a-2', 'u-now']);
    expect(ids(await store.query({ to: NOW - DAY }))).toEqual(['u-old']);
    expect(ids(await store.query({ actor: 'agent', name: 'artist' }))).toEqual(['a-1']);
    expect(ids(await store.query({ intent: 'build' }))).toEqual(['a-2']);
    expect(ids(await store.query({ stream: ['agent', 'user'], limit: 2 }))).toEqual(['u-old', 'a-1']);
    expect(ids(await store.query({ stream: 'agent', order: 'desc', limit: 1 }))).toEqual(['a-2']);
  });

  it('dedupes by id within a batch, across batches, and after a restart', async () => {
    const e = ev({ id: 'same' });
    expect(await store.append([e, e])).toMatchObject({ accepted: 1, duplicate: 1 });
    expect(await store.append([e])).toMatchObject({ accepted: 0, duplicate: 1 });
    const restarted = new W5HStore({ dir, now: () => NOW });
    expect(await restarted.append([e])).toMatchObject({ accepted: 0, duplicate: 1 });
    expect(await store.query({})).toHaveLength(1);
  });

  it('forgets ids beyond the dedupe window', async () => {
    const small = new W5HStore({ dir, now: () => NOW, dedupeWindow: 2 });
    await small.append([ev({ id: 'x1' }), ev({ id: 'x2' }), ev({ id: 'x3' })]);
    expect(await small.append([ev({ id: 'x1' })])).toMatchObject({ accepted: 1 });
  });

  it('rotates at the injected size threshold with a numeric suffix', async () => {
    const lineBytes = Buffer.byteLength(JSON.stringify(ev({ id: 'r-00' })) + '\n');
    const tiny = new W5HStore({ dir, now: () => NOW, maxFileBytes: lineBytes * 2 });
    await tiny.append([ev({ id: 'r-01' }), ev({ id: 'r-02' }), ev({ id: 'r-03' })]);
    await tiny.append([ev({ id: 'r-04' }), ev({ id: 'r-05' })]);
    const files = fs.readdirSync(dir).sort((a, b) => parseLogName(a)!.segment - parseLogName(b)!.segment);
    expect(files).toEqual(['user-2026-11-26.jsonl', 'user-2026-11-26.1.jsonl', 'user-2026-11-26.2.jsonl']);
    for (const f of files) expect(fs.statSync(path.join(dir, f)).size).toBeLessThanOrEqual(lineBytes * 2);
    expect((await tiny.query({})).map((e) => e.id)).toEqual(['r-01', 'r-02', 'r-03', 'r-04', 'r-05']);
  });

  it('skips malformed lines when reading', async () => {
    await store.append([ev({ id: 'ok-1' })]);
    fs.appendFileSync(path.join(dir, 'user-2026-11-26.jsonl'), '{not json\n');
    await store.append([ev({ id: 'ok-2' })]);
    expect((await store.query({})).map((e) => e.id)).toEqual(['ok-1', 'ok-2']);
  });

  it('stats reports sizes, line counts and expired files without deleting them', async () => {
    await store.append([ev()]);
    fs.writeFileSync(path.join(dir, 'perf-2026-09-01.jsonl'), '{}\n');
    const s = await store.stats({ countLines: true });
    expect(s.totals.files).toBe(2);
    expect(s.files.find((f) => f.stream === 'user')?.lines).toBe(1);
    expect(s.expired).toEqual(['perf-2026-09-01.jsonl']);
    expect(fs.existsSync(path.join(dir, 'perf-2026-09-01.jsonl'))).toBe(true);
  });
});
