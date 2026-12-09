import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { generatedNameFromUrl, listTrash, purgeItem, restoreItem, safeGeneratedName, trashItem, type TrashDirs } from '@/lib/storage/trash';

let dirs: TrashDirs;
let base: string;

beforeEach(async () => {
  base = await fs.mkdtemp(path.join(os.tmpdir(), 'ars-trash-'));
  dirs = { generatedDir: path.join(base, 'generated'), trashDir: path.join(base, 'trash') };
  await fs.mkdir(dirs.generatedDir, { recursive: true });
});
afterEach(async () => { await fs.rm(base, { recursive: true, force: true }); });

const has = async (p: string) => fs.access(p).then(() => true, () => false);

describe('trash bin', () => {
  it('moves the file and its owner sidecar out of public/generated, so the disk scan cannot list it again', async () => {
    await fs.writeFile(path.join(dirs.generatedDir, 'x.png'), 'png');
    await fs.writeFile(path.join(dirs.generatedDir, '.x.png.owner.json'), '{}');
    const rec = await trashItem({ filename: 'x.png', name: 'x.png', folderPath: '/projects/p/generated', asset: { id: 'disk-x.png', thumbnail: '/generated/x.png' } }, dirs);
    expect(await has(path.join(dirs.generatedDir, 'x.png'))).toBe(false);
    expect(await has(path.join(dirs.generatedDir, '.x.png.owner.json'))).toBe(false);
    expect(rec).toMatchObject({ filename: 'x.png', folderPath: '/projects/p/generated', sizeBytes: 3 });
    expect((await listTrash(dirs)).map((r) => r.id)).toEqual([rec.id]);
  });

  it('restores to the same name, or a free one when the name was reused meanwhile', async () => {
    await fs.writeFile(path.join(dirs.generatedDir, 'x.png'), 'one');
    await fs.writeFile(path.join(dirs.generatedDir, '.x.png.owner.json'), '{"p":1}');
    const rec = await trashItem({ filename: 'x.png', name: 'x.png', folderPath: '/library' }, dirs);
    await fs.writeFile(path.join(dirs.generatedDir, 'x.png'), 'two');
    const back = await restoreItem(rec.id, dirs);
    expect(back.filename).toBe('x (restored).png');
    expect(back.url).toBe('/generated/x%20(restored).png');
    expect(await fs.readFile(path.join(dirs.generatedDir, 'x (restored).png'), 'utf8')).toBe('one');
    expect(await has(path.join(dirs.generatedDir, '.x (restored).png.owner.json'))).toBe(true);
    expect(await listTrash(dirs)).toEqual([]);
  });

  it('purges for good', async () => {
    await fs.writeFile(path.join(dirs.generatedDir, 'y.png'), 'y');
    const rec = await trashItem({ filename: 'y.png', name: 'y.png', folderPath: '/library' }, dirs);
    await purgeItem(rec.id, dirs);
    expect(await listTrash(dirs)).toEqual([]);
    expect(await has(path.join(dirs.trashDir, rec.id))).toBe(false);
  });

  it('keeps entries without a file (inline pictures) restorable from the manifest', async () => {
    const rec = await trashItem({ name: 'note.png', folderPath: '/imports', asset: { id: 'a1', type: 'image' } }, dirs);
    expect(rec.filename).toBeUndefined();
    const back = await restoreItem(rec.id, dirs);
    expect(back.asset).toMatchObject({ id: 'a1' });
  });

  it('refuses paths, dotfiles and bad ids', async () => {
    expect(() => safeGeneratedName('../x.png')).toThrow();
    expect(() => safeGeneratedName('.x.png.owner.json')).toThrow();
    await expect(trashItem({ filename: 'a/b.png' }, dirs)).rejects.toThrow();
    await expect(restoreItem('../../etc', dirs)).rejects.toThrow();
    expect(generatedNameFromUrl('/generated/a%20b.png?v=2')).toBe('a b.png');
    expect(generatedNameFromUrl('/api/files/generated/c.webp')).toBe('c.webp');
    expect(generatedNameFromUrl('https://x/generated/c.webp')).toBeNull();
  });
});
