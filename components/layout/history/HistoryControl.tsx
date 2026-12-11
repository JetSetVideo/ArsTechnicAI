import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { History } from 'lucide-react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { ActionLog } from '../ActionLog';
import { popoverLeft, stepsToUndoPhrase } from './historyModel';
import styles from './HistoryControl.module.css';

/** Gap between the toolbar control and the popover under it. */
const POPOVER_OFFSET_PX = 6;

interface HistoryControlProps {
  /** Workshop toolbar button classes (`.tbtn .tbIcon`), so the control matches its neighbours. */
  buttonClassName: string;
  /** Undo shortcut from Settings ('mod+z'), forwarded to the panel's Undo tooltip. */
  undoShortcut: string;
}

interface PopoverPosition {
  top: number;
  left: number;
}

/**
 * The Workshop toolbar's History control: one button (icon + the number of steps Undo can take, read from the
 * pipeline store) that opens the action history as a dialog popover anchored under it.
 * - The popover is portaled to <body> at a fixed position clamped inside the window, so it never leaves the
 *   window or slides under the Explorer at narrow widths.
 * - Opening moves focus into the popover (its first header button). Esc inside closes it, returns focus to the
 *   button and stops there, so the canvas's own Esc (which clears the selection) never sees it.
 * - An outside click closes it without moving focus. `data-roving-skip` keeps the toolbar's arrow keys on the bar.
 */
export function HistoryControl({ buttonClassName, undoShortcut }: HistoryControlProps) {
  const undoDepth = usePipelineStore((state) => state.undoDepth);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const headingId = useId();

  const stepsPhrase = stepsToUndoPhrase(undoDepth);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    setPosition(null);
    if (returnFocus) buttonRef.current?.focus();
  }, []);

  // React keydown bubbles from the portaled popover through this wrapper; stopping Esc here keeps it away from
  // the toolbar's roving handler and from the canvas's window-level Esc.
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!open || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close(true);
  };

  useLayoutEffect(() => {
    if (!open) return undefined;
    const placePopover = () => {
      const anchor = buttonRef.current?.getBoundingClientRect();
      const popoverWidth = popoverRef.current?.offsetWidth ?? 0;
      if (!anchor) return;
      setPosition({
        top: anchor.bottom + POPOVER_OFFSET_PX,
        left: popoverLeft(anchor.left, anchor.right, popoverWidth, window.innerWidth),
      });
    };
    placePopover();
    window.addEventListener('resize', placePopover);
    window.addEventListener('scroll', placePopover, true);
    return () => {
      window.removeEventListener('resize', placePopover);
      window.removeEventListener('scroll', placePopover, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    // Dialog pattern: focus the first header button (Undo). A timer, not rAF: hidden tabs never fire rAF.
    const focusTimer = window.setTimeout(() => popoverRef.current?.querySelector<HTMLElement>('button')?.focus(), 0);
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!wrapRef.current?.contains(target) && !popoverRef.current?.contains(target)) close(false);
    };
    // Esc with focus outside the history (canvas, <body>) still closes it; focus returns only from <body>.
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(document.activeElement === document.body);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onWindowKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onWindowKeyDown);
    };
  }, [open, close]);

  return (
    <div ref={wrapRef} className={styles.wrap} onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        className={`${buttonClassName} ${styles.toggle}`}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-haspopup="dialog"
        aria-label={`History, ${stepsPhrase}`}
        title={`History (${stepsPhrase}): undo, redo, clear the list, deleted files`}
        onClick={() => (open ? close(false) : setOpen(true))}
        data-history-toggle
      >
        <History size={14} aria-hidden="true" />
        {undoDepth > 0 && <span className={styles.badge} aria-hidden="true">{undoDepth}</span>}
      </button>
      {open && createPortal(
        <div
          ref={popoverRef}
          id={popoverId}
          className={styles.popover}
          style={position ? { top: position.top, left: position.left } : { visibility: 'hidden' }}
          role="dialog"
          aria-modal="false"
          aria-labelledby={headingId}
          data-roving-skip
        >
          <ActionLog headingId={headingId} undoShortcut={undoShortcut} onClose={() => close(true)} />
        </div>,
        document.body,
      )}
    </div>
  );
}
