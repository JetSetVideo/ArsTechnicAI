// R12 lane RUN — the card's run-state button (spec R1). Replaces the old "Set up" / "Generate" / "Apply" button.
//
// Label + colour come from ONE derivation (lib/pipeline/runState.ts): Set up · Run · Running… · Retry · Fix model.
// Beside it: the provider dot + model short name ("● Nano Banana 2") and the price when known — or, when the server
// fell back, the model that really answered ("● Gemini 3.7 Flash (fallback)", LK5).
// Spending from the card goes through the same guard as everywhere else: a Generate quick run is approved with its
// own price (approveGenerateRun) only when it is inside the card's limit; above the limit — or for cards whose panel
// owns the run — the button opens the inspector, where the price and the confirm live.
import React, { useEffect, useSyncExternalStore } from 'react';
import { AlertTriangle, Loader2, Play, RotateCcw, Settings2, Wrench } from 'lucide-react';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { generatePlan, runInputsFromGraph } from '@/lib/pipeline/generatePlan';
import { approveGenerateRun, needsConfirm, pendingRun, planBlockers } from '@/lib/pipeline/runners/generate';
import { cardRuns, isAiWritingPrompt, nodeRunEstimate, projectLimit } from '@/lib/pipeline/runQuote';
import {
  answeredBy, cardModel, deriveRunState, isModelUnreachable, modelFailureFor, modelFailuresVersion, requestModelFix, runButtonView,
  subscribeModelFailures, type RunButtonView,
} from '@/lib/pipeline/runState';
import { formatUsd } from '@/lib/usage/pricing';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import { nodePanelFor } from '../nodePanels/registry';
import wf from '../WorkshopFlow.module.css';
import s from './CardRunButton.module.css';

interface Pricing { deps: readonly unknown[]; usd: number | null; blockers: string[]; quickRun: boolean }
/** Per card: the last answer and the inputs it was computed from (compared by identity, never serialised). */
const pricingCache = new Map<string, Pricing>();

/**
 * What the price reads, as identities: the card's params + versions, and per wire the source's versions / active
 * version / outputAll. A drag replaces node objects but keeps these, so the selector does no work while dragging.
 */
function pricingDeps(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[], extra: string): unknown[] {
  const deps: unknown[] = [extra, node.params, node.variants];
  for (const e of edges) {
    if (e.to !== node.id) continue;
    const src = nodes.find((n) => n.id === e.from);
    deps.push(e.from, e.fromPort, e.toPort, src?.variants, src?.activeVariantId, src?.outputAll);
  }
  return deps;
}

const sameDeps = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Price, blockers and "may spend from the card" for one card, memoised per card. */
function usePricing(node: PipelineNode, apiKey: string, paid: boolean, ownsRun: boolean): Pricing {
  const project = useUserStore((st) => st.currentProject?.name);
  useEffect(() => () => { pricingCache.delete(node.id); }, [node.id]);
  return usePipelineStore((st) => {
    const deps = pricingDeps(node, st.nodes, st.edges, `${project ?? ''}|${apiKey ? 1 : 0}|${paid ? 1 : 0}|${ownsRun ? 1 : 0}`);
    const hit = pricingCache.get(node.id);
    if (hit && sameDeps(hit.deps, deps)) return hit;
    let next: Pricing;
    if (node.type === 'generate') {
      const plan = generatePlan(node, runInputsFromGraph(node.id, st.nodes, st.edges), { project, hasKey: !!apiKey, graph: { nodes: st.nodes, edges: st.edges } });
      const blockers = planBlockers(plan, node.params);
      next = { deps, usd: pendingRun(node, plan, 'all').usd, blockers, quickRun: !blockers.length && !needsConfirm(plan, 'all', node.params, node) };
    } else if (paid) {
      const est = nodeRunEstimate(node, st.nodes, st.edges);
      // L3: an AI writing Prompt runs from the card (one text call, through the same project limit).
      next = { deps, usd: est.usd, blockers: [], quickRun: (!ownsRun || isAiWritingPrompt(node)) && est.usd <= projectLimit(st.nodes) };
    } else {
      next = { deps, usd: null, blockers: [], quickRun: !ownsRun };
    }
    pricingCache.set(node.id, next);
    return next;
  });
}

