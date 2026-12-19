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
import { Eye, FolderSearch, ImageOff, Loader2 } from 'lucide-react';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { parseSourceLines } from '@/lib/expand/client';
import { modelByApiId } from '@/lib/pipeline/generateModels';
import { DEFAULT_EXPAND_MODEL } from '@/lib/expand/prompt';
import { noteFileMissing, versionRows } from '@/lib/pipeline/versionInfo';
import { revealInExplorer, revealMissText } from '@/components/layout/explorerReveal';
import { openSettings } from '@/components/layout/shellEvents';
import { useSettingsStore } from '@/stores';
import { useUserStore } from '@/stores/userStore';
import { useKeyModels } from '@/lib/ai/keyModels';
import { resizeModelSwitch } from '@/lib/pipeline/generateModels';
import { LEGACY_EXPAND_MODEL } from '@/lib/expand/prompt';
import { extendClaim } from '@/lib/expand/plan';
import { modelFailuresVersion, resizeFailure, resizeRunNote, subscribeModelFailures } from '@/lib/pipeline/runState';
import { previewUrlOf, savedFileOfUrl, savedPictureStatus, showItHere, SAVED_BEFORE_REASON } from '@/lib/files/showItHere';
import { folderCountsVersion, knownFolderCount, subscribeFolderCounts } from '@/lib/expand/client';
import type { NodePanelEntry } from './registry';
import { ModelChip } from './ModelChip';
import { GenerateVersionStrip } from './GenerateVersionStrip';
import { requestResizeField } from '../expand/frameRules';
import {
  cantShowReason, cantShowText, frameLegend, frameNote, modeHelp, plannedFrame, resizeFacts, resizeFactsShort, resizeModelId, resizeSentence, resizeSourceKey,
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

/**
 * R18 FIX O1 (MONEY P-UX-3): pictures a Source list really holds (owner-only count, cached per folder) — null while
 * counting, undefined when nothing is listed. The card never says "1 picture" for a folder of 6.
 */
function useListedCount(node: PipelineNode, listed: number): number | null | undefined {
  React.useSyncExternalStore(subscribeFolderCounts, folderCountsVersion, folderCountsVersion);
  if (!listed) return undefined;
  const lines = parseSourceLines(node.params?.sources);
  const hit = knownFolderCount(lines, { recursive: node.params?.recursive === true, nameTemplate: node.params?.nameTemplate });
  return hit ? hit.count : null;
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

const useWorkshopKey = (): string => useSettingsStore((st) => st.settings?.aiProvider?.apiKeys?.GOOGLE_IMAGEN || st.settings?.aiProvider?.apiKey || '');

/**
 * R18 FIX O8 (ADV-02): the card says WHY — the same sentence as the panel and the toolbar (runState `resizeFailure`):
 * "Nano Banana 3 isn't available — use Nano Banana Pro" · "Can't save to …/LaunchAgents/x: the app may not write in
 * system folders — choose another folder" · "Google had a server error — try again". One fix button; raw text under Details.
 */
function FailureLine({ node }: { node: PipelineNode }) {
  const [open, setOpen] = React.useState(false);
  const key = useWorkshopKey();
  const km = useKeyModels(key || undefined);
  React.useSyncExternalStore(subscribeModelFailures, modelFailuresVersion, modelFailuresVersion);
  const f = resizeFailure(node, { apiKey: key || undefined, served: km.served, worked: km.worked });
  const fix = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (f.kind === 'model' && f.switchTo) {
      const store = usePipelineStore.getState();
      const fresh = store.nodes.find((n) => n.id === node.id);
      const change = fresh && resizeModelSwitch(fresh, f.switchTo.id as Parameters<typeof resizeModelSwitch>[1], { unset: LEGACY_EXPAND_MODEL, mode: 'extend' });
      if (change) { store.retypeNode(node.id, change.patch); store.labelLastEdit(change.label); }
      return;
    }
    if (f.kind === 'folder') { openResizeField(node.id, 'saveTo'); return; }
    if (f.kind === 'key' || f.kind === 'model') { openSettings('models'); return; }
    openResizeField(node.id, 'mode');
  };
  const fixLabel = f.kind === 'model' ? (f.switchTo ? `Use ${f.switchTo.short}` : 'Open Settings')
    : f.kind === 'folder' ? 'Choose another folder' : f.kind === 'key' ? 'Open Settings' : null;
  return (
    <div className={s.failed} data-resize-face-status="failed" data-resize-failure={f.kind}>
      <p className={s.failedText} title={f.text} data-resize-failure-text>{f.text}</p>
      <p className={s.fixes}>
        {fixLabel && (
          <button type="button" className={s.fix} data-resize-failure-fix={f.kind} onPointerDown={stop} onDoubleClick={stop} onClick={fix}
            title={f.kind === 'folder' ? 'Open Output › Save to in the inspector' : fixLabel}>{fixLabel}</button>
        )}
        {f.details && (
          <button type="button" className={s.detailsBtn} data-resize-failure-details aria-expanded={open} onPointerDown={stop} onDoubleClick={stop}
            onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}>
            {open ? 'Hide details' : 'Details'}
          </button>
        )}
      </p>
      {open && f.details && <pre className={s.details} data-resize-failure-raw>{f.details}</pre>}
    </div>
  );
}

