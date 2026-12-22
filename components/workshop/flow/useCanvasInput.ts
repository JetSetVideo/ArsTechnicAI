import { useCallback, useEffect, useRef } from 'react';
import { usePipelineStore, NODE_H, NODE_W } from '@/stores/pipelineStore';
import { autoTitleFor, isAutoTitle, nodeKindFor } from '@/lib/import/importKinds';
import { filesFromDrop, importInto, pictureVariantMeta, uploadImportPicture } from '../nodePanels/importFlow';
import { mountLegacyPromotion } from '../import/promotePicture';
import {
  BUTTON_ZOOM_STEP, DOUBLE_CLICK_SLOP_PX, KEY_PAN_STEP, clampDoubleClickMs, isDoubleClick, type ClickStamp,
} from '@/lib/canvas/gestures';
import type { PipelineViewport } from '@/types/pipeline';
import { settleNode } from '../settleNode';
import { spaceStartsCanvasPan } from '@/lib/canvas/typing';

/**
 * Space held = pan mode (Space-drag), tracked on refs so nothing re-renders.
 * R16 K10: text fields keep Space everywhere, and controls in panels over the canvas (inspector, dialogs) keep it
 * even while the pointer rests on the canvas — `spaceStartsCanvasPan` (lib/canvas/typing.ts) decides.
 */
export function useSpaceKey() {
  const spaceRef = useRef(false);
  const overCanvasRef = useRef(false);
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code !== 'Space' && event.key !== ' ') return;
      if (event.defaultPrevented) return;
      if (!spaceStartsCanvasPan(event.target as HTMLElement | null, overCanvasRef.current)) return;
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
const IMAGE_IMPORT_TYPES = new Set(['import', 'image-import', 'moodboard-import']);

// R15.2 CH-9c: legacy data-URL pictures already on a canvas are moved into the library once (after load / edits).
mountLegacyPromotion();

/** A dropped Explorer asset: a library file is used AS IS (no re-encode, no new file); anything else is uploaded. */
type DropSource = { kind: 'library'; url: string; name: string } | { kind: 'upload'; src: string; name: string } | { kind: 'file'; file: File; name: string };

/** A served library picture (`/generated/…`), query stripped. */
function generatedUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  const clean = value.split('?')[0];
  return clean.startsWith('/generated/') ? clean : null;
}

/** Explorer drag payload → sources. Exported for tests. */
export function explorerDropSources(json: string): DropSource[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as Record<string, unknown> | Record<string, unknown>[];
    const out: DropSource[] = [];
    for (const asset of Array.isArray(parsed) ? parsed : [parsed]) {
      const name = typeof asset.name === 'string' && asset.name ? asset.name : 'Explorer asset';
      const path = typeof asset.path === 'string' ? asset.path : '';
      // Project-folder rows (a Cut piece, a Generate save) keep a virtual path and the real file as `thumbnail`.
      const library = generatedUrl(path) || generatedUrl(asset.thumbnail) || generatedUrl(asset.dataUrl);
      if (library) { out.push({ kind: 'library', url: library, name }); continue; }
      const src = [asset.dataUrl, asset.thumbnail, path.startsWith('/') ? path : ''].find((x): x is string => typeof x === 'string' && !!x);
      if (src) out.push({ kind: 'upload', src, name });
    }
    return out;
  } catch { return []; /* not an asset payload */ }
}

/** Natural size of a library picture (best effort, 3 s). */
function pictureSize(url: string): Promise<{ width?: number; height?: number }> {
  return new Promise((ok) => {
    const img = new Image();
    const done = (r: { width?: number; height?: number }) => { clearTimeout(t); ok(r); };
    const t = setTimeout(() => done({}), 3000);
    img.onload = () => done({ width: img.naturalWidth || undefined, height: img.naturalHeight || undefined });
    img.onerror = () => done({});
    img.src = url;
  });
}

