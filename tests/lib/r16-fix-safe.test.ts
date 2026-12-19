// R16 FIX lane SAFE — K6 owner = this machine only (BRK-05), K7 folders agents read are refused (BRK-08),
// K8 key-probe cache keyed by SHA-256 (BRK-07) + setInputRole never wires the same picture twice (BRK-06),
// and nextFreeNames (library, read-only) = the names the saves really write.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { authenticate, isTrustedLoopback, hasProxyMarker, ownerProxyOptIn } from '@/lib/auth/requestAuth';
import { checkSaveFolder, isBlockedFolder } from '@/lib/files/saveFolder';
import { checkSaveTarget, nextFreeNames, resolveOutputFolder, saveOutput } from '@/lib/files/saveOutput';
import { clearServerModelCache, keyHash, listServedModels, serverKeyDigest } from '@/lib/ai/keyModels';
import { inputRoleEdit } from '@/lib/pipeline/pictureRoles';
import { usePipelineStore } from '@/stores/pipelineStore';

const HOME = os.homedir();
const REPO = process.cwd();
// Not os.tmpdir(): outside Hermes that is /var/folders/… (a system folder by the save rules).
const SCRATCH = path.join(HOME, '.hermes', 'cache', 'scratch', 'r16', 'fix-safe');

