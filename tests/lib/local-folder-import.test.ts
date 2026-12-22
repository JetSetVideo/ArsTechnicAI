import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  browseFolder,
  forgetFolder,
  isInsideFolder,
  isPictureName,
  quickRoots,
  rememberFolder,
  rememberedFolder,
  resolveUserFolder,
} from '@/lib/import/localFolder';
import { localFolderStorageKey } from '@/lib/import/localFolderClient';
import { BROWSER_FOLDER_DB, BROWSER_FOLDER_STORE } from '@/lib/import/browserFolder';
import { filterPictures, groupPictures, sortPictures, type BrowserPicture } from '@/lib/import/folderBrowserModel';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('local folder import memory', () => {
  let dataDir = '';
  let picturesDir = '';
  const env = () => ({ ...process.env, ARS_DATA_DIR: dataDir });

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(tmpdir(), 'ars-folder-mem-'));
    // On macOS os.tmpdir() lives under /var/folders (which isBlockedFolder blocks); /tmp is a non-system scratch root.
    const picsParent = process.platform === 'darwin' ? '/tmp' : tmpdir();
    picturesDir = await mkdtemp(path.join(picsParent, 'ars-folder-pics-'));
    await writeFile(path.join(picturesDir, 'one.png'), PNG);
    await mkdir(path.join(picturesDir, 'nested'));
    await writeFile(path.join(picturesDir, 'nested', 'two.png'), PNG);
    await writeFile(path.join(picturesDir, 'notes.txt'), 'not a picture');
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
    await rm(picturesDir, { recursive: true, force: true });
  });

  it('remembers a folder for one project only, in the gitignored data dir', async () => {
    await rememberFolder('proj-aaa', picturesDir, env());
    expect(await rememberedFolder('proj-aaa', env())).toMatchObject({ path: picturesDir });
    expect(await rememberedFolder('proj-bbb', env())).toBeNull();

    const stored = JSON.parse(await readFile(path.join(dataDir, 'local-import-folders.json'), 'utf8')) as {
      folders: Record<string, { path: string }>;
    };
    expect(stored.folders['proj-aaa'].path).toBe(picturesDir);
    expect(stored.folders['proj-bbb']).toBeUndefined();

    await forgetFolder('proj-aaa', env());
    expect(await rememberedFolder('proj-aaa', env())).toBeNull();
  });

  it('lists pictures in the chosen folder and keeps subfolder pictures behind the recursive flag', async () => {
    const flat = await browseFolder(picturesDir);
    expect(flat.exists).toBe(true);
    expect(flat.pictures.map((p) => p.name)).toEqual(['one.png']);
    expect(flat.folders.map((f) => f.name)).toEqual(['nested']);

    const deep = await browseFolder(picturesDir, { recursive: true });
    expect(deep.pictures.map((p) => p.name).sort()).toEqual(['one.png', 'two.png']);
  });

  it('refuses system folders and keeps pictures inside the chosen folder', async () => {
    await expect(rememberFolder('proj-aaa', '/etc', env())).rejects.toThrow(/off limits|not a folder|not found/i);
    expect(isInsideFolder(path.join(picturesDir, 'one.png'), picturesDir)).toBe(true);
    expect(isInsideFolder('/etc/passwd', picturesDir)).toBe(false);
    const root = await browseFolder('/');
    expect(root.exists).toBe(true);
    expect(root.folders.some((folder) => ['tmp', 'home', 'Users', 'Volumes'].includes(folder.name))).toBe(true);
    expect(isPictureName('shot.JPG')).toBe(true);
    expect(isPictureName('notes.txt')).toBe(false);
  });

  it('scopes the browser cache key to the project id', () => {
    expect(localFolderStorageKey('proj-aaa')).toBe('ars:local-import-folder:proj-aaa');
    expect(localFolderStorageKey('proj-bbb')).not.toBe(localFolderStorageKey('proj-aaa'));
  });
});

