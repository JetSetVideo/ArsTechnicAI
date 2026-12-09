/**
 * HomeLeftPanel — Left sidebar for the home dashboard.
 * Connected to real fileStore data. Shows folder tree,
 * asset categories with live counts, quick actions.
 */
import React, { useState, useCallback, useMemo, useEffect } from 'react';
import {
  FolderOpen, Folder, FolderPlus, FileText, Image, Film, Music,
  ChevronLeft, ChevronRight, ChevronDown, Sparkles, Pencil, Download,
  BookOpen, Palette, RefreshCw, FolderClock, GitBranch,
} from 'lucide-react';
import { useFileStore, loadDemoFiles } from '../../stores/fileStore';
import { useProjectsStore } from '../../stores/projectsStore';
import { useUserStore } from '../../stores/userStore';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useCanvasPictures } from '@/hooks/useCanvasPictures';
import { mergeProjectPictures, picturesFromNodes } from '@/lib/pipeline/canvasPictures';
import { WorkflowMenu } from '../workshop/WorkflowMenu';
import { BlueprintShelf } from '../workshop/BlueprintShelf';
import styles from './HomeLeftPanel.module.css';
import type { FileNode } from '../../types';

/** The id the home grid understands: a project, one of its pictures, or a real folder path. */
export function homeTreeKey(node: FileNode): string {
  if (node.id.startsWith('project-folder:') || node.id.startsWith('canvas:')) return node.id;
  return node.path;
}

interface HomeLeftPanelProps {
  onSelectFolder?: (path: string) => void;
  onNewFolder?: () => void;
  onNewProject?: () => void;
  onOpenCharacterCreator?: () => void;
  onToggleAssetCreator?: () => void;
  assetCreatorOpen?: boolean;
  onOpenTemplate?: () => void;
  onToolAction?: (id: string) => void;
  activeTool?: string;
  selectedPath?: string;
}

