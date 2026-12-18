// R12 A1 — the add slot of adaptive cards ("+ input") and its port chooser.
//   • A wire dropped on the add slot or on the card body goes to the only compatible free input; when several
//     fit, the chooser lists them (exact type first) and the pick links the wire.
//   • R15.2 CH-8: clicking the add slot with no wire pending opens the CONNECTOR: "Connected" (each wired input + the
//     card it comes from; click = select + show that card) and "Can add" (each free input: drop a wire on the row,
//     "Connect a card…" = start a wire from it, or "Add Import" / "Add Prompt"… = a new wired card in ONE undo step).
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import type { PipelineNode, PipelinePort } from '@/types/pipeline';
import { connectorModel, dropRoute, wiredInputIds, type ConnectorMaker } from '@/lib/pipeline/adaptivePorts';
import { PICTURE_ROLE_LABEL, hasPictureRoles, pictureRoleOf } from '@/lib/pipeline/pictureRoles';
import { findPort } from '@/lib/pipeline/nodePorts';
import { cardName } from '@/lib/pipeline/nodeDisplay';
import { BIBLE_NODE_TYPE } from '@/lib/bible/model';
import { NODE_H, NODE_W, nodePosition, usePipelineStore } from '@/stores/pipelineStore';
import { useToastStore } from '@/stores/toastStore';
import { PORT_COLORS } from '../geometry';
import { familyOf } from '@/lib/pipeline/typeFamily';
import { usualInputsFirst } from '@/lib/pipeline/wireGesture';
import { menuKeyStep } from '@/lib/pipeline/addMenuSearch';
import { announce } from '../flow/canvasAnnouncer';
import { usableCanvasRect } from '../flow/useViewGlide';
import { pickRefsThroughImport, refsImportSpot } from '../bible/bibleWrites';
import { revealMadeCard } from '../edit/makeNode';
import { revealCards } from '../film/links/revealCards';
import styles from './PromptComposition.module.css';

interface WireSource { from: string; fromPort: string; type: string }

interface ChooserState {
  nodeId: string | null;
  ports: PipelinePort[];
  /** The wire waiting for a port (null = the user opened the connector from the slot). */
  source: WireSource | null;
  open: (nodeId: string, ports: PipelinePort[], source: WireSource | null) => void;
  close: () => void;
}

export const useAddSlotChooser = create<ChooserState>((set) => ({
  nodeId: null,
  ports: [],
  source: null,
  open: (nodeId, ports, source) => set({ nodeId, ports, source }),
  close: () => set({ nodeId: null, ports: [], source: null }),
}));

export type DropOutcome = 'linked' | 'choosing' | 'none';

/**
 * A pending output wire dropped on card `targetId` (add slot or body): link it to the only compatible free input,
 * or open the chooser. 'none' = nothing fits (the caller explains why).
 */
export function routeDroppedWire(targetId: string): DropOutcome {
  const store = usePipelineStore.getState();
  const pending = store.pendingEdge;
  const target = store.nodes.find((n) => n.id === targetId);
  if (!pending || pending.origin !== 'output' || !target || pending.from === targetId) return 'none';
  // R16 GN-1: a picture lands straight on Pictures (Subject first) — the card label then says its role.
  const route = dropRoute(target, pending.portType, wiredInputIds(targetId, store.edges));
  if (route.kind === 'none') return 'none';
  if (route.kind === 'port') {
    const from = pending.from;
    if (!store.completeEdge(targetId, route.port.id, route.port.type, 'in')) return 'none';
    announceLanding(targetId, from, route.port.label);
    return 'linked';
  }
  // R12 fix PWR-10: the usual input for this wire is listed first (a picture is a reference before it is a sketch).
  useAddSlotChooser.getState().open(targetId, usualInputsFirst(route.ports, pending.portType), { from: pending.from, fromPort: pending.fromPort, type: pending.portType });
  store.cancelEdge();
  return 'choosing';
}

/**
 * R16 GN-1: say where a wire landed — for a picture, its ROLE ("Connected Portrait as Subject of Generate"), so a
 * picture never lands on a role silently. Exported for the card's own drops.
 */
export function landingText(targetId: string, fromId: string, portLabel: string): string {
  const { nodes, edges } = usePipelineStore.getState();
  const target = nodes.find((n) => n.id === targetId);
  const source = nodes.find((n) => n.id === fromId);
  const edge = [...edges].reverse().find((e) => e.to === targetId && e.from === fromId);
  const role = edge && target && hasPictureRoles(target.type) ? pictureRoleOf(edge, target, edges) : null;
  const to = target ? cardName(target) : 'the card';
  const portName = (edge && target && findPort(target, edge.toPort, 'in')?.label) || portLabel;
  if (role) return `Connected ${source ? cardName(source) : 'the picture'} as ${PICTURE_ROLE_LABEL[role]} of ${to}. Change its role in the inspector.`;
  return `Connected to ${to} · ${portName}.`;
}

