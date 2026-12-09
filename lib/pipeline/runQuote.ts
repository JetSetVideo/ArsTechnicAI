// ─────────────────────────────────────────────────────────────────────────────
// W10 FIX lane `safety` — what "Run pipeline" will do and cost, BEFORE anything is sent (J-critic D2, filmshop #3).
//
// One pure quote over the whole canvas: every paid node's price (Generate from its own plan, batch-multiplied;
// other model nodes from their count × the per-run estimate, × the pictures of an "all versions" upstream), which
// nodes are skipped because they are done and their inputs + params have not changed since their last run, and
// whether the total is over the project limit (the lowest "Ask before spending more than" of the Generates on the
// canvas, default $1). The toolbar shows `usd` on the button and asks ONCE above the limit; runAll refuses a quote
// over the limit that was not confirmed, and runs only what the quote says.
//
// "Up to date": Generate = its newest batch is complete and the batch key (prompt, pictures, params) is the same
// (lib/pipeline/runners/generate.ts pendingRun). Other nodes = the front version carries `meta.runKey` equal to
// nodeFingerprint() (params + every wire + the upstream versions it read), stamped by runNode after a clean run.
// A node downstream of a node that will run is never skipped (its inputs are about to change).
// ─────────────────────────────────────────────────────────────────────────────

import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { generatePlan, runInputsFromGraph, runUsd, type PlanCall } from '@/lib/pipeline/generatePlan';
import { confirmLimit, hashKey, pendingRun } from '@/lib/pipeline/runners/generate';
import { estimatePlanUsd, isNb3PlannedType, MASK_PARAMS, planNb3Node } from '@/lib/nb3/nodeOps';
import { estimateUsd } from '@/lib/nb3/estimate';
import { normalizeImageSize } from '@/lib/pipeline/bananaModels';
import { isLegacyImportType } from '@/lib/pipeline/nodeDisplay';

export const RUN_KEY_META = 'runKey';

/** Executions that call a paid model. */
const PAID_EXECUTIONS = new Set(['banana-image', 'banana-image-edit', 'banana-text', 'expand', 'nb3']);
/** Executions run once per picture when an upstream node sends all its versions (store batch loop). */
const BATCHED_EXECUTIONS = new Set(['banana-image', 'banana-image-edit', 'nb3']);
/** Never run: no version, no cost (authored, imported). */
const NEVER_RUN = new Set(['author', 'import']);

export function isPaidNode(node: Pick<PipelineNode, 'type'>): boolean {
  return PAID_EXECUTIONS.has(PIPELINE_NODE_DEFS[node.type]?.execution ?? '');
}

const front = (n: PipelineNode): NodeVariant | undefined => n.variants.find((v) => v.id === n.activeVariantId) ?? n.variants[0];

/**
 * What a node's run reads: its params (minus the spend limit / internal keys) + every wire into it + the upstream
 * versions it would use (all of them for an import / "all versions" source). Positions and titles are ignored.
 */
export function nodeFingerprint(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): string {
  const params = Object.keys(node.params ?? {}).sort()
    .filter((k) => k !== 'confirmAbove' && !k.startsWith('__'))
    .map((k) => [k, node.params[k]]);
  const wires = edges.filter((e) => e.to === node.id)
    .map((e) => {
      const src = nodes.find((n) => n.id === e.from);
      if (!src) return `${e.toPort}<missing`;
      const all = PIPELINE_NODE_DEFS[src.type]?.execution === 'import' || !!src.outputAll;
      const vs = all ? src.variants : [front(src)].filter(Boolean) as NodeVariant[];
      return `${e.toPort}<${e.from}:${e.fromPort}:${vs.map((v) => `${v.id}@${v.updatedAt ?? v.createdAt ?? ''}`).join(',')}`;
    })
    .sort();
  return hashKey(JSON.stringify([node.type, params, wires]));
}

/** Done, and nothing it reads changed since that run (non-Generate nodes). */
export function isUpToDate(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): boolean {
  if (node.status === 'error' || node.status === 'running') return false;
  const v = node.variants[0];
  const key = v?.meta?.[RUN_KEY_META];
  return typeof key === 'string' && key === nodeFingerprint(node, nodes, edges);
}

/** How many times the store's batch loop runs this node (pictures of an "all versions" upstream), else 1. */
function batchFactor(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): number {
  if (!BATCHED_EXECUTIONS.has(PIPELINE_NODE_DEFS[node.type]?.execution ?? '') || node.type === 'generate') return 1;
  for (const e of edges) {
    if (e.to !== node.id) continue;
    const src = nodes.find((n) => n.id === e.from);
    const pics = src?.outputAll ? src.variants.filter((v) => v.image).length : 0;
    if (pics > 1) return pics;
  }
  return 1;
}