/** ADV-08: a Stop (or a batch with some failures) is drawn on the card, not only stored. */
function RunNote({ node }: { node: PipelineNode }) {
  const note = resizeRunNote(node);
  if (!note) return null;
  return <p className={s.runNote} data-resize-face-run-note={note.kind} title={note.details}>{note.text}</p>;
}

// ── Planned frame (before a run) ──────────────────────────────────────────────────────────────────────────

/**
 * R18 FIX O10 (ADV-04): three looks that never mix — Extend's new area = bright diagonal hatching (made by the model);
 * Fit's bands = flat colour in the card's real band colour, outlined; Fit/Zoom's cut area = dimmed. The caption sits
 * UNDER the picture (`frameLegend`), with a swatch of the same look, never over the area it names.
 */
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
  const base = frameLegend(frame, { src: { w: src.w, h: src.h }, params: node.params });
  // O2 (MONEY's `extendClaim`): an Extend that cannot send the mask says it repaints the original too.
  const claim = frame.mode === 'extend' ? extendClaim(node.params ?? {}, { w: src.w, h: src.h }) : null;
  const legend = base && base.kind === 'new' && claim && !claim.masked && /^repaints/.test(claim.words)
    ? { ...base, text: `${base.text} · repaints the original` } : base;
  // Stroke widths in canvas px that read as ~1.5 px on the card whatever the picture size.
  const k = Math.max(view.w, view.h) / 260;
  const frameD = `M${f.x} ${f.y}h${f.w}v${f.h}h${-f.w}z`;
  const picD = `M${picture.x} ${picture.y}h${picture.w}v${picture.h}h${-picture.w}z`;
  const band = typeof node.params?.fitColour === 'string' && node.params.fitColour ? node.params.fitColour : '#000000';
  const label = `Planned frame: ${modeHelp(frame.mode).split(' — ')[0]} to ${f.w} × ${f.h}${legend ? ` — ${legend.text}` : note ? ` — ${note}` : ''}`;
  return (
    <div className={s.planned} data-resize-face-plan={frame.mode} data-resize-face-area={area}>
      <div className={s.planStage}>
        <svg className={s.planSvg} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={label}>
          <title>{label}</title>
          <defs>
            <pattern id={`h${uid}`} patternUnits="userSpaceOnUse" width={10 * k} height={10 * k} patternTransform="rotate(45)">
              <rect width={10 * k} height={10 * k} fill="rgba(14,116,144,0.55)" />
              <line x1="0" y1="0" x2="0" y2={10 * k} stroke="#7dd3fc" strokeWidth={4 * k} />
            </pattern>
          </defs>
          {/* new area (Extend): bright hatching behind the picture = what the model paints */}
          {area === 'new' && <path d={frameD} fill={`url(#h${uid})`} data-resize-face-new />}
          {/* bands (Fit · keep all): flat colour, outlined so a black band still reads on the dark card */}
          {area === 'bands' && <path d={frameD} fill={band} stroke="rgba(230,230,242,0.85)" strokeWidth={1.6 * k} data-resize-face-bands />}
          <image href={src.image} x={picture.x} y={picture.y} width={picture.w} height={picture.h} preserveAspectRatio="none" />
          {/* cut area (Fit / Zoom): what lies outside the frame is dimmed */}
          {area === 'cut' && <path d={`${picD}${frameD}`} fillRule="evenodd" fill="rgba(8,8,14,0.7)" data-resize-face-cut />}
          <path d={frameD} fill="none" stroke="#f8fafc" strokeWidth={1.6 * k} strokeDasharray={`${6 * k} ${4 * k}`} data-resize-face-frame />
        </svg>
      </div>
      {legend && (
        <p className={s.legend} data-resize-face-note data-resize-face-legend={legend.kind}>
          <span className={`${s.swatch} ${legend.kind === 'new' ? s.swNew : legend.kind === 'bands' ? s.swBands : legend.kind === 'cut' ? s.swCut : s.swNone}`}
            style={legend.kind === 'bands' ? { background: band } : undefined} aria-hidden />
          <span className={s.legendText}>{legend.text}</span>
        </p>
      )}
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
  const stored = active.image!;
  // R18 FIX O5/O9 (SAFE's "Show it here"): after the owner registers the file, the picture loads from a fresh URL.
  const [bust, setBust] = React.useState<number | null>(null);
  const file = savedFileOfUrl(stored);
  const src = bust !== null && file ? previewUrlOf(file, bust) : stored;
  const reason = REASONS.get(stored);
  const [note, setNote] = React.useState<string | null>(null);
  const [canRegister, setCanRegister] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const projectId = useUserStore((st) => (st.currentProject as { id?: string } | null | undefined)?.id);
  React.useEffect(() => {
    setCanRegister(false);
    if (!reason || !file) return undefined;
    let alive = true;
    void savedPictureStatus(file, { projectId, nodeId: node.id, versionId: active.id }).then((st) => {
      if (!alive) return;
      if (!st.ok && st.canRegister) { setCanRegister(true); setReason(stored, SAVED_BEFORE_REASON); }
      else if (!st.ok && st.reason) setReason(stored, st.reason);
    });
    return () => { alive = false; };
  }, [!!reason, file, projectId, node.id, active.id, stored]); // eslint-disable-line react-hooks/exhaustive-deps
  if (reason) {
    const row = versionRows({ variants: [active], activeVariantId: active.id })[0];
    const text = cantShowText(reason);
    const reveal = async (e: React.MouseEvent) => {
      e.stopPropagation();
      const res = await revealInExplorer({ nodeId: node.id, variantId: active.id, src: stored });
      setNote(res.ok ? null : revealMissText(row ?? { name: '', where: '' }));
    };
    const show = async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!file || busy) return;
      setBusy(true);
      const r = await showItHere(file, { projectId, nodeId: node.id, versionId: active.id });
      setBusy(false);
      if (r.ok) { setReason(stored, null); setBust(Date.now()); setNote(null); } else setNote(r.reason);
    };
    return (
      <div className={s.cantShow} data-resize-face-cant-show role="group" aria-label={text}>
        <ImageOff size={18} aria-hidden />
        <span className={s.cantShowText}>{text}</span>
        {row?.name && <span className={s.cantShowFile} title={typeof active.meta?.outputPath === 'string' ? active.meta.outputPath : row.name}>{row.name}</span>}
        <span className={s.fixes}>
          {canRegister && (
            <button type="button" className={s.fix} data-resize-face-show-here onPointerDown={stop} onDoubleClick={stop} onClick={show}
              aria-disabled={busy || undefined} title="Let this app show this one file (it was saved by an older version)">
              <Eye size={12} aria-hidden /> Show it here
            </button>
          )}
          <button type="button" className={s.fix} data-resize-face-reveal onPointerDown={stop} onDoubleClick={stop} onClick={reveal}
            title="Show this file in the Explorer panel" aria-label={`Show ${row?.name ?? 'this file'} in Explorer`}>
            <FolderSearch size={12} aria-hidden /> Show in Explorer
          </button>
        </span>
        {note && <span className={s.cantShowNote} role="status" data-resize-face-reveal-note>{note}</span>}
      </div>
    );
  }
  return (
    <img className={s.picture} data-resize-face-picture src={src} alt={`${node.title} result`} draggable={false}
      onLoad={() => { setReason(stored, null); noteFileMissing(stored, false); }}
      onError={() => { void probeReason(src).then((r) => setReason(stored, r)); noteFileMissing(stored, true); }} />
  );
}

