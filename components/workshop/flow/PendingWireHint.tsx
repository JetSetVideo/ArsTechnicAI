import React, { useLayoutEffect, useRef } from 'react';
import { HINT_OFFSET, PENDING_WIRE_HINT, hintPlacement } from '@/lib/pipeline/wireGesture';
import type { PipelineViewport } from '@/types/pipeline';
import type { DrawnWire } from './useWireDrag';
import styles from './WireGesture.module.css';

interface Props {
  canvasRef: React.RefObject<HTMLDivElement>;
  wire: DrawnWire | null;
  viewport: PipelineViewport;
}

/**
 * R12 W4: while a wire is pending, a hint beside the pointer says what each gesture does.
 * It flips to the pointer's left before the inspector / right edge and above the pointer before the Film order strip
 * / bottom edge (SF-1), and hides while the link wheel holds the wire (the wheel speaks for itself).
 */
export function PendingWireHint({ canvasRef, wire, viewport }: Props) {
  const hintRef = useRef<HTMLDivElement>(null);
  const visible = !!wire && !wire.held;
  const pointerX = wire ? viewport.x + wire.end.x * viewport.zoom : 0;
  const pointerY = wire ? viewport.y + wire.end.y * viewport.zoom : 0;

  useLayoutEffect(() => {
    const hint = hintRef.current;
    const canvas = canvasRef.current;
    if (!hint || !canvas) return;
    const bounds = canvas.getBoundingClientRect();
    const inspectorLeft = canvas.parentElement?.querySelector('[data-inspector-panel]')?.getBoundingClientRect().left;
    const stripTop = canvas.querySelector('[data-film-strip]')?.getBoundingClientRect().top;
    const placed = hintPlacement({
      pointer: { x: pointerX, y: pointerY },
      size: { w: hint.offsetWidth, h: hint.offsetHeight },
      usable: {
        right: inspectorLeft != null && inspectorLeft > bounds.left ? inspectorLeft - bounds.left : bounds.width,
        bottom: stripTop != null && stripTop > bounds.top ? Math.min(bounds.height, stripTop - bounds.top) : bounds.height,
      },
    });
    hint.style.left = `${placed.left}px`;
    hint.style.top = `${placed.top}px`;
  }, [canvasRef, pointerX, pointerY, visible]);

  if (!visible) return null;
  return (
    <div
      ref={hintRef}
      className={styles.hint}
      style={{ left: pointerX + HINT_OFFSET.x, top: pointerY + HINT_OFFSET.y }}
      role="status"
      data-wire-hint
    >
      {PENDING_WIRE_HINT}
    </div>
  );
}
