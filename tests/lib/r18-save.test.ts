// R18 lane SAVE — N1 "results always show".
//  • cloud-sync folders (~/Library/CloudStorage/<provider>/…, iCloud Drive) are user folders; the rest of ~/Library stays blocked;
//  • Resize (/api/expand/run → runExpand) saves through save-output's checks (typed + real path, K7 agent/app folders,
//    SEC-04, write permission — all BEFORE the model) and records the file so GET save-output?file= serves it;
//  • Resize results saved before R18 are registered one by one by the owner's "Show it here" (R18 FIX O5);
//  • Extend never falls back to a pricier model; a billed no-picture answer stops (SEC-02/03 for Resize).
// No network, no real HOME: a fake HOME under ~/.hermes/cache/scratch shaped like ~/Library/CloudStorage/<provider>/…;
// the user's drafts and files are never read (ARS_DATA_DIR = a scratch data folder).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { checkSaveFolder, isBlockedFolder, isCloudFolder } from '@/lib/files/saveFolder';
import {
  draftResizePaths, forgetDraftIndex, forgetSavedFiles, registerSavedFile, savedPictureFile, savedPictureState,
} from '@/lib/files/saveOutput';
import { checkExpandTarget, runExpand, type ExpandResult } from '@/lib/expand/server';
import { expandCandidates, makeGeminiCaller, ModelError, type ModelCaller } from '@/lib/expand/gemini';
import { handleRegisterSaved } from '@/pages/api/pipeline/register-saved';

const REAL_HOME = os.homedir();
const ROOT = path.join(REAL_HOME, '.hermes', 'cache', 'scratch', 'r18', 'save', `vt-${process.pid}-${Date.now().toString(36)}`);
const HOME = path.join(ROOT, 'home');
const CLOUD = path.join(HOME, 'Library', 'CloudStorage', 'OneDrive-Test', 'AI-Generated');
const ICLOUD = path.join(HOME, 'Library', 'Mobile Documents', 'com~apple~CloudDocs', 'Pics');
const AGENTS = path.join(HOME, 'Library', 'LaunchAgents');
const DATA = path.join(ROOT, 'data');
let source = '';
const saved = { HOME: process.env.HOME, ARS_DATA_DIR: process.env.ARS_DATA_DIR };

const noModel: ModelCaller = async () => { throw new Error('model must not be called'); };
function countingModel(calls: unknown[]): ModelCaller {
  return async (call) => {
    calls.push(call.model);
    const image = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#3a6' } }).png().toBuffer();
    return { image, mime: 'image/png', model: call.model ?? 'gemini-nano-banana-3' };
  };
}
const FIT = { outputSize: '1K', ratio: '1:1', fit: 'crop', anchor: 'auto', nameTemplate: '{name}_r18', format: 'png' };
const EXTEND = { outputSize: '1K', ratio: '16:9', fit: 'extend', anchor: 'auto', nameTemplate: '{name}_ext', format: 'png', model: 'gemini-nano-banana-3' };
const previewUrl = (p: string) => `/api/pipeline/save-output?file=${encodeURIComponent(p)}`;

beforeAll(async () => {
  process.env.HOME = HOME; // os.homedir() follows HOME: every guard sees the fake home
  process.env.ARS_DATA_DIR = DATA;
  for (const d of [CLOUD, ICLOUD, AGENTS, path.join(HOME, 'Pictures'), path.join(HOME, '.claude'), DATA]) await fs.mkdir(d, { recursive: true });
  source = path.join(HOME, 'Pictures', 'car.png');
  await sharp({ create: { width: 160, height: 90, channels: 3, background: '#c85' } }).png().toFile(source);
});
afterAll(async () => {
  if (saved.HOME === undefined) delete process.env.HOME; else process.env.HOME = saved.HOME;
  if (saved.ARS_DATA_DIR === undefined) delete process.env.ARS_DATA_DIR; else process.env.ARS_DATA_DIR = saved.ARS_DATA_DIR;
  await fs.rm(ROOT, { recursive: true, force: true });
});
beforeEach(() => { forgetSavedFiles(); forgetDraftIndex(); });

