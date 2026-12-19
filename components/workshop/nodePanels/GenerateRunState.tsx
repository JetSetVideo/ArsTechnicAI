// R12 lane RUN — inspector pieces for the run state (spec R1/R3; R12 FIX LK4/LK6/LK7/LK9/PWR-7/A11/NB-11):
//   useGenerateRunState  → the same run state as the card button (lib/pipeline/runState.ts)
//   ModelFixNote         → R17 L10: a model failure in one plain sentence + one fix; raw text under Details
//   useModelFixFocus     → the card's "Fix model" focuses the model field here
//   useModelOptionNotes  → marks models this key already failed on, for the model <select>
// Generate (image + text mode) and the Prompt's AI writing share ModelFixNote.
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import type { GeneratePlan } from '@/lib/pipeline/generatePlan';
import {
  cardModel, cardModelFor, currentModelFix, deriveRunState, isModelUnreachable, modelChoices, modelDisplayName, modelFailureFix, modelFailureFor, modelFailureOf,
  modelFailuresVersion, modelParamOf, modelSwitch, noteModelFailure, subscribeModelFailures, subscribeModelFix, type CardModel,
  type ModelFailure, type RunState,
} from '@/lib/pipeline/runState';
import { textModelOf } from '@/lib/pipeline/bananaModels';
import { planBlockers } from '@/lib/pipeline/runners/generate';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useKeyModels } from '@/lib/ai/keyModels';
import { openSettings } from '@/components/layout/shellEvents';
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
 * R17 L10 (GX-10): a model failure = ONE plain sentence + ONE fix (switch to a model the key serves and has not failed
 * on — else check the key); the raw API text, the models tried and the server's suggestion only under "Details".
 * Wording comes from `modelFailureFix` (runState, lane MODEL); the switch is the same one write + label as the chip.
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
}> = ({ node, failure, model, error, apiKey, notice }) => {
  const noteRef = useRef<HTMLDivElement>(null);
  const km = useKeyModels(apiKey);
  const plain = modelFailureFix(node, { failure, error, apiKey, served: km.served, worked: km.worked });
  const param = modelParamOf(node);
  // LK9: no record of its own (the key failed on this model earlier, on this or another card) — say so.
  const raw = plain.details || `Your key could not reach ${model?.short ?? 'this model'} earlier in this session — nothing was sent this time.`;
  const suggestion = failure?.suggestion
    ? (/^[a-z0-9.-]+$/i.test(failure.suggestion) ? modelDisplayName(failure.suggestion) : failure.suggestion) : '';
  const fix = plain.fix;
  const apply = () => {
    const panel = noteRef.current?.closest<HTMLElement>('[data-w10-panel], [data-writing-panel]') ?? document.body;
    if (fix.kind === 'key') {
      openAiSettings();
      return;
    }
    const store = usePipelineStore.getState();
    const fresh = store.nodes.find((n) => n.id === node.id);
    if (!fresh) return;
    const change = node.type === 'generate' ? modelSwitch(fresh, fix.id) : null;
    if (change) {
      store.retypeNode(node.id, change.patch);
      store.labelLastEdit(change.label);
    } else {
      store.setParam(node.id, param, fix.id);
    }
    // Keep the keyboard in the panel (the note unmounts once the card is runnable again).
    setTimeout(() => panel?.querySelector<HTMLElement>(FIX_TARGETS)?.focus({ preventScroll: true }), 0);
  };
  return (
    <div ref={noteRef} className={s.note} role="alert" tabIndex={-1} data-gen-error data-gen-model-fix>
      <div className={s.head} data-gen-fail-sentence><AlertTriangle size={12} aria-hidden="true" /> {plain.sentence}</div>
      {notice && <div className={s.notice} data-gen-retry-refused>{notice}</div>}
      <div className={s.alts}>
        <button type="button" className={s.alt} data-gen-model-alt={fix.kind === 'switch' ? fix.id : 'key'} data-gen-fail-fix={fix.kind}
          onClick={apply} title={fix.kind === 'switch' ? `${fix.label} on this card (one undo step)` : 'Open Settings → AI Models'}>
          {fix.label}
        </button>
      </div>
      <details className={s.details} data-gen-fail-details>
        <summary>Details</summary>
        <div className={s.message}>{raw}</div>
        {suggestion && <div className={s.suggestion}>Server suggests: {suggestion}</div>}
      </details>
    </div>
  );
};

/**
 * Open Settings (AppShell opens it on ⌘, — the same shortcut the menu shows). `ars:open-settings` names the tab for a
 * listener proposed to AppShell (artifacts/r17-generate-node/panel/proposals.md); harmless while nothing listens.
 */
function openAiSettings(): void {
  if (typeof window === 'undefined') return;
  openSettings('models');
}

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
