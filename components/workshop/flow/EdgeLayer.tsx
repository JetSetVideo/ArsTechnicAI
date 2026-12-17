import React, { useEffect, useMemo, useState } from 'react';
import { nodePosition, usePipelineStore } from '@/stores/pipelineStore';
import type { PipelineNode, PipelineStageId } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { findPort } from '@/lib/pipeline/nodePorts';
import { displayTitle } from '@/lib/pipeline/nodeDisplay';
import { announce } from './canvasAnnouncer';
import { linkName, removeLink } from './removeLink';
import { CLUSTER_HEADER } from '@/lib/pipeline/clusterLayout';
import { chainOf, foldedPlateSize } from '@/lib/pipeline/groupTree';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import { hopWire, layoutGroupPorts, portScale, wirePath, type CardBox, type CardPort, type PortPlateRect, type PortSide, type WirePoint, type WireWorld } from '@/lib/pipeline/groupPorts';
import { COLLAPSED_HEADER } from '../laneFrames';
import { cyclePointForStage } from '../groupCycles';
import { inputPortPos, outputPortPos, edgePath, PORT_COLORS } from '../geometry';
import { useDragPreview } from '../dragPreview';
import type { Plate } from './GroupPlates';
import type { Wiring } from './LaneFrames';
import { GroupPorts } from './GroupPorts';
import styles from '../WorkshopFlow.module.css';
import wireStyles from './WireGesture.module.css';
import type { DrawnWire } from './useWireDrag';
import { backwardWirePath, isBackwardWire } from '@/lib/pipeline/wireRoute';

interface Props {
  nodes: PipelineNode[];
  clusters: Plate[];
  collapsedNodeIds: Set<string>;
  collapsedWiring: Map<PipelineStageId, Wiring>;
  laneHeights: Partial<Record<PipelineStageId, number>>;
  /** The pending wire (or the one the link wheel holds), drawn dashed with a ring at its free end (R12 W4). */
  pendingWire: DrawnWire | null;
}

/**
 * Wires between ports (+ the pending wire). Subscribes to the transient drag preview so
 * a dragged card's wires follow it without any pipeline-store write (dragPreview.ts).
 * W8 G5: a wire that crosses group borders is routed through port widgets on each border
 * (lib/pipeline/groupPorts.ts); wires inside one group are drawn as before.
 */
