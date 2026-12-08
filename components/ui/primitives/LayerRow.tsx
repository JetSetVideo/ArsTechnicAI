import * as React from 'react';
import s from './primitives.module.css';
import { IconButton } from './IconButton';
import { cx, dataState, type Cat, type Size } from './shared';

export type LayerDrop = 'before' | 'after' | 'inside';
/** Draw LayerPanel says above/below/into; the workshop says before/after/inside. Both are accepted. */
export function normaliseDrop(d: string | null | undefined): LayerDrop | undefined {
  switch (d) {
    case 'before':
    case 'above':
      return 'before';
    case 'after':
    case 'below':
      return 'after';
    case 'inside':
    case 'into':
      return 'inside';
    default:
      return undefined;
  }
}

/** Organisational label colours (draw LayerPanel LABELS): mapped in CSS from `data-color`, never inline. */
export const LAYER_COLORS = ['red', 'amber', 'lime', 'cyan', 'blue', 'violet', 'magenta'] as const;
export type LayerColor = (typeof LAYER_COLORS)[number];

export interface LayerRowLabels {
  /** toggle names stay constant (APG): aria-pressed=true means hidden / locked — the exception is the highlighted state */
  hide: string;
  lock: string;
  alphaLock: string;
  clip: string;
  color: string;
  expand: string;
  collapse: string;
  drag: string;
}
const EN: LayerRowLabels = {
  hide: 'Hide layer',
  lock: 'Lock layer',
  alphaLock: 'Lock transparency',
  clip: 'Clip to layer below',
  color: 'Colour label',
  expand: 'Expand',
  collapse: 'Collapse',
  drag: 'Drag to reorder',
};

export interface LayerRowIcons {
  visible?: React.ReactNode;
  hidden?: React.ReactNode;
  locked?: React.ReactNode;
  unlocked?: React.ReactNode;
  alpha?: React.ReactNode;
  clip?: React.ReactNode;
  chevron?: React.ReactNode;
  handle?: React.ReactNode;
}

export interface LayerRowProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onSelect' | 'color'> {
  name: string;
  /** 0 = top level (Paper / root layers are depth 0 like any row) */
  depth?: number;
  /** kind hint (group, raster, text…) → data-kind */
  kind?: string;
  thumb?: React.ReactNode;
  selected?: boolean;
  /** an ancestor of the selection (data-state~="ancestor") */
  ancestor?: boolean;
  /** empty layer/group (data-state~="empty"; still interactive) */
  empty?: boolean;
  disabled?: boolean;
  busy?: boolean;
  invalid?: boolean;
  /** undefined → leaf (an invisible twisty keeps the column so names align) */
  expanded?: boolean;
  onToggleExpand?: () => void;
  visible?: boolean;
  onToggleVisible?: () => void;
  locked?: boolean;
  onToggleLock?: () => void;
  alphaLocked?: boolean;
  onToggleAlphaLock?: () => void;
  clipped?: boolean;
  onToggleClip?: () => void;
  color?: LayerColor | string;
  onColorClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  /** extra action buttons, rendered in the SAME row after the built-in ones */
  actions?: React.ReactNode;
  /** drag handle column; spread `handleProps` (pointer handlers) on it */
  dragHandle?: boolean;
  handleProps?: React.HTMLAttributes<HTMLSpanElement>;
  drop?: LayerDrop | 'above' | 'below' | 'into' | null;
  renaming?: boolean;
  onRename?: (name: string) => void;
  onRenameCancel?: () => void;
  onSelect?: (e: React.MouseEvent<HTMLDivElement> | React.KeyboardEvent<HTMLDivElement>) => void;
  /** action buttons stay out of the Tab order (the tree row is the stop; default true) */
  actionsTabbable?: boolean;
  labels?: Partial<LayerRowLabels>;
  icons?: LayerRowIcons;
  size?: Size;
  cat?: Cat;
}

