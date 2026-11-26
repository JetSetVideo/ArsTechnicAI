/**
 * ProjectsGrid Component
 * 
 * Grid display of user projects with thumbnails, search, and filters.
 */

import { useState, useEffect, useMemo, useCallback, useDeferredValue, useRef } from 'react';
import { useToastStore } from '../../stores/toastStore';
import { SkeletonProjectCard, EmptyState } from '../ui';
import { 
  Plus, 
  Star, 
  StarOff, 
  MoreVertical, 
  Trash2, 
  Copy, 
  FolderOpen,
  Info,
  Layers,
  ArrowUpDown,
  Cloud,
  HardDrive,
  RefreshCcw,
  Edit,
  Image,
  FileText,
  Film,
  Music,
  File,
  ChevronDown,
  Check,
  GripVertical,
  GitBranch,
  X,
  KeyRound,
} from 'lucide-react';
import { useSession } from 'next-auth/react';
import { useProjectsStore } from '../../stores';
import { useUserStore } from '../../stores/userStore';
import { useFileStore } from '../../stores/fileStore';
import { useDashboardStore } from '../../stores/dashboardStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { SettingsModal } from '../layout/SettingsModal';
import { slugifyProjectName } from '../../utils/project';
import { displayCover, entriesForProject } from '@/lib/pipeline/canvasPictures';
import { useCanvasPictures } from '@/hooks/useCanvasPictures';
import { WORKSPACE_ROOT_PATHS } from '../../constants/workspace';
import styles from './ProjectsGrid.module.css';
import type { Asset, FileNode } from '../../types';
import { formatBytes } from '../../lib/pipeline/ingest';

type FilterPlatform = 'tiktok' | 'instagram' | 'youtube' | 'twitter';
type FilterSource = 'ai-generated' | 'imported' | 'remixed' | 'manual';
type FilterSort = 'recent' | 'alpha' | 'size' | 'published';
interface ExternalFilters {
  platform: FilterPlatform | null;
  source: FilterSource | null;
  sortBy: FilterSort;
}

interface ProjectsGridProps {
  onOpenProject: (projectId: string) => void;
  searchQuery?: string;
  externalFilters?: ExternalFilters;
  triggerNew?: number;
}

const byteCache = new Map<string, number>();

function assetFileUrl(asset: Pick<Asset, 'name' | 'thumbnail'>): string | null {
  if (asset.thumbnail?.startsWith('/')) return asset.thumbnail.split('?')[0];
  if (asset.name) return `/generated/${asset.name}`;
  return null;
}

function storedBytes(asset: Pick<Asset, 'size' | 'metadata'>): number | null {
  const amount = asset.size ?? asset.metadata?.fileSize;
  return amount && amount > 0 ? amount : null;
}

function bytesOf(asset: Pick<Asset, 'name' | 'thumbnail' | 'size' | 'metadata'>): number {
  const stored = storedBytes(asset);
  if (stored) return stored;
  const url = assetFileUrl(asset);
  return url ? byteCache.get(url) ?? 0 : 0;
}

