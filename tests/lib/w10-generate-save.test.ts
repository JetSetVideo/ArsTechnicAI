// W10 lane `generate` — lib/files/saveOutput.ts + POST /api/pipeline/save-output. Temp folders only:
// the project library is redirected with ARS_GENERATED_DIR; nothing touches public/generated.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { resolveOutputFolder, saveOutput, SaveOutputError } from '@/lib/files/saveOutput';
import { handleSaveOutput } from '../../pages/api/pipeline/save-output';

let root = '';
let lib = '';
let shop = '';
let png = '';
let prevDir: string | undefined;

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.homedir(), '.ars-w10-generate-save-'));
  lib = path.join(root, 'generated');
  shop = path.join(root, 'Desktop shop');
  await fs.mkdir(lib, { recursive: true });
  prevDir = process.env.ARS_GENERATED_DIR;
  process.env.ARS_GENERATED_DIR = lib;
  const buf = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 200, g: 80, b: 40 } } }).png().toBuffer();
  png = `data:image/png;base64,${buf.toString('base64')}`;
});
afterAll(async () => {
  if (prevDir === undefined) delete process.env.ARS_GENERATED_DIR; else process.env.ARS_GENERATED_DIR = prevDir;
  if (root) await fs.rm(root, { recursive: true, force: true });
});

describe('saveOutput — names, folders, never overwrite', () => {
  it('project folder: ASCII name, url, owner sidecar, real WebP of the right size', async () => {
    const r = await saveOutput({ kind: 'image', data: png, stem: 'Café shop_white', format: 'webp', saveTo: 'project', projectId: 'proj-abc' });
    expect(r.library).toBe(true);
    expect(r.fileName).toBe('Cafe-shop_white.webp');
    expect(r.url).toBe('/generated/Cafe-shop_white.webp');
    expect(r.thumb).toBeUndefined();
    const meta = await sharp(path.join(lib, r.fileName)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 64, 48]);
    const side = await fs.readdir(lib);
    expect(side.some((f) => f.startsWith('.') && f.includes('Cafe-shop_white'))).toBe(true);
  });

  it('a taken name gets _2, then _3 — the first file is untouched', async () => {
    const a = await saveOutput({ kind: 'image', data: png, stem: 'SKU101_white', format: 'png', saveTo: 'project' });
    const before = await fs.readFile(path.join(lib, a.fileName));
    const b = await saveOutput({ kind: 'image', data: png, stem: 'SKU101_white', format: 'png', saveTo: 'project' });
    const c = await saveOutput({ kind: 'image', data: png, stem: 'SKU101_white', format: 'png', saveTo: 'project' });
    expect([a.fileName, b.fileName, c.fileName]).toEqual(['SKU101_white.png', 'SKU101_white_2.png', 'SKU101_white_3.png']);
    expect((await fs.readFile(path.join(lib, a.fileName))).equals(before)).toBe(true);
  });

  it('another folder + sub-folder: created, keeps the typed name, thumb instead of url; JPEG flattened', async () => {
    const r = await saveOutput({ kind: 'image', data: png, stem: 'Épisode 4 – plan 12', format: 'jpg', saveTo: 'folder', folder: shop, subfolder: 'ep04/' });
    expect(r.folder).toBe(path.join(shop, 'ep04'));
    expect(r.fileName).toBe('Épisode 4 – plan 12.jpg');
    expect(r.url).toBeUndefined();
    expect(r.thumb).toMatch(/^data:image\/jpeg;base64,/);
    expect((await sharp(r.outputPath).metadata()).format).toBe('jpeg');
  });

  it('same / sub-folder beside the picture; no picture folder → project folder (fellBack)', async () => {
    const origin = path.join(shop, 'SKU101.png');
    expect(resolveOutputFolder({ saveTo: 'same', originPath: origin }).folder).toBe(shop);
    expect(resolveOutputFolder({ saveTo: 'subfolder', originPath: origin, subfolder: 'out' }).folder).toBe(path.join(shop, 'out'));
    const evil = resolveOutputFolder({ saveTo: 'subfolder', originPath: origin, subfolder: '../../etc' }).folder;
    expect(path.dirname(evil)).toBe(shop); // one plain segment beside the picture, never a climb
    expect(path.basename(evil)).toBe('_.._etc');
    expect(resolveOutputFolder({ saveTo: 'same' })).toMatchObject({ folder: lib, library: true, fellBack: true });
  });

  it('system folders and empty folders are refused', async () => {
    expect(() => resolveOutputFolder({ saveTo: 'folder', folder: '/etc' })).toThrow(SaveOutputError);
    expect(() => resolveOutputFolder({ saveTo: 'folder', folder: '' })).toThrow(/Choose a folder/);
    await expect(saveOutput({ kind: 'image', data: png, stem: 'x', saveTo: 'folder', folder: '/System/Library' })).rejects.toThrow(/off limits/);
  });

  it('text outputs (.txt / .json), and a library picture copied under a new name (Nano Banana 3 result)', async () => {
    const t = await saveOutput({ kind: 'text', text: '{"alt":"Oak stool"}', stem: 'SKU101_alt', format: 'json', saveTo: 'project' });
    expect(t.fileName).toBe('SKU101_alt.json');
    expect(await fs.readFile(path.join(lib, t.fileName), 'utf8')).toBe('{"alt":"Oak stool"}');
    await fs.writeFile(path.join(lib, 'nb3-abc-edit-0.png'), Buffer.from(png.split(',')[1], 'base64'));
    const c = await saveOutput({ kind: 'image', url: '/generated/nb3-abc-edit-0.png', stem: 'panel12_fixed', format: 'webp', saveTo: 'project' });
    expect(c.fileName).toBe('panel12_fixed.webp');
    await expect(saveOutput({ kind: 'image', url: '/generated/../secret.png', stem: 'x' })).rejects.toThrow(/Not a library picture|not found/);
    await expect(saveOutput({ kind: 'image', data: 'data:image/png;base64,AAAA', stem: 'x' })).rejects.toThrow(/Not a picture/);
  });
});