describe('N1 cloud-sync folders are user folders (pure rule, typed and absolute)', () => {
  it('allows a provider folder and below; blocks the CloudStorage root, dot-entries and the rest of ~/Library', () => {
    const h = '/Users/ann';
    expect(isBlockedFolder('/Users/ann/Library/CloudStorage/OneDrive-Personnel/LouisRobertPelletier/AI-Generated', h)).toBe(false);
    expect(isBlockedFolder('~/Library/CloudStorage/Dropbox/Pics')).toBe(false);
    expect(isBlockedFolder('/Users/ann/Library/CloudStorage/GoogleDrive-ann@x.com/My Drive', h)).toBe(false);
    expect(isBlockedFolder('~/Library/Mobile Documents/com~apple~CloudDocs/Pics')).toBe(false);
    expect(isBlockedFolder('/Users/ann/Library/CloudStorage', h)).toBe(true);
    expect(isBlockedFolder('/Users/ann/Library/CloudStorage/.tmp', h)).toBe(true);
    expect(isBlockedFolder('~/Library/CloudStorage/OneDrive/.Trash')).toBe(true);
    expect(isBlockedFolder('~/Library/Mobile Documents/com~apple~Pages')).toBe(true);
    expect(isBlockedFolder('~/Library/Mobile Documents')).toBe(true);
    expect(isBlockedFolder('~/Library/LaunchAgents')).toBe(true);
    expect(isBlockedFolder('~/Library/Application Support/CloudStorage/x')).toBe(true);
    expect(isBlockedFolder('~/.ssh')).toBe(true);
    expect(isBlockedFolder('~/.claude/skills')).toBe(true);
    // The app checkout stays blocked even if someone keeps it in a cloud folder.
    expect(isBlockedFolder('/Users/ann/Library/CloudStorage/Dropbox/app/x', h, ['/Users/ann/Library/CloudStorage/Dropbox/app'])).toBe(true);
    expect(isCloudFolder('library/cloudstorage/')).toBe(false);
    expect(checkSaveFolder({ saveTo: 'folder', folder: '~/Library/CloudStorage/OneDrive-Personnel/AI-Generated/' })).toBeNull();
    expect(checkSaveFolder({ saveTo: 'folder', folder: '~/Library/Preferences' })).toMatch(/system folder/);
  });
});

describe('N1 Resize saves through the save-output checks and records the file', () => {
  it('free Fit into a CloudStorage folder: 0 model calls, written, and the card preview serves it', async () => {
    const r = await runExpand({ source: { path: source }, ...FIT, saveTo: 'folder', folder: `${CLOUD}/` } as never, { callModel: noModel, apiKey: '' }) as ExpandResult;
    expect(path.resolve(r.folder)).toBe(CLOUD);
    expect(r.generated).toBe(false);
    const pic = await savedPictureFile(r.outputPath);
    expect(pic.type).toBe('image/png');
    expect((await fs.readFile(path.join(DATA, 'saved-outputs.jsonl'), 'utf8'))).toContain(r.fileName);
  });

  it('Extend into iCloud Drive: exactly 1 model call, recorded, never overwrites (second save = _2)', async () => {
    const calls: unknown[] = [];
    const a = await runExpand({ source: { path: source }, ...EXTEND, saveTo: 'folder', folder: ICLOUD } as never, { callModel: countingModel(calls), apiKey: 'k' }) as ExpandResult;
    const b = await runExpand({ source: { path: source }, ...EXTEND, saveTo: 'folder', folder: ICLOUD } as never, { callModel: countingModel(calls), apiKey: 'k' }) as ExpandResult;
    expect(calls).toEqual(['gemini-nano-banana-3', 'gemini-nano-banana-3']);
    expect(a.fileName).toBe('car_ext.png');
    expect(b.fileName).toBe('car_ext_2.png');
    await expect(savedPictureFile(b.outputPath)).resolves.toMatchObject({ type: 'image/png' });
  });

  it('refuses ~/Library (non-cloud), agent dot-folders and the app checkout BEFORE paying (0 model calls, 0 files)', async () => {
    const calls: unknown[] = [];
    for (const folder of [AGENTS, path.join(HOME, '.claude', 'skills'), path.join(process.cwd(), 'r18-save-probe'), '~/.ssh', '/etc']) {
      await expect(runExpand({ source: { path: source }, ...EXTEND, saveTo: 'folder', folder } as never, { callModel: countingModel(calls), apiKey: 'k' }))
        .rejects.toThrow(/System folders/);
    }
    expect(calls).toHaveLength(0);
    expect(await fs.readdir(AGENTS)).toEqual([]);
    await expect(fs.stat(path.join(process.cwd(), 'r18-save-probe'))).rejects.toThrow();
  });

  it('SEC-04 real path: a link that leads into ~/Library is refused before paying; Same folder of a blocked picture too', async () => {
    const link = path.join(HOME, 'Pictures', 'innocent');
    await fs.symlink(AGENTS, link);
    const calls: unknown[] = [];
    await expect(runExpand({ source: { path: source }, ...EXTEND, saveTo: 'folder', folder: link } as never, { callModel: countingModel(calls), apiKey: 'k' }))
      .rejects.toThrow(/System folders/);
    const inAgents = path.join(AGENTS, 'x.png');
    await fs.copyFile(source, inAgents);
    await expect(runExpand({ source: { path: inAgents }, ...EXTEND, saveTo: 'same' } as never, { callModel: countingModel(calls), apiKey: 'k' }))
      .rejects.toThrow(/System folders/);
    expect(calls).toHaveLength(0);
    await fs.rm(inAgents);
  });

  it('checkOnly target: same answers as the save, nothing written', async () => {
    await expect(checkExpandTarget({ saveTo: 'folder', folder: path.join(CLOUD, 'new-sub'), source: {} })).resolves.toEqual({ folder: path.join(CLOUD, 'new-sub'), library: false });
    await expect(fs.stat(path.join(CLOUD, 'new-sub'))).rejects.toThrow();
    await expect(checkExpandTarget({ saveTo: 'folder', folder: AGENTS, source: {} })).rejects.toThrow(/System folders/);
    await expect(checkExpandTarget({ saveTo: 'project', source: {} })).resolves.toMatchObject({ library: true });
  });
});

