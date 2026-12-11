// R12 A1 — the add slot of adaptive cards ("+ input") and its port chooser.
//   • A wire dropped on the add slot or on the card body goes to the only compatible free input; when several
//     fit, the chooser lists them (exact type first) and the pick links the wire.
//   • Clicking the add slot with no wire pending lists the free inputs; a pick starts a pending wire FROM that
//     input (click an output to finish).
import React, { useEffect, useRef } from 'react';
import { create } from 'zustand';
import type { PipelinePort } from '@/types/pipeline';
import { routeWire, wiredInputIds } from '@/lib/pipeline/adaptivePorts';
import { usePipelineStore } from '@/stores/pipelineStore';
import { PORT_COLORS } from '../geometry';
import { usualInputsFirst } from '@/lib/pipeline/wireGesture';
import { menuKeyStep } from '@/lib/pipeline/addMenuSearch';
import { announce } from '../flow/canvasAnnouncer';
import styles from './PromptComposition.module.css';

interface WireSource { from: string; fromPort: string; type: string }

interface ChooserState {
  nodeId: string | null;
  ports: PipelinePort[];
  /** The wire waiting for a port (null = the user is adding an input from the slot). */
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
  const route = routeWire(target, pending.portType, wiredInputIds(targetId, store.edges));
  if (route.kind === 'none') return 'none';
  if (route.kind === 'port') return store.completeEdge(targetId, route.port.id, route.port.type, 'in') ? 'linked' : 'none';
  // R12 fix PWR-10: the usual input for this wire is listed first (a picture is a reference before it is a sketch).
  useAddSlotChooser.getState().open(targetId, usualInputsFirst(route.ports, pending.portType), { from: pending.from, fromPort: pending.fromPort, type: pending.portType });
  store.cancelEdge();
  return 'choosing';
}

/** Click on the add slot: finish a pending output wire there, or list the free inputs. */
export function clickAddSlot(nodeId: string, free: PipelinePort[]): void {
  const pending = usePipelineStore.getState().pendingEdge;
  if (pending?.origin === 'output') { routeDroppedWire(nodeId); return; }
  useAddSlotChooser.getState().open(nodeId, free, null);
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
    if (store.completeEdge(nodeId, port.id, port.type, 'in')) announce(`Connected to ${port.label}.`);
    refocusCard(nodeId, port.id);
    return;
  }
  store.startEdge(nodeId, port.id, port.type, 'in');
  announce(`Wire started from ${port.label}. Tab to an output port and press Enter to connect; Escape cancels.`);
  refocusCard(nodeId, port.id);
}

/** The chooser, drawn inside the card beside its add slot. */
export const AddSlotChooser: React.FC<{ nodeId: string; top: number }> = ({ nodeId, top }) => {
  const openFor = useAddSlotChooser((s) => s.nodeId);
  const ports = useAddSlotChooser((s) => s.ports);
  const source = useAddSlotChooser((s) => s.source);
  const close = useAddSlotChooser((s) => s.close);
  const listRef = useRef<HTMLDivElement>(null);
  const isOpen = openFor === nodeId;

  useEffect(() => {
    if (!isOpen) return;
    listRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onDown = (e: PointerEvent) => { if (!listRef.current?.contains(e.target as Node)) close(); };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [isOpen, close]);

  if (!isOpen) return null;
  return (
    <div
      ref={listRef}
      className={styles.chooser}
      style={{ top }}
      role="menu"
      aria-label={source ? 'Connect the wire to' : 'Add an input'}
      data-add-slot-chooser
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        // R12 fix A8/PWR-5: menu keys — ↑/↓/Home/End move between the ports, Esc / Tab close (focus back on the card).
        const items = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('[data-add-slot-port]') ?? [])];
        const step = menuKeyStep(e.key, items.indexOf(e.target as HTMLButtonElement), items.length);
        if (step !== null) { e.preventDefault(); items[step]?.focus(); return; }
        if (e.key === 'Escape') { e.preventDefault(); close(); refocusCard(nodeId); return; }
        if (e.key === 'Tab') close();
      }}
    >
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
          <span className={styles.portDot} style={{ background: PORT_COLORS[port.type] ?? '#8a8aa2' }} aria-hidden />
          {port.label}
          <small className={styles.dim}>{port.type}{port.multi ? ' · several' : ''}</small>
        </button>
      ))}
    </div>
  );
};
