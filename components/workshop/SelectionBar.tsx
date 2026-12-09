import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Boxes, Check, ChevronsDownUp, ChevronsUpDown, CornerLeftUp, GalleryHorizontal, GalleryVertical, LayoutGrid, LogOut, MousePointer2, Move, Pencil, Trash2, Ungroup, X } from 'lucide-react';
import type { GroupLayout } from '@/types/pipeline';
import { STAGES, STAGE_ORDER } from '@/lib/pipeline/catalog';
import type { PipelineStageId } from '@/types/pipeline';
import styles from './WorkshopFlow.module.css';

/**
 * The actions for what is selected on the canvas, shown next to it.
 *
 * Replaces the stage wheel that used to open after a selection rectangle:
 * the wheel now only opens when a wire is dropped on empty canvas.
 * Every action also has a keyboard path (⌘G, ⇧⌘G, Delete, Esc).
 */
export interface SelectionBarProps {
  /** Canvas-local position of the bar's top-centre. */
  anchor: { x: number; y: number };
  mode: 'nodes' | 'group' | 'lane';
  count: number;
  /** The group's name (mode 'group'), or the shared group of the selected nodes. */
  groupTitle?: string;
  /** Selected nodes all sit in one group: offer "Remove from group". */
  inSharedGroup?: boolean;
  onGroup?: () => void;
  onUngroup?: () => void;
  onRemoveFromGroup?: () => void;
  onRename?: (title: string) => void;
  onMoveToStage?: (stage: PipelineStageId) => void;
  onDelete?: () => void;
  onClear: () => void;
  /** Group mode: how the group arranges its cards, and the switch for it. */
  layout?: GroupLayout;
  onLayout?: (layout: GroupLayout) => void;
  /** Group mode: folded state and toggle. */
  folded?: boolean;
  onFold?: () => void;
  /** Group mode, subgroup: the group it sits in (breadcrumb + "select parent"). */
  parentTitle?: string;
  onSelectParent?: () => void;
  /** Group mode: pick every card inside (then Group makes a subgroup, Delete deletes them…). */
  onSelectMembers?: () => void;
  /** Nodes mode: the group the selected cards share — "Group" then makes a subgroup inside it. */
  sharedGroupTitle?: string;
}

const LAYOUTS: { id: GroupLayout; label: string; Icon: typeof Move; hint: string }[] = [
  { id: 'free', label: 'Free', Icon: Move, hint: 'Free: cards stay where you put them' },
  { id: 'row', label: 'Row', Icon: GalleryHorizontal, hint: 'Row: cards side by side, left to right' },
  { id: 'column', label: 'Column', Icon: GalleryVertical, hint: 'Column: cards stacked top to bottom' },
  { id: 'grid', label: 'Grid', Icon: LayoutGrid, hint: 'Grid: cards in rows and columns' },
];