const clampCount = (v: unknown, max: number): number => Math.max(1, Math.min(max, Math.round(Number(v ?? 1)) || 1));

/** Price of ONE run of a non-Generate paid node (≈, the app's own estimates), and how many model calls it makes. */
export function nodeRunEstimate(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): { usd: number; runs: number } {
  const def = PIPELINE_NODE_DEFS[node.type];
  const exec = def?.execution;
  const factor = batchFactor(node, nodes, edges);
  const wired = edges.filter((e) => e.to === node.id).map((e) => nodes.find((n) => n.id === e.from)).filter(Boolean) as PipelineNode[];
  if (exec === 'nb3') {
    if (isNb3PlannedType(node.type)) {
      const wiredPrompt = wired.map((n) => front(n)?.text ?? '').filter(Boolean).join('\n');
      const pic = wired.map((n) => front(n)).find((v) => v?.image);
      const plan = planNb3Node(node.type, node.params, {
        hasPicture: true, hasMask: !!node.params[MASK_PARAMS.url], wiredPrompt,
        width: typeof pic?.meta?.width === 'number' ? pic.meta.width : undefined,
        height: typeof pic?.meta?.height === 'number' ? pic.meta.height : undefined,
      });
      const calls = plan.ok ? plan.calls.length : 1;
      // An invalid plan is refused by the runner before any call, but price it as one edit (never under-quote).
      const usd = plan.ok ? estimatePlanUsd(plan) : estimateUsd('edit', '2K', 1, 'medium', false);
      return { usd: usd * factor, runs: calls * factor };
    }
    // Light Room / Camera Angle: one Nano Banana 3 edit per output.
    const outs = clampCount(node.params.variantCount ?? node.params.outputs ?? 1, 6);
    return { usd: estimateUsd('edit', '2K', outs, 'medium', false) * factor, runs: outs * factor };
  }
  if (exec === 'expand') {
    const lines = String(node.params.sources ?? '').split('\n').filter((l) => l.trim()).length;
    const pictures = wired.find((n) => PIPELINE_NODE_DEFS[n.type]?.execution === 'import')?.variants.filter((v) => v.image).length ?? (wired.length ? 1 : 0);
    const jobs = Math.max(1, lines || pictures);
    const per = clampCount(node.params.variantCount, 4);
    const call: PlanCall = { route: 'generate', kind: 'image', model: 'nb2', imageSize: '2K', masked: false };
    return { usd: runUsd(call, 400, 1) * jobs * per, runs: jobs * per };
  }
  if (exec === 'banana-image' || exec === 'banana-image-edit' || exec === 'banana-text') {
    const count = clampCount(node.params.variantCount, 6);
    const pics = wired.filter((n) => front(n)?.image).length;
    const call: PlanCall = exec === 'banana-text'
      ? { route: 'generate', kind: 'text', model: 'text', masked: false }
      : { route: 'generate', kind: 'image', model: 'nb2', imageSize: (normalizeImageSize(node.params.imageSize) as PlanCall['imageSize']) ?? '1K', masked: false };
    return { usd: runUsd(call, 800, pics) * count * factor, runs: count * factor };
  }
  return { usd: 0, runs: 0 };
}

export interface QuoteNode {
  id: string;
  title: string;
  paid: boolean;
  /** run = will be run; skip = done and unchanged (or never runs). */
  action: 'run' | 'skip';
  usd: number;
  runs: number;
  /** Generate resuming a batch: items already saved are not paid again. */
  resuming?: boolean;
  why?: string;
}

export interface RunQuote {
  usd: number;
  runs: number;
  /** Paid nodes that will run / are skipped as up to date. */
  paidRun: number;
  paidSkipped: number;
  nodes: Record<string, QuoteNode>;
  /** Topological order (ties: stage order, slot) — the order runAll uses. */
  order: string[][];
  limit: number;
  needsConfirm: boolean;
  /** Short line for the toolbar title / confirm dialog. */
  summary: string;
}

/** The project-wide limit: the lowest "Ask before spending more than" among the Generates on the canvas ($1 default). */
export function projectLimit(nodes: PipelineNode[]): number {
  const limits = nodes.filter((n) => n.type === 'generate').map((n) => confirmLimit(n.params));
  return limits.length ? Math.min(...limits) : 1;
}

