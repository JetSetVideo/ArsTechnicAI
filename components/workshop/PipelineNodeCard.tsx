import React, { useCallback, useEffect, useRef } from 'react';
import {
  Play, Loader2, Layers, FileText, ImageOff, Sun, Eraser, CloudRain, Clock, Plus, Moon,
  Palette, Scroll, Users, LayoutGrid, Image as ImageIcon, Clapperboard,
  Music, Film, Send, Upload, Sparkles, Droplet, Fingerprint, Quote, PenLine,
  MessageCircle, ListTree, User, Contact, MapPin, Mountain, Box, ListOrdered,
  GalleryHorizontal, ImagePlus, Wand2, Maximize, SlidersHorizontal, FileVideo,
  Move, Gauge, Anchor, FileAudio, Mic, Waves, ClipboardCheck, Captions, Type,
  Heading, Proportions, Cog, GalleryThumbnails, Sliders, FlaskConical, Pencil, Boxes,
  Maximize2, Minimize2, Lamp, Rotate3d, Scissors, PenTool, Eye, CloudSun, Brush, type LucideIcon,
} from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS, STAGES, linkCandidates, portsCompatible } from '@/lib/pipeline/catalog';
import { useToastStore } from '@/stores/toastStore';
import {
  computeOptimalNodeSize,
  computeResizedRect,
  minNodeSize,
  nodeSize,
  type ResizeHandle,
} from '@/lib/pipeline/nodeSizing';
import { cardNoteFor, nodePanelFor } from './nodePanels/registry';
import { nodePorts } from '@/lib/pipeline/nodePorts';
import { ADD_SLOT_PORT_ID, addSlotText, collapsesPorts, inputRows, isAdaptiveType, pendingTabRow, wiredInputIds } from '@/lib/pipeline/adaptivePorts';
import { PICTURE_ROLE_PORTS, bindRoleStore, hasPictureRoles, portRoleSummary } from '@/lib/pipeline/pictureRoles';
import { useKeyModels } from '@/lib/ai/keyModels';
import {
  answeredBy, cardModel, cardSubtitle, deriveRunState, isModelUnreachable, modelFailureFix, modelFailureFor, modelFailuresVersion,
  subscribeModelFailures, versionsLabel,
} from '@/lib/pipeline/runState';
import { cardRuns } from '@/lib/pipeline/runQuote';
import { runnerOptions } from '@/lib/pipeline/runners';
import {
  bindFitStore, clearFitMemory, faceFitSize, firstPictureFits, fitChangesSomething, fitWithoutOverlap, isUserSized, markFitted,
  nextFirstPictureState, nudgeNeighbours, pictureFitNote, pictureFitTarget, relabelFit, resizeKeepingPicture,
  visibleFitMaxH, type FirstPictureState, type PictureFitKind, type PictureLock, type Rect,
} from '@/lib/pipeline/cardFit';
import { foldedSocketCount, FOLDED_SOCKET_Y } from '@/lib/pipeline/nodeSizing';
import { collapsedDeckOffset, collapsedDeckRise } from '@/lib/canvas/deckFan';
import { AddSlotChooser, announceLanding, clickAddSlot, routeDroppedWire, useAddSlotChooser } from './prompt/addSlot';
import promptStyles from './prompt/PromptComposition.module.css';
import { PromptUnrolled } from './prompt/PromptText';
import { untagCard, writeCardText } from './prompt/promptEdit';
import { cardName, characterStatus, displayTitle, isLegacyImportType } from '@/lib/pipeline/nodeDisplay';
import { shortIdOf } from '@/lib/pipeline/planCache';
import { bibleOf } from '@/lib/bible/legacy';
import { BIBLE_NODE_TYPE } from '@/lib/bible/model';
import { renameFromInspector } from './bible/BiblePanel';
import { VersionScrubber } from './VersionScrubber';
import { usePipelineStore, nodePosition, NODE_W, NODE_H, NODE_GAP, LANE_HEADER, LANE_PAD_X } from '@/stores/pipelineStore';
import { collapsedStack } from './laneFrames';
import { insertionIndex, laneMembers, stageAtPoint } from '@/lib/pipeline/lanes';
import { visibleLaneFrames } from './laneFrames';
import { settleNode } from './settleNode';
import { clearDragPreview, dragSet, groupMoveTargets, setDragPreview, setGroupDragPreview, useDragPreview } from './dragPreview';
import { wireRefusal } from './flow/wireRefusal';
import { keyboardWheelPoint, portKeyAction, portKeyStep, pendingWireEnd } from '@/lib/pipeline/wireGesture';
import { cardGroupLabel } from '@/lib/pipeline/selectionAnnounce';
import { knownStage } from '@/lib/pipeline/stageGuard';
import { announce } from './flow/canvasAnnouncer';
import { CardRunButton } from './flow/CardRunButton';
import { FilmFooterNote } from './film/band/FilmCardFace';
import { PORT_COLORS, PORT_TOP, PORT_SPACING } from './geometry';
import { cardFamilies } from '@/lib/pipeline/typeFamily';
import { LayerOverlay } from './LayerSystem';
import { ScriptTagEditor } from './ScriptTagEditor';
import { useParentScripts, useTagPicker } from './useParentScripts';
import styles from './WorkshopFlow.module.css';
import { assetFormatLabel, isImportPictureNode, requestImport } from './import/ImportPictures';
import importStyles from './import/ImportPictures.module.css';
import { VERSIONS_TAB } from './inspector/tabs';
import { usableCanvasRect } from './flow/useViewGlide';
import { uncoverShift } from './nodePanels/generateFaceModel';
// R18 FACE (N5): the Resize face + its facts-line subtitle; `withResizeCard` = face + no card Run for image-expand.
import { RESIZE_TYPE } from './nodePanels/ResizeCardFace';
// R19 FACE (P4): the 12 picture-edit tools get the sentence face + facts subtitle + no card Run, merged into whatever
// entry their panel module registered (`withSentenceCard`, memoised — never a second registrar).
import { SENTENCE_FACE_TYPES, withSentenceCard } from './nodePanels/SentenceFace';

// R15.2 SP-2: the fit toggle writes through the pipeline store (one undo step per press, labelled with the card name).
bindFitStore(
  usePipelineStore as unknown as Parameters<typeof bindFitStore>[0],
  (id) => { const n = usePipelineStore.getState().nodes.find((x) => x.id === id); return n ? cardName(n) : 'the card'; },
);

// R16 GN-1: picture role switches (`setInputRole`, used by the Generate panel) write through the same store.
bindRoleStore(
  usePipelineStore as unknown as Parameters<typeof bindRoleStore>[0],
  (n) => cardName(n as PipelineNode),
);

/** R15.2 CH-13: the short id chip ("#EBE7"), unique among the canvas' cards. */
function useShortCardId(id: string): string {
  return usePipelineStore((s) => shortIdOf(id, s.nodes));
}

/** CH-9b / CH-9c: wired pictures into a Character's References that are still data URLs (not library files yet). */
function useWaitingPictures(node: PipelineNode): number {
  return usePipelineStore((s) => {
    if (node.type !== BIBLE_NODE_TYPE) return 0;
    let n = 0;
    for (const e of s.edges) {
      if (e.to !== node.id || e.toPort !== 'refs') continue;
      const src = s.nodes.find((x) => x.id === e.from);
      n += src?.variants.filter((v) => typeof v.image === 'string' && v.image.startsWith('data:')).length ?? 0;
    }
    return n;
  });
}

/** Card types whose preview shows the whole picture (object-fit: contain) — fidelity lane. Exported for tests. */
export const WHOLE_PICTURE_TYPES = new Set(['import', 'generate', 'image-expand']);
// R19 FACE (P4, "whole picture"): the 12 picture-edit tools show their result whole too (w10-fidelity/r18-face pin the line above).
for (const t of SENTENCE_FACE_TYPES) WHOLE_PICTURE_TYPES.add(t);

const ICONS: Record<string, LucideIcon> = {
  palette: Palette, scroll: Scroll, users: Users, 'layout-grid': LayoutGrid,
  image: ImageIcon, clapperboard: Clapperboard, music: Music, film: Film, send: Send,
  upload: Upload, sparkles: Sparkles, droplet: Droplet, fingerprint: Fingerprint,
  quote: Quote, 'pen-line': PenLine, 'message-circle': MessageCircle, 'list-tree': ListTree,
  user: User, contact: Contact, 'map-pin': MapPin, mountain: Mountain, box: Box,
  'list-ordered': ListOrdered, 'gallery-horizontal': GalleryHorizontal,
  'image-plus': ImagePlus, wand: Wand2, maximize: Maximize, sliders: Sliders,
  'file-video': FileVideo, play: Play, move: Move, gauge: Gauge, anchor: Anchor,
  'file-audio': FileAudio, mic: Mic, waves: Waves, 'sliders-horizontal': SlidersHorizontal,
  'clipboard-check': ClipboardCheck, captions: Captions, type: Type, heading: Heading,
  proportions: Proportions, cog: Cog, 'gallery-thumbnails': GalleryThumbnails,
  'file-text': FileText, flask: FlaskConical, pencil: Pencil, boxes: Boxes,
  'image-off': ImageOff, sun: Sun, eraser: Eraser, 'cloud-rain': CloudRain,
  clock: Clock, plus: Plus, moon: Moon,
  // W7 node types (D4-D6): Light Room, Camera Angle, NB3 layers / cut-out / SVG / depth, NB3 edit.
  lamp: Lamp, 'rotate-3d': Rotate3d, layers: Layers, scissors: Scissors, 'pen-tool': PenTool, eye: Eye,
  // W9 Edit family: Time & weather, Restyle (Character & expression uses `user`).
  'cloud-sun': CloudSun, brush: Brush,
};

/** W7 D9: say why a wire was refused, as a toast. */
function explainRefusedWire(args: {
  wireSide: 'in' | 'out';
  wireType: string;
  sourceId: string;
  targetId: string;
  hitSide: 'in' | 'out' | null;
  hitPortId?: string;
}): void {
  const store = usePipelineStore.getState();
  const target = store.nodes.find((item) => item.id === args.targetId);
  const source = store.nodes.find((item) => item.id === args.sourceId);
  const def = target ? PIPELINE_NODE_DEFS[target.type] : undefined;
  if (!target || !def) return;
  const refusal = wireRefusal({
    wireSide: args.wireSide,
    wireType: args.wireType,
    sameNode: args.sourceId === args.targetId,
    targetTitle: displayTitle(target),
    target: nodePorts(target),
    hitSide: args.hitSide,
    hitPortId: args.hitPortId,
    compatible: portsCompatible,
    othersAccept: !!source && linkCandidates(args.wireType, args.wireSide === 'out' ? 'input' : 'output', source.stage).length > 0,
  });
  if (!refusal) return;
  // R12 fix (PWR-11): the same refusal again while its toast is still up replaces it — one message, read once.
  const toasts = useToastStore.getState();
  toasts.toasts.filter((t) => t.title === refusal.title && t.message === refusal.message).forEach((t) => toasts.removeToast(t.id));
  toasts.addToast({ type: 'warning', title: refusal.title, message: refusal.message, duration: 5000 });
  // R13 FX-WIRE PU-J-9: the canvas live region says it too (it still read "Wire started…").
  announce(`${refusal.title}. ${refusal.message}`);
}

function portLook(
  wire: WireHint | null,
  nodeId: string,
  side: 'in' | 'out',
  portId: string,
  portType: string,
  connected: boolean,
): string {
  const live = wire?.nodeId === nodeId && wire.portId === portId && wire.side === side;
  if (live) return styles.portLive;
  if (!wire?.picking) return connected ? styles.portOn : '';
  if (wire.nodeId === nodeId) return styles.portDim;
  const compatible = side === 'in'
    ? wire.side === 'out' && portsCompatible(wire.type, portType)
    : wire.side === 'in' && portsCompatible(portType, wire.type);
  return compatible ? styles.portReady : styles.portDim;
}

/**
 * R17 L3 (GX-4): a folded card's two sockets — every input wire ends at ONE socket on the left edge, every output wire
 * starts at ONE on the right, at header mid-height (geometry.ts `foldedSocketPos` draws the wire ends there). The
 * input socket takes a dropped wire like the add slot (a free compatible input, else the Connect-to chooser); a plain
 * click unfolds the card. The output socket starts a wire from the card's first output.
 */
