import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import type { FileNode, Asset, ImageAsset } from '@/types';
import { projectPathFromName } from '@/utils/project';
import {
  STORAGE_KEYS,
  WORKSPACE_DEFAULTS,
  WORKSPACE_PROTECTED_PATHS,
  WORKSPACE_ROOT_NAMES,
  WORKSPACE_ROOT_PATHS,
} from '@/constants/workspace';

// ════════════════════════════════════════════════════════════════════════════
// FILE STORE - Manages file tree and assets
// ════════════════════════════════════════════════════════════════════════════

interface FileState {
  rootNodes: FileNode[];
  assets: Map<string, Asset>;
  selectedPath: string | null;
  expandedPaths: Set<string>;
  currentProjectPath: string;

  // File operations
  setRootNodes: (nodes: FileNode[]) => void;
  addAsset: (asset: Asset) => void;
  addAssetToFolder: (asset: Asset, folderPath: string) => void;
  updateAsset: (id: string, updates: Partial<Asset>) => void;
  removeAsset: (id: string) => void;
  getAsset: (id: string) => Asset | undefined;
  findPromptAsset: (promptText: string) => Asset | undefined;
  createPromptAsset: (promptText: string) => Asset;
  getAssetsByLineage: (lineageId: string) => Asset[];
  getAssetsByParentId: (parentAssetId: string) => Asset[];

  // Folder operations
  addFileToFolder: (folderPath: string, fileName: string, asset: Asset) => FileNode | null;
  createFolder: (parentPath: string, name: string) => FileNode | null;
  ensureFolderExists: (path: string, name: string) => void;
  findNodeByPath: (path: string) => FileNode | null;
  deleteNode: (path: string) => boolean;
  renameNode: (path: string, newName: string) => boolean;
  moveNode: (sourcePath: string, targetFolderPath: string) => boolean;

  // Navigation
  selectPath: (path: string | null) => void;
  toggleExpanded: (path: string) => void;
  expandPath: (path: string) => void;
  collapsePath: (path: string) => void;

  // Project management
  setCurrentProject: (projectName: string, projectId?: string) => void;
  switchToProject: (projectName: string, projectId?: string) => void;
  getProjectGeneratedPath: () => string;
  saveProjectFileState: (projectId: string, projectName: string) => void;
  loadProjectFileState: (projectId: string, projectName: string) => boolean;
  exportProjectFileState: (projectName: string) => SavedProjectFileState;
  applyProjectFileState: (projectName: string, snapshot: SavedProjectFileState) => void;

  // File import from browser
  importFiles: (files: FileList) => Promise<ImageAsset[]>;
  importSourceFiles: (files: FileList, target: 'imports' | 'library') => Promise<Asset[]>;

  // Import local files by reference (no copy)
  importLocalFiles: (files: File[]) => Promise<Asset[]>;

  // Asset tracking
  trackAssetUsage: (assetId: string) => void;
  associateAssetWithProject: (assetId: string, projectId: string) => void;
  dissociateAssetFromProject: (assetId: string, projectId: string) => void;
  getProjectsForAsset: (assetId: string) => string[];

  // Initialize structure
  initializeFileStructure: (projectName?: string) => void;
}

export interface SavedProjectFileState {
  projectPath: string;
  projectNode: FileNode;
  projectAssets: [string, Asset][];
  selectedPath: string | null;
  expandedPaths: string[];
  savedAt: number;
}

// Helper to create file node
const createFileNode = (
  name: string,
  type: 'file' | 'folder',
  path: string,
  asset?: Asset
): FileNode => ({
  id: uuidv4(),
  name,
  type,
  path,
  children: type === 'folder' ? [] : undefined,
  expanded: false,
  asset,
});

const createProjectFolderNode = (projectName: string, projectPath: string): FileNode => ({
  id: uuidv4(),
  name: projectName,
  type: 'folder',
  path: projectPath,
  children: [
    {
      id: uuidv4(),
      name: 'Generated',
      type: 'folder',
      path: `${projectPath}/generated`,
      children: [],
      expanded: true,
    },
    {
      id: uuidv4(),
      name: 'Exports',
      type: 'folder',
      path: `${projectPath}/exports`,
      children: [],
      expanded: false,
    },
  ],
  expanded: true,
});

const FILE_STATES_STORAGE_KEY = STORAGE_KEYS.fileStates;
const SHARED_ASSET_PREFIXES = [
  `${WORKSPACE_ROOT_PATHS.library}/`,
  `${WORKSPACE_ROOT_PATHS.imports}/`,
  `${WORKSPACE_ROOT_PATHS.prompts}/`,
];

function projectFileStateKey(projectId: string): string {
  return `${FILE_STATES_STORAGE_KEY}:${projectId}`;
}

/**
 * Per-project file-state storage. Previously this read/wrote ONE combined
 * blob under a single key holding every project's state — meaning saving one
 * project's file tree meant JSON.parse+JSON.stringify-ing every OTHER
 * project's state too, on every autosave tick, forever growing with the
 * user's total project history. Each project now gets its own key.
 */
function readProjectFileState(projectId: string): SavedProjectFileState | null {
  try {
    const raw = localStorage.getItem(projectFileStateKey(projectId));
    if (raw) return JSON.parse(raw);
    // One-time fallback for state saved before the per-project key migration.
    const legacyRaw = localStorage.getItem(FILE_STATES_STORAGE_KEY);
    if (!legacyRaw) return null;
    const legacyStates = JSON.parse(legacyRaw) as Record<string, SavedProjectFileState>;
    return legacyStates[projectId] ?? null;
  } catch {
    return null;
  }
}

