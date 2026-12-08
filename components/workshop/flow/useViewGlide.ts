import { useCallback, useEffect, useRef, useState } from 'react';
import { usePipelineStore, nodePosition, NODE_H, NODE_W } from '@/stores/pipelineStore';
import { CLUSTER_PAD_BOTTOM, CLUSTER_PAD_TOP, CLUSTER_PAD_X } from '@/lib/pipeline/clusterLayout';
import {
  CANVAS_ZOOM_MIN, FIT_ZOOM_MAX, centerOnRect, fitRect, interpolateViewport, unionRects, zoomAround,
  type SceneRect,
} from '@/lib/canvas/gestures';
import type { PipelineNode, PipelineViewport } from '@/types/pipeline';

/** Padding of "Fit whole pipeline" in screen px. */
const FIT_PAD = 48;

/**
 * The part of the canvas nothing covers: the canvas box minus the film strip docked at
 * its bottom. (The inspector is docked beside the canvas, so it is never inside it.)
 */
/** Inspector card width + its margins (WorkshopFlow.module.css .inspector), docked over the canvas. */
const INSPECTOR_INSET = 312 + 24;

/**
 * Client rectangle of the canvas the user can actually see: minus the docked
 * inspector (present, or about to open when `assumeInspector`) and the film strip.
 */
export function usableCanvasRect(root: HTMLElement, assumeInspector = false): { left: number; top: number; right: number; bottom: number } {
  const bounds = root.getBoundingClientRect();
  const strip = root.querySelector<HTMLElement>('[data-film-strip]')?.getBoundingClientRect();
  const bottom = strip && strip.height > 0 && strip.top > bounds.top ? Math.min(bounds.bottom, strip.top) : bounds.bottom;
  const panel = root.parentElement?.querySelector<HTMLElement>('[data-inspector-panel]')?.getBoundingClientRect();
  let right = bounds.right;
  if (panel && panel.width > 0 && panel.left > bounds.left + bounds.width / 2) right = Math.min(right, panel.left);
  else if (assumeInspector && bounds.width > 760) right = bounds.right - INSPECTOR_INSET;
  return { left: bounds.left, top: bounds.top, right: Math.max(bounds.left + 1, right), bottom: Math.max(bounds.top + 1, bottom) };
}

export function visibleCanvas(root: HTMLElement): { w: number; h: number } {
  const bounds = root.getBoundingClientRect();
  const strip = root.querySelector<HTMLElement>('[data-film-strip]')?.getBoundingClientRect();
  const bottom = strip && strip.height > 0 && strip.top > bounds.top ? Math.min(bounds.bottom, strip.top) : bounds.bottom;
  return { w: bounds.width, h: Math.max(1, bottom - bounds.top) };
}

interface Options {
  canvasRef: React.RefObject<HTMLDivElement>;
  nodes: PipelineNode[];
  setViewport: (viewport: PipelineViewport) => void;
  reduceMotion: boolean | undefined;
  /** true once the open project's graph is in the store */
  loaded: boolean;
  projectId: string;
}

/**
 * Viewport transform helpers: fit-to-content, glides, centring, toolbar zoom.
 * The fitted view follows the canvas size (inspector open/close, window resize,
 * explorer drawer) until the user pans or zooms; a project is fitted when it opens.
 */
