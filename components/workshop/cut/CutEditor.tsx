// ─────────────────────────────────────────────────────────────────────────────
// R19 lane CUT-UI — the Cut editor = the panel's LARGE VIEW (CUT-DESIGN §3; SPEC P6 "editor only in the panel's large
// view"). Never on the card face: at canvas zoom a press on the card must stay "select / move the card".
//
//   rail     Select V · Line \ · Grid G · Shape M (double-click: rectangle | ellipse) · Freehand L · Snap toggle
//   stage    the picture (contain) + the cuts (CutOverlay) + numbered piece pins + handles + snap glow
//   side     the Cuts list (numeric entry, % | px, keep / remove, delete) + pieces strip ("skip this piece")
// Keys (window CAPTURE while open — the workshop never sees them): V \ G M L tools · X keep ↔ remove · Delete /
// Backspace remove the cut · arrows 1 px, ⇧ 10 px · Tab / ⇧Tab next / previous cut · Enter closes a freehand / applies
// the grid · Esc drops the drawing → the tool → the selection → closes · ⌘Z / ⇧⌘Z = the workshop undo (labelled steps).
// Modifiers while dragging: Shift = 0/45/90° lines, square / circle, constrained move; ⌥ = shape from its centre;
// ⌘ = no snap. Each finished gesture = ONE store write + ONE labelled undo step ("Added a line on Cut").
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, ChevronRight, Circle, Grid3x3, Lasso, Magnet, MousePointer2, Redo2, Slash, Square, Undo2, X } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import type { CutMark, CutShape, Pt, Size } from '@/lib/cut/types';
import { cutFacts, cutPlan, piecesOf, specFromParams, isShape } from '@/lib/cut/plan';
import { linePx } from '@/lib/cut/geometry';
import { usePipelineStore } from '@/stores/pipelineStore';
import {
  CUT_TOOLS, SNAP_PX, borderToBorder, boxFromDrag, boxOfPts, closesAt, closesOnRelease, constrainAngle, cycleSelection, dragHandle,
  edgeBandAt, edgeLineAxis, escapeStep, fieldUndo, freehandPts, levelPlumb, gestureLabel, makeFreehand, makeGrid, makeLine, makeShape, markName, moveMark, nudge, pickMark, shapeBox,
  snapBoxShift, snapPoint, snapTargets, thinPts, toolForKey, tooSmall, type CutTool, type Handle, type SnapTargets,
} from './editorRules';
import { cardWord, commitCuts, liveMarks } from './cutCommit';
import { CutOverlay } from './CutOverlay';
import { CutList, type CutUnit } from './CutList';
import type { CutSource } from './cutSources';
import styles from './Cut.module.css';

type Draft =
  | { kind: 'line'; a: Pt; b: Pt; band?: 'h' | 'v'; edge?: 'lr' | 'tb' | 'corner' }
  | { kind: 'shape'; start: Pt; cur: Pt; shift: boolean; alt: boolean }
  | { kind: 'free'; pts: Pt[]; pressing: boolean; fluid: boolean; downAt: Pt; hover?: Pt; fresh: boolean }
  | { kind: 'move'; ids: string[]; start: Pt; dx: number; dy: number; moved: boolean }
  | { kind: 'handle'; id: string; h: Handle; p: Pt; shift: boolean; level: boolean };

type Glow = { x?: number; y?: number; pt?: Pt } | null;

// Remembered for the session (a preference, not a card setting): snap on by default (CUT-DESIGN §3).
let SNAP_ON = true;
let SHAPE_KIND: 'rect' | 'ellipse' = 'rect';

const EDGE_BAND = 12; // screen px: a line drag starting this close to a border = straight across the way it is dragged (ADV-08)

const TOOL_ICON: Record<CutTool, React.ReactNode> = {
  select: <MousePointer2 size={16} aria-hidden />, line: <Slash size={16} aria-hidden />, grid: <Grid3x3 size={16} aria-hidden />,
  shape: <Square size={16} aria-hidden />, freehand: <Lasso size={16} aria-hidden />,
};

export interface CutEditorProps {
  node: PipelineNode;
  sources: CutSource[];
  index: number;
  onIndex(i: number): void;
  onClose(): void;
}

