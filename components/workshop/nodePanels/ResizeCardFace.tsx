// ─────────────────────────────────────────────────────────────────────────────
// R18 lane FACE (SPEC N5 — RS-2, RS-3, RS-4): the Resize card face = the sentence, like Generate's (R17).
//
//   top band   ‹Fit› to ‹16:9› ‹2K› · free — no AI model
//              ‹Extend› to ‹16:9› ‹2K› with ‹Nano Banana 3›   (the model word IS the R17 ModelChip)
//              + a failed run in one plain sentence (raw text under Details)
//   body       before a run: the wired picture with the PLANNED frame drawn on it (dashed frame; Extend = hatched new
//              area, Fit/Zoom = dimmed cut area) — computed by `resizeLayout`, no request;
//              after a run: the result, whole (contain). A result that does not load says so:
//              "Can't show it here — <reason>" + Show in Explorer (never a broken image, SPEC N1).
//   strip      the R17 results strip (GenerateVersionStrip): thumbnails newest first, time, file, Show in Explorer.
// The header subtitle becomes the facts line (`ResizeCardSubtitle` = `planLine()`), the versions badge sits at the top
// (PipelineNodeCard), and there is NO price and NO card Run (`cardRun: false` — see `withResizeCard`).
// Perf (R16/R17 gate): every store selector returns a short string or an existing reference; nothing is planned per key.
// ─────────────────────────────────────────────────────────────────────────────
import React from 'react';
import { FolderSearch, ImageOff, Loader2 } from 'lucide-react';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { modelByApiId } from '@/lib/pipeline/generateModels';
import { DEFAULT_EXPAND_MODEL } from '@/lib/expand/prompt';
import { noteFileMissing, versionRows } from '@/lib/pipeline/versionInfo';
import { revealInExplorer } from '@/components/layout/explorerReveal';
import type { NodePanelEntry } from './registry';
import { ModelChip } from './ModelChip';
import { GenerateVersionStrip } from './GenerateVersionStrip';
import { faceFailure } from './generateFaceModel';
import { requestResizeField } from '../expand/frameRules';
import {
  cantShowReason, cantShowText, frameNote, modeHelp, plannedFrame, resizeFacts, resizeModelId, resizeSentence, resizeSourceKey,
  type FaceSource, type ResizeFaceField,
} from './resizeFaceModel';
import s from './ResizeCardFace.module.css';

export const RESIZE_TYPE = 'image-expand';

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

// ── The wired source, read as a short string (zustand compares by value → no re-render while typing elsewhere) ──

interface SourceView { image?: string; w: number; h: number; count: number; listed: number }

// Natural sizes measured once per picture URL (versions without meta.width/height), shared by face + subtitle.
const SIZES = new Map<string, FaceSource>();
const sizeListeners = new Set<() => void>();
let sizesVersion = 0;
const subscribeSizes = (fn: () => void) => { sizeListeners.add(fn); return () => { sizeListeners.delete(fn); }; };
const getSizesVersion = () => sizesVersion;
const measuring = new Set<string>();
function measure(src: string): void {
  if (typeof Image === 'undefined' || SIZES.has(src) || measuring.has(src)) return;
  measuring.add(src);
  const img = new Image();
  img.onload = () => {
    measuring.delete(src);
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      SIZES.set(src, { w: img.naturalWidth, h: img.naturalHeight });
      sizesVersion += 1;
      sizeListeners.forEach((fn) => fn());
    }
  };
  img.onerror = () => { measuring.delete(src); };
  img.src = src;
}

function useResizeSource(node: PipelineNode): SourceView {
  const key = usePipelineStore((st) => resizeSourceKey(node.id, node.params, st.nodes, st.edges));
  // The picture URL: an existing string reference (a data URL is never copied into a selector key).
  const image = usePipelineStore((st) => {
    if (!key.startsWith('W|')) return undefined;
    const [, fromId, variantId] = key.split('|');
    return st.nodes.find((n) => n.id === fromId)?.variants.find((v) => v.id === variantId)?.image;
  });
  React.useSyncExternalStore(subscribeSizes, getSizesVersion, getSizesVersion);
  const parts = key.split('|');
  let w = 0;
  let h = 0;
  let count = 0;
  let listed = 0;
  if (parts[0] === 'W') { w = Number(parts[3]) || 0; h = Number(parts[4]) || 0; count = Number(parts[5]) || 0; }
  if (parts[0] === 'L') listed = Number(parts[1]) || 0;
  if (image && !(w > 0 && h > 0)) {
    const known = SIZES.get(image);
    if (known) { w = known.w; h = known.h; }
  }
  React.useEffect(() => { if (image && !(w > 0 && h > 0)) measure(image); }, [image, w, h]);
  return { image, w, h, count, listed };
}

