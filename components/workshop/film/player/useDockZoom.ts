// R13 Film — band zoom over the dock (R10): ⌘+/⌘−, pinch / ctrl-wheel, Safari gesture events, anchored on the
// playhead. Native non-passive listeners (React's onWheel is passive) so the page and the canvas never zoom.
import { useEffect, useRef } from 'react';

/** One ⌘+ / ⌘− press. */
export const KEY_ZOOM_STEP = 1.25;
/** ctrl-wheel / pinch sensitivity (Chromium pinch deltaY ≈ 100·ln(scale)). */
const WHEEL_ZOOM_K = 0.01;

interface DockZoomArgs {
  dockRef: React.RefObject<HTMLElement>;
  timelineRef: React.RefObject<HTMLElement>;
  /** Multiply the current px/s by `factor` (anchored on the playhead by the caller). */
  zoomBy: (factor: number) => void;
}

export function useDockZoom({ dockRef, timelineRef, zoomBy }: DockZoomArgs) {
  const zoomRef = useRef(zoomBy);
  zoomRef.current = zoomBy;

  useEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    let hovering = false;
    let gestureScale = 1;
    const onEnter = () => { hovering = true; };
    const onLeave = () => { hovering = false; };
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        event.stopPropagation();
        // A mouse ctrl-wheel notch (~100) would be ×2.7: one event never zooms more than one ⌘+ step.
        const factor = Math.exp(-event.deltaY * WHEEL_ZOOM_K);
        zoomRef.current(Math.min(KEY_ZOOM_STEP, Math.max(1 / KEY_ZOOM_STEP, factor)));
        return;
      }
      // A vertical wheel over the timeline scrolls it sideways (the dock has nothing to scroll vertically).
      const timeline = timelineRef.current;
      if (timeline && timeline.contains(event.target as Node) && Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.preventDefault();
        timeline.scrollLeft += event.deltaY;
      }
    };
    const onGestureStart = (event: Event) => { event.preventDefault(); gestureScale = 1; };
    const onGestureChange = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      const scale = (event as Event & { scale: number }).scale || 1;
      zoomRef.current(scale / gestureScale);
      gestureScale = scale;
    };
    // ⌘+ / ⌘− while the pointer is over the dock or focus is inside it (never the browser zoom, never the canvas).
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      if (!hovering && !dock.contains(document.activeElement)) return;
      const factor = event.key === '+' || event.key === '=' ? KEY_ZOOM_STEP : event.key === '-' || event.key === '_' ? 1 / KEY_ZOOM_STEP : 0;
      if (!factor) return;
      event.preventDefault();
      event.stopPropagation();
      zoomRef.current(factor);
    };
    dock.addEventListener('pointerenter', onEnter);
    dock.addEventListener('pointerleave', onLeave);
    dock.addEventListener('wheel', onWheel, { passive: false });
    dock.addEventListener('gesturestart', onGestureStart, { passive: false } as AddEventListenerOptions);
    dock.addEventListener('gesturechange', onGestureChange, { passive: false } as AddEventListenerOptions);
    window.addEventListener('keydown', onKey, true);
    return () => {
      dock.removeEventListener('pointerenter', onEnter);
      dock.removeEventListener('pointerleave', onLeave);
      dock.removeEventListener('wheel', onWheel);
      dock.removeEventListener('gesturestart', onGestureStart);
      dock.removeEventListener('gesturechange', onGestureChange);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [dockRef, timelineRef]);
}
