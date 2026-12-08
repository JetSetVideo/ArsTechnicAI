import { useEffect, useRef } from 'react';

/**
 * Close a popover on mousedown outside `selector` or on Escape, only while it is open.
 * Replaces the single root listener of the old DashboardLayout (one per dropdown now, same rules).
 */
export function useDismiss(open: boolean, selector: string, close: () => void) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target) return;
      try {
        if (!target.closest(selector)) closeRef.current();
      } catch {
        // closest() can throw on detached/shadow-root nodes — safe to swallow
      }
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, selector]);
}
