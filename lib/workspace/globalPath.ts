/**
 * Cross-platform global path utilities and project/asset path grouping.
 *
 * Pure TypeScript (no Node or DOM globals required at import time), so it runs
 * identically in the browser (Windows, macOS, Linux, iOS, Android), SSR, and Vitest.
 */
import type { PlacedAsset } from '@/lib/pipeline/canvasPictures';
import { slugifyProjectName } from '@/utils/project';

export type ClientPlatform = 'windows' | 'mac' | 'linux' | 'ios' | 'android' | 'unknown';

export interface PathSegment {
  label: string;
  path: string;
}

export interface PathProjectRef {
  id: string;
  name: string;
  folderPath?: string;
  globalPath?: string;
}

export interface AssetSubpathGroup {
  path: string;
  displayPath: string;
  label: string;
  assets: PlacedAsset[];
}

export interface AssetProjectGroup {
  id: string;
  kind: 'project' | 'workspace' | 'unassigned';
  title: string;
  projectId?: string;
  canonicalPath: string;
  displayPath: string;
  subpaths: AssetSubpathGroup[];
  assets: PlacedAsset[];
}

const WINDOWS_DRIVE_RE = /^([a-zA-Z]):(?:[\\/]|$)/;
const WINDOWS_UNC_RE = /^(?:\\\\|\/\/)([^\\/]+)[\\/]([^\\/]+)/;
const VIRTUAL_ROOT_PREFIXES = ['/projects', '/imports', '/library', '/prompts', '/generated', '/unassigned'];

export function detectClientPlatform(
  userAgent?: string,
  platform?: string,
  maxTouchPoints?: number,
): ClientPlatform {
  const ua = (userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')).toLowerCase();
  const plat = (platform ?? (typeof navigator !== 'undefined' ? navigator.platform : '')).toLowerCase();
  const touch = maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0);

  if (/\bandroid\b/.test(ua)) return 'android';
  if (/\b(iphone|ipad|ipod)\b/.test(ua) || (plat.includes('mac') && touch > 1)) return 'ios';
  if (/\bwin(dows|32|64|ce)?\b/.test(ua) || plat.includes('win')) return 'windows';
  if (/\bmac(intosh| os x|os)?\b/.test(ua) || plat.includes('mac')) return 'mac';
  if (/\b(linux|x11|cros|ubuntu|fedora|debian)\b/.test(ua) || plat.includes('linux')) return 'linux';
  return 'unknown';
}

export function isMobilePlatform(os: ClientPlatform): boolean {
  return os === 'ios' || os === 'android';
}

export function preferredSeparator(os: ClientPlatform): '\\' | '/' {
  return os === 'windows' ? '\\' : '/';
}