export function announceLanding(targetId: string, fromId: string, portLabel: string): void {
  announce(landingText(targetId, fromId, portLabel));
}

/** Click on the add slot: finish a pending output wire there, or open the connector (a second click closes it). */
export function clickAddSlot(nodeId: string, free: PipelinePort[]): void {
  const pending = usePipelineStore.getState().pendingEdge;
  if (pending?.origin === 'output') { routeDroppedWire(nodeId); return; }
  const chooser = useAddSlotChooser.getState();
  if (chooser.nodeId === nodeId && !chooser.source) { chooser.close(); return; }
  chooser.open(nodeId, free, null);
}

/**
 * R12 fix A3: after the chooser closes, focus goes back to the card — on the port just wired or started (when it is
 * drawn), else on the add slot — never to the page body.
 */
function refocusCard(nodeId: string, portId?: string): void {
  window.setTimeout(() => {
    const card = document.querySelector<HTMLElement>(`[data-node][data-node-id="${CSS.escape(nodeId)}"]`);
    const port = portId ? card?.querySelector<HTMLElement>(`[data-port][data-port-side="in"][data-port-id="${CSS.escape(portId)}"]`) : null;
    (port ?? card?.querySelector<HTMLElement>('[data-add-slot]') ?? card)?.focus({ preventScroll: true });
  }, 30);
}

function pick(nodeId: string, port: PipelinePort, source: WireSource | null): void {
  const store = usePipelineStore.getState();
  useAddSlotChooser.getState().close();
  if (source) {
    store.startEdge(source.from, source.fromPort, source.type, 'out');
    if (store.completeEdge(nodeId, port.id, port.type, 'in')) announceLanding(nodeId, source.from, port.label);
    refocusCard(nodeId, port.id);
    return;
  }
  store.startEdge(nodeId, port.id, port.type, 'in');
  announce(`Wire started from ${port.label}. Tab to an output port and press Enter to connect; Escape cancels.`);
  refocusCard(nodeId, port.id);
}

/** The visible canvas in scene px (minus inspector / film dock / Explorer over its left edge); null outside a browser. */
function visibleScene(): { x: number; y: number; w: number; h: number } | null {
  if (typeof document === 'undefined') return null;
  const root = document.querySelector<HTMLElement>('[aria-roledescription="canvas"]');
  if (!root) return null;
  const r = root.getBoundingClientRect();
  const u = usableCanvasRect(root);
  let left = u.left;
  const midY = (u.top + u.bottom) / 2;
  for (let x = u.left + 2; x < u.right - 40; x += 20) {
    const hit = document.elementFromPoint(x, midY);
    if (!hit || root.contains(hit)) { left = x - 2; break; }
  }
  const vp = usePipelineStore.getState().viewport;
  const z = vp.zoom || 1;
  return { x: (left - r.left - vp.x) / z, y: (u.top - r.top - vp.y) / z, w: (u.right - left) / z, h: (u.bottom - u.top) / z };
}

/**
 * "Add Import" / "Add Prompt"… on a free input: ONE store write (new card + wire), placed left of the card inside the
 * visible canvas, labelled "Added <Card> to <name> · <Port>". A Character's Pictures input opens the picture chooser
 * first (CH-5: the Import is made with the chosen pictures). Returns the new card id (null = nothing made yet).
 */
export function addMakerCard(nodeId: string, port: PipelinePort, maker: ConnectorMaker): string | null {
  const store = usePipelineStore.getState();
  const card = store.nodes.find((n) => n.id === nodeId);
  if (!card) return null;
  if (card.type === BIBLE_NODE_TYPE && port.id === 'refs' && maker.type === 'import') {
    pickRefsThroughImport(nodeId);
    return null;
  }
  const from = nodePosition(card);
  const box = { ...from, w: card.width ?? NODE_W, h: card.height ?? NODE_H };
  const taken = store.nodes.map((n) => ({ ...nodePosition(n), w: n.width ?? NODE_W, h: n.height ?? NODE_H }));
  const spot = refsImportSpot(box, { w: NODE_W, h: NODE_H }, taken, visibleScene());
  // spawnLinkedNode places an input-side card at (at.x − NODE_W, at.y − 52): hand it the spot in those terms.
  const id = store.spawnLinkedNode({
    type: maker.type, newPortId: maker.portId, sourceId: nodeId, sourcePortId: port.id, sourceSide: 'in',
    at: { x: spot.x + NODE_W, y: spot.y + 52 },
  });
  if (!id) {
    useToastStore.getState().addToast({
      type: 'warning', duration: 6000,
      title: `Could not add ${maker.title}`,
      message: `${maker.title} has no output that fits ${port.label}. Use "Connect a card…" instead.`,
    });
    return null;
  }
  usePipelineStore.getState().labelLastEdit(`Added ${maker.title} to ${cardName(card)} · ${port.label}`);
  announce(`Added ${maker.title}, connected to ${port.label} of ${cardName(card)}.`);
  revealMadeCard(nodeId, id);
  return id;
}