function saveProjectFileStateRaw(projectId: string, snapshot: SavedProjectFileState) {
  try {
    localStorage.setItem(projectFileStateKey(projectId), JSON.stringify(snapshot));
  } catch (error) {
    console.warn('[FileStore] Failed to persist project file state:', error);
  }
}

/**
 * Store an imported picture as a file (/api/import/picture → /generated/imp-….webp)
 * and return its URL. Assets persist to localStorage (~5 MB for the whole app):
 * one base64 photo there threw QuotaExceededError on import. null = server
 * unavailable; the caller then keeps only a thumbnail.
 */
export async function uploadImportedPicture(file: File): Promise<string | null> {
  try {
    const resp = await fetch('/api/import/picture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'x-ars-name': encodeURIComponent(file.name) },
      body: file,
    });
    if (!resp.ok) return null;
    const data = await resp.json().catch(() => ({}));
    return typeof data?.url === 'string' ? data.url : null;
  } catch {
    return null;
  }
}

/** Inline pictures larger than this never go to localStorage (thumbnails are ~20-60 KB). */
const MAX_PERSISTED_INLINE = 200_000;

/** Drop big data: URLs from persisted assets; files and URLs stay. */
export function slimAssetsForStorage(entries: [string, unknown][], force = false): [string, unknown][] {
  return entries.map(([id, raw]) => {
    const a = raw as Record<string, unknown>;
    if (!a || typeof a !== 'object') return [id, raw];
    const big = (v: unknown) => typeof v === 'string' && v.startsWith('data:') && (force || v.length > MAX_PERSISTED_INLINE);
    if (!big(a.dataUrl) && !big(a.thumbnail)) return [id, raw];
    const slim = { ...a };
    if (big(slim.dataUrl)) delete slim.dataUrl;
    if (big(slim.thumbnail)) delete slim.thumbnail;
    return [id, slim];
  });
}

/** Downscales a data URL to a small JPEG thumbnail (matches the video-import
 *  thumbnail path) instead of storing the full-resolution image a second
 *  time under `thumbnail` — halves the persisted size of every image asset. */
function createImageThumbnail(dataUrl: string, maxDim = 320): Promise<string> {
  return new Promise((resolve) => {
    try {
      const img = new window.Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) { resolve(dataUrl); return; }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.75));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    } catch {
      resolve(dataUrl);
    }
  });
}

const normalizePath = (path: string) => path.replace(/\/+/g, '/').replace(/\/$/, '') || '/';

/** A display name may use any extension, including .pn. It may not be a path. */
const isSafeDisplayName = (name: string) => {
  if (!name || name === '.' || name === '..') return false;
  return !/[\\/\u0000-\u001f\u007f]/.test(name);
};

const rewritePathPrefix = (nodePath: string, from: string, to: string) => {
  if (nodePath === from) return to;
  if (nodePath.startsWith(`${from}/`)) return `${to}${nodePath.slice(from.length)}`;
  return nodePath;
};

const getParentPath = (path: string) => {
  const normalized = normalizePath(path);
  if (normalized === '/') return '/';
  const parts = normalized.split('/');
  parts.pop();
  const parent = parts.join('/');
  return parent || '/';
};

const getBaseName = (path: string) => {
  const normalized = normalizePath(path);
  if (normalized === '/') return '/';
  const parts = normalized.split('/');
  return parts[parts.length - 1] || '';
};

const findNodeByPathInTree = (nodes: FileNode[], targetPath: string): FileNode | null => {
  const normalizedTarget = normalizePath(targetPath);
  for (const node of nodes) {
    if (normalizePath(node.path) === normalizedTarget) return node;
    if (node.children) {
      const found = findNodeByPathInTree(node.children, normalizedTarget);
      if (found) return found;
    }
  }
  return null;
};

const listDescendantNodes = (node: FileNode): FileNode[] => {
  const out: FileNode[] = [node];
  (node.children || []).forEach((child) => out.push(...listDescendantNodes(child)));
  return out;
};

