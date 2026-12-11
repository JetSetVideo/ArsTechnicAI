import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Boxes } from 'lucide-react';
import { nodePosition, usePipelineStore } from '@/stores/pipelineStore';
import { arrangeGroupAndRefit, foldGroupAndRefit, foldedDeck, foldedPlateSize, groupInfo, groupMembers, FOLD_MAX_PEEKS, FOLD_PEEK, FOLD_TILE_H, FOLD_TILE_W } from '@/lib/pipeline/groupTree';
import { ARRANGEMENT_LABEL, cardCount, fitGroupAndRefit, foldToggleLabel, groupContentsLabel, recordFit, subgroupCount } from '@/lib/pipeline/groupHeader';
import { CLUSTER_HEADER, CLUSTER_PAD_X, minClusterSize, plateAround, resizeClusterFrame, type ClusterEdgeName, type ClusterRect } from '@/lib/pipeline/clusterLayout';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import { PIPELINE_NODE_DEFS, STAGES } from '@/lib/pipeline/catalog';
import type { GroupLayout, PipelineNode, PipelineStageId } from '@/types/pipeline';
import { setGroupDragPreview, clearDragPreview, useDragPreview } from '../dragPreview';
import { useDropIntoGroup } from './useDropIntoGroup';
import { nodeIcon } from '../PipelineNodeCard';
import { GroupToolbar } from './GroupToolbar';
import styles from '../WorkshopFlow.module.css';
import css from './Groups.module.css';

export interface Plate {
  id: string;
  stage: PipelineStageId;
  title: string;
  icon: string;
  collapsed: boolean;
  memberIds: string[];
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0 = top-level group; subgroups are deeper and drawn over their parent. */
  depth?: number;
  parentId?: string | null;
  layout?: GroupLayout;
  subgroupCount?: number;
}

/** Actions of the in-header group tools that need the canvas selection (WorkshopFlow wires them). */
export interface GroupToolActions {
  onSelectMembers: (clusterId: string) => void;
  onSelectParent: (parentId: string) => void;
  onUngroup: () => void;
  onDelete?: () => void;
  onClear: () => void;
}

interface Props {
  clusters: Plate[];
  nodes: PipelineNode[];
  zoom: number;
  selectedClusterId: string | null;
  stageColor: (stage: PipelineStageId) => string;
  onSelect: (clusterId: string) => void;
  /** a plate edge is being dragged (the scene disables transitions meanwhile) */
  onResizing: (resizing: boolean) => void;
  /** G1: the selected group's tools (absent → no tools drawn). */
  tools?: GroupToolActions;
  /** hide the tools (marquee drawn, a card dragged…) */
  toolsHidden?: boolean;
}

/** An edge / corner drag in progress: screen start point, frame and size floor at the press. */
interface ResizeSession {
  clusterId: string;
  edge: ClusterEdgeName;
  startX: number;
  startY: number;
  frame: ClusterRect;
  min: { w: number; h: number };
}

/** A header drag in progress: the whole group follows as a drag preview until the release. */
interface MoveSession {
  clusterId: string;
  startX: number;
  startY: number;
  memberIds: string[];
  moved: boolean;
  dx: number;
  dy: number;
}

