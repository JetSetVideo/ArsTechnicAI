import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronRight,
  Cloud,
  Download,
  FileText,
  Folder,
  FolderOpen,
  Grid3x3,
  HardDrive,
  Home,
  Image as ImageIcon,
  LayoutList,
  Loader2,
  Monitor,
  Search,
  X,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { useFileStore } from '@/stores';
import { useToastStore } from '@/stores/toastStore';
import { WORKSPACE_ROOT_NAMES, WORKSPACE_ROOT_PATHS } from '@/constants/workspace';
import type { ImageAsset } from '@/types';
import {
  canPickDirectory,
  folderPermission,
  forgetProjectFolderHandle,
  listBrowserFolder,
  loadProjectFolderHandle,
  pickBrowserDirectory,
  requestFolderPermission,
  resolveBrowserTrail,
  saveProjectFolderHandle,
  type BrowserDirHandle,
} from '@/lib/import/browserFolder';
import {
  filterPictures,
  formatBytes,
  formatWhen,
  groupPictures,
  isBrowserPictureName,
  pictureTypeOf,
  sortPictures,
  type BrowserPicture,
  type PictureGroupBy,
  type PictureSortDir,
  type PictureSortKey,
  type PictureThumbSize,
  type PictureTypeFilter,
  type PictureViewMode,
} from '@/lib/import/folderBrowserModel';
import {
  clearLocalFolder,
  fetchLocalFolder,
  fetchLocalFolderMeta,
  importLocalPictures,
  pickNativeFolder,
  previewUrl,
  readCachedFolder,
  saveLocalFolder,
  uploadBrowserPicture,
  type BrowseFolderClient,
  type ImportedLocalPicture,
  type QuickRootClient,
  type RememberedFolderClient,
} from '@/lib/import/localFolderClient';
import styles from './FolderImportDialog.module.css';

interface FolderImportDialogProps {
  projectId: string;
  onClose: () => void;
}

type SourceMode = 'browser' | 'server';
type ListedPicture = BrowserPicture & { file?: File; serverPath?: string };

const TYPE_FILTERS: { id: PictureTypeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'png', label: 'PNG' },
  { id: 'jpg', label: 'JPG' },
  { id: 'webp', label: 'WebP' },
  { id: 'gif', label: 'GIF' },
  { id: 'svg', label: 'SVG' },
  { id: 'heic', label: 'HEIC' },
  { id: 'other', label: 'Other' },
];

function folderLabel(folderPath: string): string {
  const parts = folderPath.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts[parts.length - 1] || folderPath;
}

function isLoopbackHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

function isBlockedIntermediateCrumb(crumbPath: string): boolean {
  const norm = crumbPath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  return /\/library$/.test(norm)
    || /\/library\/cloudstorage$/.test(norm)
    || /\/library\/mobile documents$/.test(norm);
}

function isRememberablePath(folderPath: string): boolean {
  const norm = folderPath.replace(/\\/g, '/').replace(/\/+$/, '');
  return !!norm && norm !== '/' && !/^[A-Za-z]:$/.test(norm);
}

function quickRootIcon(root: QuickRootClient): React.ReactNode {
  switch (root.kind) {
    case 'cloud':
      return <Cloud size={14} />;
    case 'pictures':
      return <ImageIcon size={14} />;
    case 'desktop':
      return <Monitor size={14} />;
    case 'documents':
      return <FileText size={14} />;
    case 'downloads':
      return <Download size={14} />;
    case 'home':
      return <Home size={14} />;
    case 'volumes':
    case 'computer':
    default:
      return <HardDrive size={14} />;
  }
}

function listingFromFallback(all: ListedPicture[], trail: string[], recursive: boolean): {
  folders: { name: string; key: string }[];
  pictures: ListedPicture[];
} {
  const folders = new Set<string>();
  const pictures: ListedPicture[] = [];
  for (const pic of all) {
    const parts = pic.relativePath.split('/').filter(Boolean);
    const dirParts = parts.slice(1, -1);
    if (!trail.every((name, index) => dirParts[index] === name)) continue;
    if (dirParts.length > trail.length) folders.add(dirParts[trail.length]);
    if (recursive || dirParts.length === trail.length) {
      pictures.push({ ...pic, folder: dirParts.slice(trail.length).join('/') });
    }
  }
  return {
    folders: [...folders].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })).map((name) => ({ name, key: name })),
    pictures,
  };
}

