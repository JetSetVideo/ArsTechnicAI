import { useEffect } from 'react';
import { useFileStore } from '@/stores/fileStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useUserStore } from '@/stores/userStore';
import { useProjectsStore } from '@/stores/projectsStore';
import { WORKSPACE_ROOT_PATHS } from '@/constants/workspace';
import { createSessionGuard, planAdoption, projectsToAdopt } from '@/lib/storage/reconcileRules';
import { saveProjectWorkspaceState } from './useProjectSync';
import type { Asset } from '@/types';
import type { Blueprint } from '@/types/blueprint';

import { useBlueprintStore } from '@/stores/blueprintStore';

interface DiskAssetMeta {
  id?: string;
  prompt?: string;
  negativePrompt?: string;
  model?: string;
  seed?: number;
  width?: number;
  height?: number;
  generatedAt?: number;
  parentIds?: string[];
  childIds?: string[];
  imageVersion?: number;
  variations?: { id: string; label: string; filePath?: string }[];
}

interface DiskAsset {
  filename: string;
  filePath: string;
  url: string;
  sizeBytes: number;
  modifiedAt: number;
  /** Owner recorded at generation time (pages/api/workspace/scan.ts); null = legacy. */
  ownerProjectId?: string | null;
  meta?: DiskAssetMeta;
}

interface ScanResult {
  assets: DiskAsset[];
  settingsOnDisk: { savedAt: number; settings: Record<string, unknown> } | null;
}

interface DiskCanvasState {
  projectId: string;
  projectName: string;
  savedAt: number;
  viewport: { x: number; y: number; zoom: number };
  items: Array<Record<string, unknown>>;
}

interface DiskLoadResult {
  canvas: DiskCanvasState | null;
  projects: { savedAt: number; projects: Array<Record<string, unknown>> } | null;
  settings: { savedAt: number; settings: Record<string, unknown> } | null;
  blueprints?: { savedAt: number; blueprints: Array<Record<string, unknown>> } | null;
  automations?: { savedAt: number; automations: Array<Record<string, unknown>> } | null;
}

/**
 * Reconciles app state from disk on startup.
 *
 * Priority chain:
 * 1. localStorage (already hydrated by zustand/persist)
 * 2. Disk files (.ars-data/ + public/generated/)
 * 3. Database (existing DB fetch code in useProjectSync)
 *
 * This hook fills in anything localStorage is missing.
 */
// Once per browser-tab session, not per mount (AppShell mounts on every
// /project/[id] visit): the workspace-wide restores run once, and each project's
// adoption pass runs once. sessionStorage survives remounts and reloads in the tab.
const sessionGuard = createSessionGuard(
  typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined' ? window.sessionStorage : null,
  'ars:disk-reconciled',
);

export function useDiskReconciliation() {
  // The project AppShell shows (userStore.currentProject) is the one whose
  // folder fileStore.getProjectGeneratedPath() points at — the same source, so
  // ownership and destination folder can never disagree.
  const projectId = useUserStore((s) => s.currentProject.id);

  useEffect(() => {
    const workspace = sessionGuard.claim('workspace');
    // The project pass is claimed in reconcile(), once the scan is back and the
    // project is confirmed still open: AppShell can mount one render before
    // pages/project/[id] switches currentProject, and that stale id must not
    // use up the real project's pass.
    const project = !!projectId && !sessionGuard.done(`project:${projectId}`);
    if (!workspace && !project) return;
    void reconcile({ workspace });
  }, [projectId]);
}