// ── Word → inspector field ────────────────────────────────────────────────────────────────────────────────

/** Open the card's inspector on Params and bring the field into view (ResizePanel ids: `resize-<node>-<param>`). */
export function openResizeField(nodeId: string, field: ResizeFaceField): void {
  usePipelineStore.getState().openInspectorTab(nodeId, 'params');
  // PANEL's reveal: the section holding the field opens even when folded (a reveal, not a remembered fold).
  requestResizeField(nodeId, field);
  if (typeof document === 'undefined') return;
  const ids = field === 'mode' ? ['mode', 'fit'] : field === 'fit' ? ['fit', 'mode'] : field === 'image' ? ['sources'] : [field];
  let tries = 0;
  const look = () => {
    tries += 1;
    let el: HTMLElement | null = null;
    for (const id of ids) {
      el = document.getElementById(`resize-${nodeId}-${id}`) ?? document.querySelector<HTMLElement>(`[data-resize-param="${id}"]`);
      if (el) break;
    }
    if (el) {
      el.scrollIntoView({ block: 'center' });
      // A chip row focuses its CHOSEN chip (the Mode row is a radiogroup), a field its control.
      const target = el.matches('input, select, textarea, button') ? el
        : el.querySelector<HTMLElement>('[aria-checked="true"]') ?? el.querySelector<HTMLElement>('input, select, textarea, button');
      target?.focus({ preventScroll: true });
      return;
    }
    if (tries < 12) setTimeout(look, 50);
  };
  setTimeout(look, 30);
}

function Word({ nodeId, field, text, label, dim }: { nodeId: string; field: ResizeFaceField; text: string; label: string; dim?: boolean }) {
  return (
    <button type="button" className={`${s.word} ${dim ? s.wordDim : ''}`} data-resize-face-word={field}
      aria-label={label} title={label} onPointerDown={stop} onDoubleClick={stop}
      onClick={(e) => { e.stopPropagation(); if (e.detail >= 2) return; openResizeField(nodeId, field); }}>
      {text}
    </button>
  );
}

/** The model the card asks for (Extend only), by its short name — the chip itself reads `cardModel`. */
function askedModelName(node: PipelineNode): string {
  // PLAN: the stored model, missing = Pro (what a pre-R18 card ran on) — never a guess at a cheaper one.
  const id = resizeModelId(node.params) ?? (typeof node.params?.model === 'string' && node.params.model ? node.params.model : DEFAULT_EXPAND_MODEL);
  return modelByApiId(id)?.short ?? id;
}

// ── Failed run (one plain sentence, raw text under Details) ──────────────────────────────────────────────

function FailureLine({ node }: { node: PipelineNode }) {
  const [open, setOpen] = React.useState(false);
  const f = faceFailure(node.error ?? '', { model: askedModelName(node) });
  return (
    <div className={s.failed} data-resize-face-status="failed" data-resize-failure={f.kind}>
      <p className={s.failedText} title={f.text}>{f.text}</p>
      {f.details && (
        <p className={s.fixes}>
          <button type="button" className={s.detailsBtn} data-resize-failure-details aria-expanded={open} onPointerDown={stop} onDoubleClick={stop}
            onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}>
            {open ? 'Hide details' : 'Details'}
          </button>
        </p>
      )}
      {open && f.details && <pre className={s.details} data-resize-failure-raw>{f.details}</pre>}
    </div>
  );
}

// ── Planned frame (before a run) ──────────────────────────────────────────────────────────────────────────

