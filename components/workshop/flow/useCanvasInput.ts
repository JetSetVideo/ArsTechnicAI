import { useCallback, useEffect, useRef } from 'react';
import { usePipelineStore, NODE_H, NODE_W } from '@/stores/pipelineStore';
import { ingestImage } from '@/lib/pipeline/ingest';
import {
  BUTTON_ZOOM_STEP, DOUBLE_CLICK_SLOP_PX, KEY_PAN_STEP, clampDoubleClickMs, isDoubleClick, type ClickStamp,
} from '@/lib/canvas/gestures';
import type { PipelineViewport } from '@/types/pipeline';
import { settleNode } from '../settleNode';

/** Space on these keeps its own meaning (press a button, tick a box). */
const SPACE_OWNERS = 'button, a[href], select, summary, input, textarea, [contenteditable="true"], [role="button"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="tab"]';

/** Space held = pan mode (Space-drag), tracked on refs so nothing re-renders. */
export function useSpaceKey() {
  const spaceRef = useRef(false);
  const overCanvasRef = useRef(false);
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (event.code !== 'Space') return;
      // A focused button keeps Space unless the pointer is on the canvas —
      // click a toolbar button, then Space-drag, still pans.
      if (!overCanvasRef.current && target?.closest?.(SPACE_OWNERS)) return;
      spaceRef.current = true;
      event.preventDefault();
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === 'Space') spaceRef.current = false;
    };
    // ⌘Tab away while holding Space never delivers keyup: forget it.
    const reset = () => { spaceRef.current = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', reset);
    };
  }, []);
  return { spaceRef, overCanvasRef };
}

/** Double-click (speed from Settings) on a node or a group header zooms onto it. */
export function useDoubleClickZoom(
  canvasRef: React.RefObject<HTMLDivElement>,
  doubleClickMs: number | undefined,
  focusElements: (elements: HTMLElement[], mode: 'center' | 'fit') => void,
) {
  const clickRef = useRef<{ down: { x: number; y: number } | null; last: ClickStamp | null }>({ down: null, last: null });
  const doubleClickTarget = (target: EventTarget | null): { key: string; el: HTMLElement } | null => {
    if (!(target instanceof Element)) return null;
    if (target.closest('button, input, textarea, select, a, [role="button"], [contenteditable="true"], [data-script-editor], [data-node-title-input], [data-resize-handle], [data-port], [data-canvas-overlay], [data-wheel], [data-layer-tree], [data-film-band], [data-film-face] button')) return null;
    const card = target.closest<HTMLElement>('[data-node][data-node-id]');
    if (card && !card.hasAttribute('data-folded-card')) return { key: `node:${card.dataset.nodeId}`, el: card };
    const header = target.closest<HTMLElement>('[data-group-header]');
    const group = header?.closest<HTMLElement>('[data-cluster-id], [data-lane-stage]');
    if (group) return { key: group.dataset.clusterId ? `group:${group.dataset.clusterId}` : `lane:${group.dataset.laneStage}`, el: group };
    return null;
  };
  const onPointerDownCapture = (event: React.PointerEvent) => {
    clickRef.current.down = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
  };
  const onPointerUpCapture = (event: React.PointerEvent) => {
    const down = clickRef.current.down;
    clickRef.current.down = null;
    if (!down || event.button !== 0) return;
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > DOUBLE_CLICK_SLOP_PX) { clickRef.current.last = null; return; }
    const hit = doubleClickTarget(event.target);
    if (!hit) { clickRef.current.last = null; return; }
    const stamp: ClickStamp = { key: hit.key, at: performance.now(), x: event.clientX, y: event.clientY };
    const windowMs = clampDoubleClickMs(doubleClickMs);
    if (isDoubleClick(clickRef.current.last, stamp, windowMs)) {
      clickRef.current.last = null;
      // Let the click's own selection land first, then zoom on what is drawn.
      requestAnimationFrame(() => {
        const root = canvasRef.current;
        const esc = (value: string) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : value);
        const [kind, ...rest] = hit.key.split(':');
        const id = rest.join(':');
        const selector = kind === 'node' ? `[data-node][data-node-id="${esc(id)}"]` : kind === 'group' ? `[data-cluster-id="${esc(id)}"]` : `[data-lane-stage="${esc(id)}"]`;
        const fresh = root ? [...root.querySelectorAll<HTMLElement>(selector)].filter((el) => !el.hasAttribute('data-folded-card')) : [];
        focusElements(fresh.length > 0 ? fresh : [hit.el], 'fit');
      });
    } else {
      clickRef.current.last = stamp;
    }
  };
  return { onPointerDownCapture, onPointerUpCapture };
}

