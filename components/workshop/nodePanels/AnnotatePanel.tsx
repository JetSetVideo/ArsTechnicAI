// Annotate node panel ('annotate') — W10 lane `authoring`. Replaces the generic form.
// Numbered regions on the wired picture — box, lasso or brush — each with an instruction, a kind (change here ·
// keep exactly · move / scale into a target box) and a strength. Regions are mask AssetLayers on the node's
// version (lib/pipeline/annotateRegions.ts) so Generate, layerDirectives and paintMaskLayers read them; notes are
// never drawn into the picture. Inline editor in the inspector + a large editor (same component) for precision.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BoxSelect, Brush, Lasso, MousePointer2, Maximize2, Trash2, X, Check, RefreshCw, Plus } from 'lucide-react';
import type { AssetLayer, DrawPoint, DrawStroke, NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { portPicture } from '@/lib/pipeline/nodePorts';
import {
  REGION_KIND_LABEL, boundsOf, clampBox, makeRegionLayer, nextRegionNumber, regionNotes, regionSummary,
  pinAt, renumberRegions, withRegionKind, type Box, type RegionInput, type RegionKind, type RegionNote,
} from '@/lib/pipeline/annotateRegions';
import { ANNOTATE_HELP } from '@/lib/pipeline/nodes/annotate';
import { ANNOTATE_PORTRAIT_CARD_H, annotateFaceLayout, cycleRegion, pickRegion, regionsAt } from '@/lib/pipeline/regionHits';
import { CHARACTER_TYPE, characterName } from '@/lib/pipeline/characterRefs';
import wf from '../WorkshopFlow.module.css';
import styles from './AuthoringPanels.module.css';
import { registerNodePanel, type NodePanelProps } from './registry';

type Tool = 'select' | 'box' | 'lasso' | 'brush';
const KINDS: RegionKind[] = ['change', 'keep', 'move'];

function frontOf(node: PipelineNode | undefined): NodeVariant | undefined {
  return node?.variants.find((v) => v.id === node.activeVariantId) ?? node?.variants[0];
}

/** The picture wired into Annotate's `image` input (front version of the source, port-specific). */
export function annotateSource(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]):
  { nodeId: string; variantId: string; image: string; title: string; meta?: Record<string, unknown> } | null {
  const e = edges.find((x) => x.to === node.id && x.toPort === 'image');
  const src = e && nodes.find((n) => n.id === e.from);
  const v = frontOf(src);
  const image = v ? portPicture(v, e!.fromPort) : undefined;
  if (!src || !v || !image) return null;
  return { nodeId: src.id, variantId: v.id, image, title: src.title || src.type, meta: v.meta };
}

/** What an Annotate version copies from its source version: name, size and the master-copy fields. Exported for tests. */
export function annotateCarry(src: { title: string; meta?: Record<string, unknown> }): { name: string; meta: Record<string, unknown> } {
  const m = src.meta ?? {};
  const name = typeof m.name === 'string' && m.name ? m.name : src.title && !/^(import|annotate)\b/i.test(src.title) ? src.title : '';
  const meta: Record<string, unknown> = { width: m.width, height: m.height };
  if (name) meta.name = name;
  for (const k of ['modelUrl', 'masterUrl', 'masterFormat', 'originalWidth', 'originalHeight'] as const) if (m[k] !== undefined) meta[k] = m[k];
  return { name, meta };
}

/**
 * Make the Annotate version hold the wired picture: creates the version (no regions yet) or swaps its picture,
 * keeping the regions (they are in 0..1 picture coordinates). Returns the version id. Exported for tests.
 */
export function adoptWiredPicture(nodeId: string): string | null {
  const st = usePipelineStore.getState();
  const node = st.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const src = annotateSource(node, st.nodes, st.edges);
  if (!src) return frontOf(node)?.id ?? null;
  const from = [{ nodeId: src.nodeId, variantId: src.variantId, port: 'image' }];
  // The version carries the SOURCE's name (fidelity lane): Generate names its files and prompt after the photo, never
  // "Notes". Master copy fields ride along so Generate sends the full-size original, not the 2048-px working copy.
  const carry = annotateCarry(src);
  const front = frontOf(node);
  if (!front) {
    return st.addVariant(nodeId, { label: carry.name || 'Notes', image: src.image, layers: [], meta: { from, ...carry.meta } }).id;
  }
  if (front.image !== src.image || (carry.name && front.meta?.name !== carry.name)) {
    st.updateVariant(nodeId, front.id, { image: src.image, ...(carry.name ? { label: carry.name } : {}), meta: { ...(front.meta ?? {}), from, ...carry.meta } });
  }
  return front.id;
}

