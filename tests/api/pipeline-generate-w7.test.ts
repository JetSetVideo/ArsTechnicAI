/**
 * W7 D12/D13 — /api/pipeline/generate with a mocked Google fetch (no paid calls):
 * the key goes in `x-goog-api-key` (never the URL), imageConfig carries a Gemini ratio + imageSize,
 * and the 400 fallback drops imageSize before it drops the aspect ratio.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';

vi.mock('@/lib/auth/requestAuth', () => ({
  withPrincipal: (handler: (req: unknown, res: unknown, p: unknown) => unknown) =>
    (req: unknown, res: unknown) => handler(req, res, { kind: 'local' }),
}));
vi.mock('@/lib/usage/ledger', () => ({ recordUsage: vi.fn(async () => undefined) }));

import handler from '@/pages/api/pipeline/generate';

const KEY = 'test-key-not-real-123';
const PNG = 'iVBORw0KGgo=';

interface Call { url: string; init?: RequestInit; body?: any }
let calls: Call[] = [];
let fetchMock: ReturnType<typeof vi.fn>;
const realFetch = globalThis.fetch;

function ok(json: unknown) {
  return { ok: true, status: 200, json: async () => json } as Response;
}
function fail(status: number, message: string) {
  return { ok: false, status, json: async () => ({ error: { message } }) } as Response;
}
const imageReply = () => ok({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: PNG } }] } }] });

function run(body: Record<string, unknown>) {
  const req = { method: 'POST', body, headers: {}, socket: {} } as unknown as NextApiRequest;
  let status = 0;
  let payload: any;
  const res = {
    status: (code: number) => { status = code; return { json: (b: unknown) => { payload = b; } }; },
  } as unknown as NextApiResponse;
  return Promise.resolve(handler(req, res)).then(() => ({ status, payload }));
}

beforeEach(() => {
  calls = [];
  fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return imageReply();
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => { globalThis.fetch = realFetch; });

const headerKey = (c: Call) => (c.init?.headers as Record<string, string> | undefined)?.['x-goog-api-key'];

describe('pipeline/generate · D13 key handling', () => {
  it('sends the key in x-goog-api-key and never in the URL', async () => {
    const { status } = await run({ kind: 'image', prompt: 'a lighthouse', apiKey: KEY, model: 'gemini-nano-banana-3' });
    expect(status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent');
    expect(calls[0].url).not.toContain(KEY);
    expect(calls[0].url).not.toContain('key=');
    expect(headerKey(calls[0])).toBe(KEY);
  });

  it('ListModels discovery also uses the header', async () => {
    fetchMock.mockImplementation(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.includes(':generateContent')) {
        if (url.includes('gemini-9-flash-image')) return imageReply();
        return fail(404, 'model not found');
      }
      return ok({ models: [{ name: 'models/gemini-9-flash-image', supportedGenerationMethods: ['generateContent'] }] });
    });
    const { status, payload } = await run({ kind: 'image', prompt: 'x', apiKey: KEY });
    expect(status).toBe(200);
    expect(payload.model).toBe('gemini-9-flash-image');
    const list = calls.find((c) => !c.url.includes(':generateContent'))!;
    expect(list.url).not.toContain(KEY);
    expect(headerKey(list)).toBe(KEY);
    for (const c of calls) expect(c.url).not.toContain(KEY);
  });
});

describe('pipeline/generate · D12/D13 imageConfig', () => {
  it('passes a Gemini ratio and imageSize, and reports what was used', async () => {
    const { payload } = await run({ kind: 'image', prompt: 'x', apiKey: KEY, aspectRatio: '3:4', imageSize: '2K' });
    expect(calls[0].body.generationConfig.imageConfig).toEqual({ aspectRatio: '3:4', imageSize: '2K' });
    expect(payload).toMatchObject({ imageSize: '2K', aspectRatio: '3:4' });
  });

  it('maps an old saved 2.39:1 to 21:9', async () => {
    await run({ kind: 'image', prompt: 'x', apiKey: KEY, aspectRatio: '2.39:1' });
    expect(calls[0].body.generationConfig.imageConfig).toEqual({ aspectRatio: '21:9' });
  });

  it('ignores an unknown imageSize and never sends imageConfig on text calls', async () => {
    await run({ kind: 'image', prompt: 'x', apiKey: KEY, imageSize: '16K' });
    expect(calls[0].body.generationConfig.imageConfig).toBeUndefined();
    calls = [];
    fetchMock.mockImplementation(async (input: unknown, init?: RequestInit) => {
      calls.push({ url: String(input), init, body: JSON.parse(String(init!.body)) });
      return ok({ candidates: [{ content: { parts: [{ text: 'hello' }] } }] });
    });
    const { payload } = await run({ kind: 'text', prompt: 'x', apiKey: KEY, aspectRatio: '16:9', imageSize: '2K' });
    expect(calls[0].body.generationConfig.imageConfig).toBeUndefined();
    expect(payload).toEqual({ text: 'hello', dataUrl: undefined, model: 'gemini-3.8-flash' });
  });

  it('on 400 drops imageSize first (keeping the ratio), then imageConfig', async () => {
    let n = 0;
    fetchMock.mockImplementation(async (input: unknown, init?: RequestInit) => {
      calls.push({ url: String(input), init, body: JSON.parse(String(init!.body)) });
      n += 1;
      return n < 3 ? fail(400, 'imageSize is not a valid field') : imageReply();
    });
    const { status, payload } = await run({ kind: 'image', prompt: 'x', apiKey: KEY, model: 'gemini-2.5-flash-image', aspectRatio: '16:9', imageSize: '4K', temperature: 1 });
    expect(status).toBe(200);
    expect(calls.map((c) => c.body.generationConfig.imageConfig)).toEqual([
      { aspectRatio: '16:9', imageSize: '4K' },
      { aspectRatio: '16:9' },
      undefined,
    ]);
    expect(calls[1].body.generationConfig.temperature).toBeUndefined();
    expect(payload.imageSize).toBeUndefined();
  });

  it('a 400 that the ratio-only retry fixes keeps the ratio', async () => {
    let n = 0;
    fetchMock.mockImplementation(async (input: unknown, init?: RequestInit) => {
      calls.push({ url: String(input), init, body: JSON.parse(String(init!.body)) });
      n += 1;
      return n === 1 ? fail(400, 'bad imageSize') : imageReply();
    });
    const { payload } = await run({ kind: 'image', prompt: 'x', apiKey: KEY, model: 'gemini-3-pro-image', aspectRatio: '9:16', imageSize: '2K' });
    expect(calls).toHaveLength(2);
    expect(calls[1].body.generationConfig.imageConfig).toEqual({ aspectRatio: '9:16' });
    expect(payload).toMatchObject({ aspectRatio: '9:16', dataUrl: `data:image/png;base64,${PNG}` });
    expect(payload.imageSize).toBeUndefined();
  });

  it('still rejects a missing key before any fetch', async () => {
    const { status } = await run({ kind: 'image', prompt: 'x' });
    expect(status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