describe('explorer folder import wiring', () => {
  it('adds a folder picker to the Explorer and never hardcodes a user path', async () => {
    const { readFileSync } = await import('node:fs');
    const panel = readFileSync(path.resolve(__dirname, '../../components/layout/ExplorerPanel.tsx'), 'utf8');
    const dialog = readFileSync(path.resolve(__dirname, '../../components/layout/FolderImportDialog.tsx'), 'utf8');
    expect(panel).toMatch(/data-folder-import-open/);
    expect(panel).toMatch(/FolderImportDialog/);
    expect(dialog).toMatch(/Choose a folder on this computer/);
    expect(dialog).toMatch(/data-folder-import-path/);
    expect(dialog).toMatch(/data-folder-import-search/);
    expect(dialog).toMatch(/Machine disk \(local server\)/);
    expect(panel).toMatch(/Filter files/);
    const browserFolder = readFileSync(path.resolve(__dirname, '../../lib/import/browserFolder.ts'), 'utf8');
    expect(browserFolder).toMatch(/ars-local-import/);
    expect(browserFolder).toMatch(/projectFolders/);
    expect(dialog).not.toMatch(/\/Users\/[^/\s]+\/Library\/CloudStorage/);
    expect(dialog).not.toMatch(/OneDrive-Personnel/);
  });
});

describe('folder browser filter and structure', () => {
  const pics: BrowserPicture[] = [
    { id: 'a', name: 'b.png', relativePath: 'trip/b.png', folder: 'trip', bytes: 20, modifiedAt: 200, type: 'png' },
    { id: 'b', name: 'a.jpg', relativePath: 'a.jpg', folder: '', bytes: 5, modifiedAt: 100, type: 'jpg' },
    { id: 'c', name: 'c.webp', relativePath: 'trip/c.webp', folder: 'trip', bytes: 50, modifiedAt: 300, type: 'webp' },
  ];

  it('filters by name or folder and by type', () => {
    expect(filterPictures(pics, 'trip', 'all').map((p) => p.name)).toEqual(['b.png', 'c.webp']);
    expect(filterPictures(pics, '', 'jpg').map((p) => p.name)).toEqual(['a.jpg']);
  });

  it('sorts and groups without losing pictures', () => {
    expect(sortPictures(pics, 'size', 'desc').map((p) => p.name)).toEqual(['c.webp', 'b.png', 'a.jpg']);
    const groups = groupPictures(sortPictures(pics, 'name', 'asc'), 'folder');
    expect(groups.map((g) => g.label)).toEqual(['This folder', 'trip']);
    expect(groups.reduce((n, g) => n + g.pictures.length, 0)).toBe(3);
  });

  it('keeps the IndexedDB database name local and per project', () => {
    expect(BROWSER_FOLDER_DB).toBe('ars-local-import');
    expect(BROWSER_FOLDER_STORE).toBe('projectFolders');
  });

  it('dynamically discovers CloudStorage OneDrive, iCloud Drive, standard folders, and deduplicates symlinks', async () => {
    const fakeHome = await mkdtemp(path.join(tmpdir(), 'ars-fake-home-'));
    try {
      const cloudOneDrive = path.join(fakeHome, 'Library', 'CloudStorage', 'OneDrive-Test');
      const icloud = path.join(fakeHome, 'Library', 'Mobile Documents', 'com~apple~CloudDocs');
      await mkdir(cloudOneDrive, { recursive: true });
      await mkdir(icloud, { recursive: true });
      await mkdir(path.join(fakeHome, 'Pictures'), { recursive: true });
      await mkdir(path.join(fakeHome, 'Desktop'), { recursive: true });
      await symlink(cloudOneDrive, path.join(fakeHome, 'OneDrive')).catch(() => {});

      const roots = await quickRoots(fakeHome, 'darwin');
      const labels = roots.map((r) => r.label);
      expect(labels).toContain('OneDrive-Test');
      expect(labels).toContain('iCloud Drive');
      expect(labels).toContain('Pictures');
      expect(labels).toContain('Desktop');
      expect(labels).toContain('Home');
      // Symlink pointing to the same OneDrive folder should be deduplicated.
      expect(labels.filter((l) => /^onedrive/i.test(l))).toHaveLength(1);
    } finally {
      await rm(fakeHome, { recursive: true, force: true });
    }
  });

  it('normalizes trailing slashes from Finder paths', () => {
    expect(resolveUserFolder('/tmp/example-folder/')).toBe('/tmp/example-folder');
    expect(resolveUserFolder('/')).toBe('/');
  });
});