/** Add a region to the node's front version (numbered next). Exported for tests. */
export function addRegion(nodeId: string, input: Omit<RegionInput, 'n'>): AssetLayer | null {
  const st = usePipelineStore.getState();
  const v = frontOf(st.nodes.find((n) => n.id === nodeId));
  if (!v) return null;
  const layer = makeRegionLayer({ ...input, n: nextRegionNumber(v.layers) });
  st.setVariantLayers(nodeId, v.id, (cur) => [...cur, layer]);
  return layer;
}

export function updateRegion(nodeId: string, layerId: string, fn: (l: AssetLayer) => AssetLayer): void {
  const st = usePipelineStore.getState();
  const v = frontOf(st.nodes.find((n) => n.id === nodeId));
  if (!v) return;
  st.setVariantLayers(nodeId, v.id, (cur) => {
    let hit = false;
    const next = cur.map((l) => { if (l.id !== layerId) return l; const u = fn(l); if (u !== l) hit = true; return u; });
    return hit ? next : cur;
  });
}

export function removeRegion(nodeId: string, layerId: string): void {
  const st = usePipelineStore.getState();
  const v = frontOf(st.nodes.find((n) => n.id === nodeId));
  if (!v) return;
  st.setVariantLayers(nodeId, v.id, (cur) => (cur.some((l) => l.id === layerId) ? renumberRegions(cur.filter((l) => l.id !== layerId)) : cur));
}

/** Brush strokes added to an existing brush region (bbox recomputed). */
function appendBrush(l: AssetLayer, stroke: DrawStroke): AssetLayer {
  const strokes = [...(l.strokes ?? []), stroke];
  const pad = Math.max(...strokes.map((s) => s.size)) / 2;
  return { ...l, strokes, ...boundsOf(strokes.flatMap((s) => s.points), pad), updatedAt: Date.now() };
}

/** Drop points closer than `min` (0..1 units) to the last kept one. */
function thin(points: DrawPoint[], min = 0.004): DrawPoint[] {
  const out: DrawPoint[] = [];
  for (const p of points) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) >= min) out.push({ x: Math.round(p.x * 10000) / 10000, y: Math.round(p.y * 10000) / 10000 });
  }
  return out;
}

// ── The picture + regions surface (inline and large editor) ───────────────────

type Drag =
  | { kind: 'box'; start: DrawPoint; cur: DrawPoint }
  | { kind: 'lasso'; pts: DrawPoint[] }
  | { kind: 'brush'; pts: DrawPoint[]; into: string | null }
  | { kind: 'move' | 'resize' | 'tmove' | 'tresize'; id: string; start: DrawPoint; orig: Box; cur: DrawPoint; hits?: string[]; was?: boolean }
  // W10 fix (lane reuse): a press on a lasso/brush region (not movable) — a click may cycle to the region beneath.
  | { kind: 'pick'; id: string; start: DrawPoint; cur: DrawPoint; hits: string[]; was: boolean };

const KIND_COLOUR: Record<RegionKind, string> = { change: '#2ee6c0', keep: '#f5b93b', move: '#a98bff' };

interface SurfaceProps {
  image: string;
  notes: RegionNote[];
  selected: string | null;
  tool: Tool;
  brushSize: number; // fraction of width
  large?: boolean;
  onSelect(id: string | null): void;
  onCreate(input: Omit<RegionInput, 'n'>): void;
  onBrushInto(id: string, stroke: DrawStroke): void;
  onBox(id: string, which: 'box' | 'target', box: Box): void;
}