// ── The face ──────────────────────────────────────────────────────────────────────────────────────────────

export function ResizeCardFace({ node, active }: { node: PipelineNode; active?: NodeVariant }) {
  const src = useResizeSource(node);
  const counted = useListedCount(node, src.listed);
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
          {/* O10 (ADV-12): room for the versions badge on line 1 only — it never sits between two words */}
          <span className={s.badgeRoom} aria-hidden />
          {sentence.words.map((w) => (
            w.field === 'model' ? (
              <span key={w.field} className={s.group} data-resize-face-model-group>
                {w.lead && <span className={s.lead}>{w.lead}</span>}{' '}
                <ModelChip node={node} placement="card" className={s.chip} />{' '}
              </span>
            ) : (
              <React.Fragment key={w.field}>
                {w.lead && <><span className={s.lead}>{w.lead}</span>{' '}</>}
                <Word nodeId={node.id} field={w.field} text={w.text} label={w.label} dim={w.dim} />{' '}
              </React.Fragment>
            )
          ))}
          {/* O10 (ADV-14): Fit / Zoom / Scale keep the model chip, greyed, with its reason inside */}
          {sentence.free && (
            <span className={s.group} data-resize-face-free title={`${modeHelp(sentence.mode)}`}>
              <ModelChip node={node} placement="card" className={s.chip} />
            </span>
          )}
          {running && <Loader2 size={12} className={s.spin} aria-label="Running" />}
        </p>
        {failed && <FailureLine node={node} />}
        {!failed && !running && <RunNote node={node} />}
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
            <span>{src.listed ? (counted === null ? 'Counting the folder…' : counted !== undefined ? `${counted} picture${counted === 1 ? '' : 's'} in Source` : `${src.listed} picture${src.listed > 1 ? 's' : ''} listed in Source`) : 'Wire a picture into Image'}</span>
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
  const known = src.w > 0 && src.h > 0 ? { w: src.w, h: src.h } : null;
  const counted = useListedCount(node, src.listed);
  const facts = React.useMemo(
    () => resizeFacts(node.params, known, { pictures: src.count, listed: src.listed, counted }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [node.params, src.w, src.h, src.count, src.listed, counted],
  );
  // R18 FIX O10 (ADV-05): the card shows the SHORT form that fits one line; the full facts line is the tooltip.
  const short = React.useMemo(
    () => resizeFactsShort(node.params, known, { pictures: src.count, listed: src.listed, counted }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [node.params, src.w, src.h, src.count, src.listed, counted],
  );
  const pct = typeof node.progress === 'number' ? ` ${Math.round(node.progress * 100)}%` : '';
  const text = running ? `Running${pct}… · ${short}` : short;
  const title = running ? `Running${pct}… · ${facts}` : facts;
  return (
    <div className={className} title={title} data-card-subtitle={running ? 'running' : 'facts'} data-resize-facts data-resize-facts-full={facts}>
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