export const SelectionBar: React.FC<SelectionBarProps> = ({
  anchor, mode, count, groupTitle, inSharedGroup,
  onGroup, onUngroup, onRemoveFromGroup, onRename, onMoveToStage, onDelete, onClear,
  layout = 'free', onLayout, folded, onFold, parentTitle, onSelectParent, onSelectMembers, sharedGroupTitle,
}) => {
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(groupTitle ?? '');
  const inputRef = useRef<HTMLInputElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  // Keep the whole bar inside the canvas: near an edge it slides in instead of being squeezed,
  // wrapped or hidden under the top bar.
  const [nudge, setNudge] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => {
    const bar = barRef.current;
    const host = bar?.offsetParent as HTMLElement | null;
    if (!bar || !host) return;
    const width = bar.offsetWidth; const height = bar.offsetHeight;
    const hostW = host.clientWidth;
    const left = anchor.x - width / 2; const right = anchor.x + width / 2;
    const x = Math.round(left < 8 ? 8 - left : right > hostW - 8 ? hostW - 8 - right : 0);
    const top = anchor.y - height;
    const y = Math.round(top < 8 ? 8 - top : 0);
    setNudge((prev) => (prev.x === x && prev.y === y ? prev : { x, y }));
    // Only when the anchor or the content changes: never in a render loop.
  }, [anchor.x, anchor.y, mode, count, groupTitle, renaming, layout, folded]);

  useEffect(() => { setDraft(groupTitle ?? ''); setRenaming(false); }, [groupTitle, mode]);
  useEffect(() => { if (renaming) inputRef.current?.select(); }, [renaming]);

  const commit = () => {
    const clean = draft.trim();
    if (clean && clean !== groupTitle) onRename?.(clean);
    setRenaming(false);
  };

  const label = mode === 'group'
    ? (groupTitle || 'Group')
    : mode === 'lane'
      ? (groupTitle || 'Stage')
      : `${count} node${count === 1 ? '' : 's'}`;

  return (
    <div
      ref={barRef}
      className={styles.selectionBar}
      data-canvas-overlay
      role="toolbar"
      aria-label={`Actions for ${label}`}
      style={{ left: anchor.x, top: anchor.y, transform: `translate(calc(-50% + ${nudge.x}px), calc(-100% + ${nudge.y}px))` }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {renaming ? (
        <form
          className={styles.selectionRename}
          onSubmit={(event) => { event.preventDefault(); commit(); }}
        >
          <input
            ref={inputRef}
            className={styles.selectionRenameInput}
            value={draft}
            aria-label="Group name"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === 'Escape') { event.stopPropagation(); setDraft(groupTitle ?? ''); setRenaming(false); }
            }}
          />
          <button type="submit" className={styles.selectionBtn} aria-label="Save name" title="Save name (Enter)">
            <Check size={14} />
          </button>
        </form>
      ) : (
        <span className={styles.selectionLabel} title={parentTitle ? `${parentTitle} › ${label}` : label}>
          {parentTitle && mode === 'group' && <span className={styles.selectionCrumb}>{parentTitle} › </span>}
          {label}
        </span>
      )}

      {mode === 'nodes' && onGroup && (
        <button
          type="button"
          className={styles.selectionBtn}
          onClick={onGroup}
          title={sharedGroupTitle ? `Make a subgroup inside ${sharedGroupTitle} (⌘G)` : 'Group the selection (⌘G)'}
          aria-label={sharedGroupTitle ? 'Make a subgroup' : 'Group the selection'}
        >
          <Boxes size={14} /><span className={styles.selectionBtnText}>{sharedGroupTitle ? 'Subgroup' : 'Group'}</span>
        </button>
      )}
      {mode === 'nodes' && inSharedGroup && onRemoveFromGroup && (
        <button type="button" className={styles.selectionBtn} onClick={onRemoveFromGroup} title="Take the selection out of its group" aria-label="Remove from group">
          <LogOut size={14} /><span className={styles.selectionBtnText}>Remove from group</span>
        </button>
      )}
      {mode === 'group' && onRename && !renaming && (
        <button type="button" className={styles.selectionBtn} onClick={() => setRenaming(true)} title="Rename the group" aria-label="Rename the group">
          <Pencil size={14} /><span className={styles.selectionBtnText}>Rename</span>
        </button>
      )}
      {mode === 'group' && onLayout && (
        <span className={styles.selectionSegment} role="radiogroup" aria-label="Arrange the cards">
          {LAYOUTS.map(({ id, label: name, Icon, hint }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={layout === id}
              aria-label={name}
              title={hint}
              data-group-layout-btn={id}
              className={styles.selectionSegBtn}
              onClick={() => onLayout(id)}
            >
              <Icon size={14} />
            </button>
          ))}
        </span>
      )}
      {mode === 'group' && onFold && (
        <button type="button" className={styles.selectionBtn} onClick={onFold} title={folded ? 'Unfold the group' : 'Fold the group under its header'} aria-label={folded ? 'Unfold' : 'Fold'}>
          {folded ? <ChevronsUpDown size={14} /> : <ChevronsDownUp size={14} />}
        </button>
      )}
      {mode === 'group' && onSelectMembers && (
        <button type="button" className={styles.selectionBtn} onClick={onSelectMembers} title="Select the cards inside (to make a subgroup, move or delete some of them)" aria-label="Select the cards inside">
          <MousePointer2 size={14} />
        </button>
      )}
      {mode === 'group' && onSelectParent && (
        <button type="button" className={styles.selectionBtn} onClick={onSelectParent} title={`Select ${parentTitle ?? 'the group above'}`} aria-label="Select the group above">
          <CornerLeftUp size={14} />
        </button>
      )}
      {mode === 'group' && onUngroup && (
        <button type="button" className={styles.selectionBtn} onClick={onUngroup} title="Ungroup — the cards stay (⇧⌘G)" aria-label="Ungroup">
          <Ungroup size={14} /><span className={styles.selectionBtnText}>Ungroup</span>
        </button>
      )}
      {mode === 'nodes' && onMoveToStage && (
        <select
          className={styles.selectionSelect}
          aria-label="Move the selection into a stage lane"
          value=""
          onChange={(event) => { if (event.target.value) onMoveToStage(event.target.value as PipelineStageId); }}
        >
          <option value="">Move to lane…</option>
          {STAGE_ORDER.map((stage) => <option key={stage} value={stage}>{STAGES[stage].title}</option>)}
        </select>
      )}
      {onDelete && (
        <button type="button" className={`${styles.selectionBtn} ${styles.selectionDanger}`} onClick={onDelete} title="Delete (Delete key)" aria-label={`Delete ${label}`}>
          <Trash2 size={14} />
        </button>
      )}
      <button type="button" className={styles.selectionBtn} onClick={onClear} title="Clear the selection (Esc)" aria-label="Clear the selection">
        <X size={14} />
      </button>
    </div>
  );
};