/** Keyboard parity for pan/zoom (WCAG 2.1.1) when the canvas itself has focus. */
export function canvasKeyHandler(
  setViewport: (viewport: PipelineViewport) => void,
  zoomFromCentre: (factor: number) => void,
  fitWhole: () => void,
) {
  return (event: React.KeyboardEvent) => {
    // Only when the canvas itself has focus, and never with ⌘/Ctrl/Alt — browser zoom stays free.
    if (event.target !== event.currentTarget || event.metaKey || event.ctrlKey || event.altKey) return;
    const step = KEY_PAN_STEP * (event.shiftKey ? 4 : 1);
    const panKeys: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const pan = panKeys[event.key];
    if (pan) {
      const current = usePipelineStore.getState().viewport;
      setViewport({ ...current, x: current.x - pan[0], y: current.y - pan[1] });
    } else if (event.key === '+' || event.key === '=') {
      zoomFromCentre(BUTTON_ZOOM_STEP);
    } else if (event.key === '-' || event.key === '_') {
      zoomFromCentre(1 / BUTTON_ZOOM_STEP);
    } else if (event.key === '0') {
      fitWhole();
    } else {
      return;
    }
    event.preventDefault();
  };
}

/** Import nodes that hold pictures: a picture dropped on one fills it. */
const IMAGE_IMPORT_TYPES = new Set(['image-import', 'moodboard-import']);

const ingestMeta = (result: Awaited<ReturnType<typeof ingestImage>>) => ({
  ingest: {
    bytes: result.bytes, width: result.width, height: result.height,
    downscaled: result.downscaled, metadataStripped: result.metadataStripped,
    source: result.sourceKind, warnings: result.warnings,
  },
});

/**
 * Explorer / OS drag-and-drop → a free picture. It joins a lane only when
 * released on one, or onto another picture (that opens the moodboard).
 */
export function useCanvasDrop(toScene: (clientX: number, clientY: number) => { x: number; y: number }) {
  return useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    const pos = toScene(e.clientX, e.clientY);
    const { addNode, addVariant } = usePipelineStore.getState();

    const sources: { src: string; name: string; kind: 'explorer' | 'file' }[] = [];
    const json = e.dataTransfer.getData('application/json');
    if (json) {
      try {
        const parsed = JSON.parse(json) as
          | { name?: string; dataUrl?: string; thumbnail?: string; path?: string; type?: string }
          | { name?: string; dataUrl?: string; thumbnail?: string; path?: string; type?: string }[];
        const assets = Array.isArray(parsed) ? parsed : [parsed];
        for (const asset of assets) {
          const src = asset.dataUrl || asset.thumbnail || (asset.path?.startsWith('/') ? asset.path : '');
          if (src) sources.push({ src, name: asset.name ?? 'Explorer asset', kind: 'explorer' });
        }
      } catch { /* not an asset payload */ }
    }
    // Read all dropped files concurrently (each FileReader read is already async).
    const imageFiles = Array.from(e.dataTransfer.files ?? []).filter((f) => f.type.startsWith('image/'));
    const fileSources = await Promise.all(imageFiles.map((file) =>
      new Promise<{ src: string; name: string; kind: 'file' }>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve({ src: reader.result as string, name: file.name, kind: 'file' });
        reader.readAsDataURL(file);
      })
    ));
    sources.push(...fileSources);
    if (sources.length === 0) return;

    // Dropped ON an image import node (Import Image, Import References): the pictures land in
    // that node as versions, instead of spawning new free nodes beside it.
    const card = (e.target as Element | null)?.closest?.<HTMLElement>('[data-node][data-node-id]');
    const target = card ? usePipelineStore.getState().nodes.find((n) => n.id === card.dataset.nodeId) : undefined;
    if (target && IMAGE_IMPORT_TYPES.has(target.type)) {
      for (const source of sources) {
        try {
          const result = await ingestImage(source.src, { name: source.name, sourceKind: source.kind });
          addVariant(target.id, { label: source.name, image: result.dataUrl, meta: ingestMeta(result) });
          usePipelineStore.getState().setParam(target.id, 'file', result.dataUrl);
        } catch { /* unreadable picture: the node keeps what it had */ }
      }
      usePipelineStore.getState().select(target.id);
      return;
    }

    // Create+slot every node up front (synchronous, order-sensitive), then ingest concurrently.
    const created: { nodeId: string; source: (typeof sources)[number] }[] = [];
    sources.forEach((source, index) => {
      const node = addNode('image-import');
      if (!node) return;
      usePipelineStore.getState().renameNode(node.id, source.name.replace(/\.[a-z0-9]+$/i, ''));
      usePipelineStore.getState().placeFree(
        node.id,
        pos.x - NODE_W / 2 + index * (NODE_W + 24),
        pos.y - NODE_H / 2,
      );
      settleNode(node.id);
      created.push({ nodeId: node.id, source });
    });

    await Promise.all(created.map(async ({ nodeId, source }) => {
      try {
        const result = await ingestImage(source.src, { name: source.name, sourceKind: source.kind });
        addVariant(nodeId, { label: source.name, image: result.dataUrl, meta: ingestMeta(result) });
        usePipelineStore.getState().setParam(nodeId, 'file', result.dataUrl);
      } catch {
        usePipelineStore.getState().removeNode(nodeId);
      }
    }));
  }, [toScene]);
}
