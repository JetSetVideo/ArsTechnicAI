// R19 lane CUT-UI — the Cut card face (CUT-DESIGN §2, SPEC P6 "the card shows cuts + numbered pieces"):
//   band   the sentence "Cut ‹Portrait› along ‹a 3 × 3 grid› → ‹9 pieces› · ‹trimmed› ‹PNG›" (FACE's SentenceFace; every
//          chip opens its one field in the panel; empty states are grey questions)
//   body   the wired picture, whole (contain), with the cuts drawn over it and the piece numbers as pins
//   strip  after a run: the R17 results strip (the pieces)
// Nothing to drag here: a press on the card stays "select / move the card"; a double-click on the picture opens the
// panel on its Cuts section. Header subtitle = the facts line ("600 × 800 → 9 pieces · 200 × 267 each · free — no model").
// No price, no card Run (registry `cardRun: false`), no model chip.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import type { Size } from '@/lib/cut/types';
import { cutFacts, cutPlan, cutSentence, piecesOf, specFromParams } from '@/lib/cut/plan';
import { pieceAt } from '@/lib/cut/hit';
import { usePipelineStore } from '@/stores/pipelineStore';
import { FactsLine, SentenceFace } from '../nodePanels/SentenceFace';
import { faceWords, shortWarnings } from './faceWords';
export { faceWords };
import { CutOverlay } from './CutOverlay';
import { useCutSources } from './cutSources';
import { requestCutField, type CutField } from './cutFields';
import styles from './Cut.module.css';

/** The saved picture of one piece (newest version of that piece, if the card has run). */
function pieceVariant(node: PipelineNode, piece: number): NodeVariant | undefined {
  return node.variants.find((v) => !!v.image && (v.meta?.cut as { piece?: number } | undefined)?.piece === piece);
}

/** Height a default-size Cut card takes when its picture arrives (sentence band + a readable picture + strip). */
export const CUT_CARD_H = 440;

/** The cuts + pins over the picture's DRAWN box (contain) inside the face's stage.
 *  After a run, moving the cursor across a piece edge shows the next piece in that cell. */
function FaceArt({ size, node }: { size: Size; node: PipelineNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const down = useRef<{ x: number; y: number; piece: number } | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return undefined;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  const spec = useMemo(() => specFromParams(node.params), [node.params]);
  const pieces = useMemo(() => piecesOf({ ...spec, skip: [] }, size).pieces, [spec, size]);
  const k = box.w && box.h ? Math.min(box.w / size.w, box.h / size.h) : 0;
  const w = size.w * k; const h = size.h * k;
  const left = (box.w - w) / 2; const top = (box.h - h) / 2;
  const MAX_PINS = 48;
  const hot = hover != null ? pieces.find((p) => p.piece === hover) : undefined;
  const hotVariant = hot ? pieceVariant(node, hot.piece) : undefined;
  const locate = (clientX: number, clientY: number, target: HTMLElement) => {
    // Bounding rect, not clientWidth: the canvas zoom is a CSS transform, so the drawn box on screen is scaled.
    const r = target.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return pieceAt(((clientX - r.left) / r.width) * size.w, ((clientY - r.top) / r.height) * size.h, pieces);
  };
  return (
    <div ref={ref} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} data-cut-face-art>
      {k > 0 && (
        <div
          className={styles.faceArt}
          data-cut-face-pieces
          data-cut-face-hover={hover ?? undefined}
          style={{ left, top, width: w, height: h, pointerEvents: pieces.length ? 'auto' : 'none' }}
          onPointerMove={(e) => {
            if (e.buttons !== 0) { setHover(null); return; }
            setHover(locate(e.clientX, e.clientY, e.currentTarget));
          }}
          onPointerLeave={() => setHover(null)}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            const piece = locate(e.clientX, e.clientY, e.currentTarget);
            const variant = piece != null ? pieceVariant(node, piece) : undefined;
            if (piece == null || !variant) return;
            const start = { x: e.clientX, y: e.clientY, piece };
            down.current = start;
            const up = (ev: PointerEvent) => {
              window.removeEventListener('pointerup', up, true);
              if (down.current !== start) return;
              down.current = null;
              if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 4) return;
              if (variant.id !== node.activeVariantId) usePipelineStore.getState().selectVariant(node.id, variant.id);
            };
            window.addEventListener('pointerup', up, true);
          }}
        >
          <CutOverlay spec={spec} size={size} small />
          {hot && hotVariant?.image && (
            <img className={styles.facePeek} src={hotVariant.image} alt="" draggable={false} data-cut-face-peek={hot.piece}
              style={{ left: hot.box.x * k, top: hot.box.y * k, width: hot.box.w * k, height: hot.box.h * k }} />
          )}
          {hot && (
            <span className={styles.faceHot} data-cut-face-hot={hot.piece}
              style={{ left: hot.box.x * k, top: hot.box.y * k, width: hot.box.w * k, height: hot.box.h * k }} />
          )}
          {pieces.slice(0, MAX_PINS).map((p) => (
            <span key={p.piece} className={`${styles.facePin} ${hover === p.piece ? styles.facePinHot : ''}`} data-cut-face-pin={p.piece}
              style={{ left: (p.box.x + p.box.w / 2) * k, top: (p.box.y + p.box.h / 2) * k, opacity: spec.skip.includes(p.piece) ? 0.4 : 1 }}>{p.piece}</span>
          ))}
          {pieces.length > MAX_PINS && <span className={styles.faceMore}>+{pieces.length - MAX_PINS} pieces</span>}
        </div>
      )}
    </div>
  );
}

