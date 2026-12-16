import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BookmarkPlus, Check, ChevronRight, Film, GalleryHorizontal, GalleryVertical, LayoutGrid,
  MousePointer2, Pencil, Shapes, Shrink, Trash2, Ungroup,
} from 'lucide-react';
import type { GroupLayout } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import {
  ARRANGEMENT_HINT, ARRANGEMENT_LABEL, arrangementKeyTarget, arrangementOrder, toolbarKeyTarget,
} from '@/lib/pipeline/groupHeader';
import { SaveWorkflowDialog } from './SaveWorkflowDialog';
import { sendGroupToFilm } from '../film/links/filmActions';
import workshopStyles from '../WorkshopFlow.module.css';
import css from './Groups.module.css';

/** Free placement = scattered shapes (not the four-way Move cross, which reads as "drag the group"). */
const ARRANGEMENT_ICON: Record<GroupLayout, typeof Shapes> = {
  free: Shapes,
  row: GalleryHorizontal,
  column: GalleryVertical,
  grid: LayoutGrid,
};

/** How long a short tool notice ("Already fitted") stays visible. */
const NOTICE_MS = 1800;
/** Screen px the tools keep from the canvas edges when they are nudged back into view. */
const CANVAS_EDGE_MARGIN_PX = 8;

/** One roving tab stop per tool (APG toolbar); the arrange segment counts as one tool. */
type ToolKey = 'parent' | 'rename' | 'arrange' | 'fit' | 'members' | 'film' | 'save-workflow' | 'ungroup' | 'delete';

// ── Arrange cards segment ──────────────────────────────────────────────────

interface ArrangeSegmentProps {
  layout: GroupLayout;
  /** This segment holds the toolbar's single tab stop. */
  tabStop: boolean;
  onLayout: (layout: GroupLayout) => void;
}

/**
 * "Arrange cards" segment. Collapsed: ONE disclosure button ("Arrange cards: Grid",
 * aria-expanded=false) showing the active arrangement and a caret. Pressed: a radiogroup with one
 * tab stop (the checked option); the other options open to the RIGHT of the active one, so the
 * option under the pointer never moves. ←/→ (↑/↓, Home, End) move between the options, Enter /
 * Space picks and collapses; Esc, a click elsewhere or focus leaving collapses it.
 */
