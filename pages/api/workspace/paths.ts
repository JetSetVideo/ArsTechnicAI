/**
 * Cross-platform workspace & global path discovery API.
 *
 * Lists subdirectories and discovers ArsTechnicAI projects under a requested OS path
 * (Windows, macOS, Linux — and reachable from smartphones browsing the host server).
 * Read-only metadata only: returns folder names and project summaries, never raw secrets.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { isSafeId } from '@/lib/security/safePath';
import { mirrorRoot } from '@/lib/storage/oneDriveMirror';
import { readJsonSafe } from '@/lib/storage/readJsonSafe';

export interface QuickRootEntry {
  label: string;
  path: string;
  kind: 'workspace' | 'home' | 'onedrive' | 'drive';
}

export interface SubdirectoryEntry {
  name: string;
  path: string;
  hasProjects: boolean;
}

export interface DiscoveredDiskProject {
  id: string;
  name: string;
  path: string;
  globalPath: string;
  modifiedAt: number;
  assetCount: number;
  source: 'draft' | 'bundle' | 'manifest' | 'folder';
}

export interface WorkspacePathsResponse {
  hostPlatform: NodeJS.Platform;
  separator: string;
  workspaceRoot: string;
  homeDir: string;
  currentPath: string;
  parentPath: string | null;
  exists: boolean;
  error?: string;
  quickRoots: QuickRootEntry[];
  subdirectories: SubdirectoryEntry[];
  discoveredProjects: DiscoveredDiskProject[];
}

const MAX_DIR_ENTRIES = 200;
const PROJECT_MARKER_FILES = new Set([
  'project.arstechnic.json',
  '.arstechnicai-manifest.json',
]);

function toCanonical(fsPath: string): string {
  return fsPath.replace(/\\/g, '/');
}

function resolveRequestedPath(raw: string | undefined, workspaceRoot: string, homeDir: string): string {
  const trimmed = (raw || '').trim().replace(/^["']+|["']+$/g, '');
  if (!trimmed || trimmed === '/projects' || trimmed === '/projects/') {
    return workspaceRoot;
  }
  if (trimmed === '~') return homeDir;
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.resolve(homeDir, trimmed.slice(2));
  }
  // On Windows, `C:` without slash resolves relative to CWD on that drive — normalize to `C:\`
  if (/^[a-zA-Z]:$/.test(trimmed)) {
    return `${trimmed.toUpperCase()}${path.sep}`;
  }
  return path.resolve(trimmed);
}

async function detectWindowsDrives(): Promise<QuickRootEntry[]> {
  if (os.platform() !== 'win32') return [];
  const candidates = ['C', 'D', 'E', 'F', 'G', 'H'];
  const found: QuickRootEntry[] = [];
  await Promise.all(
    candidates.map(async (letter) => {
      const root = `${letter}:\\`;
      try {
        await fs.access(root);
        found.push({ label: `${letter}:\\`, path: `${letter}:/`, kind: 'drive' });
      } catch {
        /* drive unavailable */
      }
    }),
  );
  return found.sort((a, b) => a.label.localeCompare(b.label));
}

async function discoverProjectsInDataDir(dataDir: string, ownerGlobalPath: string): Promise<DiscoveredDiskProject[]> {
  const results: DiscoveredDiskProject[] = [];
  const seenIds = new Set<string>();

  const files = await fs.readdir(dataDir).catch(() => [] as string[]);
  for (const file of files) {
    const match = file.match(/^pipeline-(.+)-draft\.json$/);
    if (!match || !isSafeId(match[1])) continue;
    const id = match[1];
    const full = path.join(dataDir, file);
    const stat = await fs.stat(full).catch(() => null);
    const draft = await readJsonSafe<{ projectName?: string; savedAt?: number; nodes?: unknown[] }>(full);
    if (!draft) continue;
    seenIds.add(id);
    results.push({
      id,
      name: draft.projectName?.trim() || 'Untitled Project',
      path: toCanonical(full),
      globalPath: toCanonical(ownerGlobalPath),
      modifiedAt: draft.savedAt || stat?.mtimeMs || Date.now(),
      assetCount: Array.isArray(draft.nodes) ? draft.nodes.length : 0,
      source: 'draft',
    });
  }

  const projectsFile = await readJsonSafe<Array<{ id?: string; name?: string; modifiedAt?: number; assetCount?: number }>>(
    path.join(dataDir, 'projects.json'),
  );
  if (Array.isArray(projectsFile)) {
    for (const p of projectsFile) {
      if (!p?.id || seenIds.has(p.id)) continue;
      seenIds.add(p.id);
      results.push({
        id: p.id,
        name: p.name?.trim() || 'Untitled Project',
        path: toCanonical(dataDir),
        globalPath: toCanonical(ownerGlobalPath),
        modifiedAt: p.modifiedAt || Date.now(),
        assetCount: p.assetCount || 0,
        source: 'draft',
      });
    }
  }

  return results;
}

