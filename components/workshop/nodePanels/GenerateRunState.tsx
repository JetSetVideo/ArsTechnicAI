// R12 lane RUN — inspector pieces for the run state (spec R1/R3; R12 FIX LK4/LK6/LK7/LK9/PWR-7/A11/NB-11):
//   useGenerateRunState  → the same run state as the card button (lib/pipeline/runState.ts)
//   ModelFixNote         → a model failure explained ON the model field, with the models the key may still reach
//   useModelFixFocus     → the card's "Fix model" focuses the model field here
//   useModelOptionNotes  → marks models this key already failed on, for the model <select>
// Generate (image + text mode) and the Prompt's AI writing share ModelFixNote.
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import type { GeneratePlan } from '@/lib/pipeline/generatePlan';
import {
  cardModel, cardModelFor, currentModelFix, deriveRunState, isModelUnreachable, modelChoices, modelDisplayName, modelFailureFor, modelFailureOf,
  modelFailuresVersion, modelParamOf, noteModelFailure, subscribeModelFailures, subscribeModelFix, untriedAlternatives, type CardModel,
  type ModelFailure, type RunState,
} from '@/lib/pipeline/runState';
import { textModelOf } from '@/lib/pipeline/bananaModels';
import { planBlockers } from '@/lib/pipeline/runners/generate';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useKeyModels } from '@/lib/ai/keyModels';
import s from './GenerateRunState.module.css';

export interface GenerateRunState {
  state: RunState;
  failure?: ModelFailure;
  model?: CardModel;
}

/** Field ids a "Fix model" request may focus, first match wins (Generate image / text model, Prompt model, the note). */
const FIX_TARGETS = '[data-gen-param="model"], [data-gen-param="textModel"], [data-writing-param="model"], [data-gen-model-fix]';

export function useGenerateRunState(node: PipelineNode, plan: GeneratePlan, running: boolean, apiKey?: string): GenerateRunState {
  useSyncExternalStore(subscribeModelFailures, modelFailuresVersion, modelFailuresVersion);
  const failure = modelFailureFor(node.id);
  const model = cardModel(node);
  const state = deriveRunState({
    runs: true, running, status: node.status, error: node.error, failure, blockers: planBlockers(plan, node.params),
    hasOutput: node.variants.length > 0, model: model?.apiModel, unreachable: isModelUnreachable(model?.apiModel, apiKey),
  });
  return { state, failure, model };
}

/** Focus + scroll the model field (or the note standing in for it) when the card asked for "Fix model". */
export function useModelFixFocus(nodeId: string, rootRef: React.RefObject<HTMLElement>): void {
  const request = useSyncExternalStore(subscribeModelFix, currentModelFix, currentModelFix);
  useEffect(() => {
    if (!request || request.nodeId !== nodeId) return;
    // The inspector may still be opening (and its sections mounting): try a few frame-independent ticks
    // (rAF is throttled in hidden tabs) until the field exists.
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = () => {
      const target = rootRef.current?.querySelector<HTMLElement>(FIX_TARGETS);
      if (target) {
        target.scrollIntoView({ block: 'center' });
        target.focus({ preventScroll: true });
        return;
      }
      if ((tries += 1) < 10) timer = setTimeout(attempt, 60);
    };
    timer = setTimeout(attempt, 60);
    return () => clearTimeout(timer);
  }, [request, nodeId, rootRef]);
}

/** PWR-7: option value → " — not available to your key" for models this key already failed on. */
export function useModelOptionNotes(node: PipelineNode, apiKey?: string): (value: string) => string | undefined {
  useSyncExternalStore(subscribeModelFailures, modelFailuresVersion, modelFailuresVersion);
  // R16 H2 (MODEL P-M4): what the free probe / earlier runs know about the key.
  const km = useKeyModels(apiKey);
  const choices = modelChoices(node, { failure: modelFailureFor(node.id), apiKey, served: km.served, worked: km.worked });
  return (value) => {
    const c = choices.find((x) => x.id === value);
    if (!c) return undefined;
    if (c.tried) return ' — not available to your key';
    if (c.worked) return ' · worked with your key';
    if (c.listed === false) return ' · not listed for your key';
    return c.listed ? ' · listed for your key' : undefined;
  };
}

