// R12 FIX LK1 — /api/nb3/run answers a key that cannot reach Nano Banana 3 STRUCTURED (same shape as
// /api/pipeline/generate), so the card shows "Fix model". Google is mocked (no network); auth + ledger stubbed.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';

vi.mock('@/lib/auth/requestAuth', () => ({
  withPrincipal: (handler: (req: unknown, res: unknown, p: unknown) => unknown) =>
    (req: unknown, res: unknown) => handler(req, res, { kind: 'local' }),
}));
vi.mock('@/lib/usage/ledger', () => ({ recordUsage: vi.fn(async () => undefined) }));

import handler from '@/pages/api/nb3/run';
import { apiErrorFrom, modelFailureOf } from '@/lib/pipeline/runState';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function run(googleStatus: number, googleMessage: string) {
  let calls = 0;
  globalThis.fetch = vi.fn(async () => {
    calls += 1;
    return { ok: false, status: googleStatus, json: async () => ({ error: { message: googleMessage } }) } as Response;
  }) as unknown as typeof fetch;
  const req = { method: 'POST', body: { apiKey: 'test-key', op: { kind: 'edit', prompt: 'make it night' }, image: PNG }, headers: {}, socket: {} } as unknown as NextApiRequest;
  let status = 0;
  let payload: any;
  const res = {
    setHeader: () => undefined,
    status: (code: number) => { status = code; return { json: (b: unknown) => { payload = b; } }; },
  } as unknown as NextApiResponse;
  return Promise.resolve(handler(req, res)).then(() => ({ status, payload, calls }));
}

describe('/api/nb3/run · LK1 model-unavailable shape', () => {
  it('Google 404 "not found" → 502 { error, code, tried, suggestion } → ModelUnavailableError on the client', async () => {
    const { status, payload, calls } = await run(404, 'models/gemini-nano-banana-3 is not found for API version v1beta, or is not supported for generateContent.');
    expect(calls).toBe(1);
    expect(status).toBe(502);
    expect(payload).toMatchObject({ code: 'model-unavailable', tried: ['gemini-nano-banana-3'] });
    expect(payload.error).toMatch(/^Model unavailable \(gemini-nano-banana-3\)\. Use a Google AI Studio key/);
    expect(payload.suggestion).toMatch(/not found/);
    expect(modelFailureOf(apiErrorFrom('Nano Banana 3', status, payload))?.tried).toEqual(['gemini-nano-banana-3']);
  });
  it('a bad key (400 API key not valid) and a quota (429) stay plain — no Fix model', async () => {
    const bad = await run(400, 'API key not valid. Please pass a valid API key.');
    expect(bad.status).toBe(400);
    expect(bad.payload.code).toBeUndefined();
    expect(bad.payload.error).toMatch(/API key not valid/);
    const quota = await run(429, 'Resource has been exhausted (e.g. check quota).');
    expect(quota.status).toBe(429);
    expect(quota.payload.code).toBeUndefined();
  });
});