export function CutEditor({ node, sources, index, onIndex, onClose }: CutEditorProps) {
  const root = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const live = usePipelineStore((st) => st.nodes.find((n) => n.id === node.id)) ?? node;
  const undoLabel = usePipelineStore((st) => st.undoLabel);
  const undoDepth = usePipelineStore((st) => st.undoDepth);
  const redoDepth = usePipelineStore((st) => st.redoDepth);
  const redoLabel = usePipelineStore((st) => st.redoLabel);
  const spec = useMemo(() => specFromParams(live.params), [live.params]);
  const marks = spec.marks;
  const src = sources[Math.min(index, Math.max(0, sources.length - 1))];
  const size: Size | null = src && src.w && src.h ? { w: src.w, h: src.h } : null;
  const card = cardWord(node.id);

  const [tool, setToolState] = useState<CutTool>('select');
  const [shapeKind, setShapeKindState] = useState<'rect' | 'ellipse'>(SHAPE_KIND);
  const [shapeMenu, setShapeMenu] = useState(false);
  const [snap, setSnapState] = useState(SNAP_ON);
  const [selected, setSelected] = useState<string[]>([]);
  const [draft, setDraftState] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  const setDraft = (d: Draft | null) => { draftRef.current = d; setDraftState(d); };
  const [glow, setGlow] = useState<Glow>(null);
  const [grid, setGrid] = useState({ rows: 2, cols: 2 });
  const [unit, setUnit] = useState<CutUnit>('%');
  const [box, setBox] = useState({ w: 800, h: 600 });
  const [toast, setToast] = useState<string | null>(null);

  const setTool = useCallback((t: CutTool) => { setToolState(t); setShapeMenu(false); if (draftRef.current?.kind === 'free') setDraft(null); }, []);
  const setShapeKind = (k: 'rect' | 'ellipse') => { SHAPE_KIND = k; setShapeKindState(k); };
  const setSnap = (v: boolean) => { SNAP_ON = v; setSnapState(v); };

  useEffect(() => { setSelected((s) => s.filter((id) => marks.some((m) => m.id === id))); }, [marks]);

  // Stage size: contain the picture in the free area.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => setBox({ w: Math.max(200, el.clientWidth - 28), h: Math.max(160, el.clientHeight - 28) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const k = size ? Math.min(box.w / size.w, box.h / size.h) : 1;
  const stageW = size ? Math.round(size.w * k) : 0;
  const stageH = size ? Math.round(size.h * k) : 0;

  // Pieces of the picture on the stage (all of them, skipped ones drawn struck through).
  const allPieces = useMemo(() => (size ? piecesOf({ ...spec, skip: [] }, size).pieces : []), [spec, size]);
  const plan = useMemo(() => cutPlan(spec, sources.filter((s) => s.w && s.h).map((s) => ({ w: s.w, h: s.h }))), [spec, sources]);

  // ── pointer → picture px ──
  const pt = (e: { clientX: number; clientY: number }): Pt => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
  };
  const tol = SNAP_PX / k;
  const targetsRef = useRef<SnapTargets | null>(null);
  const snapIt = (p: Pt, e: { metaKey: boolean }, skip: string[] = []): Pt => {
    if (!snap || e.metaKey || !size) { setGlow(null); return p; }
    if (!targetsRef.current) targetsRef.current = snapTargets(marks, size, skip);
    const h = snapPoint(p, targetsRef.current, tol);
    setGlow(h.x !== undefined || h.y !== undefined || h.pt ? { x: h.x, y: h.y, pt: h.pt } : null);
    return h.p;
  };

  const flash = (t: string) => { setToast(t); window.setTimeout(() => setToast((x) => (x === t ? null : x)), 1600); };

  const add = (m: CutMark | null, what: string) => {
    if (!m) return;
    commitCuts(node.id, [...liveMarks(node.id), m], gestureLabel('add', what, card));
    setSelected([m.id]);
  };

  const finishFreehand = (pts: Pt[]) => {
    if (!size) return;
    const f = makeFreehand(pts, size, true);
    setDraft(null);
    if (f) add(f, 'freehand'); else flash('A freehand needs at least 3 points.');
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || !size) return;
    e.preventDefault(); e.stopPropagation();
    try { stageRef.current?.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    root.current?.focus({ preventScroll: true });
    targetsRef.current = null;
    const raw = pt(e);
    const handle = (e.target as HTMLElement).closest<HTMLElement>('[data-cut-handle]');
    if (handle) {
      setDraft({ kind: 'handle', id: handle.dataset.cutHandleFor!, h: handle.dataset.cutHandle as Handle, p: raw, shift: e.shiftKey, level: snap && !e.metaKey });
      return;
    }
    if (tool === 'select') {
      const id = pickMark(marks, raw, size, Math.max(4, 6 / k));
      if (!id) { if (!e.shiftKey) setSelected([]); return; }
      const next = e.shiftKey ? (selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]) : selected.includes(id) ? selected : [id];
      setSelected(next);
      if (next.includes(id)) setDraft({ kind: 'move', ids: next, start: raw, dx: 0, dy: 0, moved: false });
      return;
    }
    if (tool === 'line') {
      const sx = raw.x * k; const sy = raw.y * k;
      const edge = edgeBandAt(sx, sy, stageW, stageH, EDGE_BAND) ?? undefined;
      const band = edge === 'lr' ? 'h' : edge === 'tb' ? 'v' : undefined;
      const a = snapIt(raw, e);
      setDraft({ kind: 'line', a, b: a, band, edge });
      return;
    }
    if (tool === 'shape') {
      const s0 = snapIt(raw, e);
      setDraft({ kind: 'shape', start: s0, cur: s0, shift: e.shiftKey, alt: e.altKey });
      return;
    }
    if (tool === 'freehand') {
      const d = draftRef.current;
      if (d?.kind === 'free') {
        if (closesAt(d.pts, raw, 12 / k)) { finishFreehand(d.pts); return; }
        const p = snapIt(raw, e);
        setDraft({ ...d, pts: [...d.pts, p], pressing: true, fluid: false, downAt: raw, fresh: false });
      } else {
        const p = snapIt(raw, e);
        setDraft({ kind: 'free', pts: [p], pressing: true, fluid: false, downAt: raw, fresh: true });
      }
    }
  };

  const onMove = (e: React.PointerEvent) => {
    const d = draftRef.current;
    if (!size) return;
    const raw = pt(e);
    if (!d) return;
    if (d.kind === 'line') {
      let b: Pt;
      // ADV-08: a corner start goes the way the drag goes (decided once it has moved 4 screen px).
      const band = d.edge === 'corner' ? (Math.hypot(raw.x - d.a.x, raw.y - d.a.y) * k >= 4 ? edgeLineAxis(d.a, raw, 'corner') ?? undefined : undefined) : d.band;
      if (band === 'h') b = { x: raw.x, y: snapIt({ x: d.a.x, y: raw.y }, e).y };
      else if (band === 'v') b = { x: snapIt({ x: raw.x, y: d.a.y }, e).x, y: raw.y };
      else if (e.shiftKey) b = constrainAngle(d.a, raw);
      else {
        b = snapIt(raw, e);
        // ADV-07: within 1° of level / plumb = exactly level / plumb (snap on, ⌘ skips it); the glow shows it.
        if (snap && !e.metaKey) {
          const lp = levelPlumb(d.a, b);
          b = lp.b;
          if (lp.lock) setGlow(lp.lock === 'h' ? { y: d.a.y } : { x: d.a.x });
        }
      }
      setDraft({ ...d, b, band });
    } else if (d.kind === 'shape') {
      setDraft({ ...d, cur: snapIt(raw, e), shift: e.shiftKey, alt: e.altKey });
    } else if (d.kind === 'free') {
      if (d.pressing) {
        const far = Math.hypot(raw.x - d.downAt.x, raw.y - d.downAt.y) * k > 3;
        if (far || d.fluid) setDraft({ ...d, fluid: true, pts: thinPts([...d.pts, raw], 2 / k), hover: raw });
      } else setDraft({ ...d, hover: raw });
    } else if (d.kind === 'move') {
      let dx = raw.x - d.start.x; let dy = raw.y - d.start.y;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const moving = marks.filter((m) => d.ids.includes(m.id) && m.kind !== 'grid');
      if (snap && !e.metaKey && moving.length === 1 && isShape(moving[0])) {
        if (!targetsRef.current) targetsRef.current = snapTargets(marks, size, d.ids);
        const m0 = moving[0] as CutShape;
        const b0 = m0.kind === 'freehand' ? boxOfPts(freehandPts(m0, size)) : shapeBox(m0, size);
        const s = snapBoxShift({ ...b0, x: b0.x + dx, y: b0.y + dy }, targetsRef.current, tol);
        dx += s.dx; dy += s.dy;
        setGlow(s.x !== undefined || s.y !== undefined ? { x: s.x, y: s.y } : null);
      }
      const moved = d.moved || Math.hypot(dx, dy) * k >= 2;
      setDraft({ ...d, dx, dy, moved });
    } else if (d.kind === 'handle') {
      setDraft({ ...d, p: snapIt(raw, e, [d.id]), shift: e.shiftKey, level: snap && !e.metaKey });
    }
  };

  const onUp = () => {
    const d = draftRef.current;
    setGlow(null);
    targetsRef.current = null;
    if (!d || !size) { setDraft(null); return; }
    if (d.kind === 'free') {
      // ADV-11: one fluid drag closes on release (lasso habit); after click corners it closes when it ends on the start dot.
      const nearStart = closesAt(d.pts, d.pts[d.pts.length - 1], 12 / k);
      const bx = boxOfPts(d.pts);
      const big = bx.w * k >= 8 && bx.h * k >= 8;
      if (closesOnRelease({ fluid: d.fluid, points: d.pts.length, startedFresh: d.fresh && big, nearStart })) {
        finishFreehand(nearStart && d.pts.length > 3 ? d.pts.slice(0, -1) : d.pts);
        return;
      }
      setDraft({ ...d, pressing: false, fluid: false });
      return;
    }
    setDraft(null);
    if (d.kind === 'line') {
      let a = d.a; let b = d.b;
      if (d.band === 'h') { a = { x: 0, y: d.b.y }; b = { x: size.w, y: d.b.y }; }
      else if (d.band === 'v') { a = { x: d.b.x, y: 0 }; b = { x: d.b.x, y: size.h }; }
      else if (Math.hypot(b.x - a.x, b.y - a.y) * k < 4) { flash('Drag across the picture to draw a line.'); return; }
      add(makeLine(a, b, size), 'line');
    } else if (d.kind === 'shape') {
      const bx = boxFromDrag(d.start, d.cur, { shift: d.shift, alt: d.alt }, size);
      if (tooSmall(bx, k)) { flash(`Drag on the picture to draw ${shapeKind === 'rect' ? 'a rectangle' : 'an ellipse'}.`); return; }
      add(makeShape(shapeKind, bx, size, true), shapeKind === 'rect' ? 'rectangle' : 'ellipse');
    } else if (d.kind === 'move') {
      if (!d.moved) return;
      const cur = liveMarks(node.id);
      const moving = cur.filter((m) => d.ids.includes(m.id) && m.kind !== 'grid');
      if (!moving.length) { flash('A grid is a count — change rows × columns in the list.'); return; }
      const next = cur.map((m) => (d.ids.includes(m.id) ? moveMark(m, d.dx, d.dy, size) : m));
      commitCuts(node.id, next, gestureLabel('move', markName(moving[0], cur), card, moving.length));
    } else if (d.kind === 'handle') {
      const cur = liveMarks(node.id);
      const m = cur.find((x) => x.id === d.id);
      if (!m) return;
      const nm = dragHandle(m, d.h, d.p, size, d.shift, d.level);
      commitCuts(node.id, cur.map((x) => (x.id === m.id ? nm : x)), gestureLabel(m.kind === 'line' ? 'angle' : 'resize', markName(m, cur), card));
    }
  };

  // Q8 / ADV-02: mouse Undo / Redo beside the tools = the workshop history (same labelled steps as ⌘Z / ⇧⌘Z).
  const undoStep = () => {
    if (draftRef.current?.kind === 'free') { setDraft(null); return; } // an open outline is dropped first (nothing saved yet)
    if (usePipelineStore.getState().undoDepth > 0) usePipelineStore.getState().undo();
  };
  const redoStep = () => { if (usePipelineStore.getState().redoDepth > 0) usePipelineStore.getState().redo(); };

  // ⌘Z in the grid's rows / columns fields: field text only (they apply on Add grid) — never the browser's text history.
  const gridFieldKeys = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); applyGrid(); return; }
    const r = fieldUndo({ z: e.key.toLowerCase() === 'z', shift: e.shiftKey, mod: e.metaKey || e.ctrlKey }, '', '', null);
    if (r.act !== 'none') { e.preventDefault(); e.stopPropagation(); }
  };

  const applyGrid = () => {
    add(makeGrid(grid.rows, grid.cols), `${grid.rows} × ${grid.cols} grid`);
    setTool('select');
  };

  // Marks as drawn right now (a move / handle drag previews without writing).
  const shown = useMemo<CutMark[]>(() => {
    const d = draft;
    if (!size || !d) return marks;
    if (d.kind === 'move' && d.moved) return marks.map((m) => (d.ids.includes(m.id) ? moveMark(m, d.dx, d.dy, size) : m));
    if (d.kind === 'handle') return marks.map((m) => (m.id === d.id ? dragHandle(m, d.h, d.p, size, d.shift, d.level) : m));
    return marks;
  }, [marks, draft, size]);

  // ── keys (window CAPTURE: the workshop's Delete / ⌘Z / tool keys never see them) ──
  const stateRef = useRef({ tool, selected, marks, size, shapeKind });
  stateRef.current = { tool, selected, marks, size, shapeKind };
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const applyGridRef = useRef(applyGrid); applyGridRef.current = applyGrid;
  const finishRef = useRef(finishFreehand); finishRef.current = finishFreehand;
  const undoRef = useRef(undoStep); undoRef.current = undoStep;
  const redoRef = useRef(redoStep); redoRef.current = redoStep;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = root.current; if (!el) return;
      const t = e.target as HTMLElement | null;
      const inside = !!t && el.contains(t);
      const typing = inside && !!t!.closest?.('input, textarea, select');
      const { tool: tl, selected: sel, marks: ms, size: sz } = stateRef.current;
      const d = draftRef.current;
      const stop = () => { e.preventDefault(); e.stopPropagation(); };
      if (e.key === 'Escape') {
        if (typing) { (t as HTMLElement).blur(); stop(); return; }
        stop();
        const step = escapeStep({ drawing: !!d && d.kind === 'free', tool: tl, selected: sel.length });
        if (step === 'drawing') setDraft(null);
        else if (step === 'tool') setTool('select');
        else if (step === 'selection') setSelected([]);
        else closeRef.current();
        return;
      }
      // Typing in a field: let it reach the field (React, native text undo); the document fence keeps it from the workshop.
      if (typing) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        stop();
        if (e.shiftKey) redoRef.current(); else undoRef.current();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) { if (!inside) e.stopPropagation(); return; }
      const toolKey = toolForKey(e.key);
      if (toolKey) {
        stop();
        if (toolKey === 'shape' && tl === 'shape') setShapeMenu((v) => !v); // M again = the shape menu
        else setTool(toolKey);
        return;
      }
      if (e.key === 'Enter') {
        if (d?.kind === 'free') { stop(); finishRef.current(d.pts); return; }
        if (tl === 'grid') { stop(); applyGridRef.current(); return; }
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel.length) {
        stop();
        const gone = ms.filter((m) => sel.includes(m.id));
        commitCuts(node.id, liveMarks(node.id).filter((m) => !sel.includes(m.id)), gestureLabel('delete', gone[0] ? markName(gone[0], ms) : 'cut', cardWord(node.id), gone.length));
        setSelected([]);
        return;
      }
      if ((e.key === 'x' || e.key === 'X') && sel.length) {
        const shapes = ms.filter((m): m is CutShape => sel.includes(m.id) && isShape(m));
        if (shapes.length) {
          stop();
          const first = shapes[0];
          const keep = !first.keep;
          commitCuts(node.id, liveMarks(node.id).map((m) => (shapes.some((s) => s.id === m.id) ? { ...(m as CutShape), keep } : m)),
            gestureLabel(keep ? 'keep' : 'remove', markName(first, ms), cardWord(node.id)));
        }
        return;
      }
      const n = nudge(e.key, e.shiftKey);
      if (n && sel.length && sz) {
        stop();
        const cur = liveMarks(node.id);
        const moving = cur.filter((m) => sel.includes(m.id) && m.kind !== 'grid');
        if (moving.length) commitCuts(node.id, cur.map((m) => (sel.includes(m.id) ? moveMark(m, n.dx, n.dy, sz) : m)), gestureLabel('move', markName(moving[0], cur), cardWord(node.id), moving.length));
        return;
      }
      if (e.key === 'Tab' && (!inside || t === el || t?.closest('[data-cut-stage]'))) {
        stop();
        const next = cycleSelection(ms, sel[sel.length - 1] ?? null, e.shiftKey);
        setSelected(next ? [next] : []);
        if (tl !== 'select') setTool('select');
        return;
      }
      // Any other key while the editor is open: keep it from the workshop (focus on <body> after a click outside).
      if (!inside) e.stopPropagation();
    };
    const fence = (e: KeyboardEvent) => { if (root.current && e.target instanceof Node && root.current.contains(e.target)) e.stopPropagation(); };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('keydown', fence);
    window.setTimeout(() => root.current?.focus({ preventScroll: true }), 0);
    return () => { window.removeEventListener('keydown', onKey, true); document.removeEventListener('keydown', fence); };
  }, [node.id, setTool]);

  // ── drawing in progress ──
  const draftSvg = (() => {
    const d = draft;
    if (!d || !size) return null;
    if (d.kind === 'line') {
      const a = d.band === 'h' ? { x: 0, y: d.b.y } : d.band === 'v' ? { x: d.b.x, y: 0 } : d.a;
      const b = d.band === 'h' ? { x: size.w, y: d.b.y } : d.band === 'v' ? { x: d.b.x, y: size.h } : d.b;
      const e = Math.hypot(b.x - a.x, b.y - a.y) > 0.5 ? borderToBorder(a, b, size) : null;
      return e ? <line x1={e[0].x} y1={e[0].y} x2={e[1].x} y2={e[1].y} stroke="#00d4aa" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" data-cut-draft="line" /> : null;
    }
    if (d.kind === 'shape') {
      const bx = boxFromDrag(d.start, d.cur, { shift: d.shift, alt: d.alt }, size);
      return shapeKind === 'rect'
        ? <rect x={bx.x} y={bx.y} width={bx.w} height={bx.h} fill="rgba(0,212,170,0.12)" stroke="#00d4aa" strokeWidth={2} vectorEffect="non-scaling-stroke" data-cut-draft="rect" />
        : <ellipse cx={bx.x + bx.w / 2} cy={bx.y + bx.h / 2} rx={bx.w / 2} ry={bx.h / 2} fill="rgba(0,212,170,0.12)" stroke="#00d4aa" strokeWidth={2} vectorEffect="non-scaling-stroke" data-cut-draft="ellipse" />;
    }
    if (d.kind === 'free') {
      const pts = d.hover && !d.pressing ? [...d.pts, d.hover] : d.pts;
      return <polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="rgba(0,212,170,0.08)" stroke="#00d4aa" strokeWidth={2} vectorEffect="non-scaling-stroke" data-cut-draft="freehand" />;
    }
    return null;
  })();

  const glowSvg = glow && size ? (
    <g data-cut-snap-glow>
      {glow.x !== undefined && <line x1={glow.x} y1={0} x2={glow.x} y2={size.h} stroke="#ff4fd8" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
      {glow.y !== undefined && <line x1={0} y1={glow.y} x2={size.w} y2={glow.y} stroke="#ff4fd8" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
      {glow.pt && <circle cx={glow.pt.x} cy={glow.pt.y} r={6 / k} fill="none" stroke="#ff4fd8" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
    </g>
  ) : null;

  // Handles of the single selected mark (HTML, 24 px targets).
  const handles = (() => {
    if (!size || selected.length !== 1 || tool !== 'select') return null;
    const m = shown.find((x) => x.id === selected[0]);
    if (!m || m.kind === 'grid') return null;
    const at = (p: Pt) => ({ left: p.x * k, top: p.y * k });
    if (m.kind === 'line') {
      const seg = linePx(m, size);
      if (!seg) return null;
      return (['a', 'b'] as const).map((h, i) => (
        <span key={h} className={`${styles.handle} ${styles.handleEnd}`} style={at(seg[i])} data-cut-handle={h} data-cut-handle-for={m.id} title="Drag to turn the line (Shift = 0 / 45 / 90°)" />
      ));
    }
    const b = m.kind === 'freehand' ? boxOfPts(freehandPts(m, size)) : shapeBox(m, size);
    const corners: [Handle, Pt][] = [['nw', { x: b.x, y: b.y }], ['ne', { x: b.x + b.w, y: b.y }], ['sw', { x: b.x, y: b.y + b.h }], ['se', { x: b.x + b.w, y: b.y + b.h }]];
    return corners.map(([h, p]) => (
      <span key={h} className={styles.handle} style={at(p)} data-cut-handle={h} data-cut-handle-for={m.id} title="Drag to resize (Shift keeps the shape)" />
    ));
  })();

  const helpFor = CUT_TOOLS.find((t) => t.id === tool)!;
  const freeDraft = draft?.kind === 'free' ? draft : null;
  const freeDraftOpen = !!freeDraft;
  const title = !node.title || node.title === 'Cut' ? 'Cut' : `Cut · ${node.title}`;

  return createPortal(
    <div className={styles.scrim} data-canvas-overlay onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={root} className={styles.modal} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} data-cut-editor>
        <header className={styles.head}>
          <h2 className={styles.title}>{title}</h2>
          <span className={styles.headNote} aria-live="polite" data-cut-undo-label>
            {toast ?? (undoLabel ? `Last step: ${undoLabel}` : 'Changes save as you go · Undo (⌘Z) on the left')}
          </span>
          {sources.length > 1 && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} data-cut-source-picker>
              <button type="button" className={styles.iconBtn} aria-label="Previous picture" title="Previous picture" onClick={() => onIndex((index - 1 + sources.length) % sources.length)}><ChevronLeft size={14} /></button>
              <span>{index + 1} / {sources.length}</span>
              <button type="button" className={styles.iconBtn} aria-label="Next picture" title="Next picture" onClick={() => onIndex((index + 1) % sources.length)}><ChevronRight size={14} /></button>
            </span>
          )}
          <button type="button" className="tbtn" onClick={onClose} data-cut-done style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 28 }}><Check size={14} aria-hidden /> Done</button>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close the large view" title="Close (Esc)"><X size={16} /></button>
        </header>
        <div className={styles.body}>
          <div className={styles.rail} role="toolbar" aria-label="Cut tools" aria-orientation="vertical">
            {CUT_TOOLS.map((t) => (
              <button key={t.id} type="button" className={styles.tool} aria-pressed={tool === t.id} data-cut-tool={t.id}
                aria-label={`${t.id === 'shape' ? (shapeKind === 'rect' ? 'Rectangle' : 'Ellipse') : t.label} (${t.key})`}
                title={`${t.id === 'shape' ? `Shape: ${shapeKind === 'rect' ? 'rectangle' : 'ellipse'} — double-click to switch` : t.label} (${t.key})`}
                onClick={() => setTool(t.id)}
                onDoubleClick={() => { if (t.id === 'shape') { setTool('shape'); setShapeMenu(true); } }}>
                <span className={styles.toolKey} aria-hidden>{t.key}</span>
                {t.id === 'shape' ? (shapeKind === 'rect' ? <Square size={16} aria-hidden /> : <Circle size={16} aria-hidden />) : TOOL_ICON[t.id]}
                <span>{t.id === 'shape' ? (shapeKind === 'rect' ? 'Rectangle' : 'Ellipse') : t.label}</span>
              </button>
            ))}
            {shapeMenu && (
              <div className={styles.shapeMenu} role="radiogroup" aria-label="Shape" style={{ top: 10 + 3 * 52 }} data-cut-shape-menu>
                {(['rect', 'ellipse'] as const).map((s) => (
                  <button key={s} type="button" role="radio" aria-checked={shapeKind === s} data-cut-shape-kind={s}
                    onClick={() => { setShapeKind(s); setShapeMenu(false); setTool('shape'); }}>
                    {s === 'rect' ? <Square size={14} aria-hidden /> : <Circle size={14} aria-hidden />}{s === 'rect' ? 'Rectangle' : 'Ellipse'}
                  </button>
                ))}
              </div>
            )}
            <div className={styles.railSep} />
            <button type="button" className={styles.tool} aria-pressed={snap} data-cut-snap onClick={() => setSnap(!snap)}
              aria-label={`Snap ${snap ? 'on' : 'off'}`} title={`Snap to borders, centre lines and other cuts: ${snap ? 'on' : 'off'} (hold ⌘ while dragging to skip it)`}>
              <Magnet size={16} aria-hidden /><span>Snap</span>
            </button>
            <div className={styles.railSep} />
            <button type="button" className={styles.tool} data-cut-undo aria-disabled={!undoDepth && !freeDraftOpen}
              aria-label={undoDepth ? `Undo: ${undoLabel ?? 'last step'} (⌘Z)` : 'Undo — nothing to undo yet'}
              title={freeDraftOpen ? 'Drop the outline you are drawing (⌘Z)' : undoDepth ? `Undo: ${undoLabel ?? 'last step'} (⌘Z)` : 'Nothing to undo yet'}
              onClick={undoStep}>
              <Undo2 size={16} aria-hidden /><span>Undo</span>
            </button>
            <button type="button" className={styles.tool} data-cut-redo aria-disabled={!redoDepth}
              aria-label={redoDepth ? `Redo: ${redoLabel ?? 'next step'} (⇧⌘Z)` : 'Redo — nothing to redo'}
              title={redoDepth ? `Redo: ${redoLabel ?? 'next step'} (⇧⌘Z)` : 'Nothing to redo'}
              onClick={redoStep}>
              <Redo2 size={16} aria-hidden /><span>Redo</span>
            </button>
          </div>
          <div className={styles.main}>
            <p className={styles.hint} data-cut-hint>
              <span><b>{helpFor.label}</b> — {tool === 'freehand' && freeDraft ? `${freeDraft.pts.length} point${freeDraft.pts.length === 1 ? '' : 's'} · click the start dot, double-click or press Enter to close · Esc drops it` : helpFor.help}</span>
            </p>
            <div ref={wrapRef} className={styles.stageWrap}>
              {tool === 'grid' && (
                <div className={styles.gridPop} data-cut-grid-pop role="group" aria-label="Grid">
                  <label className={styles.stepper}>Rows <input type="number" min={1} max={12} value={grid.rows} data-cut-grid-rows
                    onChange={(e) => setGrid((g) => ({ ...g, rows: Math.max(1, Math.min(12, Number(e.target.value) || 1)) }))}
                    onKeyDown={gridFieldKeys} /></label>
                  <span>×</span>
                  <label className={styles.stepper}>Columns <input type="number" min={1} max={12} value={grid.cols} data-cut-grid-cols
                    onChange={(e) => setGrid((g) => ({ ...g, cols: Math.max(1, Math.min(12, Number(e.target.value) || 1)) }))}
                    onKeyDown={gridFieldKeys} /></label>
                  <button type="button" className="tbtn" onClick={applyGrid} data-cut-grid-apply style={{ minHeight: 26 }}>Add grid</button>
                  <span className={styles.muted}>= {grid.rows * grid.cols} pieces</span>
                </div>
              )}
              {!src ? (
                <div className={styles.noPic}>Wire a picture into <b>Picture</b> on the card — the cuts are drawn on it here.</div>
              ) : !size ? (
                <div className={styles.noPic}>Loading the picture…</div>
              ) : (
                <div ref={stageRef} className={styles.stage} style={{ width: stageW, height: stageH }} data-cut-stage data-cut-active-tool={tool}
                  data-cut-k={k.toFixed(4)} data-cut-w={size.w} data-cut-h={size.h}
                  onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
                  onDoubleClick={(e) => { const d = draftRef.current; if (d?.kind === 'free') { e.preventDefault(); finishFreehand(d.pts.slice(0, Math.max(3, d.pts.length - 1))); } }}>
                  <img src={src.src} alt={`${src.name} — the picture to cut`} draggable={false} />
                  <CutOverlay spec={{ marks: shown, rest: spec.rest }} size={size} selected={selected}>
                    {draftSvg}
                    {glowSvg}
                  </CutOverlay>
                  {allPieces.map((p) => {
                    const skipped = spec.skip.includes(p.piece);
                    return (
                      <span key={p.piece} className={`${styles.pin} ${skipped ? styles.pinSkipped : ''}`} data-cut-pin={p.piece} data-cut-pin-skipped={skipped || undefined}
                        style={{ left: (p.box.x + p.box.w / 2) * k, top: (p.box.y + p.box.h / 2) * k }}>{p.piece}</span>
                    );
                  })}
                  {handles}
                  {freeDraft && freeDraft.pts.length > 0 && (
                    <span className={styles.startDot} style={{ left: freeDraft.pts[0].x * k, top: freeDraft.pts[0].y * k }} data-cut-start-dot title="Click to close the outline" />
                  )}
                </div>
              )}
            </div>
            <div className={styles.foot}>
              <span className={styles.facts} data-cut-facts title={cutFacts(plan)}>{cutFacts(plan)}</span>
              {src && <span className={styles.muted}>{src.name} · {size ? `${size.w} × ${size.h}` : '…'}</span>}
            </div>
          </div>
          <aside className={styles.side} aria-label="Cuts">
            <CutList nodeId={node.id} spec={spec} size={size} pieces={allPieces.length} unit={unit} onUnit={setUnit} selected={selected}
              onSelect={(id, addSel) => { setTool('select'); setSelected((s) => (addSel ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : [id])); }} />
            <div className={styles.list}>
              <p className={styles.rule} data-cut-rule>Lines and grids divide the picture into pieces; a <b>keep</b> shape makes its own piece; a <b>remove</b> shape cuts a hole in every piece it touches.</p>
              <p className={styles.muted}>X swaps keep ↔ remove · Delete removes the cut · arrows move 1 px (⇧ 10 px) · Tab picks the next cut</p>
            </div>
          </aside>
        </div>
      </div>
    </div>,
    document.body,
  );
}