function PlannedFrameView({ node, src }: { node: PipelineNode; src: SourceView }) {
  const frame = React.useMemo(() => plannedFrame(node.params, { w: src.w, h: src.h }), [node.params, src.w, src.h]);
  const uid = React.useId().replace(/:/g, '');
  if (!src.image) return null;
  if (!frame) {
    // Size not known yet (the picture is still loading): the picture alone, never a wrong frame.
    return <img className={s.picture} src={src.image} alt="" draggable={false} data-resize-face-source />;
  }
  const { view, picture, area } = frame;
  const f = frame.frame;
  const note = frameNote(frame);
  // Stroke widths in canvas px that read as ~1.5 px on the card whatever the picture size.
  const k = Math.max(view.w, view.h) / 260;
  const frameD = `M${f.x} ${f.y}h${f.w}v${f.h}h${-f.w}z`;
  const picD = `M${picture.x} ${picture.y}h${picture.w}v${picture.h}h${-picture.w}z`;
  const label = `Planned frame: ${modeHelp(frame.mode).split(' — ')[0]} to ${f.w} × ${f.h}${note ? ` — ${note}` : ''}`;
  return (
    <div className={s.planned} data-resize-face-plan={frame.mode} data-resize-face-area={area}>
      <svg className={s.planSvg} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={label}>
        <title>{label}</title>
        <defs>
          <pattern id={`h${uid}`} patternUnits="userSpaceOnUse" width={8 * k} height={8 * k} patternTransform="rotate(45)">
            <rect width={8 * k} height={8 * k} fill="rgba(56,189,248,0.10)" />
            <line x1="0" y1="0" x2="0" y2={8 * k} stroke="rgba(125,211,252,0.55)" strokeWidth={2 * k} />
          </pattern>
          <clipPath id={`c${uid}`}><path d={frameD} /></clipPath>
        </defs>
        {/* new area (Extend) / bands (Fit · keep all): the frame behind the picture */}
        {area === 'new' && <path d={frameD} fill={`url(#h${uid})`} data-resize-face-new />}
        {area === 'bands' && <path d={frameD} fill="#0c0b16" data-resize-face-bands />}
        <image href={src.image} x={picture.x} y={picture.y} width={picture.w} height={picture.h} preserveAspectRatio="none" />
        {/* cut area (Fit / Zoom): what lies outside the frame is dimmed */}
        {area === 'cut' && <path d={`${picD}${frameD}`} fillRule="evenodd" fill="rgba(8,8,14,0.62)" data-resize-face-cut />}
        <path d={frameD} fill="none" stroke="#f8fafc" strokeWidth={1.6 * k} strokeDasharray={`${6 * k} ${4 * k}`} data-resize-face-frame />
      </svg>
      {note && <span className={s.planNote} data-resize-face-note>{note}</span>}
    </div>
  );
}

// ── Result (after a run), with the visible "Can't show it here" state ─────────────────────────────────────

const REASONS = new Map<string, string>();
const reasonListeners = new Set<() => void>();
let reasonsVersion = 0;
const subscribeReasons = (fn: () => void) => { reasonListeners.add(fn); return () => { reasonListeners.delete(fn); }; };
const getReasonsVersion = () => reasonsVersion;
function setReason(src: string, reason: string | null): void {
  if (reason === null ? !REASONS.has(src) : REASONS.get(src) === reason) return;
  if (reason === null) REASONS.delete(src); else REASONS.set(src, reason);
  reasonsVersion += 1;
  reasonListeners.forEach((fn) => fn());
}

/** Ask the same URL why it failed (the app's own routes answer `{ error }`); a free local GET, never a model call. */
async function probeReason(src: string): Promise<string> {
  if (src.startsWith('data:')) return cantShowReason(0);
  try {
    const res = await fetch(src, { method: 'GET', cache: 'no-store' });
    if (res.ok) return cantShowReason(0, 'The picture could not be drawn');
    let error = '';
    try { const j = await res.json(); error = typeof j?.error === 'string' ? j.error : ''; } catch { /* not JSON */ }
    return cantShowReason(res.status, error);
  } catch {
    return cantShowReason(0);
  }
}

function ResultPicture({ node, active }: { node: PipelineNode; active: NodeVariant }) {
  React.useSyncExternalStore(subscribeReasons, getReasonsVersion, getReasonsVersion);
  const src = active.image!;
  const reason = REASONS.get(src);
  const [note, setNote] = React.useState<string | null>(null);
  if (reason) {
    const row = versionRows({ variants: [active], activeVariantId: active.id })[0];
    const text = cantShowText(reason);
    const reveal = async (e: React.MouseEvent) => {
      e.stopPropagation();
      const res = await revealInExplorer({ nodeId: node.id, variantId: active.id, src });
      setNote(res.ok ? null : `Not listed in the Explorer — saved${row?.where ? ` in ${row.where}` : ''}${row?.name ? ` as ${row.name}` : ''}`);
    };
    return (
      <div className={s.cantShow} data-resize-face-cant-show role="group" aria-label={text}>
        <ImageOff size={18} aria-hidden />
        <span className={s.cantShowText}>{text}</span>
        {row?.name && <span className={s.cantShowFile} title={typeof active.meta?.outputPath === 'string' ? active.meta.outputPath : row.name}>{row.name}</span>}
        <button type="button" className={s.fix} data-resize-face-reveal onPointerDown={stop} onDoubleClick={stop} onClick={reveal}
          title="Show this file in the Explorer panel" aria-label={`Show ${row?.name ?? 'this file'} in Explorer`}>
          <FolderSearch size={12} aria-hidden /> Show in Explorer
        </button>
        {note && <span className={s.cantShowNote} role="status">{note}</span>}
      </div>
    );
  }
  return (
    <img className={s.picture} data-resize-face-picture src={src} alt={`${node.title} result`} draggable={false}
      onLoad={() => { setReason(src, null); noteFileMissing(src, false); }}
      onError={() => { void probeReason(src).then((r) => setReason(src, r)); noteFileMissing(src, true); }} />
  );
}

