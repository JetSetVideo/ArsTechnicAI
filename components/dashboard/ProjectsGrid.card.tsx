/**
 * One project card of ProjectsGrid (extracted in H1-B, R-architect-3: "ProjectCard out of the grid").
 * Same DOM, test hooks and click paths as before: role="button" "Open project: <name>", ⋯ menu (Info / Edit /
 * Duplicate / Delete), favourite star, asset drawer, drag to set a parent project.
 */
import { memo, type DragEvent } from 'react';
import {
  ChevronDown, Copy, Edit, File, FileText, Film, FolderOpen, GitBranch, GripVertical, HardDrive, Image, Info, Layers,
  MoreVertical, Music, Star, StarOff, Trash2,
} from 'lucide-react';
import { formatBytes } from '../../lib/pipeline/ingest';
import type { FormatTone } from './create/projectFields';
import styles from './ProjectsGrid.module.css';

export interface CardAsset { id: string; name: string; type: string; thumbnail?: string; placeLabel?: string; placeDetail?: string }

export interface ProjectCardProps {
  project: { id: string; name: string; isFavorite?: boolean; createdAt: number; modifiedAt: number; createdBy?: string; createdOn?: string };
  assets: CardAsset[];
  cover?: string | null;
  totalBytes: number;
  chips: { id: string; label: string; tone: FormatTone }[];
  parentName?: string;
  childCount: number;
  dragSource: boolean;
  dropTarget: boolean;
  menuOpen: boolean;
  infoOpen: boolean;
  assetsOpen: boolean;
  creatorHandle: string;
  hardware: string;
  onOpen: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onMenu: (id: string | null) => void;
  onInfo: (id: string | null) => void;
  onAssets: (id: string | null) => void;
  onEdit: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onDragStart: (event: DragEvent, id: string) => void;
  onDragOver: (event: DragEvent, id: string) => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent, id: string) => void;
  onDragEnd: () => void;
}

function assetTypeIcon(type: string) {
  switch (type) {
    case 'image': return <Image size={12} />;
    case 'video': return <Film size={12} />;
    case 'audio': return <Music size={12} />;
    case 'text':
    case 'prompt': return <FileText size={12} />;
    default: return <File size={12} />;
  }
}

const formatStamp = (timestamp: number) => new Date(timestamp).toLocaleString(undefined, {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

export const ProjectCard = memo(function ProjectCard(props: ProjectCardProps) {
  const { project, assets, cover, totalBytes, chips, parentName, childCount, menuOpen, infoOpen, assetsOpen } = props;
  const id = project.id;
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open project: ${project.name}`}
      className={styles.projectCard}
      data-drag={props.dragSource ? 'source' : props.dropTarget ? 'target' : undefined}
      draggable
      onDragStart={(e) => props.onDragStart(e, id)}
      onDragOver={(e) => props.onDragOver(e, id)}
      onDragLeave={props.onDragLeave}
      onDrop={(e) => props.onDrop(e, id)}
      onDragEnd={props.onDragEnd}
      onClick={() => props.onOpen(id)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); props.onOpen(id); } }}
      onMouseLeave={(e) => {
        if (!menuOpen) return;
        const next = e.relatedTarget;
        if (next instanceof Node && e.currentTarget.contains(next)) return;
        props.onMenu(null);
        props.onInfo(null);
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
      <div className={styles.cardToolbar} data-open={menuOpen ? 'true' : undefined}>
        <div className={styles.toolbarLeft}>
          <button
            className={`${styles.toolbarBtn} ${styles.toolbarBtnFav}`}
            aria-pressed={!!project.isFavorite}
            aria-label={project.isFavorite ? 'Remove from favourites' : 'Add to favourites'}
            onClick={(e) => { e.stopPropagation(); props.onToggleFavorite(id); }}
          >
            {project.isFavorite ? <Star size={14} fill="var(--accent-tertiary)" /> : <StarOff size={14} />}
          </button>
        </div>

        <div className={styles.toolbarRight}>
          <button
            className={styles.toolbarBtn}
            aria-label="Project actions"
            aria-expanded={menuOpen}
            onClick={(e) => { e.stopPropagation(); props.onInfo(null); props.onMenu(menuOpen ? null : id); }}
          >
            <MoreVertical size={14} />
          </button>

          {menuOpen && (
            <div className={styles.menu} onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
              <button
                className={styles.menuInfoToggle}
                aria-expanded={infoOpen}
                onClick={(e) => { e.stopPropagation(); props.onInfo(infoOpen ? null : id); }}
              >
                <Info size={14} />
                Info
                <ChevronDown size={12} className={styles.assetButtonChevron} />
              </button>
              {infoOpen && (
                <div className={styles.menuInfoBody}>
                  <div><span>Created</span><b>{formatStamp(project.createdAt)}</b></div>
                  <div><span>Updated</span><b>{formatStamp(project.modifiedAt)}</b></div>
                  <div><span>Creator</span><b>@{project.createdBy || props.creatorHandle}</b></div>
                  <div><span>Hardware</span><b>{project.createdOn || props.hardware}</b></div>
                </div>
              )}
              <div className={styles.menuDivider} />
              <button onClick={(e) => { e.stopPropagation(); props.onEdit(id); }}>
                <Edit size={14} />
                Edit
              </button>
              <button onClick={() => props.onDuplicate(id)}>
                <Copy size={14} />
                Duplicate
              </button>
              <div className={styles.menuDivider} />
              <button className={styles.menuDanger} onClick={() => props.onDelete(id)}>
                <Trash2 size={14} />
                Delete
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Info overlay at the bottom */}
      <div className={styles.info} data-expanded={assetsOpen ? 'true' : undefined}>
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
          <div className={`${styles.hierarchyBadge} ${styles.hierarchyBadgeParent}`}>
            <GitBranch size={9} /> Parent of {childCount} project{childCount > 1 ? 's' : ''}
          </div>
        )}

        <div className={styles.meta}>
          <span className={styles.metaItem} title="Total size of this project's assets">
            <HardDrive size={12} />
            {assets.length === 0 ? '0 B' : totalBytes > 0 ? formatBytes(totalBytes) : '…'}
          </span>
          <button
            className={styles.assetButton}
            aria-expanded={assetsOpen}
            onClick={(e) => { e.stopPropagation(); props.onAssets(assetsOpen ? null : id); }}
          >
            <Layers size={12} />
            {assets.length} asset{assets.length !== 1 ? 's' : ''}
            <ChevronDown size={10} className={styles.assetButtonChevron} />
          </button>
        </div>

        {/* One indicator: the count opens the type breakdown and the files. */}
        {assetsOpen && (
          <div className={styles.assetListExpanded} onClick={(e) => e.stopPropagation()}>
            {assets.length === 0 ? (
              <div className={styles.assetListEmpty}>No assets yet</div>
            ) : (
              <>
                <div className={styles.mediaBadges}>
                  {(['image', 'video', 'audio', 'text', 'model_3d'] as const).map((type) => {
                    const count = assets.filter((asset) => asset.type === type || (type === 'text' && asset.type === 'prompt')).length;
                    if (count === 0) return null;
                    return (
                      <span key={type} className={styles.mediaBadge} data-type={type === 'model_3d' ? 'folder' : type}>
                        {assetTypeIcon(type)} {count}
                      </span>
                    );
                  })}
                </div>
                {assets.map((asset) => (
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
});
