/**
 * Pure filter / sort / group helpers for the folder-import browser.
 * Works for both browser File objects and local-server listings.
 */

export type PictureTypeFilter = 'all' | 'png' | 'jpg' | 'webp' | 'gif' | 'svg' | 'heic' | 'other';
export type PictureSortKey = 'name' | 'date' | 'size' | 'type';
export type PictureSortDir = 'asc' | 'desc';
export type PictureGroupBy = 'none' | 'folder' | 'date' | 'type';
export type PictureViewMode = 'grid' | 'list';
export type PictureThumbSize = 'small' | 'medium' | 'large';

export interface BrowserPicture {
  id: string;
  name: string;
  relativePath: string;
  folder: string;
  bytes: number;
  modifiedAt: number;
  type: string;
  previewUrl?: string;
}

export interface PictureGroup<T extends BrowserPicture = BrowserPicture> {
  id: string;
  label: string;
  pictures: T[];
}

const TYPE_ALIASES: Record<string, PictureTypeFilter> = {
  png: 'png',
  jpg: 'jpg',
  jpeg: 'jpg',
  webp: 'webp',
  gif: 'gif',
  svg: 'svg',
  heic: 'heic',
  heif: 'heic',
};

export const PICTURE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|svg|tiff?|avif|heic|heif)$/i;

export function pictureTypeOf(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'jpeg') return 'jpg';
  if (ext === 'heif') return 'heic';
  if (ext === 'tif') return 'tiff';
  return ext || 'other';
}

export function isBrowserPictureName(name: string): boolean {
  if (!name || name.startsWith('.')) return false;
  return PICTURE_EXT_RE.test(name);
}

export function matchesTypeFilter(name: string, filter: PictureTypeFilter): boolean {
  if (filter === 'all') return true;
  const kind = TYPE_ALIASES[pictureTypeOf(name)] ?? 'other';
  if (filter === 'other') return kind === 'other' || !TYPE_ALIASES[pictureTypeOf(name)];
  return kind === filter;
}

export function filterPictures<T extends BrowserPicture>(
  pictures: T[],
  query: string,
  typeFilter: PictureTypeFilter,
): T[] {
  const q = query.trim().toLowerCase();
  return pictures.filter((pic) => {
    if (!matchesTypeFilter(pic.name, typeFilter)) return false;
    if (!q) return true;
    return pic.name.toLowerCase().includes(q) || pic.relativePath.toLowerCase().includes(q) || pic.folder.toLowerCase().includes(q);
  });
}

export function sortPictures<T extends BrowserPicture>(
  pictures: T[],
  key: PictureSortKey,
  dir: PictureSortDir,
): T[] {
  const sign = dir === 'desc' ? -1 : 1;
  return [...pictures].sort((a, b) => {
    let cmp = 0;
    if (key === 'date') cmp = a.modifiedAt - b.modifiedAt;
    else if (key === 'size') cmp = a.bytes - b.bytes;
    else if (key === 'type') cmp = a.type.localeCompare(b.type) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    else cmp = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    return cmp * sign;
  });
}

function dateGroupLabel(modifiedAt: number, now = Date.now()): string {
  if (!modifiedAt) return 'Unknown date';
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const day = 24 * 60 * 60 * 1000;
  if (modifiedAt >= startOfToday.getTime()) return 'Today';
  if (modifiedAt >= startOfToday.getTime() - day) return 'Yesterday';
  if (modifiedAt >= startOfToday.getTime() - 7 * day) return 'This week';
  if (modifiedAt >= startOfToday.getTime() - 31 * day) return 'This month';
  return 'Older';
}

export function groupPictures<T extends BrowserPicture>(pictures: T[], groupBy: PictureGroupBy): PictureGroup<T>[] {
  if (groupBy === 'none') return [{ id: 'all', label: 'Pictures', pictures }];
  const buckets = new Map<string, T[]>();
  for (const pic of pictures) {
    const label = groupBy === 'folder'
      ? (pic.folder || 'This folder')
      : groupBy === 'type'
        ? pic.type.toUpperCase()
        : dateGroupLabel(pic.modifiedAt);
    const list = buckets.get(label) ?? [];
    list.push(pic);
    buckets.set(label, list);
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: 'base' }))
    .map(([label, items]) => ({ id: label, label, pictures: items }));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatWhen(modifiedAt: number): string {
  if (!modifiedAt) return '—';
  try {
    return new Date(modifiedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return '—';
  }
}
