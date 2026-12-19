// R16 lane CARD (GN-4, GN-6, H3) — the Generate card face = the runnable sentence.
//
// Registered by lane PANEL: `registerNodePanel('generate', { Panel, replaceForm: true, ownsRun: true, cardRun: false,
// Card: GenerateCardFace })`, and PANEL drops `registerCardNote('generate', …)` (this face replaces the note + the empty
// preview: ONE block). With `cardRun: false` the card has no Run / Set up button and its subtitle carries status · model
// (· price, see artifacts/r16-generate/card/proposals.md).
//
// The face covers the whole preview box with an opaque surface and draws, top → bottom:
//   1. the sentence  Make ‹1 picture› ‹square› ‹1K›   — every word is a button that opens its inspector field;
//   2. a question (S4, neutral grey) when something is missing, or the batch formula when it makes several runs;
//   3. the output line  → ‹Library · <next file name>›  (GN-6 / H9, `outputLine`);
//   4. the newest picture (object-fit contain, never under text) / its text / a quiet empty mark.
// The band sits ABOVE the version scrubber (z 3) so its words stay clickable; the versions badge (z 4) keeps its corner.
import React from 'react';
import { ArrowRight, ImageOff } from 'lucide-react';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import { planFromGraph } from '@/lib/pipeline/planCache';
import { quoteRun } from '@/lib/pipeline/runQuote';
import { outputLine } from '@/lib/files/outputName';
import { useCheckedNames } from './nextNames';
import { faceModel, fieldSelector, requestGenerateField, type FaceModel, type FacePlan, type GenerateFaceField } from './generateFaceModel';
import s from './GenerateCardFace.module.css';

export { requestGenerateField, subscribeGenerateField, currentGenerateField, type GenerateFaceField } from './generateFaceModel';

// ── One plan per card, from PERF's identity-keyed cache (lib/pipeline/planCache.ts — the same plan the toolbar and
//    panel read); the face model is memoised per plan object, so drags/selection never rebuild it. ──

const faceByPlan = new WeakMap<object, { params: unknown; model: FaceModel }>();
/** R16 PERF-01 (P-CARD-2): the last face per card, so equal words keep the same object across plans. */
const lastFace = new Map<string, { json: string; model: FaceModel }>();

function useFaceModel(node: PipelineNode): FaceModel {
  const project = useUserStore((st) => st.currentProject?.name) ?? '';
  React.useEffect(() => () => { lastFace.delete(node.id); }, [node.id]);
  return usePipelineStore((st) => {
    const live = st.nodes.find((n) => n.id === node.id) ?? node;
    const plan = planFromGraph(live, st.nodes, st.edges, { project: project || undefined });
    const hit = faceByPlan.get(plan);
    if (hit && hit.params === live.params) return hit.model;
    // R16 FIX K4: blocked only because wired cards have not run yet → "Waits for <card> (runs first)", the toolbar's
    // own answer (quoteRun `waitsFor`). Asked only for a blocked card with wires (rare; the plan cache keys the rest).
    const waits = plan.blockers.length ? cardWaitsFor(live.id, st.nodes, st.edges, project || undefined) : [];
    const fresh = faceModel(plan as unknown as FacePlan, live.params ?? {}, waits);
    // R16 PERF-01: a keystroke upstream changes the plan, rarely the face — equal words keep the same object (no re-render).
    const json = JSON.stringify(fresh);
    const prev = lastFace.get(node.id);
    const model = prev && prev.json === json ? prev.model : fresh;
    if (model === fresh) lastFace.set(node.id, { json, model });
    faceByPlan.set(plan, { params: live.params, model });
    return model;
  });
}

/**
 * R16 FIX K4: titles of the wired cards this Generate waits for (they run first in Run selection) — the toolbar's own
 * answer (`quoteRun(…, { only: [id] }).nodes[id].waitsFor`). [] for a card with no wires in.
 */
export function cardWaitsFor(id: string, nodes: PipelineNode[], edges: PipelineEdge[], project?: string): string[] {
  if (!edges.some((e) => e.to === id)) return [];
  return quoteRun(nodes, edges, { only: [id], project }).nodes[id]?.waitsFor ?? [];
}

// ── Word → inspector field ────────────────────────────────────────────────────────────────────────────────