function FoldedSockets({ node, title, edges, outputs, wire, beginWire, moveWire, endWire, cancelWire }: {
  node: PipelineNode; title: string; edges: ReadonlyArray<{ from: string; to: string }>;
  outputs: ReadonlyArray<{ id: string; type: string; label: string }>; wire: WireHint | null;
  beginWire: (e: React.PointerEvent, side: 'in' | 'out', portId: string, portType: string) => void;
  moveWire: (e: React.PointerEvent) => void; endWire: (e: React.PointerEvent) => void; cancelWire: (e: React.SyntheticEvent) => void;
}) {
  const nIn = foldedSocketCount(node.id, edges, 'in');
  const nOut = foldedSocketCount(node.id, edges, 'out');
  const out = outputs[0];
  const top = FOLDED_SOCKET_Y - 6;
  const ready = wire?.picking && wire.side === 'out' && wire.nodeId !== node.id;
  const inText = `${nIn} in`;
  return (
    <>
      <div
        data-port
        data-folded-socket="in"
        data-node-id={node.id}
        data-port-id={ADD_SLOT_PORT_ID}
        data-port-side="in"
        data-port-type="any"
        data-port-wired={nIn > 0 ? 'true' : 'false'}
        role="button"
        tabIndex={-1}
        className={`${styles.port} ${styles.portIn} ${styles.foldedSocket} ${nIn > 0 ? styles.portOn : ''} ${ready ? styles.portReady : ''}`}
        style={{ top, ['--port-color' as string]: '#a1a1aa' }}
        aria-label={`${nIn} input link${nIn === 1 ? '' : 's'} of ${title} (folded) — drop a link here, or click to unfold`}
        title={`${nIn ? `${nIn} link${nIn === 1 ? '' : 's'} in` : 'No links in'} — ${title} is folded. Drop a link here, or click to unfold.`}
        onPointerDown={(e) => {
          e.stopPropagation();
          // A pending output wire finishes here (click-to-connect); otherwise the click unfolds.
          if (usePipelineStore.getState().pendingEdge?.origin === 'output') beginWire(e, 'in', ADD_SLOT_PORT_ID, 'any');
        }}
        onPointerMove={moveWire}
        onPointerUp={endWire}
        onPointerCancel={cancelWire}
        onClick={(e) => {
          e.stopPropagation();
          if (usePipelineStore.getState().pendingEdge || e.detail >= 2) return;
          usePipelineStore.getState().toggleCardFold(node.id);
        }}
      >
        {nIn > 0 && <span className={styles.portLabel} data-folded-count>{inText}</span>}
      </div>
      <AddSlotChooser nodeId={node.id} top={FOLDED_SOCKET_Y + 10} />
      {out && (
        <div
          data-port
          data-folded-socket="out"
          data-node-id={node.id}
          data-port-id={out.id}
          data-port-side="out"
          data-port-type={out.type}
          data-port-wired={nOut > 0 ? 'true' : 'false'}
          role="button"
          tabIndex={-1}
          className={`${styles.port} ${styles.portOut} ${styles.foldedSocket} ${portLook(wire, node.id, 'out', out.id, out.type, nOut > 0)}`}
          style={{ top, ['--port-color' as string]: PORT_COLORS[out.type] ?? '#8a8aa2' }}
          aria-label={`${out.label} output of ${title} (folded)${nOut ? ` · ${nOut} link${nOut === 1 ? '' : 's'} out` : ''}`}
          title={`${out.label}${nOut ? ` — ${nOut} link${nOut === 1 ? '' : 's'} out` : ''}. Drag to connect an input.`}
          onPointerDown={(e) => beginWire(e, 'out', out.id, out.type)}
          onPointerMove={moveWire}
          onPointerUp={endWire}
          onPointerCancel={cancelWire}
          onContextMenu={cancelWire}
        >
          <span className={styles.portLabel}>{nOut > 0 ? `${nOut} out` : out.label}</span>
        </div>
      )}
    </>
  );
}

export function nodeIcon(name: string, size = 13): React.ReactNode {
  const Icon = ICONS[name] ?? Sparkles;
  return <Icon size={size} />;
}

function friendlyNodeError(error?: string): string {
  if (!error) return 'Generation failed';
  if (/banana2 generation failed|no longer available|model is not available/i.test(error)) {
    return 'Image model unavailable. Generate again — Nano Banana 2 is the model that runs.';
  }
  return error;
}

function importDisplayTitle(
  node: PipelineNode,
  active: PipelineNode['variants'][number] | undefined,
  catalogTitle: string,
): { title: string; subtitle: string } {
  const metaName = typeof active?.meta?.name === 'string' ? active.meta.name : undefined;
  const format = assetFormatLabel(metaName || active?.label, active?.image);
  if (!active?.image || !format) {
    return { title: displayTitle(node), subtitle: 'Bring your own frame' };
  }
  const baseName = String(metaName || active.label || '')
    .replace(/\.[a-z0-9]+$/i, '')
    .trim();
  // Keep a user rename if they moved away from the catalog / Import-* pattern.
  const custom = node.title
    && node.title !== catalogTitle
    && !/^Import(\s|\.|$)/i.test(node.title);
  return {
    // W10: old import nodes read "Import · <kind>" (lib/pipeline/nodeDisplay.ts).
    title: custom ? node.title : isLegacyImportType(node.type) ? displayTitle(node) : `Import .${format.toLowerCase()}`,
    subtitle: baseName || `Bring your own .${format.toLowerCase()}`,
  };
}

// ── R16 FIX K5 / ADV-10: reveal the selected card when the inspector covers it ───────────────────────────────
/** Pointer buttons held anywhere (one capture listener): a reveal never pans the view under a drag. */
let pointersHeld = 0;
let pointerWatch = false;
function watchPointers(): void {
  if (pointerWatch || typeof window === 'undefined') return;
  pointerWatch = true;
  window.addEventListener('pointerdown', () => { pointersHeld += 1; }, true);
  const up = () => { pointersHeld = Math.max(0, pointersHeld - 1); };
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  window.addEventListener('blur', () => { pointersHeld = 0; });
}
// Installed at load: the press that selects the card must already be counted.
watchPointers();
/** Inspector mount + slide. setTimeout, not rAF (a hidden tab never fires rAF). */
const UNCOVER_WAIT_MS = 280;

/**
 * When `on` becomes true (the card was just selected), wait for the inspector, then pan — zoom unchanged — just
 * enough that the card sits inside the free canvas (not under the inspector or the film dock). Waits for any held
 * pointer to be released first, so a press-and-drag on the card is never disturbed. Viewport only: no undo step.
 */
function useUncoverSelected(on: boolean, nodeId: string, cardRef: React.RefObject<HTMLElement>): void {
  useEffect(() => {
    if (!on || typeof window === 'undefined') return undefined;
    watchPointers();
    let timer = 0;
    let tries = 0;
    const check = () => {
      tries += 1;
      if (pointersHeld > 0 && tries < 100) { timer = window.setTimeout(check, 120); return; }
      const el = cardRef.current;
      const root = el?.closest<HTMLElement>('[aria-roledescription="canvas"]');
      if (!el || !root) return;
      const panel = root.parentElement?.querySelector('[data-inspector-panel]');
      if (!panel && tries < 4) { timer = window.setTimeout(check, UNCOVER_WAIT_MS); return; }
      const shift = uncoverShift(el.getBoundingClientRect(), usableCanvasRect(root));
      if (!shift) return;
      const { viewport, setViewport } = usePipelineStore.getState();
      setViewport({ ...viewport, x: viewport.x + shift.dx, y: viewport.y + shift.dy });
    };
    timer = window.setTimeout(check, UNCOVER_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [on, nodeId, cardRef]);
}

/** `:focus-visible` (keyboard focus) on browsers that know it; true elsewhere. */
function safeFocusVisible(el: EventTarget | null): boolean {
  try { return el instanceof Element && el.matches(':focus-visible'); } catch { return true; }
}

/**
 * R15 CR-1 / CS-1 (D2, D6): the subtitle of a card with no card Run — the model it calls (with the fallback wording) or
 * its own subtitle, plus the status the removed Run button used to show. No price here.
 */
function NoRunSubtitle({ node, base, apiKey }: { node: PipelineNode; base: string; apiKey: string }) {
  // R16 STAB-02 (P-WIRE-3): only a run the store is really doing counts — an undone delete brings back `status: 'running'`.
  const running = usePipelineStore((st) => st.runningNodeIds.includes(node.id));
  const blocker = usePipelineStore((st) => runnerOptions(node.type).blocker?.(node, st.nodes, st.edges));
  // R17 L1: Generate's subtitle = status · model, never a price. `pending` (something left to pay = the toolbar would
  // send something) only decides Ready vs Done — a boolean selector, so a price change never re-renders the subtitle.
  const pending = usePipelineStore((st) => (node.type === 'generate' ? (runnerOptions(node.type).estimate?.(node, st.nodes, st.edges)?.runs ?? 0) > 0 : undefined));
  React.useSyncExternalStore(subscribeModelFailures, modelFailuresVersion, modelFailuresVersion);
  // R17 fix-integrate: the header's fix follows what the key serves (same inputs as the face and the panel), live.
  const km = useKeyModels(apiKey || undefined);
  const runs = cardRuns(node);
  const model = runs ? cardModel(node) : undefined;
  const failure = modelFailureFor(node.id);
  const state = deriveRunState({
    runs, running, status: node.status, error: node.error, failure, blockers: blocker ? [blocker] : [],
    hasOutput: node.variants.length > 0, model: model?.apiModel, unreachable: isModelUnreachable(model?.apiModel, apiKey),
  });
  const sub = cardSubtitle({
    base, state, model, answered: state === 'done' ? answeredBy(node, model) : undefined, blocker,
    error: failure?.message ?? node.error, progress: typeof node.progress === 'number' ? node.progress : undefined,
    pending,
    // R17 FIX M10 (panel P2): the header names the SAME single fix as the face.
    fixLabel: state === 'failed:model' ? modelFailureFix(node, { failure, error: node.error, served: km.served, worked: km.worked, apiKey: apiKey || undefined }).fix.label : undefined,
  });
  return (
    <div className={`${styles.nodeSubtitle} ${styles[`subtitle_${sub.tone}`] ?? ''}`} title={sub.title !== sub.text ? sub.title : undefined}
      data-card-subtitle={state} data-card-subtitle-model={model?.apiModel}>
      {sub.text}
      {/* R15 FIX (user report): a card with no model has title === text — the hidden copy made the header read
          "Character Bible — look, references, voice — Character Bible — …". Add only what the visible text lacks. */}
      {sub.title && sub.title !== sub.text && <span className="sr-only">{` — ${sub.title}`}</span>}
    </div>
  );
}

/**
 * R17 L3 (GX-4, reverses R15.2 SP-2): the card's top-left icon FOLDS the card to its header and unfolds it again —
 * on every card, like the group plates' fold icon. State on the icon: raised when open, pressed-in when folded
 * (`aria-expanded`). One undo step per press, labelled "Folded <card>" / "Unfolded <card>" (store `toggleCardFold`).
 * The fit moved to the corner double-click (and the inspector's Fit button).
 */
export function foldIconText(name: string, folded: boolean): { label: string; title: string } {
  return folded
    ? { label: `Unfold ${name}`, title: `Unfold ${name} — show the whole card again` }
    : { label: `Fold ${name} to its header`, title: `Fold ${name} to its header — its links stay connected` };
}

function FoldIconButton({ nodeId, name, icon, size, prompt = false, cardFolded }: {
  nodeId: string; name: string; icon: string; size: number; prompt?: boolean; cardFolded: boolean;
}) {
  const text = foldIconText(name, cardFolded);
  return (
    <button
      type="button"
      data-card-fold={cardFolded ? 'folded' : 'open'}
      className={`${prompt ? styles.scriptNodeIcon : styles.nodeIcon} ${styles.foldIconBtn}`}
      aria-expanded={!cardFolded}
      aria-label={text.label}
      title={text.title}
      // ⇧ / ⌘-press = pick the card (the card's capture handler), never a fold (C11).
      onPointerDown={(e) => { if (!e.shiftKey && !e.metaKey) e.stopPropagation(); }}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        // The 2nd click of a double-click would unfold what the first click folded.
        if (e.shiftKey || e.metaKey || e.detail >= 2) return;
        usePipelineStore.getState().toggleCardFold(nodeId);
        announce(`${cardFolded ? 'Unfolded' : 'Folded'} ${name}.`);
      }}
    >
      {nodeIcon(icon, size)}
      <span className={styles.foldMark} aria-hidden data-fold-mark>{cardFolded ? '▸' : '▾'}</span>
    </button>
  );
}