const FolderItem: React.FC<{
  node: FileNode;
  depth: number;
  selectedPath?: string;
  onSelect: (id: string) => void;
}> = ({ node, depth, selectedPath, onSelect }) => {
  const [expanded, setExpanded] = useState(depth < 1);
  const children = node.children ?? [];
  const isFolder = node.type === 'folder';
  const key = homeTreeKey(node);
  const isSelected = selectedPath === key;
  const thumb = !isFolder ? node.asset?.thumbnail : undefined;

  const fileIcon = () => {
    if (thumb) return <img src={thumb} alt="" className={styles.folderThumb} />;
    switch (node.asset?.type) {
      case 'image': return <Image size={12} />;
      case 'video': return <Film size={12} />;
      case 'audio': return <Music size={12} />;
      case 'text': return <FileText size={12} />;
      default: return <FileText size={12} />;
    }
  };

  return (
    <div>
      <button
        className={`${styles.folderItem} gn-menu-item`}
        aria-current={isSelected ? 'true' : undefined}
        style={{ '--depth': depth } as React.CSSProperties}
        onClick={() => {
          if (isFolder && children.length > 0) setExpanded((open) => !open);
          onSelect(key);
        }}
      >
        <span className={styles.folderIcon}>
          {isFolder
            ? (expanded && children.length > 0 ? <FolderOpen size={12} /> : <Folder size={12} />)
            : fileIcon()}
        </span>
        <span className={styles.folderName}>{node.name}</span>
        {isFolder && children.length > 0 && (
          <span className={styles.folderCount}>{children.length}</span>
        )}
        {isFolder && children.length > 0 && (
          <span className={styles.chev} aria-hidden="true">{expanded ? <ChevronDown size={10} /> : <ChevronRight size={10} />}</span>
        )}
      </button>
      {expanded && children.length > 0 && (
        <div className={styles.folderChildren}>
          {children.map((child) => (
            <FolderItem
              key={child.id || child.path}
              node={child}
              depth={depth + 1}
              selectedPath={selectedPath}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
};

const TOOL_GROUPS: { id: string; label: string; tools: { id: string; label: string }[] }[] = [
  { id: 'generate', label: 'Generate', tools: [
    { id: 'gen-image', label: 'Image' },
    { id: 'gen-video', label: 'Video' },
    { id: 'gen-music', label: 'Sound' },
    { id: 'character', label: 'Character' },
    { id: 'template', label: 'Template' },
  ]},
  { id: 'draw', label: 'Draw', tools: [
    { id: 'brush', label: 'Brush' },
    { id: 'eraser', label: 'Eraser' },
    { id: 'text', label: 'Text' },
  ]},
  { id: 'export', label: 'Export', tools: [
    { id: 'export', label: 'Export' },
    { id: 'publish', label: 'Publish' },
  ]},
];

export const HomeLeftPanel: React.FC<HomeLeftPanelProps> = ({
  onSelectFolder, onNewFolder, onToggleAssetCreator, assetCreatorOpen,
  onOpenCharacterCreator, onOpenTemplate, onToolAction, activeTool, selectedPath,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [workflowsOpen, setWorkflowsOpen] = useState(false);
  const [blueprintsOpen, setBlueprintsOpen] = useState(false);
  const [shelvesOpen, setShelvesOpen] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(max-width: 800px)').matches) setCollapsed(true);
  }, []);

  // Same tree the workshop explorer shows: every project, and the pictures on its canvas.
  const rootNodes = useFileStore((s) => s.rootNodes);
  const createFolder = useFileStore((s) => s.createFolder);
  const openProjectPath = useFileStore((s) => s.currentProjectPath);
  const listedProjects = useProjectsStore((s) => s.projects);
  const openProject = useUserStore((s) => s.currentProject);
  const liveProjectId = usePipelineStore((s) => s.currentProjectId);
  const liveNodes = usePipelineStore((s) => s.nodes);
  const canvasProjects = useCanvasPictures();

  useEffect(() => {
    if (rootNodes.length === 0) loadDemoFiles();
  }, [rootNodes.length]);

  const folderTree = useMemo(() => mergeProjectPictures(
    rootNodes,
    listedProjects.map((project) => ({ id: project.id, name: project.name })),
    canvasProjects,
    openProject?.id ? {
      id: openProject.id,
      name: openProject.name,
      path: openProjectPath,
      pictures: liveProjectId === openProject.id ? picturesFromNodes(liveNodes) : [],
    } : null,
  ), [rootNodes, listedProjects, canvasProjects, openProject?.id, openProject?.name, openProjectPath, liveProjectId, liveNodes, refreshKey]);

  const handleSelect = useCallback((id: string) => {
    onSelectFolder?.(id);
  }, [onSelectFolder]);

  const handleRefresh = () => setRefreshKey(k => k + 1);

  const renderGroupIcon = (groupId: string, size: number) => {
    if (groupId === 'generate') return <Sparkles size={size} />;
    if (groupId === 'draw') return <Pencil size={size} />;
    return <Download size={size} />;
  };

  if (collapsed) {
    return (
      <div className={styles.panelCollapsed} data-size="sm">
        <button
          type="button"
          className={`${styles.expandBtn} gn-icon-btn`}
          data-variant="ghost"
          onClick={() => setCollapsed(false)}
          title="Expand panel"
          aria-label="Expand panel"
        >
          <ChevronRight size={14} />
        </button>
        <div className={styles.collapsedIcons}>
          {TOOL_GROUPS.map((group) => (
            <button
              key={group.id}
              type="button"
              className="gn-icon-btn"
              data-variant="ghost"
              title={group.label}
              aria-label={group.label}
              aria-pressed={openGroup === group.id}
              onClick={() => {
                setCollapsed(false);
                setOpenGroup(group.id);
                if (group.id === 'generate') onToolAction?.('gen-image');
              }}
            >
              {renderGroupIcon(group.id, 14)}
            </button>
          ))}
          <button
            type="button"
            className="gn-icon-btn"
            data-variant="ghost"
            title="Asset Creator"
            aria-label="Asset Creator"
            aria-pressed={!!assetCreatorOpen}
            onClick={() => {
              setCollapsed(false);
              (onToggleAssetCreator ?? onOpenCharacterCreator)?.();
            }}
          >
            <Palette size={14} />
          </button>
          <button
            type="button"
            className="gn-icon-btn"
            data-variant="ghost"
            title="New Template"
            aria-label="New Template"
            onClick={() => {
              setCollapsed(false);
              onOpenTemplate?.();
            }}
          >
            <BookOpen size={14} />
          </button>
          <button
            type="button"
            className="gn-icon-btn"
            data-variant="ghost"
            title="Workflows"
            aria-label="Workflows"
            aria-pressed={workflowsOpen}
            onClick={() => {
              setCollapsed(false);
              setWorkflowsOpen(true);
            }}
          >
            <FolderClock size={14} />
          </button>
          <button
            type="button"
            className="gn-icon-btn"
            data-variant="ghost"
            title="Blueprints"
            aria-label="Blueprints"
            aria-pressed={blueprintsOpen}
            onClick={() => {
              setCollapsed(false);
              setBlueprintsOpen(true);
            }}
          >
            <GitBranch size={14} />
          </button>
          <button
            type="button"
            className="gn-icon-btn"
            data-variant="ghost"
            title="Files"
            aria-label="Files"
            aria-pressed={shelvesOpen}
            onClick={() => {
              setCollapsed(false);
              setShelvesOpen(true);
            }}
          >
            <FolderOpen size={14} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <button
          type="button"
          className="gn-icon-btn"
          data-variant="ghost"
          onClick={() => setCollapsed(true)}
          title="Collapse"
          aria-label="Collapse"
        >
          <ChevronLeft size={13} />
        </button>
        <div className={styles.inventory}>
          <span>Workspace</span>
        </div>
      </div>

      <div className={styles.panelBody}>
        <div className={styles.quickActions} data-size="sm">
          {TOOL_GROUPS.map((group) => (
            <div key={group.id} className={styles.toolGroup}>
              <button type="button" className={`${styles.quickAction} gn-menu-item`} aria-expanded={openGroup === group.id} onClick={() => {
                const closing = openGroup === group.id;
                setOpenGroup(closing ? null : group.id);
                if (group.id === 'generate') onToolAction?.(closing ? 'gen-close' : 'gen-image');
              }}>
                {renderGroupIcon(group.id, 12)}
                {group.label}
                <span className={styles.chev} aria-hidden="true">{openGroup === group.id ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</span>
              </button>
              {openGroup === group.id && group.tools.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  className={`${styles.quickAction} ${styles.toolItem} gn-menu-item`}
                  aria-current={activeTool === tool.id ? 'true' : undefined}
                  onClick={() => onToolAction?.(tool.id)}
                >
                  {tool.label}
                </button>
              ))}
            </div>
          ))}
          <button
            type="button"
            className={`${styles.quickAction} gn-menu-item`}
            onClick={onToggleAssetCreator ?? onOpenCharacterCreator}
            aria-expanded={assetCreatorOpen}
            aria-pressed={!!assetCreatorOpen}
          >
            <Palette size={12} /> Asset Creator
          </button>
          <button type="button" className={`${styles.quickAction} gn-menu-item`} onClick={onOpenTemplate}>
            <BookOpen size={12} /> New Template
          </button>
          <WorkflowMenu
            scope="global"
            inline
            open={workflowsOpen}
            onOpenChange={setWorkflowsOpen}
            renderTrigger={({ toggle, open }) => (
              <button type="button" className={`${styles.quickAction} gn-menu-item`} onClick={toggle} aria-expanded={open}>
                <FolderClock size={12} /> Saved versions
                <span className={styles.chev} aria-hidden="true">{open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</span>
              </button>
            )}
          />
          <BlueprintShelf variant="home" open={blueprintsOpen} onOpenChange={setBlueprintsOpen} />
          <button type="button" className={`${styles.quickAction} gn-menu-item`} onClick={() => setShelvesOpen((open) => !open)} aria-expanded={shelvesOpen}>
            <FolderOpen size={12} /> Files
            <span className={styles.chev} aria-hidden="true">{shelvesOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</span>
          </button>
        </div>
        {shelvesOpen && (
          <div className={styles.folderTree} data-size="sm">
            <div className={styles.fileActions}>
              <button type="button" className="gn-btn" data-variant="ghost" title="Refresh the file list" onClick={handleRefresh}><RefreshCw size={11} /> Refresh</button>
              <button type="button" className="gn-btn" data-variant="ghost" title="New folder in the workspace" onClick={() => {
                const name = window.prompt('Folder name');
                if (!name?.trim()) return;
                createFolder(selectedPath?.startsWith('/') ? selectedPath : '/', name.trim());
                onNewFolder?.();
              }}><FolderPlus size={12} /> Folder</button>
            </div>
            {folderTree.map(node => (
              <FolderItem
                key={node.id}
                node={node}
                depth={0}
                selectedPath={selectedPath}
                onSelect={handleSelect}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default HomeLeftPanel;
