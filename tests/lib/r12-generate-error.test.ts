// R12 R4 — /api/pipeline/generate answers a model failure STRUCTURED: { error, code, tried, suggestion }.
// Google is mocked (no paid calls); auth + the spend ledger are stubbed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';

vi.mock('@/lib/auth/requestAuth', () => ({
  withPrincipal: (handler: (req: unknown, res: unknown, p: unknown) => unknown) =>
    (req: unknown, res: unknown) => handler(req, res, { kind: 'local' }),
}));
vi.mock('@/lib/usage/ledger', () => ({ recordUsage: vi.fn(async () => undefined) }));

import handler from '@/pages/api/pipeline/generate';
import { apiErrorFrom, modelFailureOf } from '@/lib/pipeline/runState';

const realFetch = globalThis.fetch;
const reply = (status: number, json: unknown) => ({ ok: status < 400, status, json: async () => json }) as Response;

function run(body: Record<string, unknown>) {
  const req = { method: 'POST', body, headers: {}, socket: {} } as unknown as NextApiRequest;
  let status = 0;
  let payload: any;
  const res = { status: (code: number) => { status = code; return { json: (b: unknown) => { payload = b; } }; } } as unknown as NextApiResponse;
  return Promise.resolve(handler(req, res)).then(() => ({ status, payload }));
}

let generateCalls = 0;
beforeEach(() => { generateCalls = 0; });
afterEach(() => { globalThis.fetch = realFetch; });

describe('pipeline/generate · R4 model-unavailable shape', () => {
  it('every model missing → 502 with code, tried (deduped, in order) and a suggestion; error text kept', async () => {
    globalThis.fetch = vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.includes(':generateContent')) { generateCalls += 1; return reply(404, { error: { message: 'model not found' } }); }
      return reply(200, { models: [] });
    }) as unknown as typeof fetch;
    const { status, payload } = await run({ kind: 'image', prompt: 'a lighthouse', apiKey: 'k', model: 'gemini-3.1-flash-image' });
    expect(status).toBe(502);
    expect(payload.code).toBe('model-unavailable');
    expect(payload.error).toMatch(/^Model unavailable \(gemini-3\.1-flash-image, /);
    expect(payload.tried[0]).toBe('gemini-3.1-flash-image');
    expect(new Set(payload.tried).size).toBe(payload.tried.length);
    expect(payload.tried).toHaveLength(generateCalls);
    expect(payload.suggestion).toMatch(/Pick another model/);
    // The client reads it without parsing the sentence.
    expect(modelFailureOf(apiErrorFrom('/api/pipeline/generate', status, payload))?.tried).toEqual(payload.tried);
  });

  it('a bad key stays a plain 403 (no model code)', async () => {
    globalThis.fetch = vi.fn(async () => reply(403, { error: { message: 'API key not valid' } })) as unknown as typeof fetch;
    const { status, payload } = await run({ kind: 'text', prompt: 'hi', apiKey: 'k' });
    expect(status).toBe(403);
    expect(payload.code).toBeUndefined();
  });

  it('a network failure is not reported as a model failure', async () => {
    globalThis.fetch = vi.fn(async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    const { status, payload } = await run({ kind: 'text', prompt: 'hi', apiKey: 'k' });
    expect(status).toBe(502);
    expect(payload).toEqual({ error: 'offline' });
  });
});