/**
 * R15.2 CH-13: the inspector header title of a card. A Character's field edits its BIBLE name (the name the card face,
 * card header and Explorer show) and commits on Enter / leaving the field — one labelled undo step, a name another
 * Character has is refused with the reason (BiblePanel `renameFromInspector`); Esc puts the name back. Then the same
 * "#EBE7" chip as the card header. Other cards keep the live title rename.
 */
export function InspectorTitleField({ node, className }: { node: PipelineNode; className?: string }) {
  const shortId = useShortCardId(node.id);
  const isCharacter = node.type === BIBLE_NODE_TYPE;
  const name = isCharacter ? bibleOf(node).name : '';
  const [draft, setDraft] = React.useState<string | null>(null);
  const [problem, setProblem] = React.useState<string | undefined>();
  const skipBlur = React.useRef(false);
  React.useEffect(() => { setDraft(null); setProblem(undefined); }, [node.id]);
  if (!isCharacter) {
    return (
      <input
        className={className}
        aria-label="Node title"
        value={displayTitle(node)}
        onChange={(e) => usePipelineStore.getState().renameNode(node.id, e.target.value)}
      />
    );
  }
  const commit = () => {
    if (draft === null) return;
    // BRK2-09: an emptied field is no edit — the name comes back (castListModel: "an empty name … closes without an edit").
    if (!draft.trim() || draft.trim() === name.trim()) { setDraft(null); setProblem(undefined); return; }
    const refused = renameFromInspector(node.id, draft);
    setProblem(refused);
    if (!refused) setDraft(null);
  };
  return (
    <>
      <input
        className={className}
        aria-label="Character name"
        data-inspector-title
        placeholder="Unnamed character"
        value={draft ?? name}
        aria-invalid={problem ? 'true' : undefined}
        title={problem ?? 'Character name — Enter to rename'}
        onChange={(e) => { setDraft(e.target.value); setProblem(undefined); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); commit(); }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); skipBlur.current = true; setDraft(null); setProblem(undefined); (e.target as HTMLInputElement).blur(); }
        }}
        onBlur={() => { if (skipBlur.current) { skipBlur.current = false; return; } commit(); }}
      />
      <span className={styles.cardIdChip} data-card-id={shortId} title={`Card id ${shortId} — the same id shows on the card and in the Explorer`}>{shortId}</span>
      {problem && <span className="sr-only" role="alert">{problem}</span>}
    </>
  );
}

export interface WireHint {
  nodeId: string;
  portId: string;
  side: 'in' | 'out';
  type: string;
  /** Compatible ports invite a drop while the rubber band is out. */
  picking: boolean;
}

export interface WireDrop {
  clientX: number;
  clientY: number;
  nodeId: string;
  portId: string;
  portType: string;
  side: 'in' | 'out';
}

interface Props {
  node: PipelineNode;
  zoom: number;
  apiKey: string;
  shiftY?: number;
  marked?: boolean;
  /** Place in a closed group: cards overlap so each bottom border still shows. */
  foldIndex?: number;
  foldCount?: number;
  wire?: WireHint | null;
  panKeyRef?: React.MutableRefObject<boolean>;
  onWireMove?: (clientX: number, clientY: number) => void;
  onLinkMenu?: (drop: WireDrop) => void;
  /** W7 D7: the marquee pick (read at press time) — a press on a picked card drags all of them. */
  pickedRef?: React.MutableRefObject<string[]>;
  /** Replace the marquee pick (⇧-press toggles a card; a press on an unpicked card clears it). */
  onPickedChange?: (ids: string[]) => void;
}

/** R17 L4: a corner drag keeps a picture whole; a double-click fits the card to its picture (or to its content). */
const CORNER_LABEL = 'Drag corner to resize · Double-click to fit the card to its picture (or its content)';
const RESIZE_HANDLES: { id: ResizeHandle; corner?: boolean; label: string }[] = [
  { id: 'n', label: 'Drag top edge to resize' },
  { id: 's', label: 'Drag bottom edge to resize' },
  { id: 'e', label: 'Drag right edge to resize' },
  { id: 'w', label: 'Drag left edge to resize' },
  { id: 'nw', corner: true, label: CORNER_LABEL },
  { id: 'ne', corner: true, label: CORNER_LABEL },
  { id: 'sw', corner: true, label: CORNER_LABEL },
  { id: 'se', corner: true, label: CORNER_LABEL },
];

