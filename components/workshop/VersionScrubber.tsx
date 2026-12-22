// ─────────────────────────────────────────────────────────────────────────────
// Version scrubber + output switch on a node card with several pictures.
//
// Move the cursor across the picture: the versions flip one by one (like scrubbing a contact
// sheet), with "2 / 5 · name" and a tick strip. Click = this one becomes the front version, which
// is what the output port sends. The switch at the bottom sends ALL pictures instead: the next AI
// node then runs once per picture (stores/pipelineStore.ts, batch in runNode).
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useRef, useState } from 'react';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import styles from './VersionScrubber.module.css';

interface Props {
  node: PipelineNode;
  active: NodeVariant | undefined;
}

const nameOf = (v: NodeVariant, i: number) => v.label || `v${v.version ?? i + 1}`;

/** Cursor x (0..1 across the picture) → index among `count` versions. Pure; tested. */
export function scrubIndex(fraction: number, count: number): number {
  if (count <= 0) return -1;
  const f = Math.min(0.999999, Math.max(0, fraction));
  return Math.floor(f * count);
}

export const VersionScrubber: React.FC<Props> = ({ node, active }) => {
  const pictured = node.variants.filter((v) => v.image);
  const [hover, setHover] = useState<number | null>(null);
  const down = useRef<{ x: number; y: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const activeIndex = Math.max(0, pictured.findIndex((v) => v.id === active?.id));
  useEffect(() => {
    const el = rootRef.current;
    if (!el || pictured.length < 2) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const dir = (e.deltaY || e.deltaX) > 0 ? 1 : -1;
      const next = pictured[Math.min(pictured.length - 1, Math.max(0, activeIndex + dir))];
      if (next && next.id !== active?.id) usePipelineStore.getState().selectVariant(node.id, next.id);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [pictured, activeIndex, active?.id, node.id]);
  if (pictured.length < 2) return null;

  const shown = hover ?? activeIndex;
  const shownVariant = pictured[shown];
  const all = !!node.outputAll;

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 0) { setHover(null); return; } // a drag in progress moves the card, not the versions
    const r = e.currentTarget.getBoundingClientRect();
    setHover(scrubIndex((e.clientX - r.left) / Math.max(1, r.width), pictured.length));
  };

  return (
    <div
      ref={rootRef}
      className={styles.scrub}
      data-version-scrubber
      data-canvas-overlay
      onPointerMove={onMove}
      onPointerLeave={() => setHover(null)}
      onPointerDown={(e) => {
        // The card captures the pointer for dragging, so `click` never reaches us: commit on the
        // window's pointerup instead, only when the pointer did not travel (not a drag).
        if (hover == null || hover === activeIndex || e.button !== 0) return;
        const pickedId = pictured[hover].id;
        const start = { x: e.clientX, y: e.clientY };
        down.current = start;
        const up = (ev: PointerEvent) => {
          window.removeEventListener('pointerup', up, true);
          if (down.current !== start) return;
          down.current = null;
          if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 4) return; // that was a drag
          usePipelineStore.getState().selectVariant(node.id, pickedId);
          setHover(null);
        };
        window.addEventListener('pointerup', up, true);
      }}
      title="Move across the picture or scroll to flip through the files in order · click to send this one"
    >
      {hover != null && hover !== activeIndex && shownVariant?.image && (
        <img className={styles.peek} src={shownVariant.image} alt="" draggable={false} />
      )}

      {node.type !== 'import' && <div className={styles.bar} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        <div className={styles.ticks} aria-hidden>
          {pictured.map((v, i) => (
            <span
              key={v.id}
              className={styles.tick}
              data-active={i === activeIndex ? 'true' : undefined}
              data-hover={hover === i ? 'true' : undefined}
              data-sent={all || i === activeIndex ? 'true' : undefined}
            />
          ))}
        </div>
        <div className={styles.row}>
          <span className={styles.label} data-scrub-label>
            {shown + 1}/{pictured.length} · {shownVariant ? nameOf(shownVariant, shown) : ''}
            {hover != null && hover !== activeIndex ? ' — click to send' : ''}
          </span>
          <span className={styles.switch} role="group" aria-label="What the output sends">
            <button
              type="button"
              data-output-mode="one"
              aria-pressed={!all}
              title="The output sends only the front picture"
              onClick={() => usePipelineStore.getState().setOutputAll(node.id, false)}
            >
              This one
            </button>
            <button
              type="button"
              data-output-mode="all"
              aria-pressed={all}
              title="The output sends every picture: the next AI node runs once per picture"
              onClick={() => usePipelineStore.getState().setOutputAll(node.id, true)}
            >
              All {pictured.length}
            </button>
          </span>
        </div>
      </div>}
    </div>
  );
};
