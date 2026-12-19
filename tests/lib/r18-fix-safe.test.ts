// R18 FIX lane SAFE — O5 explicit one-file registration ("Show it here"), O6 folded folder names, O7 draft index cache.
// Reviewers' repros: ~/.hermes/cache/scratch/r18/breaker/folders.test.ts (BRK-05 R1/R2, BRK-06 F1/F2/F4, BRK-07 R3).
// FAKE HOME under ~/.hermes/cache/scratch (os.homedir() follows HOME) + scratch ARS_DATA_DIR: never the real ~/Library,
// never the user's drafts or ledger.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import fsp from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { checkSaveFolder, foldPathName, isBlockedFolder } from '@/lib/files/saveFolder';
import { isSystemPath } from '@/lib/expand/paths';
import {
  assertRealFolder, draftIndex, forgetDraftIndex, forgetSavedFiles, registerSavedFile, rememberSavedFile, saveOutput,
  savedPictureFile, savedPictureState, SAVED_BEFORE_REASON,
} from '@/lib/files/saveOutput';
import { handleRegisterSaved } from '@/pages/api/pipeline/register-saved';
import { previewUrlOf, savedFileOfUrl, savedPictureStatus, showItHere } from '@/lib/files/showItHere';

const REAL_HOME = os.homedir();
const ROOT = path.join(REAL_HOME, '.hermes', 'cache', 'scratch', 'r18', 'fix-safe', `vt-${process.pid}-${Date.now().toString(36)}`);
const HOME = path.join(ROOT, 'Users', 'me');
const DATA = path.join(ROOT, 'ars-data');
const CLOUD = path.join(HOME, 'Library', 'CloudStorage', 'OneDrive-Me', 'AI-Generated');
const LEDGER = path.join(DATA, 'saved-outputs.jsonl');
const saved = { HOME: process.env.HOME, ARS_DATA_DIR: process.env.ARS_DATA_DIR };
let PNG: Buffer;
const H = (p: string) => path.join(HOME, p);
const preview = (p: string) => `/api/pipeline/save-output?file=${encodeURIComponent(p)}`;

function writeDraft(pid: string, versions: Array<{ file: string; name?: string; id?: string; image?: string }>, type = 'image-expand', extra: unknown[] = []) {
  const node = { id: `rz-${pid}`, type, title: 'Resize', params: {}, variants: versions.map((v, i) => ({ id: v.id ?? `v${i}`, image: v.image ?? preview(v.file), meta: { name: v.name ?? path.basename(v.file), outputPath: v.file } })) };
  fs.writeFileSync(path.join(DATA, `pipeline-${pid}-draft.json`), JSON.stringify({ projectId: pid, nodes: [node, ...extra], edges: [] }));
}
const ledgerLines = () => (fs.existsSync(LEDGER) ? fs.readFileSync(LEDGER, 'utf8').split('\n').filter(Boolean) : []);
const served = (p: string) => savedPictureFile(p).then(() => 'served', (e) => (e as Error).message);

beforeAll(async () => {
  fs.mkdirSync(HOME, { recursive: true });
  fs.mkdirSync(DATA, { recursive: true });
  process.env.HOME = HOME;
  process.env.ARS_DATA_DIR = DATA;
  expect(os.homedir()).toBe(HOME);
  PNG = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#0a0' } }).png().toBuffer();
  for (const d of ['Pictures', 'Library/Messages/Attachments', 'Library/LaunchAgents', '.ssh']) fs.mkdirSync(H(d), { recursive: true });
  fs.mkdirSync(CLOUD, { recursive: true });
});
afterAll(() => {
  if (saved.HOME === undefined) delete process.env.HOME; else process.env.HOME = saved.HOME;
  if (saved.ARS_DATA_DIR === undefined) delete process.env.ARS_DATA_DIR; else process.env.ARS_DATA_DIR = saved.ARS_DATA_DIR;
  fs.rmSync(ROOT, { recursive: true, force: true });
});
beforeEach(() => {
  forgetSavedFiles(); forgetDraftIndex();
  for (const f of fs.readdirSync(DATA)) fs.rmSync(path.join(DATA, f), { force: true });
});