function mockRes() {
  const res: any = { statusCode: 0, body: undefined, headers: {} };
  res.setHeader = (k: string, v: string) => { res.headers[k] = v; };
  res.status = (c: number) => { res.statusCode = c; return res; };
  res.json = (b: unknown) => { res.body = b; return res; };
  return res;
}

describe('POST /api/pipeline/save-output', () => {
  const owner = { kind: 'local' } as never;
  const viewer = { kind: 'user', roles: ['USER'], userId: 'u1' } as never;

  it('owner saves to another folder; a signed-in non-owner gets 403 for local folders', async () => {
    const ok = mockRes();
    await handleSaveOutput({ method: 'POST', headers: {}, body: { kind: 'image', data: png, stem: 'owner_ok', saveTo: 'folder', folder: shop } } as never, ok, owner);
    expect(ok.statusCode).toBe(200);
    expect(ok.body.outputPath).toBe(path.join(shop, 'owner_ok.webp'));
    const no = mockRes();
    await handleSaveOutput({ method: 'POST', headers: {}, body: { kind: 'image', data: png, stem: 'x', saveTo: 'folder', folder: shop } } as never, no, viewer);
    expect(no.statusCode).toBe(403);
  });

  it('non-owner "same folder" quietly saves to the project library; x-ars-project sets the owner', async () => {
    const res = mockRes();
    await handleSaveOutput({ method: 'POST', headers: { 'x-ars-project': 'proj-hdr' }, body: { kind: 'image', data: png, stem: 'viewer_same', saveTo: 'same', originPath: path.join(shop, 'a.png') } } as never, res, viewer);
    expect(res.statusCode).toBe(200);
    expect(res.body.library).toBe(true);
    expect(res.body.url).toBe('/generated/viewer_same.webp');
    const sidecars = (await fs.readdir(lib)).filter((f) => f.startsWith('.') && f.includes('viewer_same'));
    expect(sidecars).toHaveLength(1);
    expect(await fs.readFile(path.join(lib, sidecars[0]), 'utf8')).toContain('proj-hdr');
  });

  // R15 FIX ADV-02: GET now reads back an other-folder save (?file=); without a file it is a 400, other verbs 405.
  it('405 on PUT, 400 on GET without a file, 400 on a bad kind', async () => {
    const g = mockRes();
    await handleSaveOutput({ method: 'PUT', headers: {} } as never, g, owner);
    expect(g.statusCode).toBe(405);
    const g2 = mockRes();
    await handleSaveOutput({ method: 'GET', headers: {}, query: {} } as never, g2, owner);
    expect(g2.statusCode).toBe(400);
    const b = mockRes();
    await handleSaveOutput({ method: 'POST', headers: {}, body: { kind: 'video', stem: 'x' } } as never, b, owner);
    expect(b.statusCode).toBe(400);
  });
});