/** Explorer sources → library pictures (library files as is; others uploaded once). Failures are skipped. */
type LibraryPicture = { url: string; name: string; meta: Record<string, unknown> };
async function libraryPictures(sources: DropSource[]): Promise<LibraryPicture[]> {
  const projectId = usePipelineStore.getState().currentProjectId ?? undefined;
  const out = await Promise.all(sources.map(async (s): Promise<LibraryPicture | null> => {
    try {
      if (s.kind === 'library') {
        const size = await pictureSize(s.url);
        return { url: s.url, name: s.name, meta: { imported: true, name: s.name, path: s.url, sourceKind: 'explorer', ...size } };
      }
      const file = s.kind === 'file' ? s.file : await fetch(s.src).then((r) => r.blob()).then((b) => new File([b], s.name, { type: b.type }));
      if (s.kind === 'upload' && !file.type.startsWith('image/')) return null;
      const pic = await uploadImportPicture(file, projectId);
      return { url: pic.url, name: pic.name || s.name, meta: { ...pictureVariantMeta(pic), sourceKind: 'explorer' } };
    } catch { return null; }
  }));
  return out.filter((x): x is LibraryPicture => !!x);
}

/** Add library pictures to a card (first source in front) and, for the unified Import, set its kind + title. */
function addLibraryPictures(nodeId: string, pics: LibraryPicture[]): void {
  const st = () => usePipelineStore.getState();
  for (const p of [...pics].reverse()) st().addVariant(nodeId, { label: p.name, image: p.url, meta: p.meta });
  const node = st().nodes.find((n) => n.id === nodeId);
  if (!node || !pics.length) return;
  if (node.type !== 'import') { st().setParam(nodeId, 'file', pics[0].url); return; }
  const title = autoTitleFor('picture', node.variants);
  const keep = !isAutoTitle(node.title, node.params);
  if (!keep) st().renameNode(nodeId, title);
  st().retypeNode(nodeId, { kind: nodeKindFor('picture', node.variants.length), autoTitle: keep ? node.params.autoTitle : title });
}

/**
 * Explorer / OS drag-and-drop → library pictures, never data URLs (R15.2 E3). Released on an Import card, the
 * pictures land in it; elsewhere ONE unified Import card is made at the drop point (files of other kinds get their
 * own cards, grouped — the Import card's own rules, importFlow.ts `importInto`).
 */
export function useCanvasDrop(toScene: (clientX: number, clientY: number) => { x: number; y: number }) {
  return useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    const pos = toScene(e.clientX, e.clientY);
    // Read everything the drag carries BEFORE the first await (the DataTransfer empties after the event).
    const explorer = explorerDropSources(e.dataTransfer.getData('application/json'));
    const picked = filesFromDrop(e.dataTransfer);
    const card = (e.target as Element | null)?.closest?.<HTMLElement>('[data-node][data-node-id]');
    const { files, folder } = await picked;
    if (explorer.length === 0 && files.length === 0) return;

    const st = () => usePipelineStore.getState();
    const target = card ? st().nodes.find((n) => n.id === card.dataset.nodeId) : undefined;
    if (target && IMAGE_IMPORT_TYPES.has(target.type)) {
      if (explorer.length) addLibraryPictures(target.id, await libraryPictures(explorer));
      if (files.length) {
        if (target.type === 'import') await importInto(target.id, files, { folder });
        else {
          const pics = files.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|heic|tiff?|bmp)$/i.test(f.name));
          addLibraryPictures(target.id, await libraryPictures(pics.map((f) => ({ kind: 'file' as const, file: f.file, name: f.name }))));
        }
      }
      st().select(target.id);
      return;
    }

    // Library pictures are resolved first, so an Explorer drop is ONE undo step (card + its pictures).
    const pics = explorer.length ? await libraryPictures(explorer) : [];
    if (!pics.length && !files.length) return;
    const node = st().addNode('import', { at: { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 } });
    if (!node) return;
    settleNode(node.id);
    if (pics.length) addLibraryPictures(node.id, pics);
    if (files.length) await importInto(node.id, files, { folder });
    const after = st().nodes.find((n) => n.id === node.id);
    if (after && after.variants.length === 0) st().removeNode(node.id);
    else st().select(node.id);
  }, [toScene]);
}