describe('O5 registration is explicit (BRK-05)', () => {
  it('R1 forged draft: a picture this app never saved is NOT served on its own, not even after a draft names it', async () => {
    const p = H('Pictures/private.png');
    fs.writeFileSync(p, PNG);
    expect(await served(p)).toMatch(/this app saved/);
    writeDraft('forged', [{ file: p }]);
    forgetSavedFiles();
    // BEFORE (5fee2e5): 'served' + 1 ledger line (adopted for good). NOW: refused, ledger untouched.
    expect(await served(p)).toMatch(/this app saved/);
    expect(ledgerLines()).toEqual([]);
    // The card may offer "Show it here" (it is the owner's own project) — read-only, nothing registered.
    expect(await savedPictureState(p)).toEqual({ ok: false, reason: SAVED_BEFORE_REASON, canRegister: true });
    expect(ledgerLines()).toEqual([]);
  });

  it('the owner click registers THAT one file; the record drops when no draft names it any more', async () => {
    const a = path.join(CLOUD, 'Car-A.png');
    const b = path.join(CLOUD, 'Car-B.png');
    fs.writeFileSync(a, PNG); fs.writeFileSync(b, PNG);
    writeDraft('p1', [{ file: a, id: 'va' }, { file: b, id: 'vb' }]);
    const r = await registerSavedFile(a, { projectId: 'p1', nodeId: 'rz-p1', versionId: 'va' });
    expect(r).toEqual({ ok: true, file: a, known: false });
    expect(await served(a)).toBe('served');
    expect(await served(b)).toMatch(/this app saved/); // only THAT file
    expect(ledgerLines().map((l) => JSON.parse(l))).toEqual([expect.objectContaining({ path: fs.realpathSync(a), how: 'registered', file: a })]);
    // Draft no longer names it (version deleted) → refused and the line is dropped.
    writeDraft('p1', [{ file: b, id: 'vb' }]);
    expect(await served(a)).toMatch(/this app saved/);
    expect(ledgerLines()).toEqual([]);
    forgetSavedFiles();
    expect(await served(a)).toMatch(/this app saved/);
  });

  it('name must match the version; the named project / card / version must match when sent', async () => {
    const a = path.join(CLOUD, 'Named.png');
    fs.writeFileSync(a, PNG);
    writeDraft('p2', [{ file: a, name: 'Other-name.png' }]);
    await expect(registerSavedFile(a)).rejects.toThrow(/No Resize result/);
    writeDraft('p2', [{ file: a, id: 'v1' }]);
    await expect(registerSavedFile(a, { projectId: 'other' })).rejects.toThrow(/No Resize result/);
    await expect(registerSavedFile(a, { nodeId: 'rz-p2', versionId: 'nope' })).rejects.toThrow(/No Resize result/);
    // A Generate version naming the file does not count; a version whose card picture is not the preview does not count.
    writeDraft('p2', [{ file: a }], 'generate');
    await expect(registerSavedFile(a)).rejects.toThrow(/No Resize result/);
    writeDraft('p2', [{ file: a, image: 'data:image/png;base64,AAAA' }]);
    await expect(registerSavedFile(a)).rejects.toThrow(/No Resize result/);
    expect(ledgerLines()).toEqual([]);
  });

  it('R2 refusals: hard link (link count 2), symlink, system folder, text bytes, ../ path — nothing registered', async () => {
    const chat = H('Library/Messages/Attachments/chat.png');
    fs.writeFileSync(chat, PNG);
    const hard = path.join(CLOUD, 'hard.png');
    fs.linkSync(chat, hard);
    const soft = path.join(CLOUD, 'soft.png');
    fs.symlinkSync(chat, soft);
    const text = path.join(CLOUD, 'text.png');
    fs.writeFileSync(text, 'not a picture');
    const key = H('.ssh/id.png');
    fs.writeFileSync(key, PNG);
    const dotdot = path.join(CLOUD, '..', '..', '..', 'Messages', 'Attachments', 'chat.png');
    writeDraft('p3', [{ file: hard }, { file: soft }, { file: text }, { file: key }, { file: dotdot }, { file: chat }]);
    // BEFORE (5fee2e5): hard.png was adopted and served the bytes of ~/Library/Messages.
    await expect(registerSavedFile(hard)).rejects.toThrow(/linked to another file/);
    await expect(registerSavedFile(soft)).rejects.toThrow(/not a plain picture file/);
    await expect(registerSavedFile(text)).rejects.toThrow(/not a PNG, JPEG or WebP/);
    await expect(registerSavedFile(key)).rejects.toThrow(/system folder/);
    await expect(registerSavedFile(dotdot)).rejects.toThrow(/system folder/);
    await expect(registerSavedFile(chat)).rejects.toThrow(/system folder/);
    for (const f of [hard, soft, text, key, chat]) expect(await served(f)).not.toBe('served');
    expect((await savedPictureState(hard)).ok).toBe(false);
    expect(await savedPictureState(hard)).not.toHaveProperty('canRegister');
    expect(ledgerLines()).toEqual([]);
  });

  it('a registered file that becomes a hard link later is no longer served', async () => {
    const a = path.join(CLOUD, 'Later-linked.png');
    fs.writeFileSync(a, PNG);
    writeDraft('p4', [{ file: a }]);
    await registerSavedFile(a);
    expect(await served(a)).toBe('served');
    fs.linkSync(a, path.join(HOME, 'Pictures', 'twin.png'));
    expect(await served(a)).toMatch(/Only saved pictures/);
  });

  it('legacy ledger lines ({path, at} — the user\'s Louis-Robert line) keep showing and are never dropped', async () => {
    const legacy = path.join(CLOUD, 'Louis-Robert-Car-Paris.png');
    fs.writeFileSync(legacy, PNG);
    const line = JSON.stringify({ path: fs.realpathSync(legacy), at: '2026-12-19T15:20:21.893Z' });
    fs.writeFileSync(LEDGER, `${line}\n`);
    expect(await served(legacy)).toBe('served'); // no draft names it: still served (app-saved shape)
    // A registration dropped next to it leaves the legacy line byte-identical.
    const reg = path.join(CLOUD, 'Reg.png');
    fs.writeFileSync(reg, PNG);
    writeDraft('p5', [{ file: reg }]);
    await registerSavedFile(reg);
    fs.rmSync(path.join(DATA, 'pipeline-p5-draft.json'));
    expect(await served(reg)).toMatch(/this app saved/);
    expect(ledgerLines()).toEqual([line]);
    // A file this app saves now is recorded as saved (no `how`), so it never drops either.
    await rememberSavedFile(reg);
    expect(JSON.parse(ledgerLines()[1])).not.toHaveProperty('how');
  });

  it('route: owner only; POST needs a file; GET is read-only; no bulk registration', async () => {
    const a = path.join(CLOUD, 'Route.png');
    fs.writeFileSync(a, PNG);
    writeDraft('p6', [{ file: a, id: 'v9' }]);
    const call = async (req: Record<string, unknown>, principal: unknown = { kind: 'local' }) => {
      const out: { status?: number; body?: unknown } = {};
      const r = { setHeader: () => r, status: (s: number) => { out.status = s; return r; }, json: (b: unknown) => { out.body = b; return r; } };
      await handleRegisterSaved({ headers: {}, query: {}, ...req } as never, r as never, principal as never);
      return out;
    };
    expect((await call({ method: 'POST', body: { file: a } }, { kind: 'user', userId: 'u', roles: ['ADMIN'] })).status).toBe(403);
    expect((await call({ method: 'GET', query: { file: a } }, { kind: 'user', userId: 'u', roles: ['ADMIN'] })).status).toBe(403);
    expect(await call({ method: 'POST', body: {} })).toEqual({ status: 400, body: { error: 'file is required' } });
    expect(await call({ method: 'GET', query: { file: a, versionId: 'v9' } })).toEqual({ status: 200, body: { ok: false, reason: SAVED_BEFORE_REASON, canRegister: true } });
    expect(ledgerLines()).toEqual([]); // GET never registers
    expect((await call({ method: 'GET', query: { file: a, versionId: 'other' } })).body).toEqual({ ok: false, reason: 'this app did not save it' });
    expect(await call({ method: 'POST', body: { file: a, projectId: 'p6', versionId: 'v9' } })).toEqual({ status: 200, body: { ok: true, file: a, known: false } });
    expect(await call({ method: 'GET', query: { file: a } })).toEqual({ status: 200, body: { ok: true } });
    expect((await call({ method: 'PUT' })).status).toBe(405);
  });

  it('client helper: URL ↔ file, status + Show it here through the route (fake fetch → real handler)', async () => {
    const a = path.join(CLOUD, 'Client Car.png');
    fs.writeFileSync(a, PNG);
    writeDraft('p7', [{ file: a, id: 'vc' }]);
    expect(savedFileOfUrl(previewUrlOf(a))).toBe(a);
    expect(savedFileOfUrl('/generated/x.png')).toBeNull();
    expect(previewUrlOf(a, 5)).toBe(`${preview(a)}&r=5`);
    const fakeFetch = (async (url: string, init?: { method?: string; body?: string }) => {
      const u = new URL(url, 'http://localhost');
      let status = 0; let body: unknown;
      const res = { setHeader: () => res, status: (s: number) => { status = s; return res; }, json: (b: unknown) => { body = b; return res; } };
      await handleRegisterSaved({ method: init?.method ?? 'GET', headers: {}, query: Object.fromEntries(u.searchParams), body: init?.body ? JSON.parse(init.body) : undefined } as never, res as never, { kind: 'local' } as never);
      return { ok: status < 300, status, json: async () => body } as Response;
    }) as unknown as typeof fetch;
    const where = { projectId: 'p7', nodeId: 'rz-p7', versionId: 'vc' };
    expect(await savedPictureStatus(a, where, fakeFetch)).toEqual({ ok: false, reason: SAVED_BEFORE_REASON, canRegister: true });
    expect(await showItHere(a, where, fakeFetch)).toEqual({ ok: true, known: false });
    expect(await savedPictureStatus(a, where, fakeFetch)).toEqual({ ok: true });
    expect(await showItHere(path.join(CLOUD, 'none.png'), where, fakeFetch)).toEqual({ ok: false, reason: 'No Resize result in your projects is saved under that name' });
  });
});