export function useViewGlide({ canvasRef, nodes, setViewport, reduceMotion, loaded, projectId }: Options) {
  const [viewFitted, setViewFitted] = useState(false);
  /** The viewport object the last fit wrote; any other write means the user moved. */
  const fittedView = useRef<PipelineViewport | null>(null);

  const fitView = useCallback(() => {
    const root = canvasRef.current;
    const list = usePipelineStore.getState().nodes;
    if (!root || list.length === 0) return;
    const view = visibleCanvas(root);
    const boxes = list.map((node) => nodePosition(node));
    const minX = Math.min(...boxes.map((at) => at.x)) - CLUSTER_PAD_X;
    const minY = Math.min(...boxes.map((at) => at.y)) - CLUSTER_PAD_TOP;
    const maxX = Math.max(...boxes.map((at) => at.x)) + NODE_W + CLUSTER_PAD_X;
    const maxY = Math.max(...boxes.map((at) => at.y)) + NODE_H + CLUSTER_PAD_BOTTOM;
    const width = Math.max(1, maxX - minX);
    const height = Math.max(1, maxY - minY);
    const zoom = Math.min(
      FIT_ZOOM_MAX,
      Math.max(CANVAS_ZOOM_MIN, Math.min((view.w - FIT_PAD * 2) / width, (view.h - FIT_PAD * 2) / height)),
    );
    setViewport({
      zoom,
      x: FIT_PAD - minX * zoom + (view.w - FIT_PAD * 2 - width * zoom) / 2,
      y: FIT_PAD - minY * zoom + (view.h - FIT_PAD * 2 - height * zoom) / 2,
    });
    fittedView.current = usePipelineStore.getState().viewport;
  }, [canvasRef, setViewport]);

  // Fit-to-content when a project opens (once per project).
  const fittedProject = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded || nodes.length === 0 || fittedProject.current === projectId) return;
    fittedProject.current = projectId;
    const frame = requestAnimationFrame(() => { fitView(); setViewFitted(true); });
    return () => cancelAnimationFrame(frame);
  }, [loaded, nodes.length, projectId, fitView]);

  // A fitted view stays fitted when the canvas changes size (inspector docks, drawer, window).
  useEffect(() => {
    const root = canvasRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    let last = { w: root.clientWidth, h: root.clientHeight };
    const observer = new ResizeObserver(() => {
      const next = { w: root.clientWidth, h: root.clientHeight };
      if (Math.abs(next.w - last.w) < 1 && Math.abs(next.h - last.h) < 1) return;
      last = next;
      if (fittedView.current && usePipelineStore.getState().viewport === fittedView.current) fitView();
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [canvasRef, fitView]);

  const viewFocus = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const current = usePipelineStore.getState().viewport;
    if (!rect || !current.zoom) return undefined;
    return {
      x: (rect.width / 2 - current.x) / current.zoom,
      y: (rect.height / 2 - current.y) / current.zoom,
      viewW: rect.width,
      viewH: rect.height,
    };
  }, [canvasRef]);

  // Toolbar zoom keeps the centre of the visible canvas fixed.
  const zoomFromCentre = useCallback((factor: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const current = usePipelineStore.getState().viewport;
    setViewport(zoomAround(current, current.zoom * factor, (rect?.width ?? 0) / 2, (rect?.height ?? 0) / 2));
  }, [canvasRef, setViewport]);

  /** Scene-space bounds of drawn elements. */
  const sceneBoundsOf = useCallback((elements: HTMLElement[]): SceneRect | null => {
    const root = canvasRef.current;
    if (!root || elements.length === 0) return null;
    const bounds = root.getBoundingClientRect();
    const vp = usePipelineStore.getState().viewport;
    return unionRects(elements.map((el) => {
      const box = el.getBoundingClientRect();
      return {
        x: (box.left - bounds.left - vp.x) / vp.zoom,
        y: (box.top - bounds.top - vp.y) / vp.zoom,
        w: box.width / vp.zoom,
        h: box.height / vp.zoom,
      };
    }));
  }, [canvasRef]);

  // Glide to a view; any pan/zoom by the user during the glide wins.
  const glideRef = useRef(0);
  const glideTo = useCallback((target: PipelineViewport) => {
    cancelAnimationFrame(glideRef.current);
    const reduce = reduceMotion
      || (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    if (reduce) { setViewport(target); return; }
    const from = usePipelineStore.getState().viewport;
    const started = performance.now();
    const duration = 260;
    let written = from;
    const step = (now: number) => {
      if (usePipelineStore.getState().viewport !== written) return;
      const t = Math.min(1, (now - started) / duration);
      const eased = 1 - (1 - t) ** 3;
      setViewport(interpolateViewport(from, target, eased));
      written = usePipelineStore.getState().viewport;
      if (t < 1) glideRef.current = requestAnimationFrame(step);
    };
    glideRef.current = requestAnimationFrame(step);
  }, [setViewport, reduceMotion]);
  useEffect(() => () => cancelAnimationFrame(glideRef.current), []);

  /** 'center' keeps the zoom (toolbar button); 'fit' zooms onto it (double-click). */
  const focusElements = useCallback((elements: HTMLElement[], mode: 'center' | 'fit') => {
    const rect = sceneBoundsOf(elements);
    const root = canvasRef.current;
    if (!rect || !root) return;
    const u = usableCanvasRect(root);
    const bounds = root.getBoundingClientRect();
    const view = { w: Math.max(1, u.right - u.left), h: Math.max(1, u.bottom - u.top) };
    const current = usePipelineStore.getState().viewport;
    const base = mode === 'fit' ? fitRect(rect, view) : centerOnRect(current, rect, view);
    glideTo({
      ...base,
      x: base.x + (u.left - bounds.left),
      y: base.y + (u.top - bounds.top),
    });
    setViewFitted(false);
  }, [canvasRef, sceneBoundsOf, glideTo]);

  /** The visible canvas in scene coordinates (inspector and film strip excluded). */
  const visibleSceneBox = useCallback((assumeInspector = false) => {
    const root = canvasRef.current;
    if (!root) return null;
    const bounds = root.getBoundingClientRect();
    const u = usableCanvasRect(root, assumeInspector);
    const vp = usePipelineStore.getState().viewport;
    const pad = 24;
    return {
      x: (u.left - bounds.left + pad - vp.x) / vp.zoom,
      y: (u.top - bounds.top + pad - vp.y) / vp.zoom,
      w: Math.max(1, (u.right - u.left - pad * 2) / vp.zoom),
      h: Math.max(1, (u.bottom - u.top - pad * 2) / vp.zoom),
    };
  }, [canvasRef]);

  /** After the next paint: if the card is off-screen or under the inspector, glide just enough to show it (zoom kept). */
  const revealNode = useCallback((id: string) => {
    const run = () => {
      const root = canvasRef.current;
      const el = root?.querySelector<HTMLElement>(`[data-node][data-node-id="${CSS.escape(id)}"]`);
      if (!root || !el) return;
      const u = usableCanvasRect(root);
      const box = el.getBoundingClientRect();
      const pad = 16;
      const fits = box.left >= u.left + pad && box.top >= u.top + pad && box.right <= u.right - pad && box.bottom <= u.bottom - pad;
      if (fits) return;
      // Smallest pan that brings the card inside (so the card it came from stays in view too).
      const current = usePipelineStore.getState().viewport;
      const shift = (lo: number, hi: number, a: number, b: number) => {
        if (b - a > hi - lo) return (lo + hi) / 2 - (a + b) / 2;
        if (a < lo) return lo - a;
        if (b > hi) return hi - b;
        return 0;
      };
      const dx = shift(u.left + pad, u.right - pad, box.left, box.right);
      const dy = shift(u.top + pad, u.bottom - pad, box.top, box.bottom);
      glideTo({ ...current, x: current.x + dx, y: current.y + dy });
      setViewFitted(false);
    };
    // Two frames: the card mounts, then the inspector it opens docks.
    requestAnimationFrame(() => requestAnimationFrame(run));
  }, [canvasRef, glideTo]);

  return { viewFitted, setViewFitted, fitView, viewFocus, zoomFromCentre, sceneBoundsOf, focusElements, visibleSceneBox, revealNode };
}