/** Open the card's inspector on Params and bring the field into view (PANEL may also react to the request). */
export function openGenerateField(nodeId: string, field: GenerateFaceField): void {
  usePipelineStore.getState().openInspectorTab(nodeId, 'params');
  requestGenerateField(nodeId, field);
  if (typeof document === 'undefined') return;
  let tries = 0;
  const look = () => {
    tries += 1;
    const el = document.querySelector<HTMLElement>(fieldSelector(field));
    if (el) {
      el.scrollIntoView({ block: 'center' });
      const target = el.matches('input, select, textarea, button') ? el : el.querySelector<HTMLElement>('input, select, textarea, button');
      target?.focus({ preventScroll: true });
      return;
    }
    if (tries < 12) setTimeout(look, 50);
  };
  setTimeout(look, 30);
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

function Word({ nodeId, field, text, label, dim, className }: { nodeId: string; field: GenerateFaceField; text: string; label: string; dim?: boolean; className?: string }) {
  return (
    <button type="button" className={`${s.word} ${dim ? s.wordDim : ''} ${className ?? ''}`} data-gen-face-word={field}
      aria-label={label} title={label} onPointerDown={stop} onDoubleClick={stop}
      onClick={(e) => { e.stopPropagation(); if (e.detail >= 2) return; openGenerateField(nodeId, field); }}>
      {text}
    </button>
  );
}

/** The card's plan (same cached object the face model was built from) — for the checked output names (K5). */
function usePlan(node: PipelineNode) {
  const project = useUserStore((st) => st.currentProject?.name) ?? '';
  return usePipelineStore((st) => planFromGraph(st.nodes.find((n) => n.id === node.id) ?? node, st.nodes, st.edges, { project: project || undefined }));
}

export function GenerateCardFace({ node, active }: { node: PipelineNode; active?: NodeVariant }) {
  const face0 = useFaceModel(node);
  const plan = usePlan(node);
  // R16 FIX K5 (ADV-01/11): the names the next run REALLY writes (server-checked against the Library).
  const checked = useCheckedNames(plan, node.params);
  const face = React.useMemo(
    () => (checked ? { ...face0, output: outputLine(plan, node.params ?? {}, checked) } : face0),
    [face0, checked, plan, node.params],
  );
  const imageVersions = node.variants.filter((v) => v.image).length;
  const failed = node.status === 'error' && !!node.error;

  return (
    <div className={s.face} data-gen-face data-node-id={node.id} data-gen-face-state={face.status?.kind ?? (failed ? 'failed' : 'ready')}>
      <div className={s.band} data-badge-top={imageVersions > 1 ? '1' : '0'}>
        <p className={s.sentence} data-gen-face-sentence>
          {face.words.map((w) => (
            <React.Fragment key={w.field}>
              {w.lead && <span className={s.lead}>{w.lead}</span>}
              <Word nodeId={node.id} field={w.field} text={w.text} label={w.label} dim={w.dim} />
            </React.Fragment>
          ))}
        </p>
        {failed ? (
          <p className={s.failed} data-gen-face-status="failed" title={node.error}>{node.error}</p>
        ) : face.status ? (
          <p className={s.status} data-gen-face-status={face.status.kind}>
            <Word nodeId={node.id} field={face.status.field} text={face.status.text} label={`${face.status.title} — open it in the inspector`}
              className={face.status.kind === 'question' ? s.question : s.batch} />
          </p>
        ) : null}
        <p className={s.output} data-gen-output-line data-gen-output-library={face.output.library ? '1' : '0'}>
          <ArrowRight size={12} aria-hidden className={s.arrow} />
          <Word nodeId={node.id} field={face.output.library ? 'nameTemplate' : 'saveTo'} text={face.output.text}
            label={`${face.output.title} Change the name or place in the inspector.`} className={s.file} />
        </p>
      </div>
      <div className={s.body} aria-hidden={!active?.image && !active?.text}>
        {active?.image ? (
          <img className={s.picture} src={active.image} alt={node.title} draggable={false} />
        ) : active?.text ? (
          <div className={s.text}>{active.text}</div>
        ) : (
          <span className={s.empty}><ImageOff size={16} aria-hidden /></span>
        )}
      </div>
    </div>
  );
}

export default GenerateCardFace;