function RegionSurface({ image, notes, selected, tool, brushSize, large, onSelect, onCreate, onBrushInto, onBox }: SurfaceProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const [nat, setNat] = useState<{ w: number; h: number }>({ w: 1000, h: 750 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const set = (d: Drag | null) => { dragRef.current = d; setDrag(d); };

  const pt = (e: { clientX: number; clientY: number }): DrawPoint => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    const p = pt(e);
    const handle = target.closest<HTMLElement>('[data-handle]');
    const regionEl = target.closest<HTMLElement>('[data-region-id]');
    try { wrap.current?.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    e.preventDefault(); e.stopPropagation();
    wrap.current?.closest<HTMLElement>('[data-annotate-editor]')?.focus({ preventScroll: true });
    if (handle) {
      const id = handle.dataset.handleFor!; const which = handle.dataset.handle as 'move' | 'resize' | 'tmove' | 'tresize';
      const n = notes.find((x) => x.id === id); if (!n) return;
      onSelect(id);
      const orig = which === 'tmove' || which === 'tresize' ? (n.target ?? n.box) : n.box;
      set({ kind: which, id, start: p, orig, cur: p });
      return;
    }
    if (tool === 'select') {
      // W10 fix (lane reuse): pick by GEOMETRY, not by the topmost SVG element — the smallest region under the
      // pointer wins, the selected one stays grabbable when it is nested, and a second click cycles outward.
      const hits = regionsAt(notes, p).map((h) => h.id);
      const pinned = regionEl?.matches('[data-pin]') ? regionEl.dataset.regionId! : null;
      const id = pinned ?? pickRegion(regionsAt(notes, p), selected);
      if (!id) { onSelect(null); return; }
      const was = id === selected;
      onSelect(id);
      const n = notes.find((x) => x.id === id);
      if (n && n.shape === 'box') set({ kind: 'move', id, start: p, orig: n.box, cur: p, hits, was });
      else set({ kind: 'pick', id, start: p, cur: p, hits, was });
      return;
    }
    if (tool === 'box') set({ kind: 'box', start: p, cur: p });
    else if (tool === 'lasso') set({ kind: 'lasso', pts: [p] });
    else if (tool === 'brush') {
      const sel = notes.find((x) => x.id === selected && x.shape === 'brush');
      set({ kind: 'brush', pts: [p], into: sel ? sel.id : null });
    }
  };

  const move = (e: React.PointerEvent) => {
    const d = dragRef.current; if (!d) return;
    const p = pt(e);
    if (d.kind === 'box') set({ ...d, cur: p });
    else if (d.kind === 'lasso' || d.kind === 'brush') set({ ...d, pts: [...d.pts, p] });
    else set({ ...d, cur: p });
  };

  const up = () => {
    const d = dragRef.current; set(null);
    if (!d) return;
    // A plain click on an already-selected region selects the next region under the same spot (inner → outer).
    if ((d.kind === 'pick' || d.kind === 'move') && d.was && d.hits && d.hits.length > 1
      && Math.abs(d.cur.x - d.start.x) < 0.004 && Math.abs(d.cur.y - d.start.y) < 0.004) {
      const next = cycleRegion(d.hits.map((id) => ({ id, shape: 'box' as const, box: { x: 0, y: 0, w: 0, h: 0 } })), d.id);
      if (next) onSelect(next);
      return;
    }
    if (d.kind === 'pick') return;
    if (d.kind === 'box') {
      const b = clampBox({ x: d.start.x, y: d.start.y, w: d.cur.x - d.start.x, h: d.cur.y - d.start.y });
      if (b.w > 0.01 && b.h > 0.01) onCreate({ shape: 'box', box: b, kind: 'change' });
    } else if (d.kind === 'lasso') {
      const pts = thin(d.pts);
      const b = boundsOf(pts);
      if (pts.length > 2 && b.w > 0.01 && b.h > 0.01) onCreate({ shape: 'lasso', points: pts, kind: 'change' });
    } else if (d.kind === 'brush') {
      const stroke: DrawStroke = { color: '#ffffff', size: brushSize, points: thin(d.pts, 0.002) };
      if (d.into) onBrushInto(d.into, stroke); else onCreate({ shape: 'brush', strokes: [stroke], kind: 'change' });
    } else {
      const next = dragged(d);
      if (next) onBox(d.id, d.kind === 'tmove' || d.kind === 'tresize' ? 'target' : 'box', next);
    }
  };

  const dragged = (d: Drag): Box | null => {
    if (d.kind !== 'move' && d.kind !== 'resize' && d.kind !== 'tmove' && d.kind !== 'tresize') return null;
    const dx = d.cur.x - d.start.x, dy = d.cur.y - d.start.y;
    if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return null;
    if (d.kind === 'move' || d.kind === 'tmove') {
      return { x: Math.min(1 - d.orig.w, Math.max(0, d.orig.x + dx)), y: Math.min(1 - d.orig.h, Math.max(0, d.orig.y + dy)), w: d.orig.w, h: d.orig.h };
    }
    return clampBox({ x: d.orig.x, y: d.orig.y, w: Math.max(0.02, d.orig.w + dx), h: Math.max(0.02, d.orig.h + dy) });
  };

  // Live geometry while dragging a box / target.
  const live = drag && (drag.kind === 'move' || drag.kind === 'resize' || drag.kind === 'tmove' || drag.kind === 'tresize') ? { id: drag.id, which: drag.kind, box: dragged(drag) } : null;
  const boxOf = (n: RegionNote) => (live && live.id === n.id && live.box && (live.which === 'move' || live.which === 'resize') ? live.box : n.box);
  const targetOf = (n: RegionNote) => (live && live.id === n.id && live.box && (live.which === 'tmove' || live.which === 'tresize') ? live.box : n.target);
  const W = nat.w, H = nat.h;
  const P = (p: DrawPoint) => `${p.x * W},${p.y * H}`;

  const cursor = tool === 'select' ? 'default' : 'crosshair';
  return (
    <div className={`${styles.surface} ${large ? styles.surfaceLarge : ''}`} data-annotate-surface data-tool={tool}>
      <div ref={wrap} className={styles.surfaceInner}
        style={{ cursor, aspectRatio: `${W} / ${H}`, width: large ? `min(100%, calc((100vh - 250px) * ${W / H}))` : `min(100%, ${Math.round(380 * W / H)}px)` }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => set(null)}>
        <img src={image} alt="" draggable={false} className={styles.surfaceImg}
          onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth || 1000, h: e.currentTarget.naturalHeight || 750 })} />
        <svg className={styles.surfaceSvg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
          {notes.map((n) => {
            const c = KIND_COLOUR[n.kind];
            const sel = n.id === selected;
            const common = { stroke: c, strokeWidth: sel ? 3 : 2, vectorEffect: 'non-scaling-stroke' as const, 'data-region-id': n.id };
            const b = boxOf(n);
            const t = targetOf(n);
            return (
              <g key={n.id} opacity={selected && !sel ? 0.75 : 1}>
                {n.shape === 'lasso' && n.points ? (
                  <polygon points={n.points.map(P).join(' ')} fill={`${c}2e`} {...common} strokeDasharray={n.kind === 'keep' ? '6 4' : undefined} />
                ) : n.shape === 'brush' && n.strokes ? (
                  <g data-region-id={n.id}>
                    {n.strokes.map((s, i) => (
                      <polyline key={i} points={s.points.map(P).join(' ')} fill="none" stroke={c} strokeOpacity={0.42}
                        strokeWidth={Math.max(2, s.size * W)} strokeLinecap="round" strokeLinejoin="round" data-region-id={n.id} />
                    ))}
                  </g>
                ) : (
                  <rect x={b.x * W} y={b.y * H} width={b.w * W} height={b.h * H} fill={`${c}26`} rx={3} {...common}
                    strokeDasharray={n.kind === 'keep' ? '6 4' : undefined} />
                )}
                {n.kind === 'move' && t && (
                  <>
                    <line x1={(b.x + b.w / 2) * W} y1={(b.y + b.h / 2) * H} x2={(t.x + t.w / 2) * W} y2={(t.y + t.h / 2) * H}
                      stroke={c} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeDasharray="4 4" />
                    <rect x={t.x * W} y={t.y * H} width={t.w * W} height={t.h * H} fill="none" stroke={c} strokeWidth={2}
                      vectorEffect="non-scaling-stroke" strokeDasharray="8 5" data-region-id={n.id} />
                  </>
                )}
              </g>
            );
          })}
          {drag?.kind === 'box' && (() => {
            const b = clampBox({ x: drag.start.x, y: drag.start.y, w: drag.cur.x - drag.start.x, h: drag.cur.y - drag.start.y });
            return <rect x={b.x * W} y={b.y * H} width={b.w * W} height={b.h * H} fill="#2ee6c022" stroke="#2ee6c0" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeDasharray="5 4" />;
          })()}
          {drag?.kind === 'lasso' && <polyline points={drag.pts.map(P).join(' ')} fill="#2ee6c01c" stroke="#2ee6c0" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
          {drag?.kind === 'brush' && <polyline points={drag.pts.map(P).join(' ')} fill="none" stroke="#2ee6c0" strokeOpacity={0.45} strokeWidth={Math.max(2, brushSize * W)} strokeLinecap="round" strokeLinejoin="round" />}
        </svg>
        {/* Pins + handles in screen pixels (constant size at any zoom). */}
        {notes.map((n) => {
          const b = boxOf(n); const t = targetOf(n); const sel = n.id === selected;
          const pin = n.shape === 'box' ? { x: b.x, y: b.y } : pinAt(n);
          return (
            <React.Fragment key={n.id}>
              <span className={styles.pin} data-region-id={n.id} data-pin={n.n} data-kind={n.kind} data-selected={sel || undefined}
                style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%`, background: KIND_COLOUR[n.kind] }}
                title={`${n.n} · ${REGION_KIND_LABEL[n.kind]}${n.instruction ? ` — ${n.instruction}` : ''}`}>{n.n}</span>
              {sel && n.shape === 'box' && (
                <span className={styles.handle} data-handle="resize" data-handle-for={n.id} aria-label={`Resize region ${n.n}`}
                  style={{ left: `${(b.x + b.w) * 100}%`, top: `${(b.y + b.h) * 100}%` }} />
              )}
              {n.kind === 'move' && t && (
                <>
                  <span className={styles.targetTag} data-handle="tmove" data-handle-for={n.id} title="Drag: where it should go"
                    style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%`, borderColor: KIND_COLOUR.move }}>{n.n} → here</span>
                  <span className={styles.handle} data-handle="tresize" data-handle-for={n.id} aria-label={`Resize target of region ${n.n}`}
                    style={{ left: `${(t.x + t.w) * 100}%`, top: `${(t.y + t.h) * 100}%`, borderColor: KIND_COLOUR.move }} />
                </>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

// ── Region list ───────────────────────────────────────────────────────────────

const KIND_SHORT: Record<RegionKind, string> = { change: 'Change', keep: 'Keep exactly', move: 'Move / scale' };

function RegionCard({ nodeId, note, raw, selected, onSelect, focusInstr, compact }: { nodeId: string; note: RegionNote; raw: string; selected: boolean; onSelect(): void; focusInstr: boolean; compact?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (focusInstr && selected) ref.current?.focus(); }, [focusInstr, selected]);
  const shapeWord = note.shape === 'box' ? 'Box' : note.shape === 'lasso' ? 'Lasso' : 'Brush';
  return (
    <li className={styles.regionCard} data-region-card={note.n} data-selected={selected || undefined} data-kind={note.kind} onClick={onSelect}>
      <div className={styles.regionHead}>
        <span className={styles.pinStatic} style={{ background: KIND_COLOUR[note.kind] }} aria-hidden>{note.n}</span>
        <span className={styles.regionTitle}>Region {note.n} <span className={styles.muted}>· {shapeWord}</span></span>
        <button type="button" className={styles.iconBtn} aria-label={`Delete region ${note.n}`} title="Delete region"
          onClick={(e) => { e.stopPropagation(); removeRegion(nodeId, note.id); }}><Trash2 size={13} /></button>
      </div>
      <textarea ref={ref} className={`${wf.textarea} ${styles.instr}`} rows={2} data-region-instr={note.n}
        aria-label={`Instruction for region ${note.n}`}
        placeholder={note.kind === 'keep' ? 'Optional: what to protect (lettering, speech bubble…)' : note.kind === 'move' ? 'Optional: e.g. “Nia, 30 % smaller, to the left”' : 'What should change here? e.g. “make her cry”'}
        value={raw} onChange={(e) => updateRegion(nodeId, note.id, (l) => ({ ...l, prompt: e.target.value, updatedAt: Date.now() }))} />
      <div className={styles.seg} role="radiogroup" aria-label={`Kind of region ${note.n}`}>
        {KINDS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={note.kind === k} className={styles.segBtn} data-kind-btn={k}
            onClick={(e) => { e.stopPropagation(); updateRegion(nodeId, note.id, (l) => (l.region?.kind === k ? l : withRegionKind(l, k))); }}>
            {compact ? KIND_SHORT[k] : REGION_KIND_LABEL[k]}
          </button>
        ))}
      </div>
      {note.kind !== 'keep' && <RegionWho nodeId={nodeId} note={note} raw={raw} />}
      {note.kind !== 'keep' && (
        <div className={wf.sliderRow}>
          <span className={styles.sliderLabel}>Strength</span>
          <input type="range" className={wf.slider} min={0.1} max={1} step={0.05} value={note.strength} aria-label={`Strength of region ${note.n}`}
            onChange={(e) => { const s = Number(e.target.value); updateRegion(nodeId, note.id, (l) => ({ ...l, region: { ...l.region!, strength: s }, updatedAt: Date.now() })); }} />
          <span className={wf.sliderValue}>{Math.round(note.strength * 100)} %</span>
        </div>
      )}
      {note.kind === 'move' && <p className={styles.muted}>Drag the dashed “{note.n} → here” box on the picture to where it should end up; its corner sets the new size.</p>}
    </li>
  );
}

/**
 * W10 fix (lane reuse, Malik SHOULD): link a region to a Character on the canvas. The name leads the instruction
 * ("Nia: tears on both cheeks") — that is what Generate reads — and `region.character` keeps the link.
 */
export function linkRegionCharacter(prompt: string, name: string, known: readonly string[]): string {
  let rest = prompt;
  for (const k of known) {
    if (k && rest.toLowerCase().startsWith(`${k.toLowerCase()}:`)) { rest = rest.slice(k.length + 1).trimStart(); break; }
  }
  return name ? `${name}: ${rest}` : rest;
}

function RegionWho({ nodeId, note, raw }: { nodeId: string; note: RegionNote; raw: string }) {
  // A joined string keeps the selector's result stable between renders.
  const joined = usePipelineStore((st) => st.nodes.filter((n) => n.type === CHARACTER_TYPE).map((n) => characterName(n)).filter(Boolean).join('\u0001'));
  const names = joined ? [...new Set(joined.split('\u0001'))] : [];
  if (!names.length) return null;
  const current = names.find((n) => raw.toLowerCase().startsWith(`${n.toLowerCase()}:`)) ?? '';
  return (
    <label className={styles.regionWho} onClick={(e) => e.stopPropagation()}>
      <span className={styles.sliderLabel}>Who</span>
      <select className={wf.selectInput} value={current} aria-label={`Character for region ${note.n}`} data-region-who={note.n}
        onChange={(e) => {
          const name = e.target.value;
          updateRegion(nodeId, note.id, (l) => ({
            ...l, prompt: linkRegionCharacter(l.prompt ?? '', name, names),
            region: { ...l.region!, ...({ character: name || undefined } as object) },
            updatedAt: Date.now(),
          }));
        }}>
        <option value="">Nobody in particular</option>
        {names.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
  );
}

// ── Editor body (shared by the inspector and the large editor) ────────────────

function AnnotateEditor({ node, large, onExpand }: { node: PipelineNode; large?: boolean; onExpand?(): void }) {
  const front = frontOf(node);
  const notes = useMemo(() => regionNotes(front), [front]);
  const [tool, setTool] = useState<Tool>('box');
  const [brush, setBrush] = useState(0.04);
  const [selected, setSelected] = useState<string | null>(null);
  const [justMade, setJustMade] = useState(false);
  const defaultKind = (['change', 'keep', 'move'] as RegionKind[]).includes(node.params.defaultKind as RegionKind) ? node.params.defaultKind as RegionKind : 'change';
  const defaultStrength = typeof node.params.defaultStrength === 'number' ? node.params.defaultStrength : 1;
  useEffect(() => { if (selected && !notes.some((n) => n.id === selected)) setSelected(null); }, [notes, selected]);

  const create = useCallback((input: Omit<RegionInput, 'n'>) => {
    const l = addRegion(node.id, { ...input, kind: defaultKind, strength: defaultStrength });
    if (l) { setSelected(l.id); setJustMade(true); }
  }, [node.id, defaultKind, defaultStrength]);

  if (!front?.image) return null;
  const sel = notes.find((n) => n.id === selected);
  const tools: { id: Tool; label: string; key: string; icon: React.ReactNode }[] = [
    { id: 'select', label: 'Select / move', key: 'V', icon: <MousePointer2 size={14} /> },
    { id: 'box', label: 'Box', key: 'B', icon: <BoxSelect size={14} /> },
    { id: 'lasso', label: 'Lasso', key: 'L', icon: <Lasso size={14} /> },
    { id: 'brush', label: 'Brush', key: 'P', icon: <Brush size={14} /> },
  ];
  return (
    <div className={large ? styles.annLarge : styles.annInline} data-annotate-editor={large ? 'large' : 'inline'} tabIndex={-1}
      onKeyDown={(e) => {
        const tg = e.target as HTMLElement;
        if (tg.closest('textarea, input, select')) return;
        const k = e.key.toLowerCase();
        const t = tools.find((x) => x.key.toLowerCase() === k);
        if (t && !e.metaKey && !e.ctrlKey) { setTool(t.id); e.preventDefault(); e.stopPropagation(); }
        // Delete removes the selected REGION — and must never reach the workshop (it would delete the node).
        if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { removeRegion(node.id, selected); e.preventDefault(); e.stopPropagation(); }
        if (e.key === 'Escape' && selected && !large) { setSelected(null); e.stopPropagation(); }
      }}>
      <div className={styles.annTools} role="toolbar" aria-label="Region tools">
        {tools.map((t) => (
          <button key={t.id} type="button" className={styles.toolBtn} aria-pressed={tool === t.id} data-ann-tool={t.id}
            title={`${t.label} (${t.key})`} onClick={() => setTool(t.id)}>{t.icon}<span className={styles.toolLabel}>{t.label}</span></button>
        ))}
        {tool === 'brush' && (
          <label className={styles.inlineSlider} title="Brush width">
            <span className={styles.sliderLabel}>Width</span>
            <input type="range" min={0.01} max={0.15} step={0.005} value={brush} onChange={(e) => setBrush(Number(e.target.value))} aria-label="Brush width" />
          </label>
        )}
        {!large && onExpand && (
          <button type="button" className={`${styles.toolBtn} ${styles.pushRight}`} onClick={onExpand} data-ann-expand title="Open the large editor">
            <Maximize2 size={14} /><span className={styles.toolLabel}>Large</span>
          </button>
        )}
      </div>
      <p className={styles.toolHint} aria-live="polite">
        {tool === 'select' ? 'Click a region to select it (the smallest under the pointer); click again to reach the one beneath. Drag a box to move it, its corner to resize.'
          : tool === 'box' ? 'Drag on the picture to mark a box region.'
          : tool === 'lasso' ? 'Draw around the area; it closes by itself.'
          : sel?.shape === 'brush' ? `Painting adds to region ${sel.n}. Pick another tool or click “New region” to start one.`
          : 'Paint over the area to mark it.'}
        {tool === 'brush' && sel?.shape === 'brush' && (
          <button type="button" className={styles.linkBtn} onClick={() => setSelected(null)}><Plus size={11} aria-hidden /> New region</button>
        )}
      </p>
      <div className={styles.annMain}>
        <RegionSurface image={front.image} notes={notes} selected={selected} tool={tool} brushSize={brush} large={large}
          onSelect={(id) => { setSelected(id); setJustMade(false); }}
          onCreate={create}
          onBrushInto={(id, stroke) => updateRegion(node.id, id, (l) => appendBrush(l, stroke))}
          onBox={(id, which, box) => updateRegion(node.id, id, (l) => (which === 'box'
            ? { ...l, ...box, updatedAt: Date.now() }
            : { ...l, region: { ...l.region!, target: box }, updatedAt: Date.now() }))} />
        <div className={styles.annSide}>
          <div className={styles.listHead}>
            <span data-region-summary>{regionSummary(front)}</span>
          </div>
          {notes.length === 0 ? (
            <p className={styles.muted}>Mark an area on the picture with Box, Lasso or Brush. Each region gets a number, an instruction and a kind.</p>
          ) : (
            <ol className={styles.regionList}>
              {notes.map((n) => (
                <RegionCard key={n.id} nodeId={node.id} note={n} raw={front.layers?.find((l) => l.id === n.id)?.prompt ?? ''} selected={n.id === selected} focusInstr={justMade} compact={!large}
                  onSelect={() => { setSelected(n.id); setJustMade(false); }} />
              ))}
            </ol>
          )}
          <p className={styles.muted}>Notes travel to Generate as words and masks — they are never painted into the picture.</p>
        </div>
      </div>
    </div>
  );
}

function LargeAnnotate({ node, onClose: onCloseProp }: { node: PipelineNode; onClose(): void }) {
  const root = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onCloseProp); closeRef.current = onCloseProp;
  const onClose = useCallback(() => closeRef.current(), []);
  useEffect(() => {
    // Window CAPTURE: works when focus fell back to <body>, and the workshop's window shortcuts never see a key.
    const onKey = (e: KeyboardEvent) => {
      const el = root.current; if (!el) return;
      const t = e.target as HTMLElement | null;
      const inside = !!t && el.contains(t);
      const typing = inside && !!t!.closest?.('textarea, input, select');
      if (e.key === 'Escape' && !typing) { e.preventDefault(); e.stopPropagation(); onClose(); return; }
      if (typing) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault(); e.stopPropagation();
        if (e.shiftKey) usePipelineStore.getState().redo(); else usePipelineStore.getState().undo();
        return;
      }
      // Focus on <body>: hand the key to the editor (tool keys, Delete) and keep it from the workshop.
      if (!inside) { e.stopPropagation(); el.querySelector<HTMLElement>('[data-annotate-editor]')?.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true })); }
    };
    // Keys inside the editor reach React (portal listeners on <body>), then stop at <document> before the workshop's
    // window listeners (Delete would remove the node, ⌘Z would undo the canvas).
    const fence = (e: KeyboardEvent) => { if (root.current && e.target instanceof Node && root.current.contains(e.target)) e.stopPropagation(); };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('keydown', fence);
    requestAnimationFrame(() => root.current?.focus());
    return () => { window.removeEventListener('keydown', onKey, true); document.removeEventListener('keydown', fence); };
  }, [onClose]);
  return createPortal(
    <div className={styles.modalScrim} data-canvas-overlay>
      <div ref={root} className={styles.modal} role="dialog" aria-modal="true" aria-label={`Annotate · ${node.title}`} tabIndex={-1} data-annotate-modal>
        <header className={styles.modalHead}>
          <h2 className={styles.modalTitle}>{!node.title || node.title === 'Annotate' ? 'Annotate' : `Annotate · ${node.title}`}</h2>
          <span className={styles.muted}>Changes save as you go · ⌘Z undoes</span>
          <button type="button" className={`${wf.tbtn} ${styles.accept}`} onClick={onClose} data-annotate-done><Check size={14} aria-hidden /> Done</button>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close"><X size={16} /></button>
        </header>
        <AnnotateEditor node={node} large />
      </div>
    </div>,
    document.body,
  );
}