function useCutCardModel(node: PipelineNode) {
  const sources = useCutSources(node);
  const sizes = useMemo(() => sources.filter((s) => s.w && s.h).map((s) => ({ w: s.w, h: s.h })), [sources]);
  const spec = useMemo(() => specFromParams(node.params), [node.params]);
  const plan = useMemo(() => cutPlan(spec, sizes), [spec, sizes]);
  const words = useMemo(() => cutSentence(spec, plan, { name: sources[0]?.name, count: sources.length }), [spec, plan, sources]);
  return { sources, spec, plan, words };
}

export function CutCardFace({ node, active }: { node: PipelineNode; active?: NodeVariant }) {
  const { sources, plan, words } = useCutCardModel(node);
  const running = usePipelineStore((st) => st.runningNodeIds.includes(node.id));
  const first = sources[0];
  const size = first && first.w && first.h ? { w: first.w, h: first.h } : null;
  // Annotate precedent: a default-size card grows ONCE when a picture arrives, so the picture + cuts are readable under
  // the sentence (a user size always wins; never in a stage lane).
  const wantsRoom = !!first && node.height === undefined && node.inLane === false;
  useEffect(() => {
    if (wantsRoom) usePipelineStore.getState().setNodeRect(node.id, { height: CUT_CARD_H });
  }, [wantsRoom, node.id]);
  const onWord = (field: string) => { if (!field.startsWith('plain-')) requestCutField(node.id, field as CutField); };
  const failure = node.status === 'error' && node.error ? { text: String(node.error).split('\n')[0].slice(0, 160), details: String(node.error) } : null;
  return (
    <div className={styles.cardFace} data-cut-card-face data-cut-pieces={plan.total}
      onDoubleClick={(e) => { e.stopPropagation(); requestCutField(node.id, 'cuts'); }}>
      <SentenceFace node={node} kind="cut" words={faceWords(words)} onWord={onWord} strip="compact"
        // The body always shows the SOURCE with its cuts (what the card does); the pieces live in the results strip.
        active={first ? undefined : active} source={first?.src} running={running} failure={failure}
        empty={{ text: 'Wire a picture into Picture', title: 'Open the Source section', field: 'source' }}>
        {size && <FaceArt size={size} node={node} />}
      </SentenceFace>
    </div>
  );
}

/**
 * Header subtitle: the facts line (+ "Cutting…"). R19 FIX ADV-10: a warning is shown in its short form AFTER the facts
 * and never truncated ("800 × 600 → 9 pieces · free — no… · ⚠ pieces ±1 px"); the full sentence is the tooltip.
 */
export function CutCardSubtitle({ node, className }: { node: PipelineNode; className?: string }) {
  const { plan } = useCutCardModel(node);
  const running = usePipelineStore((st) => st.runningNodeIds.includes(node.id));
  const full = cutFacts(plan);
  const head = plan.warnings.length ? cutFacts({ ...plan, warnings: [] }) : full;
  const pct = running && typeof node.progress === 'number' ? ` ${Math.round(node.progress * 100)}%` : '';
  const lead = running ? `Cutting${pct}… · ` : '';
  if (running) return <div className={className} title={`${lead}${full}`} data-card-subtitle="running" data-cut-facts-line>{`${lead}${full}`}</div>;
  return <FactsLine className={className} facts={head} warning={shortWarnings(plan.warnings)} full={full} hook={{ 'data-cut-facts-line': '' }} />;
}