function serverCrumbs(fullPath: string): { label: string; path: string }[] {
  const norm = fullPath.replace(/\\/g, '/');
  if (/^[A-Za-z]:\//.test(norm)) {
    const drive = norm.slice(0, 2);
    const parts = norm.slice(3).split('/').filter(Boolean);
    const crumbs = [{ label: `${drive}\\`, path: `${drive}/` }];
    let acc = `${drive}/`;
    for (const part of parts) {
      acc = `${acc}${part}`;
      crumbs.push({ label: part, path: acc });
      acc += '/';
    }
    return crumbs;
  }
  const parts = norm.split('/').filter(Boolean);
  const crumbs = [{ label: '/', path: '/' }];
  let acc = '';
  for (const part of parts) {
    acc += `/${part}`;
    crumbs.push({ label: part, path: acc });
  }
  return crumbs;
}

async function addImportedAssets(projectId: string, imported: ImportedLocalPicture[]): Promise<void> {
  const store = useFileStore.getState();
  store.ensureFolderExists(WORKSPACE_ROOT_PATHS.imports, WORKSPACE_ROOT_NAMES.imports);
  const now = Date.now();
  for (const pic of imported) {
    const asset: ImageAsset = {
      id: uuidv4(),
      name: pic.sourceName || pic.name,
      type: 'image',
      path: `${WORKSPACE_ROOT_PATHS.imports}/${pic.sourceName || pic.name}`,
      size: pic.bytes,
      createdAt: now,
      modifiedAt: now,
      thumbnail: pic.url,
      width: pic.width,
      height: pic.height,
      dataUrl: pic.url,
      metadata: {
        width: pic.width,
        height: pic.height,
        importedAt: now,
        source: 'imported',
        projectIds: [projectId],
      },
    };
    store.addAssetToFolder(asset, WORKSPACE_ROOT_PATHS.imports);
    store.associateAssetWithProject(asset.id, projectId);
  }
}