async function reconcile(run: { workspace: boolean }) {
  const current = useUserStore.getState().currentProject;
  const projectId = current.id || null;
  const projectName = current.name || 'Untitled Project';

  try {
    // Run scan + load in parallel
    const [scanRes, loadRes] = await Promise.all([
      fetch('/api/workspace/scan').then((r) => (r.ok ? r.json() : null)) as Promise<ScanResult | null>,
      fetch(`/api/workspace/load?projectId=${encodeURIComponent(projectId || '')}`).then((r) =>
        r.ok ? r.json() : null,
      ) as Promise<DiskLoadResult | null>,
    ]);

    if (run.workspace) {
      // --- Settings restoration ---
      restoreSettings(scanRes, loadRes);

      // --- Projects list restoration ---
      restoreProjectsList(loadRes);
    }

    // Canvas restoration is retired — stores/pipelineStore.ts's own
    // loadForProject (triggered by components/workshop/WorkshopFlow.tsx on
    // mount) is now the single authoritative loader for a project's
    // Workshop state, from the same .ars-data disk files this hook used to
    // read into the now-removed canvasStore.

    // --- Reconcile generated assets from disk scan ---
    // The project may have changed while the scan was in flight: adopt only
    // into the project that is still open, and only its own files.
    const stillOpen = !!projectId && useUserStore.getState().currentProject.id === projectId;
    const ownPass = stillOpen && sessionGuard.claim(`project:${projectId}`);
    const added = ownPass || run.workspace
      ? reconcileGeneratedAssets(scanRes, ownPass ? projectId : null)
      : 0;

    if (run.workspace) {
      // --- Blueprint + automation restoration ---
      restoreBlueprintsFromDisk(loadRes);
      restoreAutomationsFromDisk(loadRes);
    }

    // Cache to localStorage now that we've reconciled
    if (projectId && stillOpen && added > 0) {
      saveProjectWorkspaceState(projectId, projectName);
    }
  } catch (err) {
    console.warn('[DiskReconciliation] Non-fatal error:', err);
  }
}

function restoreSettings(scan: ScanResult | null, load: DiskLoadResult | null) {
  const settingsStore = useSettingsStore.getState();
  const currentKey = settingsStore.settings?.aiProvider?.apiKey;

  // If we already have an API key in localStorage, skip
  if (currentKey) return;

  const diskSettings = load?.settings?.settings ?? scan?.settingsOnDisk;
  if (!diskSettings) return;

  const ai = (diskSettings as Record<string, unknown>).aiProvider as Record<string, unknown> | undefined;
  if (ai?.apiKey) {
    settingsStore.updateAIProvider(ai as Parameters<typeof settingsStore.updateAIProvider>[0]);
    console.log('[DiskReconciliation] Restored API provider settings from disk');
  }

  const appearance = (diskSettings as Record<string, unknown>).appearance as Record<string, unknown> | undefined;
  if (appearance) {
    settingsStore.updateAppearance(appearance as Parameters<typeof settingsStore.updateAppearance>[0]);
  }
}

function restoreProjectsList(load: DiskLoadResult | null) {
  const diskProjects = load?.projects?.projects;
  if (!Array.isArray(diskProjects) || diskProjects.length === 0) return;

  const store = useProjectsStore.getState();
  const adopted = projectsToAdopt(
    store.projects.map((project) => project.id),
    store.dismissedProjectIds ?? [],
    diskProjects
      .filter((project) => typeof project.id === 'string' && project.id.length > 0)
      .map((project) => ({
        id: project.id as string,
        name: (project.name as string) || 'Untitled',
        modifiedAt: (project.modifiedAt as number) || (project.createdAt as number) || 0,
      })),
  );
  if (adopted.length === 0) return;

  const byId = new Map(diskProjects.map((project) => [project.id as string, project]));
  useProjectsStore.setState((state) => ({
    projects: [
      ...adopted.map((project) => {
        const source = byId.get(project.id);
        return {
          id: project.id,
          name: project.name,
          createdAt: (source?.createdAt as number) || project.modifiedAt || Date.now(),
          modifiedAt: project.modifiedAt || Date.now(),
          assetCount: (source?.assetCount as number) || 0,
          tags: (source?.tags as string[]) || [],
          isFavorite: (source?.isFavorite as boolean) || false,
          thumbnail: typeof source?.thumbnail === 'string' && !source.thumbnail.startsWith('data:')
            ? source.thumbnail
            : undefined,
        };
      }),
      ...state.projects,
    ],
  }));
  console.log(`[DiskReconciliation] Restored ${adopted.length} projects from disk`);
}

/**
 * Lists scanned pictures in the file tree by the ownership rule
 * (lib/storage/reconcileRules.ts `decideAdoption`): own files → the open
 * project's Generated folder; legacy files (no owner) → Library root; other
 * projects' files → nowhere. Never deletes, moves or un-lists anything, so a
 * project that already lists a legacy file keeps it. Returns how many were added.
 */
