// R16 lane CARD (GN-4, GN-6, H3) — the Generate card face = the runnable sentence.
// R17 lane FACE: + the model chip in the sentence (L2), the exact prompt's first lines (L5), the results strip
// (L7, GenerateVersionStrip) and a failed run in one plain sentence + its fix, raw text under "Details" (L10).
//
// Registered by lane PANEL: `registerNodePanel('generate', { Panel, replaceForm: true, ownsRun: true, cardRun: false,
// Card: GenerateCardFace })`, and PANEL drops `registerCardNote('generate', …)` (this face replaces the note + the empty
// preview: ONE block). With `cardRun: false` the card has no Run / Set up button and its subtitle carries status · model
// (· price, see artifacts/r16-generate/card/proposals.md).
//
// The face covers the whole preview box with an opaque surface and draws, top → bottom:
//   1. the sentence  Make ‹1 picture› ‹square› ‹1K› with ‹Nano Banana 3›  — option words open their inspector field,
//      the model word is the ModelChip (its own menu);
//   2. the exact words run 1 sends, 2 lines (“+N more prompts” for lists) — click opens “What will be sent”;
//   3. a question (S4, neutral grey) when something is missing, the batch formula, or a failed run (plain + fix);
//   4. the output line  → ‹Library · <next file name>›  (GN-6 / H9, `outputLine`);
//   5. the shown picture (object-fit contain, never under text) / its text / a quiet empty mark;
//   6. the results strip: thumbnails newest first + batch · time · place · file + Show in Explorer.
// The band sits ABOVE the version scrubber (z 3) so its words stay clickable; the versions badge (z 4) keeps its corner.
import React from 'react';
import { ArrowRight, ImageOff, Quote } from 'lucide-react';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useToastStore } from '@/stores/toastStore';
import { cardModel, modelBlocked, modelFailureFix, modelFailureFor, modelFailuresVersion, modelSwitch, subscribeModelFailures } from '@/lib/pipeline/runState';
import { planFromGraph } from '@/lib/pipeline/planCache';
import { quoteRun } from '@/lib/pipeline/runQuote';
import { outputLine, type OutputLine as OutputLineView } from '@/lib/files/outputName';
import { isFileMissing, lastSaved, missingFilesVersion, missingText, noteFileMissing, subscribeMissingFiles, versionRows } from '@/lib/pipeline/versionInfo';
import { useCheckedNames } from './nextNames';
import { useKeyModels } from '@/lib/ai/keyModels';
import { faceFailure, faceModel, facePrompt, fieldSelector, requestGenerateField, setWordFor, subjectSetSource, type FaceFailure, type FaceModel, type FacePlan, type FacePrompt, type GenerateFaceField } from './generateFaceModel';
import { ModelChip } from './ModelChip';
import { openSettings } from '@/components/layout/shellEvents';
import { GenerateVersionStrip, MidName } from './GenerateVersionStrip';
import s from './GenerateCardFace.module.css';

export { requestGenerateField, subscribeGenerateField, currentGenerateField, type GenerateFaceField } from './generateFaceModel';

// ── One plan per card, from PERF's identity-keyed cache (lib/pipeline/planCache.ts — the same plan the toolbar and
//    panel read); the face model is memoised per plan object, so drags/selection never rebuild it. ──

const faceByPlan = new WeakMap<object, { params: unknown; model: FaceModel }>();

/**
 * R17 perf gate: the face's selectors (sentence, prompt head) ask for the same card plan within ONE store change —
 * remember it per (nodes, edges) snapshot so the second ask costs a map lookup, not another `planDeps` walk.
 */
const plansByState = new WeakMap<PipelineNode[], { edges: PipelineEdge[]; plans: Map<string, ReturnType<typeof planFromGraph>> }>();
function cardPlan(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[], project: string): { live: PipelineNode; plan: ReturnType<typeof planFromGraph> } {
  let memo = plansByState.get(nodes);
  if (!memo || memo.edges !== edges) { memo = { edges, plans: new Map() }; plansByState.set(nodes, memo); }
  const live = nodes.find((n) => n.id === node.id) ?? node;
  const k = `${node.id}|${project}`;
  let plan = memo.plans.get(k);
  if (!plan) { plan = planFromGraph(live, nodes, edges, { project: project || undefined }); memo.plans.set(k, plan); }
  return { live, plan };
}
/** R16 PERF-01 (P-CARD-2): the last face per card, so equal words keep the same object across plans. */
const lastFace = new Map<string, { json: string; model: FaceModel }>();