// ── K6 ───────────────────────────────────────────────────────────────────────
describe('K6 · owner = this machine only (BRK-05)', () => {
  // What Next 14 adds itself to req.headers for a direct client (base-server.js `??=`).
  const nextFilled = (host: string, remote = '127.0.0.1') => ({
    host, 'x-forwarded-host': host, 'x-forwarded-port': /:(\d+)$/.exec(host)?.[1] ?? '80', 'x-forwarded-proto': 'http', 'x-forwarded-for': remote,
  });

  it.each([
    ['Via + X-Forwarded-Server (Caddy, Host rewritten)', { host: 'localhost', 'x-forwarded-server': 'proxy', via: '1.1 caddy' }],
    ['True-Client-IP', { host: 'localhost:3010', 'true-client-ip': '203.0.113.9' }],
    ['X-Forwarded-Proto https (ngrok / TLS proxy)', { ...nextFilled('localhost:3010'), 'x-forwarded-proto': 'https' }],
    ['X-Forwarded-Port of a proxy', { ...nextFilled('localhost:3010'), 'x-forwarded-port': '443' }],
    ['CF-Connecting-IP', { host: 'localhost:3010', 'cf-connecting-ip': '203.0.113.9' }],
    ['X-Cluster-Client-IP', { host: 'localhost:3010', 'x-cluster-client-ip': '203.0.113.9' }],
    ['Fastly-Client-IP', { host: 'localhost:3010', 'fastly-client-ip': '203.0.113.9' }],
    ['X-Original-Forwarded-For', { host: 'localhost:3010', 'x-original-forwarded-for': '203.0.113.9' }],
  ])('refuses %s', (_l, headers) => {
    expect(isTrustedLoopback({ remoteAddress: '127.0.0.1', headers })).toBe(false);
  });

  it('judges a real request on rawHeaders: a proxy-sent X-Forwarded-For is refused even when it says 127.0.0.1', () => {
    const headers = nextFilled('localhost:3010');
    // Browser / curl straight to :3010 — the socket sent only Host (+ ordinary headers).
    expect(isTrustedLoopback({ remoteAddress: '127.0.0.1', headers, httpVersion: '1.1', rawHeaders: ['Host', 'localhost:3010', 'Accept', '*/*'] })).toBe(true);
    expect(isTrustedLoopback({ remoteAddress: '127.0.0.1', headers, httpVersion: '1.1', rawHeaders: ['Host', 'localhost:3010', 'X-Forwarded-For', '127.0.0.1'] })).toBe(false);
    // nginx `proxy_pass http://localhost:3010;` default: Host rewritten, no XFF, HTTP/1.0, Connection: close.
    expect(isTrustedLoopback({ remoteAddress: '127.0.0.1', headers, httpVersion: '1.0', rawHeaders: ['Host', 'localhost:3010', 'Connection', 'close'] })).toBe(false);
  });

  it('keeps the owner flows: direct client, same-origin tab, Next-filled headers', () => {
    expect(isTrustedLoopback({ remoteAddress: '127.0.0.1', headers: nextFilled('localhost:3010') })).toBe(true);
    expect(isTrustedLoopback({ remoteAddress: '::1', headers: nextFilled('[::1]:3010', '::1') })).toBe(true);
    expect(isTrustedLoopback({ remoteAddress: '127.0.0.1', headers: { ...nextFilled('127.0.0.1:3010'), origin: 'http://127.0.0.1:3010', 'sec-fetch-site': 'same-origin' } })).toBe(true);
    expect(hasProxyMarker({ remoteAddress: '127.0.0.1', headers: nextFilled('localhost:3010') })).toBe(false);
  });

  it('a deliberate proxy needs ARS_OWNER_BEHIND_PROXY=1, and even then XFF must name this machine', () => {
    const viaProxy = { remoteAddress: '127.0.0.1', headers: { host: 'localhost', via: '1.1 caddy', 'x-forwarded-for': '127.0.0.1' } };
    expect(isTrustedLoopback(viaProxy)).toBe(false);
    expect(isTrustedLoopback({ ...viaProxy, allowProxy: true })).toBe(true);
    expect(isTrustedLoopback({ ...viaProxy, headers: { ...viaProxy.headers, 'x-forwarded-for': '203.0.113.9' }, allowProxy: true })).toBe(false);
    expect(ownerProxyOptIn({} as never)).toBe(false);
    expect(ownerProxyOptIn({ ARS_OWNER_BEHIND_PROXY: '1' } as never)).toBe(true);
  });

  it('authenticate(): the request object path uses rawHeaders (owner direct = local, via a proxy = nobody)', async () => {
    const res = {} as never;
    const req = (raw: string[], v = '1.1') => ({
      headers: nextFilled('localhost:3010'), rawHeaders: raw, httpVersion: v, socket: { remoteAddress: '127.0.0.1' }, cookies: {},
    }) as never;
    expect(await authenticate(req(['Host', 'localhost:3010']), res, { allowLocal: true })).toEqual({ kind: 'local' });
    expect(await authenticate(req(['Host', 'localhost:3010', 'Via', '1.1 nginx']), res, { allowLocal: true })).toBeNull();
    expect(await authenticate(req(['Host', 'localhost:3010'], '1.0'), res, { allowLocal: true })).toBeNull();
  }, 20_000);
});