function reconcileGeneratedAssets(scan: ScanResult | null, projectId: string | null): number {
  if (!scan?.assets?.length) return 0;

  const fileStore = useFileStore.getState();
  const listedNames = new Set<string>();
  for (const a of fileStore.assets.values()) {
    if (a.name) listedNames.add(a.name);
    const tail = a.path?.split('/').pop();
    if (tail) listedNames.add(tail);
  }

  const plan = planAdoption(
    scan.assets.map((d) => ({ filename: d.filename, ownerProjectId: d.ownerProjectId ?? null })),
    {
      projectId,
      projectGeneratedPath: fileStore.getProjectGeneratedPath(),
      libraryPath: WORKSPACE_ROOT_PATHS.library,
      listedNames,
    },
  );
  const byName = new Map(scan.assets.map((d) => [d.filename, d]));

  let added = 0;

  for (const { filename, decision } of plan) {
    if (decision.action === 'skip') continue;
    const diskAsset = byName.get(filename);
    if (!diskAsset) continue;
    const folderPath = decision.folder;

    const meta = diskAsset.meta;
    const assetId = meta?.id || `disk-${diskAsset.filename}`;

    const asset: Asset = {
      id: assetId,
      name: diskAsset.filename,
      type: 'image',
      path: `${folderPath}/${diskAsset.filename}`,
      createdAt: meta?.generatedAt || diskAsset.modifiedAt,
      modifiedAt: diskAsset.modifiedAt,
      thumbnail: diskAsset.url,
      metadata: {
        width: meta?.width,
        height: meta?.height,
        prompt: meta?.prompt,
        model: meta?.model,
        seed: meta?.seed,
      },
    };

    fileStore.addAssetToFolder(asset, folderPath);
    // Adding orphaned disk assets straight into the Workshop pipeline is
    // deliberately NOT done here — pipelineStore.ts owns its own node list
    // authoritatively per project; auto-injecting a node on every app load
    // for any file this scan turns up would create unwanted duplicate nodes
    // over repeated sessions. Users add a file-tree asset to the pipeline
    // explicitly (double-click in the Explorer, or drag onto the canvas).
    added++;
  }

  if (added > 0) {
    console.log(`[DiskReconciliation] Listed ${added} disk assets by owner (project or Library)`);
  }
  return added;
}

function restoreBlueprintsFromDisk(load: DiskLoadResult | null) {
  const store = useBlueprintStore.getState();
  if (store.blueprints.length > 0) return;

  const diskBlueprints = load?.blueprints?.blueprints;
  if (!Array.isArray(diskBlueprints) || diskBlueprints.length === 0) return;

  for (const dbp of diskBlueprints) {
    const id = (dbp.id as string) || `bp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const existing = store.blueprints.find((b) => b.id === id);
    if (!existing) {
      store.addBlueprint({
        id,
        name: (dbp.name as string) || 'Untitled Blueprint',
        description: (dbp.description as string) || undefined,
        category: (dbp.category as 'image' | 'video' | 'audio' | '3d' | 'social' | 'full-pipeline') || 'image',
        nodes: Array.isArray(dbp.nodes) ? (dbp.nodes as Blueprint['nodes']) : [],
        connections: Array.isArray(dbp.connections) ? (dbp.connections as Blueprint['connections']) : [],
        parameters: Array.isArray(dbp.parameters) ? (dbp.parameters as Blueprint['parameters']) : [],
        version: (dbp.version as string) || '1.0.0',
        createdAt: (dbp.createdAt as number) || Date.now(),
        updatedAt: (dbp.updatedAt as number) || Date.now(),
        userId: (dbp.userId as string) || undefined,
        isPublic: (dbp.isPublic as boolean) || false,
      });
    }
  }
  console.log(`[DiskReconciliation] Restored ${diskBlueprints.length} blueprints from disk`);
}

function restoreAutomationsFromDisk(load: DiskLoadResult | null) {
  // Automations are stored in the blueprint store as runs for now
  // Full automation store will be added in Phase 8
  const diskAutomations = load?.automations?.automations;
  if (!Array.isArray(diskAutomations) || diskAutomations.length === 0) return;
  console.log(`[DiskReconciliation] Skipped ${diskAutomations.length} automations (Phase 8)`);
}