export const FolderImportDialog: React.FC<FolderImportDialogProps> = ({ projectId, onClose }) => {
  const folderInputRef = useRef<HTMLInputElement>(null);
  const previewUrls = useRef<string[]>([]);
  const [mode, setMode] = useState<SourceMode>('server');
  const [localServerAvailable, setLocalServerAvailable] = useState(false);
  const [busy, setBusy] = useState<'browse' | 'import' | 'pick' | 'restore' | null>('restore');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [rootHandle, setRootHandle] = useState<BrowserDirHandle | null>(null);
  const fallbackAll = useRef<ListedPicture[]>([]);
  const [trail, setTrail] = useState<string[]>([]);
  const [history, setHistory] = useState<string[][]>([]);
  const [needsReconnect, setNeedsReconnect] = useState(false);
  const [savedName, setSavedName] = useState<string | null>(null);

  const [serverBrowse, setServerBrowse] = useState<BrowseFolderClient | null>(null);
  const [serverRemembered, setServerRemembered] = useState<RememberedFolderClient | null>(null);
  const [serverPath, setServerPath] = useState('');
  const [serverDraft, setServerDraft] = useState('');
  const [hostPlatform, setHostPlatform] = useState<string>('');

  const [folders, setFolders] = useState<{ name: string; key: string }[]>([]);
  const [pictures, setPictures] = useState<ListedPicture[]>([]);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const [truncated, setTruncated] = useState(false);
  const [recursive, setRecursive] = useState(false);
  const [picked, setPicked] = useState<Record<string, boolean>>({});

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<PictureTypeFilter>('all');
  const [sortKey, setSortKey] = useState<PictureSortKey>('name');
  const [sortDir, setSortDir] = useState<PictureSortDir>('asc');
  const [groupBy, setGroupBy] = useState<PictureGroupBy>('none');
  const [viewMode, setViewMode] = useState<PictureViewMode>('grid');
  const [thumbSize, setThumbSize] = useState<PictureThumbSize>('medium');

  const revokePreviews = () => {
    previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    previewUrls.current = [];
  };

  const applyListing = (nextFolders: { name: string; key: string }[], nextPictures: ListedPicture[], nextTruncated: boolean) => {
    setFolders(nextFolders);
    setPictures(nextPictures);
    setFailedThumbs({});
    setTruncated(nextTruncated);
    const nextPicked: Record<string, boolean> = {};
    nextPictures.forEach((pic) => { nextPicked[pic.id] = true; });
    setPicked(nextPicked);
  };

  const loadBrowserTrail = useCallback(async (handle: BrowserDirHandle, nextTrail: string[], nextRecursive: boolean) => {
    setBusy('browse');
    setError(null);
    try {
      const current = nextTrail.length ? await resolveBrowserTrail(handle, nextTrail) : handle;
      const listing = await listBrowserFolder(current, { recursive: nextRecursive });
      fallbackAll.current = [];
      revokePreviews();
      const listed: ListedPicture[] = listing.pictures.map((pic) => {
        const url = URL.createObjectURL(pic.file);
        previewUrls.current.push(url);
        return { ...pic, previewUrl: url };
      });
      applyListing(listing.folders.map((folder) => ({ name: folder.name, key: folder.name })), listed, listing.truncated);
      setTrail(nextTrail);
      setRootHandle(handle);
      setSavedName(handle.name);
      setNeedsReconnect(false);
      setMode('browser');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that folder');
    } finally {
      setBusy(null);
    }
  }, []);

  const loadServer = useCallback(async (
    nextPath?: string,
    nextRecursive = recursive,
    opts: { remember?: boolean } = {},
  ) => {
    setBusy('browse');
    setError(null);
    setNotice(null);
    try {
      const data = await fetchLocalFolder(projectId, nextPath, nextRecursive);
      setLocalServerAvailable(true);
      setServerBrowse(data);
      setServerPath(data.currentPath);
      setServerDraft(data.currentPath);
      setHostPlatform(data.hostPlatform ?? '');
      if (data.remembered) {
        setServerRemembered(data.remembered);
        setSavedName(data.remembered.name || folderLabel(data.remembered.path));
      }

      const root = data.currentPath.replace(/\\/g, '/').replace(/\/$/, '');
      const listed: ListedPicture[] = data.pictures.map((pic) => {
        const parent = pic.path.replace(/\\/g, '/').split('/').slice(0, -1).join('/');
        const relativeFolder = parent === root ? '' : parent.startsWith(`${root}/`) ? parent.slice(root.length + 1) : parent;
        return {
          id: pic.path,
          name: pic.name,
          relativePath: relativeFolder ? `${relativeFolder}/${pic.name}` : pic.name,
          folder: relativeFolder,
          bytes: pic.bytes,
          modifiedAt: pic.modifiedAt ?? 0,
          type: pictureTypeOf(pic.name),
          previewUrl: previewUrl(pic.path),
          serverPath: pic.path,
        };
      });
      applyListing(data.folders.map((folder) => ({ name: folder.name, key: folder.path })), listed, data.truncated);
      if (data.error) setError(data.error);
      setMode('server');

      if (opts.remember && data.exists && isRememberablePath(data.currentPath)) {
        const remembered = await saveLocalFolder(projectId, data.currentPath).catch(() => null);
        if (remembered) {
          setServerRemembered(remembered);
          setSavedName(remembered.name || folderLabel(remembered.path));
        }
      }
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not browse the local disk');
      return null;
    } finally {
      setBusy(null);
    }
  }, [projectId, recursive]);

  useEffect(() => {
    folderInputRef.current?.setAttribute('webkitdirectory', '');
    folderInputRef.current?.setAttribute('directory', '');
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      setBusy('restore');
      try {
        const meta = await fetchLocalFolderMeta(projectId).catch(() => null);
        if (!live) return;

        // When running locally on the user's machine (loopback API reachable), browse local disk immediately.
        if (meta) {
          setLocalServerAvailable(true);
          if (meta.hostPlatform) setHostPlatform(meta.hostPlatform);
          if (meta.remembered) {
            setServerRemembered(meta.remembered);
            setSavedName(meta.remembered.name || folderLabel(meta.remembered.path));
          }

          const cached = readCachedFolder(projectId);
          const defaultRoot = meta.quickRoots.find((r) => r.kind === 'pictures')?.path
            ?? meta.quickRoots[0]?.path
            ?? meta.hostHome;
          const initialPath = (meta.remembered?.exists ? meta.remembered.path : null)
            || cached
            || defaultRoot;

          const data = await loadServer(initialPath, false, { remember: false });
          if (!live) return;
          if (data && !data.exists && defaultRoot && initialPath !== defaultRoot) {
            await loadServer(defaultRoot, false, { remember: false });
            if (live) setNotice('The previously remembered folder was moved or unplugged. Pick another folder below.');
          }
          return;
        }

        // Remote deployment fallback: use browser File System Access API / webkitdirectory.
        setMode('browser');
        const stored = await loadProjectFolderHandle(projectId);
        if (!live) return;
        if (!stored) {
          setBusy(null);
          if (!canPickDirectory()) {
            setNotice('This browser cannot keep a folder handle. Use Choose a folder — you will need to pick it again next time.');
          }
          return;
        }
        setSavedName(stored.name);
        setRootHandle(stored.handle);
        const permission = await folderPermission(stored.handle);
        if (!live) return;
        if (permission === 'granted') {
          await loadBrowserTrail(stored.handle, [], false);
          return;
        }
        setNeedsReconnect(true);
        setBusy(null);
      } catch {
        if (live) setBusy(null);
      }
    })();
    return () => { live = false; revokePreviews(); };
  }, [projectId, loadBrowserTrail, loadServer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && busy !== 'import') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const visible = useMemo(
    () => sortPictures(filterPictures(pictures, query, typeFilter), sortKey, sortDir),
    [pictures, query, typeFilter, sortKey, sortDir],
  );
  const groups = useMemo(() => groupPictures(visible, groupBy), [visible, groupBy]);
  const selected = useMemo(() => visible.filter((pic) => picked[pic.id]), [visible, picked]);

  const chooseNativeFolder = async () => {
    setBusy('pick');
    setError(null);
    setNotice(null);
    const result = await pickNativeFolder(projectId, serverPath || undefined);
    if (result.cancelled) {
      setBusy(null);
      return;
    }
    if (result.unavailable) {
      setBusy(null);
      setNotice(result.unavailable);
      return;
    }
    if (result.path) {
      if (serverPath && serverPath !== result.path) {
        setHistory((current) => [...current, [serverPath]]);
      }
      if (result.remembered) {
        setServerRemembered(result.remembered);
        setSavedName(result.remembered.name || folderLabel(result.remembered.path));
      }
      await loadServer(result.path, recursive, { remember: true });
      return;
    }
    setBusy(null);
  };

  const chooseBrowserFolder = async () => {
    setBusy('pick');
    setError(null);
    try {
      if (!canPickDirectory()) {
        folderInputRef.current?.click();
        setBusy(null);
        return;
      }
      const handle = await pickBrowserDirectory(projectId);
      fallbackAll.current = [];
      await saveProjectFolderHandle(projectId, handle);
      setHistory([]);
      await loadBrowserTrail(handle, [], recursive);
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') {
        setBusy(null);
        return;
      }
      setNotice('The folder picker was blocked. Choose a folder with the fallback control.');
      folderInputRef.current?.click();
      setBusy(null);
    }
  };

  const reconnect = async () => {
    if (!rootHandle) return;
    setBusy('pick');
    const permission = await requestFolderPermission(rootHandle);
    if (permission !== 'granted') {
      setError('Permission to read that folder was not granted.');
      setBusy(null);
      return;
    }
    await loadBrowserTrail(rootHandle, [], recursive);
  };

  const showFallbackTrail = (nextTrail: string[], nextRecursive: boolean) => {
    const listing = listingFromFallback(fallbackAll.current, nextTrail, nextRecursive);
    applyListing(listing.folders, listing.pictures, false);
    setTrail(nextTrail);
    setMode('browser');
  };

  const navigateServer = async (nextPath: string, remember = true) => {
    if (serverPath && serverPath !== nextPath) {
      setHistory((current) => [...current, [serverPath]]);
    }
    await loadServer(nextPath, recursive, { remember });
  };

  const enterBrowserFolder = async (name: string) => {
    setHistory((current) => [...current, trail]);
    if (rootHandle) await loadBrowserTrail(rootHandle, [...trail, name], recursive);
    else if (fallbackAll.current.length) showFallbackTrail([...trail, name], recursive);
  };

  const jumpBrowser = async (index: number) => {
    const next = trail.slice(0, index);
    setHistory((current) => [...current, trail]);
    if (rootHandle) await loadBrowserTrail(rootHandle, next, recursive);
    else if (fallbackAll.current.length) showFallbackTrail(next, recursive);
  };

  const goBack = async () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((current) => current.slice(0, -1));
    if (mode === 'browser' && rootHandle) await loadBrowserTrail(rootHandle, prev, recursive);
    else if (mode === 'browser' && fallbackAll.current.length) showFallbackTrail(prev, recursive);
    else if (mode === 'server') await loadServer(prev[0], recursive, { remember: true });
  };

  const goUp = async () => {
    if (mode === 'browser' && trail.length && (rootHandle || fallbackAll.current.length)) {
      setHistory((current) => [...current, trail]);
      if (rootHandle) await loadBrowserTrail(rootHandle, trail.slice(0, -1), recursive);
      else showFallbackTrail(trail.slice(0, -1), recursive);
      return;
    }
    if (mode === 'server' && serverBrowse?.parentPath) {
      await navigateServer(serverBrowse.parentPath, true);
    }
  };

  const onFallbackFiles = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []).filter((file) => isBrowserPictureName(file.name));
    event.target.value = '';
    if (files.length === 0) {
      setError('No pictures in that folder (PNG, JPEG, WebP, GIF, SVG, HEIC, TIFF, AVIF).');
      return;
    }
    revokePreviews();
    const listed: ListedPicture[] = files.map((file) => {
      const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const parts = relative.split('/');
      const url = URL.createObjectURL(file);
      previewUrls.current.push(url);
      return {
        id: relative,
        name: file.name,
        relativePath: relative,
        folder: parts.slice(0, -1).join('/'),
        bytes: file.size,
        modifiedAt: file.lastModified || 0,
        type: pictureTypeOf(file.name),
        previewUrl: url,
        file,
      };
    });
    const rootName = listed[0]?.folder.split('/')[0] || 'Selected folder';
    fallbackAll.current = listed;
    setRootHandle(null);
    setSavedName(rootName);
    setNeedsReconnect(false);
    setHistory([]);
    showFallbackTrail([], recursive);
    setNotice('This browser cannot remember the folder after reload. Pick it again next time.');
  };

  const forgetFolder = async () => {
    await forgetProjectFolderHandle(projectId);
    await clearLocalFolder(projectId);
    setServerRemembered(null);
    setSavedName(null);
    if (mode === 'browser') {
      revokePreviews();
      fallbackAll.current = [];
      setRootHandle(null);
      setTrail([]);
      setNeedsReconnect(false);
      setPictures([]);
      setFolders([]);
    }
    setNotice('Forgot the remembered folder for this project.');
  };

  const runImport = async () => {
    if (selected.length === 0) return;
    setBusy('import');
    setError(null);
    try {
      const imported: ImportedLocalPicture[] = [];
      const errors: string[] = [];
      if (mode === 'server') {
        const result = await importLocalPictures(projectId, serverPath, selected.map((pic) => pic.serverPath || pic.id));
        imported.push(...result.imported);
        errors.push(...result.errors.map((e) => e.error));
      } else {
        for (const pic of selected) {
          if (!pic.file) continue;
          try {
            imported.push(await uploadBrowserPicture(pic.file, projectId));
          } catch (err) {
            errors.push(err instanceof Error ? err.message : `${pic.name}: failed`);
          }
        }
      }
      if (imported.length) {
        await addImportedAssets(projectId, imported);
        useToastStore.getState().success(
          'Pictures imported',
          `${imported.length} picture${imported.length === 1 ? '' : 's'} added to Imports.`,
        );
      }
      if (errors.length) {
        setError(errors.slice(0, 3).join(' · '));
        setBusy(null);
        return;
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import those pictures');
      setBusy(null);
    }
  };

  const browserCrumbs = rootHandle || savedName ? [rootHandle?.name || savedName || '', ...trail].filter(Boolean) : [];
  const pathTrail = mode === 'server' ? serverPath : browserCrumbs.join(' › ');
  const hasFolder = mode === 'server' ? !!serverBrowse?.exists : pictures.length > 0 || folders.length > 0 || !!rootHandle;
  const isMacLocal = localServerAvailable && hostPlatform === 'darwin';
  const showRemoteBanner = mode === 'server' && !isLoopbackHost();
  const activeRemembered = mode === 'server' ? serverRemembered : null;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className={styles.backdrop} onPointerDown={(e) => { if (e.target === e.currentTarget && busy !== 'import') onClose(); }}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-label="Import pictures from a folder" data-folder-import-dialog>
        <div className={styles.head}>
          <div>
            <div className={styles.title}>Import pictures from a folder</div>
            <div className={styles.sub}>
              {isMacLocal && mode === 'server'
                ? 'Browse your Mac directly — OneDrive, iCloud, Pictures, Desktop, Documents, Downloads, or external Volumes. Remembered per project on this machine only.'
                : 'Choose a folder on this computer — OneDrive, Desktop, Pictures, or any other folder. This project remembers it locally on this machine only.'}
            </div>
          </div>
          <button type="button" className={styles.close} aria-label="Close" disabled={busy === 'import'} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className={styles.roots}>
          {mode === 'server' && localServerAvailable ? (
            <>
              <button
                type="button"
                className={styles.useBtn}
                disabled={!!busy}
                onClick={() => void chooseNativeFolder()}
                data-folder-import-finder
              >
                <FolderOpen size={13} />
                {isMacLocal ? 'Choose in Finder…' : 'Choose folder…'}
              </button>
              <button
                type="button"
                className={styles.rootBtn}
                disabled={!!busy}
                onClick={() => void chooseBrowserFolder()}
                data-folder-import-pick
                title="Choose a folder on this computer via browser picker"
              >
                Browser picker
              </button>
            </>
          ) : (
            <>
              <button type="button" className={styles.useBtn} disabled={!!busy} onClick={() => void chooseBrowserFolder()} data-folder-import-pick>
                <FolderOpen size={13} />
                Choose a folder on this computer
              </button>
              {needsReconnect && savedName && (
                <button type="button" className={styles.useBtn} disabled={!!busy} onClick={() => void reconnect()} data-folder-import-reconnect>
                  Reconnect {savedName}
                </button>
              )}
              {localServerAvailable && (
                <button
                  type="button"
                  className={styles.rootBtn}
                  disabled={!!busy}
                  onClick={() => void loadServer(serverRemembered?.path || undefined, recursive, { remember: false })}
                  data-folder-import-server
                >
                  <HardDrive size={12} />
                  Machine disk (local server)
                </button>
              )}
            </>
          )}

          {(savedName || activeRemembered) && (
            <button type="button" className={styles.rootBtn} disabled={!!busy} onClick={() => void forgetFolder()}>
              Forget folder
            </button>
          )}
        </div>

        {showRemoteBanner && (
          <div className={styles.banner} data-folder-import-server-banner>
            Machine disk lists folders on the computer running the app server
            {hostPlatform ? ` (${hostPlatform})` : ''}.
            If you opened this preview from another computer, use <b>Choose a folder on this computer</b> so Finder can open OneDrive and your own folders.
          </div>
        )}

        <div className={styles.pathBar} data-folder-import-path>
          <button type="button" className={styles.rootBtn} disabled={!history.length || !!busy} onClick={() => void goBack()} title="Back">
            <ArrowLeft size={12} /> Back
          </button>
          <button
            type="button"
            className={styles.rootBtn}
            disabled={!!busy || (mode === 'browser' ? trail.length === 0 : !serverBrowse?.parentPath)}
            onClick={() => void goUp()}
            title="Parent folder"
          >
            <ArrowUp size={12} /> Up
          </button>
          <div className={styles.crumbs} aria-label="Current folder path">
            {mode === 'browser' && browserCrumbs.length === 0 && <span className={styles.crumbMuted}>No folder chosen yet</span>}
            {mode === 'browser' && browserCrumbs.map((label, index) => (
              <React.Fragment key={`${label}-${index}`}>
                {index > 0 && <ChevronRight size={12} />}
                <button type="button" className={styles.crumb} disabled={!!busy || (!rootHandle && fallbackAll.current.length === 0)} onClick={() => void jumpBrowser(index)}>
                  {label}
                </button>
              </React.Fragment>
            ))}
            {mode === 'server' && serverCrumbs(serverPath || '/').map((crumb, index) => {
              const nonClickable = isBlockedIntermediateCrumb(crumb.path);
              return (
                <React.Fragment key={crumb.path}>
                  {index > 0 && <ChevronRight size={12} className={styles.crumbSep} />}
                  {nonClickable ? (
                    <span className={styles.crumbMuted}>{crumb.label}</span>
                  ) : (
                    <button
                      type="button"
                      className={styles.crumb}
                      disabled={!!busy}
                      onClick={() => void navigateServer(crumb.path, true)}
                    >
                      {crumb.label}
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        <div className={styles.fullPath} title={pathTrail || undefined}>
          {mode === 'server' ? (
            <form
              className={styles.pathForm}
              onSubmit={(e) => {
                e.preventDefault();
                if (!serverDraft.trim()) return;
                void navigateServer(serverDraft.trim(), true);
              }}
            >
              <input
                className={styles.pathInput}
                value={serverDraft}
                onChange={(e) => setServerDraft(e.target.value)}
                aria-label="Full folder path"
                placeholder="/Users/… or ~/Pictures"
                data-folder-import-path-input
              />
              <button type="submit" className={styles.rootBtn} disabled={!!busy}>Go</button>
            </form>
          ) : (
            <code>{pathTrail || 'Pick a folder to see its location'}</code>
          )}
        </div>

        {(activeRemembered || (savedName && !needsReconnect && rootHandle)) && (
          <div className={styles.remembered} data-folder-import-remembered>
            Remembered for this project: <b>{activeRemembered?.name || savedName}</b>
            {activeRemembered?.path ? <code className={styles.rememberedPath}>{activeRemembered.path}</code> : null}
          </div>
        )}

        <div className={styles.toolbar} data-folder-import-toolbar>
          <label className={styles.search}>
            <Search size={13} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by name or subfolder…"
              data-folder-import-search
            />
          </label>
          <div className={styles.chips} role="group" aria-label="Filter by picture type">
            {TYPE_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`${styles.chip} ${typeFilter === item.id ? styles.chipOn : ''}`}
                onClick={() => setTypeFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <label className={styles.toolField}>
            Sort
            <select value={sortKey} onChange={(e) => setSortKey(e.target.value as PictureSortKey)} data-folder-import-sort>
              <option value="name">Name</option>
              <option value="date">Date modified</option>
              <option value="size">File size</option>
              <option value="type">File type</option>
            </select>
          </label>
          <button type="button" className={styles.rootBtn} onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))} data-folder-import-sortdir>
            {sortDir === 'asc' ? 'Asc' : 'Desc'}
          </button>
          <label className={styles.toolField}>
            Group
            <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as PictureGroupBy)} data-folder-import-group>
              <option value="none">None / flat</option>
              <option value="folder">By subfolder</option>
              <option value="date">By date</option>
              <option value="type">By file type</option>
            </select>
          </label>
          <button type="button" className={`${styles.rootBtn} ${viewMode === 'grid' ? styles.chipOn : ''}`} onClick={() => setViewMode('grid')} data-folder-import-view-grid>
            <Grid3x3 size={12} /> Grid
          </button>
          <button type="button" className={`${styles.rootBtn} ${viewMode === 'list' ? styles.chipOn : ''}`} onClick={() => setViewMode('list')} data-folder-import-view-list>
            <LayoutList size={12} /> List
          </button>
          {viewMode === 'grid' && (
            <label className={styles.toolField}>
              Size
              <select value={thumbSize} onChange={(e) => setThumbSize(e.target.value as PictureThumbSize)}>
                <option value="small">Small</option>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
              </select>
            </label>
          )}
          <label className={styles.recursive}>
            <input
              type="checkbox"
              checked={recursive}
              disabled={!!busy || (mode === 'browser' && !rootHandle && fallbackAll.current.length === 0)}
              onChange={(e) => {
                const next = e.target.checked;
                setRecursive(next);
                if (mode === 'browser' && rootHandle) void loadBrowserTrail(rootHandle, trail, next);
                else if (mode === 'browser' && fallbackAll.current.length) showFallbackTrail(trail, next);
                if (mode === 'server' && serverPath) void loadServer(serverPath, next, { remember: false });
              }}
            />
            Include subfolders
          </label>
          <button
            type="button"
            className={styles.rootBtn}
            onClick={() => setPicked((current) => {
              const next = { ...current };
              visible.forEach((pic) => { next[pic.id] = true; });
              return next;
            })}
          >
            Select all
          </button>
          <button
            type="button"
            className={styles.rootBtn}
            onClick={() => setPicked((current) => {
              const next = { ...current };
              visible.forEach((pic) => { next[pic.id] = false; });
              return next;
            })}
          >
            Clear selection
          </button>
        </div>

        <div className={styles.body}>
          <div className={styles.folders} role="list" aria-label="Folders">
            {mode === 'server' && (serverBrowse?.quickRoots?.length ?? 0) > 0 && (
              <>
                <div className={styles.sidebarSection}>Locations</div>
                {(serverBrowse?.quickRoots ?? []).map((root) => {
                  const active = serverPath === root.path;
                  return (
                    <button
                      key={root.path}
                      type="button"
                      className={`${styles.folderRow} ${active ? styles.folderRowActive : ''}`}
                      disabled={!!busy}
                      title={root.path}
                      onClick={() => void navigateServer(root.path, true)}
                      data-folder-import-quickroot={root.label}
                    >
                      {quickRootIcon(root)}
                      <span className={styles.folderRowLabel}>{root.label}</span>
                    </button>
                  );
                })}
                <div className={styles.sidebarSection}>
                  Folders here {folders.length > 0 ? `(${folders.length})` : ''}
                </div>
              </>
            )}
            {folders.map((folder) => (
              <button
                key={folder.key}
                type="button"
                className={styles.folderRow}
                disabled={!!busy}
                onClick={() => {
                  if (mode === 'browser') void enterBrowserFolder(folder.name);
                  else void navigateServer(folder.key, true);
                }}
                data-folder-import-dir={folder.name}
              >
                <Folder size={14} />
                <span className={styles.folderRowLabel}>{folder.name}</span>
              </button>
            ))}
            {hasFolder && folders.length === 0 && <div className={styles.empty}>No subfolders</div>}
            {!hasFolder && <div className={styles.empty}>Choose a folder to see its subfolders</div>}
          </div>

          <div
            className={`${styles.pictures} ${thumbSize === 'small' ? styles.thumb_small : thumbSize === 'large' ? styles.thumb_large : styles.thumb_medium}`}
            role="list"
            aria-label="Pictures"
          >
            {groups.map((group) => (
              <div key={group.id} className={styles.group}>
                {groupBy !== 'none' && <div className={styles.groupLabel}>{group.label} ({group.pictures.length})</div>}
                {viewMode === 'list' && group.pictures.length > 0 && (
                  <div className={styles.listHead}>
                    <span />
                    <span />
                    <span>Name</span>
                    <span>Folder</span>
                    <span>Type</span>
                    <span>Size</span>
                    <span>Modified</span>
                  </div>
                )}
                <div className={viewMode === 'grid' ? styles.gridInner : styles.listInner}>
                  {group.pictures.map((pic) => {
                    const thumbBroken = !!failedThumbs[pic.id];
                    return (
                      <button
                        key={pic.id}
                        type="button"
                        className={`${viewMode === 'list' ? styles.listRow : styles.tile} ${picked[pic.id] ? styles.tileOn : ''}`}
                        aria-pressed={!!picked[pic.id]}
                        disabled={!!busy}
                        title={pic.relativePath}
                        onClick={() => setPicked((current) => ({ ...current, [pic.id]: !current[pic.id] }))}
                        data-folder-import-picture={pic.name}
                      >
                        {viewMode === 'grid' ? (
                          <>
                            {pic.previewUrl && !thumbBroken ? (
                              <img
                                src={pic.previewUrl}
                                alt=""
                                loading="lazy"
                                onError={() => setFailedThumbs((cur) => ({ ...cur, [pic.id]: true }))}
                              />
                            ) : (
                              <span className={styles.thumbBlank}>
                                <ImageIcon size={18} />
                                <span>{pic.type.toUpperCase()}</span>
                              </span>
                            )}
                            <span className={styles.check}>{picked[pic.id] ? <Check size={12} /> : null}</span>
                            <span className={styles.name}>{pic.name}</span>
                          </>
                        ) : (
                          <>
                            <span className={styles.checkInline}>{picked[pic.id] ? <Check size={12} /> : null}</span>
                            <span className={styles.listThumb}>
                              {pic.previewUrl && !thumbBroken ? (
                                <img
                                  src={pic.previewUrl}
                                  alt=""
                                  loading="lazy"
                                  onError={() => setFailedThumbs((cur) => ({ ...cur, [pic.id]: true }))}
                                />
                              ) : (
                                <ImageIcon size={12} />
                              )}
                            </span>
                            <span className={styles.cellTrunc}>{pic.name}</span>
                            <span className={styles.cellTrunc}>{pic.folder || '—'}</span>
                            <span>{pic.type.toUpperCase()}</span>
                            <span>{formatBytes(pic.bytes)}</span>
                            <span className={styles.cellTrunc}>{formatWhen(pic.modifiedAt)}</span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {hasFolder && pictures.length === 0 && (
              <div className={styles.empty}>
                No pictures directly in this folder.{folders.length > 0 ? ' Open a subfolder on the left or turn on "Include subfolders".' : ''}
              </div>
            )}
            {hasFolder && pictures.length > 0 && visible.length === 0 && (
              <div className={styles.empty}>No pictures match this filter</div>
            )}
            {!hasFolder && <div className={styles.empty}>No pictures yet — choose a folder on this computer</div>}
          </div>
        </div>

        {truncated && <div className={styles.warn}>This folder has more items than the browser lists at once.</div>}
        {notice && <div className={styles.notice}>{notice}</div>}
        {error && <div className={styles.warn} data-folder-import-error>{error}</div>}
        {busy && busy !== 'import' && (
          <div className={styles.notice}>
            <Loader2 size={12} className={styles.spin} />
            {busy === 'pick' ? 'Waiting for Finder…' : 'Reading folder…'}
          </div>
        )}

        <div className={styles.foot}>
          <span className={styles.count}>
            <b>{selected.length}</b> of {visible.length} selected
          </span>
          <button type="button" className={styles.rootBtn} disabled={busy === 'import'} onClick={onClose}>Cancel</button>
          <button
            type="button"
            className={styles.importBtn}
            disabled={!!busy || selected.length === 0}
            onClick={() => void runImport()}
            data-folder-import-run
          >
            {busy === 'import' ? <Loader2 size={14} className={styles.spin} /> : <FolderOpen size={14} />}
            Import {selected.length} picture{selected.length === 1 ? '' : 's'}
          </button>
        </div>

        <input
          ref={folderInputRef}
          type="file"
          multiple
          className={styles.hiddenInput}
          onChange={(e) => void onFallbackFiles(e)}
          data-folder-import-fallback
        />
      </div>
    </div>,
    document.body,
  );
};

export function rememberedFolderLabel(folderPath: string | null): string | null {
  return folderPath ? folderLabel(folderPath) : null;
}
