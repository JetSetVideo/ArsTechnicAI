// Inspector fields for the Expand Image node:
//   ExpandSourcesField   — paths box + native "Choose…" pickers + what was found
//   ExpandPlacementField — the output canvas with the original you can move and resize
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FolderOpen, Images, Loader2 } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import {
  baseScale, fitPlacement, modelFrame, nativePlacement, normalizePlacement,
  outputExtension, placementFromRect, renderName, snapPlacement,
  DEFAULT_PLACEMENT, type Placement, type Rect, type Size,
} from '@/lib/expand/geometry';
import { anchorWords, newSpaceLine, planLine, resizeLayout, resizeSettings } from '@/lib/expand/resize';
import { usePipelineStore } from '@/stores/pipelineStore';
import { parseSourceLines } from '@/lib/expand/client';
import { useExpandSources } from './useExpandSources';
import wf from '../WorkshopFlow.module.css';
import styles from './ExpandFields.module.css';

// ── Source paths ─────────────────────────────────────────────────────────────

function mergeLines(current: unknown, add: string[]): string {
  const lines = parseSourceLines(current);
  for (const p of add) if (!lines.includes(p)) lines.push(p);
  return lines.join('\n');
}

/** file:// URIs some Linux file managers put on a drag (browsers never expose real paths for Files). */
function pathsFromUriList(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('file://')).map((l) => {
    try { return decodeURIComponent(new URL(l).pathname); } catch { return ''; }
  }).filter(Boolean);
}

export const ExpandSourcesField: React.FC<{
  node: PipelineNode;
  value: unknown;
  placeholder?: string;
  onChange: (value: string) => void;
}> = ({ node, value, placeholder, onChange }) => {
  const [picking, setPicking] = useState<'folder' | 'files' | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const found = useExpandSources(node, refresh);

  const pick = useCallback(async (kind: 'folder' | 'files') => {
    setPicking(kind);
    setNote(null);
    try {
      const resp = await fetch('/api/expand/pick', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) setNote(data.error || `The file dialog failed (${resp.status})`);
      else if (Array.isArray(data.paths) && data.paths.length) onChange(mergeLines(value, data.paths));
    } catch (err) {
      setNote(err instanceof Error ? err.message : String(err));
    } finally {
      setPicking(null);
    }
  }, [onChange, value]);

  const list = found.list;
  const folders = list ? new Set(list.files.map((f) => f.folder)).size : 0;

  return (
    <div className={styles.sources}>
      <textarea
        className={wf.textarea}
        value={typeof value === 'string' ? value : ''}
        placeholder={placeholder}
        rows={3}
        spellCheck={false}
        aria-label="Pictures or folders, one path per line"
        onChange={(e) => onChange(e.target.value)}
        onDrop={(e) => {
          const uris = pathsFromUriList(e.dataTransfer.getData('text/uri-list') || '');
          if (uris.length) {
            e.preventDefault();
            onChange(mergeLines(value, uris));
            return;
          }
          if (e.dataTransfer.files.length > 0) {
            e.preventDefault();
            setNote('Browsers hide where a dropped file lives. Use Choose folder… or Choose pictures… instead.');
          }
        }}
      />
      <div className={styles.row}>
        <button type="button" className={wf.layerAddBtn} disabled={picking !== null} onClick={() => void pick('folder')}>
          {picking === 'folder' ? <Loader2 size={11} className={wf.spin} /> : <FolderOpen size={11} />} Choose folder…
        </button>
        <button type="button" className={wf.layerAddBtn} disabled={picking !== null} onClick={() => void pick('files')}>
          {picking === 'files' ? <Loader2 size={11} className={wf.spin} /> : <Images size={11} />} Choose pictures…
        </button>
        {parseSourceLines(value).length > 0 && (
          <button type="button" className={wf.layerAddBtn} onClick={() => setRefresh((n) => n + 1)} title="Look in the folders again">
            Rescan
          </button>
        )}
      </div>
      {picking && <div className={styles.hint}>The file dialog is open — it may be behind this window.</div>}
      {note && <div className={styles.warn} role="status">{note}</div>}
      <div className={styles.status} role="status" aria-live="polite">
        {found.status === 'loading' && 'Looking for pictures…'}
        {found.status === 'ready' && !found.fromWire && list && (
          <>
            <b>{list.files.length}</b> picture{list.files.length === 1 ? '' : 's'}
            {folders > 1 ? ` in ${folders} folders` : ''}
            {list.skippedOutputs > 0 ? ` · ${list.skippedOutputs} earlier result${list.skippedOutputs === 1 ? '' : 's'} skipped` : ''}
            {list.truncated ? ' · first 500 only' : ''}
          </>
        )}
        {found.status === 'ready' && found.fromWire && (found.sources.length > 1
          ? <>Using the <b>{found.sources.length}</b> wired pictures</>
          : <>Using the wired picture <b>{found.sources[0]?.label}</b></>)}
        {found.status === 'empty' && 'No picture yet — choose one, paste a path, or wire an image in.'}
        {found.status === 'error' && <span className={styles.warnText}>{found.error}</span>}
      </div>
      {list && list.errors.length > 0 && found.status === 'ready' && (
        <div className={styles.warn}>{list.errors.slice(0, 3).map((e) => `${e.path}: ${e.error}`).join(' · ')}</div>
      )}
    </div>
  );
};

