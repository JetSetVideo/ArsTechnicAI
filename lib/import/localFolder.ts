/**
 * Local picture-folder import: browse this machine's folders, remember one folder
 * per project, and list pictures in it.
 *
 * The remembered path is personal and machine-specific. It lives only in
 * `.ars-data/local-import-folders.json` (gitignored) and never in project
 * bundles, settings, or tracked files. Other machines and other accounts pick
 * their own folders.
 */
import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { isBlockedFolder } from '@/lib/files/saveFolder';
import { isSafeId } from '@/lib/security/safePath';
import { cleanUserPath, ExpandPathError } from '@/lib/expand/paths';
import { readJsonSafe } from '@/lib/storage/readJsonSafe';

export const PICTURE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tif', '.tiff', '.avif', '.svg', '.heic', '.heif']);
export const BROWSE_LIMIT = 400;
export const LIST_LIMIT = 500;
const MEMORY_FILE = 'local-import-folders.json';
const PICK_TIMEOUT_MS = 10 * 60 * 1000;

export interface RememberedFolder {
  path: string;
  savedAt: number;
}

interface MemoryFile {
  version: 1;
  folders: Record<string, RememberedFolder>;
}

export interface FolderEntry {
  name: string;
  path: string;
}

export interface PictureEntry {
  name: string;
  path: string;
  bytes: number;
  modifiedAt: number;
}

export type QuickRootKind =
  | 'cloud'
  | 'pictures'
  | 'desktop'
  | 'documents'
  | 'downloads'
  | 'home'
  | 'volumes'
  | 'computer';

export interface QuickRoot {
  label: string;
  path: string;
  kind?: QuickRootKind;
}

export interface BrowseResult {
  currentPath: string;
  parentPath: string | null;
  exists: boolean;
  error?: string;
  folders: FolderEntry[];
  pictures: PictureEntry[];
  truncated: boolean;
  quickRoots: QuickRoot[];
  hostPlatform: NodeJS.Platform;
  hostHome: string;
}

export function localDataDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.ARS_DATA_DIR?.trim() ? path.resolve(env.ARS_DATA_DIR.trim()) : path.join(process.cwd(), '.ars-data');
}

export function memoryFilePath(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(localDataDir(env), MEMORY_FILE);
}

export function isPictureName(name: string): boolean {
  if (!name || name.startsWith('.')) return false;
  return PICTURE_EXTS.has(path.extname(name).toLowerCase());
}

export function resolveUserFolder(raw: string): string {
  const cleaned = cleanUserPath(raw);
  if (cleaned === '/' || /^[A-Za-z]:[\\/]$/.test(cleaned)) return cleaned;
  return cleaned.replace(/[\\/]+$/, '') || '/';
}

export function folderIsOffLimits(abs: string, home = os.homedir()): boolean {
  return isBlockedFolder(abs, home);
}

