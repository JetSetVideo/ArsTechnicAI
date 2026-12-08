/**
 * WorkspacePathBar — interactive cross-platform global path navigator for ProjectsGrid (and AssetsGrid).
 *
 * Works across Windows (C:\, \\server\share, drives), macOS (/Users, /Volumes, ~),
 * Linux (/home, /mnt, ~), and Smartphones (iOS/Android touch breadcrumbs, server path browser,
 * and progressive local folder/file picker fallback).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  HardDrive,
  Home,
  Laptop,
  Loader2,
  Pencil,
  RotateCcw,
  Smartphone,
  X,
} from 'lucide-react';
import { useDashboardStore } from '@/stores/dashboardStore';
import { useProjectsStore } from '@/stores/projectsStore';
import { useFileStore } from '@/stores/fileStore';
import {
  detectClientPlatform,
  formatDisplayPath,
  isDefaultProjectsRoot,
  isGlobalOsPath,
  isMobilePlatform,
  normalizePathInput,
  parentPathOf,
  parseBreadcrumbs,
  pathPlaceholderForPlatform,
  virtualProjectPath,
  type ClientPlatform,
} from '@/lib/workspace/globalPath';
import type {
  DiscoveredDiskProject,
  QuickRootEntry,
  SubdirectoryEntry,
  WorkspacePathsResponse,
} from '@/pages/api/workspace/paths';
import type { FileNode } from '@/types';
import styles from './WorkspacePathBar.module.css';

export interface PathDiscoveryState {
  workspaceRoot: string | null;
  hostPlatform: string | null;
  activePath: string;
  discoveredProjects: DiscoveredDiskProject[];
  loading: boolean;
  error: string | null;
}

interface WorkspacePathBarProps {
  /** Number of items currently listed for this path. */
  itemCount?: number;
  itemNoun?: 'project' | 'asset';
  /** Called whenever server or local directory discovery completes for the active path. */
  onDiscovery?: (state: PathDiscoveryState) => void;
  /** Optional className (e.g. legacy folderLabel container styling). */
  className?: string;
}

interface DirectoryHandleLike {
  name: string;
  kind: 'directory' | 'file';
  values?: () => AsyncIterable<DirectoryHandleLike>;
  getFile?: () => Promise<File>;
}

const MEDIA_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|svg|avif|mp4|webm|mov|mp3|wav|ogg|txt|md|json)$/i;

