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
import { usePipelineStore } from '@/stores/pipelineStore';
import { FactsLine, SentenceFace } from '../nodePanels/SentenceFace';
import { faceWords, shortWarnings } from './faceWords';
export { faceWords };
import { CutOverlay } from './CutOverlay';
import { useCutSources } from './cutSources';
import { requestCutField, type CutField } from './cutFields';
import styles from './Cut.module.css';

/** Height a default-size Cut card takes when its picture arrives (sentence band + a readable picture + strip). */
export const CUT_CARD_H = 440;

/** The cuts + pins over the picture's DRAWN box (contain) inside the face's stage. */
function FaceArt({ size, node }: { size: Size; node: PipelineNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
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
  return (
    <div ref={ref} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} data-cut-face-art>
      {k > 0 && (
        <div className={styles.faceArt} style={{ left, top, width: w, height: h }}>
          <CutOverlay spec={spec} size={size} small />
          {pieces.slice(0, MAX_PINS).map((p) => (
            <span key={p.piece} className={styles.facePin} data-cut-face-pin={p.piece}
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
      <SentenceFace node={node} kind="cut" words={faceWords(words)} onWord={onWord}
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
