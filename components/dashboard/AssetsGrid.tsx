import { useState, useMemo, useDeferredValue, useCallback, useRef, useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/router';
import {
  Clock,
  Image as ImageIcon,
  FileText,
  Video,
  Music,
  Plus,
  HardDrive,
  AlertTriangle,
  X,
  Film,
  Headphones,
  FileType,
  Loader2,
  FolderOpen,
  Folder,
  Copy,
  Download,
  Flame,
  MoreVertical,
  Trash2,
  FolderInput,
  ExternalLink,
  Layers,
  LayoutGrid,
  GitBranch,
  PenLine,
} from 'lucide-react';
import { useHomeStore, patchHome } from '../home/homeStore';
import { useAssetFacts } from './assets/useAssetFacts';
import { FamilyPanel } from './assets/FamilyPanel';
import { summarize, type AssetSummary } from '@/lib/assets/assetFacts';
import { kindOf, kindsByType } from '@/lib/assets/assetKinds';
import { compareAssets, matchesFilters, NO_MODEL_FILTER } from '@/lib/assets/assetFilters';
import { modelBadge } from '@/lib/assets/modelBadge';
import { deriveLinks, familyTree, linkedIds } from '@/lib/assets/lineage';
import { useFileStore } from '../../stores/fileStore';
import { useUserStore } from '../../stores/userStore';
import { useProjectsStore } from '../../stores/projectsStore';
import { useDashboardStore } from '../../stores/dashboardStore';
import { useLibraryAssets } from '@/hooks/useLibraryAssets';
import type { PlacedAsset } from '@/lib/pipeline/canvasPictures';
import { ancestorPaths } from '@/lib/search/fileSuggestions';
import { slugifyProjectName } from '@/utils/project';
import {
  detectClientPlatform,
  groupAssetsByProjectAndPath,
  isDefaultProjectsRoot,
  isGlobalOsPath,
  normalizePathInput,
  pathStartsWith,
  projectMatchesPath,
  type AssetProjectGroup,
  type ClientPlatform,
} from '@/lib/workspace/globalPath';
import { WorkspacePathBar, type PathDiscoveryState } from './WorkspacePathBar';
import styles from './AssetsGrid.module.css';
import type { Asset, AssetType, FileNode } from '../../types';

const ACCEPTED_EXTENSIONS = [
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg', '.tiff', '.tif', '.avif',
  '.mp4', '.webm', '.mov', '.avi', '.mkv', '.m4v', '.ogv', '.flv', '.wmv',
  '.mp3', '.wav', '.ogg', '.flac', '.aac', '.m4a', '.aiff', '.opus',
  '.txt', '.md', '.json', '.csv', '.srt', '.vtt',
].join(',');

interface AssetsGridProps {
  searchQuery?: string;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0)} ${units[i]}`;
}

function formatDuration(seconds: number): string {
  if (!seconds || !isFinite(seconds)) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

const TYPE_COLORS: Record<string, string> = {
  image: '#a855f7',
  video: '#3b82f6',
  audio: '#f59e0b',
  text: '#10b981',
  prompt: '#ec4899',
  folder: '#6b7280',
};

const TYPE_FILTERS: { id: AssetType | 'templates'; label: string; icon: ReactNode }[] = [
  { id: 'image', label: 'Images', icon: <ImageIcon size={13} /> },
  { id: 'video', label: 'Videos', icon: <Video size={13} /> },
  { id: 'audio', label: 'Audio', icon: <Music size={13} /> },
  { id: 'text', label: 'Text', icon: <FileText size={13} /> },
  { id: 'templates', label: 'Templates', icon: <FileText size={13} /> },
];

type Summary = AssetSummary & { kind: string };

function parentFolder(path: string): string | null {
  if (!path.startsWith('/')) return null;
  const parent = path.split('/').slice(0, -1).join('/');
  return parent && parent !== '/' ? parent : null;
}

function listFolders(nodes: FileNode[], into: { path: string; label: string }[] = []): { path: string; label: string }[] {
  for (const node of nodes) {
    if (node.type !== 'folder' || node.path === '/') continue;
    into.push({ path: node.path, label: node.path.split('/').filter(Boolean).join(' / ') });
    if (node.children?.length) listFolders(node.children, into);
  }
  return into;
}

function projectIdForFolder(folderPath: string, projects: { id: string; name: string }[]): string | undefined {
  if (!folderPath.startsWith('/projects/')) return undefined;
  const slug = folderPath.split('/').filter(Boolean)[1];
  if (!slug) return undefined;
  return projects.find((project) => slugifyProjectName(project.name) === slug)?.id;
}

function folderTitle(path: string): string {
  const part = path.split('/').filter(Boolean).pop() || 'Folder';
  return part.charAt(0).toUpperCase() + part.slice(1);
}

const PENDING_SEARCH_KEY = 'ars-pending-file-search';

function unusedName(folderPath: string, name: string): string {
  const store = useFileStore.getState();
  const dot = name.lastIndexOf('.');
  const hasExt = dot > 0 && name.length - dot <= 5;
  const stem = hasExt ? name.slice(0, dot) : name;
  const ext = hasExt ? name.slice(dot) : '';
  let candidate = `${stem} copy${ext}`;
  let n = 2;
  while (store.findNodeByPath(`${folderPath}/${candidate}`)) {
    candidate = `${stem} copy ${n}${ext}`;
    n += 1;
  }
  return candidate;
}

interface PromptTemplate {
  id: string;
  name: string;
  category?: string;
}

export function AssetsGrid({ searchQuery = '' }: AssetsGridProps) {
  const importLocalFiles = useFileStore((s) => s.importLocalFiles);
  const recentProjects = useUserStore((s) => s.recentProjects);
  const currentProject = useUserStore((s) => s.currentProject);
  const globalPath = useDashboardStore((s) => s.globalPath);
  const [clientOs, setClientOs] = useState<ClientPlatform>('unknown');
  const [pathDiscovery, setPathDiscovery] = useState<PathDiscoveryState | null>(null);
  const [groupByProject, setGroupByProject] = useState(true);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [filterType, setFilterType] = useState<AssetType | 'all' | 'templates'>('all');
  /** Kind inside the chosen type (JPG under Images, MP4 under Videos…). */
  const [filterKind, setFilterKind] = useState<string | null>(null);
  const [familyRoot, setFamilyRoot] = useState<string | null>(null);
  /** Pixel size read from the loaded <img> when nothing recorded it (file URLs only: previews are downscaled). */
  const [measured, setMeasured] = useState<Map<string, { w: number; h: number }>>(new Map());
  const homeFilters = useHomeStore((s) => s.activeFilters);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const rootNodes = useFileStore((s) => s.rootNodes);
  const findNodeByPath = useFileStore((s) => s.findNodeByPath);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchorIndex, setAnchorIndex] = useState<number | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);

  useEffect(() => {
    setClientOs(detectClientPlatform());
  }, []);

  const allProjects = useMemo(() => {
    const map = new Map<string, string>();
    map.set(currentProject.id, currentProject.name);
    recentProjects.forEach((p) => map.set(p.id, p.name));
    return map;
  }, [currentProject, recentProjects]);

  const projectCards = useProjectsStore((s) => s.projects);
  const { listedAssets, hideFromLibrary } = useLibraryAssets();
  const deferredSearchQuery = useDeferredValue(searchQuery);

  useEffect(() => {
    setTemplatesLoading(true);
    fetch('/api/prompts/templates?pageSize=200')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setTemplates(d?.data ?? []))
      .catch(() => setTemplates([]))
      .finally(() => setTemplatesLoading(false));
  }, []);

  const isCustomPath = useMemo(
    () => !isDefaultProjectsRoot(globalPath, pathDiscovery?.workspaceRoot ?? undefined),
    [globalPath, pathDiscovery?.workspaceRoot],
  );

  // Filter assets by the active global path when the user drilled into a specific project or OS path
  const pathScopedAssets = useMemo(() => {
    if (!isCustomPath) return listedAssets;
    const norm = normalizePathInput(globalPath);
    const discoveredIds = new Set((pathDiscovery?.discoveredProjects ?? []).map((p) => p.id));
    const matchingProjectIds = new Set(
      projectCards
        .filter((project) =>
          projectMatchesPath(project, norm, {
            workspaceRoot: pathDiscovery?.workspaceRoot ?? undefined,
            discoveredIds,
          }),
        )
        .map((project) => project.id),
    );
    const matchingSlugs = new Set(
      projectCards
        .filter((project) => matchingProjectIds.has(project.id))
        .map((project) => slugifyProjectName(project.name)),
    );

    return listedAssets.filter((asset) => {
      const p = asset.path || '';
      if (p.startsWith('/') && pathStartsWith(p, norm)) return true;
      if (p.startsWith('canvas://')) {
        const pid = p.slice('canvas://'.length).split('/')[0];
        if (matchingProjectIds.has(pid)) return true;
      }
      if (asset.metadata?.projectIds?.some((id) => matchingProjectIds.has(id))) return true;
      if (p.startsWith('/projects/')) {
        const slug = p.split('/').filter(Boolean)[1];
        if (slug && matchingSlugs.has(slug)) return true;
      }
      return false;
    });
  }, [isCustomPath, globalPath, listedAssets, projectCards, pathDiscovery?.discoveredProjects, pathDiscovery?.workspaceRoot]);

  // What the app recorded about each asset: model, edit state, real size, file kind (lib/assets/assetFacts).
  const { facts, loading: factsLoading, headBytes } = useAssetFacts(listedAssets);
  const summaries = useMemo(() => {
    const map = new Map<string, Summary>();
    for (const a of listedAssets) {
      const s = summarize(a, facts);
      map.set(a.id, { ...s, kind: kindOf(a, s.originalSrc) });
    }
    return map;
  }, [listedAssets, facts]);
  const bytesOf = useCallback((a: PlacedAsset) => (
    summaries.get(a.id)?.bytes || (a.thumbnail ? headBytes.get(a.thumbnail) : 0) || 0
  ), [summaries, headBytes]);

  // Lineage over the whole library (not only the filtered view), so a parent hidden by a filter still shows.
  const lineageLinks = useMemo(() => deriveLinks(listedAssets, facts), [listedAssets, facts]);
  const withFamily = useMemo(() => linkedIds(lineageLinks), [lineageLinks]);

  // Chip-row facets (Model · Edits) for the asset under the current path.
  useEffect(() => {
    const models = new Map<string, number>();
    let noModel = 0;
    const edit = { edited: 0, original: 0 };
    for (const a of pathScopedAssets) {
      const s = summaries.get(a.id);
      if (!s) continue;
      if (s.model) models.set(s.model, (models.get(s.model) ?? 0) + 1);
      else noModel += 1;
      edit[s.editState] += 1;
    }
    patchHome({
      assetFacets: {
        models: [...models.entries()]
          .map(([id, count]) => ({ ...modelBadge(id), count }))
          .sort((a, b) => a.provider.localeCompare(b.provider) || b.count - a.count || a.label.localeCompare(b.label)),
        noModel,
        edit,
        loading: factsLoading,
      },
    });
  }, [pathScopedAssets, summaries, factsLoading]);
  // Leaving the Assets tab: the chip row goes back to the Projects facets.
  useEffect(() => () => patchHome({ assetFacets: null }), []);

  // Chip-row filters first, then the type ▸ kind chips count what is left.
  const facetScoped = useMemo(() => pathScopedAssets.filter((a) => {
    const s = summaries.get(a.id);
    return !s || matchesFilters(a, s, { model: homeFilters.model, edit: homeFilters.edit, source: homeFilters.source, kind: null });
  }), [pathScopedAssets, summaries, homeFilters.model, homeFilters.edit, homeFilters.source]);

  const counts = useMemo(() => {
    const c = { all: facetScoped.length, image: 0, video: 0, audio: 0, text: 0, templates: 0 };
    facetScoped.forEach((a) => {
      if (a.type in c) c[a.type as keyof typeof c]++;
      if (a.type === 'prompt' && a.metadata?.templateId) c.templates++;
    });
    return c;
  }, [facetScoped]);

  const kindTree = useMemo(() => kindsByType(
    facetScoped.map((a) => ({ type: a.type, kind: summaries.get(a.id)?.kind ?? '' })),
  ), [facetScoped, summaries]);
  const activeKinds = filterType !== 'all' && filterType !== 'templates' ? kindTree[filterType] ?? [] : [];

  const filteredAssets = useMemo(() => {
    let result = [...facetScoped];

    if (filterType !== 'all' && filterType !== 'templates') {
      result = result.filter((a) => a.type === filterType);
      if (filterKind) result = result.filter((a) => summaries.get(a.id)?.kind === filterKind);
    }
    if (filterType === 'templates') {
      result = result.filter((a) => a.type === 'prompt' && !!a.metadata?.templateId);
    }

    const query = deferredSearchQuery.trim().toLowerCase();
    if (query) {
      result = result.filter(
        (a) =>
          a.name.toLowerCase().includes(query) ||
          (a.metadata?.prompt || '').toLowerCase().includes(query) ||
          (a.metadata?.mimeType || '').toLowerCase().includes(query) ||
          (a.metadata?.source || '').toLowerCase().includes(query) ||
          (a.path || '').toLowerCase().includes(query) ||
          a.placeLabel.toLowerCase().includes(query) ||
          a.placeDetail.toLowerCase().includes(query)
      );
    }

    // The chip row's Sort is the only sort control of this view.
    result.sort(compareAssets(homeFilters.assetSort, bytesOf));

    return result;
  }, [facetScoped, filterType, filterKind, summaries, deferredSearchQuery, homeFilters.assetSort, bytesOf]);

  const groupedAssets: AssetProjectGroup[] = useMemo(() => {
    const activeGlobalRoot = isGlobalOsPath(globalPath) ? globalPath : undefined;
    return groupAssetsByProjectAndPath(filteredAssets, projectCards, {
      activeGlobalRoot,
      os: clientOs,
    });
  }, [filteredAssets, projectCards, globalPath, clientOs]);

  // Flat list in visual order so Shift+Click range selection matches what is on screen.
  const visualAssets = useMemo(() => {
    if (!groupByProject) return filteredAssets;
    const flat: PlacedAsset[] = [];
    for (const group of groupedAssets) {
      if (collapsedGroups.has(group.id)) continue;
      if (group.subpaths.length > 1) {
        for (const sub of group.subpaths) flat.push(...sub.assets);
      } else {
        flat.push(...group.assets);
      }
    }
    return flat;
  }, [groupByProject, filteredAssets, groupedAssets, collapsedGroups]);

  const visualIndexById = useMemo(() => {
    const map = new Map<string, number>();
    visualAssets.forEach((asset, idx) => map.set(asset.id, idx));
    return map;
  }, [visualAssets]);

  const toggleGroupCollapsed = useCallback((groupId: string) => {
    setCollapsedGroups((current) => {
      const next = new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }, []);

  // ── Family tree (lineage) ─────────────────────────────────────────
  const assetsById = useMemo(() => new Map(listedAssets.map((a) => [a.id, a])), [listedAssets]);
  const visibleIds = useMemo(() => new Set(visualAssets.map((a) => a.id)), [visualAssets]);
  const familyRootAsset = familyRoot ? assetsById.get(familyRoot) : undefined;
  const family = useMemo(
    () => (familyRoot ? familyTree(familyRoot, lineageLinks) : null),
    [familyRoot, lineageLinks],
  );
  const closeFamily = useCallback(() => setFamilyRoot(null), []);
  /** Re-root the tree on `id`, unfold its group and bring its card into view. */
  const jumpToAsset = useCallback((id: string) => {
    setFamilyRoot(id);
    const group = groupedAssets.find((g) => g.assets.some((a) => a.id === id));
    if (group && collapsedGroups.has(group.id)) {
      setCollapsedGroups((current) => { const next = new Set(current); next.delete(group.id); return next; });
    }
    window.setTimeout(() => {
      const card = document.querySelector<HTMLElement>(`[data-asset-id="${CSS.escape(id)}"]`);
      if (!card) return;
      card.scrollIntoView({ block: 'center', behavior: 'smooth' });
      card.dataset.flash = 'true';
      window.setTimeout(() => { delete card.dataset.flash; }, 1400);
    }, 60);
  }, [groupedAssets, collapsedGroups]);

  const noteSize = useCallback((id: string, img: HTMLImageElement) => {
    if (!img.naturalWidth || !img.currentSrc || img.currentSrc.startsWith('data:')) return;
    setMeasured((current) => {
      const prev = current.get(id);
      if (prev && prev.w === img.naturalWidth && prev.h === img.naturalHeight) return current;
      const next = new Map(current);
      next.set(id, { w: img.naturalWidth, h: img.naturalHeight });
      return next;
    });
  }, []);

  const templateMetrics = useMemo(() => {
    const templateAssets = listedAssets.filter((a) => a.type === 'prompt' && a.metadata?.templateId);
    return templates
      .map((t) => {
        const linked = templateAssets.find((a) => a.metadata?.templateId === t.id);
        return {
          id: t.id,
          name: t.name,
          category: t.category || 'general',
          popularity: linked?.metadata?.templateUsageCount ?? linked?.metadata?.usageCount ?? 0,
          downloads: linked?.metadata?.templateDownloads ?? 0,
        };
      })
      .sort((a, b) => b.popularity - a.popularity || b.downloads - a.downloads)
      .slice(0, 8);
  }, [templates, listedAssets]);

  const handleImportClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFilesSelected = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const fileList = e.target.files;
      if (!fileList || fileList.length === 0) return;

      setImporting(true);
      setImportError(null);
      setImportSuccess(null);

      try {
        const files = Array.from(fileList);
        const imported = await importLocalFiles(files);

        if (imported.length > 0) {
          const types = [...new Set(imported.map((a) => a.type))];
          setImportSuccess(
            `${imported.length} asset${imported.length > 1 ? 's' : ''} imported (${types.join(', ')})`
          );
          setTimeout(() => setImportSuccess(null), 4000);
        }

        if (imported.length < files.length) {
          const skipped = files.length - imported.length;
          setImportError(`${skipped} file(s) could not be processed`);
        }
      } catch (err) {
        setImportError('Import failed. Please try again.');
        console.error('Import error:', err);
      } finally {
        setImporting(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [importLocalFiles]
  );

  const folders = useMemo(() => listFolders(rootNodes), [rootNodes]);

  useEffect(() => {
    if (!menuId && !transferOpen) return;
    const close = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('[data-asset-menu]') || target.closest('[data-transfer]')) return;
      setMenuId(null);
      setTransferOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuId, transferOpen]);

  const openFolder = useCallback((asset: PlacedAsset) => {
    const folder = parentFolder(asset.path || '');
    const store = useFileStore.getState();
    const linkedProject = asset.metadata?.projectIds?.find((id) => projectCards.some((project) => project.id === id));
    const host = linkedProject || projectCards[0]?.id || currentProject.id;
    if (folder && store.findNodeByPath(folder)) {
      for (const prefix of ancestorPaths(folder)) store.expandPath(prefix);
      store.expandPath(folder);
      store.selectPath(folder);
      const ownerId = projectIdForFolder(folder, projectCards) || host;
      if (ownerId) void router.push(`/project/${ownerId}`);
      return;
    }
    if (asset.placeLabel === 'No project') {
      sessionStorage.setItem(PENDING_SEARCH_KEY, 'No project');
      window.dispatchEvent(new CustomEvent('ars-open-file-search', { detail: { query: 'No project' } }));
      if (host) void router.push(`/project/${host}`);
      return;
    }
    if (host) void router.push(`/project/${host}`);
  }, [currentProject.id, projectCards, router]);

  const placeCopy = useCallback((asset: PlacedAsset, folderPath: string) => {
    const store = useFileStore.getState();
    if (!store.findNodeByPath(folderPath)) return false;
    const name = unusedName(folderPath, asset.name);
    const projectId = projectIdForFolder(folderPath, projectCards);
    const copy: Asset = {
      id: crypto.randomUUID(),
      name,
      type: asset.type,
      path: `${folderPath}/${name}`,
      thumbnail: asset.thumbnail,
      size: asset.size,
      createdAt: Date.now(),
      modifiedAt: Date.now(),
      metadata: {
        ...asset.metadata,
        projectIds: projectId ? [projectId] : [],
      },
    };
    store.addAssetToFolder(copy, folderPath);
    return true;
  }, [projectCards]);

  const copyAssets = useCallback((assetsToCopy: PlacedAsset[]) => {
    let placed = 0;
    for (const asset of assetsToCopy) {
      const parent = parentFolder(asset.path || '');
      const dest = parent && findNodeByPath(parent) ? parent : (findNodeByPath('/imports') ? '/imports' : null);
      if (dest && placeCopy(asset, dest)) placed += 1;
    }
    if (placed > 0) {
      setImportSuccess(`${placed} cop${placed === 1 ? 'y' : 'ies'} added`);
      setTimeout(() => setImportSuccess(null), 3000);
    }
    setMenuId(null);
  }, [findNodeByPath, placeCopy]);

  const transferAssets = useCallback((assetsToMove: PlacedAsset[], folderPath: string) => {
    const store = useFileStore.getState();
    let moved = 0;
    const dropped: string[] = [];
    for (const asset of assetsToMove) {
      const path = asset.path || '';
      if (path.startsWith('/') && store.findNodeByPath(path)) {
        if (store.moveNode(path, folderPath)) {
          moved += 1;
          const projectId = projectIdForFolder(folderPath, projectCards);
          const existing = store.getAsset(asset.id);
          if (existing) {
            store.updateAsset(asset.id, {
              metadata: { ...existing.metadata, projectIds: projectId ? [projectId] : [] },
            });
          }
        }
        continue;
      }
      if (placeCopy(asset, folderPath)) {
        moved += 1;
        dropped.push(asset.id);
      }
    }
    if (dropped.length) hideFromLibrary(dropped);
    setSelected(new Set());
    setTransferOpen(false);
    setMenuId(null);
    if (moved > 0) {
      setImportSuccess(`${moved} asset${moved === 1 ? '' : 's'} moved to ${folderPath}`);
      setTimeout(() => setImportSuccess(null), 3000);
    } else {
      setImportError('Nothing could be moved into that folder');
    }
  }, [hideFromLibrary, placeCopy, projectCards]);

  const deleteAssets = useCallback((assetsToDelete: PlacedAsset[]) => {
    if (assetsToDelete.length > 1) {
      const confirmed = window.confirm(`Delete ${assetsToDelete.length} assets?`);
      if (!confirmed) return;
    }
    const store = useFileStore.getState();
    const dropped: string[] = [];
    for (const asset of assetsToDelete) {
      const path = asset.path || '';
      if (path.startsWith('/') && store.findNodeByPath(path)) {
        store.deleteNode(path);
        continue;
      }
      if (store.getAsset(asset.id)) {
        store.removeAsset(asset.id);
        continue;
      }
      dropped.push(asset.id);
    }
    if (dropped.length) hideFromLibrary(dropped);
    setSelected((current) => {
      const next = new Set(current);
      assetsToDelete.forEach((asset) => next.delete(asset.id));
      return next;
    });
    setMenuId(null);
  }, [hideFromLibrary]);

  const toggleSelected = useCallback((id: string, index: number, shift: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (shift && anchorIndex != null) {
        const [start, end] = anchorIndex < index ? [anchorIndex, index] : [index, anchorIndex];
        for (let i = start; i <= end; i += 1) {
          const item = visualAssets[i];
          if (item) next.add(item.id);
        }
        return next;
      }
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (!shift) setAnchorIndex(index);
  }, [anchorIndex, visualAssets]);

  const getIconForType = (type: AssetType) => {
    switch (type) {
      case 'image': return <ImageIcon size={16} />;
      case 'video': return <Film size={16} />;
      case 'audio': return <Headphones size={16} />;
      case 'text': return <FileType size={16} />;
      default: return <FileText size={16} />;
    }
  };

  const renderAssetCard = (asset: PlacedAsset) => {
    const index = visualIndexById.get(asset.id) ?? 0;
    const meta = asset.metadata;
    const isTemplate = asset.type === 'prompt' && !!asset.metadata?.templateId;
    const typeColor = isTemplate ? '#ec4899' : (TYPE_COLORS[asset.type] || '#6b7280');
    const variationCount = meta?.variationIds?.length || 0;
    const unassigned = asset.placeLabel === 'No project';
    const projectIds = meta?.projectIds || [];
    const summary = summaries.get(asset.id);
    const fileSize = bytesOf(asset);
    const seen = measured.get(asset.id);
    const pxW = summary?.width || seen?.w;
    const pxH = summary?.height || seen?.h;
    const kind = summary?.kind || '';
    const model = summary?.model ? modelBadge(summary.model) : null;
    const hasFamily = withFamily.has(asset.id);
    const folder = parentFolder(asset.path || '');
    const folderReady = Boolean(folder && findNodeByPath(folder));
    const projectNames = [...new Set([
      ...projectIds.map((id) => allProjects.get(id) || projectCards.find((project) => project.id === id)?.name),
      !unassigned && asset.placeDetail && asset.placeDetail !== 'Not on a current project' ? asset.placeDetail : undefined,
    ].filter((name): name is string => Boolean(name)))];
    const chipLabel = unassigned
      ? 'No project'
      : asset.placeLabel === 'Canvas'
        ? 'Canvas'
        : (asset.placeDetail || asset.placeLabel);
    const placeButtonLabel = unassigned
      ? 'Not on a current project'
      : folderReady && folder
        ? folderTitle(folder)
        : (asset.placeDetail || asset.placeLabel);
    const extraProjects = projectNames.filter((name) => name !== placeButtonLabel);
    const isSelected = selected.has(asset.id);
    const menuTargets = isSelected && selected.size > 1
      ? visualAssets.filter((item) => selected.has(item.id))
      : [asset];

    return (
      <div
        key={asset.id}
        className={styles.assetCard}
        data-asset-id={asset.id}
        data-family-root={familyRoot === asset.id ? 'true' : undefined}
        data-selected={isSelected ? 'true' : undefined}
        onClick={(event) => toggleSelected(asset.id, index, event.shiftKey)}
      >
        <label className={styles.selectPlate} onClick={(event) => event.stopPropagation()}>
          <input
            type="checkbox"
            className={styles.selectBox}
            checked={isSelected}
            aria-label={`Select ${asset.name}`}
            onChange={(event) => toggleSelected(asset.id, index, event.nativeEvent instanceof MouseEvent && event.nativeEvent.shiftKey)}
          />
        </label>
        <div className={styles.assetThumbnail}>
          {asset.thumbnail ? (
            <img src={asset.thumbnail} alt={asset.name} loading="lazy"
              onLoad={(event) => { if (!summary?.width) noteSize(asset.id, event.currentTarget); }}
              onError={(event) => { event.currentTarget.dataset.broken = 'true'; }} />
          ) : (
            <div className={styles.assetPlaceholder}>
              {getIconForType(asset.type)}
            </div>
          )}

          {meta?.duration != null && meta.duration > 0 && (
            <span className={styles.durationBadge}>
              {formatDuration(meta.duration)}
            </span>
          )}

          <div className={styles.badgeRow}>
            {/* Type ▸ kind: the file kind reads as a child of its type, never as a lone tag. */}
            <span className={styles.typeKind} title={kind ? `${asset.type} file · ${kind}` : asset.type}>
              <span className={styles.typeBadge} style={{ background: typeColor }}>
                {isTemplate ? 'TEMPLATE' : asset.type.toUpperCase()}
              </span>
              {kind && !isTemplate && <span className={styles.kindSeg}>{kind}</span>}
            </span>
            <span
              className={styles.sourceChip}
              style={{
                borderColor: unassigned ? '#f59e0b' : `${typeColor}99`,
                color: unassigned ? '#f59e0b' : '#fff',
                background: 'rgba(0, 0, 0, 0.62)',
              }}
              title={chipLabel}
            >
              {chipLabel}
            </span>
          </div>

          <div className={styles.cornerTools}>
            <button
              type="button"
              className={styles.moreButton}
              data-family-button=""
              data-has-family={hasFamily ? 'true' : undefined}
              aria-label={`Family tree of ${asset.name}`}
              aria-pressed={familyRoot === asset.id}
              title={hasFamily ? 'Family tree: what it was made from and what was made from it' : 'Family tree (no recorded links)'}
              onClick={(event) => {
                event.stopPropagation();
                setFamilyRoot((current) => (current === asset.id ? null : asset.id));
              }}
            >
              <GitBranch size={13} />
            </button>
            <button
              type="button"
              className={styles.moreButton}
              data-asset-menu=""
              aria-label={`Actions for ${asset.name}`}
              aria-expanded={menuId === asset.id}
              onClick={(event) => {
                event.stopPropagation();
                setTransferOpen(false);
                setMenuId((current) => current === asset.id ? null : asset.id);
              }}
            >
              <MoreVertical size={14} />
            </button>
          </div>
          {menuId === asset.id && (
            <div className={styles.cardMenu} data-asset-menu="" role="menu">
              <button type="button" role="menuitem" onClick={(event) => { event.stopPropagation(); setMenuId(null); openFolder(asset); }}>
                <FolderOpen size={13} /> Open folder
              </button>
              <button type="button" role="menuitem" onClick={(event) => { event.stopPropagation(); setMenuId(null); setSelected(new Set(menuTargets.map((item) => item.id))); setTransferOpen(true); }}>
                <FolderInput size={13} /> Transfer{menuTargets.length > 1 ? ` ${menuTargets.length}` : ''}
              </button>
              <button type="button" role="menuitem" onClick={(event) => { event.stopPropagation(); copyAssets(menuTargets); }}>
                <Copy size={13} /> Copy{menuTargets.length > 1 ? ` ${menuTargets.length}` : ''}
              </button>
              <button type="button" role="menuitem" className={styles.menuDanger} onClick={(event) => { event.stopPropagation(); deleteAssets(menuTargets); }}>
                <Trash2 size={13} /> Delete{menuTargets.length > 1 ? ` ${menuTargets.length}` : ''}
              </button>
            </div>
          )}
        </div>

        <div className={styles.assetInfo}>
          <h3 className={styles.assetName} title={asset.name}>
            {asset.name}
          </h3>

          <div className={styles.assetMeta}>
            <span className={styles.sizeChip} data-asset-size=""
              title={pxW && pxH ? `${pxW} × ${pxH} px${fileSize > 0 ? ` · ${fileSize.toLocaleString()} bytes` : ''}` : 'Size not recorded'}>
              {pxW && pxH ? <>{pxW}&times;{pxH}<span className={styles.sizeUnit}>px</span></> : null}
              {pxW && pxH && fileSize > 0 ? <span className={styles.sizeSep} aria-hidden="true">·</span> : null}
              {fileSize > 0 ? formatFileSize(fileSize) : null}
              {!(pxW && pxH) && !(fileSize > 0) ? <span className={styles.sizeUnknown}>size —</span> : null}
            </span>
            {model && (
              <span className={styles.modelChip} title={`Generated by ${model.label} (${model.id}) · ${model.provider}`}
                style={{ ['--model-color' as string]: model.color }}>
                <span className={styles.modelDot} aria-hidden="true" />
                {model.label}
              </span>
            )}
            {summary?.editState === 'edited' && (
              <span className={styles.editedChip} title={`Modified after generation: ${summary.editedBy}`}>
                <PenLine size={9} /> Edited
              </span>
            )}
            {variationCount > 1 && (
              <span className={styles.metaChip}>{variationCount} versions</span>
            )}
            {isTemplate && (
              <>
                <span className={styles.metaChip} title="Template popularity"><Flame size={10} /> {meta?.templateUsageCount || 0}</span>
                <span className={styles.metaChip} title="Template downloads"><Download size={10} /> {meta?.templateDownloads || 0}</span>
              </>
            )}
          </div>

          <div className={styles.projectsRow}>
            <button
              type="button"
              className={styles.folderButton}
              title={folderReady && folder ? `Open ${folder}` : unassigned ? 'Open the files that are not on a project' : 'Open the project'}
              onClick={(event) => {
                event.stopPropagation();
                openFolder(asset);
              }}
            >
              <FolderOpen size={12} />
              <span>{placeButtonLabel}</span>
            </button>
          </div>
          {extraProjects.length > 0 && (
            <div className={styles.projectTags}>
              {extraProjects.map((name) => (
                <span key={name} className={styles.projectTag}>{name}</span>
              ))}
            </div>
          )}

          <div className={styles.assetFooter}>
            <span className={styles.timeAgo}>
              <Clock size={11} />
              {relativeTime(asset.modifiedAt)}
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={styles.container}>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPTED_EXTENSIONS}
        onChange={handleFilesSelected}
        style={{ display: 'none' }}
      />

      <WorkspacePathBar
        itemCount={filteredAssets.length}
        itemNoun="asset"
        onDiscovery={setPathDiscovery}
      />

      {importError && (
        <div className={styles.errorBanner}>
          <AlertTriangle size={14} />
          <span>{importError}</span>
          <button type="button" className={styles.bannerClose} onClick={() => setImportError(null)}>
            <X size={12} />
          </button>
        </div>
      )}

      {importSuccess && (
        <div className={styles.successBanner}>
          <span>{importSuccess}</span>
          <button type="button" className={styles.bannerClose} onClick={() => setImportSuccess(null)}>
            <X size={12} />
          </button>
        </div>
      )}

      {/* One row: type chips (with their kinds as children) · view toggle · Import. Sort lives in the chip row above. */}
      <div className={styles.filters} role="toolbar" aria-label="Asset type and view" data-size="sm">
        <div className={styles.typeChips} role="group" aria-label="Asset type">
          <button
            type="button"
            className={`${styles.filterButton} gn-chip`}
            aria-pressed={filterType === 'all'}
            onClick={() => { setFilterType('all'); setFilterKind(null); }}
          >
            All <span className={styles.filterCount}>{counts.all}</span>
          </button>
          {TYPE_FILTERS.filter((t) => counts[t.id as keyof typeof counts] > 0 || filterType === t.id).map((t) => (
            <button
              key={t.id}
              type="button"
              className={`${styles.filterButton} gn-chip`}
              aria-pressed={filterType === t.id}
              onClick={() => { setFilterType(t.id); setFilterKind(null); }}
            >
              {t.icon} {t.label} <span className={styles.filterCount}>{counts[t.id as keyof typeof counts]}</span>
            </button>
          ))}
          {activeKinds.length > 0 && (
            <div className={styles.kindChips} role="group" aria-label={`File kinds under ${filterType}`} data-kind-chips="">
              <span className={styles.kindBranch} aria-hidden="true">▸</span>
              <button
                type="button"
                className={`${styles.kindChip} gn-chip`}
                data-size="sm"
                aria-pressed={!filterKind}
                onClick={() => setFilterKind(null)}
              >
                Every kind
              </button>
              {activeKinds.map((k) => (
                <button
                  key={k.kind}
                  type="button"
                  className={`${styles.kindChip} gn-chip`}
                  data-size="sm"
                  aria-pressed={filterKind === k.kind}
                  onClick={() => setFilterKind((cur) => (cur === k.kind ? null : k.kind))}
                >
                  {k.kind} <span className={styles.filterCount}>{k.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={styles.filtersTrailing}>
          <div className={styles.viewSwitch} role="group" aria-label="Layout">
            <button
              type="button"
              className={`${styles.filterButton} gn-chip`}
              aria-pressed={groupByProject}
              onClick={() => setGroupByProject(true)}
              title="Group by project and folder path"
            >
              <Layers size={13} /> <span>By project</span>
            </button>
            <button
              type="button"
              className={`${styles.filterButton} gn-chip`}
              aria-pressed={!groupByProject}
              onClick={() => setGroupByProject(false)}
              title="One flat grid"
            >
              <LayoutGrid size={13} /> <span>Flat</span>
            </button>
          </div>

          <button
            type="button"
            className={`${styles.importToolbarBtn} gn-btn`}
            data-variant="primary"
            onClick={handleImportClick}
            disabled={importing}
          >
            {importing ? <Loader2 size={13} className={styles.spinner} /> : <Plus size={13} />}
            <span>{importing ? 'Importing…' : 'Import Asset'}</span>
          </button>
        </div>
      </div>

      <div className={styles.templateLeaderboard}>
        <div className={styles.templateLeaderboardHeader}>
          <strong>Template Library</strong>
          <span>{templatesLoading ? 'loading…' : `${templateMetrics.length} tracked`}</span>
        </div>
        {templateMetrics.length === 0 ? (
          <div className={styles.templateLeaderboardEmpty}>No template stats yet. Create templates from the editor.</div>
        ) : (
          <div className={styles.templateLeaderboardList}>
            {templateMetrics.map((tpl) => (
              <div key={tpl.id} className={styles.templateLeaderboardRow}>
                <div className={styles.templateLeaderboardMain}>
                  <span className={styles.templateLeaderboardName}>{tpl.name}</span>
                  <span className={styles.templateLeaderboardCategory}>{tpl.category}</span>
                </div>
                <div className={styles.templateLeaderboardStats}>
                  <span title="Popularity"><Flame size={11} /> {tpl.popularity}</span>
                  <span title="Downloads"><Download size={11} /> {tpl.downloads}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {groupByProject ? (
        <div className={styles.groupsList}>
          {groupedAssets.map((group) => {
            const isCollapsed = collapsedGroups.has(group.id);
            const singleSub = group.subpaths.length === 1 ? group.subpaths[0] : null;
            const headerPath = singleSub && singleSub.path !== group.canonicalPath
              ? singleSub.displayPath
              : group.displayPath;

            return (
              <section key={group.id} className={styles.groupSection} data-kind={group.kind} data-open={isCollapsed ? undefined : 'true'}>
                <div className={styles.groupHeader}>
                  <button
                    type="button"
                    className={styles.groupToggle}
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleGroupCollapsed(group.id)}
                  >
                    {/* One icon carries the state: open folder = unfolded, closed folder = folded. */}
                    <span className={styles.groupIcon} aria-hidden="true">
                      {isCollapsed ? <Folder size={16} /> : <FolderOpen size={16} />}
                    </span>
                    <span className={styles.groupTitle}>{group.title}</span>
                    <code className={styles.groupPath} title={headerPath}>{headerPath}</code>
                    <span className={styles.groupCount}>
                      {group.assets.length} {group.assets.length === 1 ? 'asset' : 'assets'}
                    </span>
                  </button>
                  {group.projectId && (
                    <button
                      type="button"
                      className={styles.groupOpenProject}
                      onClick={() => void router.push(`/project/${group.projectId}`)}
                      title={`Open project ${group.title}`}
                    >
                      <ExternalLink size={12} />
                      <span>Open</span>
                    </button>
                  )}
                </div>

                {!isCollapsed && (
                  group.subpaths.length > 1 ? (
                    <div className={styles.subpathList}>
                      {group.subpaths.map((sub) => (
                        <div key={sub.path} className={styles.subpathBlock}>
                          <div className={styles.subpathHeader}>
                            <Folder size={12} />
                            <span className={styles.subpathLabel}>{sub.label}</span>
                            <code className={styles.subpathPath}>{sub.displayPath}</code>
                            <span className={styles.subpathCount}>{sub.assets.length}</span>
                          </div>
                          <div className={styles.grid}>
                            {sub.assets.map((asset) => renderAssetCard(asset))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className={styles.grid}>
                      {group.assets.map((asset) => renderAssetCard(asset))}
                    </div>
                  )
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className={styles.grid}>
          <button
            type="button"
            className={styles.importCard}
            onClick={handleImportClick}
            disabled={importing}
          >
            {importing ? <Loader2 size={28} className={styles.spinner} /> : <Plus size={28} />}
            <span>{importing ? 'Importing...' : 'Import Asset'}</span>
            <span className={styles.importHint}>Images, Videos, Audio, Text</span>
          </button>
          {filteredAssets.map((asset) => renderAssetCard(asset))}
        </div>
      )}

      {selected.size > 0 && (
        <div className={styles.selectionBar} data-transfer="">
          <span className={styles.selectionCount}>{selected.size} selected</span>
          <button type="button" onClick={() => setTransferOpen((open) => !open)}>
            <FolderInput size={13} /> Transfer
          </button>
          <button type="button" onClick={() => copyAssets(visualAssets.filter((asset) => selected.has(asset.id)))}>
            <Copy size={13} /> Copy
          </button>
          <button type="button" className={styles.menuDanger} onClick={() => deleteAssets(visualAssets.filter((asset) => selected.has(asset.id)))}>
            <Trash2 size={13} /> Delete
          </button>
          <button type="button" onClick={() => { setSelected(new Set()); setTransferOpen(false); }}>
            Clear
          </button>
          {transferOpen && (
            <div className={styles.transferMenu} data-transfer="" role="menu">
              {folders.length === 0 && <div className={styles.transferEmpty}>No folders yet</div>}
              {folders.map((folder) => (
                <button
                  key={folder.path}
                  type="button"
                  role="menuitem"
                  onClick={() => transferAssets(visualAssets.filter((asset) => selected.has(asset.id)), folder.path)}
                >
                  {folder.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {familyRootAsset && family && (
        <FamilyPanel
          root={familyRootAsset}
          tree={family}
          assetsById={assetsById}
          visibleIds={visibleIds}
          loading={factsLoading}
          onJump={jumpToAsset}
          onClose={closeFamily}
        />
      )}

      {filteredAssets.length === 0 && !importing && (
        <div className={styles.empty}>
          <HardDrive size={40} strokeWidth={1} />
          <p>{isCustomPath ? 'No assets in this path' : 'No assets yet'}</p>
          <span className={styles.emptyHint}>
            {isCustomPath
              ? `No assets match ${normalizePathInput(globalPath)}. Return to /projects/ or import new assets.`
              : <>Click <strong>Import Asset</strong> to add images, videos, audio, or text files.</>}
          </span>
          <div className={styles.emptyActions}>
            <button type="button" className={styles.importToolbarBtn} onClick={handleImportClick}>
              <Plus size={14} /> Import Asset
            </button>
            {isCustomPath && (
              <button
                type="button"
                className={styles.filterButton}
                onClick={() => useDashboardStore.getState().resetGlobalPath()}
              >
                Return to /projects/
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
