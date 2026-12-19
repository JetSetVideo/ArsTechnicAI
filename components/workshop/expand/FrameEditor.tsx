// ─────────────────────────────────────────────────────────────────────────────
// R18 lane PANEL (N6) — the Resize frame editor: the planned frame drawn ON the picture, edited by mouse or keyboard.
//
//   Extend  drag the picture inside the frame; corner handles resize it (ratio locked); the new area is hatched.
//   Fit     drag the frame over the picture (or the picture inside the frame with bands); snaps to 9 anchors on release.
//   Zoom    drag the focus area (the frame) over the picture; corner handles resize it, locked to the frame's ratio.
//   Scale   nothing to drag — the picture is the frame.
// Each gesture = ONE store write (`retypeNode`) + ONE labelled undo step (`labelLastEdit`). A drag never changes the
// mode (N2). Keyboard: Tab to the editor, arrows nudge (⇧ ×10 / Fit: one anchor), + / − resize, C centres.
// The stage shows the Source (editable) or the Result (the card's shown version; a picture that cannot load says why).
// Geometry rules are pure in ./frameRules.ts.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCw } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { normalizePlacement, type Rect, type Size } from '@/lib/expand/geometry';
import { resizeSettings } from '@/lib/expand/resize';
import { focusFromRect, resizePlan } from '@/lib/expand/plan';
import { revealInExplorer } from '@/components/layout/explorerReveal';
import type { ExpandSourcesState } from './useExpandSources';
import { commitPatch } from './frameCommit';
import {
  anchorFromPicture, cantShowText, clampFrame, dragKindOf, dragLabel, frameInPicture, moveFrame,
  orientationOf, placementOf, rectFromFrame, resizeFrame, resizePicture, stepAnchor, swapRatioPatch, viewBox,
  type Corner, type ResizeMode,
} from './frameRules';
import wf from '../WorkshopFlow.module.css';
import styles from './ExpandFields.module.css';

const FALLBACK: Size = { w: 1600, h: 1200 };
const STAGE_MAX_H = 240;

type Drag = {
  what: 'move' | Corner;
  x: number; y: number;
  rect0: Rect; view0: Rect; k0: number; frame0: Rect;
};

/** Why a picture URL does not load: the server's JSON `error`, else the status. */
async function loadReason(url: string): Promise<string> {
  try {
    const r = await fetch(url, { method: 'GET' });
    if (r.ok) return 'the browser could not read the picture';
    const j = await r.json().catch(() => null) as { error?: string } | null;
    return j?.error ? j.error : `the app answered ${r.status}`;
  } catch {
    return 'the app could not be reached';
  }
}

const ResultView: React.FC<{ node: PipelineNode; box: Size }> = ({ node, box }) => {
  const v = node.variants.find((x) => x.id === node.activeVariantId) ?? node.variants[0];
  const url = v?.image;
  const [err, setErr] = useState<string | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => { setErr(null); setSize(null); setNote(null); }, [url]);
  if (!v || !url) return <div className={styles.cantShow} data-resize-result-none>No result yet — Run selection on the toolbar makes the first one.</div>;
  const w = Number(v.meta?.width) || size?.w || 16;
  const h = Number(v.meta?.height) || size?.h || 9;
  const k = Math.min(box.w / w, STAGE_MAX_H / h);
  if (err !== null) {
    return (
      <div className={styles.cantShow} role="status" data-resize-result-cant>
        <span>{cantShowText(err)}</span>
        <button type="button" className={`${wf.layerAddBtn} ${styles.editorBtn}`} data-resize-result-reveal
          onClick={() => { void revealInExplorer({ nodeId: node.id, variantId: v.id, src: url }).then((r) => setNote(r.ok ? null : 'Open the Explorer (left side bar) to see it.')); }}>
          Show in Explorer
        </button>
        {note && <span>{note}</span>}
      </div>
    );
  }
  return (
    <div className={styles.stage} style={{ width: Math.round(w * k), height: Math.round(h * k) }} data-resize-result>
      <img className={styles.resultPic} src={url} alt={`Result: ${String(v.meta?.name ?? v.label ?? 'latest version')}`}
        onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
        onError={() => { setErr(''); void loadReason(url).then((r) => setErr(r)); }} />
    </div>
  );
};

