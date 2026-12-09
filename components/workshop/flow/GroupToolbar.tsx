import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BookmarkPlus, Check, CornerLeftUp, FoldVertical, GalleryHorizontal, GalleryVertical, LayoutGrid,
  MousePointer2, Move, Pencil, Scan, Trash2, UnfoldVertical, Ungroup,
} from 'lucide-react';
import type { GroupLayout } from '@/types/pipeline';
import { CLUSTER_HEADER } from '@/lib/pipeline/clusterLayout';
import { SaveWorkflowDialog } from './SaveWorkflowDialog';
import css from './Groups.module.css';

const LAYOUTS: { id: GroupLayout; label: string; Icon: typeof Move; hint: string }[] = [
  { id: 'free', label: 'Free', Icon: Move, hint: 'Free: cards stay where you put them' },
  { id: 'row', label: 'Row', Icon: GalleryHorizontal, hint: 'Row: cards side by side' },
  { id: 'column', label: 'Column', Icon: GalleryVertical, hint: 'Column: cards top to bottom' },
  { id: 'grid', label: 'Grid', Icon: LayoutGrid, hint: 'Grid: cards in rows and columns' },
];

/** Screen scale of the tools at a canvas zoom: full size (28 px targets) when zoomed out, ≤ 115 % when zoomed in. */
export function toolsScreenScale(zoom: number): number {
  return Math.min(1.15, Math.max(1, zoom));
}

type Span = { left: number; right: number };

/**
 * Horizontal nudge (screen px) that keeps the tools readable: centred on the plate, sliding
 * along it to stay in the visible part, and ALWAYS inside the canvas (canvas beats plate: a
 * toolbar wider than a subgroup's plate is never cut at the canvas's left/right edge).
 */
export function toolsNudgeX(tools: Span, plate: Span, canvas: Span, pad = 8): number {
  const width = tools.right - tools.left;
  const cl = canvas.left + pad; const cr = canvas.right - pad;
  const lo = Math.max(cl, plate.left); const hi = Math.min(cr, plate.right);
  let x = 0;
  if (width > plate.right - plate.left) x = 0; // wider than the plate: centred on it…
  else if (width > hi - lo) x = (lo + hi) / 2 - (tools.left + tools.right) / 2;
  else if (tools.left < lo) x = lo - tools.left;
  else if (tools.right > hi) x = hi - tools.right;
  // …then clamped into the canvas (left edge wins when the canvas is narrower than the tools).
  if (tools.right + x > cr) x = cr - tools.right;
  if (tools.left + x < cl) x = cl - tools.left;
  return x;
}

export interface GroupToolbarProps {
  groupId: string;
  title: string;
  /** Plate box in scene units (as drawn: folded plates are smaller). */
  box: { x: number; y: number; w: number };
  zoom: number;
  stageColor: string;
  layout: GroupLayout;
  folded: boolean;
  parentTitle?: string;
  /** Focus the first tool when shown (opened from the keyboard). */
  autoFocus?: boolean;
  onRename: (title: string) => void;
  onLayout: (layout: GroupLayout) => void;
  onFit: () => void;
  onFold: () => void;
  onSelectMembers: () => void;
  onSelectParent?: () => void;
  onUngroup: () => void;
  onDelete?: () => void;
  /** Esc: drop the selection (focus goes back to the header). */
  onClose: () => void;
}

/**
 * G1 — a selected group's tools, centred on its own header. Lives in scene space (moves and
 * zooms with the plate) but is counter-scaled so it keeps a readable screen size; rendered
 * outside the plate so it is never clipped by it. role=toolbar, ←/→ move between tools.
 */