export function isInsideFolder(filePath: string, folderPath: string): boolean {
  const file = path.resolve(filePath);
  const folder = path.resolve(folderPath);
  const rel = path.relative(folder, file);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

async function readMemory(env: NodeJS.ProcessEnv = process.env): Promise<MemoryFile> {
  const raw = await readJsonSafe<MemoryFile>(memoryFilePath(env));
  if (!raw || raw.version !== 1 || !raw.folders || typeof raw.folders !== 'object') {
    return { version: 1, folders: {} };
  }
  return { version: 1, folders: { ...raw.folders } };
}

async function writeMemory(memory: MemoryFile, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const dir = localDataDir(env);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const target = memoryFilePath(env);
  const tmp = `${target}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(memory, null, 2), { mode: 0o600 });
  await fs.rename(tmp, target);
}

export async function rememberedFolder(projectId: string, env: NodeJS.ProcessEnv = process.env): Promise<RememberedFolder | null> {
  if (!isSafeId(projectId)) return null;
  const memory = await readMemory(env);
  const entry = memory.folders[projectId];
  if (!entry || typeof entry.path !== 'string' || !entry.path.trim()) return null;
  return { path: entry.path, savedAt: typeof entry.savedAt === 'number' ? entry.savedAt : 0 };
}

export async function rememberFolder(projectId: string, folderPath: string, env: NodeJS.ProcessEnv = process.env): Promise<RememberedFolder> {
  if (!isSafeId(projectId)) throw new ExpandPathError('Invalid project');
  const abs = await assertReadableFolder(folderPath);
  const memory = await readMemory(env);
  const saved: RememberedFolder = { path: abs, savedAt: Date.now() };
  memory.folders[projectId] = saved;
  await writeMemory(memory, env);
  return saved;
}

export async function forgetFolder(projectId: string, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  if (!isSafeId(projectId)) throw new ExpandPathError('Invalid project');
  const memory = await readMemory(env);
  if (!(projectId in memory.folders)) return;
  delete memory.folders[projectId];
  await writeMemory(memory, env);
}

export async function assertReadableFolder(raw: string): Promise<string> {
  const abs = resolveUserFolder(raw);
  if (folderIsOffLimits(abs)) throw new ExpandPathError('System folders are off limits');
  let stat: Awaited<ReturnType<typeof fs.stat>>;
  try {
    stat = await fs.stat(abs);
  } catch {
    throw new ExpandPathError('Folder not found on this device', 404);
  }
  if (!stat.isDirectory()) throw new ExpandPathError('That path is not a folder');
  try {
    await fs.access(abs, fs.constants.R_OK);
  } catch {
    throw new ExpandPathError('Permission denied for this folder', 403);
  }
  return abs;
}

export async function assertReadablePicture(raw: string, folder?: string): Promise<string> {
  const abs = resolveUserFolder(raw);
  if (folder && !isInsideFolder(abs, folder)) throw new ExpandPathError('Picture is outside the chosen folder');
  if (folderIsOffLimits(path.dirname(abs))) throw new ExpandPathError('System folders are off limits');
  if (!isPictureName(path.basename(abs))) throw new ExpandPathError(`Not a supported picture: ${path.basename(abs)}`);
  let stat: Awaited<ReturnType<typeof fs.stat>>;
  try {
    stat = await fs.stat(abs);
  } catch {
    throw new ExpandPathError('Picture not found', 404);
  }
  if (!stat.isFile()) throw new ExpandPathError('Not a file');
  return abs;
}

async function addIfDir(
  roots: QuickRoot[],
  seenReal: Set<string>,
  label: string,
  dir: string,
  kind: QuickRootKind,
): Promise<void> {
  try {
    const st = await fs.stat(dir);
    if (!st.isDirectory()) return;
    await fs.access(dir, fs.constants.R_OK);
    const real = await fs.realpath(dir).catch(() => path.resolve(dir));
    if (seenReal.has(real)) return;
    seenReal.add(real);
    roots.push({ label, path: dir, kind });
  } catch { /* missing or unreadable on this machine */ }
}

async function cloudQuickRoots(home: string, seenReal: Set<string>): Promise<QuickRoot[]> {
  const roots: QuickRoot[] = [];
  const cloud = path.join(home, 'Library', 'CloudStorage');
  try {
    const entries = await fs.readdir(cloud, { withFileTypes: true });
    // Put OneDrive entries first, then other CloudStorage providers alphabetically.
    entries.sort((a, b) => {
      const aOne = /^onedrive/i.test(a.name) ? 0 : 1;
      const bOne = /^onedrive/i.test(b.name) ? 0 : 1;
      if (aOne !== bOne) return aOne - bOne;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      await addIfDir(roots, seenReal, entry.name, path.join(cloud, entry.name), 'cloud');
    }
  } catch { /* no CloudStorage on this machine */ }

  try {
    const homeEntries = await fs.readdir(home, { withFileTypes: true });
    homeEntries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    for (const entry of homeEntries) {
      if (!/^onedrive/i.test(entry.name)) continue;
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      await addIfDir(roots, seenReal, entry.name, path.join(home, entry.name), 'cloud');
    }
  } catch { /* home unreadable */ }

  const icloud = path.join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs');
  await addIfDir(roots, seenReal, 'iCloud Drive', icloud, 'cloud');

  return roots;
}

export async function quickRoots(
  home = os.homedir(),
  platform: NodeJS.Platform = process.platform,
): Promise<QuickRoot[]> {
  const roots: QuickRoot[] = [];
  const seenReal = new Set<string>();

  // Dynamically discovered cloud storage (OneDrive, CloudStorage, iCloud Drive) first.
  roots.push(...await cloudQuickRoots(home, seenReal));

  // Standard user folders.
  await addIfDir(roots, seenReal, 'Pictures', path.join(home, 'Pictures'), 'pictures');
  await addIfDir(roots, seenReal, 'Desktop', path.join(home, 'Desktop'), 'desktop');
  await addIfDir(roots, seenReal, 'Documents', path.join(home, 'Documents'), 'documents');
  await addIfDir(roots, seenReal, 'Downloads', path.join(home, 'Downloads'), 'downloads');
  await addIfDir(roots, seenReal, 'Home', home, 'home');

  // External drives on macOS.
  if (platform === 'darwin') {
    await addIfDir(roots, seenReal, 'Volumes', '/Volumes', 'volumes');
  }

  roots.push({
    label: platform === 'win32' ? 'This PC' : 'Computer',
    path: platform === 'win32' ? 'C:\\' : '/',
    kind: 'computer',
  });
  return roots;
}

function safeParentPath(target: string, home: string): string | null {
  const parent = path.dirname(target);
  if (parent === target) return null;
  const listableRoot = parent === '/' || /^[A-Za-z]:[\\/]?$/.test(parent);
  if (folderIsOffLimits(parent, home) && parent !== home && !listableRoot) {
    // Stepping up out of ~/Library/CloudStorage/<provider> or iCloud Drive lands cleanly in Home.
    if (isInsideFolder(target, home)) return home;
    return null;
  }
  return parent;
}

export async function browseFolder(rawPath: string | undefined, opts: { recursive?: boolean } = {}): Promise<BrowseResult> {
  const home = os.homedir();
  const roots = await quickRoots(home, process.platform);
  let target: string;
  try {
    target = rawPath && rawPath.trim() ? resolveUserFolder(rawPath) : home;
  } catch (err) {
    return {
      currentPath: home,
      parentPath: safeParentPath(home, home),
      exists: false,
      error: err instanceof Error ? err.message : 'Invalid path',
      folders: [],
      pictures: [],
      truncated: false,
      quickRoots: roots,
      hostPlatform: process.platform,
      hostHome: home,
    };
  }

  const parentPath = safeParentPath(target, home);

  const listableRoot = target === '/' || /^[A-Za-z]:[\\/]?$/.test(target);
  if (folderIsOffLimits(target, home) && target !== home && !listableRoot) {
    return {
      currentPath: target,
      parentPath,
      exists: false,
      error: 'System folders are off limits',
      folders: [],
      pictures: [],
      truncated: false,
      quickRoots: roots,
      hostPlatform: process.platform,
      hostHome: home,
    };
  }

  try {
    const stat = await fs.stat(target);
    if (!stat.isDirectory()) {
      return {
        currentPath: target,
        parentPath,
        exists: false,
        error: 'Path is not a directory',
        folders: [],
        pictures: [],
        truncated: false,
        quickRoots: roots,
        hostPlatform: process.platform,
        hostHome: home,
      };
    }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    return {
      currentPath: target,
      parentPath,
      exists: false,
      error: code === 'EACCES' || code === 'EPERM' ? 'Permission denied for this folder' : 'Folder not found on this device',
      folders: [],
      pictures: [],
      truncated: false,
      quickRoots: roots,
      hostPlatform: process.platform,
      hostHome: home,
    };
  }

  const folders: FolderEntry[] = [];
  const pictures: PictureEntry[] = [];
  const visitedDirs = new Set<string>();
  const targetReal = await fs.realpath(target).catch(() => path.resolve(target));
  visitedDirs.add(targetReal);
  let truncated = false;

  const walk = async (dir: string, depth: number) => {
    let entries: import('fs').Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    for (const entry of entries) {
      if (folders.length + pictures.length >= BROWSE_LIMIT) {
        truncated = true;
        return;
      }
      if (entry.name.startsWith('.')) continue;
      const abs = path.join(dir, entry.name);

      let isDir = entry.isDirectory();
      let isFile = entry.isFile();
      let statResult: import('fs').Stats | null = null;
      if (entry.isSymbolicLink()) {
        statResult = await fs.stat(abs).catch(() => null);
        if (!statResult) continue;
        isDir = statResult.isDirectory();
        isFile = statResult.isFile();
      }

      if (isDir) {
        if (folderIsOffLimits(abs, home)) continue;
        const real = await fs.realpath(abs).catch(() => path.resolve(abs));
        if (entry.isSymbolicLink() && (real === '/' || folderIsOffLimits(real, home))) continue;
        if (depth === 0) folders.push({ name: entry.name, path: abs });
        if (opts.recursive && depth < 6 && !visitedDirs.has(real)) {
          visitedDirs.add(real);
          await walk(abs, depth + 1);
        }
        continue;
      }
      if (isFile && isPictureName(entry.name)) {
        if (pictures.length >= LIST_LIMIT) {
          truncated = true;
          continue;
        }
        const st = statResult ?? await fs.stat(abs).catch(() => null);
        pictures.push({ name: entry.name, path: abs, bytes: st?.size ?? 0, modifiedAt: st?.mtimeMs ?? 0 });
      }
    }
  };

  await walk(target, 0);
  return {
    currentPath: target,
    parentPath,
    exists: true,
    folders,
    pictures,
    truncated,
    quickRoots: roots,
    hostPlatform: process.platform,
    hostHome: home,
  };
}

function runCommand(cmd: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: PICK_TIMEOUT_MS, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? (err as { code: number }).code : -1) : 0;
      resolve({ code, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

const MACOS_CHOOSE_FOLDER_SCRIPT = [
  'on run argv',
  '  set prevApp to path to frontmost application as text',
  '  tell me to activate',
  '  try',
  '    if (count of argv) > 0 and item 1 of argv is not "" then',
  '      set startFolder to POSIX file (item 1 of argv)',
  '      set picked to choose folder with prompt "Choose a folder of pictures to import" default location startFolder',
  '    else',
  '      set picked to choose folder with prompt "Choose a folder of pictures to import"',
  '    end if',
  '  on error number -128',
  '    tell application prevApp to activate',
  '    return ""',
  '  end try',
  '  tell application prevApp to activate',
  '  return POSIX path of picked',
  'end run',
].join('\n');

export async function pickNativeFolderOnHost(
  defaultPath?: string,
): Promise<{ path: string } | { cancelled: true } | { unavailable: string }> {
  let startDir = '';
  if (defaultPath && defaultPath.trim()) {
    try {
      const candidate = resolveUserFolder(defaultPath);
      if ((await fs.stat(candidate)).isDirectory()) startDir = candidate;
    } catch { /* fall back to OS default */ }
  }

  if (process.platform === 'darwin') {
    const args = ['-e', MACOS_CHOOSE_FOLDER_SCRIPT];
    if (startDir) args.push('--', startDir);
    const res = await runCommand('/usr/bin/osascript', args);
    if (res.code !== 0) {
      return { unavailable: res.stderr.trim() || 'The macOS Finder dialog could not open' };
    }
    const chosen = res.stdout.trim();
    if (!chosen) return { cancelled: true };
    return { path: resolveUserFolder(chosen) };
  }

  if (process.platform === 'linux') {
    const zenityArgs = ['--file-selection', '--directory', '--title=Choose a folder of pictures to import'];
    if (startDir) zenityArgs.push(`--filename=${startDir.endsWith('/') ? startDir : `${startDir}/`}`);
    const z = await runCommand('zenity', zenityArgs);
    if (z.code === 0 && z.stdout.trim()) return { path: resolveUserFolder(z.stdout.trim()) };
    if (z.code === 1) return { cancelled: true };
    const k = await runCommand('kdialog', ['--getexistingdirectory', startDir || os.homedir()]);
    if (k.code === 0 && k.stdout.trim()) return { path: resolveUserFolder(k.stdout.trim()) };
    if (k.code === 1) return { cancelled: true };
    return { unavailable: 'No native folder dialog found on this machine.' };
  }

  return { unavailable: 'Native folder dialogs are supported on macOS and Linux.' };
}