function collectDirectVirtualFolders(nodes: FileNode[], parentPath: string): { name: string; path: string }[] {
  const normParent = normalizePathInput(parentPath);
  const out: { name: string; path: string }[] = [];
  const walk = (list: FileNode[]) => {
    for (const node of list) {
      if (node.type !== 'folder') continue;
      if (normalizePathInput(node.path) === normParent) {
        for (const child of node.children ?? []) {
          if (child.type === 'folder') {
            out.push({ name: child.name, path: child.path });
          }
        }
        return;
      }
      if (node.children?.length) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

function hostPlatformLabel(host: string | null | undefined): string {
  switch (host) {
    case 'darwin': return 'macOS';
    case 'win32': return 'Windows';
    case 'linux': return 'Linux';
    default: return host || '';
  }
}

function platformLabel(os: ClientPlatform): string {
  switch (os) {
    case 'windows': return 'Windows';
    case 'mac': return 'macOS';
    case 'linux': return 'Linux';
    case 'ios': return 'iOS';
    case 'android': return 'Android';
    default: return 'Device';
  }
}

export const WorkspacePathBar: React.FC<WorkspacePathBarProps> = ({
  itemCount,
  itemNoun = 'project',
  onDiscovery,
  className,
}) => {
  const globalPath = useDashboardStore((s) => s.globalPath);
  const recentGlobalPaths = useDashboardStore((s) => s.recentGlobalPaths);
  const setGlobalPath = useDashboardStore((s) => s.setGlobalPath);
  const resetGlobalPath = useDashboardStore((s) => s.resetGlobalPath);
  const setProjectScope = useDashboardStore((s) => s.setProjectScope);
  const projects = useProjectsStore((s) => s.projects);
  const rootNodes = useFileStore((s) => s.rootNodes);

  const [clientOs, setClientOs] = useState<ClientPlatform>('unknown');
  const [editing, setEditing] = useState(false);
  const [draftPath, setDraftPath] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [serverData, setServerData] = useState<WorkspacePathsResponse | null>(null);
  const [localPickedProjects, setLocalPickedProjects] = useState<DiscoveredDiskProject[]>([]);
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setClientOs(detectClientPlatform());
  }, []);

  useEffect(() => {
    // webkitdirectory is non-standard in React's TS definitions
    folderInputRef.current?.setAttribute('webkitdirectory', '');
    folderInputRef.current?.setAttribute('directory', '');
  }, []);

  const activePath = useMemo(() => normalizePathInput(globalPath || '/projects'), [globalPath]);
  const breadcrumbs = useMemo(() => parseBreadcrumbs(activePath), [activePath]);
  const parentPath = useMemo(() => {
    if (isGlobalOsPath(activePath) && serverData?.parentPath) return serverData.parentPath;
    return parentPathOf(activePath);
  }, [activePath, serverData?.parentPath]);

  const isDefault = isDefaultProjectsRoot(activePath, serverData?.workspaceRoot);
  const isMobile = isMobilePlatform(clientOs);
  const displaySep = useMemo(() => {
    if (activePath.startsWith('local://')) return clientOs === 'windows' ? '\\' : '/';
    if (/^[A-Z]:\//.test(activePath) || activePath.startsWith('//')) return '\\';
    return '/';
  }, [activePath, clientOs]);

  // Close dropdown when clicking outside or pressing Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (target && containerRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  // Query server path metadata whenever the active path changes (skipped for browser-only local:// handles)
  useEffect(() => {
    if (activePath.startsWith('local://')) {
      onDiscovery?.({
        workspaceRoot: serverData?.workspaceRoot ?? null,
        hostPlatform: serverData?.hostPlatform ?? null,
        activePath,
        discoveredProjects: localPickedProjects,
        loading: false,
        error: null,
      });
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLocalNotice(null);

    const queryParam = isGlobalOsPath(activePath) ? `?path=${encodeURIComponent(activePath)}` : '';
    fetch(`/api/workspace/paths${queryParam}`)
      .then((res) => (res.ok ? (res.json() as Promise<WorkspacePathsResponse>) : null))
      .then((data) => {
        if (cancelled) return;
        if (data) setServerData(data);
        onDiscovery?.({
          workspaceRoot: data?.workspaceRoot ?? null,
          hostPlatform: data?.hostPlatform ?? null,
          activePath,
          discoveredProjects: data?.discoveredProjects ?? [],
          loading: false,
          error: data && !data.exists ? (data.error ?? 'Folder not found') : null,
        });
      })
      .catch(() => {
        if (cancelled) return;
        onDiscovery?.({
          workspaceRoot: serverData?.workspaceRoot ?? null,
          hostPlatform: serverData?.hostPlatform ?? null,
          activePath,
          discoveredProjects: [],
          loading: false,
          error: null,
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePath]);

  const navigateTo = useCallback((nextPath: string) => {
    const normalized = normalizePathInput(nextPath);
    if (normalized !== activePath && !normalized.startsWith('local://')) {
      setLocalPickedProjects([]);
    }
    setGlobalPath(normalized);
    // Keep projectScope aligned: leaving a single project resets scope to 'all'
    if (normalized === '/projects' || isGlobalOsPath(normalized)) {
      setProjectScope('all');
    } else if (normalized.startsWith('/projects/')) {
      const match = projects.find((p) => virtualProjectPath(p).toLowerCase() === normalized.toLowerCase());
      setProjectScope(match ? match.id : 'all');
    }
    setEditing(false);
    setMenuOpen(false);
  }, [activePath, projects, setGlobalPath, setProjectScope]);

  const startEditing = useCallback(() => {
    setDraftPath(formatDisplayPath(activePath, clientOs, false));
    setEditing(true);
    setMenuOpen(false);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [activePath, clientOs]);

  const commitDraft = useCallback((event?: React.FormEvent) => {
    event?.preventDefault();
    const trimmed = draftPath.trim();
    if (!trimmed) {
      resetGlobalPath();
      setEditing(false);
      return;
    }
    navigateTo(trimmed);
  }, [draftPath, navigateTo, resetGlobalPath]);

  // Progressive local folder picker:
  // 1. Desktop Chrome/Edge/Brave (Windows/Mac/Linux): File System Access API (`showDirectoryPicker`)
  // 2. Desktop Firefox/Safari & Android Chrome: `<input webkitdirectory>`
  // 3. iOS Safari (no directory picker): `<input type="file" multiple>` fallback
  const handlePickLocalFolder = useCallback(async () => {
    setLocalNotice(null);
    const win = window as Window & { showDirectoryPicker?: () => Promise<DirectoryHandleLike> };

    if (typeof win.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await win.showDirectoryPicker();
        const found: DiscoveredDiskProject[] = [];
        if (typeof dirHandle.values === 'function') {
          for await (const entry of dirHandle.values()) {
            if (entry.kind === 'directory' && !entry.name.startsWith('.')) {
              let assetCount = 0;
              if (typeof entry.values === 'function') {
                for await (const child of entry.values()) {
                  if (child.kind === 'file' && MEDIA_EXT_RE.test(child.name)) assetCount += 1;
                }
              }
              found.push({
                id: `local-${dirHandle.name}-${entry.name}`.toLowerCase().replace(/[^a-z0-9_-]+/g, '-'),
                name: entry.name,
                path: `local://${dirHandle.name}/${entry.name}`,
                globalPath: `local://${dirHandle.name}`,
                modifiedAt: Date.now(),
                assetCount,
                source: 'folder',
              });
            }
          }
        }
        const localRoot = `local://${dirHandle.name}`;
        setLocalPickedProjects(found);
        setGlobalPath(localRoot);
        setProjectScope('all');
        setMenuOpen(false);
        onDiscovery?.({
          workspaceRoot: serverData?.workspaceRoot ?? null,
          hostPlatform: serverData?.hostPlatform ?? null,
          activePath: localRoot,
          discoveredProjects: found,
          loading: false,
          error: null,
        });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
        // Fall through to input fallback
      }
    }

    const supportsWebkitDir = !isMobile && folderInputRef.current && 'webkitdirectory' in folderInputRef.current;
    if (supportsWebkitDir && folderInputRef.current) {
      folderInputRef.current.value = '';
      folderInputRef.current.click();
      return;
    }

    // Smartphones (iOS / Android fallback)
    if (folderInputRef.current && clientOs === 'android') {
      folderInputRef.current.value = '';
      folderInputRef.current.click();
      return;
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  }, [clientOs, isMobile, onDiscovery, serverData?.hostPlatform, serverData?.workspaceRoot, setGlobalPath, setProjectScope]);

  const handleFallbackFiles = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    const byFolder = new Map<string, { count: number; latest: number }>();
    let rootName = 'Local Folder';

    for (const file of files) {
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
      const parts = rel.split('/').filter(Boolean);
      if (parts.length >= 2) {
        rootName = parts[0];
        const sub = parts.length >= 3 ? parts[1] : parts[0];
        const current = byFolder.get(sub) ?? { count: 0, latest: 0 };
        current.count += 1;
        current.latest = Math.max(current.latest, file.lastModified || Date.now());
        byFolder.set(sub, current);
      } else {
        const current = byFolder.get('Selected Files') ?? { count: 0, latest: 0 };
        current.count += 1;
        current.latest = Math.max(current.latest, file.lastModified || Date.now());
        byFolder.set('Selected Files', current);
      }
    }

    const localRoot = `local://${rootName}`;
    const found: DiscoveredDiskProject[] = Array.from(byFolder.entries()).map(([name, info]) => ({
      id: `local-${rootName}-${name}`.toLowerCase().replace(/[^a-z0-9_-]+/g, '-'),
      name,
      path: `${localRoot}/${name}`,
      globalPath: localRoot,
      modifiedAt: info.latest || Date.now(),
      assetCount: info.count,
      source: 'folder',
    }));

    setLocalPickedProjects(found);
    setGlobalPath(localRoot);
    setProjectScope('all');
    setMenuOpen(false);
    setLocalNotice(`Scanned ${files.length} file${files.length === 1 ? '' : 's'} from ${rootName}`);
    onDiscovery?.({
      workspaceRoot: serverData?.workspaceRoot ?? null,
      hostPlatform: serverData?.hostPlatform ?? null,
      activePath: localRoot,
      discoveredProjects: found,
      loading: false,
      error: null,
    });
  }, [onDiscovery, serverData?.hostPlatform, serverData?.workspaceRoot, setGlobalPath, setProjectScope]);

  // Combine direct virtual folders & projects under the active virtual path for the dropdown
  const virtualEntries = useMemo(() => {
    const map = new Map<string, { name: string; path: string; hasProjects: boolean }>();
    if (activePath === '/projects') {
      for (const p of projects) {
        const vp = virtualProjectPath(p);
        if (!map.has(vp.toLowerCase())) {
          map.set(vp.toLowerCase(), { name: p.name, path: vp, hasProjects: true });
        }
      }
    }
    for (const node of collectDirectVirtualFolders(rootNodes, activePath)) {
      const key = normalizePathInput(node.path).toLowerCase();
      if (!map.has(key)) {
        map.set(key, { name: node.name, path: node.path, hasProjects: false });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [activePath, projects, rootNodes]);

  const subdirectories: SubdirectoryEntry[] = useMemo(() => {
    if (isGlobalOsPath(activePath) && !activePath.startsWith('local://')) {
      return serverData?.subdirectories ?? [];
    }
    return virtualEntries;
  }, [activePath, serverData?.subdirectories, virtualEntries]);

  const quickRoots: QuickRootEntry[] = useMemo(() => {
    return serverData?.quickRoots ?? [];
  }, [serverData?.quickRoots]);

  const pathError = serverData && !serverData.exists && isGlobalOsPath(activePath) && !activePath.startsWith('local://')
    ? serverData.error
    : null;

  return (
    <div ref={containerRef} className={`${styles.root} ${className ?? ''}`}>
      <input
        ref={folderInputRef}
        type="file"
        multiple
        onChange={handleFallbackFiles}
        className={styles.hiddenInput}
        tabIndex={-1}
        aria-hidden="true"
      />
      <input
        ref={fileInputRef}
        type="file"
        multiple
        onChange={handleFallbackFiles}
        className={styles.hiddenInput}
        tabIndex={-1}
        aria-hidden="true"
      />

      <div className={styles.bar} data-editing={editing ? 'true' : undefined} data-error={pathError ? 'true' : undefined}>
        <button
          type="button"
          className={styles.folderTrigger}
          onClick={() => setMenuOpen((open) => !open)}
          aria-expanded={menuOpen}
          aria-haspopup="dialog"
          title="Switch global path or browse folders"
        >
          {loading ? <Loader2 size={13} className={styles.spin} /> : <FolderOpen size={13} />}
          <ChevronDown size={11} className={styles.triggerChevron} />
        </button>

        {parentPath && !editing && (
          <button
            type="button"
            className={styles.actionBtn}
            onClick={() => navigateTo(parentPath)}
            title={`Go up to ${formatDisplayPath(parentPath, clientOs, false)}`}
            aria-label="Go to parent folder"
          >
            <ArrowUp size={12} />
          </button>
        )}

        {editing ? (
          <form className={styles.editForm} onSubmit={commitDraft}>
            <input
              ref={inputRef}
              type="text"
              className={styles.pathInput}
              value={draftPath}
              onChange={(e) => setDraftPath(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditing(false);
                }
              }}
              placeholder={pathPlaceholderForPlatform(clientOs)}
              aria-label="Global projects path"
              spellCheck={false}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
            />
            <button type="submit" className={styles.actionBtn} title="Open path" aria-label="Apply path">
              <Check size={13} />
            </button>
            <button type="button" className={styles.actionBtn} onClick={() => setEditing(false)} title="Cancel" aria-label="Cancel path edit">
              <X size={13} />
            </button>
          </form>
        ) : (
          <nav className={styles.breadcrumbs} aria-label="Current projects path">
            {breadcrumbs.map((seg, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              const isRootToken = seg.label === '/' || seg.label.endsWith(':\\') || seg.label.startsWith('\\\\') || seg.label === '~';
              return (
                <React.Fragment key={seg.path}>
                  {idx === 0 && !isRootToken && (
                    <span className={styles.sep} aria-hidden="true">{displaySep}</span>
                  )}
                  <button
                    type="button"
                    className={styles.crumb}
                    aria-current={isLast ? 'location' : undefined}
                    onClick={() => (isLast ? setMenuOpen((o) => !o) : navigateTo(seg.path))}
                    title={formatDisplayPath(seg.path, clientOs, true)}
                  >
                    {seg.label}
                  </button>
                  {(!isRootToken || idx > 0) && (
                    <span className={styles.sep} aria-hidden="true">{displaySep}</span>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        )}

        <div className={styles.trailing}>
          {!editing && (
            <button
              type="button"
              className={styles.actionBtn}
              onClick={startEditing}
              title="Edit global path (Windows, macOS, Linux, or workspace path)"
              aria-label="Edit path"
            >
              <Pencil size={12} />
            </button>
          )}
          {!isDefault && !editing && (
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => {
                setLocalPickedProjects([]);
                resetGlobalPath();
              }}
              title="Return to /projects/"
              aria-label="Reset to workspace projects"
            >
              <RotateCcw size={12} />
            </button>
          )}
          {typeof itemCount === 'number' && (
            <span className={styles.countBadge}>
              {itemCount} {itemCount === 1 ? itemNoun : `${itemNoun}s`}
            </span>
          )}
        </div>
      </div>

      {pathError && (
        <div className={styles.notice} role="status">
          <span>{pathError}</span>
          <button type="button" className={styles.noticeLink} onClick={resetGlobalPath}>
            Return to /projects/
          </button>
        </div>
      )}

      {localNotice && !pathError && (
        <div className={styles.notice} role="status">
          <span>{localNotice}</span>
        </div>
      )}

      {menuOpen && (
        <div className={styles.popover} role="dialog" aria-label="Browse global paths">
          <div className={styles.popoverHeader}>
            <span className={styles.platformBadge}>
              {isMobile ? <Smartphone size={11} /> : <Laptop size={11} />}
              {platformLabel(clientOs)}
              {serverData?.hostPlatform && hostPlatformLabel(serverData.hostPlatform) !== platformLabel(clientOs)
                ? ` · Host: ${hostPlatformLabel(serverData.hostPlatform)}`
                : ''}
            </span>
            <div className={styles.popoverHeaderActions}>
              <button type="button" className={styles.popoverAction} onClick={startEditing}>
                <Pencil size={11} /> Type path
              </button>
              <button type="button" className={styles.popoverAction} onClick={() => void handlePickLocalFolder()}>
                <FolderOpen size={11} /> {isMobile ? 'Device files…' : 'Browse folder…'}
              </button>
            </div>
          </div>

          <div className={styles.popoverSection}>
            <div className={styles.sectionLabel}>Locations</div>
            <button
              type="button"
              className={styles.popoverItem}
              aria-current={isDefault ? 'location' : undefined}
              onClick={() => navigateTo('/projects')}
            >
              <FolderOpen size={13} />
              <span className={styles.itemName}>Workspace Projects</span>
              <code className={styles.itemPath}>/projects/</code>
            </button>
            {quickRoots.map((root) => (
              <button
                key={root.path}
                type="button"
                className={styles.popoverItem}
                aria-current={normalizePathInput(root.path) === activePath ? 'location' : undefined}
                onClick={() => navigateTo(root.path)}
              >
                {root.kind === 'home' ? <Home size={13} /> : <HardDrive size={13} />}
                <span className={styles.itemName}>{root.label}</span>
                <code className={styles.itemPath}>{formatDisplayPath(root.path, clientOs, false)}</code>
              </button>
            ))}
          </div>

          {recentGlobalPaths.length > 0 && (
            <div className={styles.popoverSection}>
              <div className={styles.sectionLabel}>Recent paths</div>
              {recentGlobalPaths.map((recent) => (
                <button
                  key={recent}
                  type="button"
                  className={styles.popoverItem}
                  aria-current={normalizePathInput(recent) === activePath ? 'location' : undefined}
                  onClick={() => navigateTo(recent)}
                >
                  <Folder size={13} />
                  <code className={styles.itemPathFull}>{formatDisplayPath(recent, clientOs, true)}</code>
                </button>
              ))}
            </div>
          )}

          <div className={styles.popoverSection}>
            <div className={styles.sectionLabel}>
              {isGlobalOsPath(activePath) ? 'Subfolders in this path' : 'Project folders'}
            </div>
            {subdirectories.length === 0 ? (
              <div className={styles.emptySection}>No subfolders here</div>
            ) : (
              <div className={styles.subList}>
                {subdirectories.map((dir) => (
                  <button
                    key={dir.path}
                    type="button"
                    className={styles.popoverItem}
                    aria-current={normalizePathInput(dir.path) === activePath ? 'location' : undefined}
                    onClick={() => navigateTo(dir.path)}
                  >
                    <Folder size={13} />
                    <span className={styles.itemName}>{dir.name}</span>
                    {dir.hasProjects && <span className={styles.projectPill}>project</span>}
                    <ChevronRight size={11} className={styles.itemChevron} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default WorkspacePathBar;
