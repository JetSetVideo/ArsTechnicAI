// Browser side of the trash bin (pages/api/trash). Explorer delete → moveToTrash; History → Trash
// lists, restores and purges. A window event lets any open Trash list refresh.
import type { Asset } from '@/types';
import type { FileNode } from '@/types';
import type { TrashRecord } from './trash';
import { WORKSPACE_ROOT_PATHS } from '@/constants/workspace';
import { useFileStore } from '@/stores/fileStore';

export type { TrashRecord };
export const TRASH_CHANGED = 'ars:trash-changed';

const notify = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(TRASH_CHANGED)); };

/** `/generated/x.png` or `/api/files/generated/x.png` → `x.png` (mirror of the server helper, no fs import). */
export function generatedFileOf(asset: Asset | undefined): string | undefined {
  if (!asset) return undefined;
  const meta = (asset.metadata ?? {}) as Record<string, unknown>;
  const candidates = [asset.thumbnail, (asset as unknown as Record<string, unknown>).dataUrl, (asset as unknown as Record<string, unknown>).url, meta.url, meta.src];
  for (const c of candidates) {
    if (typeof c !== 'string') continue;
    const m = /^\/(?:api\/files\/)?generated\/([^/?#]+)(?:[?#].*)?$/.exec(c);
    if (m) { try { return decodeURIComponent(m[1]); } catch { /* ignore */ } }
  }
  // Disk-scanned assets are named after their file.
  if (typeof asset.id === 'string' && asset.id.startsWith('disk-')) return asset.id.slice(5);
  return undefined;
}

const parentOf = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf('/'))) || '/';

/** Every file entry at or under `node` (a folder delete trashes each picture). */
function filesUnder(node: FileNode): FileNode[] {
  if (node.type === 'file') return [node];
  return (node.children ?? []).flatMap(filesUnder);
}

async function post<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch('/api/trash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Trash failed (${res.status})`);
  return data as T;
}

/**
 * Moves the entry's files to the trash (server) and returns how many went there. The caller then
 * removes the node from the tree. Throws when the server refuses, so nothing is hidden that the
 * disk scan would bring back.
 */
export async function moveToTrash(node: FileNode): Promise<number> {
  let count = 0;
  for (const f of filesUnder(node)) {
    const filename = generatedFileOf(f.asset);
    await post({ action: 'trash', filename, name: f.name, folderPath: parentOf(f.path), asset: f.asset });
    count++;
  }
  if (count) notify();
  return count;
}

export async function listTrash(): Promise<TrashRecord[]> {
  const res = await fetch('/api/trash');
  if (!res.ok) throw new Error(`Trash unavailable (${res.status})`);
  return ((await res.json()) as { items: TrashRecord[] }).items;
}

/** Puts the file back on disk and lists it again in the folder it was deleted from (Library if that folder is gone). */
export async function restoreFromTrash(id: string): Promise<TrashRecord> {
  const { item } = await post<{ item: TrashRecord & { url?: string } }>({ action: 'restore', id });
  const store = useFileStore.getState();
  const folder = store.findNodeByPath(item.folderPath)?.type === 'folder' ? item.folderPath : WORKSPACE_ROOT_PATHS.library;
  const name = item.filename ?? item.name;
  const base = (item.asset ?? {}) as Partial<Asset>;
  const asset: Asset = {
    ...(base as Asset),
    id: base.id ?? `restored-${item.id}`,
    name,
    type: base.type ?? 'image',
    path: `${folder}/${name}`,
    createdAt: base.createdAt ?? item.trashedAt,
    modifiedAt: Date.now(),
    ...(item.url ? { thumbnail: item.url } : {}),
  };
  store.addAssetToFolder(asset, folder);
  notify();
  return item;
}

export async function purgeFromTrash(id: string): Promise<void> {
  await post({ action: 'purge', id });
  notify();
}