export const useFileStore = create<FileState>()(
  persist(
    (set, get) => ({
      rootNodes: [],
      assets: new Map(),
      selectedPath: null,
      expandedPaths: new Set(),
      currentProjectPath: projectPathFromName(WORKSPACE_DEFAULTS.projectName),

      setRootNodes: (nodes) => set({ rootNodes: nodes }),

      addAsset: (asset) => {
        set((state) => {
          const newAssets = new Map(state.assets);
          newAssets.set(asset.id, asset);
          return { assets: newAssets };
        });
      },

      // Add asset and also add it to the folder tree
      addAssetToFolder: (asset, folderPath) => {
        // First add to assets map
        get().addAsset(asset);
        
        // Then add to the tree
        get().addFileToFolder(folderPath, asset.name, asset);
      },

      updateAsset: (id, updates) => {
        set((state) => {
          const newAssets = new Map(state.assets);
          const existing = newAssets.get(id);
          if (!existing) return state;
          const updated = { ...existing, ...updates, modifiedAt: Date.now() };
          newAssets.set(id, updated);
          // Sync the embedded FileNode.asset reference so the tree stays in sync
          const syncNodeAsset = (nodes: FileNode[]): FileNode[] =>
            nodes.map((node) => ({
              ...node,
              asset: node.asset?.id === id ? updated : node.asset,
              children: node.children ? syncNodeAsset(node.children) : node.children,
            }));
          return { assets: newAssets, rootNodes: syncNodeAsset(state.rootNodes) };
        });
      },

      removeAsset: (id) => {
        set((state) => {
          const newAssets = new Map(state.assets);
          newAssets.delete(id);
          return { assets: newAssets };
        });
      },

      getAsset: (id) => get().assets.get(id),

      findPromptAsset: (promptText) => {
        const normalized = promptText.trim();
        if (!normalized) return undefined;
        return Array.from(get().assets.values()).find(
          (asset) =>
            asset.type === 'prompt' &&
            typeof asset.metadata?.prompt === 'string' &&
            asset.metadata.prompt.trim() === normalized
        );
      },

      createPromptAsset: (promptText) => {
        const normalized = promptText.trim();
        const promptAsset: Asset = {
          id: uuidv4(),
          name: normalized.slice(0, 60) || 'Untitled Prompt',
          type: 'prompt',
          path: `/prompts/${normalized.slice(0, 60).replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'prompt'}.txt`,
          createdAt: Date.now(),
          modifiedAt: Date.now(),
          metadata: {
            prompt: normalized,
            mimeType: 'text/plain',
            source: 'generated',
            usageCount: 0,
            projectIds: [],
            variationIds: [],
            childAssetIds: [],
          },
        };

        get().ensureFolderExists('/prompts', 'Prompts');
        get().addAssetToFolder(promptAsset, '/prompts');

        return promptAsset;
      },

      getAssetsByLineage: (lineageId) => {
        if (!lineageId) return [];
        return Array.from(get().assets.values()).filter(
          (asset) => asset.metadata?.lineageId === lineageId
        );
      },

      getAssetsByParentId: (parentAssetId) => {
        if (!parentAssetId) return [];
        return Array.from(get().assets.values()).filter(
          (asset) => asset.metadata?.parentAssetId === parentAssetId
        );
      },

      // Add a file to a specific folder in the tree
      addFileToFolder: (folderPath, fileName, asset) => {
        const fileNode = createFileNode(fileName, 'file', `${folderPath}/${fileName}`, asset);
        
        set((state) => {
          const updateTree = (nodes: FileNode[]): FileNode[] => {
            return nodes.map((node) => {
              if (node.path === folderPath && node.type === 'folder') {
                // Found the folder, add the file
                const existingChildren = node.children || [];
                // Check if file already exists
                const exists = existingChildren.some(c => c.name === fileName);
                if (exists) {
                  // Update existing file
                  return {
                    ...node,
                    children: existingChildren.map(c => 
                      c.name === fileName ? { ...c, asset } : c
                    ),
                  };
                }
                return {
                  ...node,
                  children: [...existingChildren, fileNode],
                };
              }
              if (node.children) {
                return { ...node, children: updateTree(node.children) };
              }
              return node;
            });
          };

          return { rootNodes: updateTree(state.rootNodes) };
        });

        // Auto-expand the folder
        get().expandPath(folderPath);
        
        return fileNode;
      },

      // Create a new folder
      createFolder: (parentPath, name) => {
        const folderPath = parentPath ? `${parentPath}/${name}` : `/${name}`;
        const folder = createFileNode(name, 'folder', folderPath);

        set((state) => {
          if (!parentPath || parentPath === '/') {
            // Add to root
            return { rootNodes: [...state.rootNodes, folder] };
          }

          const updateChildren = (nodes: FileNode[]): FileNode[] => {
            return nodes.map((node) => {
              if (node.path === parentPath && node.type === 'folder') {
                return {
                  ...node,
                  children: [...(node.children || []), folder],
                };
              }
              if (node.children) {
                return { ...node, children: updateChildren(node.children) };
              }
              return node;
            });
          };

          return { rootNodes: updateChildren(state.rootNodes) };
        });

        return folder;
      },

      // Ensure a folder exists in the tree
      ensureFolderExists: (path, name) => {
        const { rootNodes } = get();
        
        const findFolder = (nodes: FileNode[], targetPath: string): FileNode | null => {
          for (const node of nodes) {
            if (node.path === targetPath) return node;
            if (node.children) {
              const found = findFolder(node.children, targetPath);
              if (found) return found;
            }
          }
          return null;
        };

        if (!findFolder(rootNodes, path)) {
          // Folder doesn't exist, create it
          const parentPath = path.split('/').slice(0, -1).join('/') || '/';
          get().createFolder(parentPath, name);
        }
      },

      findNodeByPath: (path) => {
        return findNodeByPathInTree(get().rootNodes, path);
      },

      deleteNode: (path) => {
        const targetPath = normalizePath(path);
        if (WORKSPACE_PROTECTED_PATHS.has(targetPath)) {
          return false;
        }

        const sourceNode = findNodeByPathInTree(get().rootNodes, targetPath);
        if (!sourceNode) return false;
        const descendantAssetIds = listDescendantNodes(sourceNode)
          .map((node) => node.asset?.id)
          .filter((id): id is string => Boolean(id));

        let removed = false;
        set((state) => {
          const removeFromTree = (nodes: FileNode[]): FileNode[] =>
            nodes
              .filter((node) => {
                const keep = normalizePath(node.path) !== targetPath;
                if (!keep) removed = true;
                return keep;
              })
              .map((node) =>
                node.children ? { ...node, children: removeFromTree(node.children) } : node
              );

          const nextAssets = new Map(state.assets);
          descendantAssetIds.forEach((id) => nextAssets.delete(id));

          const nextSelectedPath =
            state.selectedPath && state.selectedPath.startsWith(targetPath)
              ? null
              : state.selectedPath;

          const nextExpanded = new Set(
            Array.from(state.expandedPaths).filter((p) => !p.startsWith(targetPath))
          );

          return {
            rootNodes: removeFromTree(state.rootNodes),
            assets: nextAssets,
            selectedPath: nextSelectedPath,
            expandedPaths: nextExpanded,
          };
        });

        return removed;
      },

      renameNode: (path, newName) => {
        const targetPath = normalizePath(path);
        const safeName = newName.trim();
        if (!isSafeDisplayName(safeName) || targetPath === '/') return false;
        if (WORKSPACE_PROTECTED_PATHS.has(targetPath)) return false;
        const projectPath = get().currentProjectPath;
        if (targetPath === `${projectPath}/generated` || targetPath === `${projectPath}/exports`) return false;

        const sourceNode = findNodeByPathInTree(get().rootNodes, targetPath);
        if (!sourceNode) return false;

        const parentPath = getParentPath(targetPath);
        const nextPath = normalizePath(`${parentPath}/${safeName}`);
        if (nextPath === targetPath) return true;
        if (findNodeByPathInTree(get().rootNodes, nextPath)) return false;

        const descendants = listDescendantNodes(sourceNode);
        const renamedAssetIds = new Set(
          descendants.filter((node) => node.asset?.id).map((node) => node.asset!.id)
        );

        let renamed = false;
        set((state) => {
          const renameInTree = (nodes: FileNode[]): FileNode[] =>
            nodes.map((node) => {
              const nodePath = normalizePath(node.path);
              if (nodePath === targetPath || nodePath.startsWith(`${targetPath}/`)) {
                renamed = true;
                const updatedPath = rewritePathPrefix(nodePath, targetPath, nextPath);
                const updatedAsset = node.asset
                  ? {
                      ...node.asset,
                      // Update name only for the directly renamed node. Type, thumbnail, and bytes stay.
                      name: nodePath === targetPath ? safeName : node.asset.name,
                      path: rewritePathPrefix(normalizePath(node.asset.path), targetPath, nextPath),
                      modifiedAt: Date.now(),
                    }
                  : undefined;
                return {
                  ...node,
                  name: nodePath === targetPath ? safeName : getBaseName(updatedPath),
                  path: updatedPath,
                  asset: updatedAsset,
                  children: node.children ? renameInTree(node.children) : node.children,
                };
              }
              return node.children
                ? { ...node, children: renameInTree(node.children) }
                : node;
            });

          const nextRoot = renameInTree(state.rootNodes);
          const nextAssets = new Map(state.assets);
          const syncRenamedAssetsFromTree = (nodes: FileNode[]) => {
            for (const node of nodes) {
              if (node.asset && renamedAssetIds.has(node.asset.id)) {
                nextAssets.set(node.asset.id, node.asset);
              }
              if (node.children) syncRenamedAssetsFromTree(node.children);
            }
          };
          syncRenamedAssetsFromTree(nextRoot);

          const nextExpanded = new Set<string>();
          state.expandedPaths.forEach((p) => {
            if (p === targetPath || p.startsWith(`${targetPath}/`)) {
              nextExpanded.add(rewritePathPrefix(p, targetPath, nextPath));
            } else {
              nextExpanded.add(p);
            }
          });

          const nextSelectedPath =
            state.selectedPath && (state.selectedPath === targetPath || state.selectedPath.startsWith(`${targetPath}/`))
              ? rewritePathPrefix(state.selectedPath, targetPath, nextPath)
              : state.selectedPath;

          return {
            rootNodes: nextRoot,
            assets: nextAssets,
            expandedPaths: nextExpanded,
            selectedPath: nextSelectedPath,
          };
        });

        return renamed;
      },

      moveNode: (sourcePath, targetFolderPath) => {
        const source = normalizePath(sourcePath);
        const target = normalizePath(targetFolderPath);
        if (!source || source === '/' || source === target) return false;

        const sourceNode = findNodeByPathInTree(get().rootNodes, source);
        const targetNode = findNodeByPathInTree(get().rootNodes, target);
        if (!sourceNode || !targetNode || targetNode.type !== 'folder') return false;
        if (target.startsWith(`${source}/`)) return false;

        const destinationPath = normalizePath(`${target}/${sourceNode.name}`);
        if (findNodeByPathInTree(get().rootNodes, destinationPath)) return false;

        const descendants = listDescendantNodes(sourceNode);
        const assetPathChanges = descendants
          .filter((node) => node.asset?.id)
          .map((node) => ({
            id: node.asset!.id,
            newPath: normalizePath(node.asset!.path).replace(source, destinationPath),
          }));

        let moved = false;
        set((state) => {
          const removeNode = (nodes: FileNode[]): FileNode[] =>
            nodes
              .filter((node) => normalizePath(node.path) !== source)
              .map((node) =>
                node.children ? { ...node, children: removeNode(node.children) } : node
              );

          const updateSubtreePaths = (node: FileNode): FileNode => {
            const nodePath = normalizePath(node.path);
            const nextPath = nodePath.replace(source, destinationPath);
            return {
              ...node,
              path: nextPath,
              asset: node.asset
                ? { ...node.asset, path: normalizePath(node.asset.path).replace(source, destinationPath), modifiedAt: Date.now() }
                : undefined,
              children: node.children?.map(updateSubtreePaths),
            };
          };

          const sourceTreeNode = findNodeByPathInTree(state.rootNodes, source);
          if (!sourceTreeNode) return state;
          const movedNode = updateSubtreePaths(sourceTreeNode);

          const insertNode = (nodes: FileNode[]): FileNode[] =>
            nodes.map((node) => {
              if (normalizePath(node.path) === target && node.type === 'folder') {
                moved = true;
                const children = node.children || [];
                return { ...node, children: [...children, movedNode] };
              }
              return node.children ? { ...node, children: insertNode(node.children) } : node;
            });

          const withoutSource = removeNode(state.rootNodes);
          const withTarget = insertNode(withoutSource);

          const nextAssets = new Map(state.assets);
          assetPathChanges.forEach(({ id, newPath }) => {
            const existing = nextAssets.get(id);
            if (existing) nextAssets.set(id, { ...existing, path: newPath, modifiedAt: Date.now() });
          });

          const nextExpanded = new Set<string>();
          state.expandedPaths.forEach((p) => {
            if (p === source || p.startsWith(`${source}/`)) {
              nextExpanded.add(p.replace(source, destinationPath));
            } else {
              nextExpanded.add(p);
            }
          });
          nextExpanded.add(target);

          const nextSelectedPath =
            state.selectedPath && (state.selectedPath === source || state.selectedPath.startsWith(`${source}/`))
              ? state.selectedPath.replace(source, destinationPath)
              : state.selectedPath;

          return {
            rootNodes: withTarget,
            assets: nextAssets,
            expandedPaths: nextExpanded,
            selectedPath: nextSelectedPath,
          };
        });

        return moved;
      },

      selectPath: (path) => set({ selectedPath: path }),

      toggleExpanded: (path) => {
        set((state) => {
          const newExpanded = new Set(state.expandedPaths);
          if (newExpanded.has(path)) {
            newExpanded.delete(path);
          } else {
            newExpanded.add(path);
          }
          return { expandedPaths: newExpanded };
        });
      },

      expandPath: (path) => {
        set((state) => {
          const newExpanded = new Set(state.expandedPaths);
          newExpanded.add(path);
          return { expandedPaths: newExpanded };
        });
      },

      collapsePath: (path) => {
        set((state) => {
          const newExpanded = new Set(state.expandedPaths);
          newExpanded.delete(path);
          return { expandedPaths: newExpanded };
        });
      },

      setCurrentProject: (projectName, projectId) => {
        get().switchToProject(projectName, projectId);
      },

      exportProjectFileState: (projectName) => {
        const safeName = projectName.trim() || WORKSPACE_DEFAULTS.projectName;
        const projectPath = projectPathFromName(safeName);
        const state = get();

        const projectsRoot = state.rootNodes.find(
          (node) => node.type === 'folder' && normalizePath(node.path) === WORKSPACE_ROOT_PATHS.projects
        );
        const currentProjectNode =
          (projectsRoot?.children || []).find((child) => normalizePath(child.path) === projectPath) ||
          createProjectFolderNode(safeName, projectPath);

        const projectAssets = Array.from(state.assets.entries()).filter(([, asset]) =>
          normalizePath(asset.path).startsWith(`${projectPath}/`)
        );

        const expandedPaths = Array.from(state.expandedPaths).filter(
          (path) =>
            path.startsWith(projectPath) ||
            path === WORKSPACE_ROOT_PATHS.projects ||
            path === WORKSPACE_ROOT_PATHS.library ||
            path === WORKSPACE_ROOT_PATHS.imports ||
            path === WORKSPACE_ROOT_PATHS.prompts
        );

        const selectedPath =
          state.selectedPath && state.selectedPath.startsWith(projectPath) ? state.selectedPath : null;

        return {
          projectPath,
          projectNode: currentProjectNode,
          projectAssets,
          selectedPath,
          expandedPaths,
          savedAt: Date.now(),
        };
      },

      applyProjectFileState: (projectName, snapshot) => {
        const safeName = projectName.trim() || WORKSPACE_DEFAULTS.projectName;
        const projectPath = snapshot.projectPath || projectPathFromName(safeName);
        const state = get();

        const pickRootFolder = (path: string, defaultName: string) =>
          state.rootNodes.find((node) => node.type === 'folder' && normalizePath(node.path) === path) ||
          createFileNode(defaultName, 'folder', path);

        const importsFolder = pickRootFolder(WORKSPACE_ROOT_PATHS.imports, WORKSPACE_ROOT_NAMES.imports);
        const libraryFolder = pickRootFolder(WORKSPACE_ROOT_PATHS.library, WORKSPACE_ROOT_NAMES.library);
        const promptsFolder = pickRootFolder(WORKSPACE_ROOT_PATHS.prompts, WORKSPACE_ROOT_NAMES.prompts);

        const nextProjectsRoot: FileNode = {
          id: uuidv4(),
          name: WORKSPACE_ROOT_NAMES.projects,
          type: 'folder',
          path: WORKSPACE_ROOT_PATHS.projects,
          children: [snapshot.projectNode || createProjectFolderNode(safeName, projectPath)],
          expanded: true,
        };

        const sharedAssets = Array.from(state.assets.entries()).filter(([, asset]) =>
          SHARED_ASSET_PREFIXES.some((prefix) => normalizePath(asset.path).startsWith(prefix))
        );

        set({
          rootNodes: [importsFolder, libraryFolder, nextProjectsRoot, promptsFolder],
          assets: new Map([...sharedAssets, ...(snapshot.projectAssets || [])]),
          currentProjectPath: projectPath,
          selectedPath: snapshot.selectedPath || null,
          expandedPaths: new Set(
            snapshot.expandedPaths?.length
              ? snapshot.expandedPaths
              : [
                  WORKSPACE_ROOT_PATHS.imports,
                  WORKSPACE_ROOT_PATHS.library,
                  WORKSPACE_ROOT_PATHS.projects,
                  projectPath,
                  `${projectPath}/generated`,
                  WORKSPACE_ROOT_PATHS.prompts,
                ]
          ),
        });
      },

      saveProjectFileState: (projectId, projectName) => {
        if (!projectId || typeof window === 'undefined') return;
        saveProjectFileStateRaw(projectId, get().exportProjectFileState(projectName));
      },

      loadProjectFileState: (projectId, projectName) => {
        if (!projectId || typeof window === 'undefined') return false;
        const snapshot = readProjectFileState(projectId);
        if (!snapshot) return false;
        get().applyProjectFileState(projectName, snapshot);
        return true;
      },

      switchToProject: (projectName, projectId) => {
        const safeName = projectName.trim() || WORKSPACE_DEFAULTS.projectName;
        const projectPath = projectPathFromName(safeName);
        const state = get();

        if (projectId && get().loadProjectFileState(projectId, safeName)) {
          return;
        }

        // Avoid rebuilding tree when already on the same project.
        if (state.currentProjectPath === projectPath && state.rootNodes.length > 0) {
          return;
        }

        // If tree is empty, initialize from scratch.
        if (state.rootNodes.length === 0) {
          get().initializeFileStructure(safeName);
          return;
        }

        get().applyProjectFileState(safeName, {
          projectPath,
          projectNode: createProjectFolderNode(safeName, projectPath),
          projectAssets: [],
          selectedPath: null,
          expandedPaths: [
            WORKSPACE_ROOT_PATHS.imports,
            WORKSPACE_ROOT_PATHS.library,
            WORKSPACE_ROOT_PATHS.projects,
            projectPath,
            `${projectPath}/generated`,
            WORKSPACE_ROOT_PATHS.prompts,
          ],
          savedAt: Date.now(),
        });
      },

      getProjectGeneratedPath: () => {
        return `${get().currentProjectPath}/generated`;
      },

      importFiles: async (files) => {
        const imported = await get().importSourceFiles(files, 'library');
        return imported.filter((a): a is ImageAsset => a.type === 'image');
      },

      importSourceFiles: async (files, target) => {
        const folderPath =
          target === 'imports' ? WORKSPACE_ROOT_PATHS.imports : WORKSPACE_ROOT_PATHS.library;
        const folderName =
          target === 'imports' ? WORKSPACE_ROOT_NAMES.imports : WORKSPACE_ROOT_NAMES.library;
        get().ensureFolderExists(folderPath, folderName);

        const importedAssets: Asset[] = [];

        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const basePath = `${folderPath}/${file.name}`;

          if (file.type.startsWith('image/')) {
            const dataUrl = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result as string);
              reader.readAsDataURL(file);
            });

            const dimensions = await new Promise<{ width: number; height: number }>((resolve) => {
              const img = new Image();
              img.onload = () => resolve({ width: img.width, height: img.height });
              img.onerror = () => resolve({ width: 0, height: 0 });
              img.src = dataUrl;
            });
            const thumbnail = await createImageThumbnail(dataUrl);
            const fileUrl = await uploadImportedPicture(file);

            const asset: ImageAsset = {
              id: uuidv4(),
              name: file.name,
              type: 'image',
              path: basePath,
              size: file.size,
              createdAt: Date.now(),
              modifiedAt: Date.now(),
              thumbnail,
              width: dimensions.width,
              height: dimensions.height,
              // The file URL when the server stored it; otherwise the inline picture for this
              // session only (slimAssetsForStorage keeps it out of localStorage).
              dataUrl: fileUrl ?? dataUrl,
              metadata: {
                width: dimensions.width,
                height: dimensions.height,
                mimeType: file.type,
              },
            };
            get().addAssetToFolder(asset, folderPath);
            importedAssets.push(asset);
            continue;
          }

          let assetType: Asset['type'] = 'text';
          if (file.type.startsWith('video/')) assetType = 'video';
          else if (file.type.startsWith('audio/')) assetType = 'audio';

          const asset: Asset = {
            id: uuidv4(),
            name: file.name,
            type: assetType,
            path: basePath,
            size: file.size,
            createdAt: Date.now(),
            modifiedAt: Date.now(),
            metadata: { mimeType: file.type },
          };
          get().addAssetToFolder(asset, folderPath);
          importedAssets.push(asset);
        }

        return importedAssets;
      },

      importLocalFiles: async (files: File[]) => {
        const ALLOWED_MIME_PREFIXES: Record<string, Asset['type']> = {
          'image/': 'image',
          'video/': 'video',
          'audio/': 'audio',
          'text/': 'text',
          'application/json': 'text',
        };

        const EXT_FALLBACK: Record<string, { type: Asset['type']; mime: string }> = {
          '.mp4': { type: 'video', mime: 'video/mp4' },
          '.webm': { type: 'video', mime: 'video/webm' },
          '.mov': { type: 'video', mime: 'video/quicktime' },
          '.avi': { type: 'video', mime: 'video/x-msvideo' },
          '.mkv': { type: 'video', mime: 'video/x-matroska' },
          '.m4v': { type: 'video', mime: 'video/x-m4v' },
          '.ogv': { type: 'video', mime: 'video/ogg' },
          '.flv': { type: 'video', mime: 'video/x-flv' },
          '.wmv': { type: 'video', mime: 'video/x-ms-wmv' },
          '.mp3': { type: 'audio', mime: 'audio/mpeg' },
          '.wav': { type: 'audio', mime: 'audio/wav' },
          '.ogg': { type: 'audio', mime: 'audio/ogg' },
          '.flac': { type: 'audio', mime: 'audio/flac' },
          '.aac': { type: 'audio', mime: 'audio/aac' },
          '.m4a': { type: 'audio', mime: 'audio/x-m4a' },
          '.aiff': { type: 'audio', mime: 'audio/aiff' },
          '.opus': { type: 'audio', mime: 'audio/opus' },
          '.png': { type: 'image', mime: 'image/png' },
          '.jpg': { type: 'image', mime: 'image/jpeg' },
          '.jpeg': { type: 'image', mime: 'image/jpeg' },
          '.gif': { type: 'image', mime: 'image/gif' },
          '.webp': { type: 'image', mime: 'image/webp' },
          '.svg': { type: 'image', mime: 'image/svg+xml' },
          '.bmp': { type: 'image', mime: 'image/bmp' },
          '.avif': { type: 'image', mime: 'image/avif' },
          '.txt': { type: 'text', mime: 'text/plain' },
          '.md': { type: 'text', mime: 'text/markdown' },
          '.json': { type: 'text', mime: 'application/json' },
          '.csv': { type: 'text', mime: 'text/csv' },
          '.srt': { type: 'text', mime: 'text/srt' },
          '.vtt': { type: 'text', mime: 'text/vtt' },
        };

        const resolveType = (file: File): { assetType: Asset['type']; mime: string } => {
          if (file.type) {
            for (const [prefix, type] of Object.entries(ALLOWED_MIME_PREFIXES)) {
              if (file.type.startsWith(prefix)) return { assetType: type, mime: file.type };
            }
          }
          const ext = ('.' + file.name.split('.').pop()?.toLowerCase()) || '';
          const fb = EXT_FALLBACK[ext];
          if (fb) return { assetType: fb.type, mime: fb.mime };
          return { assetType: 'text', mime: file.type || 'application/octet-stream' };
        };

        const imported: Asset[] = [];

        for (const file of files) {
          const { assetType, mime } = resolveType(file);

          let thumbnail: string | undefined;
          let width: number | undefined;
          let height: number | undefined;
          let duration: number | undefined;

          if (assetType === 'image') {
            try {
              const dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result as string);
                reader.onerror = reject;
                reader.readAsDataURL(file);
              });
              // Full picture as a file URL; never the base64 itself (localStorage quota).
              thumbnail = (await uploadImportedPicture(file)) ?? (await createImageThumbnail(dataUrl));
              const dims = await new Promise<{ width: number; height: number }>((resolve) => {
                const img = new window.Image();
                img.onload = () => resolve({ width: img.width, height: img.height });
                img.onerror = () => resolve({ width: 0, height: 0 });
                img.src = dataUrl;
              });
              width = dims.width;
              height = dims.height;
            } catch { /* non-fatal */ }
          }

          if (assetType === 'video') {
            try {
              const objUrl = URL.createObjectURL(file);
              const videoMeta = await new Promise<{ w: number; h: number; dur: number; thumb: string }>((resolve) => {
                const video = document.createElement('video');
                video.preload = 'auto';
                video.muted = true;
                video.playsInline = true;

                const cleanup = () => URL.revokeObjectURL(objUrl);

                video.onloadedmetadata = () => {
                  video.currentTime = Math.min(1, video.duration * 0.1);
                };

                video.onseeked = () => {
                  try {
                    const thumbW = Math.min(video.videoWidth, 320);
                    const thumbH = video.videoWidth > 0
                      ? Math.round(thumbW * (video.videoHeight / video.videoWidth))
                      : 180;
                    const canvas = document.createElement('canvas');
                    canvas.width = thumbW;
                    canvas.height = thumbH;
                    const ctx = canvas.getContext('2d');
                    ctx?.drawImage(video, 0, 0, thumbW, thumbH);
                    const thumbUrl = canvas.toDataURL('image/jpeg', 0.7);
                    resolve({ w: video.videoWidth, h: video.videoHeight, dur: video.duration, thumb: thumbUrl });
                  } catch {
                    resolve({ w: video.videoWidth, h: video.videoHeight, dur: video.duration, thumb: '' });
                  }
                  cleanup();
                };

                video.onerror = () => {
                  resolve({ w: 0, h: 0, dur: 0, thumb: '' });
                  cleanup();
                };

                setTimeout(() => {
                  resolve({ w: 0, h: 0, dur: 0, thumb: '' });
                  cleanup();
                }, 15000);

                video.src = objUrl;
              });

              width = videoMeta.w;
              height = videoMeta.h;
              duration = videoMeta.dur;
              thumbnail = videoMeta.thumb || undefined;
            } catch { /* non-fatal */ }
          }

          if (assetType === 'audio') {
            try {
              const objUrl = URL.createObjectURL(file);
              const audioDur = await new Promise<number>((resolve) => {
                const audio = document.createElement('audio');
                audio.preload = 'metadata';
                audio.onloadedmetadata = () => {
                  resolve(audio.duration);
                  URL.revokeObjectURL(objUrl);
                };
                audio.onerror = () => {
                  resolve(0);
                  URL.revokeObjectURL(objUrl);
                };
                setTimeout(() => { resolve(0); URL.revokeObjectURL(objUrl); }, 10000);
                audio.src = objUrl;
              });
              duration = audioDur;
            } catch { /* non-fatal */ }
          }

          const now = Date.now();
          const asset: Asset = {
            id: uuidv4(),
            name: file.name,
            type: assetType,
            path: `/imports/${file.name}`,
            size: file.size,
            createdAt: now,
            modifiedAt: now,
            thumbnail,
            metadata: {
              width,
              height,
              duration,
              mimeType: mime,
              fileSize: file.size,
              importedAt: now,
              source: 'imported',
              usageCount: 0,
              projectIds: [],
              variationIds: [],
              childAssetIds: [],
            },
          };

          get().addAssetToFolder(asset, '/imports');
          imported.push(asset);
        }

        return imported;
      },

      trackAssetUsage: (assetId: string) => {
        const asset = get().assets.get(assetId);
        if (!asset) return;
        const meta = asset.metadata || {};
        get().updateAsset(assetId, {
          metadata: {
            ...meta,
            usageCount: (meta.usageCount || 0) + 1,
            lastUsedAt: Date.now(),
          },
        });
      },

      associateAssetWithProject: (assetId: string, projectId: string) => {
        const asset = get().assets.get(assetId);
        if (!asset) return;
        const meta = asset.metadata || {};
        const existing = meta.projectIds || [];
        if (existing.includes(projectId)) return;
        get().updateAsset(assetId, {
          metadata: { ...meta, projectIds: [...existing, projectId] },
        });
      },

      dissociateAssetFromProject: (assetId: string, projectId: string) => {
        const asset = get().assets.get(assetId);
        if (!asset) return;
        const meta = asset.metadata || {};
        const existing = meta.projectIds || [];
        get().updateAsset(assetId, {
          metadata: { ...meta, projectIds: existing.filter((id) => id !== projectId) },
        });
      },

      getProjectsForAsset: (assetId: string) => {
        const asset = get().assets.get(assetId);
        return asset?.metadata?.projectIds || [];
      },

      // Initialize file structure with project support
      initializeFileStructure: (projectName = WORKSPACE_DEFAULTS.projectName) => {
        const safeName = projectName.trim() || WORKSPACE_DEFAULTS.projectName;
        const projectPath = projectPathFromName(safeName);

        const structure: FileNode[] = [
          {
            id: uuidv4(),
            name: WORKSPACE_ROOT_NAMES.imports,
            type: 'folder',
            path: WORKSPACE_ROOT_PATHS.imports,
            children: [],
            expanded: true,
          },
          {
            id: uuidv4(),
            name: WORKSPACE_ROOT_NAMES.library,
            type: 'folder',
            path: WORKSPACE_ROOT_PATHS.library,
            children: [],
            expanded: true,
          },
          {
            id: uuidv4(),
            name: WORKSPACE_ROOT_NAMES.projects,
            type: 'folder',
            path: WORKSPACE_ROOT_PATHS.projects,
            children: [
              createProjectFolderNode(safeName, projectPath),
            ],
            expanded: true,
          },
          {
            id: uuidv4(),
            name: WORKSPACE_ROOT_NAMES.prompts,
            type: 'folder',
            path: WORKSPACE_ROOT_PATHS.prompts,
            children: [],
            expanded: false,
          },
        ];

        set({
          rootNodes: structure,
          currentProjectPath: projectPath,
          expandedPaths: new Set([
            WORKSPACE_ROOT_PATHS.imports,
            WORKSPACE_ROOT_PATHS.library,
            WORKSPACE_ROOT_PATHS.projects,
            projectPath,
            `${projectPath}/generated`,
          ]),
        });
      },
    }),
    {
      name: STORAGE_KEYS.files,
      // Custom serialization for Map and Set
      storage: {
        getItem: (name) => {
          const str = localStorage.getItem(name);
          if (!str) return null;
          const data = JSON.parse(str);
          return {
            state: {
              ...data.state,
              assets: new Map(data.state.assets || []),
              expandedPaths: new Set(data.state.expandedPaths || []),
            },
          };
        },
        setItem: (name, value) => {
          const entries = Array.from(value.state.assets?.entries() || []) as [string, unknown][];
          const write = (assets: [string, unknown][]) => localStorage.setItem(name, JSON.stringify({
            state: { ...value.state, assets, expandedPaths: Array.from(value.state.expandedPaths || []) },
          }));
          // Never throw out of persist: a full localStorage crashed the import with an
          // unhandled QuotaExceededError. Big inline pictures stay in memory only.
          // Full first (older inline imports keep their pictures while they fit), then slimmer.
          const attempts = [() => entries, () => slimAssetsForStorage(entries), () => slimAssetsForStorage(entries, true)];
          for (let i = 0; i < attempts.length; i += 1) {
            try {
              write(attempts[i]());
              if (i > 0) console.warn('[FileStore] localStorage nearly full: large inline pictures were kept in memory only.');
              return;
            } catch (error) {
              if (i === attempts.length - 1) console.warn('[FileStore] localStorage is full; the file list was not saved this time:', error);
            }
          }
        },
        removeItem: (name) => localStorage.removeItem(name),
      },
    }
  )
);

// Alias for backward compatibility
export const loadDemoFiles = () => {
  useFileStore.getState().initializeFileStructure();
};