/** "Connected" row click: select the source card and bring it on screen. */
function showSource(sourceId: string): void {
  useAddSlotChooser.getState().close();
  usePipelineStore.getState().select(sourceId);
  revealCards([sourceId], sourceId);
}

/**
 * ADV2-10: the maker says what the new card will hold — an Import on a text input takes a text file, not pictures.
 * Exported for tests.
 */
export function makerLabel(node: Pick<PipelineNode, 'type'>, port: Pick<PipelinePort, 'id' | 'type'>, maker: Pick<ConnectorMaker, 'type' | 'title'>): string {
  if (node.type === BIBLE_NODE_TYPE && port.id === 'refs' && maker.type === 'import') return `Add ${maker.title}…`;
  if (maker.type === 'import' && (port.type === 'text' || port.type === 'script')) return 'Add text file';
  if (maker.type === 'import' && port.type === 'audio') return 'Add audio file';
  return `Add ${maker.title}`;
}

const dot = (type: string) => (
  <span className={styles.portDot} data-family={familyOf(type)} style={{ background: PORT_COLORS[type] ?? '#8a8aa2' }} aria-hidden />
);
const hollowDot = (type: string) => (
  <span className={`${styles.portDot} ${styles.portDotHollow}`} data-family={familyOf(type)} style={{ borderColor: PORT_COLORS[type] ?? '#8a8aa2' }} aria-hidden />
);