export const PipelineNodeCard: React.FC<Props> = React.memo(function PipelineNodeCard({
  node, zoom, apiKey, shiftY = 0, marked = false, foldIndex, foldCount = 1,
  wire = null, panKeyRef, onWireMove, onLinkMenu, pickedRef, onPickedChange,
}) {
  const def = PIPELINE_NODE_DEFS[node.type];
  const stage = STAGES[knownStage(node.stage, node.type)];
  // Only `selectedId` needs to be a reactive subscription (it drives the
  // `isSelected` render below) — the rest are stable action functions and a
  // click-time-only flag, read live via getState() instead of subscribing.
  // R16 PERF-04 (P-WIRE-2): a boolean per card — selecting card B re-renders A (was selected) and B only.
  const isSelected = usePipelineStore((s) => s.selectedId === node.id);
  const edges = usePipelineStore((s) => s.edges);

  const cardRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  // R16 FIX K5 / ADV-10: a selected Generate is never left under the inspector (its output line names the next file).
  useUncoverSelected(isSelected && node.type === 'generate', node.id, cardRef);
  const dragRef = useRef<{
    startX: number; startY: number; origX: number; origY: number; moved: boolean; x: number; y: number;
    /** W7 D7: every card that moves with this one (null = single-card drag). */
    group: string[] | null; dx: number; dy: number;
  } | null>(null);
  const resizeRef = useRef<{
    handle: ResizeHandle;
    startX: number;
    startY: number;
    orig: { x: number; y: number; w: number; h: number };
    rect: { x: number; y: number; w: number; h: number };
    moved: boolean;
    /** R17 L4: the picture to keep whole during a corner drag (null = free resize). */
    lock?: PictureLock | null;
  } | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const [resizing, setResizing] = React.useState(false);
  const [peekVariantId, setPeekVariantId] = React.useState<string | null>(null);
  // R15 PT-1: a collapsePorts card unrolls its folded inputs while hovered or while focus is inside it.
  const [hovered, setHovered] = React.useState(false);
  const [focusWithin, setFocusWithin] = React.useState(false);
  // R15 CR-1 / CH-1: no Run on the card face (Character, Sheet) → no footer; a registered face fills the body.
  const panelEntry = withSentenceCard(node.type, nodePanelFor(node.type)); // R18 P-FACE-1: Resize registers Card + cardRun:false + Subtitle itself
  const noCardRun = panelEntry?.cardRun === false;
  const faceCard = noCardRun && !!panelEntry?.Card;

  // R12 P1: the Prompt card has the writing face of the former Write Script card (@tag chips, Unroll).
  const isScriptNode = node.type === 'prompt';
  const { parents: scriptParents, rawText: scriptRawText, missingIds: scriptMissingIds } = useParentScripts(node.id);
  const tagPicker = useTagPicker(node.id);
  const [faceUnrolled, setFaceUnrolled] = React.useState(false);
  const faceHasTags = isScriptNode && scriptRawText.includes('@{script:');
  // Transient drag / resize: only this card + EdgeLayer re-render per pointermove.
  const dragX = useDragPreview((s) => (s.id === node.id ? s.x : null));
  const dragY = useDragPreview((s) => (s.id === node.id ? s.y : null));
  const dragW = useDragPreview((s) => (s.id === node.id ? s.w ?? null : null));
  const dragH = useDragPreview((s) => (s.id === node.id ? s.h ?? null : null));
  // W7 D7: a group drag moves every picked card by one shared offset.
  const groupDx = useDragPreview((s) => (s.group && s.group.ids.includes(node.id) ? s.group.dx : null));
  const groupDy = useDragPreview((s) => (s.group && s.group.ids.includes(node.id) ? s.group.dy : null));

  const stored = nodePosition(node);
  const storedSize = nodeSize(node);
  const pos = dragX !== null && dragY !== null
    ? { x: dragX, y: dragY }
    : groupDx !== null && groupDy !== null ? { x: stored.x + groupDx, y: stored.y + groupDy } : stored;
  const size = { w: dragW ?? storedSize.w, h: dragH ?? storedSize.h };
  const active = node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
  const isRunning = node.status === 'running';
  const isCharacter = node.type === BIBLE_NODE_TYPE;
  const shortId = useShortCardId(node.id);
  const waitingPictures = useWaitingPictures(node);
  // R17 L3: folded to its header (a card inside a folded GROUP deck draws the deck instead — deck wins).
  const cardFolded = !!node.cardFolded && foldIndex == null;
  // CH-8: the open connector popover must sit above the cards around this one.
  const connectorOpen = useAddSlotChooser((st) => st.nodeId === node.id);

  const fitRafRef = useRef<number>(0);
  /** R17 integrate: true while the first-picture auto-fit writes into the run's batch undo step (one ⌘Z = run + fit). */
  const joinRunRef = useRef(false);
  useEffect(() => () => { if (fitRafRef.current) cancelAnimationFrame(fitRafRef.current); }, []);

  /**
   * R17 L4: what a picture-keeping fit / resize needs — the picture's natural size (loaded img, else the version's
   * meta) and the card chrome around its picture box, MEASURED in layout px (offset sizes ignore the canvas zoom).
   * Generate draws the picture in its face (`[data-gen-face-picture]`, else the face's largest img); Import in the
   * card's own preview img. null = no whole-picture card / no picture / not drawn.
   */
  const pictureLock = useCallback((): PictureLock | null => {
    if (!WHOLE_PICTURE_TYPES.has(node.type) || !active?.image || node.cardFolded) return null;
    const root = cardRef.current;
    if (!root) return null;
    const face = root.querySelector<HTMLElement>('[data-gen-face], [data-resize-face], [data-sentence-face]');
    let pic: HTMLImageElement | null = null;
    // R17 FIX M6: only the face's own picture counts — never a strip thumbnail (a missing file draws no picture).
    if (face) pic = face.querySelector<HTMLImageElement>('img[data-gen-face-picture], img[data-resize-face-picture], img[data-sentence-face-picture="result"]');
    else pic = imgRef.current;
    if (!pic) return null;
    const img = pic as HTMLImageElement;
    const metaW = typeof active.meta?.width === 'number' ? active.meta.width : typeof active.meta?.originalWidth === 'number' ? active.meta.originalWidth : 0;
    const metaH = typeof active.meta?.height === 'number' ? active.meta.height : typeof active.meta?.originalHeight === 'number' ? active.meta.originalHeight : 0;
    const natural = img.naturalWidth > 0 && img.naturalHeight > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : { w: metaW, h: metaH };
    if (!(natural.w > 0 && natural.h > 0) || root.offsetWidth <= 0) return null;
    return { natural, chromeW: root.offsetWidth - img.offsetWidth, chromeH: root.offsetHeight - img.offsetHeight };
  }, [node.type, node.cardFolded, active?.image, active?.meta]);

  /**
   * R17 FIX M5 (ADV-02): the tallest card a picture fit may make = 80 % of the visible canvas at the current zoom (never
   * below the card's minimum), so header, strip and resize corner stay on screen. undefined = canvas not measured.
   */
  const fitMax = useCallback((): { h: number } | undefined => {
    const root = cardRef.current?.closest<HTMLElement>('[aria-roledescription="canvas"]');
    if (!root) return undefined;
    const view = usableCanvasRect(root);
    const h = visibleFitMaxH(view.bottom - view.top, zoom);
    return h ? { h: Math.max(h, minNodeSize(node).h) } : undefined;
  }, [zoom, node]);

  /**
   * R17 FIX M5 (ADV-02): after a picture fit the card is revealed WHOLE (smallest pan; zoom unchanged) when it was on
   * screen at all — one timer per card, so the settle frames and the batch writes reveal once.
   */
  const revealTimerRef = useRef(0);
  useEffect(() => () => { if (revealTimerRef.current) window.clearTimeout(revealTimerRef.current); }, []);
  const revealWhole = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (revealTimerRef.current) window.clearTimeout(revealTimerRef.current);
    revealTimerRef.current = window.setTimeout(() => {
      revealTimerRef.current = 0;
      const el = cardRef.current;
      const root = el?.closest<HTMLElement>('[aria-roledescription="canvas"]');
      if (!el || !root || pointersHeld > 0) return;
      const card = el.getBoundingClientRect();
      const view = usableCanvasRect(root);
      const onScreen = card.right > view.left && card.left < view.right && card.bottom > view.top && card.top < view.bottom;
      if (!onScreen) return;
      // The pipeline map floats over the canvas' bottom-right: the card's corner + strip must not end under it — above
      // the map when the card fits there, else left of it.
      const map = document.querySelector<HTMLElement>('[class*="_mapFrame"]')?.getBoundingClientRect();
      if (map && map.width > 0 && map.top > view.top && map.left > view.left && card.right > map.left - 8) {
        if (card.height + 48 <= map.top - view.top) view.bottom = Math.min(view.bottom, map.top);
        else if (map.left - view.left >= card.width + 48) view.right = Math.min(view.right, map.left);
      }
      const shift = uncoverShift(card, view);
      if (!shift) return;
      const { viewport, setViewport } = usePipelineStore.getState();
      setViewport({ ...viewport, x: viewport.x + shift.dx, y: viewport.y + shift.dy });
    }, 360);
  }, []);

  /**
   * R15.2 FIX F5: the fit is PLANNED first (pure read of the card + its neighbours), so the header icon can say whether
   * a fit would change anything (measured, never assumed) and a fit that changes nothing writes nothing.
   * `rect` = the first write (text cards settle their exact height one frame later); `moves` = neighbours a face fit
   * nudges; `reset` = no content → back to the default size.
   */
  const planFit = useCallback((): { rect: { x: number; y: number; width: number; height: number }; moves: { id: string; x: number; y: number }[]; mode: 'face' | 'picture' | 'image' | 'text' | 'reset'; kind?: PictureFitKind } | null => {
    const store = usePipelineStore.getState();
    const root = cardRef.current;
    // R17 L4 (GX-3): a card that shows a WHOLE picture (Generate face, Import) fits so its picture box takes the
    // picture's natural ratio (no bands); the chrome around the box is measured, the cards in the way are nudged.
    const lock = pictureLock();
    if (lock) {
      // R17 FIX M5: capped to the visible canvas (ADV-02); `exact` false (1:8, or capped) is said, never claimed (BRK-06).
      const want = pictureFitTarget({ natural: lock.natural, chromeW: lock.chromeW, chromeH: lock.chromeH, current: size, min: minNodeSize(node), max: fitMax() });
      const target = { x: pos.x, y: pos.y, w: want.w, h: want.h };
      const others = store.nodes.filter((n) => n.id !== node.id).map((n) => ({ id: n.id, ...nodePosition(n), ...nodeSize(n) }));
      const moves = nudgeNeighbours({ x: pos.x, y: pos.y, w: size.w, h: size.h }, target, others);
      return { rect: { x: pos.x, y: pos.y, width: want.w, height: want.h }, moves, mode: 'picture', kind: want.kind };
    }
    /** R15 A11: every fit stops before the neighbouring cards (never grows over them). */
    const fitRect = (w: number, h: number) => {
      const others: Rect[] = store.nodes.filter((n) => n.id !== node.id).map((n) => ({ ...nodePosition(n), ...nodeSize(n) }));
      const r = fitWithoutOverlap({ x: pos.x, y: pos.y, w: size.w, h: size.h }, { w, h }, others, minNodeSize(node));
      return { x: r.x, y: r.y, width: r.w, height: r.h };
    };
    if (faceCard) {
      // The face gets its full size (a clamped fit still cut its text); the cards in the way are nudged right / down.
      const want = faceFitSize(size, minNodeSize(node));
      const target = { x: pos.x, y: pos.y, w: want.w, h: want.h };
      const others = store.nodes.filter((n) => n.id !== node.id).map((n) => ({ id: n.id, ...nodePosition(n), ...nodeSize(n) }));
      const moves = nudgeNeighbours({ x: pos.x, y: pos.y, w: size.w, h: size.h }, target, others);
      return { rect: { x: pos.x, y: pos.y, width: want.w, height: want.h }, moves, mode: 'face' };
    }
    const hasScriptContent = isScriptNode && (scriptRawText.trim().length > 0 || scriptParents.length > 0);
    const hasImageContent = !isScriptNode && !!active?.image;
    const hasTextContent = !isScriptNode && !active?.image && !!active?.text?.trim();
    if (!(hasScriptContent || hasImageContent || hasTextContent)) {
      const d = nodeSize({ ...node, width: undefined, height: undefined });
      return { rect: { x: pos.x, y: pos.y, width: d.w, height: d.h }, moves: [], mode: 'reset' };
    }
    if (hasImageContent) {
      const metaW = typeof active?.meta?.width === 'number' ? active.meta.width
        : typeof active?.meta?.originalWidth === 'number' ? active.meta.originalWidth
        : undefined;
      const metaH = typeof active?.meta?.height === 'number' ? active.meta.height
        : typeof active?.meta?.originalHeight === 'number' ? active.meta.originalHeight
        : undefined;
      const imageNaturalW = (imgRef.current && imgRef.current.naturalWidth > 0) ? imgRef.current.naturalWidth : metaW;
      const imageNaturalH = (imgRef.current && imgRef.current.naturalHeight > 0) ? imgRef.current.naturalHeight : metaH;
      if (imageNaturalW && imageNaturalH) {
        const opt = computeOptimalNodeSize(node, { hasContent: true, imageNaturalW, imageNaturalH });
        return { rect: fitRect(opt.w, opt.h), moves: [], mode: 'image' };
      }
    }
    const textSource = isScriptNode ? scriptRawText : (active?.text ?? '');
    const lines = textSource.split('\n');
    const longestChars = Math.max(
      ...lines.map((l) => l.length),
      ...scriptParents.map((p) => p.title.length + 10),
      20,
    );
    const textMaxLinePx = Math.min(400, Math.ceil(longestChars * 7.0));
    const el = isScriptNode
      ? root?.querySelector<HTMLElement>('[role="textbox"]')
      : root?.querySelector<HTMLElement>(`.${styles.previewText}`);
    const opt = computeOptimalNodeSize(node, {
      hasContent: true,
      textMaxLinePx,
      textScrollHeight: el ? el.scrollHeight : 180,
    });
    return { rect: fitRect(Math.min(440, opt.w), opt.h), moves: [], mode: 'text' };
  }, [isScriptNode, faceCard, scriptRawText, scriptParents, active?.image, active?.text, active?.meta, node, pos.x, pos.y, size.w, size.h, pictureLock, fitMax]);

  /**
   * R17 L4: frame 2 of a picture fit — the face's words may re-wrap at the new width, so the chrome is measured again
   * and the height corrected once (same undo group, label kept) until the picture box ratio is within 1 px.
   */
  const settlePictureFit = useCallback((w: number, h: number, relabel = true, joinOnly = false) => {
    if (fitRafRef.current) cancelAnimationFrame(fitRafRef.current);
    const settle = (left: number) => {
      fitRafRef.current = requestAnimationFrame(() => {
        fitRafRef.current = 0;
        const lock = pictureLock();
        if (!lock) { joinRunRef.current = false; return; }
        const want = pictureFitTarget({ natural: lock.natural, chromeW: lock.chromeW, chromeH: lock.chromeH, current: { w, h }, min: minNodeSize(node), max: fitMax() });
        if (Math.abs(want.w - w) < 1 && Math.abs(want.h - h) < 1) { joinRunRef.current = false; return; }
        const store = usePipelineStore.getState();
        const write = () => usePipelineStore.getState().setNodeRect(node.id, { width: want.w, height: want.h });
        // R17 integrate: the first-picture auto-fit stays inside the run's undo step (its settle frames too).
        if (!(joinRunRef.current && store.joinRunStep(node.id, write))) {
          // R17 FIX M5: a batch-follow correction never makes a step of its own (the user edited since → stop).
          if (joinOnly) { joinRunRef.current = false; followRef.current = null; return; }
          write();
          if (relabel) relabelFit(node.id, want.kind);
        }
        if (followRef.current) followRef.current = { w: want.w, h: want.h };
        w = want.w; h = want.h;
        revealWhole();
        if (left > 0) settle(left - 1);
        else joinRunRef.current = false;
      });
    };
    settle(2);
  }, [pictureLock, node, fitMax, revealWhole]);

  const fitToContent = useCallback((by: 'user' | 'auto' = 'user') => {
    if (fitRafRef.current) {
      cancelAnimationFrame(fitRafRef.current);
      fitRafRef.current = 0;
    }
    const plan = planFit();
    // R17 FIX M5 (BRK-06): an inexact picture fit (1:8, capped by the canvas) SAYS so — never a silent "fitted".
    if (by === 'user' && plan?.kind && plan.kind !== 'picture') useToastStore.getState().info(`${cardName(node)}: picture shown whole`, pictureFitNote(plan.kind));
    // F5 / ADV2-16: a fit that changes nothing writes nothing (no step, no "fitted" state).
    if (!plan || !fitChangesSomething(size, { w: plan.rect.width, h: plan.rect.height }, plan.moves)) return;
    const store = usePipelineStore.getState();
    // R15.2 SP-2: remember the free size before this fit (the header icon toggles back to it).
    const before = { width: node.width, height: node.height };
    if (plan.mode === 'face' || plan.mode === 'picture') {
      // Both writes land inside one 160 ms undo group; the nudged neighbours are remembered for "Back to your size".
      const byId = new Map(store.nodes.map((n) => [n.id, n]));
      store.setNodeRect(node.id, plan.rect);
      if (plan.moves.length) usePipelineStore.getState().moveNodes(Object.fromEntries(plan.moves.map((m) => [m.id, { x: m.x, y: m.y }])));
      markFitted(node.id, before, plan.moves.map((m) => ({ id: m.id, from: { x: byId.get(m.id)?.x, y: byId.get(m.id)?.y }, to: { x: m.x, y: m.y } })), plan.mode === 'picture' ? plan.kind ?? 'picture' : 'content');
      if (plan.mode === 'picture') {
        if (followRef.current) followRef.current = { w: plan.rect.width, h: plan.rect.height };
        settlePictureFit(plan.rect.width, plan.rect.height);
        revealWhole();
      }
      return;
    }
    if (plan.mode === 'reset') {
      store.resetNodeSize(node.id);
      markFitted(node.id, before);
      return;
    }
    store.setNodeRect(node.id, plan.rect);
    markFitted(node.id, before);
    if (plan.mode !== 'text') return;
    const min = minNodeSize(node);
    const first = plan.rect;
    const fitRect = (w: number, h: number) => {
      const fresh = usePipelineStore.getState();
      const others: Rect[] = fresh.nodes.filter((n) => n.id !== node.id).map((n) => ({ ...nodePosition(n), ...nodeSize(n) }));
      const r = fitWithoutOverlap({ x: pos.x, y: pos.y, w: size.w, h: size.h }, { w, h }, others, min);
      return { x: r.x, y: r.y, width: r.w, height: r.h };
    };

    // Frame 2: measure true intrinsic post-reflow content height (without flex stretch bias)
    // and settle exact snug card height (coalesces into 1 Undo step).
    fitRafRef.current = requestAnimationFrame(() => {
      fitRafRef.current = 0;
      const liveRoot = cardRef.current;
      const liveEl = isScriptNode
        ? liveRoot?.querySelector<HTMLElement>('[role="textbox"]')
        : liveRoot?.querySelector<HTMLElement>(`.${styles.previewText}`);
      if (!liveRoot || !liveEl) return;
      const chromeH = Math.max(36, Math.ceil(liveRoot.clientHeight - liveEl.clientHeight));
      const prevFlex = liveEl.style.flex;
      const prevHeight = liveEl.style.height;
      liveEl.style.flex = '0 0 auto';
      liveEl.style.height = 'auto';
      const intrinsicH = liveEl.scrollHeight;
      liveEl.style.flex = prevFlex;
      liveEl.style.height = prevHeight;
      const exactH = Math.min(820, Math.max(min.h, chromeH + intrinsicH + 8));
      if (Math.abs(exactH - liveRoot.clientHeight) > 1) {
        usePipelineStore.getState().setNodeRect(node.id, fitRect(first.width, exactH));
        relabelFit(node.id);
      }
    });
  }, [planFit, isScriptNode, node, pos.x, pos.y, size.w, size.h, revealWhole]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * R17 L4 (before-shot J03): the first picture of a run landing on a card whose picture box is a sliver (default size:
   * the face's words take the height → a 3-px preview) fits the card to that picture once — its own labelled step,
   * "Fitted <card> to its picture". Only on the no-picture → picture transition while the card is on screen (a loaded
   * draft is never rewritten). R17 FIX M5: whenever the picture would show bands > 2 px (cardFit `firstPictureFits`;
   * a hand-sized card only below FIRST_PICTURE_SLIVER px).
   */
  // R17 FIX M5: FirstPictureState — 'none' re-arms on every picture → no-picture change (BRK-05: ⌘Z of a run).
  const firstPictureRef = useRef<FirstPictureState>(active?.image ? 'had' : 'none');
  /**
   * R17 FIX M5 (ADV-01): while a run the card auto-fitted keeps adding pictures, the card FOLLOWS: each new picture /
   * new face line (thumbnails row, a different ratio) re-fits inside the run's undo step. Holds the size the follow last
   * wrote; null = not following (a hand resize or any edit since ends it — joinRunStep refuses).
   */
  const followRef = useRef<{ w: number; h: number } | null>(null);
  const tryFirstPictureFit = useCallback(() => {
    if (firstPictureRef.current !== 'waiting') return;
    const lock = pictureLock();
    if (!lock) return; // not drawn / not loaded yet — onLoad tries again
    firstPictureRef.current = 'had';
    const fresh = usePipelineStore.getState().nodes.find((n) => n.id === node.id) ?? node;
    const userSized = isUserSized(fresh);
    if (!userSized) followRef.current = { w: size.w, h: size.h };
    // ADV-01: refit whenever the picture would show bands (> 2 px), not only for a sliver (was: box < 96 px).
    if (!firstPictureFits({ box: { w: size.w - lock.chromeW, h: size.h - lock.chromeH }, natural: lock.natural, userSized })) return;
    // R17 integrate (parent decision): the fit joins the run's batch step when nothing was edited since the first
    // picture landed, so ONE ⌘Z undoes the run and its fit; otherwise it stays its own labelled step.
    joinRunRef.current = true;
    if (!usePipelineStore.getState().joinRunStep(node.id, () => fitToContent('auto'))) {
      joinRunRef.current = false;
      fitToContent('auto');
    } else if (!fitRafRef.current) joinRunRef.current = false; // no settle frame scheduled
  }, [pictureLock, size.w, size.h, fitToContent, node]);
  /** One follow step: re-fit to the shown picture inside the run's step (never a step of its own). */
  const followBatch = useCallback(() => {
    const last = followRef.current;
    if (!last) return;
    const fresh = usePipelineStore.getState().nodes.find((n) => n.id === node.id);
    if (!fresh) { followRef.current = null; return; }
    const now = nodeSize(fresh);
    if (Math.abs(now.w - last.w) >= 1 || Math.abs(now.h - last.h) >= 1) { followRef.current = null; return; } // user resized
    const lock = pictureLock();
    if (!lock) return;
    const want = pictureFitTarget({ natural: lock.natural, chromeW: lock.chromeW, chromeH: lock.chromeH, current: now, min: minNodeSize(node), max: fitMax() });
    if (Math.abs(want.w - now.w) < 1 && Math.abs(want.h - now.h) < 1) return;
    const ok = usePipelineStore.getState().joinRunStep(node.id, () => usePipelineStore.getState().setNodeRect(node.id, { width: want.w, height: want.h }));
    if (!ok) { followRef.current = null; return; }
    followRef.current = { w: want.w, h: want.h };
    joinRunRef.current = true;
    settlePictureFit(want.w, want.h, false, true);
    revealWhole();
  }, [node, pictureLock, fitMax, settlePictureFit, revealWhole]);
  useEffect(() => {
    if (!faceCard || !WHOLE_PICTURE_TYPES.has(node.type)) return;
    firstPictureRef.current = nextFirstPictureState(firstPictureRef.current, !!active?.image);
    if (!active?.image) { followRef.current = null; return; }
    if (firstPictureRef.current !== 'waiting') return;
    const id = requestAnimationFrame(() => tryFirstPictureFit());
    return () => cancelAnimationFrame(id);
  }, [faceCard, node.type, active?.image, tryFirstPictureFit]);
  // The batch keeps landing pictures (and the face gains its thumbnails row): follow until the run ends + one frame.
  const versionCount = node.variants.length;
  useEffect(() => {
    if (!followRef.current || !active?.image) return;
    const id = requestAnimationFrame(() => {
      followBatch();
      if (isRunning || !followRef.current) return;
      followRef.current = null;
      // BRK-06 / ADV-02: the run's own fit could not show the picture band-free (very tall / wide, or the card would
      // be taller than 80 % of the canvas) — say so once, with the way out.
      const lock = pictureLock();
      const fresh = usePipelineStore.getState().nodes.find((n) => n.id === node.id);
      if (!lock || !fresh) return;
      const kind = pictureFitTarget({ natural: lock.natural, chromeW: lock.chromeW, chromeH: lock.chromeH, current: nodeSize(fresh), min: minNodeSize(node), max: fitMax() }).kind;
      if (kind !== 'picture') useToastStore.getState().info(`${cardName(node)}: picture shown whole`, pictureFitNote(kind));
    });
    return () => cancelAnimationFrame(id);
  }, [active?.image, versionCount, isRunning, followBatch, pictureLock, fitMax, node]);
  const onPictureLoad = useCallback(() => { tryFirstPictureFit(); if (followRef.current) followBatch(); }, [tryFirstPictureFit, followBatch]);

  useEffect(() => {
    const onFit = (ev: Event) => {
      const detail = (ev as CustomEvent<{ nodeId?: string }>).detail;
      if (detail?.nodeId === node.id) fitToContent('user');
    };
    window.addEventListener('ars:fit-node-content', onFit);
    return () => window.removeEventListener('ars:fit-node-content', onFit);
  }, [node.id, fitToContent]);

  const handleResizeDown = useCallback((e: React.PointerEvent, handle: ResizeHandle) => {
    if (e.button !== 0 || panKeyRef?.current) return;
    e.stopPropagation();
    e.preventDefault();
    usePipelineStore.getState().select(node.id);
    const orig = { x: pos.x, y: pos.y, w: size.w, h: size.h };
    // R17 L4: a corner drag on a card that shows a whole picture keeps the picture's ratio (measured once, at press).
    const lock = handle.length === 2 ? pictureLock() : null;
    resizeRef.current = { handle, startX: e.clientX, startY: e.clientY, orig, rect: orig, moved: false, lock };
    setResizing(true);
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
  }, [node.id, panKeyRef, pos.x, pos.y, size.w, size.h, pictureLock]);

  const handleResizeMove = useCallback((e: React.PointerEvent) => {
    const r = resizeRef.current;
    if (!r) return;
    e.stopPropagation();
    const dx = (e.clientX - r.startX) / zoom;
    const dy = (e.clientY - r.startY) / zoom;
    if (!r.moved && Math.hypot(dx, dy) < 2) return;
    r.moved = true;
    // ⇧ = free resize (the escape from the picture lock; it locks the card's own ratio as before on other cards).
    const next = r.lock && !e.shiftKey
      ? resizeKeepingPicture(r.orig, r.handle, dx, dy, minNodeSize(node), r.lock)
      : computeResizedRect(r.orig, r.handle, dx, dy, minNodeSize(node), e.shiftKey && !r.lock);
    r.rect = next;
    setDragPreview(node.id, next.x, next.y, next.w, next.h);
  }, [node, zoom]);

  const handleResizeUp = useCallback((e: React.PointerEvent) => {
    const r = resizeRef.current;
    if (!r) return;
    e.stopPropagation();
    resizeRef.current = null;
    setResizing(false);
    if (r.moved) {
      usePipelineStore.getState().setNodeRect(node.id, {
        x: r.rect.x,
        y: r.rect.y,
        width: r.rect.w,
        height: r.rect.h,
      });
      // R15.2 SP-2: a manual resize ends the fitted state (same undo step as the resize).
      clearFitMemory(node.id);
      // R17 L4: the face's words re-wrap at the new width (chrome changes) — re-measure and keep the picture whole.
      if (r.lock) settlePictureFit(r.rect.w, r.rect.h, false);
    }
    clearDragPreview();
  }, [node.id, settlePictureFit]);

  /** ⇧-press toggles this card in the pick and starts no drag (P-ux-1 rule 3). */
  const togglePick = useCallback(() => {
    if (!onPickedChange) return;
    const store = usePipelineStore.getState();
    const picked = pickedRef?.current ?? [];
    const base = picked.length > 0 ? picked : store.selectedId && store.selectedId !== node.id ? [store.selectedId] : [];
    const next = base.includes(node.id) ? base.filter((id) => id !== node.id) : [...base, node.id];
    onPickedChange(next);
    store.select(null);
    return next;
  }, [node.id, pickedRef, onPickedChange]);

  /**
   * R13 FX-WIRE DF6 / PU-J-1: X toggles the pick of the card that holds focus (port, card face) — the keyboard twin
   * of ⇧-click, then F sends the pick to a Film. Text fields, the layers list and a Film band keep their own keys.
   */
  const pickOnXKey = useCallback((e: React.KeyboardEvent) => {
    if (e.key.toLowerCase() !== 'x' || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.repeat || !onPickedChange) return;
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, select, [contenteditable="true"], [data-layer-tree], [data-film-band]')) return;
    e.preventDefault();
    e.stopPropagation();
    const next = togglePick();
    if (!next) return;
    const title = node.title || def.title;
    announce(`${title} ${next.includes(node.id) ? 'picked' : 'unpicked'} · ${next.length} picked. Press F to add them to a film.`);
  }, [node.id, node.title, def.title, onPickedChange, togglePick]);

  /**
   * R12 fix PWR-3: ⇧-press picks from anywhere on the face — title field and text included — before those controls
   * take the press. Ports, resize handles and buttons keep their own action; text being edited keeps ⇧-click
   * (extend the text selection).
   */
  const pickOnShiftPress = useCallback((e: React.PointerEvent) => {
    if (!e.shiftKey || e.button !== 0 || !onPickedChange) return;
    const target = e.target as HTMLElement;
    // C11: the header icon is a button, but a ⇧-press on it picks the card (the icon itself ignores ⇧-clicks).
    if (target.closest('[data-port], [data-resize-handle], button, select, a') && !target.closest('[data-card-fold]')) return;
    const editable = target.closest<HTMLElement>('input, textarea, [contenteditable="true"]');
    if (editable && editable.contains(document.activeElement)) return;
    e.preventDefault();
    e.stopPropagation();
    togglePick();
  }, [onPickedChange, togglePick]);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-port], [data-deck], [data-resize-handle], [data-script-editor], [data-node-title-input], button, input, textarea, [contenteditable="true"]')) return;
    e.stopPropagation();
    const store = usePipelineStore.getState();
    const picked = pickedRef?.current ?? [];
    if (e.shiftKey && onPickedChange) {
      togglePick();
      return;
    }
    // A press on a picked card drags the whole pick and leaves the selection as it is (rule 1);
    // a press on any other card drops the pick and drags that card alone (rule 2).
    const group = dragSet(node.id, picked, (id) => store.nodes.some((item) => item.id === id));
    if (!group) {
      if (picked.length > 0) onPickedChange?.([]);
      store.select(node.id);
    }
    dragRef.current = {
      startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y, moved: false, x: pos.x, y: pos.y,
      group, dx: 0, dy: 0,
    };
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  }, [node.id, pos.x, pos.y, pickedRef, onPickedChange, togglePick]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / zoom;
    const dy = (e.clientY - d.startY) / zoom;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (d.group) {
      // Group drag: one preview write per move for all picked cards; no lane insertion (free moves).
      // draggingId hides the selection bar; set directly so no lane is compacted around one card.
      if (!d.moved) {
        usePipelineStore.setState({ draggingId: node.id });
        setDragging(true);
      }
      d.moved = true;
      d.dx = dx;
      d.dy = dy;
      setGroupDragPreview(d.group, dx, dy);
      return;
    }
    if (!d.moved) usePipelineStore.getState().setDraggingNode(node.id);
    if (!d.moved) setDragging(true);
    d.moved = true;
    const x = d.origX + dx;
    const y = d.origY + dy;
    d.x = x;
    d.y = y;
    // Transient update: the card and its wires follow; the store is written on pointerup.
    setDragPreview(node.id, x, y);
    const fresh = usePipelineStore.getState();
    const cx = x + size.w / 2;
    const cy = y + size.h / 2;
    const frames = visibleLaneFrames(fresh.nodes, {
      collapsed: fresh.collapsedStages,
      pinned: fresh.openStages,
      excludeId: node.id,
      growStage: fresh.dragOverStage,
    });
    const stage = stageAtPoint(cx, cy, frames, NODE_H * 0.35);
    if (!stage || fresh.collapsedStages.includes(stage)) {
      fresh.setDragTarget(stage, stage ? laneMembers(fresh.nodes.filter((item) => item.id !== node.id), stage).length : null);
      return;
    }
    const count = laneMembers(fresh.nodes.filter((item) => item.id !== node.id), stage).length;
    fresh.setDragTarget(stage, insertionIndex(cy, count, LANE_HEADER, NODE_H, NODE_GAP));
  }, [node.id, zoom, size.w, size.h]);

  /** The last press was a drag: its click must not open the picture chooser. */
  const draggedRef = useRef(false);
  const handlePointerUp = useCallback(() => {
    const drag = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    draggedRef.current = !!drag?.moved;
    if (drag?.group) {
      const store = usePipelineStore.getState();
      if (!drag.moved) {
        // A click (no move) on a picked card collapses the pick to this card and opens it (P-ux-7).
        onPickedChange?.([]);
        store.select(node.id);
        return;
      }
      // ONE write for all cards → one undo step; lanes close the gaps in the same undo window.
      store.moveNodes(groupMoveTargets(store.nodes, drag.group, drag.dx, drag.dy, nodePosition));
      store.compactLanes();
      clearDragPreview();
      usePipelineStore.setState({ draggingId: null });
      return;
    }
    if (!drag?.moved) return;
    // One store write per drag: commit the final position, then settle it.
    usePipelineStore.getState().setNodePosition(node.id, drag.x, drag.y);
    clearDragPreview();
    settleNode(node.id);
  }, [node.id, onPickedChange]);

  const wireRef = useRef<{
    x: number;
    y: number;
    dragged: boolean;
    mode: 'start' | 'complete';
    side: 'in' | 'out';
    portId: string;
    portType: string;
  } | null>(null);

  const beginWire = useCallback((event: React.PointerEvent, side: 'in' | 'out', portId: string, portType: string) => {
    if (event.button !== 0 || panKeyRef?.current) return;
    event.stopPropagation();
    const store = usePipelineStore.getState();
    const pending = store.pendingEdge;
    const completing = pending
      && ((side === 'in' && pending.origin === 'output') || (side === 'out' && pending.origin === 'input'));
    wireRef.current = {
      x: event.clientX,
      y: event.clientY,
      dragged: false,
      mode: completing ? 'complete' : 'start',
      side,
      portId,
      portType,
    };
    if (!completing) store.startEdge(node.id, portId, portType, side);
    onWireMove?.(event.clientX, event.clientY);
    try { (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); } catch { /* pointer already gone */ }
  }, [node.id, onWireMove, panKeyRef]);

  const moveWire = useCallback((event: React.PointerEvent) => {
    const gesture = wireRef.current;
    if (!gesture) return;
    if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) >= 4) gesture.dragged = true;
    onWireMove?.(event.clientX, event.clientY);
  }, [onWireMove]);

  const endWire = useCallback((event: React.PointerEvent) => {
    const gesture = wireRef.current;
    wireRef.current = null;
    if (!gesture) return;
    try { (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId); } catch { /* already released */ }
    const store = usePipelineStore.getState();
    const pending = store.pendingEdge;
    if (!pending) return;
    // R15.2 CH-8: a "Can add" row of the input connector takes a wire like the port it names.
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-port], [data-connector-drop]');
    const hitNode = hit?.getAttribute('data-node-id') ?? '';
    const hitSide = hit?.getAttribute('data-port-side');
    const hitPort = hit?.getAttribute('data-port-id') ?? '';
    const hitType = hit?.getAttribute('data-port-type') ?? '';
    // The wire's own end: an output-started wire carries its output; an input-started one waits for an output.
    const wireSide: 'in' | 'out' = pending.origin === 'output' ? 'out' : 'in';
    const sourceId = pending.origin === 'output' ? pending.from : pending.to ?? '';
    if (hit && hitNode && (hitSide === 'in' || hitSide === 'out') && (gesture.dragged || gesture.mode === 'complete')) {
      // R12 A1: the add slot routes the wire to a free compatible input (or opens the chooser).
      if (hitPort === ADD_SLOT_PORT_ID) {
        if (routeDroppedWire(hitNode) === 'none') {
          store.cancelEdge();
          if (hitNode !== sourceId) explainRefusedWire({ wireSide, wireType: pending.portType, sourceId, targetId: hitNode, hitSide: null });
        }
        return;
      }
      const linked = store.completeEdge(hitNode, hitPort, hitType, hitSide);
      // R16 GN-1: say where it landed (a picture's role), never silently.
      if (linked && pending.origin === 'output') announceLanding(hitNode, pending.from, hitPort);
      if (!linked && hitNode !== sourceId) {
        explainRefusedWire({ wireSide, wireType: pending.portType, sourceId, targetId: hitNode, hitSide, hitPortId: hitPort });
      }
      return;
    }
    if (!gesture.dragged) return;
    const card = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-node]');
    if (card) {
      // R12 A1: on an adaptive card (Generate) the body takes the wire like its add slot.
      const bodyId = card.getAttribute('data-node-id') ?? '';
      const bodyNode = store.nodes.find((n) => n.id === bodyId);
      if (bodyNode && isAdaptiveType(bodyNode.type) && routeDroppedWire(bodyId) !== 'none') return;
      store.cancelEdge();
      // Dropped on a card body: explain only when that card has no port that could take this wire.
      const cardId = card.getAttribute('data-node-id') ?? '';
      if (cardId && cardId !== sourceId) {
        explainRefusedWire({ wireSide, wireType: pending.portType, sourceId, targetId: cardId, hitSide: null });
      }
      return;
    }
    onLinkMenu?.({
      clientX: event.clientX,
      clientY: event.clientY,
      nodeId: node.id,
      portId: gesture.portId,
      portType: gesture.portType,
      side: gesture.side,
    });
  }, [node.id, onLinkMenu]);

  const cancelWire = useCallback((event: React.SyntheticEvent) => {
    if (!wireRef.current) return;
    event.preventDefault();
    wireRef.current = null;
    usePipelineStore.getState().cancelEdge();
  }, []);

  /** R12 fix A1: the card's ports are one tab stop (roving); this is the index of the port that holds it. */
  const [portFocus, setPortFocus] = React.useState(0);

  /**
   * R12 fix A1 — keyboard wiring on a focused port: arrows move between this card's ports; Enter / Space starts a
   * wire, finishes the pending one, or — on the port the wire started from — opens the link wheel (cards to add).
   */
  const portKeyDown = useCallback((
    event: React.KeyboardEvent<HTMLElement>, side: 'in' | 'out', portId: string, portType: string, portLabel: string,
  ) => {
    const list = [...(cardRef.current?.querySelectorAll<HTMLElement>('[data-port]') ?? [])];
    const step = portKeyStep(event.key, list.indexOf(event.currentTarget), list.length);
    if (step !== null) {
      event.preventDefault();
      event.stopPropagation();
      setPortFocus(step);
      list[step]?.focus({ preventScroll: true });
      return;
    }
    if ((event.key !== 'Enter' && event.key !== ' ') || portId === ADD_SLOT_PORT_ID) return;
    event.preventDefault();
    event.stopPropagation();
    const store = usePipelineStore.getState();
    const pending = store.pendingEdge;
    const box = event.currentTarget.getBoundingClientRect();
    const canvas = event.currentTarget.closest<HTMLElement>('[role="region"]')?.getBoundingClientRect() ?? box;
    const freeEnd = keyboardWheelPoint({ x: box.left + box.width / 2, y: box.top + box.height / 2 }, side, canvas);
    const title = displayTitle(node);
    const end = pendingWireEnd(pending);
    if (end && end.nodeId === node.id && end.portId === portId && end.side === side) {
      onLinkMenu?.({ clientX: freeEnd.x, clientY: freeEnd.y, nodeId: node.id, portId, portType, side });
      return;
    }
    if (pending && portKeyAction(pending, side) === 'complete') {
      const wireSide: 'in' | 'out' = pending.origin === 'output' ? 'out' : 'in';
      const sourceId = pending.origin === 'output' ? pending.from : pending.to ?? '';
      if (store.completeEdge(node.id, portId, portType, side)) {
        if (pending.origin === 'output') announceLanding(node.id, pending.from, portLabel);
        else announce(`Connected to ${title} · ${portLabel}.`);
      }
      else if (node.id !== sourceId) explainRefusedWire({ wireSide, wireType: pending.portType, sourceId, targetId: node.id, hitSide: side, hitPortId: portId });
      return;
    }
    store.startEdge(node.id, portId, portType, side);
    onWireMove?.(freeEnd.x, freeEnd.y);
    // R16 A11Y-07: the words match the keys — Tab lands on each card's input that suits this wire (Pictures for a picture).
    announce(side === 'out'
      ? `Wire started from ${title} · ${portLabel}. Tab to a card: focus lands on its input for this wire; arrow keys move between its ports; Enter connects. Enter here again lists cards to add; Escape cancels.`
      : `Wire started from ${title} · ${portLabel}. Tab to a card and use the arrow keys to reach an output port; Enter connects. Enter here again lists cards to add; Escape cancels.`);
  }, [node, onLinkMenu, onWireMove]);

  if (!def) return null;

  const picture = isImportPictureNode(node.type);
  const emptyPicture = picture && !node.variants.some((v) => v.image);
  const folded = foldIndex != null;
  const fold = folded ? collapsedStack(foldCount)[foldIndex!] : null;
  const portConnected = (side: 'in' | 'out', portId: string) => edges.some((edge) => (
    side === 'in' ? edge.to === node.id && edge.toPort === portId : edge.from === node.id && edge.fromPort === portId
  ));
  /** R15.2 CH-8: who a wired port talks to ("Portrait_Louis…, Sheet 1"), for its hover title. Read at render only. */
  const wiredSources = (side: 'in' | 'out', portId: string) => {
    const all = usePipelineStore.getState().nodes;
    const ids = edges.filter((e) => (side === 'in' ? e.to === node.id && e.toPort === portId : e.from === node.id && e.fromPort === portId))
      .map((e) => (side === 'in' ? e.from : e.to));
    return ids.map((id) => { const n = all.find((x) => x.id === id); return n ? cardName(n) : 'a deleted card'; }).join(', ');
  };

  // Buried versions sit under the front card; expand fans the whole list.
  const buriedVariants = folded || cardFolded
    ? []
    : node.variants.filter((v) => v.id !== (active?.id ?? node.activeVariantId));
  const stackOpen = !!node.deckOpen && buriedVariants.length > 0;
  // Collapsed preview keeps every buried picture: each one needs its own border strip.
  const stackCards = buriedVariants;
  const deckRise = stackOpen ? 0 : collapsedDeckRise(stackCards.length);
  const peekVariant = !stackOpen && peekVariantId ? stackCards.find((v) => v.id === peekVariantId) : undefined;
  const canFanStack = picture && buriedVariants.length > 0 && !folded;
  // R15.2 CH-13 / CH-9b: a Character shows its own name (+ the id chip) and its status as the subtitle.
  const importLabels = picture
    ? importDisplayTitle(node, active, def.title)
    : isCharacter
      ? { title: cardName(node), subtitle: characterStatus(bibleOf(node), waitingPictures) }
      : { title: displayTitle(node), subtitle: def.subtitle };
  const ports = nodePorts(node);
  // R15 PT-1: hover / focus unrolls the folded inputs BELOW the at-rest rows (wire ends and card height never move).
  const collapse = !folded && collapsesPorts(node.type);
  const wiredHere = wiredInputIds(node.id, edges);
  const pendingLook = wire?.picking ? { side: wire.side, type: wire.type } : null;
  const inRows = inputRows(node, wiredHere, pendingLook, { unrolled: collapse && (hovered || focusWithin || connectorOpen) });
  // R16 A11Y-07: while another card's output wire is pending, the card's Tab stop sits on the input that suits it.
  const wireTabRow = pendingLook && wire?.nodeId !== node.id && !folded && !focusWithin
    ? pendingTabRow(node, inRows, wiredHere, pendingLook) : -1;
  /** Roving tab stop over inputs (rows) then outputs (R12 fix A1). */
  const portTabStop = wireTabRow >= 0 ? wireTabRow : Math.min(portFocus, inRows.length + ports.outputs.length - 1);
  const cardTitle = cardName(node);

  return (
    <div
      ref={cardRef}
      data-node
      data-node-id={node.id}
      data-family={cardFamilies(node).accent}
      data-folded-card={folded ? '' : undefined}
      data-card-folded={cardFolded ? 'true' : undefined}
      data-stack-open={stackOpen ? 'true' : undefined}
      className={[
        styles.nodeWrap,
        picture ? styles.nodePicture : '',
        isSelected ? styles.nodeSelected : '',
        marked ? styles.nodePicked : '',
        isRunning ? styles.nodeRunning : '',
        node.status === 'error' ? styles.nodeError : '',
        dragging || resizing ? styles.dragging : '',
        folded ? styles.nodeFolded : '',
        cardFolded ? styles.nodeCardFolded : '',
        noCardRun ? styles.nodeNoRun : '',
        faceCard ? styles.nodeFaceCard : '',
      ].join(' ')}
      data-ports-unrolled={collapse ? (hovered || focusWithin || connectorOpen ? 'true' : 'false') : undefined}
      onPointerEnter={collapse ? () => setHovered(true) : undefined}
      onPointerLeave={collapse ? () => setHovered(false) : undefined}
      // Keyboard focus only (a mouse press focuses the card too — that must not pin the unrolled rows open).
      onFocus={collapse ? (e) => { if (safeFocusVisible(e.target)) setFocusWithin(true); } : undefined}
      onBlur={collapse ? (e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusWithin(false);
      } : undefined}
      style={{
        left: fold ? LANE_PAD_X + fold.shiftX : pos.x,
        top: fold ? fold.top : pos.y + shiftY,
        width: folded ? NODE_W : size.w,
        height: folded ? NODE_H : size.h,
        zIndex: fold ? foldCount - foldIndex! : (resizing || connectorOpen ? 50 : peekVariantId ? 45 : isSelected ? 20 : 10),
        ['--stage-color' as string]: stage.color,
        ['--family-color' as string]: cardFamilies(node).color,
        ['--family-gradient' as string]: cardFamilies(node).gradient,
        ['--fold-alpha' as string]: fold ? String(fold.alpha) : undefined,
      }}
      role="group"
      aria-label={cardGroupLabel({ title: cardTitle, typeTitle: def.title })}
      aria-current={isSelected ? 'true' : undefined}
      tabIndex={-1}
      onPointerDownCapture={pickOnShiftPress}
      onKeyDown={pickOnXKey}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onClick={(e) => {
        // An empty import node opens the picture chooser on a plain click (not after a drag).
        if (!emptyPicture || draggedRef.current) return;
        if ((e.target as HTMLElement).closest('[data-port], [data-deck], [data-deck-card], [data-resize-handle], button')) return;
        requestImport(node.id, 'files');
      }}
      title={emptyPicture ? 'Click to choose pictures' : undefined}
    >
      {/* Interactive version stack — hover a border strip to see that picture; click brings it to front */}
      {stackCards.map((variant, i) => {
        const peek = peekVariantId === variant.id;
        const stepX = Math.min(56, Math.max(28, Math.round(size.w * 0.14)));
        const stepY = 18;
        const fan = stackOpen ? { x: (i + 1) * stepX, y: -(i + 1) * stepY } : collapsedDeckOffset(i, stackCards.length);
        // Expanded fan still pulls the hovered card. Collapsed strips stay put so the cursor can cross to the next border.
        const pullX = stackOpen && peek ? fan.x + 12 : fan.x;
        const pullY = stackOpen && peek ? fan.y - 10 : fan.y;
        const scale = stackOpen ? 0.92 : 1;
        return (
          <button
            key={variant.id}
            type="button"
            data-deck-card
            className={styles.deckCard}
            data-peek={peek ? 'true' : undefined}
            title={`Show ${variant.label || `version ${variant.version ?? i + 1}`}`}
            aria-label={`Bring ${variant.label || `version ${variant.version ?? i + 1}`} to front`}
            style={{
              transform: `translate(${pullX}px, ${pullY}px) scale(${scale})`,
              opacity: stackOpen ? 0.95 : 1,
              // Front card stays above the stack; only a hovered peek rises over it.
              zIndex: stackOpen && peek ? 5 : stackOpen ? 0 : -1 - i,
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerEnter={() => setPeekVariantId(variant.id)}
            onPointerLeave={(e) => {
              const next = e.relatedTarget as HTMLElement | null;
              if (next?.closest?.('[data-deck-card]')) return;
              setPeekVariantId((cur) => (cur === variant.id ? null : cur));
            }}
            onClick={(e) => {
              e.stopPropagation();
              usePipelineStore.getState().selectVariant(node.id, variant.id);
              setPeekVariantId(null);
            }}
          >
            {variant.image ? (
              <img src={variant.image} alt="" draggable={false} />
            ) : (
              <span className={styles.deckCardLabel}>{variant.label || `v${variant.version ?? i + 1}`}</span>
            )}
            {stackOpen && (
              <span className={styles.deckCardLabel}>{variant.label || `v${variant.version ?? i + 1}`}</span>
            )}
          </button>
        );
      })}
      {/* Hovered border: the picture sits to the side (opposite axis from the upward fan) so the strips stay free. */}
      {peekVariant?.image && (
        <div
          className={styles.deckPeek}
          data-deck-peek
          aria-hidden
          style={{ ['--deck-rise' as string]: `${deckRise}px` }}
        >
          <img src={peekVariant.image} alt="" draggable={false} />
        </div>
      )}

      <div className={styles.node} style={{ zIndex: 2 }}>
        {isScriptNode ? (
          <>
            <div className={styles.scriptNodeHeader}>
              <FoldIconButton nodeId={node.id} name={cardTitle} icon={def.icon} size={12} prompt cardFolded={cardFolded} />
              <input
                type="text"
                data-node-title-input
                className={styles.scriptNodeTitleInput}
                value={node.title}
                aria-label="Prompt title"
                placeholder="Prompt title…"
                onPointerDown={(e) => { e.stopPropagation(); usePipelineStore.getState().select(node.id); }}
                onClick={(e) => { e.stopPropagation(); usePipelineStore.getState().select(node.id); }}
                onFocus={() => usePipelineStore.getState().select(node.id)}
                onKeyDown={(e) => e.stopPropagation()}
                onChange={(e) => usePipelineStore.getState().renameNode(node.id, e.target.value)}
              />
              {isRunning && <Loader2 size={12} className={styles.spin} aria-label="Generating" />}
              {faceHasTags && (
                <button
                  type="button"
                  className={styles.scriptHeaderBtn}
                  data-face-unroll
                  aria-pressed={faceUnrolled}
                  title={faceUnrolled ? 'Back to editing (chips)' : 'Unroll: show the full text, part by part'}
                  aria-label={faceUnrolled ? 'Collapse the unrolled prompt' : 'Unroll the prompt'}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); setFaceUnrolled(!faceUnrolled); }}
                >
                  <ListTree size={11} />
                </button>
              )}
              <button
                type="button"
                data-deck
                className={styles.scriptDeckBtn}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); usePipelineStore.getState().openInspectorTab(node.id, 'layers'); }}
                title="Open Versions & @Tags in Inspector"
              >
                <Layers size={10} />
                {node.variants.length > 0 ? node.variants.length : '+'}
              </button>
            </div>

            {(() => { const CardNote = folded || cardFolded ? undefined : cardNoteFor(node.type); return CardNote ? <CardNote node={node} /> : null; })()}
            {!cardFolded && <div className={styles.scriptNodeBody}>
              {node.status === 'error' && (
                <div className={styles.scriptErrorBanner}>{friendlyNodeError(node.error)}</div>
              )}
              {faceUnrolled && faceHasTags ? (
                <PromptUnrolled text={scriptRawText} ownerId={node.id} className={promptStyles.faceUnroll} />
              ) : (
                <ScriptTagEditor
                  value={scriptRawText}
                  parents={scriptParents}
                  missingIds={scriptMissingIds}
                  findTagCandidates={tagPicker.findTagCandidates}
                  onPickTag={tagPicker.onPickTag}
                  variant="node"
                  ariaLabel={`Write the prompt directly in ${node.title}`}
                  onFocusNode={() => usePipelineStore.getState().select(node.id)}
                  onChange={(next) => writeCardText(node.id, next)}
                  onDisconnectParent={(parentId) => untagCard(node.id, parentId)}
                />
              )}
            </div>}
          </>
        ) : (
          <>
            <div className={styles.nodeHeader}>
              {!folded && <FoldIconButton nodeId={node.id} name={cardTitle} icon={def.icon} size={13} cardFolded={cardFolded} />}
              {folded && <div className={styles.nodeIcon}>{nodeIcon(def.icon, 13)}</div>}
              <div className={styles.nodeTitleBox}>
                <div className={styles.nodeTitle} data-card-title>
                  {isCharacter ? (
                    <>
                      <span className={styles.nodeTitleName}>{importLabels.title}</span>
                      <span className={styles.cardIdChip} data-card-id={shortId} title={`Card id ${shortId} — the same id shows in the inspector and the Explorer`}>
                        <span className="sr-only"> · </span>{shortId}
                      </span>
                    </>
                  ) : importLabels.title}
                </div>
                {node.type === 'import' ? null
                  : panelEntry?.Subtitle && !folded
                  ? <panelEntry.Subtitle node={node} className={styles.nodeSubtitle} />
                  : noCardRun
                  ? <NoRunSubtitle node={node} base={importLabels.subtitle} apiKey={apiKey} />
                  : <div className={styles.nodeSubtitle}>{importLabels.subtitle}</div>}
              </div>
              {canFanStack && (
                <button
                  type="button"
                  className={styles.scriptHeaderBtn}
                  title={stackOpen ? 'Collapse version stack' : 'Expand version stack'}
                  aria-label={stackOpen ? 'Collapse version stack' : 'Expand version stack'}
                  aria-pressed={stackOpen}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    usePipelineStore.getState().toggleDeck(node.id);
                  }}
                >
                  {stackOpen ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
                </button>
              )}
              {isRunning && (
                <span className={styles.nodeStatus}>
                  <Loader2 size={13} className={styles.spin} aria-label="Generating" />
                </span>
              )}
            </div>
            {(() => { const CardNote = folded || cardFolded ? undefined : cardNoteFor(node.type); return CardNote ? <CardNote node={node} /> : null; })()}

            {!cardFolded && <div className={styles.nodePreview}>
              {/* R13 DF8: the Film face draws everything; no "Not generated yet" / cut-list text behind it. */}
              {node.type === 'film' ? null : emptyPicture ? (
                <div className={importStyles.cardEmpty} data-import-empty>
                  <ImagePlus size={20} />
                  <span>Click to choose pictures, or drop them here</span>
                  <span className={importStyles.cardButtons}>
                    <button type="button" className={styles.layerAddBtn} onClick={(e) => { e.stopPropagation(); requestImport(node.id, 'files'); }}>
                      Pictures…
                    </button>
                    <button type="button" className={styles.layerAddBtn} onClick={(e) => { e.stopPropagation(); requestImport(node.id, 'folder'); }}>
                      Folder…
                    </button>
                  </span>
                </div>
              ) : active?.image ? (
                <>
                  {/* Import / Generate show the WHOLE picture (portraits were cropped to a band across the eyes). */}
                  <img ref={imgRef} src={active.image} alt={node.title} draggable={false} onLoad={onPictureLoad}
                    data-fit={WHOLE_PICTURE_TYPES.has(node.type) ? 'contain' : undefined}
                    style={WHOLE_PICTURE_TYPES.has(node.type) ? { objectFit: 'contain' } : undefined} />
                  <LayerOverlay variant={active} />
                  {/* R17 FACE (L7): the Generate face draws its own results strip (GenerateVersionStrip). */}
                  {!folded && !SENTENCE_FACE_TYPES.has(node.type) && node.type !== 'generate' && node.type !== RESIZE_TYPE && node.type !== 'cut' && <VersionScrubber node={node} active={active} />}
                  {picture && (
                    <button type="button" className={importStyles.cardAdd} title="Add more pictures or a folder (in the inspector)"
                      onClick={(e) => { e.stopPropagation(); requestImport(node.id, 'files'); }}>
                      <Plus size={10} /> Add
                    </button>
                  )}
                </>
              ) : active?.text ? (
                <div className={styles.previewText}>{active.text}</div>
              ) : node.status === 'error' && !faceCard ? (
                <div className={styles.errorText}>{friendlyNodeError(node.error)}</div>
              ) : faceCard ? null : (
                <div className={styles.previewEmpty}>
                  <ImageOff size={16} />
                  <span>
                    {def.specOnly ? def.specOnly
                      : def.type === 'image-import' || def.type === 'moodboard-import' ? 'Drop a picture here, or import in inspector'
                      : def.execution === 'import' ? 'Import in inspector'
                      : def.execution === 'author' ? 'Open the inspector to make it'
                      : def.execution === 'manual' ? 'Author in inspector'
                      : def.execution === 'expand' ? 'Choose pictures in the inspector'
                      : 'Not generated yet'}
                  </span>
                </div>
              )}
              {(() => {
                // Picture imports dock the face UNDER the preview so the strip never covers the image.
                const Face = folded || (node.type === 'import' && !!active?.image) ? undefined : panelEntry?.Card;
                return Face ? <Face node={node} active={active} /> : null;
              })()}
              {/* R15 CS-1 / CH-1: no footer on cards without a card Run — the versions badge sits inside the picture / face,
                  with its meaning written out ("1 version"). */}
              {noCardRun && !picture && node.type !== 'import' && !folded && (
                <button
                  type="button"
                  data-deck
                  data-preview-badge
                  // R15 FIX ADV-05: with 2+ pictured versions the version strip ("1/2 · name · This one | All") fills the
                  // preview's bottom edge — the badge moves to the top-right corner so it never covers the switch.
                  className={`${styles.previewBadge} ${SENTENCE_FACE_TYPES.has(node.type) || node.type === RESIZE_TYPE || node.variants.filter((v) => v.image).length > 1 ? styles.previewBadgeTop : ''}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); usePipelineStore.getState().openInspectorTab(node.id, 'layers'); }}
                  // R16 FIX ADV-06 (H10): the tab is "Versions" — say the tab's own name.
                  title={`${versionsLabel(node.variants.length)} — open ${VERSIONS_TAB.label} in the inspector`}
                  aria-label={`${versionsLabel(node.variants.length)} — open ${VERSIONS_TAB.label}`}
                >
                  <Layers size={12} aria-hidden />
                  {versionsLabel(node.variants.length)}
                </button>
              )}
            </div>}
            {node.type === 'import' && !!active?.image && !folded && !cardFolded && panelEntry?.Card
              ? <panelEntry.Card node={node} active={active} />
              : null}

            {!picture && !noCardRun && (
              <div className={styles.nodeFooter}>
                {/* R12 R1: run-state button + provider/model chip (flow/CardRunButton.tsx, lib/pipeline/runState.ts). */}
                {/* R13 DF8: a Film is free and immediate — Play/Export live on its face, no Run here. */}
                {node.type === 'film' ? <FilmFooterNote /> : <CardRunButton node={node} apiKey={apiKey} />}
                <button
                  data-deck
                  className={styles.variantBadge}
                  onClick={(e) => { e.stopPropagation(); usePipelineStore.getState().openInspectorTab(node.id, 'layers'); }}
                  title={`Open ${VERSIONS_TAB.label} in the inspector`}
                  aria-label={`${versionsLabel(node.variants.length)} — open ${VERSIONS_TAB.label}`}
                >
                  <Layers size={10} />
                  {node.variants.length > 0 ? node.variants.length : '+'}
                </button>
              </div>
            )}
          </>
        )}
        {picture && node.variants.length > 1 && !cardFolded && (
          <button
            data-deck
            className={styles.pictureDeck}
            onClick={(e) => { e.stopPropagation(); usePipelineStore.getState().openInspectorTab(node.id, 'layers'); }}
            title="Open Versions in Inspector"
          >
            <Layers size={10} />
            {node.variants.length}
          </button>
        )}

        {/* 8 edge & corner resize handles (corner double-click fits optimal content size) */}
        {!folded && !cardFolded && RESIZE_HANDLES.map((h) => (
          <div
            key={h.id}
            data-resize-handle={h.id}
            data-resize-corner={h.corner ? 'true' : undefined}
            className={`${styles.resizeHandle} ${styles[`resize_${h.id}`]} ${wire?.picking ? styles.resizeHandleDisabled : ''}`}
            title={h.label}
            aria-label={h.label}
            onPointerDown={(e) => handleResizeDown(e, h.id)}
            onPointerMove={handleResizeMove}
            onPointerUp={handleResizeUp}
            onPointerCancel={handleResizeUp}
            onDoubleClick={h.corner ? (e) => { e.stopPropagation(); e.preventDefault(); fitToContent(); } : undefined}
          />
        ))}

        {cardFolded && <FoldedSockets node={node} title={cardTitle} edges={edges} outputs={ports.outputs} wire={wire}
          beginWire={beginWire} moveWire={moveWire} endWire={endWire} cancelWire={cancelWire} />}
        {/* Ports — R12 A1: adaptive cards draw wired inputs + one add slot (+ compatible ones while a wire is out). */}
        {!cardFolded && inRows.map((row, i) => {
          if (row.kind === 'add') {
            const slot = addSlotText(row, collapse);
            return (
              <React.Fragment key="in-add-slot">
                <div
                  data-port
                  data-add-slot
                  data-node-id={node.id}
                  data-port-id={ADD_SLOT_PORT_ID}
                  data-port-side="in"
                  data-port-type="any"
                  role="button"
                  tabIndex={i === portTabStop ? 0 : -1}
                  data-add-slot-count={collapse ? row.hidden.length : undefined}
                  aria-label={collapse
                    ? `${row.hidden.length} more input${row.hidden.length === 1 ? '' : 's'} of ${cardTitle}: ${row.hidden.map((p) => p.label).join(', ')}`
                    : `Add an input to ${cardTitle}`}
                  data-port-wired="false"
                  className={`${styles.port} ${styles.portIn} ${promptStyles.addSlot} ${styles.addSlotPill} ${wire?.picking && wire.side === 'out' && wire.nodeId !== node.id ? styles.portReady : ''}`}
                  style={{ top: PORT_TOP + i * PORT_SPACING - 6 }}
                  title={slot.title}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => { event.stopPropagation(); clickAddSlot(node.id, row.free); }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); clickAddSlot(node.id, row.free); return; }
                    portKeyDown(event, 'in', ADD_SLOT_PORT_ID, 'any', '+ input');
                  }}
                >
                  {/* E7: ONE text, readable at rest ("+2 inputs") — never a "+2" badge plus a hover label. */}
                  <span className={styles.addSlotText} data-add-slot-text>{slot.text}</span>
                </div>
                <AddSlotChooser nodeId={node.id} top={PORT_TOP + i * PORT_SPACING + 10} />
              </React.Fragment>
            );
          }
          const { port } = row;
          const wiredIn = portConnected('in', port.id);
          const look = portLook(wire, node.id, 'in', port.id, port.type, wiredIn);
          // R16 GN-1: a wired picture input says its ROLE ("Picture · Subject + Reference", "Picture · Sketch").
          const roleText = wiredIn && hasPictureRoles(node.type) && PICTURE_ROLE_PORTS.includes(port.id) ? portRoleSummary(node, port.id, edges) : null;
          const shownLabel = roleText ? `Picture · ${roleText}` : port.label;
          const suits = i === wireTabRow;
          return (
            <div
              key={`in-${port.id}`}
              data-port
              data-port-wired={wiredIn ? 'true' : 'false'}
              data-node-id={node.id}
              data-port-id={port.id}
              data-port-side="in"
              data-port-type={port.type}
              data-port-revealed={row.revealed ? '' : undefined}
              data-port-role={roleText ?? undefined}
              data-port-suits={suits ? '' : undefined}
              className={`${styles.port} ${styles.portIn} ${look}`}
              style={{
                top: PORT_TOP + i * PORT_SPACING - 6,
                ['--port-color' as string]: PORT_COLORS[port.type] ?? '#8a8aa2',
              }}
              role="button"
              // R15 PT-1: unrolled rows are extra Tab stops after the card's roving stop, so Tab reaches them.
              tabIndex={i === portTabStop || (collapse && row.revealed) ? 0 : -1}
              aria-label={`${port.label} input of ${cardTitle}${roleText ? ` · used as ${roleText}` : ''}${suits ? ' · suits this wire' : ''}`}
              title={wiredIn
                ? `${roleText ? `${shownLabel} (change the role in the inspector)` : port.label} — from ${wiredSources('in', port.id)}. Drag or click to connect another output.`
                : `${port.label} (${port.type}${port.multi ? ', multi' : ''}) — not connected. Drag or click to connect an output (Enter from the keyboard)`}
              onKeyDown={(event) => portKeyDown(event, 'in', port.id, port.type, port.label)}
              onPointerDown={(event) => beginWire(event, 'in', port.id, port.type)}
              onPointerMove={moveWire}
              onPointerUp={endWire}
              onPointerCancel={cancelWire}
              onContextMenu={cancelWire}
            >
              <span className={styles.portLabel}>{shownLabel}</span>
            </div>
          );
        })}
        {!cardFolded && ports.outputs.map((port, i) => {
          const wiredOut = portConnected('out', port.id);
          const look = portLook(wire, node.id, 'out', port.id, port.type, wiredOut);
          return (
            <div
              key={`out-${port.id}`}
              data-port
              data-port-wired={wiredOut ? 'true' : 'false'}
              data-node-id={node.id}
              data-port-id={port.id}
              data-port-side="out"
              data-port-type={port.type}
              className={`${styles.port} ${styles.portOut} ${look}`}
              style={{
                top: PORT_TOP + i * PORT_SPACING - 6,
                ['--port-color' as string]: PORT_COLORS[port.type] ?? '#8a8aa2',
              }}
              role="button"
              tabIndex={inRows.length + i === portTabStop ? 0 : -1}
              aria-label={`${port.label} output of ${cardTitle}`}
              title={wiredOut
                ? `${port.label} — goes to ${wiredSources('out', port.id)}. Drag or click to connect another input.`
                : `${port.label} (${port.type}) — not connected. Drag or click to connect an input (Enter from the keyboard)`}
              onKeyDown={(event) => portKeyDown(event, 'out', port.id, port.type, port.label)}
              onPointerDown={(event) => beginWire(event, 'out', port.id, port.type)}
              onPointerMove={moveWire}
              onPointerUp={endWire}
              onPointerCancel={cancelWire}
              onContextMenu={cancelWire}
            >
              <span className={styles.portLabel}>{port.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
});
