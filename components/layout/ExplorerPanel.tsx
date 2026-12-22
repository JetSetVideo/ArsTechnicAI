import React, { useCallback, useEffect, useMemo, useRef, useState, useDeferredValue } from 'react';
import {
  Folder,
  FolderOpen,
  Image,
  FileText,
  Film,
  Music,
  Upload,
  Cloud,
  CloudOff,
  HardDrive,
  RefreshCw,
  Loader2,
  Sparkles,
  Pencil,
  Trash2,
  FolderMinus,
  MoreVertical,
  PanelLeft,
  Filter,
  FolderInput,
  Box,
  Layers,
  Type,
  FileArchive,
  Link,
} from 'lucide-react';
import { useSession } from 'next-auth/react';
import { useFileStore, useLogStore, useProjectsStore } from '@/stores';
import { useToastStore } from '@/stores/toastStore';
import { generatedFileOf, moveToTrash } from '@/lib/storage/trashClient';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import {
  defaultHeldRecorderDeps,
  forgetHeldPicture,
  heldPictureUsage,
  markHeldPictureGone,
  renameHeldPicture,
  startHeldPictureRecorder,
  useCanvasPictures,
  type HeldRecorderStore,
} from '@/hooks/useCanvasPictures';
import {
  CANVAS_FILE_SEGMENT,
  KEPT_FILE_SEGMENT,
  filesListingPicture,
  keptKeyFromPath,
  mergeProjectPictures,
  pictureUsageIsFree,
  picturesFromNodes,
} from '@/lib/pipeline/canvasPictures';
import { loadDemoFiles, uploadImportedPicture } from '@/stores/fileStore';
import { useAssetLibrary, DbAsset } from '@/hooks/useAssetLibrary';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import styles from './ExplorerPanel.module.css';
import { CharacterList } from '../workshop/cast/CharacterList';
import { FolderImportDialog, rememberedFolderLabel } from './FolderImportDialog';
import { forgetProjectFolderHandle, loadProjectFolderHandle } from '@/lib/import/browserFolder';
import { clearLocalFolder, fetchLocalFolderMeta, readCachedFolder } from '@/lib/import/localFolderClient';
import { splitFileName } from './explorerReveal';
import { whenText } from '@/lib/pipeline/versionInfo';
import type { FileNode, Asset } from '@/types';
import { WORKSPACE_DEFAULTS, WORKSPACE_PROTECTED_PATHS, WORKSPACE_ROOT_PATHS } from '@/constants/workspace';

// G2: every picture the open canvas holds goes into the project's durable record, so deleting
// nodes or a group never takes it out of the project folder. Module scope (not an effect) so it
// runs even while the Explorer panel is hidden; HMR replaces the previous recorder.
if (typeof document !== 'undefined') {
  const w = window as unknown as { __arsHeldRecorderStop?: () => void };
  w.__arsHeldRecorderStop?.();
  w.__arsHeldRecorderStop = startHeldPictureRecorder(
    usePipelineStore as unknown as HeldRecorderStore,
    defaultHeldRecorderDeps(uploadImportedPicture),
  );
}

type Tab = 'local' | 'cloud';

type LivePictures = ReturnType<typeof picturesFromNodes>;
const NO_PICTURES: LivePictures = [];
type PictureSourceNode = Parameters<typeof picturesFromNodes>[0][number];
/** Last answer of `livePicturesOf` + what it read per node (variants, title, file), compared by identity. */
let livePicturesMemo: { deps: unknown[]; pictures: LivePictures } | null = null;

/**
 * R16 PERF-03: `picturesFromNodes(nodes)` that keeps its identity while no node's versions, title or file changed
 * (moves, typing in a Prompt's params, selection), so the Explorer tree is not rebuilt per store write.
 */
function livePicturesOf(nodes: readonly PictureSourceNode[]): LivePictures {
  const deps: unknown[] = [];
  for (const n of nodes) deps.push(n.id, n.variants, n.title, n.params?.file);
  const memo = livePicturesMemo;
  if (memo && memo.deps.length === deps.length && memo.deps.every((v, i) => v === deps[i])) return memo.pictures;
  const next = picturesFromNodes(nodes as PictureSourceNode[]);
  const same = !!memo && memo.pictures.length === next.length && memo.pictures.every((a, i) => {
    const b = next[i] as unknown as Record<string, unknown>;
    const ar = a as unknown as Record<string, unknown>;
    const keys = Object.keys(ar);
    return keys.length === Object.keys(b).length && keys.every((k) => ar[k] === b[k]);
  });
  livePicturesMemo = { deps, pictures: same ? memo!.pictures : next };
  return livePicturesMemo.pictures;
}
type TriState = 'neutral' | 'selected' | 'rejected';

const FILE_FILTERS = [
  ['folder', 'Folders'],
  ['image', 'Images'],
  ['video', 'Videos'],
  ['audio', 'Audio'],
  ['text', 'Text'],
  ['model_3d', '3D'],
] as const;

type FilterId = (typeof FILE_FILTERS)[number][0];

const NEUTRAL_FILTERS: Record<FilterId, TriState> = {
  folder: 'neutral',
  image: 'neutral',
  video: 'neutral',
  audio: 'neutral',
  text: 'neutral',
  model_3d: 'neutral',
};

function cycleTri(state: TriState): TriState {
  if (state === 'neutral') return 'selected';
  if (state === 'selected') return 'rejected';
  return 'neutral';
}

/** Selected kinds are shown. Rejected kinds are hidden. A neutral kind is shown only when nothing is selected. */
function kindAllowed(kind: string, modes: Record<string, TriState>): boolean {
  const state = modes[kind] ?? 'neutral';
  if (state === 'rejected') return false;
  if (state === 'selected') return true;
  return !Object.values(modes).some((value) => value === 'selected');
}

function filterTree(nodes: FileNode[], query: string, modes: Record<string, TriState>): FileNode[] {
  const q = query.toLowerCase().trim();
  const listed: FileNode[] = [];
  for (const node of nodes) {
    const nameMatch = !q || node.name.toLowerCase().includes(q);
    if (node.type === 'folder') {
      const children = filterTree(node.children || [], query, modes);
      if (modes.folder === 'rejected') {
        listed.push(...children);
        continue;
      }
      if (children.length > 0 || (kindAllowed('folder', modes) && nameMatch)) {
        listed.push({ ...node, children });
      }
      continue;
    }
    const kind = node.asset?.type || 'text';
    if (nameMatch && kindAllowed(kind, modes)) listed.push(node);
  }
  return listed;
}