const TONE_CLASS: Record<RunButtonView['tone'], string> = {
  neutral: '', run: '', busy: s.busy, done: s.done, warn: s.warn, bad: s.bad,
};

const ICON: Record<RunButtonView['label'], React.ReactNode> = {
  Open: <Settings2 size={11} />,
  'Set up': <AlertTriangle size={11} />,
  Run: <Play size={11} />,
  'Running…': <Loader2 size={11} className={wf.spin} />,
  Retry: <RotateCcw size={11} />,
  'Fix model': <Wrench size={11} />,
};

export const CardRunButton: React.FC<{ node: PipelineNode; apiKey: string }> = ({ node, apiKey }) => {
  const runs = cardRuns(node);
  const ownsRun = !!nodePanelFor(node.type)?.ownsRun && node.type !== 'generate';
  const model = runs ? cardModel(node) : undefined;
  const running = usePipelineStore((st) => st.runningNodeIds.includes(node.id)) || node.status === 'running';
  useSyncExternalStore(subscribeModelFailures, modelFailuresVersion, modelFailuresVersion);
  const failure = modelFailureFor(node.id);
  const pricing = usePricing(node, apiKey, !!model, ownsRun);

  const state = deriveRunState({
    runs, running, status: node.status, error: node.error, failure, blockers: pricing.blockers, hasOutput: node.variants.length > 0,
    model: model?.apiModel, unreachable: isModelUnreachable(model?.apiModel, apiKey),
  });
  const usdLabel = pricing.usd !== null && pricing.usd > 0 ? `≈ ${formatUsd(pricing.usd)}` : undefined;
  const view = runButtonView(state, { quickRun: pricing.quickRun, blocker: pricing.blockers[0], error: failure?.message ?? node.error, model, usdLabel });
  const progress = state === 'running' && typeof node.progress === 'number' ? ` ${Math.round(node.progress * 100)}%` : '';
  // LK5: the server may answer with a fallback model — show the one that made the newest version.
  const answered = state === 'done' ? answeredBy(node, model) : undefined;
  const shown = answered ?? model;
  const modelLine = shown
    ? `${shown.short}${answered ? ` (fallback — the card asks for ${model?.short})` : ''} · ${shown.provider.label}${usdLabel ? ` · ${usdLabel} for Run` : ''}`
    : '';
  const describedBy = `card-run-why-${node.id}`;

  const onClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const store = usePipelineStore.getState();
    if (view.action === 'none') return;
    if (view.action === 'fix-model') { store.openInspectorTab(node.id, 'params'); requestModelFix(node.id); return; }
    if (view.action === 'open') { store.openInspectorTab(node.id, 'params'); return; }
    // Same guard as the inspector: a Generate run without an approval for its price is refused by the runner.
    if (node.type === 'generate') approveGenerateRun(node.id, 'all', pricing.usd ?? 0);
    void store.runNode(node.id, apiKey);
  };

  return (
    <>
      <button
        type="button"
        className={`${wf.nodeBtn} ${wf.nodeBtnPrimary} ${s.btn} ${TONE_CLASS[view.tone]}`}
        disabled={view.action === 'none'}
        aria-busy={state === 'running' || undefined}
        aria-label={`${view.label}${progress} — ${node.title}`}
        aria-describedby={describedBy}
        onClick={onClick}
        title={view.title}
        data-run-state={state}
        data-card-run={view.action}
      >
        {ICON[view.label]}
        {view.label}{progress}
      </button>
      {/* A6: the reason + model/provider/price, read with the button (title alone is not read on focus). */}
      <span id={describedBy} className="sr-only">{`${view.title}${modelLine ? ` · ${modelLine}` : ''}`}</span>
      {shown && (
        <span className={`${s.model} ${answered ? s.fallback : ''}`} title={modelLine} aria-hidden="true"
          data-card-model={shown.apiModel} data-card-model-fallback={answered ? model?.apiModel : undefined}>
          <i className={s.dot} style={{ background: shown.provider.color }} />
          <span className={s.modelName}>{shown.short}{answered ? ' (fallback)' : ''}</span>
          {usdLabel && <span className={s.usd}>{usdLabel}</span>}
        </span>
      )}
    </>
  );
};