export function EdgeLayer({ nodes, clusters, collapsedNodeIds, collapsedWiring, laneHeights, pendingWire }: Props) {
  const edges = usePipelineStore((s) => s.edges);
  const zoom = usePipelineStore((s) => s.viewport.zoom);
  const preview = useDragPreview();
  const [hot, setHot] = useState<string | null>(null);
  // R15.2 FIX ADV2-02: a click on a wire SELECTS it (highlight + a "Remove link" button at the click point);
  // Delete / Backspace or the button removes it — one undo step "Removed link A → B · Port". Esc / any other press
  // deselects. The press stops at the wire, so the canvas marquee never captures the pointer (that ate the click).
  const [picked, setPickedWire] = useState<{ id: string; x: number; y: number } | null>(null);
  const pickedEdge = picked ? edges.find((e) => e.id === picked.id) : undefined;
  useEffect(() => {
    if (picked && !pickedEdge) setPickedWire(null);
  }, [picked, pickedEdge]);
  useEffect(() => {
    if (!picked) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest('input, textarea, select, [contenteditable="true"]'))) return;
      if (e.key === 'Escape') { setPickedWire(null); return; }
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      // Capture phase on window: the canvas Delete (cards / groups) never sees this key.
      e.preventDefault();
      e.stopImmediatePropagation();
      removeLink(picked.id);
      setPickedWire(null);
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.('[data-edge-remove]') || t?.closest?.(`[data-edge-id="${CSS.escape(picked.id)}"]`)) return;
      setPickedWire(null);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('pointerdown', onDown, true); };
  }, [picked]);
  const live = (node: PipelineNode): PipelineNode => {
    if (preview.id === node.id) {
      return {
        ...node,
        x: preview.x,
        y: preview.y,
        width: preview.w ?? node.width,
        height: preview.h ?? node.height,
      };
    }
    // W7 D7: group drag — every picked card's wires follow the shared offset.
    if (preview.group && preview.group.ids.includes(node.id)) {
      const at = nodePosition(node);
      return { ...node, x: at.x + preview.group.dx, y: at.y + preview.group.dy };
    }
    return node;
  };
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  // A card's port as drawn: on a folded stage lane it is that lane's cycle point.
  const foldedLaneEnd = (node: PipelineNode, edgeId: string, side: 'in' | 'out') => {
    const wiring = collapsedWiring.get(node.stage);
    const list = side === 'out' ? wiring?.outputs : wiring?.inputs;
    const index = list?.findIndex((cycle) => cycle.edgeIds.includes(edgeId) && cycle.role === 'external') ?? -1;
    if (!wiring || !list || index < 0) return null;
    return cyclePointForStage(node.stage, laneHeights[node.stage] ?? COLLAPSED_HEADER, side, index, list.length);
  };
  const laneFolded = (node: PipelineNode) => node.inLane !== false && collapsedNodeIds.has(node.id);

  // ── Group border ports ──
  const group = preview.group;
  const plates = new Map<string, PortPlateRect>();
  for (const c of clusters) {
    const follows = !!group && c.memberIds.length > 0 && c.memberIds.every((id) => group.ids.includes(id));
    // W8 G4: a folded plate is drawn at foldedPlateSize(direct children); its header keeps its open height.
    const closed = c.collapsed
      ? foldedPlateSize(c.memberIds.filter((id) => byId.get(id)?.clusterId === c.id).length + (c.subgroupCount ?? 0))
      : null;
    const info = byId.get(c.memberIds[0] ?? '');
    const open = !!(info && chainOf(info).find((g) => g.id === c.id)?.portsOpen);
    plates.set(c.id, {
      id: c.id,
      x: c.x + (follows ? group!.dx : 0),
      y: c.y + (follows ? group!.dy : 0),
      w: closed ? closed.w : c.w,
      h: closed ? closed.h : c.h,
      header: CLUSTER_HEADER,
      collapsed: c.collapsed,
      open,
      depth: c.depth ?? 0,
      parentId: c.parentId ?? null,
    });
  }
  // Innermost drawn plate of a card; undefined = hidden inside a folded plate (or on a folded lane).
  const regionOf = (node: PipelineNode): string | null | undefined => {
    if (laneFolded(node)) return undefined;
    const chain = chainOf(node).map((g) => g.id).filter((id) => plates.has(id));
    if (chain.slice(0, -1).some((id) => plates.get(id)!.collapsed)) return undefined;
    const last = chain[chain.length - 1];
    if (last && plates.get(last)!.collapsed) return undefined;
    return last ?? null;
  };
  // Drawn cards: wires that live inside a plate do not run behind them.
  const cards: CardBox[] = [];
  if (plates.size > 0) {
    for (const stored of nodes) {
      if (stored.x === undefined || stored.y === undefined) continue;
      const node = live(stored);
      const region = regionOf(node);
      if (region === undefined) continue;
      const at = nodePosition(node);
      const size = nodeSize(node);
      cards.push({ id: node.id, x: at.x, y: at.y, w: size.w, h: size.h, region });
    }
  }
  const scale = portScale(zoom);
  // Free canvas wires only avoid plates (the canvas keeps its usual curves between free cards).
  const freeWorld: WireWorld = { plates, scale };
  const portOf = (nodeId: string, portId: string, side: PortSide): CardPort | null => {
    const stored = byId.get(nodeId);
    if (!stored) return null;
    const node = live(stored);
    const def = PIPELINE_NODE_DEFS[node.type];
    const port = findPort(node, portId, side);
    const at = side === 'out' ? outputPortPos(node, portId) : inputPortPos(node, portId);
    if (!at || !port) return null;
    return { ...at, type: port.type, label: port.label, cardTitle: def ? displayTitle(node) : node.title || node.type };
  };
  const ports = layoutGroupPorts({
    links: edges.map((e) => ({ id: e.id, from: e.from, fromPort: e.fromPort, to: e.to, toPort: e.toPort, type: e.type })),
    chainOf: (id) => { const n = byId.get(id); return n ? (laneFolded(n) ? [] : chainOf(n).map((g) => g.id)) : null; },
    plates,
    portOf,
    cards,
    scale,
  });
  const world: WireWorld = { plates, cards, widgets: ports.widgets, scale };
  const titleOf = (id: string) => clusters.find((c) => c.id === id)?.title ?? 'group';
  /** Drawn box of a card in scene px (R12 fix NB-06: backward wires go around it). */
  const boxOf = (node: PipelineNode) => ({ ...nodePosition(node), w: nodeSize(node).w, h: nodeSize(node).h });

  return (
    <>
      <svg className={styles.edgeSvg} width={1} height={1}>
        {edges.map((edge) => {
          if (ports.hidden.has(edge.id)) return null;
          const fromStored = byId.get(edge.from);
          const toStored = byId.get(edge.to);
          if (!fromStored || !toStored) return null;
          const from = live(fromStored);
          const to = live(toStored);
          const fromFolded = laneFolded(from);
          const toFolded = laneFolded(to);
          if (fromFolded && toFolded && from.stage === to.stage) return null;
          const route = ports.routes.get(edge.id);
          let d: string;
          if (route) {
            // Lane-folded ends keep their lane cycle point.
            const pts = route.points.map((p) => ({ ...p }));
            const a = fromFolded ? foldedLaneEnd(from, edge.id, 'out') : null;
            const b = toFolded ? foldedLaneEnd(to, edge.id, 'in') : null;
            if (a) pts[0] = { ...pts[0], ...a };
            if (b) pts[pts.length - 1] = { ...pts[pts.length - 1], ...b };
            d = wirePath(pts, world);
          } else {
            const p1 = fromFolded ? foldedLaneEnd(from, edge.id, 'out') : outputPortPos(from, edge.fromPort);
            const p2 = toFolded ? foldedLaneEnd(to, edge.id, 'in') : inputPortPos(to, edge.toPort);
            if (!p1 || !p2) return null;
            const ra = plates.size > 0 && !fromFolded && !toFolded ? regionOf(from) : undefined;
            const rb = plates.size > 0 && !fromFolded && !toFolded ? regionOf(to) : undefined;
            if (!fromFolded && !toFolded && !ra && !rb && isBackwardWire(p1, p2)) {
              // R12 fix NB-06: a free right → left wire goes around both cards instead of through them.
              d = backwardWirePath(p1, p2, boxOf(from), boxOf(to));
            } else if (ra !== undefined && ra === rb) {
              // Both ends in one plate (or both free): the wire stays inside it, around subplates (and cards when
              // it lives in a plate), never out through the border.
              const a: WirePoint = { ...p1, owner: from.id, region: ra };
              const b: WirePoint = { ...p2, owner: to.id, region: rb };
              d = hopWire(a, b, ra === null ? freeWorld : world, 'edge');
            } else {
              d = edgePath(p1.x, p1.y, p2.x, p2.y);
            }
          }
          const color = PORT_COLORS[edge.type] ?? '#8a8aa2';
          const isHot = !!hot && !!route?.widgetKeys.includes(hot);
          return (
            <g key={edge.id} data-edge-id={edge.id} data-routed={route ? route.widgetKeys.join(' ') : undefined} data-hot={isHot ? '' : undefined} data-edge-selected={picked?.id === edge.id ? '' : undefined}>
              <path className={styles.edgeGlow} d={d} stroke={color} style={picked?.id === edge.id ? { opacity: 0.45, strokeWidth: 12 } : isHot ? { opacity: 0.35, strokeWidth: 10 } : undefined} />
              <path
                className={styles.edgeHit}
                d={d}
                data-edge-hit
                onPointerDown={(e) => {
                  // A pending wire's press belongs to the wire gestures (link wheel); right / middle buttons pan or menu.
                  if (e.button !== 0 || usePipelineStore.getState().pendingEdge) return;
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (usePipelineStore.getState().pendingEdge) return;
                  const svg = (e.currentTarget as SVGPathElement).ownerSVGElement;
                  const m = svg?.getScreenCTM();
                  const pt = m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : { x: 0, y: 0 };
                  setPickedWire((cur) => (cur?.id === edge.id ? null : { id: edge.id, x: pt.x, y: pt.y }));
                  announce(`Link ${linkName(edge.id)} selected. Press Delete or use Remove link to remove it.`);
                }}
              >
                <title>{`${linkName(edge.id)} — click to select this link, then press Delete or Remove link`}</title>
              </path>
              <path className={styles.edgePath} d={d} stroke={color} style={picked?.id === edge.id ? { strokeWidth: 4.5, opacity: 1, strokeDasharray: '10 5' } : isHot ? { strokeWidth: 4, opacity: 1 } : undefined} />
            </g>
          );
        })}
        {pendingWire && (() => {
          // Wires always run output → input: an input-started wire is drawn from its free end.
          const a = pendingWire.side === 'in' ? pendingWire.end : pendingWire.start;
          const b = pendingWire.side === 'in' ? pendingWire.start : pendingWire.end;
          const d = edgePath(a.x, a.y, b.x, b.y);
          const color = PORT_COLORS[pendingWire.portType] ?? '#cbd5e1';
          return (
            <g data-pending-wire={pendingWire.held ? 'held' : 'free'}>
              <path className={styles.edgeGlow} d={d} stroke={color} />
              <path className={styles.pendingPath} d={d} stroke={color} />
              <circle className={wireStyles.freeEnd} cx={pendingWire.end.x} cy={pendingWire.end.y} r={7 / Math.max(zoom, 0.25)} stroke={color} data-wire-free-end />
            </g>
          );
        })()}
      </svg>
      {picked && pickedEdge && (
        <div
          className={wireStyles.edgeRemoveWrap}
          style={{ left: picked.x, top: picked.y, ['--edge-k' as string]: String(Math.max(1, 1 / Math.max(zoom, 0.05))) }}
          data-canvas-overlay
          data-edge-remove
        >
          <button
            type="button"
            className={wireStyles.edgeRemove}
            aria-label={`Remove link ${linkName(pickedEdge.id)}`}
            title={`Remove link ${linkName(pickedEdge.id)} (Delete)`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); removeLink(pickedEdge.id); setPickedWire(null); }}
          >
            Remove link
          </button>
        </div>
      )}
      {ports.widgets.length > 0 && <GroupPorts widgets={ports.widgets} titleOf={titleOf} scale={scale} hot={hot} onHot={setHot} />}
    </>
  );
}
