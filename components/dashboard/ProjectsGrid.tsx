/**
 * ProjectsGrid Component
 *
 * Grid display of user projects with thumbnails, search, and filters. The Create/Edit modal lives in
 * `./create/` (owns its draft), each card in `./ProjectsGrid.card.tsx`.
 */

import { useState, useEffect, useMemo, useCallback, useDeferredValue, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useToastStore } from '../../stores/toastStore';
import { SkeletonProjectCard, EmptyState } from '../ui';
import { FolderOpen } from 'lucide-react';
import { useSession } from 'next-auth/react';
import { useProjectsStore } from '../../stores';
import { useUserStore } from '../../stores/userStore';
import { useFileStore } from '../../stores/fileStore';
import { useDashboardStore } from '../../stores/dashboardStore';
import { slugifyProjectName } from '../../utils/project';
import { canvasesToAdopt, displayCover, entriesForProject } from '@/lib/pipeline/canvasPictures';
import { useCanvasPictures } from '@/hooks/useCanvasPictures';
import { WORKSPACE_ROOT_PATHS } from '../../constants/workspace';
import {
  isDefaultProjectsRoot,
  normalizePathInput,
  projectMatchesPath,
} from '@/lib/workspace/globalPath';
import { CreateProjectModal } from './create/CreateProjectModal';
import type { EditableProject } from './create/useProjectDraft';
import { formatChips, hardwareLabel } from './create/projectFields';
import { ProjectCard } from './ProjectsGrid.card';
import { WorkspacePathBar, type PathDiscoveryState } from './WorkspacePathBar';
import styles from './ProjectsGrid.module.css';
import type { Asset, FileNode } from '../../types';
import type { DashboardProject } from '../../types/dashboard';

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

/** Which editor is open: null = closed; `project` null = Create New Project. `open` keys the modal (fresh draft per open). */
type EditorState = { open: number; project: EditableProject | null } | null;