export function AnnotatePanel({ node }: NodePanelProps) {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const live = nodes.find((n) => n.id === node.id) ?? node;
  const src = annotateSource(live, nodes, edges);
  const front = frontOf(live);
  const [large, setLarge] = useState(false);

  // First wire: the version is created with the wired picture (no regions yet). Later picture changes ask first.
  useEffect(() => { if (src && !front) adoptWiredPicture(node.id); }, [src?.image, !!front, node.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const changed = src && front?.image && front.image !== src.image;
  const regions = regionNotes(front).length;
  return (
    <div className={styles.panel} data-w10-panel="annotate">
      <p className={styles.help}>{ANNOTATE_HELP}</p>
      {!src && !front?.image && (
        <p className={`${styles.empty}`} data-annotate-empty>Wire a picture into <b>Picture</b> on the card, then mark numbered regions here.</p>
      )}
      {!src && front?.image && <p className={`${styles.muted} ${styles.warn}`}>No picture wired any more — these regions stay on the last picture.</p>}
      {changed && (
        <div className={styles.banner} data-annotate-changed>
          <span>The wired picture changed.</span>
          <button type="button" className={wf.tbtn} onClick={() => adoptWiredPicture(node.id)}><RefreshCw size={12} aria-hidden /> Use the new picture{regions ? ` (keeps ${regions} region${regions === 1 ? '' : 's'})` : ''}</button>
        </div>
      )}
      {front?.image && <AnnotateEditor node={live} onExpand={() => setLarge(true)} />}
      {large && front?.image && <LargeAnnotate node={live} onClose={() => setLarge(false)} />}
    </div>
  );
}

/**
 * Card face: the WHOLE picture (contain, never cropped) with every region outlined in picture coordinates, its
 * numbered pin, and the list in one line. Covers the card's default preview (which crops and draws mask layers in
 * box coordinates), so the pins always line up with the regions.
 */
export function AnnotateCard({ node, active }: { node: PipelineNode; active?: NodeVariant }) {
  const notes = useMemo(() => regionNotes(active), [active]);
  const ref = useRef<HTMLDivElement>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [box, setBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
    // W10 fix (lane reuse): re-attach when the picture arrives — a card mounted before its first version had no
    // element to measure, so the face never got a size (no outlines, no pins).
  }, [!!active?.image]); // eslint-disable-line react-hooks/exhaustive-deps
  // W10 fix (lane reuse): a portrait panel on a default-sized card makes the card taller once (a user size wins).
  const portrait = !!nat && nat.h > nat.w * 1.2;
  useEffect(() => {
    if (portrait && node.height === undefined && node.inLane === false && active?.image) {
      usePipelineStore.getState().setNodeRect(node.id, { height: ANNOTATE_PORTRAIT_CARD_H });
    }
  }, [portrait, node.id, node.height, node.inLane, active?.image]);
  if (!active?.image) return null;
  const layout = nat && box.w ? annotateFaceLayout(box, nat, notes.length) : null;
  const rect = layout && layout.art.w ? layout.art : null;
  const side = layout?.side ?? null;
  const lineOf = (n: RegionNote) => `${n.kind === 'keep' ? 'keep' : n.kind === 'move' ? 'move' : ''}${n.instruction ? ` ${n.instruction}` : ''}`.replace(/\s+/g, ' ').trim();
  const line = notes.map((n) => `${n.n} ${lineOf(n)}`.trim()).join(' · ');
  return (
    <div ref={ref} className={styles.annFace} data-annotate-card data-face-layout={side ? 'side' : 'stack'} aria-hidden>
      <img src={active.image} alt="" draggable={false} className={styles.annFaceImg}
        style={rect ? { left: rect.x, top: rect.y, width: rect.w, height: rect.h, right: 'auto', bottom: 'auto' } : undefined}
        onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth || 1, h: e.currentTarget.naturalHeight || 1 })} />
      {side && (
        <ol className={styles.annFaceList} style={{ left: side.x, top: side.y, width: side.w, height: side.h }} data-face-list>
          {notes.map((n) => (
            <li key={n.id}><span className={styles.cardPinStatic} style={{ background: KIND_COLOUR[n.kind] }}>{n.n}</span><span>{lineOf(n) || REGION_KIND_LABEL[n.kind]}</span></li>
          ))}
        </ol>
      )}
      {rect && (
        <div className={styles.annFaceArt} style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={styles.annFaceSvg}>
            {notes.map((n) => {
              const c = KIND_COLOUR[n.kind];
              const dash = n.kind === 'keep' ? '3 2' : undefined;
              if (n.shape === 'lasso' && n.points) return <polygon key={n.id} points={n.points.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')} fill={`${c}33`} stroke={c} strokeWidth={1.4} vectorEffect="non-scaling-stroke" strokeDasharray={dash} />;
              if (n.shape === 'brush' && n.strokes) return <g key={n.id}>{n.strokes.map((st, i) => <polyline key={i} points={st.points.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')} fill="none" stroke={c} strokeOpacity={0.5} strokeWidth={Math.max(1, st.size * 100)} strokeLinecap="round" strokeLinejoin="round" />)}</g>;
              return <rect key={n.id} x={n.box.x * 100} y={n.box.y * 100} width={n.box.w * 100} height={n.box.h * 100} fill={`${c}2a`} stroke={c} strokeWidth={1.4} vectorEffect="non-scaling-stroke" strokeDasharray={dash} />;
            })}
            {notes.filter((n) => n.kind === 'move' && n.target).map((n) => (
              <rect key={`t-${n.id}`} x={n.target!.x * 100} y={n.target!.y * 100} width={n.target!.w * 100} height={n.target!.h * 100} fill="none" stroke={KIND_COLOUR.move} strokeWidth={1.2} vectorEffect="non-scaling-stroke" strokeDasharray="4 3" />
            ))}
          </svg>
          {notes.map((n) => {
            const p = pinAt(n);
            return <span key={n.id} className={styles.cardPin} data-card-pin={n.n} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, background: KIND_COLOUR[n.kind] }}>{n.n}</span>;
          })}
        </div>
      )}
      {notes.length > 0 && !side && <span className={styles.cardStrip} title={line}>{line}</span>}
    </div>
  );
}

registerNodePanel('annotate', { Panel: AnnotatePanel, replaceForm: true, ownsRun: true, Card: AnnotateCard });