/** The connector body (no wire pending): Connected + Can add. */
const Connector: React.FC<{ node: PipelineNode }> = ({ node }) => {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const model = React.useMemo(() => connectorModel(node, nodes, edges, cardName), [node, nodes, edges]);
  return (
    <>
      <div className={styles.chooserTitle}>Connected · {model.wired.length}</div>
      {model.wired.length === 0 && <div className={styles.connectorEmpty}>Nothing connected yet.</div>}
      {model.wired.map(({ port, sources }) => sources.map((src) => (
        <button
          key={`${port.id}-${src.nodeId}`}
          type="button"
          role="menuitem"
          className={styles.chooserItem}
          data-connector-item
          data-connector-wired={port.id}
          title={`${port.label} — from ${src.title}. Click to show ${src.title}.`}
          onClick={(e) => { e.stopPropagation(); showSource(src.nodeId); }}
        >
          {dot(port.type)}
          <span className={styles.connectorPort}>{port.label}</span>
          <span className={styles.connectorFrom}>← {src.title}</span>
        </button>
      )))}
      <div className={styles.chooserTitle}>Can add · {model.addable.length}</div>
      {model.addable.length === 0 && <div className={styles.connectorEmpty}>Every input is connected.</div>}
      {model.addable.map(({ port, makers }) => (
        <div
          key={port.id}
          className={styles.connectorRow}
          // A pending wire dropped on this row connects here (PipelineNodeCard endWire reads these attributes).
          data-connector-drop
          data-node-id={node.id}
          data-port-id={port.id}
          data-port-side="in"
          data-port-type={port.type}
          title={`${port.label}${port.multi ? ' (takes several)' : ''} — drop a wire here, add a card, or connect one`}
          onClick={(e) => {
            // A wire started by a click on another card's output finishes on a click on this row.
            const st = usePipelineStore.getState();
            if (st.pendingEdge?.origin !== 'output' || (e.target as HTMLElement).closest('button')) return;
            e.stopPropagation();
            if (st.completeEdge(node.id, port.id, port.type, 'in')) announce(`Connected to ${port.label}.`);
          }}
        >
          <div className={styles.connectorRowHead}>
            {hollowDot(port.type)}
            <span className={styles.connectorPort}>{port.label}</span>
          </div>
          <div className={styles.connectorActions}>
            {makers.map((maker) => (
              <button
                key={maker.type}
                type="button"
                role="menuitem"
                className={styles.connectorBtn}
                data-connector-item
                data-connector-add={`${port.id}:${maker.type}`}
                title={node.type === BIBLE_NODE_TYPE && port.id === 'refs' && maker.type === 'import'
                  ? `Choose pictures — they arrive in a new Import card connected to ${port.label}`
                  : maker.type === 'import' && (port.type === 'text' || port.type === 'script')
                    ? `Add an Import card for a text file (document), connected to ${port.label}`
                    : `Add a ${maker.title} card connected to ${port.label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  useAddSlotChooser.getState().close();
                  addMakerCard(node.id, port, maker);
                }}
              >
                {makerLabel(node, port, maker)}
              </button>
            ))}
            <button
              type="button"
              role="menuitem"
              className={styles.connectorBtn}
              data-connector-item
              data-add-slot-port={port.id}
              title={`Start a wire from ${port.label}, then click an output on another card`}
              onClick={(e) => { e.stopPropagation(); pick(node.id, port, null); }}
            >
              Connect a card…
            </button>
          </div>
        </div>
      ))}
    </>
  );
};

/** The chooser / connector, drawn inside the card beside its add slot. */
export const AddSlotChooser: React.FC<{ nodeId: string; top: number }> = ({ nodeId, top }) => {
  const openFor = useAddSlotChooser((s) => s.nodeId);
  const ports = useAddSlotChooser((s) => s.ports);
  const source = useAddSlotChooser((s) => s.source);
  const close = useAddSlotChooser((s) => s.close);
  const isOpen = openFor === nodeId;
  const node = usePipelineStore((s) => (isOpen ? s.nodes.find((n) => n.id === nodeId) : undefined));
  const listRef = useRef<HTMLDivElement>(null);
  // R15.2 FIX (ADV2-09/17): the popover hangs OUTSIDE the card (left of its inputs, never over the face) and is
  // counter-scaled by 1/zoom (never below 1), so its text stays ≥ 11 px and its targets ≥ 24 px at the landing zoom.
  const zoom = usePipelineStore((s) => s.viewport.zoom);
  const k = Math.max(1, 1 / Math.max(zoom || 1, 0.05));
  const [side, setSide] = useState<'left' | 'right'>('left');
  useLayoutEffect(() => {
    if (!isOpen) { setSide('left'); return; }
    const el = listRef.current;
    const canvas = el?.closest<HTMLElement>('[aria-roledescription="canvas"]');
    if (!el || !canvas) return;
    const r = el.getBoundingClientRect();
    const c = canvas.getBoundingClientRect();
    // Off the canvas on the left → open on the card's right (outputs side) instead.
    if (side === 'left' && r.left < c.left + 4) setSide('right');
  }, [isOpen, side, zoom]);

  useEffect(() => {
    if (!isOpen) return;
    listRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (listRef.current?.contains(t as Node)) return;
      // A press on another card's port starts a wire that may be dropped on a "Can add" row: stay open for it.
      if (t?.closest?.('[data-port]:not([data-add-slot])')) return;
      // The slot's own click toggles the connector (clickAddSlot).
      if (t?.closest?.(`[data-add-slot][data-node-id="${CSS.escape(nodeId)}"]`)) return;
      close();
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [isOpen, close, nodeId]);

  if (!isOpen) return null;
  const connector = !source && node ? node : null;
  return (
    <div
      ref={listRef}
      className={`${styles.chooser} ${connector ? styles.connector : ''} ${styles.chooserOutside}`}
      style={{ top, ['--chooser-k' as string]: k.toFixed(3) }}
      data-chooser-side={side}
      role="menu"
      aria-label={source ? 'Connect the wire to' : `Inputs of ${connector ? cardName(connector) : 'this card'}`}
      data-add-slot-chooser
      data-connector={connector ? '' : undefined}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        // R12 fix A8/PWR-5: menu keys — ↑/↓/Home/End move between the items, Esc / Tab close (focus back on the card).
        const items = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('button[data-add-slot-port], button[data-connector-item]') ?? [])];
        const step = menuKeyStep(e.key, items.indexOf(e.target as HTMLButtonElement), items.length);
        if (step !== null) { e.preventDefault(); items[step]?.focus(); return; }
        if (e.key === 'Escape') { e.preventDefault(); close(); refocusCard(nodeId); return; }
        if (e.key === 'Tab') close();
      }}
    >
      {connector ? <Connector node={connector} /> : (
        <>
          <div className={styles.chooserTitle}>{source ? 'Connect to…' : 'Add input'}</div>
          {ports.map((port) => (
            <button
              key={port.id}
              type="button"
              role="menuitem"
              className={styles.chooserItem}
              data-add-slot-port={port.id}
              onClick={(e) => { e.stopPropagation(); pick(nodeId, port, source); }}
            >
              {dot(port.type)}
              {port.label}
              <small className={styles.dim}>{port.type}{port.multi ? ' · several' : ''}</small>
            </button>
          ))}
        </>
      )}
    </div>
  );
};