export const GroupToolbar: React.FC<GroupToolbarProps> = ({
  groupId, title, box, zoom, stageColor, layout, folded, parentTitle, autoFocus,
  onRename, onLayout, onFit, onFold, onSelectMembers, onSelectParent, onUngroup, onDelete, onClose,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(title);
  // W10: "Save as workflow" dialog (name, exposed border ports, keep values).
  const [saving, setSaving] = useState(false);

  useEffect(() => { setDraft(title); setRenaming(false); }, [title, groupId]);
  useEffect(() => { if (renaming) inputRef.current?.select(); }, [renaming]);
  useEffect(() => {
    if (autoFocus) ref.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }, [autoFocus, groupId]);

  // Closing with focus inside (Esc, a tool that changes the selection): hand focus back to the
  // group's header so the keyboard never falls to <body>. Runs before the DOM node goes away.
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (!el || !el.contains(document.activeElement)) return;
      requestAnimationFrame(() => {
        if (document.activeElement && document.activeElement !== document.body) return;
        const header = document.querySelector<HTMLElement>(`[data-cluster-id="${CSS.escape(groupId)}"] [data-group-header]`);
        header?.focus({ preventScroll: true });
      });
    };
  }, [groupId]);

  // Keep the tools on screen: they slide along the header when the plate's centre is out of
  // view (wide plates at high zoom), and stick under the canvas top while the plate is still
  // visible below it. Never past the plate's own edges.
  const [nudge, setNudge] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    const canvas = el?.closest<HTMLElement>('[aria-roledescription="canvas"]');
    const plate = document.querySelector<HTMLElement>(`[data-cluster-id="${CSS.escape(groupId)}"]`);
    if (!el || !canvas || !plate) return;
    const r = el.getBoundingClientRect(); const c = canvas.getBoundingClientRect(); const pr = plate.getBoundingClientRect();
    const pad = 8;
    const left = r.left - nudge.x; const right = r.right - nudge.x; const top = r.top - nudge.y;
    const x = Math.round(toolsNudgeX({ left, right }, { left: pr.left, right: pr.right }, { left: c.left, right: c.right }, pad));
    let y = 0;
    if (top < c.top + pad) y = Math.max(0, Math.min(c.top + pad - top, pr.bottom - r.height - 8 - top));
    y = Math.round(y);
    if (Math.abs(x - nudge.x) > 0.5 || Math.abs(y - nudge.y) > 0.5) setNudge({ x, y });
  });

  const commit = () => {
    const clean = draft.trim();
    if (clean && clean !== title) onRename(clean);
    setRenaming(false);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && !renaming && !saving) {
      event.stopPropagation();
      onClose();
      return;
    }
    if ((event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') || renaming) return;
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    event.preventDefault();
    const next = items[(at + (event.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length];
    next?.focus();
  };

  const scale = toolsScreenScale(zoom) / (zoom || 1);
  return (
    <div
      ref={ref}
      className={css.tools}
      role="toolbar"
      aria-label={`Tools for group ${title}`}
      data-group-tools={groupId}
      data-canvas-overlay
      style={{
        left: box.x + box.w / 2,
        top: box.y + CLUSTER_HEADER / 2,
        transform: `translate(${nudge.x / (zoom || 1)}px, ${nudge.y / (zoom || 1)}px) translate(-50%, -50%) scale(${scale})`,
        ['--stage-color' as string]: stageColor,
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={onKeyDown}
    >
      {renaming ? (
        <form style={{ display: 'contents' }} onSubmit={(event) => { event.preventDefault(); commit(); }}>
          <input
            ref={inputRef}
            className={css.nameInput}
            value={draft}
            aria-label="Group name"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === 'Escape') { event.stopPropagation(); setDraft(title); setRenaming(false); }
            }}
          />
          <button type="submit" className={css.tool} aria-label="Save name" title="Save name (Enter)"><Check size={14} /></button>
        </form>
      ) : (
        <button
          type="button"
          className={`${css.tool} ${css.name}`}
          data-tool="rename"
          aria-label={`Rename ${title}`}
          title={parentTitle ? `${parentTitle} › ${title} — click to rename` : 'Click to rename'}
          onClick={() => setRenaming(true)}
        >
          <Pencil size={12} />
          <span className={css.nameText}>
            {parentTitle && <span className={css.crumb}>{parentTitle} › </span>}
            {title}
          </span>
        </button>
      )}
      <span className={css.sep} />
      <span className={css.segment} role="radiogroup" aria-label="Arrange the cards">
        {LAYOUTS.map(({ id, label, Icon, hint }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={layout === id}
            aria-label={label}
            title={hint}
            data-group-layout-btn={id}
            className={css.seg}
            onClick={() => onLayout(id)}
          >
            <Icon size={14} />
          </button>
        ))}
      </span>
      <span className={css.sep} />
      <button type="button" className={css.tool} data-tool="fit" onClick={onFit} aria-label="Fit the plate" title="Fit the plate around its cards (or double-click a corner)" disabled={folded}>
        <Scan size={14} />
      </button>
      <button
        type="button"
        className={css.tool}
        data-tool="fold"
        onClick={onFold}
        aria-pressed={folded}
        aria-label={folded ? `Open ${title}` : `Fold ${title}`}
        title={folded ? 'Open the group' : 'Fold the group into a deck'}
      >
        {folded ? <UnfoldVertical size={14} /> : <FoldVertical size={14} />}
        <span>{folded ? 'Open' : 'Fold'}</span>
      </button>
      <span className={css.sep} />
      <button type="button" className={css.tool} data-tool="members" onClick={onSelectMembers} aria-label="Select the cards inside" title="Select the cards inside">
        <MousePointer2 size={14} />
      </button>
      {onSelectParent && (
        <button type="button" className={css.tool} data-tool="parent" onClick={onSelectParent} aria-label="Select the group above" title={`Select ${parentTitle ?? 'the group above'}`}>
          <CornerLeftUp size={14} />
        </button>
      )}
      <button
        type="button"
        className={css.tool}
        data-tool="save-workflow"
        onClick={() => setSaving(true)}
        aria-label="Save as workflow"
        title="Save as workflow — reuse this group in any project (My workflows)"
      >
        <BookmarkPlus size={14} />
      </button>
      {saving && <SaveWorkflowDialog groupId={groupId} title={title} onClose={() => setSaving(false)} />}
      <button type="button" className={css.tool} data-tool="ungroup" onClick={onUngroup} aria-label="Ungroup" title="Ungroup — the cards stay (⇧⌘G)">
        <Ungroup size={14} />
      </button>
      {onDelete && (
        <button type="button" className={`${css.tool} ${css.danger}`} data-tool="delete" onClick={onDelete} aria-label={`Delete ${title}`} title="Delete the group from the canvas (Delete)">
          <Trash2 size={14} />
        </button>
      )}
    </div>
  );
};