export function ProjectsGrid({ onOpenProject, searchQuery = '', externalFilters, triggerNew }: ProjectsGridProps) {
  const { data: session } = useSession();
  const deviceInfo = useUserStore((s) => s.deviceInfo);
  const refreshDeviceInfo = useUserStore((s) => s.refreshDeviceInfo);
  const creatorHandle = (session?.user?.name || session?.user?.email?.split('@')[0] || 'local').replace(/^@/, '');

  useEffect(() => { refreshDeviceInfo(); }, [refreshDeviceInfo]);

  // Per-field subscription (R-architect-6 pattern): the list fields re-render the grid, actions never do.
  const { projects: storeProjects, sortBy, sortOrder, filterTags, showFavoritesOnly } = useProjectsStore(useShallow((s) => ({
    projects: s.projects, sortBy: s.sortBy, sortOrder: s.sortOrder, filterTags: s.filterTags, showFavoritesOnly: s.showFavoritesOnly,
  })));
  const actions = useProjectsStore.getState;

  const addToast = useToastStore((s) => s.addToast);
  const toastSuccess = useToastStore((s) => s.success);
  const [isLoadingProjects, setIsLoadingProjects] = useState(true);
  const pendingDeleteRef = useRef<string | null>(null);

  // Sync externalFilters.sortBy → projectsStore sort state
  useEffect(() => {
    if (!externalFilters) return;
    const { setSortBy, setSortOrder } = actions();
    switch (externalFilters.sortBy) {
      case 'recent':   setSortBy('modifiedAt'); setSortOrder('desc'); break;
      case 'alpha':    setSortBy('name');       setSortOrder('asc');  break;
      case 'size':     setSortBy('modifiedAt'); setSortOrder('desc'); break; // best proxy for asset count
      case 'published': setSortBy('createdAt'); setSortOrder('desc'); break;
    }
  }, [externalFilters?.sortBy, actions]);

  // Mark projects as loaded after first hydration tick
  useEffect(() => {
    const id = setTimeout(() => setIsLoadingProjects(false), 600);
    return () => clearTimeout(id);
  }, []);

  const [editor, setEditor] = useState<EditorState>(null);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState<string | null>(null);
  const [assetDrawerOpen, setAssetDrawerOpen] = useState<string | null>(null);
  const [dragProjectId, setDragProjectId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  // Open create modal when parent triggers it. Always a fresh draft: the top-bar
  // New Project used to reopen the last draft or even the last Edit (frontend-8).
  useEffect(() => {
    if (triggerNew && triggerNew > 0) setEditor({ open: Date.now(), project: null });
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
            { id, name, createdAt: createdAt ?? Date.now(), modifiedAt: modifiedAt ?? Date.now(), assetCount: 0, tags: [], isFavorite: false },
            ...state.projects.filter((p) => p.id !== id),
          ],
        }));
      } else if (existing.name !== name) {
        useProjectsStore.getState().updateProject(id, { name });
      }
    };

    if (currentProject?.id) {
      ensureProject(currentProject.id, currentProject.name, currentProject.modifiedAt, currentProject.createdAt);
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
        const folderAssets = Array.from(assets.values()).filter((asset) => asset.path.startsWith(generatedPrefix));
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

  useEffect(() => {
    actions().deduplicateProjects();
  }, [actions, currentProject?.id, recentProjects.length]);

  // A favorites filter with nothing starred hides the whole library and the
  // empty state says there are no projects. Turn it off once the list is loaded.
  useEffect(() => {
    if (!showFavoritesOnly || storeProjects.length === 0) return;
    if (storeProjects.some((project) => project.isFavorite)) return;
    useProjectsStore.getState().toggleShowFavoritesOnly();
  }, [showFavoritesOnly, storeProjects]);

  const projectScope = useDashboardStore((s) => s.filters.projectScope);
  const globalPath = useDashboardStore((s) => s.globalPath);
  const [pathDiscovery, setPathDiscovery] = useState<PathDiscoveryState | null>(null);
  const sortedProjects = useMemo(
    () => actions().getSortedProjects(),
    // The store's getter reads exactly these fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storeProjects, sortBy, sortOrder, filterTags, showFavoritesOnly],
  );
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const isCustomPath = useMemo(
    () => !isDefaultProjectsRoot(globalPath, pathDiscovery?.workspaceRoot ?? undefined),
    [globalPath, pathDiscovery?.workspaceRoot],
  );
  const projects = useMemo(() => {
    const query = deferredSearchQuery.trim();
    const discovered = pathDiscovery?.discoveredProjects ?? [];
    const discoveredIds = new Set(discovered.map((item) => item.id));

    let scoped: DashboardProject[] = sortedProjects;
    if (projectScope !== 'all' && projectScope !== 'library') {
      scoped = scoped.filter((project) => project.id === projectScope);
    } else if (isCustomPath) {
      scoped = scoped.filter((project) =>
        projectMatchesPath(project, globalPath, {
          workspaceRoot: pathDiscovery?.workspaceRoot ?? undefined,
          discoveredIds,
        }),
      );
      // Include projects discovered directly on disk / local folder at this global path
      const existingIds = new Set(scoped.map((p) => p.id));
      const extras: DashboardProject[] = discovered
        .filter((item) => !existingIds.has(item.id))
        .map((item) => ({
          id: item.id,
          name: item.name,
          createdAt: item.modifiedAt,
          modifiedAt: item.modifiedAt,
          assetCount: item.assetCount,
          tags: [item.source],
          isFavorite: false,
          globalPath: item.globalPath,
        }));
      if (extras.length > 0) scoped = [...scoped, ...extras];
    }

    let filtered = !query
      ? scoped
      : scoped.filter((project) => {
          try {
            const regex = new RegExp(query, 'i');
            return regex.test(project.name) || project.tags.some((tag) => regex.test(tag)) || regex.test(project.description || '');
          } catch {
            // Fallback to simple string match if regex is invalid
            const lowerQuery = query.toLowerCase();
            return (
              project.name.toLowerCase().includes(lowerQuery) ||
              project.tags.some((tag) => tag.toLowerCase().includes(lowerQuery)) ||
              (project.description || '').toLowerCase().includes(lowerQuery)
            );
          }
        });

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
          (a) => a.path.startsWith(prefix) && (a.metadata?.source ?? 'imported') === sourceKey,
        );
      });
    }

    return filtered;
  }, [
    sortedProjects,
    deferredSearchQuery,
    projectScope,
    globalPath,
    isCustomPath,
    pathDiscovery?.workspaceRoot,
    pathDiscovery?.discoveredProjects,
    externalFilters?.platform,
    externalFilters?.source,
    assets,
  ]);

  const handleOpenProjectCard = useCallback((projectId: string) => {
    const existing = useProjectsStore.getState().getProject(projectId);
    if (!existing) {
      const discovered = pathDiscovery?.discoveredProjects.find((item) => item.id === projectId);
      if (discovered) {
        useProjectsStore.getState().recallProject({
          id: discovered.id,
          name: discovered.name,
          modifiedAt: discovered.modifiedAt,
        });
        useProjectsStore.getState().updateProject(discovered.id, { globalPath: discovered.globalPath });
      }
    }
    onOpenProject(projectId);
  }, [onOpenProject, pathDiscovery?.discoveredProjects]);

  const handleEditProject = useCallback((id: string) => {
    const project = useProjectsStore.getState().getProject(id);
    if (!project) return;
    setMenuOpen(null);
    setInfoOpen(null);
    setEditor({ open: Date.now(), project });
  }, []);

  const closeEditor = useCallback(() => setEditor(null), []);

  const handleDelete = useCallback((id: string) => {
    setMenuOpen(null);
    const project = useProjectsStore.getState().getProject(id);
    const name = project?.name ?? 'this project';
    pendingDeleteRef.current = id;

    addToast({
      type: 'warning',
      title: `Delete "${name}"?`,
      message: 'This removes the project record. Assets on disk are not deleted.',
      duration: 7000,
      action: {
        label: 'Delete',
        onClick: () => {
          if (pendingDeleteRef.current === id) {
            useProjectsStore.getState().deleteProject(id);
            pendingDeleteRef.current = null;
            toastSuccess('Project deleted', `"${name}" was removed from your library.`);
          }
        },
      },
    });
  }, [addToast, toastSuccess]);

  const handleDuplicate = useCallback((id: string) => {
    useProjectsStore.getState().duplicateProject(id);
    setMenuOpen(null);
  }, []);

  const toggleFavorite = useCallback((id: string) => useProjectsStore.getState().toggleFavorite(id), []);

  const measuredBytes = useMeasuredBytes(Array.from(assets.values()));

  // Build parent map for hierarchy display
  const parentMap = useMemo(() => {
    const map = new Map<string, string>(); // childId → parentName
    projects.forEach((p) => {
      if ((p as any).parentId) {
        const parent = projects.find((pp) => pp.id === (p as any).parentId);
        if (parent) map.set(p.id, parent.name);
      }
    });
    return map;
  }, [projects]);

  // Drag-drop project parent/child association
  const dragRef = useRef<string | null>(null);
  dragRef.current = dragProjectId;
  const handleDragStart = useCallback((e: React.DragEvent, projectId: string) => {
    e.dataTransfer.setData('text/plain', projectId);
    e.dataTransfer.effectAllowed = 'move';
    setDragProjectId(projectId);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, projectId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragRef.current && dragRef.current !== projectId) setDropTargetId(projectId);
  }, []);

  const handleDragLeave = useCallback(() => setDropTargetId(null), []);

  const handleDrop = useCallback((e: React.DragEvent, targetProjectId: string) => {
    e.preventDefault();
    const sourceId = e.dataTransfer.getData('text/plain');
    if (sourceId && sourceId !== targetProjectId) {
      const { updateProject, getProject } = useProjectsStore.getState();
      // Set source project's parent to target project
      updateProject(sourceId, { parentId: targetProjectId } as any);
      // Add source to target's children
      const target = getProject(targetProjectId);
      if (target) {
        const existingChildren = (target as any).childIds || [];
        if (!existingChildren.includes(sourceId)) {
          updateProject(targetProjectId, { childIds: [...existingChildren, sourceId] } as any);
        }
      }
    }
    setDragProjectId(null);
    setDropTargetId(null);
  }, []);

  const handleDragEnd = useCallback(() => {
    setDragProjectId(null);
    setDropTargetId(null);
  }, []);

  const canvasProjects = useCanvasPictures();

  // A project created by the other running app (terminal launch vs this one)
  // is saved on disk with its picture, but this browser's list never heard of it.
  useEffect(() => {
    const { projects: listed, dismissedProjectIds, adoptDiskProjects } = useProjectsStore.getState();
    const found = canvasesToAdopt(
      listed.map((project) => project.id),
      dismissedProjectIds ?? [],
      canvasProjects,
    );
    if (found.length > 0) adoptDiskProjects(found);
  }, [canvasProjects]);

  const getProjectAssets = useCallback((projectId: string, projectName: string) => {
    const pictures = canvasProjects.find((item) => item.projectId === projectId)?.pictures ?? [];
    return entriesForProject(projectId, projectName, assets.values(), pictures);
  }, [assets, canvasProjects]);

  const editorCovers = useMemo(() => {
    const record = editor?.project;
    if (!record) return null;
    return getProjectAssets(record.id, record.name)
      .filter((asset) => asset.type === 'image' && asset.thumbnail)
      .map((asset) => ({ id: asset.id, name: asset.name, thumbnail: asset.thumbnail }));
  }, [editor, getProjectAssets]);

  const hardware = hardwareLabel(deviceInfo);

  return (
    <div className={styles.container}>
      {/* Interactive global path bar — cross-platform (Windows, macOS, Linux, Smartphones). */}
      <WorkspacePathBar
        className={styles.folderLabel}
        itemCount={isLoadingProjects ? undefined : projects.length}
        itemNoun="project"
        onDiscovery={setPathDiscovery}
      />
      <div className={styles.grid}>
        {/* Skeleton placeholders during initial load */}
        {isLoadingProjects && Array.from({ length: 4 }).map((_, i) => (
          <SkeletonProjectCard key={`skel-${i}`} />
        ))}

        {!isLoadingProjects && projects.map((project) => {
          const projectAssets = getProjectAssets(project.id, project.name);
          return (
            <ProjectCard
              key={project.id}
              project={project}
              assets={projectAssets}
              cover={displayCover(project.thumbnail, canvasProjects.find((item) => item.projectId === project.id)?.pictures ?? [])}
              totalBytes={projectAssets.reduce((sum, asset) => sum + measuredBytes(asset), 0)}
              chips={formatChips(project, projectAssets)}
              parentName={parentMap.get(project.id)}
              childCount={((project as any).childIds?.length) || 0}
              dragSource={dragProjectId === project.id}
              dropTarget={dropTargetId === project.id}
              menuOpen={menuOpen === project.id}
              infoOpen={infoOpen === project.id}
              assetsOpen={assetDrawerOpen === project.id}
              creatorHandle={creatorHandle}
              hardware={hardware}
              onOpen={handleOpenProjectCard}
              onToggleFavorite={toggleFavorite}
              onMenu={setMenuOpen}
              onInfo={setInfoOpen}
              onAssets={setAssetDrawerOpen}
              onEdit={handleEditProject}
              onDuplicate={handleDuplicate}
              onDelete={handleDelete}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onDragEnd={handleDragEnd}
            />
          );
        })}
      </div>

      {!isLoadingProjects && projects.length === 0 && (
        <EmptyState
          icon={<FolderOpen size={28} />}
          title={
            showFavoritesOnly && storeProjects.length > 0
              ? 'No favorite projects'
              : externalFilters?.platform || externalFilters?.source
                ? 'No matching projects'
                : isCustomPath
                  ? 'No projects in this path'
                  : storeProjects.length > 0
                    ? 'No projects match'
                    : 'No projects yet'
          }
          body={
            showFavoritesOnly && storeProjects.length > 0
              ? `Favorites is hiding ${storeProjects.length} project${storeProjects.length === 1 ? '' : 's'}.`
              : externalFilters?.platform || externalFilters?.source
                ? 'Try removing the active filters to see all projects.'
                : isCustomPath
                  ? `No projects were found under ${normalizePathInput(globalPath)}. Choose another folder or return to /projects/.`
                  : storeProjects.length > 0
                    ? 'Clear the current filter to see the projects in the sidebar.'
                    : 'Create your first project and start generating.'
          }
          action={
            showFavoritesOnly && storeProjects.length > 0
              ? { label: 'Show all projects', onClick: () => useProjectsStore.getState().toggleShowFavoritesOnly() }
              : isCustomPath
                ? { label: 'Return to /projects/', onClick: () => useDashboardStore.getState().resetGlobalPath() }
                : projectScope !== 'all' && projectScope !== 'library'
                  ? { label: 'Show all projects', onClick: () => useDashboardStore.getState().setProjectScope('all') }
                  : undefined
          }
          className={styles.emptyState}
        />
      )}

      {editor && (
        <CreateProjectModal
          key={editor.open}
          project={editor.project}
          covers={editorCovers}
          onClose={closeEditor}
          onCreated={onOpenProject}
        />
      )}
    </div>
  );
}

export default ProjectsGrid;