// ── The face ──────────────────────────────────────────────────────────────────────────────────────────────

export function ResizeCardFace({ node, active }: { node: PipelineNode; active?: NodeVariant }) {
  const src = useResizeSource(node);
  const running = usePipelineStore((st) => st.runningNodeIds.includes(node.id));
  const sentence = React.useMemo(
    () => resizeSentence(node.params, { pictures: src.count, modelName: askedModelName(node) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [node.params, src.count],
  );
  const failed = !running && node.status === 'error' && !!node.error;
  const result = active?.image ? active : undefined;

  return (
    <div className={s.face} data-resize-face data-node-id={node.id} data-resize-face-mode={sentence.mode}
      data-resize-face-state={running ? 'running' : failed ? 'failed' : result ? 'result' : src.image ? 'planned' : 'empty'}>
      <div className={s.band}>
        <p className={s.sentence} data-resize-face-sentence>
          {sentence.words.map((w) => (
            <React.Fragment key={w.field}>
              {w.lead && <span className={s.lead}>{w.lead}</span>}
              {w.field === 'model'
                ? <ModelChip node={node} placement="card" className={s.chip} />
                : <Word nodeId={node.id} field={w.field} text={w.text} label={w.label} dim={w.dim} />}
            </React.Fragment>
          ))}
          {sentence.free && <span className={s.free} data-resize-face-free>· {sentence.free}</span>}
          {running && <Loader2 size={12} className={s.spin} aria-label="Running" />}
        </p>
        {failed && <FailureLine node={node} />}
      </div>
      <div className={s.body}>
        {result ? (
          <ResultPicture node={node} active={result} />
        ) : src.image ? (
          <PlannedFrameView node={node} src={src} />
        ) : (
          <button type="button" className={s.empty} data-resize-face-empty onPointerDown={stop} onDoubleClick={stop}
            onClick={(e) => { e.stopPropagation(); openResizeField(node.id, 'sources'); }}
            title={src.listed ? 'Pictures listed in Source — open Source in the inspector' : 'Wire a picture into the Image input, or list pictures in Source'}>
            <ImageOff size={16} aria-hidden />
            <span>{src.listed ? `${src.listed} picture${src.listed > 1 ? 's' : ''} listed in Source` : 'Wire a picture into Image'}</span>
          </button>
        )}
      </div>
      <GenerateVersionStrip node={node} />
    </div>
  );
}

// ── Header subtitle = the facts line (RS-2) ───────────────────────────────────────────────────────────────

export function ResizeCardSubtitle({ node, className }: { node: PipelineNode; className?: string }) {
  const src = useResizeSource(node);
  const running = usePipelineStore((st) => st.runningNodeIds.includes(node.id));
  const facts = React.useMemo(
    () => resizeFacts(node.params, src.w > 0 && src.h > 0 ? { w: src.w, h: src.h } : null, { pictures: src.count, listed: src.listed }),
    [node.params, src.w, src.h, src.count, src.listed],
  );
  const pct = typeof node.progress === 'number' ? ` ${Math.round(node.progress * 100)}%` : '';
  const text = running ? `Running${pct}… · ${facts}` : facts;
  return (
    <div className={className} title={text} data-card-subtitle={running ? 'running' : 'facts'} data-resize-facts>
      {text}
    </div>
  );
}

// ── Registry entry (SPEC N5: no card Run, the face in the preview) ────────────────────────────────────────

const merged = new WeakMap<object, NodePanelEntry>();
/**
 * The Resize card's registry entry with the face + `cardRun: false`, whatever ResizePanel registered (the hub/PANEL lane
 * may add the same keys; equal values change nothing). Other types pass through unchanged.
 */
export function withResizeCard(type: string, entry: NodePanelEntry | undefined): NodePanelEntry | undefined {
  if (type !== RESIZE_TYPE) return entry;
  if (!entry) return { Panel: () => null, Card: ResizeCardFace, cardRun: false };
  if (entry.cardRun === false && entry.Card) return entry;
  let hit = merged.get(entry);
  if (!hit) { hit = { ...entry, Card: entry.Card ?? ResizeCardFace, cardRun: false }; merged.set(entry, hit); }
  return hit;
}

export default ResizeCardFace;