/* Default icons: 16-px strokes in currentColor (lucide-like) — never emoji, so they follow the token colour. */
const svg = (d: React.ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);
const DEFAULT_ICONS: Required<LayerRowIcons> = {
  visible: svg(<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>),
  hidden: svg(<><path d="M3 3l18 18" /><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" /></>),
  locked: svg(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>),
  unlocked: svg(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 7.5-2" /></>),
  alpha: svg(<><rect x="4" y="4" width="16" height="16" rx="2" strokeDasharray="3 3" /><path d="M9 15l3-6 3 6M10 13h4" /></>),
  clip: svg(<path d="M8 4v10a2 2 0 0 0 2 2h9M15 12l4 4-4 4" />),
  chevron: svg(<path d="M9 6l6 6-6 6" />),
  handle: svg(<><circle cx="9" cy="6" r="1" /><circle cx="15" cy="6" r="1" /><circle cx="9" cy="12" r="1" /><circle cx="15" cy="12" r="1" /><circle cx="9" cy="18" r="1" /><circle cx="15" cy="18" r="1" /></>),
};

const stop = (fn?: () => void) => (e: React.MouseEvent) => {
  e.stopPropagation();
  fn?.();
};

/**
 * One layer row for BOTH the workshop LayerTree and the Drawing Studio LayerPanel: `gn-layer-row` (hot 100 ms family),
 * `role="treeitem"` + aria-level/selected/expanded. Fixed columns: handle · indent(--depth) · twisty · thumb · name ·
 * actions (visibility, lock, alpha, clip, colour + extra) in ONE row, so every row aligns (R-semiotician-19).
 */
export const LayerRow = React.forwardRef<HTMLDivElement, LayerRowProps>(function LayerRow(
  {
    name,
    depth = 0,
    kind,
    thumb,
    selected,
    ancestor,
    empty,
    disabled,
    busy,
    invalid,
    expanded,
    onToggleExpand,
    visible,
    onToggleVisible,
    locked,
    onToggleLock,
    alphaLocked,
    onToggleAlphaLock,
    clipped,
    onToggleClip,
    color,
    onColorClick,
    actions,
    dragHandle,
    handleProps,
    drop,
    renaming,
    onRename,
    onRenameCancel,
    onSelect,
    actionsTabbable = false,
    labels,
    icons,
    size,
    cat,
    className,
    style,
    onClick,
    onKeyDown,
    role = 'treeitem',
    tabIndex,
    ...rest
  },
  ref,
) {
  const L = { ...EN, ...labels };
  const I = { ...DEFAULT_ICONS, ...icons };
  const at = actionsTabbable ? undefined : -1;
  const hidden = visible === false;
  return (
    <div
      ref={ref}
      role={role}
      aria-level={role === 'treeitem' ? depth + 1 : undefined}
      aria-selected={selected ?? false}
      aria-expanded={expanded}
      aria-disabled={disabled || undefined}
      aria-busy={busy || undefined}
      aria-invalid={invalid || undefined}
      tabIndex={tabIndex ?? (selected ? 0 : -1)}
      className={cx('gn-layer-row', s.layerRow, className)}
      data-state={dataState([ancestor && !selected && 'ancestor', empty && 'empty'])}
      data-kind={kind}
      data-depth={depth}
      data-drop={normaliseDrop(drop)}
      data-hidden={hidden ? 'true' : undefined}
      data-size={size}
      data-cat={cat}
      style={{ ...style, ['--depth' as string]: depth } as React.CSSProperties}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented && !disabled) onSelect?.(e);
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented || disabled || renaming) return;
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onSelect?.(e);
        }
      }}
      {...rest}
    >
      {dragHandle ? (
        <span className={s.lrHandle} data-drag-handle="" aria-hidden="true" title={L.drag} {...handleProps}>
          {I.handle}
        </span>
      ) : null}
      <span className={s.lrIndent} aria-hidden="true" />
      {expanded !== undefined && onToggleExpand ? (
        <button
          type="button"
          className={s.lrTwisty}
          aria-expanded={expanded}
          aria-label={expanded ? L.collapse : L.expand}
          tabIndex={-1}
          onClick={stop(onToggleExpand)}
        >
          {I.chevron}
        </button>
      ) : (
        <span className={s.lrTwisty} aria-hidden="true" />
      )}
      {thumb !== undefined ? (
        <span className={s.lrThumb} aria-hidden="true">
          {thumb}
        </span>
      ) : null}
      {renaming ? (
        <input
          className={s.lrRename}
          defaultValue={name}
          autoFocus
          aria-label="Layer name"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') onRename?.(e.currentTarget.value.trim() || name);
            else if (e.key === 'Escape') onRenameCancel?.();
          }}
          onBlur={(e) => onRename?.(e.currentTarget.value.trim() || name)}
        />
      ) : (
        <span className={s.lrName} data-hidden={hidden ? 'true' : undefined} title={name}>
          {name}
        </span>
      )}
      <span className={s.lrActions} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        {onColorClick ? (
          <IconButton
            size="sm"
            label={L.color}
            tabIndex={at}
            onClick={(e) => {
              e.stopPropagation();
              onColorClick(e);
            }}
            icon={<span className={s.lrSwatch} data-color={color || undefined} />}
          />
        ) : color ? (
          <span className={s.lrSwatchSlot} title={L.color}>
            <span className={s.lrSwatch} data-color={color} />
          </span>
        ) : null}
        {onToggleClip ? (
          <IconButton size="sm" label={L.clip} pressed={!!clipped} tabIndex={at} onClick={stop(onToggleClip)} icon={I.clip} />
        ) : null}
        {onToggleAlphaLock ? (
          <IconButton size="sm" label={L.alphaLock} pressed={!!alphaLocked} tabIndex={at} onClick={stop(onToggleAlphaLock)} icon={I.alpha} />
        ) : null}
        {actions}
        {onToggleLock ? (
          <IconButton
            size="sm"
            label={L.lock}
            pressed={!!locked}
            tabIndex={at}
            onClick={stop(onToggleLock)}
            icon={locked ? I.locked : I.unlocked}
          />
        ) : null}
        {onToggleVisible ? (
          <IconButton
            size="sm"
            label={L.hide}
            pressed={hidden}
            tabIndex={at}
            onClick={stop(onToggleVisible)}
            icon={hidden ? I.hidden : I.visible}
          />
        ) : null}
      </span>
    </div>
  );
});