export function isWindowsPath(rawPath: string): boolean {
  if (typeof rawPath !== 'string') return false;
  const trimmed = rawPath.trim().replace(/^["']|["']$/g, '');
  return WINDOWS_DRIVE_RE.test(trimmed) || WINDOWS_UNC_RE.test(trimmed);
}

/**
 * Normalize any user-supplied or OS path into a canonical internal form using `/` separators:
 * - Strips surrounding quotes (Windows Explorer "Copy as path")
 * - `C:\Users\Alice\ArsTechnicAI\projects\` → `C:/Users/Alice/ArsTechnicAI/projects`
 * - `\\server\share\dir\` → `//server/share/dir`
 * - `~\Studio\projects\` → `~/Studio/projects`
 * - `/projects/my-film/` → `/projects/my-film`
 * - `projects/my-film` → `/projects/my-film`
 * - Empty string → `/projects`
 */
export function normalizePathInput(raw: string): string {
  if (typeof raw !== 'string') return '/projects';
  const cleaned = raw.trim().replace(/^["']+|["']+$/g, '').trim();
  if (!cleaned) return '/projects';

  // Windows UNC path: \\server\share\... or //server/share/...
  const uncMatch = cleaned.match(WINDOWS_UNC_RE);
  if (uncMatch) {
    const rest = cleaned
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .split('/')
      .filter(Boolean);
    return `//${rest.join('/')}`;
  }

  // Windows drive path: C:\... or C:/... or C:
  const driveMatch = cleaned.match(WINDOWS_DRIVE_RE);
  if (driveMatch) {
    const drive = driveMatch[1].toUpperCase();
    const afterDrive = cleaned.slice(2).replace(/\\/g, '/').split('/').filter(Boolean);
    return afterDrive.length > 0 ? `${drive}:/${afterDrive.join('/')}` : `${drive}:/`;
  }

  // Browser local folder virtual token: local://FolderName/...
  if (cleaned.startsWith('local://')) {
    const parts = cleaned.slice('local://'.length).replace(/\\/g, '/').split('/').filter(Boolean);
    return parts.length > 0 ? `local://${parts.join('/')}` : '/projects';
  }

  // Home-relative path: ~ or ~/... or ~\...
  if (cleaned === '~' || cleaned.startsWith('~/') || cleaned.startsWith('~\\')) {
    const parts = cleaned.slice(1).replace(/\\/g, '/').split('/').filter(Boolean);
    return parts.length > 0 ? `~/${parts.join('/')}` : '~';
  }

  // POSIX / virtual workspace path
  const slashNorm = cleaned.replace(/\\/g, '/');
  const parts = slashNorm.split('/').filter(Boolean);
  if (parts.length === 0) return '/';
  return `/${parts.join('/')}`;
}

/** True when a canonical path targets a real OS path (drive, UNC, ~, or host path) rather than a virtual workspace folder. */
export function isGlobalOsPath(canonicalPath: string): boolean {
  const norm = normalizePathInput(canonicalPath);
  if (norm.startsWith('local://')) return true;
  if (isWindowsPath(norm)) return true;
  if (norm === '~' || norm.startsWith('~/')) return true;
  if (norm === '/') return true;
  const isVirtual = VIRTUAL_ROOT_PREFIXES.some((prefix) => norm === prefix || norm.startsWith(`${prefix}/`));
  return !isVirtual;
}

/** True when a path represents the default workspace projects root (`/projects` or empty). */
export function isDefaultProjectsRoot(canonicalPath: string, workspaceProjectsRoot?: string): boolean {
  if (typeof canonicalPath !== 'string' || !canonicalPath.trim()) return true;
  const norm = normalizePathInput(canonicalPath);
  if (norm === '/projects') return true;
  if (workspaceProjectsRoot) {
    const rootNorm = normalizePathInput(workspaceProjectsRoot);
    if (pathsEqual(norm, rootNorm)) return true;
    if (pathsEqual(norm, joinCanonicalPath(rootNorm, 'projects'))) return true;
  }
  return false;
}

export function pathsEqual(a: string, b: string): boolean {
  const na = normalizePathInput(a);
  const nb = normalizePathInput(b);
  if (isWindowsPath(na) || isWindowsPath(nb)) {
    return na.toLowerCase() === nb.toLowerCase();
  }
  return na === nb;
}

export function pathStartsWith(candidate: string, prefix: string): boolean {
  const nc = normalizePathInput(candidate);
  const np = normalizePathInput(prefix);
  const ci = isWindowsPath(nc) || isWindowsPath(np);
  const c = ci ? nc.toLowerCase() : nc;
  const p = ci ? np.toLowerCase() : np;
  if (c === p) return true;
  if (p.endsWith('/')) return c.startsWith(p);
  return c.startsWith(`${p}/`);
}

export function joinCanonicalPath(base: string, ...parts: string[]): string {
  const cleanBase = normalizePathInput(base);
  const tail = parts
    .flatMap((part) => (typeof part === 'string' ? part.replace(/\\/g, '/').split('/') : []))
    .filter(Boolean);
  if (tail.length === 0) return cleanBase;
  if (cleanBase === '/' || cleanBase.endsWith(':/')) {
    return `${cleanBase}${tail.join('/')}`;
  }
  return `${cleanBase}/${tail.join('/')}`;
}

/**
 * Format a canonical path for display on the current OS.
 * Windows drive/UNC paths always use `\`. Virtual `/projects/...` paths keep `/` on all platforms
 * unless an OS base path is prepended.
 */
export function formatDisplayPath(
  canonicalPath: string,
  os: ClientPlatform = 'unknown',
  trailingSlash = true,
): string {
  const norm = normalizePathInput(canonicalPath);

  if (norm.startsWith('local://')) {
    const rest = norm.slice('local://'.length);
    const sep = preferredSeparator(os);
    const formatted = rest.split('/').join(sep);
    return trailingSlash ? `${formatted}${sep}` : formatted;
  }

  if (WINDOWS_UNC_RE.test(norm)) {
    const body = norm.slice(2).split('/').join('\\');
    return trailingSlash ? `\\\\${body}\\` : `\\\\${body}`;
  }

  if (WINDOWS_DRIVE_RE.test(norm)) {
    const drive = norm.slice(0, 2);
    const rest = norm.slice(3);
    if (!rest) return `${drive}\\`;
    const joined = `${drive}\\${rest.split('/').join('\\')}`;
    return trailingSlash ? `${joined}\\` : joined;
  }

  if (norm === '~') return trailingSlash ? (os === 'windows' ? '~\\' : '~/') : '~';
  if (norm.startsWith('~/')) {
    const sep = preferredSeparator(os);
    const rest = norm.slice(2).split('/').join(sep);
    return trailingSlash ? `~${sep}${rest}${sep}` : `~${sep}${rest}`;
  }

  if (norm === '/') return '/';
  return trailingSlash ? `${norm}/` : norm;
}

/** Break any canonical path (Windows, UNC, macOS, Linux, ~, local://, virtual) into clickable breadcrumbs. */
export function parseBreadcrumbs(canonicalPath: string): PathSegment[] {
  const norm = normalizePathInput(canonicalPath);

  if (norm.startsWith('local://')) {
    const parts = norm.slice('local://'.length).split('/').filter(Boolean);
    const segments: PathSegment[] = [];
    let acc = 'local://';
    parts.forEach((part, idx) => {
      acc = idx === 0 ? `local://${part}` : `${acc}/${part}`;
      segments.push({ label: part, path: acc });
    });
    return segments;
  }

  const unc = norm.match(WINDOWS_UNC_RE);
  if (unc) {
    const parts = norm.slice(2).split('/').filter(Boolean);
    const rootPath = `//${parts[0]}/${parts[1]}`;
    const segments: PathSegment[] = [{ label: `\\\\${parts[0]}\\${parts[1]}`, path: rootPath }];
    let acc = rootPath;
    for (let i = 2; i < parts.length; i += 1) {
      acc = `${acc}/${parts[i]}`;
      segments.push({ label: parts[i], path: acc });
    }
    return segments;
  }

  const drive = norm.match(WINDOWS_DRIVE_RE);
  if (drive) {
    const driveRoot = `${drive[1].toUpperCase()}:/`;
    const segments: PathSegment[] = [{ label: `${drive[1].toUpperCase()}:\\`, path: driveRoot }];
    const parts = norm.slice(3).split('/').filter(Boolean);
    let acc = driveRoot;
    for (const part of parts) {
      acc = acc.endsWith('/') ? `${acc}${part}` : `${acc}/${part}`;
      segments.push({ label: part, path: acc });
    }
    return segments;
  }

  if (norm === '~' || norm.startsWith('~/')) {
    const segments: PathSegment[] = [{ label: '~', path: '~' }];
    const parts = norm === '~' ? [] : norm.slice(2).split('/').filter(Boolean);
    let acc = '~';
    for (const part of parts) {
      acc = `${acc}/${part}`;
      segments.push({ label: part, path: acc });
    }
    return segments;
  }

  if (norm === '/') return [{ label: '/', path: '/' }];

  const parts = norm.split('/').filter(Boolean);
  const segments: PathSegment[] = [];
  if (isGlobalOsPath(norm)) {
    segments.push({ label: '/', path: '/' });
  }
  let acc = '';
  for (const part of parts) {
    acc = `${acc}/${part}`;
    segments.push({ label: part, path: acc });
  }
  return segments;
}

/** Parent directory of a canonical path, or null if already at root. */
export function parentPathOf(canonicalPath: string): string | null {
  const norm = normalizePathInput(canonicalPath);
  if (norm === '/' || norm === '~' || norm === '/projects') return null;
  if (/^[A-Z]:\/$/.test(norm)) return null;
  if (norm.startsWith('local://')) {
    const parts = norm.slice('local://'.length).split('/').filter(Boolean);
    if (parts.length <= 1) return '/projects';
    return `local://${parts.slice(0, -1).join('/')}`;
  }
  const unc = norm.match(WINDOWS_UNC_RE);
  if (unc) {
    const parts = norm.slice(2).split('/').filter(Boolean);
    if (parts.length <= 2) return null;
    return `//${parts.slice(0, -1).join('/')}`;
  }
  const drive = norm.match(WINDOWS_DRIVE_RE);
  if (drive) {
    const parts = norm.slice(3).split('/').filter(Boolean);
    if (parts.length <= 1) return `${drive[1].toUpperCase()}:/`;
    return `${drive[1].toUpperCase()}:/${parts.slice(0, -1).join('/')}`;
  }
  if (norm.startsWith('~/')) {
    const parts = norm.slice(2).split('/').filter(Boolean);
    if (parts.length <= 1) return '~';
    return `~/${parts.slice(0, -1).join('/')}`;
  }
  const parts = norm.split('/').filter(Boolean);
  if (parts.length <= 1) return '/';
  return `/${parts.slice(0, -1).join('/')}`;
}

/** Virtual workspace folder path for a project (`/projects/<slug>` unless overridden). */
export function virtualProjectPath(project: Pick<PathProjectRef, 'name' | 'folderPath'>): string {
  if (project.folderPath && project.folderPath.trim()) {
    return normalizePathInput(project.folderPath);
  }
  const slug = slugifyProjectName(project.name) || 'untitled-project';
  return `/projects/${slug}`;
}

/** Full display path for a project, combining the active global root if one is set. */
export function resolveProjectDisplayPath(
  project: Pick<PathProjectRef, 'name' | 'folderPath' | 'globalPath'>,
  activeGlobalRoot?: string,
  os: ClientPlatform = 'unknown',
): string {
  const slug = slugifyProjectName(project.name) || 'untitled-project';
  if (project.globalPath && isGlobalOsPath(project.globalPath)) {
    return formatDisplayPath(project.globalPath, os, true);
  }
  if (activeGlobalRoot && isGlobalOsPath(activeGlobalRoot)) {
    return formatDisplayPath(joinCanonicalPath(activeGlobalRoot, slug), os, true);
  }
  return formatDisplayPath(virtualProjectPath(project), os, true);
}

/**
 * Decide whether a project belongs in the currently browsed path.
 * - Default root (`/projects` or server workspace root): shows all default-workspace projects.
 * - Virtual subpath (`/projects/<slug>` or `/projects/<folder>`): matches by folderPath, slug, or id.
 * - Custom OS global path (`C:\Studio`, `/Volumes/SSD/Projects`, `local://...`): matches projects
 *   whose `globalPath` lives under that path (or whose id is in `discoveredIds`).
 */
export function projectMatchesPath(
  project: PathProjectRef,
  activePath: string,
  options: { workspaceRoot?: string; discoveredIds?: ReadonlySet<string> } = {},
): boolean {
  const norm = normalizePathInput(activePath);
  const { workspaceRoot, discoveredIds } = options;

  // Default workspace projects root shows default projects (no custom globalPath, or inside workspaceRoot)
  if (isDefaultProjectsRoot(norm, workspaceRoot)) {
    if (!project.globalPath) return true;
    if (workspaceRoot && pathStartsWith(project.globalPath, workspaceRoot)) return true;
    return pathsEqual(project.globalPath, '/projects') || pathStartsWith(project.globalPath, '/projects');
  }

  // Virtual path inside /projects/...
  if (pathStartsWith(norm, '/projects')) {
    const vPath = virtualProjectPath(project);
    if (pathsEqual(vPath, norm) || pathStartsWith(vPath, norm)) return true;
    const slug = slugifyProjectName(project.name);
    const tail = norm.slice('/projects/'.length).toLowerCase();
    return tail === project.id.toLowerCase() || tail === slug.toLowerCase() || tail === project.name.toLowerCase();
  }

  // Real global OS path or local:// folder
  if (discoveredIds?.has(project.id)) return true;
  if (project.globalPath) {
    return pathsEqual(project.globalPath, norm) || pathStartsWith(project.globalPath, norm);
  }
  return false;
}

export function pathPlaceholderForPlatform(os: ClientPlatform): string {
  switch (os) {
    case 'windows': return 'C:\\Users\\you\\Projects or /projects/';
    case 'mac': return '~/Projects, /Users/you/Projects, or /projects/';
    case 'linux': return '~/projects, /home/you/projects, or /projects/';
    case 'ios':
    case 'android': return '/projects/ or server path…';
    default: return '/projects/ or global folder path…';
  }
}

// ── Asset grouping by Project & Path ─────────────────────────────────────────

function parentFolderPath(rawPath: string): string {
  if (!rawPath) return '/unassigned';
  const norm = normalizePathInput(rawPath);
  const idx = norm.lastIndexOf('/');
  if (idx <= 0) return '/';
  return norm.slice(0, idx);
}

function subpathLabel(folderPath: string, projectRoot: string): string {
  if (folderPath.endsWith('/~canvas') || folderPath.endsWith('/canvas')) return 'Canvas';
  if (pathsEqual(folderPath, projectRoot)) return 'Project root';
  if (pathStartsWith(folderPath, projectRoot)) {
    const rel = folderPath.slice(projectRoot.length).replace(/^\/+/, '');
    if (!rel) return 'Project root';
    return rel
      .split('/')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' / ');
  }
  const parts = folderPath.split('/').filter(Boolean);
  const last = parts[parts.length - 1] || 'Files';
  return last.charAt(0).toUpperCase() + last.slice(1);
}

function titleCaseFolder(segment: string): string {
  if (!segment) return 'Workspace';
  return segment.charAt(0).toUpperCase() + segment.slice(1);
}

/**
 * Organize a list of assets into structured groups keyed by their project and folder path.
 * Order:
 *  1. Project groups (most recently modified asset first)
 *  2. Shared workspace folder groups (/imports, /library, /prompts, /generated, etc.)
 *  3. Unassigned / No project group (at the end)
 */
export function groupAssetsByProjectAndPath(
  assets: PlacedAsset[],
  projects: PathProjectRef[],
  options: { activeGlobalRoot?: string; os?: ClientPlatform } = {},
): AssetProjectGroup[] {
  if (!Array.isArray(assets) || assets.length === 0) return [];
  const safeProjects = Array.isArray(projects) ? projects : [];
  const { activeGlobalRoot, os = 'unknown' } = options;
  const projectById = new Map<string, PathProjectRef>();
  const projectBySlug = new Map<string, PathProjectRef>();

  for (const project of safeProjects) {
    projectById.set(project.id, project);
    const slug = slugifyProjectName(project.name);
    if (slug && !projectBySlug.has(slug)) projectBySlug.set(slug, project);
  }

  interface MutableGroup {
    id: string;
    kind: 'project' | 'workspace' | 'unassigned';
    title: string;
    projectId?: string;
    canonicalPath: string;
    displayPath: string;
    latestModified: number;
    subpathMap: Map<string, { path: string; displayPath: string; label: string; assets: PlacedAsset[] }>;
    assets: PlacedAsset[];
  }

  const groups = new Map<string, MutableGroup>();

  const ensureGroup = (
    key: string,
    init: Omit<MutableGroup, 'latestModified' | 'subpathMap' | 'assets'>,
  ): MutableGroup => {
    const existing = groups.get(key);
    if (existing) return existing;
    const created: MutableGroup = {
      ...init,
      latestModified: 0,
      subpathMap: new Map(),
      assets: [],
    };
    groups.set(key, created);
    return created;
  };

  for (const asset of assets) {
    const rawPath = asset.path || '';
    let matchedProject: PathProjectRef | undefined;
    let folderPath = '';

    // 1. Live canvas asset: canvas://<projectId>/<nodeId>
    if (rawPath.startsWith('canvas://')) {
      const pid = rawPath.slice('canvas://'.length).split('/')[0];
      matchedProject = (pid ? projectById.get(pid) : undefined)
        ?? (asset.metadata?.projectIds?.map((id) => projectById.get(id)).find(Boolean));
      const base = matchedProject ? virtualProjectPath(matchedProject) : `/projects/${pid || 'unknown'}`;
      folderPath = `${base}/canvas`;
    }
    // 2. Real project folder path: /projects/<slug>/...
    else if (rawPath.startsWith('/projects/')) {
      const slug = rawPath.split('/').filter(Boolean)[1] || '';
      matchedProject = projectBySlug.get(slug)
        ?? projectById.get(slug)
        ?? asset.metadata?.projectIds?.map((id) => projectById.get(id)).find(Boolean);
      folderPath = parentFolderPath(rawPath);
    }
    // 3. Explicit project linkage via metadata.projectIds
    else if (asset.metadata?.projectIds?.length) {
      matchedProject = asset.metadata.projectIds.map((id) => projectById.get(id)).find(Boolean);
      folderPath = rawPath.startsWith('/') ? parentFolderPath(rawPath) : '';
    }

    const isUnassigned = !matchedProject && (
      asset.placeLabel === 'No project'
      || rawPath.startsWith('/unassigned/')
      || rawPath.startsWith('/projects/')
    );

    let group: MutableGroup;
    let effectiveSubpath: string;
    let effectiveSubLabel: string;

    if (matchedProject) {
      const projVirtualRoot = virtualProjectPath(matchedProject);
      const displayRoot = resolveProjectDisplayPath(matchedProject, activeGlobalRoot, os);
      effectiveSubpath = folderPath || projVirtualRoot;
      effectiveSubLabel = subpathLabel(effectiveSubpath, projVirtualRoot);
      group = ensureGroup(`project:${matchedProject.id}`, {
        id: `project:${matchedProject.id}`,
        kind: 'project',
        title: matchedProject.name,
        projectId: matchedProject.id,
        canonicalPath: projVirtualRoot,
        displayPath: displayRoot,
      });
    } else if (isUnassigned) {
      effectiveSubpath = rawPath.startsWith('/projects/') ? parentFolderPath(rawPath) : '/unassigned';
      effectiveSubLabel = rawPath.startsWith('/projects/')
        ? effectiveSubpath.split('/').filter(Boolean).slice(1).join(' / ') || 'Orphaned'
        : 'Not on a current project';
      group = ensureGroup('unassigned', {
        id: 'unassigned',
        kind: 'unassigned',
        title: 'No Project',
        canonicalPath: '/unassigned',
        displayPath: formatDisplayPath('/unassigned', os, true),
      });
    } else {
      const topFolder = rawPath.startsWith('/')
        ? `/${rawPath.split('/').filter(Boolean)[0] || 'library'}`
        : `/${(asset.placeLabel || 'library').toLowerCase()}`;
      const folderName = titleCaseFolder(topFolder.slice(1));
      effectiveSubpath = rawPath.startsWith('/') ? parentFolderPath(rawPath) : topFolder;
      effectiveSubLabel = subpathLabel(effectiveSubpath, topFolder);
      group = ensureGroup(`workspace:${topFolder}`, {
        id: `workspace:${topFolder}`,
        kind: 'workspace',
        title: folderName,
        canonicalPath: topFolder,
        displayPath: formatDisplayPath(topFolder, os, true),
      });
    }

    group.assets.push(asset);
    const modifiedAt = typeof asset.modifiedAt === 'number' && Number.isFinite(asset.modifiedAt) ? asset.modifiedAt : 0;
    if (modifiedAt > group.latestModified) {
      group.latestModified = modifiedAt;
    }

    const existingSub = group.subpathMap.get(effectiveSubpath);
    if (existingSub) {
      existingSub.assets.push(asset);
    } else {
      group.subpathMap.set(effectiveSubpath, {
        path: effectiveSubpath,
        displayPath: formatDisplayPath(effectiveSubpath, os, true),
        label: effectiveSubLabel,
        assets: [asset],
      });
    }
  }

  const kindRank: Record<MutableGroup['kind'], number> = {
    project: 0,
    workspace: 1,
    unassigned: 2,
  };

  return Array.from(groups.values())
    .sort((a, b) => {
      if (kindRank[a.kind] !== kindRank[b.kind]) return kindRank[a.kind] - kindRank[b.kind];
      if (b.latestModified !== a.latestModified) return b.latestModified - a.latestModified;
      return a.title.localeCompare(b.title);
    })
    .map((g) => ({
      id: g.id,
      kind: g.kind,
      title: g.title,
      projectId: g.projectId,
      canonicalPath: g.canonicalPath,
      displayPath: g.displayPath,
      assets: g.assets,
      subpaths: Array.from(g.subpathMap.values()).sort((a, b) => a.path.localeCompare(b.path)),
    }));
}