describe('O6 folder checks fold names (BRK-06)', () => {
  it('fold: long s, Kelvin, full-width, ligature, sharp s, invisible characters', () => {
    expect(foldPathName('~/.aw\u017f')).toBe('~/.aws');
    expect(foldPathName('/.\u212Aube')).toBe('/.kube');
    expect(foldPathName('/\uFF45tc')).toBe('/etc');
    expect(foldPathName('.ru\uFB06up')).toBe('.rustup');
    expect(foldPathName('.\u00dfh')).toBe('.ssh');
    expect(foldPathName('.s\u200bsh')).toBe('.ssh');
  });

  it('F1 typed twins of blocked dot-folders / ~/Library / system roots are blocked (were allowed at 5fee2e5)', () => {
    for (const t of ['~/.aw\u017f', '~/.\u017fsh', '~/.cur\u017for', '~/.wind\u017furf', '~/.ru\u017ftup', '~/.\u212Aube', '~/.CLAUDE/skills', '~/.cl\uFF41ude',
      '~/Library\u200b/LaunchAgents', '~/\uFF2Cibrary/LaunchAgents', '~/.\u00dfh', '/\uFF45tc', '/Volumes/X/\u017fystem/x']) {
      expect([t, isBlockedFolder(t, HOME)]).toEqual([t, true]);
    }
    expect(isBlockedFolder(`${HOME}/.aw\u017f/sub`, HOME)).toBe(true);
    expect(isBlockedFolder(H('.\u017fsh'), HOME)).toBe(true);
    // App checkout twin (K7) and system prefixes in the expand guard.
    expect(isBlockedFolder('/Users/ann/Code/Ar\u017fApp/x', '/Users/ann', ['/Users/ann/Code/ArsApp'])).toBe(true);
    expect(isSystemPath('/\uFF45tc/hosts')).toBe(true);
    expect(isSystemPath('/U\u017fr/local')).toBe(true);
    expect(checkSaveFolder({ saveTo: 'folder', folder: '~/.aw\u017f' })).toMatch(/system folder/);
  });

  it('ordinary folders stay open (no over-blocking): accents, ß, cloud folders, scratch', () => {
    for (const t of ['~/Pictures/Stra\u00dfe', '~/Pictures/Caf\u00e9', '~/Library/CloudStorage/OneDrive-Me/AI-Generated', '~/Library/Mobile Documents/com~apple~CloudDocs/Pics',
      '~/.hermes/cache/scratch/x', '~/Desktop/\u017fhots']) {
      expect([t, isBlockedFolder(t, HOME)]).toEqual([t, false]);
    }
  });

  it('F2/F4 real check + save: ~/.awſ (when ~/.aws does not exist) is refused and nothing is written', async () => {
    expect(fs.existsSync(H('.aws'))).toBe(false);
    await expect(assertRealFolder(H('.aw\u017f'))).rejects.toThrow(/System folders/);
    await expect(saveOutput({ kind: 'image', data: `data:image/png;base64,${PNG.toString('base64')}`, stem: 'credentials', format: 'png', saveTo: 'folder', folder: '~/.aw\u017f' }))
      .rejects.toThrow(/System folders/);
    await expect(saveOutput({ kind: 'text', text: 'x', stem: 'notes', format: 'md', saveTo: 'folder', folder: '~/.cur\u017for/rules' })).rejects.toThrow(/System folders/);
    expect(fs.existsSync(H('.aws'))).toBe(false);
    expect(fs.existsSync(H('.aw\u017f'))).toBe(false);
    expect(fs.existsSync(H('.cursor'))).toBe(false);
  });
});

