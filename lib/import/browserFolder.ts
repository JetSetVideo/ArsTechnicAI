/**
 * Browser-side folder access for picture import.
 *
 * `showDirectoryPicker` opens the user's own computer (Finder on a Mac, including
 * OneDrive). The chosen FileSystemDirectoryHandle is stored per project in
 * IndexedDB `ars-local-import` / `projectFolders`. That stays in this browser
 * profile and is never written to git.
 */

import { isBrowserPictureName, pictureTypeOf, type BrowserPicture } from './folderBrowserModel';

export const BROWSER_FOLDER_DB = 'ars-local-import';
export const BROWSER_FOLDER_STORE = 'projectFolders';

export interface BrowserDirHandle {
  kind: 'directory';
  name: string;
  values: () => AsyncIterable<BrowserDirHandle | BrowserFileHandle>;
  getDirectoryHandle: (name: string) => Promise<BrowserDirHandle>;
  queryPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
  requestPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
}

export interface BrowserFileHandle {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
}

export interface StoredProjectFolder {
  projectId: string;
  name: string;
  savedAt: number;
  handle: BrowserDirHandle;
}

export interface BrowserFolderListing {
  folders: { name: string; handle: BrowserDirHandle }[];
  pictures: Array<BrowserPicture & { file: File }>;
  truncated: boolean;
}

const LIST_LIMIT = 800;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(BROWSER_FOLDER_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BROWSER_FOLDER_STORE)) {
        db.createObjectStore(BROWSER_FOLDER_STORE, { keyPath: 'projectId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then((db) => new Promise<T>((resolve, reject) => {
    const t = db.transaction(BROWSER_FOLDER_STORE, mode);
    const req = run(t.objectStore(BROWSER_FOLDER_STORE));
    let value: T;
    req.onsuccess = () => { value = req.result; };
    t.oncomplete = () => { db.close(); resolve(value); };
    t.onerror = () => { db.close(); reject(t.error ?? req.error); };
    t.onabort = () => { db.close(); reject(t.error ?? new Error('IndexedDB transaction aborted')); };
  }));
}

export function canPickDirectory(): boolean {
  return typeof window !== 'undefined' && typeof (window as Window & { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

export async function pickBrowserDirectory(projectId: string): Promise<BrowserDirHandle> {
  const picker = (window as Window & {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite'; id?: string; startIn?: string }) => Promise<BrowserDirHandle>;
  }).showDirectoryPicker;
  if (!picker) throw new Error('This browser cannot open a folder picker');
  return picker({ mode: 'read', id: `ars-import-${projectId}`.slice(0, 32), startIn: 'pictures' });
}

export async function saveProjectFolderHandle(projectId: string, handle: BrowserDirHandle): Promise<void> {
  const record: StoredProjectFolder = { projectId, name: handle.name, savedAt: Date.now(), handle };
  await tx('readwrite', (store) => store.put(record));
}

export async function loadProjectFolderHandle(projectId: string): Promise<StoredProjectFolder | null> {
  try {
    const record = await tx<StoredProjectFolder | undefined>('readonly', (store) => store.get(projectId));
    if (!record?.handle || record.handle.kind !== 'directory') return null;
    return record;
  } catch {
    return null;
  }
}

export async function forgetProjectFolderHandle(projectId: string): Promise<void> {
  try {
    await tx('readwrite', (store) => store.delete(projectId));
  } catch { /* private mode / unavailable */ }
}

export async function folderPermission(handle: BrowserDirHandle): Promise<PermissionState> {
  if (typeof handle.queryPermission !== 'function') return 'granted';
  try {
    return await handle.queryPermission({ mode: 'read' });
  } catch {
    return 'prompt';
  }
}

export async function requestFolderPermission(handle: BrowserDirHandle): Promise<PermissionState> {
  if (typeof handle.requestPermission !== 'function') return folderPermission(handle);
  try {
    return await handle.requestPermission({ mode: 'read' });
  } catch {
    return 'denied';
  }
}

export async function listBrowserFolder(
  dir: BrowserDirHandle,
  opts: { recursive?: boolean; prefix?: string } = {},
): Promise<BrowserFolderListing> {
  const folders: BrowserFolderListing['folders'] = [];
  const pictures: BrowserFolderListing['pictures'] = [];
  let truncated = false;

  const walk = async (handle: BrowserDirHandle, prefix: string, depth: number) => {
    const entries: Array<BrowserDirHandle | BrowserFileHandle> = [];
    for await (const entry of handle.values()) entries.push(entry);
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    for (const entry of entries) {
      if (pictures.length + folders.length >= LIST_LIMIT) {
        truncated = true;
        return;
      }
      if (entry.name.startsWith('.')) continue;
      if (entry.kind === 'directory') {
        if (depth === 0) folders.push({ name: entry.name, handle: entry });
        if (opts.recursive && depth < 8) await walk(entry, prefix ? `${prefix}/${entry.name}` : entry.name, depth + 1);
        continue;
      }
      if (!isBrowserPictureName(entry.name)) continue;
      try {
        const file = await entry.getFile();
        const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
        pictures.push({
          id: relativePath,
          name: entry.name,
          relativePath,
          folder: prefix,
          bytes: file.size,
          modifiedAt: file.lastModified || 0,
          type: pictureTypeOf(entry.name),
          file,
        });
      } catch { /* unreadable file */ }
    }
  };

  await walk(dir, opts.prefix ?? '', 0);
  return { folders, pictures, truncated };
}

export async function resolveBrowserTrail(
  root: BrowserDirHandle,
  names: string[],
): Promise<BrowserDirHandle> {
  let current = root;
  for (const name of names) current = await current.getDirectoryHandle(name);
  return current;
}