// ── K7 ───────────────────────────────────────────────────────────────────────
describe('K7 · folders agents read are refused (BRK-08)', () => {
  it.each([
    '~/.claude/agents', '~/.hermes/skills/evil', '~/.codex', '~/.cursor/rules', '~/.config/x', '~/.continue', '~/.gemini',
    `${HOME}/.claude/agents`, `${HOME}/.hermes/skills/evil`, '/Users/someone/.codex/prompts', '/Volumes/Macintosh HD/Users/me/.claude',
  ])('blocks %s', (p) => {
    expect(isBlockedFolder(p, HOME)).toBe(true);
  });

  it('keeps ~/.hermes/cache/scratch (vitest TMPDIR) and ordinary folders open', () => {
    expect(isBlockedFolder('~/.hermes/cache/scratch/r16/out', HOME)).toBe(false);
    expect(isBlockedFolder(`${HOME}/.hermes/cache/scratch`, HOME)).toBe(false);
    expect(isBlockedFolder(SCRATCH, HOME)).toBe(false);
    expect(isBlockedFolder('~/Pictures/shop', HOME)).toBe(false);
    expect(checkSaveFolder({ saveTo: 'folder', folder: '~/.claude/agents' })).toMatch(/system folder/);
  });

  it.each([
    path.join(REPO, 'pages', 'api'), path.join(REPO, '.ars-data'), path.join(REPO, 'public', 'generated'), REPO,
    path.join(HOME, '.claude', 'agents'), path.join(HOME, '.hermes', 'skills', 'evil'),
  ])('server refuses Another folder = %s', (folder) => {
    expect(() => resolveOutputFolder({ saveTo: 'folder', folder })).toThrow(/off limits/);
  });

  it('the REAL path is checked: a link in scratch that points into the app checkout is refused before anything is written', async () => {
    const dir = (await fs.mkdir(SCRATCH, { recursive: true }), await fs.mkdtemp(path.join(SCRATCH, 'r16-safe-')));
    try {
      await fs.symlink(path.join(REPO, 'pages'), path.join(dir, 'link'));
      await expect(checkSaveTarget({ saveTo: 'folder', folder: path.join(dir, 'link', 'api') })).rejects.toThrow(/off limits/);
      // An ordinary scratch folder still saves.
      const ok = await saveOutput({ kind: 'text', text: 'hi', stem: 'note', format: 'md', saveTo: 'folder', folder: path.join(dir, 'out') });
      expect(ok.fileName).toBe('note.md');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('Same folder of a picture that lives in the library saves into the library (not refused, not outside it)', () => {
    const r = resolveOutputFolder({ saveTo: 'same', originPath: path.join(REPO, 'public', 'generated', 'x.webp') });
    expect(r.library).toBe(true);
  });
});

// ── K8 ───────────────────────────────────────────────────────────────────────
describe('K8 · key cache by SHA-256 (BRK-07) + no twin picture wire (BRK-06)', () => {
  it('serverKeyDigest is the SHA-256 of the key', async () => {
    expect(await serverKeyDigest('AIzaTest')).toBe(crypto.createHash('sha256').update('AIzaTest').digest('hex'));
  });

  it('two keys with the same 32-bit keyHash do NOT share the server model list', async () => {
    const seen = new Map<string, string>();
    let pair: [string, string] | null = null;
    // Pad with '_' (not a base-36 digit): with 'x' the breaker's search "found" the same key twice.
    for (let i = 0; i < 600_000 && !pair; i += 1) {
      const k = `AIzaSy${i.toString(36).padStart(33, '_')}`;
      const h = keyHash(k);
      const prev = seen.get(h);
      if (prev) pair = [prev, k]; else seen.set(h, k);
    }
    expect(pair).not.toBeNull();
    expect(pair![0]).not.toBe(pair![1]);
    expect(keyHash(pair![0])).toBe(keyHash(pair![1]));
    clearServerModelCache();
    let googleCalls = 0;
    const f = async (_u: string, init?: { headers?: Record<string, string> }) => {
      googleCalls += 1;
      return init?.headers?.['x-goog-api-key'] === pair![0]
        ? { ok: true, status: 200, json: async () => ({ models: [{ name: 'models/gemini-3-pro-image', supportedGenerationMethods: ['generateContent'] }] }) }
        : { ok: false, status: 400, json: async () => ({}) };
    };
    expect((await listServedModels(pair![0], f)).ids).toEqual(['gemini-3-pro-image']);
    await expect(listServedModels(pair![1], f)).rejects.toThrow(/refused/);
    expect(googleCalls).toBe(2);
    // Same key again = cached (no Google call).
    expect((await listServedModels(pair![0], f)).cached).toBe(true);
    expect(googleCalls).toBe(2);
  }, 30_000);

  it('Picture + notes taken by A while A is ALSO on Pictures: moving X there drops the taken wire (A wired once)', () => {
    const S = () => usePipelineStore.getState();
    S().clearAll();
    const a = S().addNode('import')!;
    const x = S().addNode('import')!;
    const g = S().addNode('generate')!;
    const edges = [
      { id: 'eA-notes', from: a.id, fromPort: 'out', to: g.id, toPort: 'annotated', type: 'image' },
      { id: 'eA-pics', from: a.id, fromPort: 'out', to: g.id, toPort: 'pictures', type: 'image' },
      { id: 'eX-pics', from: x.id, fromPort: 'out', to: g.id, toPort: 'pictures', type: 'image' },
    ] as never[];
    const res = inputRoleEdit(S().nodes as never, edges, g.id, 'eX-pics', 'notes') as { ok: boolean; edges: { from: string; toPort: string }[] };
    expect(res.ok).toBe(true);
    const tag = (e: { from: string; toPort: string }) => `${e.from === a.id ? 'A' : 'X'}:${e.toPort}`;
    expect(res.edges.map(tag).sort()).toEqual(['A:pictures', 'X:annotated']);
  });

  it('control: a taken wire whose picture is NOT on Pictures is still handed to Pictures as a Reference', () => {
    const S = () => usePipelineStore.getState();
    S().clearAll();
    const a = S().addNode('import')!;
    const x = S().addNode('import')!;
    const g = S().addNode('generate')!;
    const edges = [
      { id: 'eA-notes', from: a.id, fromPort: 'out', to: g.id, toPort: 'annotated', type: 'image' },
      { id: 'eX-pics', from: x.id, fromPort: 'out', to: g.id, toPort: 'pictures', type: 'image' },
    ] as never[];
    const res = inputRoleEdit(S().nodes as never, edges, g.id, 'eX-pics', 'notes') as { ok: boolean; edges: { from: string; toPort: string }[]; nodes: { id: string; params?: { roles?: Record<string, string> } }[] };
    expect(res.ok).toBe(true);
    const tag = (e: { from: string; toPort: string }) => `${e.from === a.id ? 'A' : 'X'}:${e.toPort}`;
    expect(res.edges.map(tag).sort()).toEqual(['A:pictures', 'X:annotated']);
    expect(res.nodes.find((n) => n.id === g.id)?.params?.roles?.[a.id]).toBe('reference');
  });
});

// ── nextFreeNames ────────────────────────────────────────────────────────────
describe('nextFreeNames · the library names the next saves really get (read-only)', () => {
  let dir = '';
  const prev = process.env.ARS_GENERATED_DIR;
  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'r16-names-'));
    process.env.ARS_GENERATED_DIR = dir;
    for (const f of ['hero_1.webp', 'hero_2.png', 'shot.md', 'shot_2.md', 'Mara_7.md']) await fs.writeFile(path.join(dir, f), 'x');
  });
  afterAll(async () => {
    if (prev === undefined) delete process.env.ARS_GENERATED_DIR; else process.env.ARS_GENERATED_DIR = prev;
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('resolves {v} and _2 like consecutive saves, writes nothing', async () => {
    const before = (await fs.readdir(dir)).sort();
    expect(await nextFreeNames(['hero_{v}'], 3)).toEqual(['hero_3.webp', 'hero_4.webp', 'hero_5.webp']);
    expect(await nextFreeNames(['shot.md', 'shot.md'])).toEqual(['shot_3.md', 'shot_4.md']);
    expect(await nextFreeNames([])).toEqual([]);
    expect((await fs.readdir(dir)).sort()).toEqual(before);
  });

  it('equals what saveOutput then writes (library cleaning, {v}, _2), in order', async () => {
    const stems = ['shot', 'Мара_{v}', 'shot', 'new name'];
    const predicted = await nextFreeNames(stems.map((s) => `${s}.md`));
    const written: string[] = [];
    for (const stem of stems) written.push((await saveOutput({ kind: 'text', text: 't', stem, format: 'md' })).fileName);
    expect(predicted).toEqual(written);
  });
});