/** Depth-first list of rows the user can see (respects open folders). Used for Shift-range select. */
function flattenVisible(nodes: FileNode[], expandedPaths: Set<string>): FileNode[] {
  const rows: FileNode[] = [];
  const walk = (list: FileNode[]) => {
    for (const node of list) {
      rows.push(node);
      if (node.type === 'folder' && expandedPaths.has(node.path) && node.children?.length) {
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return rows;
}

type SelectMods = { shift: boolean; toggle: boolean };

type ExplorerSelectionApi = {
  selectedPaths: ReadonlySet<string>;
  selectNode: (node: FileNode, mods: SelectMods) => void;
};

const ExplorerSelectionContext = React.createContext<ExplorerSelectionApi | null>(null);

function useExplorerSelection(): ExplorerSelectionApi {
  const api = React.useContext(ExplorerSelectionContext);
  if (!api) throw new Error('ExplorerSelectionContext missing');
  return api;
}

function modsFromEvent(e: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }): SelectMods {
  return { shift: e.shiftKey, toggle: e.metaKey || e.ctrlKey };
}

interface ExplorerPanelProps {
  width: number;
  onToggle: () => void;
}

const ICON_COLORS: Partial<Record<string, string>> = {
  image: 'var(--t-image, #ec4899)',
  video: 'var(--t-video, #8b5cf6)',
  audio: 'var(--t-audio, #22c55e)',
  text: 'var(--t-text, #60a5fa)',
  model_3d: 'var(--t-3d, #f59e0b)',
  splat: 'var(--t-3d, #f59e0b)',
  prompt: 'var(--t-prompt, #c084fc)',
  subtitle: 'var(--t-text, #60a5fa)',
  vocabulary: 'var(--t-prompt, #c084fc)',
  character: 'var(--t-prompt, #c084fc)',
  scene: 'var(--t-prompt, #c084fc)',
  lut: 'var(--t-image, #ec4899)',
};

const getFileIcon = (node: FileNode) => {
  if (node.type === 'folder') return node.expanded ? <FolderOpen size={16} /> : <Folder size={16} />;
  const asset = node.asset;
  if (!asset) return <FileText size={16} />;
  switch (asset.type) {
    case 'image': return <Image size={16} />;
    case 'video': return <Film size={16} />;
    case 'audio': return <Music size={16} />;
    case 'model_3d': return <Box size={16} />;
    case 'splat': return <Layers size={16} />;
    case 'text': return <Type size={16} />;
    case 'subtitle': return <FileText size={16} />;
    case 'vocabulary': return <Sparkles size={16} />;
    case 'character': return <Sparkles size={16} />;
    case 'scene': return <Sparkles size={16} />;
    case 'lut': return <Image size={16} />;
    case 'prompt': return <Sparkles size={16} />;
    default: return <FileText size={16} />;
  }
};

interface FileTreeItemProps {
  node: FileNode;
  depth: number;
  onSelect: (node: FileNode, mods: SelectMods) => void;
  onToggle: (path: string) => void;
  onDragStart: (e: React.DragEvent, node: FileNode) => void;
  onDropNode: (sourcePath: string, targetPath: string) => void;
  onStartRename: (node: FileNode) => void;
  onDeleteNode: (node: FileNode) => void;
  /** Kept rows only: may this picture's FILE go to the Trash (nobody else uses it)? */
  onCheckTrash?: (node: FileNode) => Promise<boolean>;
  /** Kept rows only: move the file itself to the Trash. */
  onTrashFile?: (node: FileNode) => void;
  onContextMenu: (e: React.MouseEvent, node: FileNode) => void;
  editingPath: string | null;
  editingName: string;
  onEditingNameChange: (value: string) => void;
  onRenameSubmit: () => void;
  onRenameCancel: () => void;
  isSelected: boolean;
  isExpanded: boolean;
  /** The row above this one is an open folder with the same highlight. */
  parentHighlighted?: boolean;
}

const isFolderEmpty = (node: FileNode): boolean => {
  if (node.type !== 'folder') return false;
  if (!node.children || node.children.length === 0) return true;
  return node.children.every((child) => isFolderEmpty(child));
};

const hasFolderContent = (node: FileNode): boolean => {
  if (node.type !== 'folder') return false;
  if (!node.children || node.children.length === 0) return false;
  return node.children.some((child) => child.type !== 'folder' || hasFolderContent(child));
};

const GUIDE_STEP = 8;

const childFolderIsOpen = (child: FileNode, expandedPaths: Set<string>): boolean => (
  child.type === 'folder' && expandedPaths.has(child.path) && hasFolderContent(child)
);

const FileTreeItem: React.FC<FileTreeItemProps> = ({
  node, depth, onSelect, onToggle, onDragStart, onDropNode, onStartRename, onDeleteNode, onCheckTrash, onTrashFile, onContextMenu,
  editingPath, editingName, onEditingNameChange, onRenameSubmit, onRenameCancel, isSelected, isExpanded,
  parentHighlighted = false,
}) => {
  const expandedPaths = useFileStore((s) => s.expandedPaths);
  const [menuOpen, setMenuOpen] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const isEmpty = node.type === 'folder' && isFolderEmpty(node);
  const hasContent = node.type === 'folder' && hasFolderContent(node);
  const isActiveFolder = node.type === 'folder' && isExpanded && hasContent;
  const folderShowsOpen = node.type === 'folder' && isExpanded && (node.children?.length ?? 0) > 0;
  const firstChild = node.children?.[0];
  const joinsBelow = isActiveFolder && !!firstChild && childFolderIsOpen(firstChild, expandedPaths);
  const joinsAbove = parentHighlighted && isActiveFolder;
  const picture = node.type !== 'folder' ? node.asset?.thumbnail : undefined;
  const editing = editingPath === node.path;
  // A picture the canvas no longer holds, still listed in the project's folder (G2).
  const kept = node.type !== 'folder' && node.path.includes(KEPT_FILE_SEGMENT);
  const [trashFree, setTrashFree] = useState(false);
  // R17 FIX M6 (ADV-03 / BRK-07): which file and when — the name keeps its tail (`_4.png`) under a middle ellipsis, the
  // row shows its date + time, and a file that is gone says so instead of a blank thumbnail.
  const [missing, setMissing] = useState(false);
  useEffect(() => { setMissing(false); }, [picture]);
  const at = node.type !== 'folder' ? (node.asset?.modifiedAt || node.asset?.createdAt || 0) : 0;
  const when = at > 0 ? whenText(at) : '';
  const parts = splitFileName(node.name);
  const rowTitle = node.type === 'folder' ? undefined
    : [missing ? `File missing — ${node.name}` : node.name, when ? `saved ${when}` : '', kept ? 'not on the canvas any more; kept in this project\'s folder' : '']
      .filter(Boolean).join(' · ');

  useEffect(() => {
    if (!menuOpen || !kept || !onCheckTrash) { setTrashFree(false); return; }
    let live = true;
    setTrashFree(false);
    onCheckTrash(node).then((free) => { if (live) setTrashFree(free); }, () => undefined);
    return () => { live = false; };
  }, [menuOpen, kept, node, onCheckTrash]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      if (!rowRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [menuOpen]);

  return (
    <div className={styles.treeItem}>
      <div
        ref={rowRef}
        className={`${styles.treeItemRow} ${isSelected ? styles.selected : ''} ${isEmpty ? styles.emptyFolder : ''} ${isActiveFolder ? styles.activeFolder : ''}`}
        style={{ paddingLeft: `${2 + depth * GUIDE_STEP}px` }}
        onClick={(e) => onSelect(node, modsFromEvent(e))}
        data-empty={isEmpty ? 'true' : undefined}
        data-active-folder={isActiveFolder ? 'true' : undefined}
        data-join-below={joinsBelow ? 'true' : undefined}
        data-join-above={joinsAbove ? 'true' : undefined}
        onContextMenu={(e) => onContextMenu(e, node)}
        draggable={!editing && !(node.type === 'folder' && ['/', '/projects', '/imports', '/library', '/prompts'].includes(node.path))}
        onDragStart={(e) => onDragStart(e, node)}
        onDragOver={(e) => {
          if (node.type === 'folder') e.preventDefault();
        }}
        onDrop={(e) => {
          if (node.type !== 'folder') return;
          const sourcePath = e.dataTransfer.getData('application/x-file-node-path');
          if (!sourcePath) return;
          e.preventDefault();
          onDropNode(sourcePath, node.path);
        }}
        role="treeitem"
        aria-selected={isSelected}
        data-kept={kept ? 'true' : undefined}
        data-file-missing={missing ? 'true' : undefined}
        title={rowTitle}
      >
        {depth > 0 && (
          <span className={styles.guides} aria-hidden>
            {Array.from({ length: depth }, (_, index) => (
              <span key={index} className={styles.guide} style={{ left: 2 + index * GUIDE_STEP }} />
            ))}
          </span>
        )}

        {node.type === 'folder' ? (
          <button
            type="button"
            className={styles.folderIconButton}
            title={folderShowsOpen ? 'Collapse folder' : 'Expand folder'}
            aria-expanded={folderShowsOpen}
            onClick={(e) => {
              e.stopPropagation();
              const mods = modsFromEvent(e);
              onSelect(node, mods);
              // Shift / ⌘·Ctrl keep the folder closed or open; only a plain click toggles.
              if (!mods.shift && !mods.toggle) onToggle(node.path);
            }}
          >
            {folderShowsOpen ? <FolderOpen size={16} /> : <Folder size={16} />}
          </button>
        ) : picture && !missing ? (
          <span className={styles.fileThumb} style={kept ? { opacity: 0.5 } : undefined}>
            <img src={picture} alt="" onError={() => setMissing(true)} />
          </span>
        ) : picture ? (
          <span className={`${styles.fileThumb} ${styles.fileThumbMissing}`} aria-hidden>?</span>
        ) : (
          <span className={styles.icon} style={{ color: node.asset ? (ICON_COLORS[node.asset.type] ?? undefined) : undefined }}>{getFileIcon({ ...node, expanded: isExpanded })}</span>
        )}
        {editing ? (
          <input
            className={styles.renameInput}
            value={editingName}
            autoFocus
            onChange={(e) => onEditingNameChange(e.target.value)}
            onBlur={onRenameSubmit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onRenameSubmit();
              if (e.key === 'Escape') onRenameCancel();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span className={`${styles.name} ${node.type !== 'folder' ? styles.fileName : ''}`} style={kept ? { opacity: 0.6, fontStyle: 'italic' } : undefined}
            data-file-name={node.type !== 'folder' ? node.name : undefined}>
            {node.type === 'folder' ? node.name : (
              <>
                {missing && <span className={styles.missingWord}>File missing — </span>}
                {parts.head && <span className={styles.nameHead}>{parts.head}</span>}
                <span className={styles.nameTail}>{parts.tail}</span>
              </>
            )}
            {kept && <span className="sr-only"> (not on the canvas)</span>}
          </span>
        )}
        {!editing && when && <span className={styles.when} data-file-when>{when}</span>}

        {!editing && node.type === 'folder' && (
          <span className={styles.childCount}>{node.children?.length ?? 0}</span>
        )}

        {!editing && (
          <>
            {menuOpen && (
              <div className={styles.rowMenu} onPointerDown={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  title="Rename"
                  aria-label={`Rename ${node.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    onStartRename(node);
                  }}
                >
                  <Pencil size={13} />
                </button>
                {kept ? (
                  <>
                    <button
                      type="button"
                      title="Remove from this project's folder (the file stays)"
                      aria-label={`Remove ${node.name} from this project's folder`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        onDeleteNode(node);
                      }}
                    >
                      <FolderMinus size={13} />
                    </button>
                    {trashFree && onTrashFile && (
                      <button
                        type="button"
                        data-danger="true"
                        title="Move the file to the Trash (no other project, canvas or Library uses it)"
                        aria-label={`Move the file ${node.name} to the Trash`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuOpen(false);
                          onTrashFile(node);
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    data-danger="true"
                    title="Delete"
                    aria-label={`Delete ${node.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuOpen(false);
                      onDeleteNode(node);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            )}
            <button
              type="button"
              className={styles.rowMenuButton}
              data-open={menuOpen ? 'true' : undefined}
              title={menuOpen ? 'Close' : kept ? 'Rename or remove' : 'Rename or delete'}
              aria-label={menuOpen ? `Close actions for ${node.name}` : `Actions for ${node.name}`}
              aria-expanded={menuOpen}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((open) => !open);
              }}
            >
              <MoreVertical size={14} />
            </button>
          </>
        )}
      </div>

      {node.type === 'folder' && isExpanded && node.children && (
        <div className={styles.children}>
          {node.children.map((child, index) => (
            <FileTreeItemWrapper
              key={child.id}
              node={child}
              depth={depth + 1}
              parentHighlighted={index === 0 && isActiveFolder}
            />
          ))}
        </div>
      )}
    </div>
  );
};

const PROJECT_FOLDER_PREFIX = 'project-folder:';

function filesUnderNode(node: FileNode): FileNode[] {
  return node.type === 'file' ? [node] : (node.children ?? []).flatMap(filesUnderNode);
}

function projectIdOf(node: FileNode): string | null {
  return node.id.startsWith(PROJECT_FOLDER_PREFIX) ? node.id.slice(PROJECT_FOLDER_PREFIX.length) : null;
}

/** Change a folder's label without moving it. Project folders are found by path, not by their slug. */
function retitleNode(nodes: FileNode[], path: string, name: string): FileNode[] {
  return nodes.map((node) => {
    if (node.path === path) return { ...node, name };
    if (!node.children) return node;
    return { ...node, children: retitleNode(node.children, path, name) };
  });
}

/** The tree the Explorer is showing, including project-folder rows that are not in the file store. */
let displayedExplorerNodes: FileNode[] = [];

function findDisplayedNode(nodes: FileNode[], path: string): FileNode | null {
  for (const node of nodes) {
    if (node.path === path) return node;
    if (node.children) {
      const hit = findDisplayedNode(node.children, path);
      if (hit) return hit;
    }
  }
  return null;
}

/** Assets for an Explorer drag. Project-folder rows (Cut pieces, Generate saves) live only in the displayed tree. */
export function explorerDragAssets(node: FileNode, paths: string[], findStore: (path: string) => FileNode | null): Asset[] {
  const out: Asset[] = [];
  for (const path of paths) {
    const asset = (path === node.path ? node.asset : undefined)
      ?? findDisplayedNode(displayedExplorerNodes, path)?.asset
      ?? findStore(path)?.asset;
    if (asset) out.push(asset);
  }
  return out;
}

// R16 PERF-03: memoised — a row re-renders only when its own node / depth / highlight (or a store it reads) changes.
const FileTreeItemWrapper = React.memo(function FileTreeItemWrapper({ node, depth, parentHighlighted = false }: { node: FileNode; depth: number; parentHighlighted?: boolean }) {
  const { expandedPaths, toggleExpanded, moveNode, deleteNode, renameNode, findNodeByPath } = useFileStore();
  const { selectedPaths, selectNode } = useExplorerSelection();
  const log = useLogStore((s) => s.log);
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingKept, setEditingKept] = useState<{ projectId: string; key: string } | null>(null);
  const [editingName, setEditingName] = useState('');

  const handleDragStart = useCallback((e: React.DragEvent, n: FileNode) => {
    e.dataTransfer.setData('application/x-file-node-path', n.path);
    e.dataTransfer.effectAllowed = 'copyMove';
    const paths = selectedPaths.has(n.path) && selectedPaths.size > 1
      ? [...selectedPaths]
      : [n.path];
    const assets = explorerDragAssets(n, paths, findNodeByPath);
    if (assets.length === 1) {
      e.dataTransfer.setData('application/json', JSON.stringify(assets[0]));
    } else if (assets.length > 1) {
      e.dataTransfer.setData('application/json', JSON.stringify(assets));
    }
    if (assets.length > 0) {
      log('file_import', assets.length > 1
        ? `Started dragging ${assets.length} files`
        : `Started dragging ${n.name}`);
    }
  }, [findNodeByPath, log, selectedPaths]);

  const handleDropNode = useCallback(
    (sourcePath: string, targetPath: string) => {
      if (sourcePath === targetPath) return;
      const moved = moveNode(sourcePath, targetPath);
      if (moved) {
        log('folder_open', `Moved ${sourcePath} to ${targetPath}`);
      }
    },
    [moveNode, log]
  );

  const handleStartRename = useCallback((n: FileNode) => {
    if (n.path.includes(CANVAS_FILE_SEGMENT)) return;
    const keptKey = keptKeyFromPath(n.path);
    const keptProject = n.asset?.metadata?.projectIds?.[0];
    // Kept rows are not file-store files: Rename relabels the project's record entry (D9).
    setEditingKept(keptKey && keptProject ? { projectId: keptProject, key: keptKey } : null);
    if (keptKey && !keptProject) return;
    setEditingPath(n.path);
    setEditingProjectId(projectIdOf(n));
    setEditingName(n.name);
  }, []);

  const handleRenameSubmit = useCallback(() => {
    if (!editingPath) return;
    const value = editingName.trim();
    if (value) {
      if (editingKept) {
        const { projectId, key } = editingKept;
        void renameHeldPicture(projectId, key, value).then((ok) => {
          if (ok) log('settings_change', `Renamed kept picture to ${value}`);
          else useToastStore.getState().error('Could not rename', value);
        });
      } else if (editingProjectId) {
        useProjectsStore.getState().updateProject(editingProjectId, { name: value });
        useUserStore.setState((state) => ({
          currentProject: state.currentProject.id === editingProjectId
            ? { ...state.currentProject, name: value, modifiedAt: Date.now() }
            : state.currentProject,
          recentProjects: state.recentProjects.map((project) => (
            project.id === editingProjectId ? { ...project, name: value, modifiedAt: Date.now() } : project
          )),
        }));
        if (usePipelineStore.getState().currentProjectId === editingProjectId) {
          usePipelineStore.setState({ currentProjectName: value });
        }
        useFileStore.setState((state) => ({ rootNodes: retitleNode(state.rootNodes, editingPath, value) }));
        log('settings_change', `Renamed project to ${value}`);
      } else {
        const renamed = renameNode(editingPath, value);
        if (renamed) log('settings_change', `Renamed item to ${value}`);
      }
    }
    setEditingPath(null);
    setEditingProjectId(null);
    setEditingKept(null);
    setEditingName('');
  }, [editingPath, editingProjectId, editingKept, editingName, renameNode, log]);

  /** Who else uses a kept picture's file: other records, any canvas, any Explorer/Library row. */
  const keptUsage = useCallback(async (n: FileNode) => {
    const projectId = n.asset?.metadata?.projectIds?.[0];
    const src = n.asset?.thumbnail;
    if (!projectId || !src) return null;
    const pipeline = usePipelineStore.getState();
    return heldPictureUsage(projectId, src, {
      // Only a loaded canvas may stand in for its saved draft (a blank reset while loading must not).
      liveCanvas: pipeline.hasLoadedProject ? picturesFromNodes(pipeline.nodes as Parameters<typeof picturesFromNodes>[0]) : undefined,
      liveProjectId: pipeline.currentProjectId,
      listings: filesListingPicture(useFileStore.getState().rootNodes, src),
    });
  }, []);

  const handleCheckTrash = useCallback(async (n: FileNode) => {
    const usage = await keptUsage(n);
    return !!usage && pictureUsageIsFree(usage);
  }, [keptUsage]);

  /** Kept row → "Move the file to the Trash": offered only when nothing else uses the file (D1). */
  const handleTrashKeptFile = useCallback((n: FileNode) => {
    const src = n.asset?.thumbnail ?? '';
    void (async () => {
      // Check again right before moving: another tab may have started using it.
      const usage = await keptUsage(n);
      if (!usage || !pictureUsageIsFree(usage)) {
        useToastStore.getState().error('File kept', `"${n.name}" is used elsewhere now, so it stays on disk.`);
        return;
      }
      const ok = window.confirm(`Move the file "${n.name}" to the Trash?\n\nNo other project, canvas or Library folder uses it. You can put it back from History → Trash; it then comes back into this folder.`);
      if (!ok) return;
      const folder = n.path.slice(0, n.path.indexOf(KEPT_FILE_SEGMENT));
      const fileName = generatedFileOf(n.asset) ?? n.name;
      const filePath = `${folder}/${fileName}`;
      const target: FileNode = { ...n, name: fileName, path: filePath, asset: n.asset ? { ...n.asset, path: filePath } : n.asset };
      try {
        await moveToTrash(target);
        // The record entries stay (marked by the server), so a restore lists the picture again (D2).
        markHeldPictureGone(src);
        log('canvas_remove', `Moved ${n.name} to the Trash`, { trashed: true });
        useToastStore.getState().success('Moved to the Trash', `"${n.name}" — restore from History → Trash.`);
      } catch (err) {
        useToastStore.getState().error('Could not move to the Trash', `${n.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    })();
  }, [keptUsage, log]);

  const handleDelete = useCallback(
    (n: FileNode) => {
      if (n.path.includes(CANVAS_FILE_SEGMENT)) return;
      if (n.path.includes(KEPT_FILE_SEGMENT)) {
        // A picture the canvas no longer holds (D1): only its entry leaves THIS project's list.
        // The file is shared (/generated) and stays on disk; trashing it is a separate action.
        const projectId = n.asset?.metadata?.projectIds?.[0];
        const heldKey = keptKeyFromPath(n.path);
        if (!projectId) return;
        const ok = window.confirm(`Remove "${n.name}" from this project's folder?\n\nThe file stays on disk (other projects and the Library keep it).`);
        if (!ok) return;
        void (async () => {
          try {
            await forgetHeldPicture(projectId, [heldKey ?? '', n.asset?.thumbnail ?? ''].filter(Boolean));
            log('canvas_remove', `Removed ${n.name} from the project folder (file kept)`);
            useToastStore.getState().success('Removed from the folder', `"${n.name}" — the file stays on disk.`);
          } catch (err) {
            useToastStore.getState().error('Could not remove', `${n.name}: ${err instanceof Error ? err.message : String(err)}`);
          }
        })();
        return;
      }
      const targets = selectedPaths.has(n.path) && selectedPaths.size > 1
        ? [...selectedPaths].filter((path) => !path.includes(CANVAS_FILE_SEGMENT) && !path.includes(KEPT_FILE_SEGMENT))
        : [n.path];
      if (targets.length === 0) return;
      const label = targets.length === 1
        ? `"${findNodeByPath(targets[0])?.name ?? n.name}"`
        : `${targets.length} items`;
      const ok = window.confirm(`Move ${label} to the Trash?\n\nYou can put it back from History → Trash.`);
      if (!ok) return;
      void (async () => {
        let moved = 0;
        const failed: string[] = [];
        for (const path of targets) {
          const target = findNodeByPath(path);
          if (!target) continue;
          try {
            const generated = (target.type === 'folder' ? filesUnderNode(target) : [target])
              .map((file) => generatedFileOf(file.asset))
              .filter((name): name is string => !!name)
              .map((name) => `/generated/${encodeURIComponent(name)}`);
            // The file leaves public/generated first; only then the row goes, so the disk scan
            // cannot list it again on the next load.
            await moveToTrash(target);
            if (deleteNode(path)) { moved++; log('canvas_remove', `Moved ${path} to the Trash`, { trashed: true }); }
            // D8: other rows listing the same file (e.g. the disk scan's Library row) go too, and
            // project folders hide it until a restore.
            for (const src of generated) {
              filesListingPicture(useFileStore.getState().rootNodes, src).forEach((stale) => deleteNode(stale));
              markHeldPictureGone(src);
            }
          } catch (err) {
            failed.push(`${target.name}: ${err instanceof Error ? err.message : String(err)}`);
          }
        }
        if (moved) useToastStore.getState().success('Moved to the Trash', `${moved === 1 ? label : `${moved} items`} — restore from History → Trash.`);
        if (failed.length) useToastStore.getState().error('Could not delete', failed.join(' · '));
      })();
    },
    [deleteNode, findNodeByPath, log, selectedPaths]
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent, n: FileNode) => {
      e.preventDefault();
      // Right-click on an already-picked row keeps the multi-select (Finder-style).
      if (!selectedPaths.has(n.path)) {
        selectNode(n, { shift: false, toggle: false });
      }
    },
    [selectNode, selectedPaths]
  );

  return (
    <FileTreeItem
      node={node}
      depth={depth}
      onSelect={selectNode}
      onToggle={toggleExpanded}
      onDragStart={handleDragStart}
      onDropNode={handleDropNode}
      onStartRename={handleStartRename}
      onDeleteNode={handleDelete}
      onCheckTrash={handleCheckTrash}
      onTrashFile={handleTrashKeptFile}
      onContextMenu={handleContextMenu}
      editingPath={editingPath}
      editingName={editingName}
      onEditingNameChange={setEditingName}
      onRenameSubmit={handleRenameSubmit}
      onRenameCancel={() => {
        setEditingPath(null);
        setEditingProjectId(null);
        setEditingKept(null);
        setEditingName('');
      }}
      isSelected={selectedPaths.has(node.path)}
      isExpanded={expandedPaths.has(node.path)}
      parentHighlighted={parentHighlighted}
    />
  );
});

// ─── Cloud asset card ─────────────────────────────────────────────────────────
const CloudAssetCard: React.FC<{ asset: DbAsset }> = ({ asset }) => {
  const log = useLogStore((s) => s.log);

  const thumbnailUrl = asset.thumbnailPath ? `/api/assets/${asset.thumbnailPath}` : null;

  const handleDragStart = (e: React.DragEvent) => {
    const localAsset: Asset = {
      id: asset.id,
      name: asset.name,
      type: 'image',
      path: asset.thumbnailPath ?? '',
      createdAt: new Date(asset.createdAt).getTime(),
      modifiedAt: new Date(asset.updatedAt).getTime(),
      thumbnail: thumbnailUrl ?? undefined,
      metadata: { width: asset.width ?? undefined, height: asset.height ?? undefined, prompt: asset.prompt ?? undefined },
    };
    e.dataTransfer.setData('application/json', JSON.stringify(localAsset));
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleDoubleClick = () => {
    if (!thumbnailUrl) return;
    // Adds a pipeline node instead of a freeform Canvas item — the Workshop
    // is the only editor now.
    const ps = usePipelineStore.getState();
    const node = ps.addNode('image-import');
    if (node) {
      ps.renameNode(node.id, asset.name);
      ps.placeFree(node.id, 80, 90);
      ps.addVariant(node.id, {
        label: asset.name,
        image: thumbnailUrl,
        meta: { width: asset.width, height: asset.height, source: 'cloud-library', assetId: asset.id },
      });
      ps.setParam(node.id, 'file', thumbnailUrl);
    }
    log('canvas_add', `Added ${asset.name} from cloud library`);
  };

  return (
    <div
      className={styles.cloudCard}
      draggable
      onDragStart={handleDragStart}
      onDoubleClick={handleDoubleClick}
      title={`${asset.name}${asset.prompt ? `\n${asset.prompt.slice(0, 80)}` : ''}`}
    >
      {thumbnailUrl ? (
        <img src={thumbnailUrl} alt={asset.name} className={styles.cloudThumb} />
      ) : (
        <div className={styles.cloudThumbPlaceholder}>
          {asset.type === 'IMAGE' ? <Sparkles size={16} /> : <Image size={16} />}
        </div>
      )}
      <span className={styles.cloudName}>{asset.name}</span>
    </div>
  );
};

// ─── Main ExplorerPanel ───────────────────────────────────────────────────────
export const ExplorerPanel: React.FC<ExplorerPanelProps> = ({ width, onToggle }) => {
  const {
    rootNodes,
    selectedPath,
    selectPath,
    expandedPaths,
    importFiles,
  } = useFileStore();
  const log = useLogStore((s) => s.log);
  const { data: session } = useSession();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [kindFilters, setKindFilters] = useState<Record<FilterId, TriState>>(NEUTRAL_FILTERS);
  const [sortBy, setSortBy] = useState<'name' | 'date'>('name');
  const [tab, setTab] = useState<Tab>('local');
  const [selectedPaths, setSelectedPaths] = useState<string[]>(() => (selectedPath ? [selectedPath] : []));
  const [folderImportOpen, setFolderImportOpen] = useState(false);
  const [rememberedFolder, setRememberedFolder] = useState<{ name: string; location: string; source: 'browser' | 'server' } | null>(null);
  const anchorRef = useRef<string | null>(selectedPath);

  const { assets: cloudAssets, loading: cloudLoading, refresh: refreshCloud } = useAssetLibrary();

  useEffect(() => {
    if (rootNodes.length === 0) loadDemoFiles();
  }, [rootNodes.length]);

  const handleImportClick = useCallback(() => fileInputRef.current?.click(), []);

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const imported = await importFiles(files);
      log('file_import', `Imported ${imported.length} file(s)`);
    }
    e.target.value = '';
  }, [importFiles, log]);

  const sortNodes = useCallback((nodes: FileNode[]): FileNode[] => {
    return [...nodes].sort((a, b) => {
      // Folders first
      if (a.type === 'folder' && b.type !== 'folder') return -1;
      if (a.type !== 'folder' && b.type === 'folder') return 1;
      if (sortBy === 'date') {
        const aDate = a.asset?.modifiedAt || a.asset?.createdAt || 0;
        const bDate = b.asset?.modifiedAt || b.asset?.createdAt || 0;
        return bDate - aDate;
      }
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    }).map(n => ({
      ...n,
      children: n.children ? sortNodes(n.children) : undefined,
    }));
  }, [sortBy]);

  const listedProjects = useProjectsStore((s) => s.projects);
  const openProject = useUserStore((s) => s.currentProject);
  const openProjectPath = useFileStore((s) => s.currentProjectPath);
  const liveProjectId = usePipelineStore((s) => s.currentProjectId);
  const importProjectId = openProject?.id || liveProjectId || '';

  useEffect(() => {
    if (!importProjectId) {
      setRememberedFolder(null);
      return;
    }
    let live = true;
    (async () => {
      const cached = readCachedFolder(importProjectId);
      const meta = await fetchLocalFolderMeta(importProjectId).catch(() => null);
      if (!live) return;
      const serverPath = meta?.remembered?.path || cached;
      if (serverPath) {
        setRememberedFolder({
          name: meta?.remembered?.name || rememberedFolderLabel(serverPath) || serverPath,
          location: serverPath,
          source: 'server',
        });
        return;
      }
      const stored = await loadProjectFolderHandle(importProjectId);
      if (!live) return;
      if (stored?.name) {
        setRememberedFolder({ name: stored.name, location: stored.name, source: 'browser' });
      } else {
        setRememberedFolder(null);
      }
    })();
    return () => { live = false; };
  }, [importProjectId, folderImportOpen]);
  // R16 PERF-03: the canvas' pictures, not the whole `nodes` (a keystroke or a drag must not rebuild the tree).
  const livePictures = usePipelineStore((s) => livePicturesOf(s.nodes));
  const canvasProjects = useCanvasPictures();
  const projectTree = useMemo(() => mergeProjectPictures(
    rootNodes,
    listedProjects.map((project) => ({ id: project.id, name: project.name })),
    canvasProjects,
    openProject?.id ? {
      id: openProject.id,
      name: openProject.name,
      path: openProjectPath,
      pictures: liveProjectId === openProject.id ? livePictures : NO_PICTURES,
      loaded: liveProjectId === openProject.id,
    } : null,
  ), [rootNodes, listedProjects, canvasProjects, openProject?.id, openProject?.name, openProjectPath, liveProjectId, livePictures]);

  const filteredNodes = useMemo(() => sortNodes(filterTree(projectTree, filter, kindFilters)), [sortNodes, projectTree, filter, kindFilters]);
  displayedExplorerNodes = filteredNodes;
  const visibleRows = useMemo(
    () => flattenVisible(filteredNodes, expandedPaths),
    [filteredNodes, expandedPaths],
  );
  const visiblePaths = useMemo(() => visibleRows.map((row) => row.path), [visibleRows]);
  const pathIndex = useMemo(
    () => new Map(visiblePaths.map((path, index) => [path, index])),
    [visiblePaths],
  );

  // Drop paths that left the visible tree (filter, collapse, delete).
  useEffect(() => {
    setSelectedPaths((current) => {
      const next = current.filter((path) => pathIndex.has(path));
      if (next.length === current.length && next.every((path, index) => path === current[index])) {
        return current;
      }
      if (anchorRef.current && !pathIndex.has(anchorRef.current)) {
        anchorRef.current = next[0] ?? null;
      }
      return next;
    });
  }, [pathIndex]);

  // Keep the multi-select in step when something outside only sets selectedPath.
  useEffect(() => {
    if (!selectedPath) return;
    setSelectedPaths((current) => (current.includes(selectedPath) ? current : [selectedPath]));
    if (!anchorRef.current) anchorRef.current = selectedPath;
  }, [selectedPath]);

  const selectNode = useCallback((node: FileNode, mods: SelectMods) => {
    const path = node.path;
    const anchor = anchorRef.current;
    if (mods.shift && anchor && pathIndex.has(anchor) && pathIndex.has(path)) {
      const from = pathIndex.get(anchor)!;
      const to = pathIndex.get(path)!;
      const range = visiblePaths.slice(Math.min(from, to), Math.max(from, to) + 1);
      setSelectedPaths(range);
      selectPath(path);
      return;
    }
    if (mods.toggle) {
      setSelectedPaths((current) => {
        const next = current.includes(path)
          ? current.filter((item) => item !== path)
          : [...current, path];
        selectPath(next.includes(path) ? path : next[next.length - 1] ?? null);
        return next;
      });
      anchorRef.current = path;
      return;
    }
    setSelectedPaths([path]);
    selectPath(path);
    anchorRef.current = path;
  }, [pathIndex, selectPath, visiblePaths]);

  const selectionApi = useMemo<ExplorerSelectionApi>(() => ({
    selectedPaths: new Set(selectedPaths),
    selectNode,
  }), [selectedPaths, selectNode]);

  const activeFilters = Object.values(kindFilters).filter((state) => state !== 'neutral').length;
  const filtersClear = activeFilters === 0;

  const filteredCloud = cloudAssets.filter((a) => {
    const q = filter.toLowerCase().trim();
    const nameOk = !q || a.name.toLowerCase().includes(q) || a.prompt?.toLowerCase().includes(q);
    return nameOk && kindAllowed(a.type.toLowerCase(), kindFilters);
  });

  return (
    <ExplorerSelectionContext.Provider value={selectionApi}>
    <aside id="explorer-panel-left-sidebar" className={styles.explorer} style={{ width }} data-density="compact">
      <div className={styles.header}>
        <div className={styles.headerTitleRow}>
          <button 
            className={styles.toggleButton} 
            onClick={onToggle}
            title="Toggle Explorer (⌘1)"
          >
            <PanelLeft size={16} />
          </button>
          <h2 className={styles.title}>Explorer</h2>
        </div>
        <div className={styles.headerActions}>
          <Button variant="ghost" size="sm" onClick={handleImportClick} title="Import local files">
            <Upload size={14} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setFolderImportOpen(true)}
            title="Import pictures from a folder"
            data-folder-import-open
          >
            <FolderInput size={14} />
          </Button>
          {tab === 'cloud' && (
            <Button variant="ghost" size="sm" onClick={refreshCloud} title="Refresh cloud assets">
              {cloudLoading ? <Loader2 size={14} className={styles.spin} /> : <RefreshCw size={14} />}
            </Button>
          )}
        </div>
      </div>

      {/* Tab switcher */}
      <div id="explorer-tab-bar" className={styles.tabs}>
        <button
          className={`${styles.tab} ${tab === 'local' ? styles.tabActive : ''}`}
          onClick={() => setTab('local')}
        >
          <HardDrive size={12} />
          Local
        </button>
        <button
          className={`${styles.tab} ${tab === 'cloud' ? styles.tabActive : ''}`}
          onClick={() => { setTab('cloud'); if (session?.user) refreshCloud(); }}
          disabled={!session?.user}
          title={session?.user ? 'Cloud library' : 'Sign in to view cloud assets'}
        >
          {session?.user ? <Cloud size={12} /> : <CloudOff size={12} />}
          Cloud
          {cloudAssets.length > 0 && <span className={styles.tabBadge}>{cloudAssets.length}</span>}
        </button>
      </div>

      <div id="explorer-search-bar-with-filter-chips" className={styles.filterBar}>
        <div className={styles.filterSearchRow}>
          <Input
            placeholder={tab === 'cloud' ? 'Filter by name or prompt…' : 'Filter files…'}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <button
            type="button"
            className={`${styles.filterToggle} ${filtersOpen ? styles.filterToggleOn : ''}`}
            aria-expanded={filtersOpen}
            aria-label={filtersOpen ? 'Close filters' : 'Open filters'}
            title={filtersOpen ? 'Close filters' : 'Open filters, sort, and file types'}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <Filter size={14} />
            <span className={styles.filterToggleLabel}>Filters</span>
            {activeFilters > 0 && <span className={styles.filterBadge}>{activeFilters}</span>}
          </button>
        </div>
        {filtersOpen && (
          <div className={styles.filterControls} role="group" aria-label="Show or hide files and folders">
            <button
              type="button"
              className={`${styles.filterChip} ${filtersClear ? styles.filterChipOn : ''}`}
              onClick={() => setKindFilters(NEUTRAL_FILTERS)}
              title="Show every file and folder"
            >
              All
            </button>
            {FILE_FILTERS.filter(([id]) => tab === 'cloud' ? id !== 'folder' : true).map(([id, label]) => {
              const state = kindFilters[id];
              const hint = state === 'selected'
                ? `${label} are shown. Click to hide them.`
                : state === 'rejected'
                  ? `${label} are hidden. Click to clear.`
                  : `${label}. Click to show only these, then again to hide them.`;
              return (
                <button
                  key={id}
                  type="button"
                  data-state={state}
                  aria-pressed={state === 'selected'}
                  className={`${styles.filterChip} ${state === 'selected' ? styles.filterChipOn : ''} ${state === 'rejected' ? styles.filterChipOff : ''}`}
                  title={hint}
                  onClick={() => setKindFilters((current) => ({ ...current, [id]: cycleTri(current[id]) }))}
                >
                  {label}
                </button>
              );
            })}
            {tab === 'local' && (
              <>
                <button type="button" className={`${styles.filterChip} ${sortBy === 'name' ? styles.filterChipOn : ''}`} onClick={() => setSortBy('name')}>A–Z</button>
                <button type="button" className={`${styles.filterChip} ${sortBy === 'date' ? styles.filterChipOn : ''}`} onClick={() => setSortBy('date')}>Recent</button>
              </>
            )}
          </div>
        )}
      </div>

      {/* R15 CH-6: Characters of the open canvas (renders nothing outside the workshop or with no Character). */}
      {tab === 'local' && <CharacterList />}

      {tab === 'local' && (
        <div className={styles.folderMemory} data-folder-import-memory>
          <button
            type="button"
            className={styles.folderMemoryBtn}
            onClick={() => setFolderImportOpen(true)}
            title={rememberedFolder ? rememberedFolder.location : 'Choose a folder of pictures on this computer'}
          >
            <FolderOpen size={12} />
            <span>
              {rememberedFolder
                ? `Folder: ${rememberedFolder.name}`
                : 'Choose a pictures folder…'}
            </span>
          </button>
          {rememberedFolder && (
            <span className={styles.folderMemoryPath} title={rememberedFolder.location}>{rememberedFolder.location}</span>
          )}
          <div className={styles.folderMemoryActions}>
            <button type="button" onClick={() => setFolderImportOpen(true)}>Change</button>
            {rememberedFolder && (
              <button
                type="button"
                onClick={() => {
                  if (!importProjectId) return;
                  void forgetProjectFolderHandle(importProjectId);
                  void clearLocalFolder(importProjectId);
                  setRememberedFolder(null);
                }}
              >
                Forget
              </button>
            )}
          </div>
        </div>
      )}

      {/* Local tab */}
      {tab === 'local' && (
        <div
          id="explorer-file-tree-virtualized"
          className={styles.tree}
          role="tree"
          aria-multiselectable="true"
          aria-label="Project files"
        >
          {filteredNodes.map((node) => (
            <FileTreeItemWrapper key={node.id} node={node} depth={0} />
          ))}
          {filteredNodes.length === 0 && (
            <div className={styles.empty}>
              <p>No files yet</p>
              <Button variant="secondary" size="sm" onClick={handleImportClick}>
                <Upload size={14} />
                Import Images
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Cloud tab */}
      {tab === 'cloud' && (
        <div id="explorer-cloud-grid-assets" className={styles.cloudGrid}>
          {!session?.user && (
            <div className={styles.empty}>
              <Cloud size={24} style={{ opacity: 0.3 }} />
              <p>Sign in to see your cloud assets</p>
            </div>
          )}
          {session?.user && cloudLoading && filteredCloud.length === 0 && (
            <div className={styles.empty}>
              <Loader2 size={16} className={styles.spin} style={{ opacity: 0.5 }} />
              <p>Loading cloud assets…</p>
            </div>
          )}
          {session?.user && !cloudLoading && filteredCloud.length === 0 && (
            <div className={styles.empty}>
              <Sparkles size={24} style={{ opacity: 0.3 }} />
              <p>No cloud assets yet</p>
              <p style={{ fontSize: '0.6875rem', color: 'var(--text-muted)' }}>
                Generated images appear here automatically.
              </p>
            </div>
          )}
          {filteredCloud.map((asset) => (
            <CloudAssetCard key={asset.id} asset={asset} />
          ))}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*,audio/*,text/*,application/json,.glb,.gltf,.obj,.fbx,.ply,.splat,.zip,.csv,.srt,.vtt,.md,.txt"
        multiple
        className={styles.hiddenInput}
        onChange={handleFileChange}
      />
      {folderImportOpen && importProjectId && (
        <FolderImportDialog projectId={importProjectId} onClose={() => setFolderImportOpen(false)} />
      )}
    </aside>
    </ExplorerSelectionContext.Provider>
  );
};
