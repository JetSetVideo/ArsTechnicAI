import React, { useLayoutEffect, useRef, useState } from 'react';
import { Boxes, Film, LogOut, Trash2, X } from 'lucide-react';
import { STAGES, STAGE_ORDER } from '@/lib/pipeline/catalog';
import type { PipelineStageId } from '@/types/pipeline';
import { sendSelectionToFilm } from './film/links/filmActions';
import styles from './WorkshopFlow.module.css';

/**
 * The actions for picked cards or a selected stage lane, shown next to them.
 *
 * A selected GROUP shows its tools in its own header instead (flow/GroupToolbar.tsx, W8 G1).
 * Every action also has a keyboard path (⌘G, F, Delete, Esc).
 */
export interface SelectionBarProps {
  /** Canvas-local position of the bar's top-centre. */
  anchor: { x: number; y: number };
  mode: 'nodes' | 'lane';
  count: number;
  /** The lane's name (mode 'lane'). */
  groupTitle?: string;
  /** Selected nodes all sit in one group: offer "Remove from group". */
  inSharedGroup?: boolean;
  onGroup?: () => void;
  onRemoveFromGroup?: () => void;
  onMoveToStage?: (stage: PipelineStageId) => void;
  onDelete?: () => void;
  onClear: () => void;
  /** Nodes mode: the group the selected cards share — "Group" then makes a subgroup inside it. */
  sharedGroupTitle?: string;
}

export const SelectionBar: React.FC<SelectionBarProps> = ({
  anchor, mode, count, groupTitle, inSharedGroup,
  onGroup, onRemoveFromGroup, onMoveToStage, onDelete, onClear, sharedGroupTitle,
}) => {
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
  }, [anchor.x, anchor.y, mode, count, groupTitle]);

  const label = mode === 'lane'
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
      <span className={styles.selectionLabel} title={label}>{label}</span>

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
      {mode === 'nodes' && (
        // R13 D10: picked cards → the target Film (one undo step); same action as the F key.
        <button
          type="button"
          className={styles.selectionBtn}
          data-film-add="selection"
          onClick={() => { sendSelectionToFilm(); }}
          title="Add the selection to the film (F)"
          aria-label="Add to film (F)"
        >
          <Film size={14} /><span className={styles.selectionBtnText}>Add to film</span>
        </button>
      )}
      {mode === 'nodes' && inSharedGroup && onRemoveFromGroup && (
        <button type="button" className={styles.selectionBtn} onClick={onRemoveFromGroup} title="Take the selection out of its group" aria-label="Remove from group">
          <LogOut size={14} /><span className={styles.selectionBtnText}>Remove from group</span>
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