/** Fill in file sizes the library never stored, using the file the card already shows. */
function useMeasuredBytes(assets: Asset[]) {
  const key = assets.map((asset) => `${asset.id}:${storedBytes(asset) ?? ''}`).join('|');
  const [, setVersion] = useState(0);
  useEffect(() => {
    let cancel = false;
    const pending = assets.filter((asset) => {
      const url = assetFileUrl(asset);
      return storedBytes(asset) == null && url != null && !byteCache.has(url);
    });
    if (pending.length === 0) return;
    void Promise.all(pending.map(async (asset) => {
      const url = assetFileUrl(asset);
      if (!url || byteCache.has(url)) return;
      try {
        const response = await fetch(url, { method: 'HEAD' });
        const length = Number(response.headers.get('content-length'));
        if (length > 0) byteCache.set(url, length);
      } catch { /* size stays unknown */ }
    })).then(() => { if (!cancel) setVersion((version) => version + 1); });
    return () => { cancel = true; };
    // `key` already names the asset set; `assets` is the matching snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return bytesOf;
}

type FormatTone = 'image' | 'video' | 'audio' | 'text' | 'folder';

const INTERNAL_TAGS = new Set(['blueprint', 'image', 'video', 'audio', 'full-pipeline', '3d', 'social']);

// ── Create / Edit Project option tables (designer lane, D1) ─────────────────
// Every group says its rule in its legend: "Pick any" (aria-pressed toggles) or
// "Pick one" (radiogroup). Format and Frame are multi-select; the FIRST choice
// is the "main" one that older readers see as `type` / `aspectRatio`.

/** `aspect` = the frame a format suggests (ghost chip) while no frame is chosen. `timed` = has a runtime. */
const FORMAT_OPTIONS: { id: string; label: string; tone: FormatTone; type: string; aspect: string; timed: boolean }[] = [
  { id: 'still', label: 'Still', tone: 'image', type: 'generic', aspect: '16:9', timed: false },
  { id: 'reel', label: 'Reel', tone: 'video', type: 'short', aspect: '9:16', timed: true },
  { id: 'movie', label: 'Movie', tone: 'video', type: 'feature', aspect: '2.35:1', timed: true },
  { id: 'video', label: 'Video', tone: 'video', type: 'video', aspect: '16:9', timed: true },
  { id: 'script', label: 'Script', tone: 'text', type: 'script', aspect: '16:9', timed: false },
  { id: 'comic', label: 'Comic', tone: 'image', type: 'comic', aspect: '4:3', timed: false },
  { id: 'storyboard', label: 'Storyboard', tone: 'image', type: 'storyboard', aspect: '16:9', timed: true },
  { id: 'audio', label: 'Audio', tone: 'audio', type: 'audio', aspect: '16:9', timed: true },
];

const ASPECT_OPTIONS = ['16:9', '9:16', '1:1', '4:5', '2.35:1', '4:3'];
/** Print / scroll pages for comics. Stored in `aspectRatios` next to screen frames. */
const PAGE_SIZE_OPTIONS: { id: string; label: string; ratio: number; hint: string }[] = [
  { id: 'A4', label: 'A4', ratio: 210 / 297, hint: '210 × 297 mm' },
  { id: 'US Letter', label: 'US Letter', ratio: 8.5 / 11, hint: '8.5 × 11 in' },
  { id: 'US comic', label: 'US comic', ratio: 6.625 / 10.25, hint: '6.625 × 10.25 in' },
  { id: 'BD album', label: 'BD album', ratio: 240 / 320, hint: '24 × 32 cm (Franco-Belgian album)' },
  { id: 'Webtoon', label: 'Webtoon vertical', ratio: 9 / 20, hint: '800 px wide, endless scroll' },
];
const PAGE_SIZE_IDS = new Set(PAGE_SIZE_OPTIONS.map((option) => option.id));

const PLATFORM_OPTIONS: { id: string; label: string; tone: FormatTone; frames: string[] }[] = [
  { id: 'instagram', label: 'Instagram', tone: 'image', frames: ['9:16', '1:1', '4:5'] },
  { id: 'tiktok', label: 'TikTok', tone: 'video', frames: ['9:16'] },
  { id: 'youtube', label: 'YouTube', tone: 'video', frames: ['16:9', '9:16'] },
  { id: 'twitter', label: 'X (Twitter)', tone: 'text', frames: ['16:9', '1:1'] },
  { id: 'facebook', label: 'Facebook', tone: 'text', frames: ['16:9', '1:1', '9:16', '4:5'] },
  { id: 'linkedin', label: 'LinkedIn', tone: 'text', frames: ['16:9', '1:1', '4:5'] },
];
const LOCATION_OPTIONS = ['Studio', 'Interior', 'Exterior', 'City', 'Nature', 'Stage', 'Home'];
/** Film looks — how the camera sees it. */
const STYLE_OPTIONS = ['Noir', 'Documentary', 'Anime', 'Realistic', 'Painterly', 'Minimal'];
/** Drawing styles — how the hand draws it (artist, Q-artist-6). Stored in `style` with the film looks. */
const DRAWING_STYLE_OPTIONS = ['Ligne claire', 'Ink & wash', 'Halftone', 'Flat colour', 'Painted'];
const GENRE_OPTIONS = ['Sci-Fi', 'Drama', 'Comedy', 'Thriller', 'Horror', 'Romance', 'War', 'History'];
/** Stored values stay the legacy strings; the chip shows time code (Q-director-19). */
const LENGTH_OPTIONS = ['15s', '30s', '60s', '3 min', '10 min', '90 min'];
const LENGTH_TIMECODE: Record<string, string> = {
  '15s': '0:15', '30s': '0:30', '60s': '1:00', '3 min': '3:00', '10 min': '10:00', '90 min': '1:30:00',
};
const PAGE_COUNT_OPTIONS = ['1 page', '4 pages', '8 pages', '24 pages', '48 pages'];
/** How the project starts. Stored as `source:<id>` tags until a `sources[]` field exists (Requests @PARENT). */
const SOURCE_OPTIONS: { id: string; label: string }[] = [
  { id: 'empty', label: 'Start empty' },
  { id: 'import', label: 'Import files' },
  { id: 'script', label: 'Write a script' },
  { id: 'draw', label: 'Draw' },
  { id: 'prompt', label: 'Prompt a model' },
];
const SOURCE_TAG = 'source:';
/** Category names behind the design codes (docs/swarm/DESIGN_CODES.md). */
const CATEGORY_NAMES: Record<string, string> = {
  create: 'Create', sources: 'Sources & world', write: 'Write', generate: 'Generate', edit: 'Edit & draw',
  sequence: 'Sequence & montage', sound: 'Sound', publish: 'Publish & deliver', library: 'Library & organise', system: 'System',
};

function splitList(value?: string): string[] {
  return (value || '').split(',').map((part) => part.trim()).filter(Boolean);
}

function toggleValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/** Options first, then any stored value the table does not know (kept, shown on). */
function withExtras(options: string[], chosen: string[]): string[] {
  return [...options, ...chosen.filter((value) => !options.includes(value))];
}

function formatIdOf(type?: string, aspect?: string): string {
  if (type === 'feature') return 'movie';
  if (type === 'short' || aspect === '9:16') return 'reel';
  if (type === 'video') return 'video';
  if (type === 'script') return 'script';
  if (type === 'comic') return 'comic';
  if (type === 'storyboard') return 'storyboard';
  if (type === 'audio') return 'audio';
  return 'still';
}

/** Lazy migration: projects saved before multi-select carry only `type` / `aspectRatio`. */
function formatsOf(project: { formats?: string[]; type?: string; aspectRatio?: string }): string[] {
  if (project.formats) return project.formats;
  if (!project.type && !project.aspectRatio) return [];
  // Exact `type` match first so Edit → Save never rewrites a legacy type (storyboard + 9:16 stays storyboard).
  const exact = FORMAT_OPTIONS.find((option) => option.type === project.type);
  return [exact?.id ?? formatIdOf(project.type, project.aspectRatio)];
}

function aspectsOf(project: { aspectRatios?: string[]; aspectRatio?: string }): string[] {
  if (project.aspectRatios) return project.aspectRatios;
  return project.aspectRatio ? [project.aspectRatio] : [];
}

/** `length` holds "runtime · pages" (either part optional). */
function splitLength(value?: string): { runtime: string; pages: string } {
  const parts = (value || '').split(' · ').map((part) => part.trim()).filter(Boolean);
  const pages = parts.find((part) => /\bpages?$/.test(part)) ?? '';
  const runtime = parts.find((part) => part !== pages) ?? '';
  return { runtime, pages };
}

function ratioOf(frame: string): number {
  const page = PAGE_SIZE_OPTIONS.find((option) => option.id === frame);
  if (page) return page.ratio;
  const [w, h] = frame.split(':').map(Number);
  return w > 0 && h > 0 ? w / h : 16 / 9;
}

function hardwareLabel(device: { platform?: string; hardwareConcurrency?: number; deviceMemory?: number | null } | null): string {
  if (!device) return 'This computer';
  const cores = device.hardwareConcurrency ? `${device.hardwareConcurrency} cores` : null;
  const memory = device.deviceMemory ? `${device.deviceMemory} GB` : null;
  return [device.platform || 'This computer', cores, memory].filter(Boolean).join(' · ');
}

function formatChips(
  project: { type?: string; aspectRatio?: string; formats?: string[]; aspectRatios?: string[]; tags: string[]; style?: string; genre?: string; length?: string; platforms?: string[]; locations?: string[] },
  assets: Asset[],
): { id: string; label: string; tone: FormatTone }[] {
  const type = project.type;
  const aspect = project.aspectRatio;
  const tags = project.tags;
  const onlyImages = assets.length > 0 && assets.every((asset) => asset.type === 'image');
  const chips: { id: string; label: string; tone: FormatTone }[] = [];

  if (project.formats) {
    // Multi-select record: one chip per stored format and frame, in click order.
    for (const id of project.formats) {
      const known = FORMAT_OPTIONS.find((option) => option.id === id);
      chips.push({ id: `format-${id}`, label: known?.label ?? id, tone: known?.tone ?? 'text' });
    }
    for (const frame of aspectsOf(project)) chips.push({ id: `aspect-${frame}`, label: frame, tone: chips[0]?.tone ?? 'text' });
  } else {
    if (type === 'feature' || (type === 'video' && (aspect === '2.35:1' || aspect === '16:9'))) {
      chips.push({ id: 'movie', label: 'Movie', tone: 'video' });
    } else if (type === 'short' || aspect === '9:16' || tags.includes('social')) {
      chips.push({ id: 'reel', label: 'Reel', tone: 'video' });
    } else if (type === 'video' || tags.includes('video')) {
      chips.push({ id: 'video', label: 'Video', tone: 'video' });
    } else if (type === 'audio' || tags.includes('audio')) {
      chips.push({ id: 'audio', label: 'Audio', tone: 'audio' });
    } else if (type === 'script') {
      chips.push({ id: 'script', label: 'Script', tone: 'text' });
    } else if (type === 'comic') {
      chips.push({ id: 'comic', label: 'Comic', tone: 'image' });
    } else if (type === 'storyboard') {
      chips.push({ id: 'storyboard', label: 'Storyboard', tone: 'image' });
    } else if (tags.includes('3d')) {
      chips.push({ id: '3d', label: '3D', tone: 'folder' });
    } else if (type === 'generic' || tags.includes('image') || tags.includes('full-pipeline') || onlyImages) {
      chips.push({ id: 'still', label: 'Still', tone: 'image' });
    }
    if (aspect) chips.push({ id: 'aspect', label: aspect, tone: chips[0]?.tone ?? 'text' });
  }

  for (const platform of project.platforms ?? []) {
    const known = PLATFORM_OPTIONS.find((option) => option.id === platform);
    chips.push({ id: `platform-${platform}`, label: known?.label ?? platform, tone: known?.tone ?? 'video' });
  }
  for (const location of project.locations ?? []) {
    chips.push({ id: `location-${location}`, label: location, tone: 'folder' });
  }
  for (const style of splitList(project.style)) chips.push({ id: `style-${style}`, label: style, tone: 'text' });
  for (const genre of splitList(project.genre)) chips.push({ id: `genre-${genre}`, label: genre, tone: 'text' });
  if (project.length) chips.push({ id: 'length', label: project.length, tone: 'text' });
  for (const tag of tags) {
    if (INTERNAL_TAGS.has(tag)) continue;
    if (tag.startsWith(SOURCE_TAG)) {
      const source = SOURCE_OPTIONS.find((option) => option.id === tag.slice(SOURCE_TAG.length));
      chips.push({ id: `tag-${tag}`, label: source?.label ?? tag, tone: 'folder' });
      continue;
    }
    chips.push({ id: `tag-${tag}`, label: tag, tone: 'folder' });
  }
  return chips;
}

const findNodeByPath = (nodes: FileNode[], targetPath: string): FileNode | null => {
  for (const node of nodes) {
    if (node.path === targetPath) return node;
    if (node.children) {
      const found = findNodeByPath(node.children, targetPath);
      if (found) return found;
    }
  }
  return null;
};

export function ProjectsGrid({ onOpenProject, searchQuery = '', externalFilters, triggerNew }: ProjectsGridProps) {
  const { data: session } = useSession();
  const isAuthenticated = !!session?.user;
  const deviceInfo = useUserStore((s) => s.deviceInfo);
  const refreshDeviceInfo = useUserStore((s) => s.refreshDeviceInfo);
  const creatorHandle = (session?.user?.name || session?.user?.email?.split('@')[0] || 'local').replace(/^@/, '');

  useEffect(() => { refreshDeviceInfo(); }, [refreshDeviceInfo]);

  const { 
    getSortedProjects, 
    addProject, 
    updateProject,
    toggleFavorite, 
    deleteProject, 
    duplicateProject,
    getAllTags,
    getNextDefaultName,
    filterTags,
    setFilterTags,
    showFavoritesOnly,
    toggleShowFavoritesOnly,
    sortBy,
    sortOrder,
    setSortBy,
    setSortOrder,
    deduplicateProjects,
  } = useProjectsStore();

  const toast = useToastStore();
  const [isLoadingProjects, setIsLoadingProjects] = useState(true);
  const pendingDeleteRef = useRef<string | null>(null);

  // Sync externalFilters.sortBy → projectsStore sort state
  useEffect(() => {
    if (!externalFilters) return;
    switch (externalFilters.sortBy) {
      case 'recent':   setSortBy('modifiedAt'); setSortOrder('desc'); break;
      case 'alpha':    setSortBy('name');       setSortOrder('asc');  break;
      case 'size':     setSortBy('modifiedAt'); setSortOrder('desc'); break; // best proxy for asset count
      case 'published': setSortBy('createdAt'); setSortOrder('desc'); break;
    }
  }, [externalFilters?.sortBy, setSortBy, setSortOrder]);

  // Mark projects as loaded after first hydration tick
  useEffect(() => {
    const id = setTimeout(() => setIsLoadingProjects(false), 600);
    return () => clearTimeout(id);
  }, []);

  // Open create modal when parent triggers it. Always a fresh draft: the top-bar
  // New Project used to reopen the last draft or even the last Edit (frontend-8).
  useEffect(() => {
    if (triggerNew && triggerNew > 0) handleNewProject();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerNew]);

  const rootNodes = useFileStore((s) => s.rootNodes);
  const assets = useFileStore((s) => s.assets);

  // Sync editor projects into projectsStore on mount/update
  const currentProject = useUserStore((s) => s.currentProject);
  const recentProjects = useUserStore((s) => s.recentProjects);

  useEffect(() => {
    const ensureProject = (id: string, name: string, modifiedAt?: number, createdAt?: number) => {
      const existing = useProjectsStore.getState().getProject(id);
      if (!existing) {
        useProjectsStore.setState((state) => ({
          projects: [
            {
              id,
              name,
              createdAt: createdAt ?? Date.now(),
              modifiedAt: modifiedAt ?? Date.now(),
              assetCount: 0,
              tags: [],
              isFavorite: false,
            },
            ...state.projects.filter((p) => p.id !== id),
          ],
        }));
      } else if (existing.name !== name) {
        useProjectsStore.getState().updateProject(id, { name });
      }
    };

    if (currentProject?.id) {
      ensureProject(
        currentProject.id,
        currentProject.name,
        currentProject.modifiedAt,
        currentProject.createdAt
      );
    }
    recentProjects.forEach((p) => ensureProject(p.id, p.name, p.modifiedAt, p.createdAt));
  }, [currentProject, recentProjects]);

  // Sync project cards with real project folders. Counts follow each project's
  // own generated folder, so a sibling project cannot inherit another's files.
  useEffect(() => {
    useProjectsStore.setState((state) => {
      const projectsRoot = findNodeByPath(rootNodes, WORKSPACE_ROOT_PATHS.projects);
      const projectFolders = (projectsRoot?.children || []).filter((n) => n.type === 'folder');
      const nextProjects = state.projects.map((project) => ({ ...project }));
      let changed = false;
      const now = Date.now();

      for (const projectFolder of projectFolders) {
        const projectSlug = projectFolder.path.split('/').pop() || '';
        const generatedPrefix = `${projectFolder.path}/generated/`;
        const folderAssets = Array.from(assets.values()).filter(
          (asset) => asset.path.startsWith(generatedPrefix)
        );
        const latestImage = folderAssets
          .filter((asset) => asset.type === 'image' && asset.thumbnail)
          .sort((a, b) => b.modifiedAt - a.modifiedAt)[0];

        const existing = nextProjects.find((p) => slugifyProjectName(p.name) === projectSlug);
        if (existing) {
          if (!existing.thumbnail && latestImage?.thumbnail) {
            existing.thumbnail = latestImage.thumbnail;
            changed = true;
          }
          continue;
        }

        changed = true;
        nextProjects.unshift({
          id: `proj-${projectSlug}`,
          name: projectFolder.name,
          createdAt: now,
          modifiedAt: folderAssets.length > 0 ? Math.max(...folderAssets.map((a) => a.modifiedAt)) : now,
          assetCount: folderAssets.length,
          tags: [],
          isFavorite: false,
          thumbnail: latestImage?.thumbnail,
        });
      }

      for (const project of nextProjects) {
        const prefix = `${WORKSPACE_ROOT_PATHS.projects}/${slugifyProjectName(project.name)}/generated/`;
        const count = Array.from(assets.values()).filter((asset) => asset.path.startsWith(prefix)).length;
        if (project.assetCount !== count) {
          project.assetCount = count;
          changed = true;
        }
      }

      if (!changed) return state;
      return { projects: nextProjects };
    });
  }, [rootNodes, assets]);

  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingProject, setEditingProject] = useState<string | null>(null);
  const [newProjectName, setNewProjectName] = useState('');
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [draftStyles, setDraftStyles] = useState<string[]>([]);
  const [draftGenres, setDraftGenres] = useState<string[]>([]);
  const [draftPlatforms, setDraftPlatforms] = useState<string[]>([]);
  const [draftLocations, setDraftLocations] = useState<string[]>([]);
  const [draftThumbnail, setDraftThumbnail] = useState<string | undefined>(undefined);
  const [newProjectLength, setNewProjectLength] = useState('');
  const [newProjectCharacters, setNewProjectCharacters] = useState('');
  const [draftFormats, setDraftFormats] = useState<string[]>([]);
  const [draftAspects, setDraftAspects] = useState<string[]>([]);
  const [draftLogline, setDraftLogline] = useState('');
  const [draftPages, setDraftPages] = useState('');
  const [draftDrawingStyles, setDraftDrawingStyles] = useState<string[]>([]);
  const [draftSources, setDraftSources] = useState<string[]>([]);
  const [openSections, setOpenSections] = useState<string[]>([]);
  const [backdropNote, setBackdropNote] = useState(false);
  const [modelSettingsOpen, setModelSettingsOpen] = useState(false);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const baselineRef = useRef('');
  const aiProvider = useSettingsStore((s) => s.settings.aiProvider);
  const [minimumAssets, setMinimumAssets] = useState<number>(0);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<{
    state: 'checking' | 'synced' | 'unauthenticated' | 'offline';
    detail: string;
  }>({
    state: 'checking',
    detail: 'Checking backend sync status...',
  });
  const libraryAssets = useMemo(
    () => Array.from(assets.values()).filter((asset) => asset.path.startsWith(`${WORKSPACE_ROOT_PATHS.library}/`)),
    [assets]
  );
  const latestLibraryUpdateAt = useMemo(
    () => (libraryAssets.length > 0 ? Math.max(...libraryAssets.map((asset) => asset.modifiedAt)) : null),
    [libraryAssets]
  );

  const refreshCloudSyncStatus = useCallback(async () => {
    if (typeof window === 'undefined') return;

    if (!isAuthenticated) {
      setCloudSyncStatus({
        state: 'unauthenticated',
        detail: 'Local only. Sign in to enable cloud sync.',
      });
      return;
    }

    let syncMeta: {
      lastWorkspaceSyncAt?: number;
      lastAssetSyncAt?: number;
      lastSyncError?: string;
    } = {};
    try {
      const syncMetaRaw = localStorage.getItem('ars-technicai-cloud-sync-meta');
      syncMeta = syncMetaRaw ? (JSON.parse(syncMetaRaw) as typeof syncMeta) : {};
    } catch {
      syncMeta = {};
    }

    try {
      const response = await fetch('/api/projects?limit=1');
      if (!response.ok) {
        setCloudSyncStatus({
          state: 'offline',
          detail: syncMeta.lastSyncError || `Backend check failed (${response.status})`,
        });
        return;
      }
      const lastSyncAt = Math.max(syncMeta.lastWorkspaceSyncAt || 0, syncMeta.lastAssetSyncAt || 0);
      setCloudSyncStatus({
        state: 'synced',
        detail: lastSyncAt > 0
          ? `Connected. Last sync ${new Date(lastSyncAt).toLocaleString()}.`
          : 'Connected. Waiting for first sync.',
      });
    } catch {
      setCloudSyncStatus({
        state: 'offline',
        detail: syncMeta.lastSyncError || 'Cannot reach backend API.',
      });
    }
  }, [isAuthenticated]);

  useEffect(() => {
    deduplicateProjects();
  }, [deduplicateProjects, currentProject?.id, recentProjects.length]);

  useEffect(() => {
    void refreshCloudSyncStatus();
  }, [libraryAssets.length, refreshCloudSyncStatus]);
  
  const projectScope = useDashboardStore((s) => s.filters.projectScope);
  const sortedProjects = getSortedProjects();
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const projects = useMemo(() => {
    const query = deferredSearchQuery.trim();
    let scoped = sortedProjects;
    if (projectScope !== 'all' && projectScope !== 'library') {
      scoped = scoped.filter((project) => project.id === projectScope);
    }
    const filteredBySearch = !query
      ? scoped
      : scoped.filter((project) => {
          try {
            const regex = new RegExp(query, 'i');
            return (
              regex.test(project.name) ||
              project.tags.some((tag) => regex.test(tag)) ||
              regex.test(project.description || '')
            );
          } catch (e) {
            // Fallback to simple string match if regex is invalid
            const lowerQuery = query.toLowerCase();
            return (
              project.name.toLowerCase().includes(lowerQuery) ||
              project.tags.some((tag) => tag.toLowerCase().includes(lowerQuery)) ||
              (project.description || '').toLowerCase().includes(lowerQuery)
            );
          }
        });
    let filtered = filteredBySearch.filter((project) =>
      project.assetCount >= minimumAssets
    );

    // Apply external platform filter (maps to project.type)
    if (externalFilters?.platform) {
      filtered = filtered.filter((p) => (p.platforms ?? []).includes(externalFilters.platform!));
    }

    // Apply external source filter (project has at least one asset with matching source)
    if (externalFilters?.source) {
      const sourceKey = externalFilters.source === 'ai-generated' ? 'generated' : externalFilters.source;
      filtered = filtered.filter((p) => {
        const slug = slugifyProjectName(p.name);
        const prefix = `/projects/${slug}/generated/`;
        return Array.from(assets.values()).some(
          (a) => a.path.startsWith(prefix) && (a.metadata?.source ?? 'imported') === sourceKey
        );
      });
    }

    return filtered;
  }, [sortedProjects, deferredSearchQuery, minimumAssets, projectScope, externalFilters?.platform, externalFilters?.source, assets]);
  const allTags = getAllTags();

  const resetDraft = () => {
    setNewProjectName('');
    setDraftTags([]);
    setTagDraft('');
    setDraftStyles([]);
    setDraftGenres([]);
    setDraftPlatforms([]);
    setDraftLocations([]);
    setDraftThumbnail(undefined);
    setNewProjectLength('');
    setNewProjectCharacters('');
    setDraftFormats([]);
    setDraftAspects([]);
    setDraftLogline('');
    setDraftPages('');
    setDraftDrawingStyles([]);
    setDraftSources([]);
    setOpenSections([]);
    setBackdropNote(false);
  };

  const handleNewProject = () => {
    setEditingProject(null);
    resetDraft();
    setShowCreateModal(true);
  };

  const handleEditProject = (project: { id: string; name: string; description?: string; tags: string[]; length?: string; style?: string; genre?: string; characters?: string; type?: string; aspectRatio?: string; formats?: string[]; aspectRatios?: string[]; platforms?: string[]; locations?: string[]; thumbnail?: string }) => {
    resetDraft();
    setEditingProject(project.id);
    setNewProjectName(project.name);
    setDraftLogline(project.description || '');
    setDraftTags(project.tags.filter((tag) => !INTERNAL_TAGS.has(tag) && !tag.startsWith(SOURCE_TAG)));
    setDraftSources(project.tags.filter((tag) => tag.startsWith(SOURCE_TAG)).map((tag) => tag.slice(SOURCE_TAG.length)));
    const styleList = splitList(project.style);
    setDraftStyles(styleList.filter((style) => !DRAWING_STYLE_OPTIONS.includes(style)));
    setDraftDrawingStyles(styleList.filter((style) => DRAWING_STYLE_OPTIONS.includes(style)));
    setDraftGenres(splitList(project.genre));
    setDraftPlatforms(project.platforms ?? []);
    setDraftLocations(project.locations ?? []);
    setDraftThumbnail(project.thumbnail);
    const { runtime, pages } = splitLength(project.length);
    setNewProjectLength(runtime);
    setDraftPages(pages);
    setNewProjectCharacters(project.characters || '');
    setDraftFormats(formatsOf(project));
    setDraftAspects(aspectsOf(project));
    // Sections that already hold answers open, so nothing saved is hidden.
    setOpenSections([
      project.tags.some((tag) => tag.startsWith(SOURCE_TAG)) ? 'sources' : '',
      project.style || project.genre || project.characters || project.locations?.length ? 'direction' : '',
      project.platforms?.length ? 'distribution' : '',
      project.tags.some((tag) => !INTERNAL_TAGS.has(tag) && !tag.startsWith(SOURCE_TAG)) ? 'tags' : '',
    ].filter(Boolean));
    setMenuOpen(null);
    setInfoOpen(null);
    setShowCreateModal(true);
  };

  /** Frames suggested by the chosen formats while no frame is chosen (ghost chips). */
  const suggestedAspects = draftAspects.length > 0
    ? []
    : Array.from(new Set(draftFormats.map((id) => FORMAT_OPTIONS.find((option) => option.id === id)?.aspect).filter((aspect): aspect is string => !!aspect)));

  const draftSnapshot = JSON.stringify([
    newProjectName, draftLogline, draftTags, tagDraft, draftStyles, draftDrawingStyles, draftGenres, draftPlatforms,
    draftLocations, draftThumbnail, newProjectLength, draftPages, newProjectCharacters, draftFormats, draftAspects, draftSources,
  ]);
  const isDirty = showCreateModal && baselineRef.current !== '' && baselineRef.current !== draftSnapshot;

  const closeModal = () => {
    setShowCreateModal(false);
    setEditingProject(null);
    setModelSettingsOpen(false);
    resetDraft();
  };

  // Dialog contract: remember the opener, start in the name field, give focus back on close.
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (showCreateModal) {
      wasOpenRef.current = true;
      baselineRef.current = draftSnapshot;
      const active = document.activeElement;
      openerRef.current = active instanceof HTMLElement && !modalRef.current?.contains(active) ? active : null;
      const frame = requestAnimationFrame(() => nameInputRef.current?.focus());
      return () => cancelAnimationFrame(frame);
    }
    baselineRef.current = '';
    if (!wasOpenRef.current) return undefined;
    wasOpenRef.current = false;
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener && opener.isConnected) opener.focus();
    else (document.querySelector('[data-new-project-trigger], [aria-label^="Open project"]') as HTMLElement | null)?.focus();
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showCreateModal]);

  const handleModalKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeModal();
      return;
    }
    if (event.key !== 'Tab' || !modalRef.current) return;
    const focusables = Array.from(
      modalRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !modalRef.current.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !modalRef.current.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  };

  const handleSaveProject = () => {
    const trimmedName = newProjectName.trim();
    const pendingTag = tagDraft.trim();
    const otherTags = pendingTag && !draftTags.includes(pendingTag) ? [...draftTags, pendingTag] : draftTags;
    const tags = [...otherTags, ...draftSources.map((source) => `${SOURCE_TAG}${source}`)];
    const existing = editingProject ? useProjectsStore.getState().getProject(editingProject) : undefined;
    const mainFormat = FORMAT_OPTIONS.find((option) => option.id === draftFormats[0]);
    const name = trimmedName || existing?.name || getNextDefaultName();

    const projectData = {
      name,
      description: draftLogline.trim(),
      tags,
      length: [newProjectLength, draftPages].filter(Boolean).join(' · '),
      style: [...draftStyles, ...draftDrawingStyles].join(', '),
      genre: draftGenres.join(', '),
      characters: newProjectCharacters,
      // Multi-select (W2). `type` / `aspectRatio` = the first (main) choice for older readers.
      formats: draftFormats,
      aspectRatios: draftAspects,
      type: mainFormat?.type ?? 'generic',
      aspectRatio: draftAspects[0] ?? suggestedAspects[0] ?? '16:9',
      platforms: draftPlatforms,
      locations: draftLocations,
      thumbnail: draftThumbnail,
      createdBy: existing?.createdBy || creatorHandle,
      createdOn: existing?.createdOn || hardwareLabel(deviceInfo),
    };

    if (editingProject) {
      updateProject(editingProject, projectData);
      // Rename must survive reload: the user store keeps its own copy of the name and
      // the sync effect above (ensureProject) copies it back over the dashboard record.
      const userState = useUserStore.getState();
      if (userState.currentProject?.id === editingProject && userState.currentProject.name !== name) {
        userState.updateProject({ name });
      }
      if (userState.recentProjects.some((project) => project.id === editingProject && project.name !== name)) {
        useUserStore.setState((state) => ({
          recentProjects: state.recentProjects.map((project) => (project.id === editingProject ? { ...project, name } : project)),
        }));
      }
      closeModal();
    } else {
      const newProject = addProject(projectData);
      closeModal();
      onOpenProject(newProject.id);
    }
  };

  const handleDelete = (id: string) => {
    setMenuOpen(null);
    const project = useProjectsStore.getState().getProject(id);
    const name = project?.name ?? 'this project';
    pendingDeleteRef.current = id;

    toast.addToast({
      type: 'warning',
      title: `Delete "${name}"?`,
      message: 'This removes the project record. Assets on disk are not deleted.',
      duration: 7000,
      action: {
        label: 'Delete',
        onClick: () => {
          if (pendingDeleteRef.current === id) {
            deleteProject(id);
            pendingDeleteRef.current = null;
            toast.success('Project deleted', `"${name}" was removed from your library.`);
          }
        },
      },
    });
  };

  const handleDuplicate = (id: string) => {
    duplicateProject(id);
    setMenuOpen(null);
  };

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
    
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays} days ago`;
    return date.toLocaleDateString();
  };

  const formatStamp = (timestamp: number) => new Date(timestamp).toLocaleString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });

  const measuredBytes = useMeasuredBytes(Array.from(assets.values()));

  const [assetDrawerOpen, setAssetDrawerOpen] = useState<string | null>(null);
  const [dragProjectId, setDragProjectId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  
  // Build parent map for hierarchy display
  const parentMap = useMemo(() => {
    const map = new Map<string, string>(); // childId → parentName
    projects.forEach(p => {
      if ((p as any).parentId) {
        const parent = projects.find(pp => pp.id === (p as any).parentId);
        if (parent) map.set(p.id, parent.name);
      }
    });
    return map;
  }, [projects]);

  // Drag-drop project parent/child association
  const handleDragStart = (e: React.DragEvent, projectId: string) => {
    e.dataTransfer.setData('text/plain', projectId);
    e.dataTransfer.effectAllowed = 'move';
    setDragProjectId(projectId);
  };
  
  const handleDragOver = (e: React.DragEvent, projectId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragProjectId && dragProjectId !== projectId) {
      setDropTargetId(projectId);
    }
  };
  
  const handleDragLeave = () => {
    setDropTargetId(null);
  };
  
  const handleDrop = (e: React.DragEvent, targetProjectId: string) => {
    e.preventDefault();
    const sourceId = e.dataTransfer.getData('text/plain');
    if (sourceId && sourceId !== targetProjectId) {
      // Set source project's parent to target project
      updateProject(sourceId, { parentId: targetProjectId } as any);
      // Add source to target's children
      const target = projects.find(p => p.id === targetProjectId);
      if (target) {
        const existingChildren = (target as any).childIds || [];
        if (!existingChildren.includes(sourceId)) {
          updateProject(targetProjectId, { 
            childIds: [...existingChildren, sourceId] 
          } as any);
        }
      }
    }
    setDragProjectId(null);
    setDropTargetId(null);
  };
  
  const handleDragEnd = () => {
    setDragProjectId(null);
    setDropTargetId(null);
  };

  const canvasProjects = useCanvasPictures();

  const getProjectAssets = useCallback((projectId: string, projectName: string) => {
    const pictures = canvasProjects.find((item) => item.projectId === projectId)?.pictures ?? [];
    return entriesForProject(projectId, projectName, assets.values(), pictures);
  }, [assets, canvasProjects]);

  const assetTypeIcon = (type: string) => {
    switch (type) {
      case 'image': return <Image size={12} />;
      case 'video': return <Film size={12} />;
      case 'audio': return <Music size={12} />;
      case 'text':
      case 'prompt': return <FileText size={12} />;
      default: return <File size={12} />;
    }
  };

  const librarySyncBadgeClass =
    cloudSyncStatus.state === 'synced'
      ? styles.librarySyncStatusConnected
      : cloudSyncStatus.state === 'offline'
        ? styles.librarySyncStatusOffline
        : styles.librarySyncStatusIdle;

  return (
    <div className={styles.container}>
      {/* Filters live in the home bar. This row stayed as a second, conflicting set. */}
      {false && <div className={styles.filters}>
        <button
          className={`${styles.filterButton} ${showFavoritesOnly ? styles.filterActive : ''}`}
          onClick={toggleShowFavoritesOnly}
        >
          <Star size={14} />
          Favorites
        </button>
        
        {allTags.slice(0, 5).map((tag) => (
          <button
            key={tag}
            className={`${styles.filterButton} ${filterTags.includes(tag) ? styles.filterActive : ''}`}
            onClick={() => {
              if (filterTags.includes(tag)) {
                setFilterTags(filterTags.filter((t) => t !== tag));
              } else {
                setFilterTags([...filterTags, tag]);
              }
            }}
          >
            {tag}
          </button>
        ))}
        <label className={styles.filterSelectLabel}>
          <ArrowUpDown size={14} />
          Sort
          <select
            className={styles.filterSelect}
            value={`${sortBy}:${sortOrder}`}
            onChange={(event) => {
              const [nextSortBy, nextSortOrder] = event.target.value.split(':') as [
                'name' | 'modifiedAt' | 'createdAt',
                'asc' | 'desc',
              ];
              setSortBy(nextSortBy);
              setSortOrder(nextSortOrder);
            }}
          >
            <option value="modifiedAt:desc">Last modified (newest)</option>
            <option value="modifiedAt:asc">Last modified (oldest)</option>
            <option value="createdAt:desc">Created (newest)</option>
            <option value="createdAt:asc">Created (oldest)</option>
            <option value="name:asc">Name (A-Z)</option>
            <option value="name:desc">Name (Z-A)</option>
          </select>
        </label>
        <label className={styles.filterSelectLabel}>
          Min assets
          <input
            type="number"
            className={styles.filterNumberInput}
            min={0}
            value={minimumAssets}
            onChange={(event) => setMinimumAssets(Math.max(0, Number(event.target.value) || 0))}
          />
        </label>
      </div>}

      {/* Inventory count lives in the explorer. This row counted a different path and read as zero. */}
      {false && <div className={styles.librarySyncRow}>
        <HardDrive size={11} />
        <span className={styles.librarySyncLabel}>
          Library · <strong>{libraryAssets.length}</strong> assets
          {latestLibraryUpdateAt ? ` · updated ${formatDate(latestLibraryUpdateAt ?? 0)}` : ''}
        </span>
        <span className={`${styles.librarySyncBadge} ${librarySyncBadgeClass}`}>
          <Cloud size={10} />
          {cloudSyncStatus.state === 'synced' ? 'Synced'
            : cloudSyncStatus.state === 'offline' ? 'Offline'
            : cloudSyncStatus.state === 'unauthenticated' ? 'Local only'
            : '…'}
        </span>
        <button
          type="button"
          className={styles.librarySyncRefresh}
          title={cloudSyncStatus.detail}
          onClick={() => {
            setCloudSyncStatus({ state: 'checking', detail: 'Re-checking…' });
            void refreshCloudSyncStatus();
          }}
        >
          <RefreshCcw size={10} />
        </button>
      </div>}

      {/* Projects Grid — the bar owns the single New Project control. */}
      {!isLoadingProjects && projects.length > 0 && (
        <div className={styles.folderLabel}>
          <FolderOpen size={13} />
          <span>/projects/</span>
        </div>
      )}
      <div className={styles.grid}>

        {/* Skeleton placeholders during initial load */}
        {isLoadingProjects && Array.from({ length: 4 }).map((_, i) => (
          <SkeletonProjectCard key={`skel-${i}`} />
        ))}

        {/* Project Cards */}
        {!isLoadingProjects && projects.map((project) => {
          const isAssetsOpen = assetDrawerOpen === project.id;
          const projectAssets = getProjectAssets(project.id, project.name);
          const cover = displayCover(
            project.thumbnail,
            canvasProjects.find((item) => item.projectId === project.id)?.pictures ?? [],
          );
          const totalBytes = projectAssets.reduce((sum, asset) => sum + measuredBytes(asset), 0);
          const chips = formatChips(project, projectAssets);

          const isDragSource = dragProjectId === project.id;
          const isDropTarget = dropTargetId === project.id;
          const parentName = parentMap.get(project.id);
          const childCount = ((project as any).childIds?.length) || 0;

          return (
            <div
              key={project.id}
              role="button"
              tabIndex={0}
              aria-label={`Open project: ${project.name}`}
              className={`${styles.projectCard} ${isDragSource ? styles.dragging : ''} ${isDropTarget ? styles.dropTarget : ''}`}
              draggable
              onDragStart={(e) => handleDragStart(e, project.id)}
              onDragOver={(e) => handleDragOver(e, project.id)}
              onDragLeave={handleDragLeave}
              onDrop={(e) => handleDrop(e, project.id)}
              onDragEnd={handleDragEnd}
              onClick={() => onOpenProject(project.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenProject(project.id); } }}
              onMouseLeave={(e) => {
                if (menuOpen !== project.id) return;
                const next = e.relatedTarget;
                if (next instanceof Node && e.currentTarget.contains(next)) return;
                setMenuOpen(null);
                setInfoOpen(null);
              }}
            >
              {/* Full-bleed thumbnail */}
              <div className={styles.thumbnail}>
                {cover ? (
                  <img src={cover} alt={project.name} />
                ) : (
                  <div className={styles.placeholderThumb}>
                    <FolderOpen size={32} />
                  </div>
                )}
              </div>

              {/* Top toolbar — left & right groups */}
              <div className={`${styles.cardToolbar} ${menuOpen === project.id ? styles.cardToolbarOpen : ''}`}>
                <div className={styles.toolbarLeft}>
                  <button
                    className={`${styles.toolbarBtn} ${styles.toolbarBtnFav}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(project.id);
                    }}
                  >
                    {project.isFavorite ? (
                      <Star size={14} fill="var(--accent-tertiary)" />
                    ) : (
                      <StarOff size={14} />
                    )}
                  </button>
                </div>

                <div className={styles.toolbarRight}>
                  <button
                    className={styles.toolbarBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      setInfoOpen(null);
                      setMenuOpen(menuOpen === project.id ? null : project.id);
                    }}
                  >
                    <MoreVertical size={14} />
                  </button>

                  {menuOpen === project.id && (
                    <div className={styles.menu} onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                      <button
                        className={styles.menuInfoToggle}
                        onClick={(e) => {
                          e.stopPropagation();
                          setInfoOpen(infoOpen === project.id ? null : project.id);
                        }}
                      >
                        <Info size={14} />
                        Info
                        <ChevronDown size={12} className={`${styles.assetButtonChevron} ${infoOpen === project.id ? styles.assetButtonChevronOpen : ''}`} />
                      </button>
                      {infoOpen === project.id && (
                        <div className={styles.menuInfoBody}>
                          <div><span>Created</span><b>{formatStamp(project.createdAt)}</b></div>
                          <div><span>Updated</span><b>{formatStamp(project.modifiedAt)}</b></div>
                          <div><span>Creator</span><b>@{project.createdBy || creatorHandle}</b></div>
                          <div><span>Hardware</span><b>{project.createdOn || hardwareLabel(deviceInfo)}</b></div>
                        </div>
                      )}
                      <div className={styles.menuDivider} />
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEditProject(project);
                        }}
                      >
                        <Edit size={14} />
                        Edit
                      </button>
                      <button onClick={() => handleDuplicate(project.id)}>
                        <Copy size={14} />
                        Duplicate
                      </button>
                      <div className={styles.menuDivider} />
                      <button
                        className={styles.menuDanger}
                        onClick={() => handleDelete(project.id)}
                      >
                        <Trash2 size={14} />
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Info overlay at the bottom */}
              <div className={`${styles.info} ${isAssetsOpen ? styles.infoExpanded : ''}`}>
                <h3 className={styles.name}>
                  {project.name}
                  <span className={styles.dragHandle} title="Drag to set parent project">
                    <GripVertical size={10} />
                  </span>
                </h3>
                {parentName && (
                  <div className={styles.hierarchyBadge}>
                    <GitBranch size={9} /> Child of <strong>{parentName}</strong>
                  </div>
                )}
                {childCount > 0 && (
                  <div className={styles.hierarchyBadge} style={{ background: 'rgba(0,212,170,0.06)', borderColor: 'rgba(0,212,170,0.2)' }}>
                    <GitBranch size={9} /> Parent of {childCount} project{childCount > 1 ? 's' : ''}
                  </div>
                )}

                <div className={styles.meta}>
                  <span className={styles.metaItem} title="Total size of this project's assets">
                    <HardDrive size={12} />
                    {projectAssets.length === 0 ? '0 B' : totalBytes > 0 ? formatBytes(totalBytes) : '…'}
                  </span>
                  <button
                    className={`${styles.assetButton} ${isAssetsOpen ? styles.assetButtonActive : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setAssetDrawerOpen(isAssetsOpen ? null : project.id);
                    }}
                  >
                    <Layers size={12} />
                    {projectAssets.length} asset{projectAssets.length !== 1 ? 's' : ''}
                    <ChevronDown
                      size={10}
                      className={`${styles.assetButtonChevron} ${isAssetsOpen ? styles.assetButtonChevronOpen : ''}`}
                    />
                  </button>
                </div>

                {/* One indicator: the count opens the type breakdown and the files. */}
                {isAssetsOpen && (
                  <div className={styles.assetListExpanded} onClick={(e) => e.stopPropagation()}>
                    {projectAssets.length === 0 ? (
                      <div className={styles.assetListEmpty}>No assets yet</div>
                    ) : (
                      <>
                        <div className={styles.mediaBadges}>
                          {(['image', 'video', 'audio', 'text', 'prompt', 'model_3d'] as const).map((type) => {
                            const count = projectAssets.filter((asset) => asset.type === type || (type === 'text' && asset.type === 'prompt')).length;
                            if (type === 'prompt') return null;
                            if (count === 0) return null;
                            return (
                              <span key={type} className={styles.mediaBadge} data-type={type === 'model_3d' ? 'folder' : type}>
                                {assetTypeIcon(type)} {count}
                              </span>
                            );
                          })}
                        </div>
                        {projectAssets.map((asset) => (
                          <div key={asset.id} className={styles.assetListItem}>
                            {asset.thumbnail ? (
                              <img src={asset.thumbnail} alt="" className={styles.assetListThumb} />
                            ) : (
                              <span className={styles.assetListIcon}>{assetTypeIcon(asset.type)}</span>
                            )}
                            <span className={styles.assetListName}>{asset.name}</span>
                            <span className={styles.assetListType} data-type={asset.placeLabel === 'Canvas' ? 'image' : asset.type}>
                              {asset.placeLabel}{asset.placeDetail ? ` · ${asset.placeDetail}` : ''}
                            </span>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}

                {chips.length > 0 && (
                  <div className={styles.tags}>
                    {chips.map((chip) => (
                      <span key={chip.id} className={styles.tag} data-tone={chip.tone}>{chip.label}</span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {!isLoadingProjects && projects.length === 0 && (
        <EmptyState
          icon={<FolderOpen size={28} />}
          title={externalFilters?.platform || externalFilters?.source
            ? 'No matching projects'
            : 'No projects yet'}
          body={externalFilters?.platform || externalFilters?.source
            ? 'Try removing the active filters to see all projects.'
            : 'Create your first project and start generating.'}
          action={undefined}
          className={styles.emptyState}
        />
      )}

      {showCreateModal && (() => {
        const defaultName = getNextDefaultName();
        const formatLabels = draftFormats.map((id) => FORMAT_OPTIONS.find((option) => option.id === id)?.label ?? id);
        const platformLabels = draftPlatforms.map((id) => PLATFORM_OPTIONS.find((option) => option.id === id)?.label ?? id);
        const sourceLabels = draftSources.map((id) => SOURCE_OPTIONS.find((option) => option.id === id)?.label ?? id);
        const runtimeLabel = newProjectLength ? (LENGTH_TIMECODE[newProjectLength] ?? newProjectLength) : '';
        const lengthLabel = [runtimeLabel, draftPages].filter(Boolean).join(' · ');
        const outputsSummary = [formatLabels.join(' + '), draftAspects.join(', '), lengthLabel].filter(Boolean).join(' · ');
        const directionValues = [...draftStyles, ...draftDrawingStyles, ...draftGenres, ...draftLocations];
        const directionSummary = [...directionValues, newProjectCharacters.trim()].filter(Boolean).join(', ');
        const recap = [outputsSummary, platformLabels.join(', '), sourceLabels.join(', ')].filter(Boolean).join(' · ');
        const choiceCount = draftFormats.length + draftAspects.length + (newProjectLength ? 1 : 0) + (draftPages ? 1 : 0)
          + draftPlatforms.length + draftSources.length + directionValues.length + draftTags.length;
        const showRuntime = draftFormats.length === 0 || draftFormats.some((id) => FORMAT_OPTIONS.find((option) => option.id === id)?.timed) || !!newProjectLength;
        const showPages = draftFormats.includes('comic') || !!draftPages || draftAspects.some((frame) => PAGE_SIZE_IDS.has(frame));
        const previewFrame = draftAspects[0] ?? suggestedAspects[0] ?? '16:9';
        const frameWarnings = draftAspects.length === 0 ? [] : PLATFORM_OPTIONS.filter(
          (option) => draftPlatforms.includes(option.id) && !option.frames.some((frame) => draftAspects.includes(frame)),
        );
        const googleKey = !!(aiProvider?.apiKeys?.GOOGLE_IMAGEN?.trim() || aiProvider?.apiKey?.trim());
        const imageKey = !!(aiProvider?.apiKeys?.[aiProvider.activeProvider]?.trim() || aiProvider?.apiKey?.trim());
        const modelSlots: { id: string; label: string; model: string; status: 'ready' | 'missing' | 'unwired' }[] = [
          { id: 'text', label: 'Text', model: 'Gemini · uses the Google key', status: googleKey ? 'ready' : 'missing' },
          { id: 'image', label: 'Image', model: aiProvider?.activeModel || 'No model chosen', status: imageKey ? 'ready' : 'missing' },
          { id: 'voice', label: 'Sound / voice', model: 'No provider in this build yet', status: 'unwired' },
          { id: 'music', label: 'Music', model: 'No provider in this build yet', status: 'unwired' },
          { id: 'video', label: 'Video', model: 'No provider in this build yet', status: 'unwired' },
        ];
        const modelsSummary = `${modelSlots.filter((slot) => slot.status === 'ready').length} of 5 ready`;

        const toggleChip = (
          key: string,
          label: string,
          on: boolean,
          onClick: () => void,
          opts: { ghost?: string; main?: boolean; glyph?: React.ReactNode; title?: string } = {},
        ) => (
          <button
            key={key}
            type="button"
            className={`${styles.choice} ${on ? styles.choiceOn : ''} ${opts.ghost ? styles.choiceGhost : ''}`}
            aria-pressed={on}
            aria-label={`${label}${opts.main ? ', main choice' : ''}${opts.ghost ? `, suggested by ${opts.ghost}` : ''}`}
            title={opts.title ?? (opts.ghost ? `Suggested by ${opts.ghost} — click to choose it` : undefined)}
            onClick={onClick}
          >
            <span className={styles.choiceMark} data-shape="box" aria-hidden="true">
              {on ? <Check size={11} strokeWidth={3} /> : opts.ghost ? <Plus size={11} strokeWidth={2.5} /> : null}
            </span>
            <span className={styles.choiceLabel}>{label}</span>
            {opts.glyph}
            {opts.main && <span className={styles.choiceMain} aria-hidden="true">main</span>}
            {opts.ghost && <span className={styles.choiceSuggested} aria-hidden="true">suggested</span>}
          </button>
        );

        const radioChip = (key: string, label: string, display: string, on: boolean, focusable: boolean, onSelect: () => void) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={display}
            title={display === label ? undefined : `Stored as ${label}`}
            tabIndex={focusable ? 0 : -1}
            className={`${styles.choice} ${on ? styles.choiceOn : ''}`}
            onClick={onSelect}
          >
            <span className={styles.choiceMark} data-shape="dot" aria-hidden="true">{on ? <Check size={11} strokeWidth={3} /> : null}</span>
            <span className={styles.choiceLabel}>{display}</span>
          </button>
        );

        const radioKeys = (event: React.KeyboardEvent<HTMLDivElement>) => {
          if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) return;
          const radios = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
          const index = radios.indexOf(document.activeElement as HTMLButtonElement);
          if (index < 0) return;
          event.preventDefault();
          const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
          const next = radios[(index + step + radios.length) % radios.length];
          next.focus();
          if (next.getAttribute('aria-checked') !== 'true') next.click();
        };

        const radioGroup = (values: string[], chosen: string, setChosen: (value: string) => void, show: (value: string) => string) => {
          const list = withExtras(values, chosen ? [chosen] : []);
          return list.map((value, index) => radioChip(
            value, value, show(value), chosen === value, chosen ? chosen === value : index === 0,
            () => setChosen(chosen === value ? '' : value),
          ));
        };

        const group = (id: string, title: string, rule: 'any' | 'one', count: number, children: React.ReactNode, note?: React.ReactNode) => (
          <fieldset className={styles.group} key={id}>
            <legend className={styles.groupLegend}>
              <span className={styles.groupTitle}>{title}</span>
              <span className={styles.groupRule} data-rule={rule}>
                <span className={styles.groupRuleMark} data-shape={rule === 'any' ? 'box' : 'dot'} aria-hidden="true" />
                {rule === 'any' ? 'Pick any' : 'Pick one'}{count > 0 ? ` · ${count} chosen` : ''}
              </span>
            </legend>
            {note}
            {rule === 'one' ? (
              <div className={styles.choiceGrid} role="radiogroup" aria-label={title} onKeyDown={radioKeys}>{children}</div>
            ) : (
              <div className={styles.choiceGrid}>{children}</div>
            )}
          </fieldset>
        );

        const section = (id: string, code: string, cat: string, title: string, summary: string, collapsible: boolean, children: React.ReactNode) => {
          const open = !collapsible || openSections.includes(id);
          const titleId = `np-${id}-title`;
          return (
            <section className={styles.section} data-cat={cat} aria-labelledby={titleId} key={id}>
              <div className={styles.sectionHead}>
                <span className={styles.sectionCode} title={`Design code ${code} · ${CATEGORY_NAMES[cat] ?? cat}`}>{code}</span>
                {collapsible ? (
                  <button
                    type="button"
                    className={styles.sectionToggle}
                    aria-expanded={open}
                    aria-controls={`np-${id}-body`}
                    onClick={() => setOpenSections(toggleValue(openSections, id))}
                  >
                    <span id={titleId} className={styles.sectionTitle}>{title}</span>
                    <span className={styles.sectionSummary}>{summary || 'Optional'}</span>
                    <ChevronDown size={16} aria-hidden="true" className={`${styles.sectionChevron} ${open ? styles.sectionChevronOpen : ''}`} />
                  </button>
                ) : (
                  <>
                    <span id={titleId} className={styles.sectionTitle}>{title}</span>
                    <span className={styles.sectionSummary}>{summary}</span>
                  </>
                )}
              </div>
              {open && <div id={`np-${id}-body`} className={styles.sectionBody}>{children}</div>}
            </section>
          );
        };

        const ratioGlyph = (frame: string) => (
          <span className={styles.ratioGlyph} style={{ aspectRatio: String(ratioOf(frame)) }} aria-hidden="true" />
        );

        const addTag = () => {
          const value = tagDraft.trim();
          if (!value || draftTags.includes(value) || INTERNAL_TAGS.has(value) || value.startsWith(SOURCE_TAG)) return;
          setDraftTags([...draftTags, value]);
          setTagDraft('');
        };

        return (
          <div
            className={styles.modalOverlay}
            onClick={(event) => {
              if (event.target !== event.currentTarget) return;
              // A stray click must not throw away a dirty draft (frontend-5).
              if (isDirty) setBackdropNote(true);
              else closeModal();
            }}
          >
            <div
              ref={modalRef}
              className={styles.modal}
              role="dialog"
              aria-modal="true"
              aria-labelledby="np-dialog-title"
              aria-describedby="np-dialog-desc"
              onKeyDown={handleModalKeyDown}
            >
              <div className={styles.modalHeader}>
                <div className={styles.modalHeading}>
                  <span className={styles.modalEyebrow}>
                    <span className={styles.sectionCode} data-cat="create">CR</span>
                    Create
                    {isDirty && <span className={styles.dirtyDot}>Unsaved</span>}
                  </span>
                  <h3 id="np-dialog-title" className={styles.modalTitle}>{editingProject ? 'Edit Project' : 'Create New Project'}</h3>
                  <p id="np-dialog-desc" className={styles.modalSubtitle}>
                    {newProjectName.trim()
                      ? <span className={styles.nameValue}>{newProjectName.trim()}</span>
                      : <span className={styles.namePlaceholder}>{editingProject ? 'Name unchanged' : `${defaultName} (default name)`}</span>}
                  </p>
                </div>
                <button type="button" className={styles.modalClose} onClick={closeModal} aria-label="Close and discard">
                  <X size={18} strokeWidth={2.25} aria-hidden="true" />
                </button>
              </div>

              <div className={styles.modalBody}>
                {section('identity', 'CR', 'create', 'Identity', '', false, (
                  <div className={styles.identityGrid}>
                    <div className={styles.identityFields}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Project name</span>
                        <input
                          ref={nameInputRef}
                          type="text"
                          placeholder={defaultName}
                          value={newProjectName}
                          onChange={(e) => setNewProjectName(e.target.value)}
                          className={styles.input}
                          aria-describedby="np-name-hint"
                        />
                        <span id="np-name-hint" className={styles.fieldHint}>{editingProject ? 'Leave empty to keep the current name.' : 'Optional. Empty uses the default name in the header.'}</span>
                      </label>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Logline</span>
                        <textarea
                          rows={2}
                          placeholder="Who wants what, and what stands in the way."
                          value={draftLogline}
                          onChange={(e) => setDraftLogline(e.target.value)}
                          className={`${styles.input} ${styles.textarea}`}
                          aria-describedby="np-logline-hint"
                        />
                        <span id="np-logline-hint" className={styles.fieldHint}>One or two lines. Shown on the card and searchable.</span>
                      </label>
                    </div>
                    <div className={styles.preview} aria-hidden="true">
                      <div className={styles.previewFrame} style={{ aspectRatio: String(ratioOf(previewFrame)) }}>
                        <span className={styles.previewTitle}>{newProjectName.trim() || defaultName}</span>
                      </div>
                      <span className={styles.previewMeta}>{formatLabels[0] ?? 'Card preview'} · {draftAspects[0] ?? (suggestedAspects[0] ? `${suggestedAspects[0]} suggested` : 'frame not set')}</span>
                    </div>
                    {editingProject && (
                      <div className={styles.field}>
                        <span className={styles.fieldLabel}>Cover</span>
                        {(() => {
                          const record = useProjectsStore.getState().getProject(editingProject);
                          const covers = record ? getProjectAssets(record.id, record.name).filter((asset) => asset.type === 'image' && asset.thumbnail) : [];
                          if (covers.length === 0) {
                            return <div className={styles.fieldHint}>No images in this project yet. The card shows the lettered title until you pick one.</div>;
                          }
                          return (
                            <div className={styles.coverGrid}>
                              {covers.map((asset) => (
                                <button
                                  key={asset.id}
                                  type="button"
                                  aria-pressed={draftThumbnail === asset.thumbnail}
                                  aria-label={`Use ${asset.name} as cover`}
                                  className={`${styles.coverOption} ${draftThumbnail === asset.thumbnail ? styles.coverOptionOn : ''}`}
                                  onClick={() => setDraftThumbnail(asset.thumbnail)}
                                  title={asset.name}
                                >
                                  <img src={asset.thumbnail} alt="" />
                                  {draftThumbnail === asset.thumbnail && <Check size={12} />}
                                </button>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                ))}

                {section('outputs', 'SQ', 'sequence', 'Outputs', outputsSummary, false, (
                  <>
                    {group('format', 'Format', 'any', draftFormats.length, FORMAT_OPTIONS.map((option) => toggleChip(
                      option.id,
                      option.label,
                      draftFormats.includes(option.id),
                      () => setDraftFormats(toggleValue(draftFormats, option.id)),
                      { main: draftFormats.length > 1 && draftFormats[0] === option.id },
                    )), <span className={styles.groupHint}>The first one you pick is the main format (marked MAIN on the chip and first on the card).</span>)}
                    {group('frame', 'Frame · aspect', 'any', draftAspects.filter((frame) => !PAGE_SIZE_IDS.has(frame)).length,
                      withExtras(ASPECT_OPTIONS, draftAspects.filter((frame) => !PAGE_SIZE_IDS.has(frame))).map((frame) => {
                        const ghostBy = suggestedAspects.includes(frame)
                          ? draftFormats.filter((id) => FORMAT_OPTIONS.find((option) => option.id === id)?.aspect === frame)
                            .map((id) => FORMAT_OPTIONS.find((option) => option.id === id)?.label ?? id).join(' + ')
                          : undefined;
                        return toggleChip(
                          frame, frame, draftAspects.includes(frame),
                          () => setDraftAspects(toggleValue(draftAspects, frame)),
                          { glyph: ratioGlyph(frame), ghost: ghostBy || undefined, main: draftAspects.length > 1 && draftAspects[0] === frame },
                        );
                      }),
                      suggestedAspects.length > 0
                        ? <span className={styles.groupHint}>No frame chosen yet. Dashed chips are suggestions from your formats; nothing is set until you click one.</span>
                        : undefined)}
                    {showPages && group('pages-size', 'Page size · comic', 'any', draftAspects.filter((frame) => PAGE_SIZE_IDS.has(frame)).length,
                      PAGE_SIZE_OPTIONS.map((option) => toggleChip(
                        option.id, option.label, draftAspects.includes(option.id),
                        () => setDraftAspects(toggleValue(draftAspects, option.id)),
                        { glyph: ratioGlyph(option.id), title: option.hint },
                      )))}
                    {showRuntime && group('runtime', 'Runtime', 'one', newProjectLength ? 1 : 0,
                      radioGroup(LENGTH_OPTIONS, newProjectLength, setNewProjectLength, (value) => LENGTH_TIMECODE[value] ?? value))}
                    {showPages && group('pages', 'Pages · comic', 'one', draftPages ? 1 : 0,
                      radioGroup(PAGE_COUNT_OPTIONS, draftPages, setDraftPages, (value) => value))}
                  </>
                ))}

                {section('sources', 'SR', 'sources', 'Sources', sourceLabels.join(', '), true, group(
                  'source', 'Start from', 'any', draftSources.length,
                  SOURCE_OPTIONS.map((option) => toggleChip(
                    option.id, option.label, draftSources.includes(option.id),
                    () => setDraftSources(
                      option.id === 'empty'
                        ? (draftSources.includes('empty') ? [] : ['empty'])
                        : toggleValue(draftSources.filter((id) => id !== 'empty'), option.id),
                    ),
                  )),
                  <span className={styles.groupHint}>“Start empty” stands alone: it clears the others, and they clear it.</span>,
                ))}

                {section('models', 'GN', 'generate', 'Models per medium', modelsSummary, true, (
                  <ul className={styles.modelList} aria-label="Model and key status per medium (read-only)">
                    {modelSlots.map((slot) => (
                      <li key={slot.id} className={styles.modelRow} data-status={slot.status}>
                        <span className={styles.modelMedium}>{slot.label}</span>
                        <span className={styles.modelName}>{slot.model}</span>
                        <span className={styles.modelStatus}>
                          {slot.status === 'ready' ? 'Key set' : slot.status === 'missing' ? 'No key' : 'Coming later'}
                        </span>
                        {slot.status === 'missing' ? (
                          <button type="button" className={styles.modelAction} onClick={() => setModelSettingsOpen(true)}>
                            <KeyRound size={12} aria-hidden="true" /> Set key
                          </button>
                        ) : <span className={styles.modelActionSpacer} />}
                      </li>
                    ))}
                  </ul>
                ))}

                {section('direction', 'WR', 'write', 'Direction', directionSummary, true, (
                  <>
                    {group('look', 'Film look', 'any', draftStyles.length,
                      withExtras(STYLE_OPTIONS, draftStyles).map((style) => toggleChip(style, style, draftStyles.includes(style), () => setDraftStyles(toggleValue(draftStyles, style)))))}
                    {group('drawing', 'Drawing style', 'any', draftDrawingStyles.length,
                      DRAWING_STYLE_OPTIONS.map((style) => toggleChip(style, style, draftDrawingStyles.includes(style), () => setDraftDrawingStyles(toggleValue(draftDrawingStyles, style)))))}
                    {group('genre', 'Genre', 'any', draftGenres.length,
                      withExtras(GENRE_OPTIONS, draftGenres).map((genre) => toggleChip(genre, genre, draftGenres.includes(genre), () => setDraftGenres(toggleValue(draftGenres, genre)))))}
                    {group('locations', 'Locations', 'any', draftLocations.length,
                      withExtras(LOCATION_OPTIONS, draftLocations).map((location) => toggleChip(location, location, draftLocations.includes(location), () => setDraftLocations(toggleValue(draftLocations, location)))))}
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>Characters</span>
                      <input
                        type="text"
                        placeholder="Margot (courier), Sgt. Marchand"
                        value={newProjectCharacters}
                        onChange={(e) => setNewProjectCharacters(e.target.value)}
                        className={styles.input}
                        aria-describedby="np-characters-hint"
                      />
                      <span id="np-characters-hint" className={styles.fieldHint}>Comma-separated names.</span>
                    </label>
                  </>
                ))}

                {section('distribution', 'PB', 'publish', 'Distribution', platformLabels.join(', '), true, group(
                  'platforms', 'Platforms', 'any', draftPlatforms.length,
                  PLATFORM_OPTIONS.map((option) => toggleChip(option.id, option.label, draftPlatforms.includes(option.id), () => setDraftPlatforms(toggleValue(draftPlatforms, option.id)))),
                  frameWarnings.length > 0 ? (
                    <ul className={styles.warnList}>
                      {frameWarnings.map((option) => (
                        <li key={option.id} className={styles.warn} role="status">
                          <span>{option.label} needs {option.frames.join(' or ')}; none of your frames fit.</span>
                          <button type="button" className={styles.warnAction} onClick={() => setDraftAspects([...draftAspects, option.frames[0]])}>
                            Add {option.frames[0]}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : undefined,
                ))}

                {section('tags', 'LB', 'library', 'Other tags', draftTags.join(', '), true, (
                  <>
                    {draftTags.length > 0 && (
                      <ul className={styles.tagList} aria-label="Tags">
                        {draftTags.map((tag) => (
                          <li key={tag}>
                            <button
                              type="button"
                              className={styles.tagRemovable}
                              aria-label={`Remove tag ${tag}`}
                              onClick={() => setDraftTags(draftTags.filter((item) => item !== tag))}
                            >
                              <span>{tag}</span>
                              <X size={12} strokeWidth={2.5} aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>Add a tag</span>
                      <input
                        type="text"
                        placeholder="ww2, normandy, pitch"
                        value={tagDraft}
                        onChange={(e) => setTagDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter') return;
                          e.preventDefault();
                          addTag();
                        }}
                        className={styles.input}
                        aria-describedby="np-tag-hint"
                      />
                      <span id="np-tag-hint" className={styles.fieldHint}>Enter adds it. A typed word is also kept on Create.</span>
                    </label>
                  </>
                ))}
              </div>

              <div className={styles.modalActions}>
                <div className={styles.recap} aria-live="polite">
                  <span className={styles.recapCount}>{choiceCount} choice{choiceCount === 1 ? '' : 's'}</span>
                  <span className={styles.recapText}>{recap || 'No format yet: pick any in Outputs, or create a blank project.'}</span>
                  {backdropNote && <span className={styles.recapNote}>Choices kept. Cancel or Esc discards them.</span>}
                </div>
                <div className={styles.actionButtons}>
                  <button type="button" className={styles.cancelBtn} onClick={closeModal}>Cancel</button>
                  <button type="button" className={styles.createBtn} onClick={handleSaveProject}>
                    {editingProject ? 'Save Changes' : 'Create Project'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      {modelSettingsOpen && (
        <SettingsModal isOpen onClose={() => setModelSettingsOpen(false)} defaultTab="models" />
      )}
    </div>
  );
}

export default ProjectsGrid;