/** Layers of independent nodes, in run order (same order as the old runAll). */
export function runLayers(nodes: PipelineNode[], edges: PipelineEdge[], stageOrder: (n: PipelineNode) => number): string[][] {
  const indeg: Record<string, number> = {};
  nodes.forEach((n) => (indeg[n.id] = 0));
  edges.forEach((e) => { if (indeg[e.to] !== undefined && indeg[e.from] !== undefined) indeg[e.to] += 1; });
  const done = new Set<string>();
  const layers: string[][] = [];
  for (;;) {
    const batch = nodes.filter((n) => !done.has(n.id) && indeg[n.id] === 0)
      .sort((a, b) => stageOrder(a) - stageOrder(b) || a.slot - b.slot);
    if (!batch.length) break;
    batch.forEach((n) => done.add(n.id));
    for (const n of batch) for (const e of edges) if (e.from === n.id && indeg[e.to] > 0) indeg[e.to] -= 1;
    layers.push(batch.map((n) => n.id));
  }
  return layers;
}

function formatUsdShort(usd: number): string {
  return usd < 0.01 && usd > 0 ? '< $0.01' : `$${usd.toFixed(2)}`;
}

export function quoteRun(
  nodes: PipelineNode[], edges: PipelineEdge[],
  ctx: { project?: string; hasKey?: boolean; stageOrder?: (n: PipelineNode) => number } = {},
): RunQuote {
  const order = runLayers(nodes, edges, ctx.stageOrder ?? (() => 0));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const changes = new Set<string>(); // nodes whose output is about to change
  const out: Record<string, QuoteNode> = {};
  let usd = 0; let runs = 0; let paidRun = 0; let paidSkipped = 0;
  for (const layer of order) {
    for (const id of layer) {
      const node = byId.get(id)!;
      const def = PIPELINE_NODE_DEFS[node.type];
      const exec = def?.execution ?? '';
      const upstreamChanges = edges.some((e) => e.to === id && changes.has(e.from));
      const q: QuoteNode = { id, title: node.title, paid: isPaidNode(node), action: 'run', usd: 0, runs: 0 };
      if (!def || NEVER_RUN.has(exec) || isLegacyImportType(node.type)) {
        q.action = 'skip'; q.why = 'nothing to run';
      } else if (node.type === 'generate') {
        const inputs = runInputsFromGraph(id, nodes, edges);
        const plan = generatePlan(node, inputs, { project: ctx.project, hasKey: ctx.hasKey, graph: { nodes, edges } });
        const pending = pendingRun(node, plan, 'all');
        if (!upstreamChanges && pending.upToDate) { q.action = 'skip'; q.why = 'done, nothing changed'; }
        else if (!plan.ok && !upstreamChanges) { q.usd = 0; q.runs = 0; q.why = plan.blockers[0]; }
        else if (upstreamChanges) { q.usd = plan.usdTotal; q.runs = plan.items.length; }
        else { q.usd = pending.usd; q.runs = pending.items.length; q.resuming = pending.resuming; }
      } else if (!upstreamChanges && isUpToDate(node, nodes, edges)) {
        q.action = 'skip'; q.why = 'done, nothing changed';
      } else if (q.paid) {
        const est = nodeRunEstimate(node, nodes, edges);
        q.usd = est.usd; q.runs = est.runs;
      }
      if (q.action === 'run') {
        changes.add(id);
        usd += q.usd; runs += q.runs;
        if (q.paid) paidRun += 1;
      } else if (q.paid) paidSkipped += 1;
      out[id] = q;
    }
  }
  const limit = projectLimit(nodes);
  const summary = `${paidRun} paid node${paidRun === 1 ? '' : 's'} · ${runs} run${runs === 1 ? '' : 's'} · ≈ ${formatUsdShort(usd)}`
    + (paidSkipped ? ` · ${paidSkipped} up to date (skipped)` : '');
  return { usd, runs, paidRun, paidSkipped, nodes: out, order, limit, needsConfirm: usd > limit, summary };
}

/**
 * Cheap change key for memoising the quote in the toolbar: everything quoteRun reads except positions/sizes,
 * so dragging cards does not re-plan every Generate.
 */
export function quoteKey(nodes: PipelineNode[], edges: PipelineEdge[]): string {
  const parts: string[] = [];
  for (const n of nodes) {
    const v0 = n.variants[0];
    parts.push(`${n.id}|${n.type}|${n.status}|${n.error ? 1 : 0}|${n.activeVariantId ?? ''}|${n.outputAll ? 1 : 0}|${n.variants.length}|${v0?.id ?? ''}|${v0?.updatedAt ?? ''}|${String(v0?.meta?.[RUN_KEY_META] ?? '')}|${String(v0?.meta?.batchRun ?? '')}|${(v0?.text ?? '').length}|${JSON.stringify(n.params)}`);
  }
  for (const e of edges) parts.push(`${e.from}:${e.fromPort}>${e.to}:${e.toPort}`);
  return parts.join('\n');
}

/** A confirmed total still covers the run when it did not grow by more than 5 % (+ half a cent). */
export function approvalCovers(approvedUsd: number | undefined, usd: number): boolean {
  return typeof approvedUsd === 'number' && usd <= approvedUsd * 1.05 + 0.005;
}