/**
 * The model error, attached to the field it concerns: what failed (names users know + ids), what the server
 * suggests, and one-click switches to the models the key has not failed on yet (each says what it still needs).
 */
export const ModelFixNote: React.FC<{
  node: PipelineNode;
  failure?: ModelFailure;
  /** The card's current model (the one that failed). */
  model?: CardModel;
  /** Fallback message when the failure came back from a saved project (no structured record). */
  error?: string;
  apiKey?: string;
  hasPicture?: boolean;
  /** Extra line under the head (e.g. the inspector Retry refusal). */
  notice?: string;
}> = ({ node, failure, model, error, apiKey, hasPicture, notice }) => {
  const setParam = usePipelineStore((st) => st.setParam);
  const noteRef = useRef<HTMLDivElement>(null);
  const choices = modelChoices(node, { failure, apiKey, hasPicture });
  const alternatives = untriedAlternatives(node, choices);
  const param = modelParamOf(node);
  // LK9: no record of its own (the key failed on this model earlier, on this or another card) — say so.
  const message = failure?.message ?? error
    ?? `Your key could not reach ${model?.short ?? 'this model'} earlier in this session — nothing was sent this time.`;
  const tried = failure?.tried ?? choices.filter((c) => c.tried).map((c) => c.apiModel);
  const pick = (id: string) => {
    // Keep the keyboard on the field that changed (the note unmounts once the card is runnable again).
    const panel = noteRef.current?.closest<HTMLElement>('[data-w10-panel]');
    setParam(node.id, param, id);
    setTimeout(() => panel?.querySelector<HTMLElement>(FIX_TARGETS)?.focus({ preventScroll: true }), 0);
  };
  return (
    <div ref={noteRef} className={s.note} role="alert" tabIndex={-1} data-gen-error data-gen-model-fix>
      <div className={s.head}><AlertTriangle size={12} aria-hidden="true" /> {model?.short ?? 'This model'} is not available to your key</div>
      {notice && <div className={s.notice} data-gen-retry-refused>{notice}</div>}
      <div className={s.message}>{message}</div>
      {tried.length > 0 && <div className={s.tried}>Tried: {tried.map(modelDisplayName).join(', ')}</div>}
      {failure?.suggestion && <div className={s.suggestion}>Server suggests: {/^[a-z0-9.-]+$/i.test(failure.suggestion) ? modelDisplayName(failure.suggestion) : failure.suggestion}</div>}
      {alternatives.length > 0 ? (
        <div className={s.alts} role="group" aria-label="Models to try instead">
          {alternatives.map((a) => (
            <button key={a.id} type="button" className={s.alt} data-gen-model-alt={a.id} onClick={() => pick(a.id)}
              title={a.needs ? `Use ${a.label} — it ${a.needs}` : `Use ${a.label} on this card`}>
              Use {a.label}{a.needs ? ` (${a.needs})` : ''}
            </button>
          ))}
        </div>
      ) : (
        <div className={s.suggestion}>No other model on this card is left to try: add a Google AI Studio key that can call it (Settings → AI Provider).</div>
      )}
    </div>
  );
};

/**
 * R12 LK6: a Prompt's AI writing / Improve with AI failure. A model the key cannot reach gets the same note as
 * Generate (on the AI writing Model field, with one-click switches); other failures return null (the panel keeps
 * its plain line). The failure is also recorded, so the card and the Model select know it too (LK9/PWR-7).
 */
export const AiModelFixNote: React.FC<{ node: PipelineNode; error: unknown; apiKey?: string }> = ({ node, error, apiKey }) => {
  const failure = modelFailureOf(error) ?? undefined;
  useEffect(() => { if (failure) noteModelFailure(node.id, failure, apiKey); }, [failure, node.id, apiKey]);
  if (!failure) return null;
  return (
    <ModelFixNote node={node} failure={failure} model={cardModelFor(textModelOf(node.params, 'model'))} apiKey={apiKey} />
  );
};