const ArrangeSegment: React.FC<ArrangeSegmentProps> = ({ layout, tabStop, onLayout }) => {
  // ── Local state ──
  const segmentRef = useRef<HTMLSpanElement>(null);
  const [expanded, setExpanded] = useState(false);

  // ── Derived ──
  const options = arrangementOrder(layout);
  const activeName = `Arrange cards: ${ARRANGEMENT_LABEL[layout]}`;

  // ── Handlers ──
  const optionButtons = () => [...(segmentRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];

  const collapse = (refocusActive: boolean) => {
    setExpanded(false);
    if (refocusActive) optionButtons()[0]?.focus({ preventScroll: true });
  };

  const onOptionClick = (event: React.MouseEvent, option: GroupLayout) => {
    if (!expanded) { setExpanded(true); return; }
    // The second press of a double-click on the active option only keeps the segment as it is.
    if (event.detail > 1 && option !== layout) return;
    if (option !== layout) onLayout(option);
    setExpanded(false);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!expanded) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      collapse(true);
      return;
    }
    const buttons = optionButtons();
    const target = arrangementKeyTarget(event.key, buttons.indexOf(document.activeElement as HTMLButtonElement), buttons.length);
    if (target === null) return;
    event.preventDefault();
    event.stopPropagation();
    buttons[target]?.focus({ preventScroll: true });
  };

  const onBlur = (event: React.FocusEvent) => {
    if (expanded && !segmentRef.current?.contains(event.relatedTarget as Node | null)) setExpanded(false);
  };

  // ── Effects ──
  // Click-away collapses (capture: runs before the canvas or a header handles the press).
  useEffect(() => {
    if (!expanded) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (!segmentRef.current?.contains(event.target as Node)) setExpanded(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [expanded]);

  // ── Render ──
  return (
    <span
      ref={segmentRef}
      className={css.segment}
      role={expanded ? 'radiogroup' : undefined}
      aria-label={expanded ? 'Arrange cards' : undefined}
      data-tool="arrange"
      data-group-arrange
      data-expanded={expanded ? '' : undefined}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      {options.map((option) => {
        const Icon = ARRANGEMENT_ICON[option];
        const active = option === layout;
        const shown = expanded || active;
        const name = `Arrange cards: ${ARRANGEMENT_LABEL[option]}`;
        const radioProps = expanded ? { role: 'radio', 'aria-checked': active } : {};
        const triggerProps = !expanded && active
          ? { 'aria-expanded': false, 'aria-haspopup': 'true' as const, 'aria-label': activeName }
          : { 'aria-label': name };
        return (
          <button
            key={option}
            type="button"
            {...radioProps}
            {...triggerProps}
            aria-hidden={shown ? undefined : true}
            title={!expanded && active
              ? `${activeName} — ${ARRANGEMENT_HINT[option]}. Press to choose another arrangement`
              : `${name} — ${ARRANGEMENT_HINT[option]}`}
            // One tab stop: the active option, and only while the segment holds the toolbar's stop
            // (expanded, the radiogroup keeps it on the checked option; arrows move the focus).
            tabIndex={active && (tabStop || expanded) ? 0 : -1}
            data-group-layout-btn={option}
            data-active={active ? '' : undefined}
            className={css.seg}
            onClick={(event) => onOptionClick(event, option)}
          >
            <Icon size={14} aria-hidden />
            {!expanded && active && <ChevronRight size={10} aria-hidden className={css.segCaret} />}
          </button>
        );
      })}
    </span>
  );
};

// ── Group tools row ─────────────────────────────────────────────────────────

export interface GroupToolbarProps {
  groupId: string;
  title: string;
  parentTitle?: string;
  layout: GroupLayout;
  folded: boolean;
  /** Focus the first tool when shown (opened from the keyboard). */
  autoFocus?: boolean;
  onRename: (title: string) => void;
  onLayout: (layout: GroupLayout) => void;
  /** Fit frame to cards; returns false when the frame was already tight (nothing changed). */
  onFit: () => boolean;
  onSelectMembers: () => void;
  onSelectParent?: () => void;
  onUngroup: () => void;
  onDelete?: () => void;
  /** Esc: drop the selection (focus goes back to the header). */
  onClose: () => void;
}

/**
 * G1 — a selected group's tools, drawn INSIDE its plate header row (GroupPlates renders them in
 * `.headInner`), so they scale and move with the header like the title. role=toolbar with ONE tab
 * stop: ←/→ move between the tools (wrapping), Home / End jump to the ends, Esc drops the
 * selection. When the row would leave the canvas, the header content is nudged back into view.
 */
export const GroupToolbar: React.FC<GroupToolbarProps> = ({
  groupId, title, parentTitle, layout, folded, autoFocus,
  onRename, onLayout, onFit, onSelectMembers, onSelectParent, onUngroup, onDelete, onClose,
}) => {
  // ── Store selectors ──
  const viewport = usePipelineStore((state) => state.viewport);

  // ── Local state ──
  const toolbarRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const renameButtonRef = useRef<HTMLButtonElement>(null);
  /** The keyboard is working inside the tools: when they close, focus goes back to the header. */
  const keyboardInside = useRef(false);
  /** Rename ended from the keyboard (Enter / Esc): focus returns to the rename button. */
  const refocusRename = useRef(false);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(title);
  // W10: "Save as workflow" dialog (name, exposed border ports, keep values).
  const [savingWorkflow, setSavingWorkflow] = useState(false);
  const [rovingTool, setRovingTool] = useState<ToolKey>('rename');
  const [notice, setNotice] = useState<string | null>(null);

  // ── Derived ──
  const toolKeys: ToolKey[] = [
    ...(onSelectParent ? ['parent' as const] : []),
    'rename', 'arrange', 'fit', 'members', 'film', 'save-workflow', 'ungroup',
    ...(onDelete ? ['delete' as const] : []),
  ];
  const tabStopTool: ToolKey = toolKeys.includes(rovingTool) ? rovingTool : 'rename';
  const tabIndexOf = (key: ToolKey) => (key === tabStopTool ? 0 : -1);
  const fitReasonId = `group-fit-reason-${groupId}`;

  // ── Handlers ──
  const toolElements = () => [...(toolbarRef.current?.querySelectorAll<HTMLElement>(':scope > [data-tool], :scope > form [data-tool]') ?? [])];
  /** The element that takes focus for a tool (the arrange segment's active option). */
  const focusTarget = (tool: HTMLElement) => (tool.dataset.tool === 'arrange' ? tool.querySelector<HTMLElement>('[data-active]') : tool);

  const commitRename = () => {
    const cleanName = nameDraft.trim();
    if (cleanName && cleanName !== title) onRename(cleanName);
    setRenaming(false);
  };

  const cancelRename = () => {
    refocusRename.current = true;
    setNameDraft(title);
    setRenaming(false);
  };

  const pressFit = () => {
    if (folded) { setNotice('Expand the group first'); return; }
    if (!onFit()) setNotice('Already fitted');
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    keyboardInside.current = true;
    if (event.key === 'Escape' && !renaming && !savingWorkflow) {
      event.stopPropagation();
      onClose();
      return;
    }
    if (renaming) return;
    const tools = toolElements();
    const focusedIndex = tools.findIndex((tool) => tool.contains(document.activeElement));
    if (focusedIndex < 0) return;
    const target = toolbarKeyTarget(event.key, focusedIndex, tools.length);
    if (target === null) return;
    event.preventDefault();
    focusTarget(tools[target])?.focus({ preventScroll: true });
  };

  const onToolFocus = (event: React.FocusEvent) => {
    const tool = (event.target as HTMLElement).closest<HTMLElement>('[data-tool]');
    if (tool?.dataset.tool && toolbarRef.current?.contains(tool)) setRovingTool(tool.dataset.tool as ToolKey);
  };

  // ── Effects ──
  useEffect(() => { setNameDraft(title); setRenaming(false); }, [title, groupId]);
  useEffect(() => {
    if (renaming) { nameInputRef.current?.select(); return; }
    if (refocusRename.current) renameButtonRef.current?.focus({ preventScroll: true });
    refocusRename.current = false;
  }, [renaming]);
  useEffect(() => {
    if (autoFocus) renameButtonRef.current?.focus({ preventScroll: true });
  }, [autoFocus, groupId]);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // B10: keep the row inside the canvas. The header content (.headInner) is shifted by
  // --head-nudge (scene px, applied before its counter-scale) so the whole row — group icon
  // included — slides back into view at the canvas edges instead of being cut off.
  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    const headInner = toolbar?.parentElement;
    const canvas = toolbar?.closest<HTMLElement>(`.${workshopStyles.canvas}`);
    if (!toolbar || !headInner || !canvas) return undefined;
    headInner.style.removeProperty('--head-nudge');
    const toolsRect = toolbar.getBoundingClientRect();
    const rowRect = headInner.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const overflowRight = toolsRect.right - (canvasRect.right - CANVAS_EDGE_MARGIN_PX);
    const overflowLeft = (canvasRect.left + CANVAS_EDGE_MARGIN_PX) - rowRect.left;
    /** Room to slide left before the row's own start leaves the canvas. */
    const roomLeft = Math.max(0, rowRect.left - (canvasRect.left + CANVAS_EDGE_MARGIN_PX));
    let shiftScreenPx = 0;
    if (overflowRight > 0) shiftScreenPx = -Math.min(overflowRight, roomLeft);
    else if (overflowLeft > 0) shiftScreenPx = overflowLeft;
    if (shiftScreenPx !== 0) headInner.style.setProperty('--head-nudge', `${(shiftScreenPx / (viewport.zoom || 1)).toFixed(1)}px`);
    return () => { headInner.style.removeProperty('--head-nudge'); };
  }, [viewport, renaming, layout, folded, title, parentTitle]);

  // Closing with focus inside (Esc, a tool that changes the selection): hand focus back to the
  // group's header so the keyboard never falls to <body>. A timeout, not rAF: it runs right after
  // this commit removed the tools, even when the page draws no frames (background tab).
  useLayoutEffect(() => () => {
    if (!keyboardInside.current) return;
    window.setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const header = document.querySelector<HTMLElement>(`[data-cluster-id="${CSS.escape(groupId)}"] [data-group-header]`);
      header?.focus({ preventScroll: true });
    });
  }, [groupId]);

  // ── Render ──
  return (
    <div
      ref={toolbarRef}
      className={css.tools}
      role="toolbar"
      aria-label={`Group tools: ${title}`}
      data-group-tools={groupId}
      data-canvas-overlay
      // The tools live in the draggable header: a press here is a tool press, never a header drag.
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={onKeyDown}
      onFocus={onToolFocus}
      onBlur={(event) => {
        // Focus moved somewhere else on purpose (not lost to a closing tool): stop tracking.
        if (event.relatedTarget && !toolbarRef.current?.contains(event.relatedTarget as Node)) keyboardInside.current = false;
      }}
    >
      {parentTitle && onSelectParent && (
        // Breadcrumb: the parent's name selects the parent group (only the current name renames).
        <button
          type="button"
          className={`${css.tool} ${css.crumb}`}
          data-tool="parent"
          aria-label={`Select parent group ${parentTitle}`}
          title={`Select parent group ${parentTitle}`}
          tabIndex={tabIndexOf('parent')}
          onClick={onSelectParent}
        >
          <span className={css.nameText}>{parentTitle}</span>
          <span aria-hidden>›</span>
        </button>
      )}
      {renaming ? (
        <form className={css.renameForm} onSubmit={(event) => { event.preventDefault(); refocusRename.current = true; commitRename(); }}>
          <input
            ref={nameInputRef}
            className={css.nameInput}
            value={nameDraft}
            aria-label="Group name"
            onChange={(event) => setNameDraft(event.target.value)}
            onBlur={commitRename}
            onKeyDown={(event) => {
              if (event.key === 'Escape') { event.stopPropagation(); cancelRename(); }
            }}
          />
          <button type="submit" className={css.tool} aria-label="Save group name" title="Save group name (Enter)"><Check size={14} aria-hidden /></button>
        </form>
      ) : (
        <button
          ref={renameButtonRef}
          type="button"
          className={`${css.tool} ${css.name}`}
          data-tool="rename"
          aria-label={`Rename group ${title}`}
          title={`Rename group ${title}`}
          tabIndex={tabIndexOf('rename')}
          onClick={() => setRenaming(true)}
        >
          <Pencil size={12} aria-hidden />
          <span className={css.nameText}>{title}</span>
        </button>
      )}
      <span className={css.sep} aria-hidden />
      <ArrangeSegment layout={layout} tabStop={tabStopTool === 'arrange'} onLayout={onLayout} />
      <button
        type="button"
        className={css.tool}
        data-tool="fit"
        aria-label="Fit frame to cards"
        aria-disabled={folded || undefined}
        aria-describedby={folded ? fitReasonId : undefined}
        title={folded ? 'Fit frame to cards — expand the group first' : 'Fit frame to cards (or double-click a frame corner)'}
        tabIndex={tabIndexOf('fit')}
        onClick={pressFit}
      >
        <Shrink size={14} aria-hidden />
      </button>
      {folded && <span id={fitReasonId} className={css.srOnly}>Expand the group to fit its frame to its cards.</span>}
      <span className={css.sep} aria-hidden />
      <button
        type="button"
        className={css.tool}
        data-tool="members"
        aria-label="Select the cards inside"
        title="Select the cards inside"
        tabIndex={tabIndexOf('members')}
        onClick={onSelectMembers}
      >
        <MousePointer2 size={14} aria-hidden />
      </button>
      <button
        type="button"
        className={css.tool}
        data-tool="film"
        data-film-add="group"
        aria-label={`Add group ${title} to film (F)`}
        title="Add to film — the group's cards become one block, kept in step with the group (F)"
        tabIndex={tabIndexOf('film')}
        onClick={() => { sendGroupToFilm(groupId); }}
      >
        <Film size={14} aria-hidden />
      </button>
      <button
        type="button"
        className={css.tool}
        data-tool="save-workflow"
        aria-label="Save group as workflow"
        title="Save group as workflow — reuse it in any project (My workflows)"
        tabIndex={tabIndexOf('save-workflow')}
        onClick={() => setSavingWorkflow(true)}
      >
        <BookmarkPlus size={14} aria-hidden />
      </button>
      {savingWorkflow && <SaveWorkflowDialog groupId={groupId} title={title} onClose={() => setSavingWorkflow(false)} />}
      <button
        type="button"
        className={css.tool}
        data-tool="ungroup"
        aria-label="Ungroup (⇧⌘G)"
        title="Ungroup — the cards stay (⇧⌘G)"
        tabIndex={tabIndexOf('ungroup')}
        onClick={onUngroup}
      >
        <Ungroup size={14} aria-hidden />
      </button>
      {onDelete && (
        <button
          type="button"
          className={`${css.tool} ${css.danger}`}
          data-tool="delete"
          aria-label={`Delete group ${title} (Delete)`}
          title="Delete group from the canvas (Delete)"
          tabIndex={tabIndexOf('delete')}
          onClick={onDelete}
        >
          <Trash2 size={14} aria-hidden />
        </button>
      )}
      <span className={css.notice} role="status" data-group-tools-notice={notice ? '' : undefined}>{notice}</span>
    </div>
  );
};
