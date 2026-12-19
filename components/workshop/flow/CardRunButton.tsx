// R12 lane RUN — the card's run-state button (spec R1). Replaces the old "Set up" / "Generate" / "Apply" button.
//
// R19 SPEND (P1 — one spender): the card NEVER runs and never shows a price. Paid cards have no footer at all
// (registry default `cardRun: false`); what is left here, for the free / hand-made cards that keep a footer:
//   • a plan-only card (Palette, Location, Animatic, Mix, Publish… — it only writes a plan) shows "Plan only";
//   • a card whose model is out of reach shows "Fix model" (opens the Model field — nothing runs);
//   • a running card shows "Running…"; a failed one "Failed" (opens the inspector to read why);
//   • otherwise only the provider dot + model name (an AI writing Prompt) — Run lives in the toolbar (Run selection /
//     Run pipeline) and in the panel's "Run this card" (= the toolbar path, flow/RunTargetButton runThisCard).
// Walk hooks kept: [data-card-run] (action: open | fix-model | none), [data-run-state], [data-card-model]; new: [data-plan-only].
import React, { useSyncExternalStore } from 'react';
import { Loader2, ScrollText, Settings2, Wrench } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { cardRuns, isPlanOnly, PLAN_ONLY, PLAN_ONLY_TITLE } from '@/lib/pipeline/runQuote';
import {
  answeredBy, cardModel, deriveRunState, isModelUnreachable, modelFailureFor, modelFailuresVersion, requestModelFix,
  subscribeModelFailures,
} from '@/lib/pipeline/runState';
import { usePipelineStore } from '@/stores/pipelineStore';
import wf from '../WorkshopFlow.module.css';
import s from './CardRunButton.module.css';

type Shown = { label: string; icon: React.ReactNode; tone: string; action: 'open' | 'fix-model' | 'none'; title: string };
const WHERE = 'Run it from the toolbar (Run selection) or the panel’s “Run this card”.';

export const CardRunButton: React.FC<{ node: PipelineNode; apiKey: string }> = ({ node, apiKey }) => {
  const planOnly = isPlanOnly(node);
  const runs = cardRuns(node) && !planOnly;
  const model = runs ? cardModel(node) : undefined;
  // R16 STAB-02 (P-WIRE-3): only a run the store is really doing — an undone delete brings back `status: 'running'`.
  const running = usePipelineStore((st) => st.runningNodeIds.includes(node.id));
  useSyncExternalStore(subscribeModelFailures, modelFailuresVersion, modelFailuresVersion);
  const failure = modelFailureFor(node.id);

  if (planOnly) {
    return (
      <span className={s.model} data-plan-only title={PLAN_ONLY_TITLE} aria-label={PLAN_ONLY_TITLE}>
        <ScrollText size={11} aria-hidden />
        <span className={s.modelName}>{PLAN_ONLY}</span>
      </span>
    );
  }

  const state = deriveRunState({
    runs, running, status: node.status, error: node.error, failure, blockers: [], hasOutput: node.variants.length > 0,
    model: model?.apiModel, unreachable: isModelUnreachable(model?.apiModel, apiKey),
  });
  const why = failure?.message ?? node.error;
  const shown: Shown | null = state === 'running'
    ? { label: 'Running…', icon: <Loader2 size={11} className={wf.spin} />, tone: s.busy, action: 'none', title: `Running${model ? ` on ${model.short}` : ''}` }
    : state === 'failed:model'
      ? { label: 'Fix model', icon: <Wrench size={11} />, tone: s.bad, action: 'fix-model', title: `The model is not available to your key${why ? `: ${why}` : ''} — open the Model field` }
      : state === 'failed:other'
        ? { label: 'Failed', icon: <Settings2 size={11} />, tone: s.bad, action: 'open', title: `Last run failed${node.error ? `: ${node.error}` : ''} — open it to see why. ${WHERE}` }
        : null;
  const progress = state === 'running' && typeof node.progress === 'number' ? ` ${Math.round(node.progress * 100)}%` : '';
  // LK5: the server may answer with a fallback model — show the one that made the newest version.
  const answered = state === 'done' ? answeredBy(node, model) : undefined;
  const chip = answered ?? model;
  const modelLine = chip ? `${chip.short}${answered ? ` (fallback — the card asks for ${model?.short})` : ''} · ${chip.provider.label}` : '';
  const describedBy = `card-run-why-${node.id}`;

  const onClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!shown || shown.action === 'none') return;
    usePipelineStore.getState().openInspectorTab(node.id, 'params');
    if (shown.action === 'fix-model') requestModelFix(node.id);
  };

  return (
    <>
      {shown && (
        <button
          type="button"
          className={`${wf.nodeBtn} ${wf.nodeBtnPrimary} ${s.btn} ${shown.tone}`}
          aria-disabled={shown.action === 'none' || undefined}
          aria-busy={state === 'running' || undefined}
          aria-label={`${shown.label}${progress} — ${node.title}`}
          aria-describedby={describedBy}
          onClick={onClick}
          title={shown.title}
          data-run-state={state}
          data-card-run={shown.action}
        >
          {shown.icon}
          {shown.label}{progress}
        </button>
      )}
      {/* A6: the reason + model/provider, read with the button (title alone is not read on focus). */}
      {shown && <span id={describedBy} className="sr-only">{`${shown.title}${modelLine ? ` · ${modelLine}` : ''}`}</span>}
      {chip && (
        <span className={`${s.model} ${answered ? s.fallback : ''}`} title={`${modelLine} — ${WHERE}`}
          data-card-model={chip.apiModel} data-card-model-fallback={answered ? model?.apiModel : undefined}>
          <i className={s.dot} style={{ background: chip.provider.color }} aria-hidden />
          <span className={s.modelName}>{chip.short}{answered ? ' (fallback)' : ''}</span>
        </span>
      )}
    </>
  );
};
