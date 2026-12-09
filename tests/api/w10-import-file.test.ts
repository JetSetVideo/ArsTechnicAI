/**
 * W10 lane `import` — POST /api/import/file: original bytes copied into the library (temp dir via
 * ARS_GENERATED_DIR), owner sidecar, document text, refusals. Video/audio probing runs only when ffprobe exists.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import type { NextApiRequest, NextApiResponse } from 'next';
import handler, { decodeText, documentText, fileSlug, importedFileName, parseProbe } from '../../pages/api/import/file';

let dir = '';
const prevDir = process.env.ARS_GENERATED_DIR;
beforeAll(() => { dir = mkdtempSync(path.join(os.tmpdir(), 'w10-import-')); process.env.ARS_GENERATED_DIR = dir; });
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  if (prevDir === undefined) delete process.env.ARS_GENERATED_DIR; else process.env.ARS_GENERATED_DIR = prevDir;
});

function call(name: string, body: Buffer | string, opts: { project?: string; method?: string; remote?: boolean } = {}) {
  const buf = typeof body === 'string' ? Buffer.from(body) : body;
  const req = {
    method: opts.method ?? 'POST',
    headers: {
      host: opts.remote ? 'arstechnicai.example' : 'localhost:3010',
      'content-length': String(buf.length),
      'x-ars-name': encodeURIComponent(name),
      ...(opts.project ? { 'x-ars-project': opts.project } : {}),
    },
    socket: { remoteAddress: opts.remote ? '203.0.113.9' : '127.0.0.1' },
    async *[Symbol.asyncIterator]() { if (buf.length) yield buf; },
  } as unknown as NextApiRequest;
  const out: { status: number; body: Record<string, unknown> } = { status: 0, body: {} };
  const res = {
    setHeader: () => res,
    status(code: number) { out.status = code; return res; },
    json(b: Record<string, unknown>) { out.body = b; return res; },
  } as unknown as NextApiResponse;
  return { req, res, out };
}

async function post(name: string, body: Buffer | string, opts: Parameters<typeof call>[2] = {}) {
  const c = call(name, body, opts);
  await handler(c.req, c.res);
  return c.out;
}

describe('POST /api/import/file', () => {
  it('copies a .txt unchanged, returns its text, writes the owner sidecar; same bytes twice = one file', async () => {
    const text = '\uFEFFSKU101 spec\r\nCapacity: 20000 mAh\r\n';
    const r = await post('SKU101 spec é.txt', text, { project: 'proj-w10' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ kind: 'document', format: 'txt', name: 'SKU101 spec é.txt', text: 'SKU101 spec\nCapacity: 20000 mAh\n', textStatus: 'read' });
    const url = String(r.body.url);
    expect(url).toMatch(/^\/generated\/imp-[0-9a-f]{16}-SKU101-spec-e\.txt$/);
    const file = path.join(dir, path.basename(url));
    expect(readFileSync(file, 'utf8')).toBe(text); // the copy is byte-identical (original never modified)
    expect(JSON.parse(readFileSync(path.join(dir, `.${path.basename(url)}.owner.json`), 'utf8')).projectId).toBe('proj-w10');
    const again = await post('SKU101 spec é.txt', text, { project: 'proj-w10' });
    expect(again.body.url).toBe(url);
    expect(readdirSync(dir).filter((n) => n.endsWith('.txt'))).toHaveLength(1);
  });

  it('csv rows, markdown, pdf text (and an unread scanned pdf)', async () => {
    expect((await post('specs.csv', 'sku,name\nSKU1,Lamp\nSKU2,Desk\n')).body).toMatchObject({ format: 'csv', rows: 3, textStatus: 'read' });
    expect((await post('notes.md', '# Title\n- a\n')).body).toMatchObject({ format: 'md', text: '# Title\n- a\n', chars: 12 });
    const content = 'BT (Spec from PDF) Tj ET';
    const pdf = `%PDF-1.4\n3 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n4 0 obj\n<< /Type /Page >>\nendobj\n%%EOF`;
    expect((await post('spec.pdf', pdf)).body).toMatchObject({ format: 'pdf', text: 'Spec from PDF', textStatus: 'read', pages: 1 });
    const scan = '%PDF-1.4\n3 0 obj\n<< /Length 9 >>\nstream\n/Im0 Do Q\nendstream\nendobj\n4 0 obj\n<< /Type /Page >>\nendobj\n%%EOF';
    const unread = await post('scan.pdf', scan);
    expect(unread.status).toBe(200);
    expect(unread.body).toMatchObject({ textStatus: 'unread', chars: 0 });
    expect(unread.body.text).toBeUndefined();
  });

  it('3D model: stored with its url, no text', async () => {
    const r = await post('chair.obj', 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ kind: '3d', format: 'obj' });
    expect(String(r.body.url)).toMatch(/\.obj$/);
    expect(r.body.text).toBeUndefined();
  });

  it('refuses pictures (own route), unknown kinds, hidden files, empty bodies, GET and remote callers', async () => {
    expect((await post('a.png', 'x')).status).toBe(415);
    expect((await post('a.xyz', 'x')).status).toBe(415);
    expect((await post('.DS_Store', 'x')).status).toBe(415);
    expect((await post('a.txt', '')).status).toBe(400);
    expect((await post('a.txt', 'x', { method: 'GET' })).status).toBe(405);
    expect((await post('a.txt', 'x', { remote: true })).status).toBe(401);
  });

  const ffmpeg = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((p) => existsSync(p));
  it.skipIf(!ffmpeg)('video + audio: duration and size from ffprobe, a poster for video', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'w10-media-'));
    try {
      const mp4 = path.join(tmp, 'clip.mp4'); const wav = path.join(tmp, 'tone.wav');
      execFileSync(ffmpeg!, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=10', '-t', '2', '-pix_fmt', 'yuv420p', mp4]);
      execFileSync(ffmpeg!, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', wav]);
      const v = await post('clip.mp4', readFileSync(mp4), { project: 'proj-w10' });
      expect(v.status).toBe(200);
      expect(v.body).toMatchObject({ kind: 'video', format: 'mp4', width: 160, height: 120 });
      expect(Number(v.body.durationSec)).toBeCloseTo(2, 0);
      expect(String(v.body.poster)).toMatch(/-poster\.webp$/);
      expect(existsSync(path.join(dir, path.basename(String(v.body.poster))))).toBe(true);
      const a = await post('tone.wav', readFileSync(wav));
      expect(a.body).toMatchObject({ kind: 'audio', format: 'wav' });
      expect(Number(a.body.durationSec)).toBeCloseTo(1, 0);
      expect(a.body.poster).toBeUndefined();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 30_000);
});

describe('helpers', () => {
  it('names, slugs, text decoding, probe parsing', () => {
    expect(fileSlug('Ça va? (final).PDF')).toBe('Ca-va-final');
    expect(importedFileName('0123456789abcdef9999', 'Spec.PDF')).toBe('imp-0123456789abcdef-Spec.pdf');
    expect(decodeText(Buffer.from([0x63, 0x61, 0x66, 0xe9]))).toBe('café'); // Latin-1 fallback
    expect(documentText(Buffer.from('   '), 'txt')).toEqual({ textStatus: 'unread', chars: 0 });
    expect(parseProbe('{"format":{"duration":"2.04"},"streams":[{"codec_type":"video","width":160,"height":120}]}'))
      .toEqual({ durationSec: 2.04, width: 160, height: 120 });
    expect(parseProbe('nope')).toEqual({});
  });
});