async function inspectSubdirectoryForProject(subDirPath: string, name: string): Promise<DiscoveredDiskProject | null> {
  // 1. OneDrive / exported manifest
  const manifest = await readJsonSafe<{ projectId?: string; projectName?: string; updatedAt?: string; assets?: unknown[] }>(
    path.join(subDirPath, '.arstechnicai-manifest.json'),
  );
  if (manifest?.projectId) {
    return {
      id: manifest.projectId,
      name: manifest.projectName?.trim() || name,
      path: toCanonical(subDirPath),
      globalPath: toCanonical(subDirPath),
      modifiedAt: manifest.updatedAt ? Date.parse(manifest.updatedAt) || Date.now() : Date.now(),
      assetCount: Array.isArray(manifest.assets) ? manifest.assets.length : 0,
      source: 'manifest',
    };
  }

  // 2. Project bundle
  const bundle = await readJsonSafe<{ project?: { id?: string; name?: string; modifiedAt?: number }; id?: string; name?: string }>(
    path.join(subDirPath, 'project.arstechnic.json'),
  );
  if (bundle) {
    const id = bundle.project?.id || bundle.id || `disk-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const projName = bundle.project?.name || bundle.name || name;
    const stat = await fs.stat(path.join(subDirPath, 'project.arstechnic.json')).catch(() => null);
    return {
      id,
      name: projName,
      path: toCanonical(subDirPath),
      globalPath: toCanonical(subDirPath),
      modifiedAt: bundle.project?.modifiedAt || stat?.mtimeMs || Date.now(),
      assetCount: 0,
      source: 'bundle',
    };
  }

  return null;
}

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawQuery = Array.isArray(req.query.path) ? req.query.path[0] : req.query.path;
  if (rawQuery && rawQuery.includes('\0')) {
    return res.status(400).json({ error: 'Invalid path' });
  }

  const workspaceRoot = process.cwd();
  const homeDir = os.homedir();
  const hostPlatform = os.platform();
  const separator = path.sep;

  const quickRoots: QuickRootEntry[] = [
    { label: 'Workspace', path: toCanonical(workspaceRoot), kind: 'workspace' },
    { label: 'Home', path: toCanonical(homeDir), kind: 'home' },
  ];

  const oneDriveDir = await mirrorRoot().catch(() => null);
  if (oneDriveDir) {
    quickRoots.push({ label: 'OneDrive / ArsTechnicAI', path: toCanonical(oneDriveDir), kind: 'onedrive' });
  }
  const winDrives = await detectWindowsDrives();
  quickRoots.push(...winDrives);

  const targetFsPath = resolveRequestedPath(rawQuery, workspaceRoot, homeDir);
  const parsedParent = path.dirname(targetFsPath);
  const parentPath = parsedParent !== targetFsPath ? toCanonical(parsedParent) : null;

  try {
    const stat = await fs.stat(targetFsPath);
    if (!stat.isDirectory()) {
      return res.status(200).json({
        hostPlatform,
        separator,
        workspaceRoot: toCanonical(workspaceRoot),
        homeDir: toCanonical(homeDir),
        currentPath: toCanonical(targetFsPath),
        parentPath,
        exists: false,
        error: 'Path is not a directory',
        quickRoots,
        subdirectories: [],
        discoveredProjects: [],
      } satisfies WorkspacePathsResponse);
    }

    const entries = await fs.readdir(targetFsPath, { withFileTypes: true });
    const discoveredProjects: DiscoveredDiskProject[] = [];
    const seenProjectIds = new Set<string>();
    const addProject = (proj: DiscoveredDiskProject) => {
      if (seenProjectIds.has(proj.id)) return;
      seenProjectIds.add(proj.id);
      discoveredProjects.push(proj);
    };

    // Check if this directory itself is a project bundle/manifest or contains .ars-data
    const selfProject = await inspectSubdirectoryForProject(targetFsPath, path.basename(targetFsPath));
    if (selfProject) addProject(selfProject);

    const hasArsData = entries.some((e) => e.isDirectory() && e.name === '.ars-data');
    if (hasArsData) {
      const fromData = await discoverProjectsInDataDir(path.join(targetFsPath, '.ars-data'), targetFsPath);
      fromData.forEach(addProject);
    }

    // Check if the user navigated directly into `.ars-data` (or a folder holding pipeline drafts)
    if (entries.some((e) => e.isFile() && /^pipeline-.+-draft\.json$/.test(e.name))) {
      const directDrafts = await discoverProjectsInDataDir(targetFsPath, targetFsPath);
      directDrafts.forEach(addProject);
    }

    // List immediate subdirectories (skip hidden/system dirs except `.ars-data` already scanned)
    const dirEntries = entries
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
      .slice(0, MAX_DIR_ENTRIES)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

    const subdirectories: SubdirectoryEntry[] = await Promise.all(
      dirEntries.map(async (dir) => {
        const subPath = path.join(targetFsPath, dir.name);
        const childNames = await fs.readdir(subPath).catch(() => [] as string[]);
        const hasMarker = childNames.some(
          (name) => PROJECT_MARKER_FILES.has(name) || name === '.ars-data' || /^pipeline-.+-draft\.json$/.test(name),
        );
        if (hasMarker) {
          const detected = await inspectSubdirectoryForProject(subPath, dir.name);
          if (detected) addProject(detected);
        }
        return {
          name: dir.name,
          path: toCanonical(subPath),
          hasProjects: hasMarker,
        };
      }),
    );

    discoveredProjects.sort((a, b) => b.modifiedAt - a.modifiedAt);

    return res.status(200).json({
      hostPlatform,
      separator,
      workspaceRoot: toCanonical(workspaceRoot),
      homeDir: toCanonical(homeDir),
      currentPath: toCanonical(targetFsPath),
      parentPath,
      exists: true,
      quickRoots,
      subdirectories,
      discoveredProjects,
    } satisfies WorkspacePathsResponse);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    const message =
      code === 'ENOENT' ? 'Folder not found on this device'
        : code === 'EACCES' || code === 'EPERM' ? 'Permission denied for this folder'
          : 'Unable to read folder';

    return res.status(200).json({
      hostPlatform,
      separator,
      workspaceRoot: toCanonical(workspaceRoot),
      homeDir: toCanonical(homeDir),
      currentPath: toCanonical(targetFsPath),
      parentPath,
      exists: false,
      error: message,
      quickRoots,
      subdirectories: [],
      discoveredProjects: [],
    } satisfies WorkspacePathsResponse);
  }
}

export default withPrincipal(handler, { allowLocal: true });