// ── Placement ────────────────────────────────────────────────────────────────

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se';
const FALLBACK: Size = { w: 1600, h: 1200 };
const STAGE_MAX_H = 230;

export const ExpandPlacementField: React.FC<{
  node: PipelineNode;
  value: unknown;
  onChange: (value: Placement) => void;
}> = ({ node, value, onChange }) => {
  const found = useExpandSources(node);
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState<Placement | null>(null);
  const [boxW, setBoxW] = useState(284);
  const wrapRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ mode: DragMode; x: number; y: number; rect: Rect } | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setBoxW(Math.max(120, el.clientWidth)));
    ro.observe(el);
    setBoxW(Math.max(120, el.clientWidth));
    return () => ro.disconnect();
  }, []);

  useEffect(() => { if (index >= found.sources.length) setIndex(0); }, [found.sources.length, index]);

  const source = found.sources[index];
  const src: Size = source ? { w: source.width, h: source.height } : FALLBACK;
  const params = node.params;
  const placement = draft ?? normalizePlacement(value ?? DEFAULT_PLACEMENT);
  // One layout for the editor, the plan line and the server (lib/expand/resize.ts).
  const settings = resizeSettings({ ...params, placement });
  const layout = resizeLayout(src, settings, params.resolution);
  const { canvas, rect } = layout;
  const setParam = usePipelineStore((s) => s.setParam);
  // In Resize mode the editor works on the layout's own base scale; legacy projects keep the old one.
  const base = settings.legacy ? baseScale(canvas, src) : layout.enlarge / (settings.anchor === 'free' ? settings.placement.scale : 1);
  const toPlacement = (r: Rect): Placement => (settings.legacy
    ? placementFromRect(canvas, src, r)
    : normalizePlacement({ x: (r.x + r.w / 2) / canvas.w, y: (r.y + r.h / 2) / canvas.h, scale: r.w / src.w / base }));
  const k = Math.min(boxW / canvas.w, STAGE_MAX_H / canvas.h);
  const cov = layout.coverage;
  const frame = modelFrame(canvas);
  const tier = layout.tier;
  const pct = Math.round(layout.enlarge * 1000) / 10;
  const centred = Math.abs(rect.x + rect.w / 2 - canvas.w / 2) < 1 && Math.abs(rect.y + rect.h / 2 - canvas.h / 2) < 1;

  const commit = (p: Placement) => {
    // Moving the original by hand = "Original sits at: Free" (Resize mode only).
    if (!settings.legacy && settings.anchor !== 'free') setParam(node.id, 'anchor', 'free');
    onChange(normalizePlacement(p));
  };

  const onDown = (mode: DragMode) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* synthetic or already-released pointer */ }
    dragRef.current = { mode, x: e.clientX, y: e.clientY, rect };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / k;
    const dy = (e.clientY - d.y) / k;
    if (d.mode === 'move') {
      const p = toPlacement({ ...d.rect, x: d.rect.x + dx, y: d.rect.y + dy });
      setDraft(e.altKey || !settings.legacy ? p : snapPlacement(canvas, src, p, 8 / k));
      return;
    }
    const right = d.mode === 'ne' || d.mode === 'se';
    const bottom = d.mode === 'sw' || d.mode === 'se';
    const ax = right ? d.rect.x : d.rect.x + d.rect.w;          // anchored corner
    const ay = bottom ? d.rect.y : d.rect.y + d.rect.h;
    const px = (right ? d.rect.x + d.rect.w : d.rect.x) + dx;   // dragged corner
    const py = (bottom ? d.rect.y + d.rect.h : d.rect.y) + dy;
    const aspect = src.w / src.h;
    const w = Math.max(12 / k, Math.max(right ? px - ax : ax - px, (bottom ? py - ay : ay - py) * aspect));
    const h = w / aspect;
    const next: Rect = { x: right ? ax : ax - w, y: bottom ? ay : ay - h, w, h };
    setDraft(toPlacement(next));
  };
  const onUp = () => {
    if (dragRef.current && draft) commit(draft);
    dragRef.current = null;
    setDraft(null);
  };

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const move = (mx: number, my: number) => commit({ ...placement, x: placement.x + (mx * step) / canvas.w, y: placement.y + (my * step) / canvas.h });
    switch (e.key) {
      case 'ArrowLeft': move(-1, 0); break;
      case 'ArrowRight': move(1, 0); break;
      case 'ArrowUp': move(0, -1); break;
      case 'ArrowDown': move(0, 1); break;
      case '+': case '=': commit({ ...placement, scale: placement.scale * 1.05 }); break;
      case '-': case '_': commit({ ...placement, scale: placement.scale / 1.05 }); break;
      case 'c': case 'C': commit({ ...placement, x: 0.5, y: 0.5 }); break;
      default: return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  const sides = (['left', 'right', 'top', 'bottom'] as const).filter((s) => cov.pads[s] > 0);
  const cropped = (['left', 'right', 'top', 'bottom'] as const).filter((s) => cov.pads[s] < 0);
  const stem = source ? source.label.replace(/\.[^.]+$/, '') : 'picture';
  const srcExt = source ? (source.label.split('.').pop() ?? 'png') : 'png';
  const outName = `${renderName(params.nameTemplate, {
    name: stem, w: canvas.w, h: canvas.h, preset: String(params.size ?? ''), model: String(params.model ?? ''), n: 1,
  })}.${outputExtension(params.format, srcExt)}`;
  const outFolder = params.saveTo === 'library' || found.fromWire
    ? 'the ArsTechnicAI library'
    : params.saveTo === 'subfolder'
      ? `${source?.folder ?? 'the same folder'}/${String(params.subfolder || 'expanded')}`
      : (source?.folder ?? 'the same folder');

  return (
    <div className={styles.placement} ref={wrapRef}>
      {found.sources.length > 1 && (
        <div className={styles.row}>
          <button type="button" className={wf.layerIconBtn} aria-label="Previous picture" onClick={() => setIndex((i) => (i - 1 + found.sources.length) % found.sources.length)}>
            <ChevronLeft size={12} />
          </button>
          <span className={styles.counter}>{index + 1} / {found.sources.length}</span>
          <button type="button" className={wf.layerIconBtn} aria-label="Next picture" onClick={() => setIndex((i) => (i + 1) % found.sources.length)}>
            <ChevronRight size={12} />
          </button>
          <span className={styles.fileName} title={source?.key}>{source?.label}</span>
        </div>
      )}
      <div
        className={styles.stage}
        style={{ width: Math.round(canvas.w * k), height: Math.round(canvas.h * k) }}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        data-expand-stage
      >
        <div className={styles.clip}>
          {source
            ? <img className={styles.picture} src={source.src} alt="" draggable={false} style={{ left: rect.x * k, top: rect.y * k, width: rect.w * k, height: rect.h * k }} />
            : <span className={styles.noPic} style={{ left: rect.x * k, top: rect.y * k, width: rect.w * k, height: rect.h * k }}>Your picture</span>}
          {centred && <><span className={styles.guideV} /><span className={styles.guideH} /></>}
        </div>
        <div
          className={`${styles.original} ${draft ? styles.dragging : ''} ${cropped.length ? styles.overhang : ''}`}
          style={{ left: rect.x * k, top: rect.y * k, width: rect.w * k, height: rect.h * k }}
          onPointerDown={onDown('move')}
          onDoubleClick={() => commit({ ...placement, x: 0.5, y: 0.5 })}
          onKeyDown={onKey}
          tabIndex={0}
          role="slider"
          aria-label="Original picture position. Arrows move, plus and minus resize, C centers."
          aria-valuetext={`${Math.round(placement.x * 100)}% across, ${Math.round(placement.y * 100)}% down, ${pct}% size`}
          data-expand-original
        >
          {(['nw', 'ne', 'sw', 'se'] as const).map((c) => (
            <span key={c} className={`${styles.handle} ${styles[c]}`} onPointerDown={onDown(c)} data-expand-handle={c} />
          ))}
        </div>
      </div>
      <div className={styles.row}>
        <button type="button" className={wf.layerAddBtn} onClick={() => commit({ ...placement, x: 0.5, y: 0.5 })}>Center</button>
        {settings.legacy ? (
          <>
            <button type="button" className={wf.layerAddBtn} onClick={() => commit(fitPlacement(canvas, src))} title="As large as fits inside the canvas">Fit</button>
            <button type="button" className={wf.layerAddBtn} onClick={() => commit(nativePlacement(canvas, src))} title="The original at its own pixel size">1:1</button>
          </>
        ) : settings.anchor === 'free' && (
          <button type="button" className={wf.layerAddBtn} onClick={() => { setParam(node.id, 'anchor', 'auto'); onChange({ ...DEFAULT_PLACEMENT }); }} title="Back to the automatic position and the locked 100 % size">Auto position</button>
        )}
        <label className={styles.pct}>
          <input
            type="number"
            className={wf.input}
            min={1}
            max={1600}
            step={1}
            value={pct}
            aria-label="Size of the original, percent of its own pixels"
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v > 0) commit({ ...(settings.anchor === 'free' || settings.legacy ? placement : { x: (rect.x + rect.w / 2) / canvas.w, y: (rect.y + rect.h / 2) / canvas.h }), scale: v / 100 / base });
            }}
          />
          %
        </label>
      </div>
      <div className={styles.facts}>
        <div data-resize-plan><b>{planLine(src, settings, layout)}</b>{source ? '' : ' (example picture)'}</div>
        <div>
          {cov.covered
            ? layout.legacy ? 'The original covers the whole canvas — nothing to generate, it is only cropped.' : (layout.fit === 'crop' ? 'Cropped to the shape — no AI call.' : 'The original fills the canvas — no AI call.')
            : layout.fit === 'fit' ? `Letterboxed — ${newSpaceLine(layout).replace('New space: ', '')} in the chosen colour, no AI call.`
              : `${newSpaceLine(layout)} · original at the ${anchorWords(layout.anchor)}`}
        </div>
        {cropped.length > 0 && layout.fit !== 'crop' && (
          <div className={styles.cropNote}>Cropped: {cropped.map((s) => `${-cov.pads[s]} px ${s}`).join(' · ')} of the original fall outside the canvas.</div>
        )}
        {!layout.legacy && layout.enlarge < 0.95 && (
          <div className={styles.cropNote}>Your picture is shrunk to {Math.round(layout.enlarge * 100)} % — it will lose detail.</div>
        )}
        {layout.needsModel && <div>Model frame {frame.ratio} · {tier}{frame.offset.x || frame.offset.y ? ' · extra strip trimmed after' : ''}</div>}
        {layout.legacy && <div className={styles.outName} title={`${outFolder}/${outName}`}>→ {outName} <span>in {outFolder}</span></div>}
      </div>
    </div>
  );
};
