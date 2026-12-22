/**
 * Browser helpers for the Explorer's local-folder import.
 * The remembered path is also cached in localStorage, keyed by project, so a
 * refresh still knows the folder even before the local API answers. The cache
 * never leaves this browser profile.
 */

export const LOCAL_FOLDER_STORAGE_PREFIX = 'ars:local-import-folder:';

export interface RememberedFolderClient {
  path: string;
  name: string;
  savedAt: number;
  exists: boolean;
}

export interface QuickRootClient {
  label: string;
  path: string;
  kind?: string;
}

export interface BrowseFolderClient {
  currentPath: string;
  parentPath: string | null;
  exists: boolean;
  error?: string;
  folders: { name: string; path: string }[];
  pictures: { name: string; path: string; bytes: number; modifiedAt?: number }[];
  truncated: boolean;
  quickRoots: QuickRootClient[];
  remembered: RememberedFolderClient | null;
  hostPlatform?: string;
  hostHome?: string;
}

export interface ImportedLocalPicture {
  url: string;
  name: string;
  sourceName: string;
  width: number;
  height: number;
  bytes: number;
}

export function localFolderStorageKey(projectId: string): string {
  return `${LOCAL_FOLDER_STORAGE_PREFIX}${projectId}`;
}

export function readCachedFolder(projectId: string): string | null {
  if (typeof window === 'undefined' || !projectId) return null;
  try {
    const raw = window.localStorage.getItem(localFolderStorageKey(projectId));
    return raw && raw.trim() ? raw : null;
  } catch {
    return null;
  }
}

export function writeCachedFolder(projectId: string, folderPath: string | null): void {
  if (typeof window === 'undefined' || !projectId) return;
  try {
    if (!folderPath) window.localStorage.removeItem(localFolderStorageKey(projectId));
    else window.localStorage.setItem(localFolderStorageKey(projectId), folderPath);
  } catch { /* private mode */ }
}

async function readJson(resp: Response): Promise<Record<string, unknown>> {
  return resp.json().catch(() => ({} as Record<string, unknown>));
}

export async function fetchLocalFolder(projectId: string, folderPath?: string, recursive = false): Promise<BrowseFolderClient> {
  const params = new URLSearchParams({ projectId });
  if (folderPath) params.set('path', folderPath);
  if (recursive) params.set('recursive', '1');
  const resp = await fetch(`/api/import/local-folder?${params.toString()}`);
  const data = await readJson(resp);
  if (!resp.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Could not browse that folder');
  return data as unknown as BrowseFolderClient;
}

export async function saveLocalFolder(projectId: string, folderPath: string): Promise<RememberedFolderClient> {
  const resp = await fetch('/api/import/local-folder', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId, path: folderPath }),
  });
  const data = await readJson(resp);
  if (!resp.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Could not remember that folder');
  writeCachedFolder(projectId, folderPath);
  return data.remembered as RememberedFolderClient;
}

export async function clearLocalFolder(projectId: string): Promise<void> {
  await fetch('/api/import/local-folder', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId }),
  }).catch(() => undefined);
  writeCachedFolder(projectId, null);
}

export async function importLocalPictures(projectId: string, folderPath: string, files: string[]): Promise<{
  imported: ImportedLocalPicture[];
  errors: { path: string; error: string }[];
}> {
  const resp = await fetch('/api/import/local-folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId, path: folderPath, files }),
  });
  const data = await readJson(resp);
  if (!resp.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Could not import those pictures');
  writeCachedFolder(projectId, folderPath);
  return {
    imported: Array.isArray(data.imported) ? data.imported as ImportedLocalPicture[] : [],
    errors: Array.isArray(data.errors) ? data.errors as { path: string; error: string }[] : [],
  };
}

export async function pickNativeFolder(
  projectId?: string,
  defaultPath?: string,
): Promise<{ path?: string; remembered?: RememberedFolderClient | null; cancelled?: boolean; unavailable?: string }> {
  const resp = await fetch('/api/import/local-folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'pick', projectId, defaultPath }),
  });
  const data = await readJson(resp);
  if (resp.status === 501) return { unavailable: typeof data.error === 'string' ? data.error : 'No system folder dialog on this machine' };
  if (!resp.ok) return { unavailable: typeof data.error === 'string' ? data.error : 'Could not open the folder dialog' };
  if (data.cancelled) return { cancelled: true };
  if (typeof data.path === 'string' && data.path) {
    if (projectId) writeCachedFolder(projectId, data.path);
    return {
      path: data.path,
      remembered: (data.remembered as RememberedFolderClient | null | undefined) ?? null,
    };
  }
  return { cancelled: true };
}

export function previewUrl(picturePath: string): string {
  return `/api/import/local-folder?preview=1&path=${encodeURIComponent(picturePath)}`;
}

export async function fetchLocalFolderMeta(projectId: string): Promise<{
  hostPlatform?: string;
  hostHome?: string;
  quickRoots: QuickRootClient[];
  remembered: RememberedFolderClient | null;
}> {
  const resp = await fetch(`/api/import/local-folder?projectId=${encodeURIComponent(projectId)}&meta=1`);
  const data = await readJson(resp);
  if (!resp.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Could not read local folder settings');
  return data as unknown as {
    hostPlatform?: string;
    hostHome?: string;
    quickRoots: QuickRootClient[];
    remembered: RememberedFolderClient | null;
  };
}

export async function uploadBrowserPicture(file: File, projectId: string): Promise<ImportedLocalPicture> {
  const resp = await fetch('/api/import/picture', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'x-ars-name': encodeURIComponent(file.name),
      'x-ars-project': projectId,
    },
    body: file,
  });
  const data = await readJson(resp);
  if (!resp.ok) throw new Error(typeof data.error === 'string' ? data.error : `${file.name}: import failed`);
  return {
    url: String(data.url ?? ''),
    name: String(data.name ?? file.name),
    sourceName: file.name,
    width: Number(data.width) || 0,
    height: Number(data.height) || 0,
    bytes: Number(data.bytes) || file.size,
  };
}