function useFaceModel(node: PipelineNode): FaceModel {
  const project = useUserStore((st) => st.currentProject?.name) ?? '';
  React.useEffect(() => () => { lastFace.delete(node.id); }, [node.id]);
  return usePipelineStore((st) => {
    const { live, plan } = cardPlan(node, st.nodes, st.edges, project);
    const hit = faceByPlan.get(plan);
    if (hit && hit.params === live.params) return hit.model;
    // R16 FIX K4: blocked only because wired cards have not run yet → "Waits for <card> (runs first)", the toolbar's
    // own answer (quoteRun `waitsFor`). Asked only for a blocked card with wires (rare; the plan cache keys the rest).
    const waits = plan.blockers.length ? cardWaitsFor(live.id, st.nodes, st.edges, project || undefined) : [];
    // R17 L5 (perf gate): the prompt head changes on every upstream keystroke — it is drawn by <FacePromptLine>, which
    // subscribes to the head alone, so the face itself keeps the same object (no re-render of 50 faces per key).
    // R19 FIX Q9 (ADV-06): a Subject set says “one per piece” (Cut) / “one per picture” — asked only for a batched set.
    const setWord = plan.counts.sets > 1 ? setWordFor(st.nodes.find((n) => n.id === subjectSetSource(plan))?.type) : undefined;
    const { prompt: _prompt, ...fresh } = faceModel(plan as unknown as FacePlan, live.params ?? {}, waits, { setWord });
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

function Word({ nodeId, field, text, label, dim, className, children }: { nodeId: string; field: GenerateFaceField; text: string; label: string; dim?: boolean; className?: string; children?: React.ReactNode }) {
  return (
    <button type="button" className={`${s.word} ${dim ? s.wordDim : ''} ${className ?? ''}`} data-gen-face-word={field}
      aria-label={label} title={label} onPointerDown={stop} onDoubleClick={stop}
      onClick={(e) => { e.stopPropagation(); if (e.detail >= 2) return; openGenerateField(nodeId, field); }}>
      {children ?? text}
    </button>
  );
}

/**
 * R17 L5: run 1's exact words, read on their own (a string selector: equal heads never re-render). The plan is the
 * same cached object the face model was built from (planCache) — nothing is planned twice per keystroke.
 */
function useFacePrompt(node: PipelineNode): FacePrompt | null {
  const project = useUserStore((st) => st.currentProject?.name) ?? '';
  const key = usePipelineStore((st) => {
    const pr = facePrompt(cardPlan(node, st.nodes, st.edges, project).plan as unknown as FacePlan);
    return pr ? `${pr.runs}\u0000${pr.head}\u0000${pr.full}` : '';
  });
  return React.useMemo(() => {
    if (!key) return null;
    const [runs, head, ...full] = key.split('\u0000');
    return { runs: Number(runs), head, full: full.join('\u0000') };
  }, [key]);
}

/** One element for every face (R17 integrate, perf gate): React skips the icon when the prompt line re-renders per key. */
const QUOTE_ICON = <Quote size={10} aria-hidden className={s.quote} />;

function FacePromptLine({ node }: { node: PipelineNode }) {
  const prompt = useFacePrompt(node);
  if (!prompt) return null;
  return (
    <p className={s.promptLine}>
      <button type="button" className={s.prompt} data-gen-face-prompt={prompt.runs}
        aria-label={`Words sent${prompt.runs > 1 ? ' in run 1' : ''}: ${prompt.head} — open What will be sent`}
        title={`${prompt.full.length > 600 ? `${prompt.full.slice(0, 600)}…` : prompt.full}\n\nClick to open “What will be sent”.`}
        onPointerDown={stop} onDoubleClick={stop}
        onClick={(e) => { e.stopPropagation(); if (e.detail >= 2) return; openGenerateField(node.id, 'prompt'); }}>
        {QUOTE_ICON}
        <span className={s.promptText}>{prompt.head}</span>
      </button>
      {prompt.runs > 1 && <span className={s.more} data-gen-face-prompt-more>+{prompt.runs - 1} more prompt{prompt.runs > 2 ? 's' : ''}</span>}
    </p>
  );
}

/**
 * The output line with the names the next run REALLY writes (K5). The plan is read when the face's own output line
 * changes (names / place), not on every upstream keystroke (R17 perf gate: no per-key render of 50 output lines).
 */
function FaceOutputLine({ node, fallback }: { node: PipelineNode; fallback: OutputLineView }) {
  const project = useUserStore((st) => st.currentProject?.name) ?? '';
  const plan = React.useMemo(() => {
    const st = usePipelineStore.getState();
    return cardPlan(node, st.nodes, st.edges, project).plan;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fallback, node.params, project, node.id]);
  const checked = useCheckedNames(plan, node.params);
  // R17 FIX M6 (ADV-06): "Saved <last file> · next <name>" — the newest saved version first, then the next name.
  const saved = React.useMemo(() => lastSaved(versionRows(node)), [node.variants]); // eslint-disable-line react-hooks/exhaustive-deps
  const output = React.useMemo(
    () => outputLine(plan, node.params ?? {}, checked ?? null, saved),
    [checked, plan, node.params, saved],
  );
  // ONE line (never wraps): the parts that tell files apart are always drawn (middle ellipsis), so the face's height
  // does not change when names arrive or a batch saves (R17 FIX M5: the picture keeps its room).
  return (
    <p className={s.output} data-gen-output-line data-gen-output-library={output.library ? '1' : '0'} data-gen-output-saved={output.saved ? '1' : '0'}>
      <ArrowRight size={12} aria-hidden className={s.arrow} />
      <Word nodeId={node.id} field={output.library ? 'nameTemplate' : 'saveTo'} text={output.text}
        label={`${output.title} Change the name or place in the inspector.`} className={s.file}>
        {output.saved ? (
          <>
            <span className={s.fileLead}>Saved</span><MidName name={output.saved} data-gen-output-saved-name />
            {output.next && <><span className={s.fileLead}>· next</span><MidName name={output.next} data-gen-output-next />{output.more ? <span className={s.fileMore} aria-hidden>+{output.more}</span> : null}</>}
          </>
        ) : output.next ? (
          <>
            <span className={s.fileLead}>{output.where} · next</span><MidName name={output.next} data-gen-output-next />{output.more ? <span className={s.fileMore} aria-hidden>+{output.more}</span> : null}
          </>
        ) : <span className={s.fileLead}>{output.text}</span>}
      </Word>
    </p>
  );
}


/** Open Settings on AI Models (where the Google key lives) — AppShell's `ars:open-settings` event (R17 integrate). */
export function openKeySettings(): void {
  openSettings('models');
}

/** Switch the card's model from the failure line: the ModelChip's own write (one undo step, labelled). */
function switchModel(nodeId: string, to: string): void {
  const store = usePipelineStore.getState();
  const fresh = store.nodes.find((n) => n.id === nodeId);
  const change = fresh ? modelSwitch(fresh, to) : null;
  if (!fresh || !change) return;
  store.retypeNode(nodeId, change.patch);
  store.labelLastEdit(change.label);
  if (change.notices.length) useToastStore.getState().info(`${fresh.title || 'Generate'} now uses ${change.short}`, `${change.notices.join('. ')}.`);
}

/** R17 L10: the card's failed run as one plain sentence + its fix(es); the raw message only under Details. */
function useFailure(node: PipelineNode): FaceFailure | null {
  const apiKey = useSettingsStore((st) => st.settings?.aiProvider?.apiKeys?.GOOGLE_IMAGEN || st.settings?.aiProvider?.apiKey || '');
  React.useSyncExternalStore(subscribeModelFailures, modelFailuresVersion, modelFailuresVersion);
  // R17 fix-integrate: the face's ONE fix follows what the key serves (same inputs as the panel's note), live.
  const km = useKeyModels(apiKey || undefined);
  const blocked = modelBlocked(node, apiKey || undefined);
  if (!blocked && !(node.status === 'error' && node.error)) return null;
  if (blocked) {
    const fix = modelFailureFix(node, { failure: modelFailureFor(node.id), error: node.error, served: km.served, worked: km.worked, apiKey: apiKey || undefined });
    return {
      kind: 'model',
      text: fix.sentence,
      fixes: fix.fix.kind === 'switch' ? [{ id: 'switch', label: fix.fix.label, model: fix.fix.id }] : [{ id: 'key', label: fix.fix.label }],
      details: fix.details || node.error || '',
    };
  }
  return faceFailure(node.error ?? '', { model: cardModel(node)?.short });
}

function FailureLine({ node, failure }: { node: PipelineNode; failure: FaceFailure }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className={s.failed} data-gen-face-status="failed" data-gen-failure={failure.kind}>
      <p className={s.failedText} title={failure.text}>{failure.text}</p>
      <p className={s.fixes}>
        {failure.fixes.filter((f) => f.id !== 'retry').map((f) => (
          <button key={f.id} type="button" className={s.fix} data-gen-failure-fix={f.id} onPointerDown={stop} onDoubleClick={stop}
            title={f.id === 'key' ? 'Open Settings → AI Models to check the Google key' : f.id === 'switch' ? `${f.label} for this card (one undo step)` : f.label}
            onClick={(e) => {
              e.stopPropagation();
              if (f.id === 'switch' && f.model) switchModel(node.id, f.model);
              else if (f.id === 'key') openKeySettings();
              else if (f.id === 'models') openGenerateField(node.id, 'model');
            }}>
            {f.label}
          </button>
        ))}
        {failure.details && (
          <button type="button" className={s.detailsBtn} data-gen-failure-details aria-expanded={open} onPointerDown={stop} onDoubleClick={stop}
            onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}>
            {open ? 'Hide details' : 'Details'}
          </button>
        )}
      </p>
      {open && failure.details && <pre className={s.details} data-gen-failure-raw>{failure.details}</pre>}
    </div>
  );
}

/**
 * R17 FIX M6 (BRK-07): the shown picture, or "File missing — <name>" when its file is gone (the img failed). The
 * failure is shared with the strip's thumbnail and info line (versionInfo `noteFileMissing`).
 */
function FacePicture({ node, active }: { node: PipelineNode; active: NodeVariant }) {
  React.useSyncExternalStore(subscribeMissingFiles, missingFilesVersion, missingFilesVersion);
  const src = active.image!;
  if (isFileMissing(src)) {
    const name = versionRows({ variants: [active], activeVariantId: active.id })[0]?.name ?? active.label ?? 'this picture';
    return (
      <span className={s.missing} data-gen-face-missing role="img" aria-label={missingText(name)} title={`${missingText(name)} — the file is no longer in its folder; run again or pick another result.`}>
        <ImageOff size={18} aria-hidden />
        <span className={s.missingText}>{missingText(name)}</span>
      </span>
    );
  }
  return (
    <img className={s.picture} data-gen-face-picture src={src} alt={node.title} draggable={false}
      onError={() => noteFileMissing(src, true)} onLoad={() => noteFileMissing(src, false)} />
  );
}

export function GenerateCardFace({ node, active }: { node: PipelineNode; active?: NodeVariant }) {
  const face = useFaceModel(node);
  const imageVersions = node.variants.filter((v) => v.image).length;
  const failure = useFailure(node);
  const running = node.status === 'running';

  return (
    <div className={s.face} data-gen-face data-node-id={node.id} data-gen-face-state={failure && !running ? 'failed' : face.status?.kind ?? 'ready'}>
      <div className={s.band} data-badge-top={imageVersions > 1 ? '1' : '0'}>
        <p className={s.sentence} data-gen-face-sentence>
          {face.words.map((w) => (
            <React.Fragment key={w.field}>
              {w.lead && <span className={s.lead}>{w.lead}</span>}
              {w.field === 'model' || w.field === 'textModel'
                ? <ModelChip node={node} placement="card" className={s.chip} />
                : <Word nodeId={node.id} field={w.field} text={w.text} label={w.label} dim={w.dim} />}
            </React.Fragment>
          ))}
        </p>
        <FacePromptLine node={node} />
        {failure && !running ? (
          <FailureLine node={node} failure={failure} />
        ) : face.status ? (
          <p className={s.status} data-gen-face-status={face.status.kind}>
            <Word nodeId={node.id} field={face.status.field} text={face.status.text} label={`${face.status.title} — open it in the inspector`}
              className={face.status.kind === 'question' ? s.question : s.batch} />
          </p>
        ) : null}
        {/* R16 FIX K5 (ADV-01/11): the names the next run REALLY writes (server-checked against the Library). */}
        <FaceOutputLine node={node} fallback={face.output} />
      </div>
      <div className={s.body} aria-hidden={!active?.image && !active?.text}>
        {active?.image ? (
          <FacePicture node={node} active={active} />
        ) : active?.text ? (
          <div className={s.text}>{active.text}</div>
        ) : (
          <span className={s.empty}><ImageOff size={16} aria-hidden /></span>
        )}
      </div>
      <GenerateVersionStrip node={node} />
    </div>
  );
}

export default GenerateCardFace;