describe('N1 registration of Resize results saved before R18', () => {
  async function draft(name: string, nodes: unknown[]) {
    await fs.writeFile(path.join(DATA, `pipeline-${name}-draft.json`), JSON.stringify({ projectId: name, nodes, edges: [] }));
  }
  const resizeNode = (variants: unknown[], type = 'image-expand') => ({ id: `n-${Math.random()}`, type, title: 'Resize', params: {}, variants });
  const version = (p: string, image = previewUrl(p)) => ({ id: `v-${Math.random()}`, image, meta: { name: path.basename(p), outputPath: p } });

  // R18 FIX O5 (lane SAFE) changed this behaviour on purpose (BRK-05): no automatic adoption from drafts and no bulk
  // registration — the owner's "Show it here" registers ONE file (registerSavedFile). Same refusals, same reasons.
  it('a pre-R18 file (written without the ledger) shows after "Show it here" when a draft names it; refusals keep their plain reason', async () => {
    const old = path.join(CLOUD, 'Louis-Robert-Car-Paris.png');
    await fs.copyFile(source, old); // stands for the pre-R18 Resize write (no ledger line)
    const text = path.join(CLOUD, 'fake.png');
    await fs.writeFile(text, 'not a picture');
    const blocked = path.join(AGENTS, 'agent.png');
    await fs.copyFile(source, blocked);
    const linked = path.join(CLOUD, 'linked.png');
    await fs.symlink(old, linked);
    const unnamed = path.join(CLOUD, 'unnamed.png');
    await fs.copyFile(source, unnamed);
    const otherType = path.join(CLOUD, 'other.png');
    await fs.copyFile(source, otherType);

    // Before any draft names it, the preview refuses exactly like HEAD did for the user's file.
    await expect(savedPictureFile(old)).rejects.toThrow(/this app saved/);
    expect(await savedPictureState(old)).toEqual({ ok: false, reason: 'this app did not save it' });

    await draft('r18save-a', [
      resizeNode([version(old), version(text), version(blocked), version(linked), version(unnamed, 'data:image/jpeg;base64,AAAA')]),
      resizeNode([version(otherType)], 'generate'),
    ]);
    expect((await draftResizePaths()).sort()).toEqual([blocked, linked, old, text].sort());

    // A draft naming it is not enough any more: the card offers "Show it here", the preview still refuses.
    expect(await savedPictureState(old)).toEqual({ ok: false, reason: 'saved before this version', canRegister: true });
    await expect(savedPictureFile(old)).rejects.toThrow(/this app saved/);
    await expect(registerSavedFile(old)).resolves.toMatchObject({ ok: true, known: false });
    await expect(registerSavedFile(old)).resolves.toMatchObject({ ok: true, known: true });
    await expect(savedPictureFile(old)).resolves.toMatchObject({ type: 'image/png' });

    await expect(registerSavedFile(text)).rejects.toThrow(/not a PNG, JPEG or WebP picture/);
    await expect(registerSavedFile(blocked)).rejects.toThrow(/system folder/);
    await expect(registerSavedFile(linked)).rejects.toThrow(/not a plain picture file/);
    await expect(registerSavedFile(unnamed)).rejects.toThrow(/No Resize result/);
    await expect(registerSavedFile(otherType)).rejects.toThrow(/No Resize result/);
    await expect(savedPictureFile(text)).rejects.toThrow();
    await expect(savedPictureFile(blocked)).rejects.toThrow(/System folders/);
    await expect(savedPictureFile(linked)).rejects.toThrow(/Only saved pictures/);
    await expect(savedPictureFile(unnamed)).rejects.toThrow(/this app saved/);
    await expect(savedPictureFile(otherType)).rejects.toThrow(/this app saved/);
    expect(await savedPictureState(blocked)).toEqual({ ok: false, reason: 'it is in a system folder' });
    expect(await savedPictureState(path.join(CLOUD, 'gone.png'))).toEqual({ ok: false, reason: 'the file is not there any more (moved, renamed or deleted)' });

    await fs.rm(path.join(DATA, 'pipeline-r18save-a-draft.json'));
  });

  it('register-saved route is owner only', async () => {
    const res = () => {
      const out: { status?: number; body?: unknown } = {};
      const r = { setHeader: () => r, status: (s: number) => { out.status = s; return r; }, json: (b: unknown) => { out.body = b; return r; } };
      return { r, out };
    };
    const a = res();
    await handleRegisterSaved({ method: 'POST', query: {}, headers: {}, body: { file: path.join(CLOUD, 'nope.png') } } as never, a.r as never, { kind: 'user', userId: 'u', roles: ['ADMIN'] } as never);
    expect(a.out.status).toBe(403);
    const b = res();
    await handleRegisterSaved({ method: 'GET', query: { file: path.join(CLOUD, 'nope.png') }, headers: {} } as never, b.r as never, { kind: 'local' } as never);
    expect(b.out).toEqual({ status: 200, body: { ok: false, reason: 'the file is not there any more (moved, renamed or deleted)' } });
  });
});