export const FrameEditor: React.FC<{ node: PipelineNode; found: ExpandSourcesState; mode: ResizeMode }> = ({ node, found, mode }) => {
  const [index, setIndex] = useState(0);
  const [boxW, setBoxW] = useState(284);
  const [draft, setDraft] = useState<{ rect: Rect; view: Rect } | null>(null);
  const [srcErr, setSrcErr] = useState<string | null>(null);
  const hasResult = node.variants.some((v) => !!v.image);
  const [show, setShow] = useState<'source' | 'result'>(hasResult ? 'result' : 'source');
  const wrapRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const draftRef = useRef<{ rect: Rect; view: Rect } | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setBoxW(Math.max(120, el.clientWidth)));
    ro.observe(el);
    setBoxW(Math.max(120, el.clientWidth));
    return () => ro.disconnect();
  }, []);
  useEffect(() => { if (index >= found.sources.length) setIndex(0); }, [found.sources.length, index]);

  const params = node.params;
  // Any change of the frame (mode, shape, size, position) shows the Source again: that is what is being edited.
  const frameKey = JSON.stringify([params.fit, params.mode, params.ratio, params.customRatioW, params.customRatioH, params.outputSize, params.exactWidth, params.exactHeight, params.anchor, params.placement]);
  const firstKey = useRef(frameKey);
  useEffect(() => { if (frameKey !== firstKey.current) { firstKey.current = frameKey; setShow('source'); } }, [frameKey]);
  useEffect(() => { if (!hasResult) setShow('source'); }, [hasResult]);
  // A new result (a run just saved one) is shown at once; editing the frame switches back to the Source.
  const newest = node.variants.find((v) => !!v.image)?.id;
  const seenNewest = useRef(newest);
  useEffect(() => { if (newest && newest !== seenNewest.current) { seenNewest.current = newest; setShow('result'); } }, [newest]);

  const source = found.sources[index];
  useEffect(() => { setSrcErr(null); }, [source?.src]);
  const src: Size = source ? { w: source.width, h: source.height } : FALLBACK;
  const settings = resizeSettings(params);
  const layout = resizePlan(src, params).layout;
  const canvas = layout.canvas;
  const rect = draft?.rect ?? layout.rect;
  const { kind, handles } = dragKindOf(mode, canvas, layout.rect);
  const view = draft?.view ?? (kind === 'frame' ? rect : viewBox(canvas, rect));
  const k = Math.min(boxW / view.w, STAGE_MAX_H / view.h);
  const at = (r: Rect) => ({ left: (r.x - view.x) * k, top: (r.y - view.y) * k, width: r.w * k, height: r.h * k });
  const frameBox: Rect = { x: 0, y: 0, w: canvas.w, h: canvas.h };
  // Extend: the stored placement scale is relative to the layout's own base scale.
  const base = layout.enlarge / (settings.anchor === 'free' ? settings.placement.scale : 1);
  const title = node.title || 'Resize';

  const writeRect = (r: Rect, what: 'move' | 'resize') => {
    const label = dragLabel(mode, what, title);
    if (kind === 'frame') {
      // Fit (cut) / Zoom: the kept area on the source → PLAN's focus params (ratio-locked, clamped).
      const f = frameInPicture(canvas, r);
      const area = { x: f.x * src.w, y: f.y * src.h, w: f.w * src.w, h: f.h * src.h };
      const z = focusFromRect(src, params, area);
      commitPatch(node.id, mode === 'zoom' ? { focusX: z.focusX, focusY: z.focusY, zoom: z.zoom } : { anchor: 'free', focusX: z.focusX, focusY: z.focusY }, label);
      return;
    }
    if (mode === 'fit') { commitPatch(node.id, { anchor: anchorFromPicture(canvas, r) }, label); return; }
    commitPatch(node.id, { placement: placementOf(canvas, src, r, base), anchor: 'free' }, label);
  };

  const onDown = (what: 'move' | Corner) => (e: React.PointerEvent) => {
    if (e.button !== 0 || kind === 'none') return;
    e.preventDefault();
    e.stopPropagation();
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    (e.currentTarget as HTMLElement).focus?.({ preventScroll: true });
    dragRef.current = { what, x: e.clientX, y: e.clientY, rect0: layout.rect, view0: view, k0: k, frame0: frameInPicture(canvas, layout.rect) };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!draftRef.current && Math.abs(dx) + Math.abs(dy) < 2) return; // a click is not a drag
    let next: Rect;
    if (kind === 'frame') {
      const du = dx / (d.rect0.w * d.k0);
      const dv = dy / (d.rect0.h * d.k0);
      const f = d.what === 'move' ? moveFrame(d.frame0, du, dv) : resizeFrame(d.frame0, d.what, du, dv);
      next = rectFromFrame(canvas, src, f);
    } else if (d.what === 'move') {
      next = { ...d.rect0, x: d.rect0.x + dx / d.k0, y: d.rect0.y + dy / d.k0 };
      if (mode === 'fit') next = { ...next, x: Math.max(0, Math.min(canvas.w - next.w, next.x)), y: Math.max(0, Math.min(canvas.h - next.h, next.y)) };
    } else {
      next = resizePicture(d.rect0, d.what, dx / d.k0, dy / d.k0, 12 / d.k0);
    }
    const dr = { rect: next, view: kind === 'frame' ? next : d.view0 };
    draftRef.current = dr;
    setDraft(dr);
  };
  const onUp = () => {
    const d = dragRef.current;
    const dr = draftRef.current;
    dragRef.current = null;
    draftRef.current = null;
    setDraft(null);
    if (d && dr) writeRect(dr.rect, d.what === 'move' ? 'move' : 'resize');
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (kind === 'none') return;
    const big = e.shiftKey ? 10 : 1;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const r0 = layout.rect;
    if (mode === 'fit' && kind === 'picture') {
      const now = settings.anchor === 'auto' || settings.anchor === 'free' ? String(layout.anchor === 'free' ? 'c' : layout.anchor) : settings.anchor;
      let next: string | null = null;
      if (arrows[e.key]) next = stepAnchor(now, arrows[e.key][0], arrows[e.key][1]);
      else if (e.key === 'c' || e.key === 'C') next = 'c';
      if (next === null) return;
      e.preventDefault(); e.stopPropagation();
      commitPatch(node.id, { anchor: next }, dragLabel(mode, 'move', title));
      return;
    }
    let next: Rect | null = null;
    let what: 'move' | 'resize' = 'move';
    if (kind === 'frame') {
      const f = frameInPicture(canvas, r0);
      if (arrows[e.key]) next = rectFromFrame(canvas, src, moveFrame(f, arrows[e.key][0] * 0.01 * big, arrows[e.key][1] * 0.01 * big));
      else if (mode === 'zoom' && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_')) {
        const g = e.key === '-' || e.key === '_' ? 1.05 : 1 / 1.05; // + = zoom in = smaller focus area
        const cx = f.x + f.w / 2; const cy = f.y + f.h / 2;
        const w = f.w * g; const h = f.h * g;
        next = rectFromFrame(canvas, src, clampFrame({ x: cx - w / 2, y: cy - h / 2, w, h }));
        what = 'resize';
      } else if (e.key === 'c' || e.key === 'C') next = rectFromFrame(canvas, src, clampFrame({ ...f, x: (1 - f.w) / 2, y: (1 - f.h) / 2 }));
    } else {
      if (arrows[e.key]) next = { ...r0, x: r0.x + arrows[e.key][0] * canvas.w * 0.01 * big, y: r0.y + arrows[e.key][1] * canvas.h * 0.01 * big };
      else if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_') {
        const g = e.key === '-' || e.key === '_' ? 1 / 1.05 : 1.05;
        const w = r0.w * g; const h = r0.h * g;
        next = { x: r0.x + (r0.w - w) / 2, y: r0.y + (r0.h - h) / 2, w, h };
        what = 'resize';
      } else if (e.key === 'c' || e.key === 'C') next = { ...r0, x: (canvas.w - r0.w) / 2, y: (canvas.h - r0.h) / 2 };
    }
    if (!next) return;
    e.preventDefault(); e.stopPropagation();
    writeRect(next, what);
  };

  const swap = swapRatioPatch(params);
  const orient = orientationOf(canvas);
  const turnTo = orient === 'landscape' ? 'portrait' : 'landscape';
  const pct = Math.round(layout.enlarge * 1000) / 10;
  const hint = kind === 'none'
    ? 'Scale keeps the shape — nothing to drag.'
    : kind === 'frame'
      ? (mode === 'zoom' ? 'Drag the focus area; drag a corner to zoom. Arrows nudge, + / − zoom, C centres.' : 'Drag the frame to choose what stays. Arrows move it, C centres.')
      : (mode === 'fit' ? 'Drag the picture inside the frame. Arrows move it, C centres.' : 'Drag the picture inside the frame; drag a corner to resize it. Arrows nudge, + / − resize, C centres.');
  const grabLabel = mode === 'extend' ? 'Picture in the frame' : mode === 'zoom' ? 'Focus area' : mode === 'fit' ? (kind === 'frame' ? 'Frame on the picture' : 'Picture in the frame') : 'Picture';
  const sides = useMemo(() => (['left', 'right', 'top', 'bottom'] as const).filter((s) => layout.coverage.pads[s] > 0), [layout.coverage]);
  const grabRect = kind === 'frame' ? frameBox : rect;

  return (
    <div className={styles.placement} ref={wrapRef} data-resize-editor data-resize-mode={mode} data-resize-drag={kind}>
      <div className={styles.row}>
        {hasResult && (
          <div className={styles.seg} role="radiogroup" aria-label="Stage shows">
            {(['source', 'result'] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={show === v} tabIndex={show === v ? 0 : -1}
                className={`${styles.segBtn} ${show === v ? styles.segOn : ''}`} data-resize-show={v}
                onClick={() => setShow(v)}
                onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); setShow(show === 'source' ? 'result' : 'source'); } }}>
                {v === 'source' ? 'Source' : 'Result'}
              </button>
            ))}
          </div>
        )}
        {show === 'source' && found.sources.length > 1 && (
          <>
            <button type="button" className={wf.layerIconBtn} aria-label="Previous picture" title="Previous picture" onClick={() => setIndex((i) => (i - 1 + found.sources.length) % found.sources.length)}>
              <ChevronLeft size={12} />
            </button>
            <span className={styles.counter}>{index + 1} / {found.sources.length}</span>
            <button type="button" className={wf.layerIconBtn} aria-label="Next picture" title="Next picture" onClick={() => setIndex((i) => (i + 1) % found.sources.length)}>
              <ChevronRight size={12} />
            </button>
          </>
        )}
        {show === 'source' && <span className={styles.fileName} title={source?.key}>{source?.label ?? 'Example picture'}</span>}
      </div>

      {show === 'result' ? <ResultView node={node} box={{ w: boxW, h: STAGE_MAX_H }} /> : (
        <>
          <div className={styles.stage} style={{ width: Math.round(view.w * k), height: Math.round(view.h * k) }}
            onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} data-expand-stage>
            <div className={styles.stageClip}>
              {/* the frame's new area (hatched) sits under the picture */}
              <span className={styles.newArea} style={at(frameBox)} aria-hidden />
              {source && srcErr === null
                ? <img className={styles.picture} src={source.src} alt="" draggable={false} style={at(rect)}
                    onError={() => { setSrcErr(''); void loadReason(source.src).then(setSrcErr); }} />
                : <span className={styles.noPic} style={at(rect)}>{srcErr !== null ? cantShowText(srcErr) : 'Your picture'}</span>}
              {/* everything outside the frame is dimmed: what will be cut (Fit/Zoom) or fall outside (Extend) */}
              <span className={`${styles.frameLine} ${mode === 'extend' ? styles.frameExtend : ''}`} style={at(frameBox)} aria-hidden data-resize-frame />
            </div>
            {kind !== 'none' && (
              <div
                className={`${styles.grab} ${draft ? styles.dragging : ''} ${kind === 'frame' ? styles.grabFrame : ''}`}
                style={at(grabRect)}
                onPointerDown={onDown('move')}
                onKeyDown={onKey}
                tabIndex={0}
                role="group"
                aria-roledescription="frame editor"
                aria-label={`${grabLabel}. ${hint}`}
                title={hint}
                data-resize-grab={kind}
              >
                {handles && (['nw', 'ne', 'sw', 'se'] as const).map((c) => (
                  <span key={c} className={`${styles.handle} ${styles[c]}`} onPointerDown={onDown(c)} data-expand-handle={c} aria-hidden />
                ))}
              </div>
            )}
          </div>
          <div className={styles.row}>
            {swap && (
              <button type="button" className={`${wf.layerAddBtn} ${styles.editorBtn}`} data-resize-swap
                aria-label={`Turn the frame to ${turnTo}`} title={`Turn the frame to ${turnTo} (${String(swap.ratio ?? `${swap.customRatioW}:${swap.customRatioH}`)})`}
                onClick={() => commitPatch(node.id, swap, `Turned the frame to ${turnTo} on ${title}`)}>
                <RotateCw size={11} aria-hidden /> {turnTo === 'portrait' ? 'Portrait' : 'Landscape'}
              </button>
            )}
            {mode === 'extend' && settings.anchor === 'free' && (
              <button type="button" className={`${wf.layerAddBtn} ${styles.editorBtn}`} data-resize-auto
                onClick={() => commitPatch(node.id, { anchor: 'auto', placement: normalizePlacement(undefined) }, `Put the picture back in place on ${title}`)}
                title="Back to the automatic position and size">Auto position</button>
            )}
            {mode === 'zoom' && (
              <button type="button" className={`${wf.layerAddBtn} ${styles.editorBtn}`} data-resize-zoom-reset
                onClick={() => commitPatch(node.id, { focusX: 0.5, focusY: 0.5, zoom: 1 }, `Reset the focus area on ${title}`)}
                title="The largest focus area, centred">Whole picture</button>
            )}
            {mode === 'fit' && kind === 'frame' && settings.anchor === 'free' && (
              <button type="button" className={`${wf.layerAddBtn} ${styles.editorBtn}`} data-resize-fit-centre
                onClick={() => commitPatch(node.id, { anchor: 'auto' }, `Centred the frame on ${title}`)}
                title="Back to the automatic position">Auto position</button>
            )}
            <span className={styles.pct} data-resize-pct>picture at {pct} %</span>
          </div>
          <div className={styles.facts} aria-live="polite">
            {mode === 'extend'
              ? (layout.coverage.covered ? 'Your picture fills the frame — nothing new to make, no model call.' : `New area: ${sides.join(', ') || 'none'} (hatched) · made by the model`)
              : mode === 'scale' ? 'Same shape, new size — no model, free.'
                : layout.fit === 'fit' && !layout.coverage.covered ? 'Bands fill the empty sides — no model, free.'
                  : 'The dimmed part is trimmed away — no model, free.'}
            {layout.enlarge < 0.95 && mode === 'extend' && <div className={styles.cropNote}>Your picture is shrunk to {Math.round(layout.enlarge * 100)} % — it will lose detail.</div>}
            {layout.enlarge > 1.5 && mode !== 'extend' && <div className={styles.cropNote}>Enlarged ×{Math.round(layout.enlarge * 10) / 10} — it will look soft.</div>}
          </div>
        </>
      )}
    </div>
  );
};