const EDGES: ClusterEdgeName[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
const CORNERS = new Set<ClusterEdgeName>(['ne', 'nw', 'se', 'sw']);
const HANDLE_CLASS: Record<ClusterEdgeName, string> = {
  n: styles.clusterN, s: styles.clusterS, e: styles.clusterE, w: styles.clusterW,
  ne: styles.clusterNE, nw: styles.clusterNW, se: styles.clusterSE, sw: styles.clusterSW,
};
/** How long a plate glides its size / position after a fold, fit or arrangement (Groups.module.css .plateAnim). */
const GLIDE_MS = 320;
/** How long the outline pulse after "Fit frame to cards" lasts (Groups.module.css .fitFlash). */
const FIT_FLASH_MS = 460;
/** Below this pointer travel (screen px) a header press is a click, not a drag. */
const HEADER_DRAG_SLOP_PX = 4;
/**
 * Header stacking (plates themselves are NOT stacking contexts, so every header competes in the
 * scene): above the plates' edge handles (z 1) and corners (z 2), a subgroup's header above its
 * parent's (base + depth: a counter-scaled parent label never covers a subgroup's fold icon), and
 * the selected group's header — with its tools — above every other plate and card (cards are z 10).
 */
const HEADER_Z_BASE = 3;
const SELECTED_HEADER_Z = 11;

/**
 * Overview zoom: corner targets grow so they stay ≥ 16 screen px (max(1, 1/zoom), capped at 3).
 */
export function cornerScale(zoom: number): number {
  return Math.min(3, Math.max(1, 1 / (zoom || 1)));
}

/**
 * Overview zoom: the header's fold toggle, title, counts and tools are counter-scaled so the title
 * stays ≈ 10 screen px and the targets keep a usable size (max(1, 0.9/zoom), capped at 3). They grow
 * UPWARD from the header (a label above the plate), never into the cards or the border port lanes.
 */
export function headerScale(zoom: number): number {
  return Math.min(3, Math.max(1, 0.9 / (zoom || 1)));
}

/** Header room (pre-scale px) below which the counter-scaled header goes compact ('1') / very compact ('2'). */
export function headerCompact(plateW: number, headK: number): '1' | '2' | null {
  if (headK <= 1) return null;
  const room = plateW / headK;
  return room < 170 ? '2' : room < 340 ? '1' : null;
}

/** Collapses / expands and refits snug parents — one store write, one undo step. */
export function foldGroupPlate(clusterId: string, collapsed?: boolean) {
  const state = usePipelineStore.getState();
  const wantCollapsed = collapsed ?? !groupInfo(state.nodes, clusterId)?.collapsed;
  const nodes = foldGroupAndRefit(state.nodes, clusterId, wantCollapsed);
  if (nodes !== state.nodes) usePipelineStore.setState({ nodes });
}

/**
 * "Fit frame to cards": snaps the plate (subgroups first) and the snug plates above it — one store
 * write, one undo step, labelled with this group in History. False when every drawn frame was
 * already tight (no write, no undo step).
 */
export function fitGroupPlate(clusterId: string): boolean {
  const state = usePipelineStore.getState();
  const nodes = fitGroupAndRefit(state.nodes, clusterId);
  if (nodes === state.nodes) return false;
  recordFit(clusterId, nodes);
  usePipelineStore.setState({ nodes });
  return true;
}

/** "Arrange cards": row / column / grid / free, refitting the snug plates above — one store write, one undo step. */
export function arrangeGroupPlate(clusterId: string, layout: GroupLayout) {
  const state = usePipelineStore.getState();
  const nodes = arrangeGroupAndRefit(state.nodes, clusterId, layout);
  if (nodes !== state.nodes) usePipelineStore.setState({ nodes });
}

const activeImage = (node: PipelineNode) =>
  (node.variants.find((variant) => variant.id === node.activeVariantId) ?? node.variants[0])?.image;

/** Tooltip of the contents chip: what the deck holds directly, then every card inside. */
const contentsDetailOf = (deck: { direct: number; cards: number; subgroups: number }) =>
  `${deck.direct - deck.subgroups > 0 ? cardCount(deck.direct - deck.subgroups) : 'No cards'} directly inside`
  + `${deck.subgroups ? ` and ${subgroupCount(deck.subgroups)}` : ''} · ${cardCount(deck.cards)} in all`;

/** Group plates (user groups): header (fold toggle, title, tools), 8 resize handles, folded deck. */
export function GroupPlates({ clusters, nodes, zoom, selectedClusterId, stageColor, onSelect, onResizing, tools, toolsHidden }: Props) {
  // ── Store selectors ──
  const dragPreview = useDragPreview((state) => state.group);

  // ── Local state ──
  const resizeSession = useRef<ResizeSession | null>(null);
  const moveSession = useRef<MoveSession | null>(null);
  /** The click that ends a header drag must not count as "select". */
  const headerDragged = useRef(false);
  /** Size glide on fold / unfold / fit / arrangement only (never during a drag): ids animating now. */
  const [gliding, setGliding] = useState<Record<string, number>>({});
  const [flashingId, setFlashingId] = useState<string | null>(null);
  /** The header that opened the tools from the keyboard (focus goes to the first tool). */
  const [keyboardFor, setKeyboardFor] = useState<string | null>(null);
  /** Pending glide / flash timers, cleared on unmount (no state update after a project switch). */
  const timers = useRef(new Set<number>());

  // ── Derived ──
  const cornerK = cornerScale(zoom);
  const headK = headerScale(zoom);
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  // Folded decks: direct children (subgroups as mini plates + cards), front first.
  const decks = useMemo(() => {
    const deckById = new Map<string, ReturnType<typeof foldedDeck>>();
    for (const cluster of clusters) deckById.set(cluster.id, foldedDeck(nodes, cluster.id));
    return deckById;
  }, [clusters, nodes]);

  // ── Plate actions ──
  const later = (run: () => void, delayMs: number) => {
    const timer = window.setTimeout(() => { timers.current.delete(timer); run(); }, delayMs);
    timers.current.add(timer);
  };
  const glide = (clusterId: string) => {
    setGliding((prev) => ({ ...prev, [clusterId]: Date.now() }));
    later(() => setGliding((prev) => {
      if (!(clusterId in prev)) return prev;
      const { [clusterId]: _done, ...rest } = prev;
      return rest;
    }), GLIDE_MS);
  };
  /** A snug parent refits in the same write as its child (one undo step): it glides too. */
  const glideWithAncestors = (clusterId: string) => {
    glide(clusterId);
    for (let parentId = clusters.find((c) => c.id === clusterId)?.parentId; parentId; parentId = clusters.find((c) => c.id === parentId)?.parentId) glide(parentId);
  };
  /** Fit frame to cards; false = already fitted (nothing moved, no undo step, no pulse). */
  const fitPlate = (clusterId: string): boolean => {
    glideWithAncestors(clusterId);
    if (!fitGroupPlate(clusterId)) return false;
    setFlashingId(clusterId);
    later(() => setFlashingId((current) => (current === clusterId ? null : current)), FIT_FLASH_MS);
    return true;
  };
  const toggleFold = (clusterId: string) => {
    glideWithAncestors(clusterId);
    foldGroupPlate(clusterId);
  };
  const arrangePlate = (clusterId: string, layout: GroupLayout) => {
    glideWithAncestors(clusterId);
    arrangeGroupPlate(clusterId, layout);
  };

  // ── Resize by an edge / corner ──
  const onResizeDown = (event: React.PointerEvent, clusterId: string, edge: ClusterEdgeName, frame: ClusterRect) => {
    event.stopPropagation();
    event.preventDefault();
    if (event.detail >= 2) return; // the second press of a double-click fits instead of resizing
    const live = usePipelineStore.getState();
    const members = live.nodes.filter((node) => node.clusterId === clusterId);
    const memberIds = members.map((node) => node.id);
    const memberIdSet = new Set(memberIds);
    const sizeOf = (id: string) => {
      const member = members.find((node) => node.id === id);
      return member ? nodeSize(member) : { w: 292, h: 200 };
    };
    const packedMin = minClusterSize(memberIds, live.edges.filter((link) => memberIdSet.has(link.from) && memberIdSet.has(link.to)), sizeOf);
    const around = plateAround(members.map((member) => ({ ...nodePosition(member), ...nodeSize(member) })));
    resizeSession.current = {
      clusterId,
      edge,
      startX: event.clientX,
      startY: event.clientY,
      frame,
      // Never allow the plate to shrink below the children it currently wraps.
      min: { w: Math.max(packedMin.w, around.w), h: Math.max(packedMin.h, around.h) },
    };
    onResizing(true);
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* synthetic pointer */ }
  };

  const onResizeMove = (event: React.PointerEvent) => {
    const session = resizeSession.current;
    if (!session) return;
    const liveZoom = usePipelineStore.getState().viewport.zoom || 1;
    const next = resizeClusterFrame(session.frame, session.edge, (event.clientX - session.startX) / liveZoom, (event.clientY - session.startY) / liveZoom, session.min);
    usePipelineStore.getState().resizeCluster(session.clusterId, next);
  };

  const onResizeUp = () => {
    if (!resizeSession.current) return;
    resizeSession.current = null;
    onResizing(false);
  };

  // ── Drag a whole group by its header (cards, subgroups and plates move together) ──
  const onHeaderDown = (event: React.PointerEvent, clusterId: string) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    const live = usePipelineStore.getState();
    moveSession.current = {
      clusterId,
      startX: event.clientX,
      startY: event.clientY,
      memberIds: groupMembers(live.nodes, clusterId).map((node) => node.id),
      moved: false,
      dx: 0,
      dy: 0,
    };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* synthetic pointer */ }
  };

  const onHeaderMove = (event: React.PointerEvent) => {
    const session = moveSession.current;
    if (!session) return;
    const liveZoom = usePipelineStore.getState().viewport.zoom || 1;
    const dx = (event.clientX - session.startX) / liveZoom;
    const dy = (event.clientY - session.startY) / liveZoom;
    if (!session.moved && Math.hypot(dx * liveZoom, dy * liveZoom) < HEADER_DRAG_SLOP_PX) return;
    if (!session.moved) {
      session.moved = true;
      usePipelineStore.setState({ draggingId: session.clusterId });
      onResizing(true);
    }
    session.dx = dx;
    session.dy = dy;
    setGroupDragPreview(session.memberIds, dx, dy, 'plate');
  };

  const onHeaderUp = () => {
    const session = moveSession.current;
    if (!session) return;
    moveSession.current = null;
    if (!session.moved) return;
    headerDragged.current = true;
    // One store write for the whole group → one undo step.
    usePipelineStore.getState().moveGroup(session.clusterId, session.dx, session.dy);
    clearDragPreview();
    usePipelineStore.setState({ draggingId: null });
    onResizing(false);
  };

  // ── Effects ──
  // W10 fix (lane reuse): cards dragged / added into a plate join it; dragged out, they leave (one undo step).
  useDropIntoGroup();
  useEffect(() => { if (selectedClusterId !== keyboardFor) setKeyboardFor(null); }, [selectedClusterId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const pending = timers.current;
    return () => { pending.forEach((timer) => window.clearTimeout(timer)); pending.clear(); };
  }, []);

  // ── Render ──
  return (
    <>
      {clusters.map((cluster) => {
        // A plate whose cards are all being dragged follows them (header drag or a picked group).
        const follows = !!dragPreview && cluster.memberIds.length > 0 && cluster.memberIds.every((id) => dragPreview.ids.includes(id));
        const offsetX = follows ? dragPreview!.dx : 0;
        const offsetY = follows ? dragPreview!.dy : 0;
        const deck = decks.get(cluster.id) ?? { items: [], direct: 0, cards: 0, subgroups: 0 };
        const foldedSize = foldedPlateSize(deck.direct);
        const selected = selectedClusterId === cluster.id;
        const toolsOn = selected && !!tools && !toolsHidden && !follows;
        const color = stageColor(cluster.stage);
        const plateW = cluster.collapsed ? foldedSize.w : cluster.w;
        const plateH = cluster.collapsed ? foldedSize.h : cluster.h;
        // Overview zoom on a narrow plate: the title wins the room (chips hidden). The full title
        // and counts stay in the tooltip + aria.
        const compact = headerCompact(plateW, headK);
        const contentsLabel = groupContentsLabel(deck);
        const contentsDetail = contentsDetailOf(deck);
        const parent = toolsOn && cluster.parentId ? groupInfo(nodes, cluster.parentId) : undefined;
        const foldLabel = foldToggleLabel(cluster.title, cluster.collapsed);

        return (
          <div
            key={cluster.id}
            className={[
              styles.cluster,
              css.plate,
              cluster.collapsed ? styles.clusterCollapsed : '',
              selected ? css.selected : '',
              gliding[cluster.id] ? css.plateAnim : '',
              flashingId === cluster.id ? css.fitFlash : '',
            ].join(' ')}
            style={{
              left: cluster.x + offsetX,
              top: cluster.y + offsetY,
              width: plateW,
              height: plateH,
              ['--stage-color' as string]: color,
              // Overview zoom: corners and header content are counter-scaled (Groups.module.css).
              ['--corner-k' as string]: cornerK.toFixed(3),
              ['--head-k' as string]: headK.toFixed(3),
            }}
            data-cluster-id={cluster.id}
            data-group-depth={cluster.depth ?? 0}
            data-group-layout={cluster.layout ?? 'free'}
            data-state={selected ? 'selected' : undefined}
            data-folded-group={cluster.collapsed ? '' : undefined}
            data-group-items={deck.direct}
            data-group-cards={deck.cards}
            onPointerDown={(event) => { if (cluster.collapsed) event.stopPropagation(); }}
            onClick={(event) => {
              if (!cluster.collapsed) return;
              // A click on the deck expands the group (and selects it).
              event.stopPropagation();
              onSelect(cluster.id);
              toggleFold(cluster.id);
            }}
          >
            {cluster.collapsed && (
              <div className={css.deck} data-group-deck={cluster.id} title={`${contentsDetail} — click to expand`}>
                {deck.items.slice(0, FOLD_MAX_PEEKS + 1).map((item, index) => {
                  const front = index === 0;
                  const inset = index * 7;
                  const tileStyle: React.CSSProperties = {
                    left: CLUSTER_PAD_X + inset,
                    top: foldedSize.deckTop - index * FOLD_PEEK,
                    width: FOLD_TILE_W - inset * 2,
                    height: FOLD_TILE_H,
                    zIndex: 20 - index,
                    opacity: front ? 1 : Math.max(0.45, 0.85 - index * 0.15),
                    animationDelay: `${index * 25}ms`,
                  };
                  if (item.kind === 'group') {
                    const subgroupDeck = decks.get(item.id);
                    const subgroup = groupInfo(nodes, item.id);
                    return (
                      <div key={item.id} className={`${css.tile} ${css.tileGroup} ${front ? '' : css.tileBack}`} style={tileStyle} data-deck-item="group">
                        {front && (
                          <>
                            <span className={css.thumb}><Boxes size={18} /></span>
                            <span className={css.tileText}>
                              <span className={css.tileTitle}>{subgroup?.title || 'Subgroup'}</span>
                              <span className={css.tileSub}>Subgroup · {cardCount(subgroupDeck?.cards ?? groupMembers(nodes, item.id).length)}</span>
                            </span>
                          </>
                        )}
                      </div>
                    );
                  }
                  const node = nodeById.get(item.id);
                  if (!node) return null;
                  const def = PIPELINE_NODE_DEFS[node.type];
                  const kind = def?.title ?? node.type;
                  const image = activeImage(node);
                  return (
                    <div
                      key={item.id}
                      className={`${css.tile} ${front ? '' : css.tileBack}`}
                      style={{ ...tileStyle, ['--tile-color' as string]: STAGES[node.stage]?.color }}
                      data-deck-item="node"
                    >
                      {front && (
                        <>
                          <span className={css.thumb}>{image ? <img src={image} alt="" draggable={false} /> : nodeIcon(def?.icon ?? 'box', 18)}</span>
                          <span className={css.tileText}>
                            <span className={css.tileTitle}>{node.title}</span>
                            {kind !== node.title && <span className={css.tileSub}>{kind}</span>}
                          </span>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <div
              className={`${styles.clusterHeader} ${css.header}`}
              style={{ height: CLUSTER_HEADER, zIndex: selected ? SELECTED_HEADER_Z : HEADER_Z_BASE + (cluster.depth ?? 0) }}
              data-group-header
              data-tools-open={toolsOn ? '' : undefined}
              // Focusable (Enter = tools) but no role="button": the canvas double-click-to-zoom skips
              // [role=button] targets, and a double-click on a header must keep zooming onto the group.
              tabIndex={0}
              aria-label={`Group ${cluster.title}${cluster.collapsed ? ' (collapsed into a deck)' : ''}. Press Enter for the group tools.`}
              title={`${cluster.title} — drag to move the group · click for its tools · double-click to zoom to it`}
              onPointerDown={(event) => onHeaderDown(event, cluster.id)}
              onPointerMove={onHeaderMove}
              onPointerUp={onHeaderUp}
              onPointerCancel={onHeaderUp}
              onClick={(event) => {
                // A click selects the group (its tools appear in this header).
                event.stopPropagation();
                if (headerDragged.current) { headerDragged.current = false; return; }
                onSelect(cluster.id);
              }}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  event.stopPropagation();
                  setKeyboardFor(cluster.id);
                  onSelect(cluster.id);
                }
              }}
            >
              <div
                className={css.headInner}
                data-group-head-scaled={headK > 1 ? '' : undefined}
                data-compact={compact || undefined}
                data-tools-open={toolsOn ? '' : undefined}
              >
                {/* The group icon IS the fold toggle: raised = expanded, pressed in = collapsed into a deck. */}
                <button
                  type="button"
                  className={styles.clusterIcon}
                  data-group-fold={cluster.collapsed ? 'collapsed' : 'expanded'}
                  aria-expanded={!cluster.collapsed}
                  aria-label={foldLabel}
                  title={cluster.collapsed ? `${foldLabel} — ${contentsDetail}` : `${foldLabel} (the group icon folds and unfolds the group)`}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => { event.stopPropagation(); toggleFold(cluster.id); }}
                >
                  {nodeIcon(cluster.icon, 14)}
                </button>
                {toolsOn && tools ? (
                  <GroupToolbar
                    groupId={cluster.id}
                    title={cluster.title}
                    parentTitle={parent?.title}
                    layout={cluster.layout ?? 'free'}
                    folded={cluster.collapsed}
                    autoFocus={keyboardFor === cluster.id}
                    onRename={(title) => usePipelineStore.getState().renameCluster(cluster.id, title)}
                    onLayout={(layout) => arrangePlate(cluster.id, layout)}
                    onFit={() => fitPlate(cluster.id)}
                    onSelectMembers={() => tools.onSelectMembers(cluster.id)}
                    onSelectParent={parent ? () => tools.onSelectParent(parent.id) : undefined}
                    onUngroup={tools.onUngroup}
                    onDelete={tools.onDelete}
                    onClose={tools.onClear}
                  />
                ) : (
                  <>
                    <div className={styles.clusterTitle}>{cluster.title}</div>
                    {cluster.collapsed ? (
                      // What the deck holds, written out, IN the header: never on the deck's borders (port lanes).
                      <span className={css.counts} data-group-count={deck.direct} title={contentsDetail}>{contentsLabel}</span>
                    ) : (
                      <>
                        {!!cluster.subgroupCount && (
                          <span className={`${styles.clusterMeta} ${css.meta}`} title={contentsDetail}>
                            {subgroupCount(cluster.subgroupCount)}
                          </span>
                        )}
                        {cluster.layout && cluster.layout !== 'free' && (
                          <span className={`${styles.clusterMeta} ${css.meta}`} title={`Cards arranged as a ${ARRANGEMENT_LABEL[cluster.layout].toLowerCase()}`}>
                            {ARRANGEMENT_LABEL[cluster.layout]}
                          </span>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
            {!cluster.collapsed && EDGES.map((edge) => {
              const corner = CORNERS.has(edge);
              return (
                <div
                  key={edge}
                  role="button"
                  aria-label={corner ? `Resize ${cluster.title} from the ${edge} corner; double-click to fit the frame to its cards` : `Resize ${cluster.title} ${edge}`}
                  title={corner ? 'Drag to resize · double-click to fit the frame to its cards' : undefined}
                  data-edge={edge}
                  data-group-corner={corner ? edge : undefined}
                  className={`${styles.clusterHandle} ${HANDLE_CLASS[edge]} ${css.handle} ${corner ? css.corner : ''}`}
                  onPointerDown={(event) => onResizeDown(event, cluster.id, edge, cluster)}
                  onPointerMove={onResizeMove}
                  onPointerUp={onResizeUp}
                  onPointerCancel={onResizeUp}
                  onDoubleClick={corner ? (event) => { event.stopPropagation(); event.preventDefault(); fitPlate(cluster.id); } : undefined}
                />
              );
            })}
          </div>
        );
      })}
    </>
  );
}