describe('BRK-04 P1 preflight: a dangling folder link is refused before anything is sent', () => {
  it('assertWritableFolder + checkExpandTarget refuse a CloudStorage link whose target is missing', async () => {
    const link = H('Library/CloudStorage/Dangling');
    fs.symlinkSync(H('Library/NotYet'), link);
    const { assertWritableFolder } = await import('@/lib/files/saveOutput');
    const { checkExpandTarget } = await import('@/lib/expand/server');
    await expect(assertWritableFolder(link)).rejects.toThrow(/link to a folder that is not there/);
    await expect(assertWritableFolder(path.join(link, 'sub'))).rejects.toThrow(/link to a folder that is not there/);
    await expect(checkExpandTarget({ saveTo: 'folder', folder: link, source: {} } as never)).rejects.toThrow(/not there|System folders/);
    expect(fs.existsSync(H('Library/NotYet'))).toBe(false);
    fs.rmSync(link);
  });
});

describe('O7 draft index cached per draft by mtime (BRK-07)', () => {
  it('parses only changed drafts; callers share one scan; deleted drafts leave the index; oversize drafts are skipped', async () => {
    const big = Array.from({ length: 2000 }, (_, i) => ({ id: `n${i}`, type: 'generate', variants: [{ id: 'v', image: `data:image/png;base64,${'A'.repeat(2000)}` }] }));
    const files: string[] = [];
    for (let k = 0; k < 3; k += 1) {
      const f = path.join(CLOUD, `idx${k}.png`);
      files.push(f);
      writeDraft(`big${k}`, [{ file: f }], 'image-expand', big);
    }
    const first = await draftIndex();
    expect(first.parsed).toBe(3);
    expect(first.resize.map((r) => r.file).sort()).toEqual(files.sort());
    const again = await draftIndex();
    expect(again.parsed).toBe(0);
    // One autosave touches one draft → only that draft is parsed again (5fee2e5: all 3).
    const t = path.join(DATA, 'pipeline-big0-draft.json');
    fs.utimesSync(t, new Date(), new Date(Date.now() + 5000));
    expect((await draftIndex()).parsed).toBe(1);
    // Concurrent callers share ONE scan.
    fs.utimesSync(t, new Date(), new Date(Date.now() + 9000));
    const [x, y] = [draftIndex(), draftIndex()];
    expect(x).toBe(y);
    expect((await x).parsed).toBe(1);
    // Deleted draft → its refs are gone.
    fs.rmSync(path.join(DATA, 'pipeline-big2-draft.json'));
    expect((await draftIndex()).resize.map((r) => r.file).sort()).toEqual(files.slice(0, 2).sort());
    // A draft over 64 MB (sparse file) is skipped, never read.
    const huge = path.join(DATA, 'pipeline-huge-draft.json');
    await fsp.writeFile(huge, '{"nodes":[]}');
    await fsp.truncate(huge, 65 * 1024 * 1024);
    const r = await draftIndex();
    expect(r.parsed).toBe(0);
  });
});