describe('Extend fallback cap (SEC-02/03 for Resize)', () => {
  const png = () => sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).png().toBuffer();
  function fake(seen: string[], answer: (model: string) => Response) {
    return (async (url: string) => { const m = url.split('/models/')[1].split(':')[0]; seen.push(m); return answer(m); }) as unknown as typeof fetch;
  }
  const missing = () => new Response(JSON.stringify({ error: { message: 'models/x is not found for API version v1beta' } }), { status: 404 });

  it('never offers a pricier fallback: Lite has none above it; Pro may fall to cheaper ones only', () => {
    expect(expandCandidates('gemini-3.1-flash-lite-image', 400)).toEqual(['gemini-3.1-flash-lite-image']); // cheapest: no fallback
    expect(expandCandidates('gemini-nano-banana-3', 400)).not.toContain('gemini-3-pro-image');
    expect(expandCandidates('gemini-nano-banana-3', 400)).not.toContain('gemini-3.1-flash-image');
    expect(expandCandidates('gemini-3-pro-image', 400)).toHaveLength(3);
    expect(expandCandidates('some-unpriced-model', 400)).toEqual(['some-unpriced-model']);
  });

  it('missing NB3 → no Pro / NB2 call; structured model-unavailable with the models tried', async () => {
    const seen: string[] = [];
    const call = makeGeminiCaller(fake(seen, missing));
    const err = await call({ apiKey: 'k', model: 'gemini-nano-banana-3', prompt: 'p', image: { mime: 'image/png', data: await png() }, aspectRatio: '16:9' }).catch((e) => e);
    expect(err).toBeInstanceOf(ModelError);
    expect(err.code).toBe('model-unavailable');
    expect(err.tried[0]).toBe('gemini-nano-banana-3');
    expect(seen).not.toContain('gemini-3-pro-image');
    expect(seen).not.toContain('gemini-3.1-flash-image');
  });

  it('a billed answer without a picture stops at ONE call (no second model billed)', async () => {
    const seen: string[] = [];
    const call = makeGeminiCaller(fake(seen, () => new Response(JSON.stringify({ candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: 'no' }] } }] }), { status: 200 })));
    const err = await call({ apiKey: 'k', model: 'gemini-3-pro-image', prompt: 'p', image: { mime: 'image/png', data: await png() }, aspectRatio: '1:1' }).catch((e) => e);
    expect(seen).toEqual(['gemini-3-pro-image']);
    expect(err).toMatchObject({ code: 'no-picture', billed: true, status: 422 });
  });

  it('a real fallback says so (fellBackFrom); upstream requests stay ≤ 6', async () => {
    const seen: string[] = [];
    const data = (await png()).toString('base64');
    const call = makeGeminiCaller(fake(seen, (m) => (m === 'gemini-3-pro-image' ? missing()
      : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data } }] } }] }), { status: 200 }))));
    const out = await call({ apiKey: 'k', model: 'gemini-3-pro-image', prompt: 'p', image: { mime: 'image/png', data: await png() }, aspectRatio: '1:1' });
    expect(out).toMatchObject({ model: 'gemini-nano-banana-3', fellBackFrom: 'gemini-3-pro-image' });
    const seen2: string[] = [];
    const bad = makeGeminiCaller(fake(seen2, () => new Response(JSON.stringify({ error: { message: 'Invalid value' } }), { status: 400 })));
    await bad({ apiKey: 'k', model: 'gemini-3-pro-image', prompt: 'p', image: { mime: 'image/png', data: await png() }, aspectRatio: '1:1' }).catch(() => null);
    expect(seen2.length).toBeLessThanOrEqual(6);
  });
});
