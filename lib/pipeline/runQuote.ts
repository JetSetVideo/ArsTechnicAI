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
import { runnerOptions } from '@/lib/pipeline/runners';
import { CHARACTER_SHEET_TYPE, sheetPlan, sheetWiresFromGraph } from '@/lib/pipeline/runners/characterSheet';
import { FILM_TYPE } from '@/lib/film/model';
import { filmLayoutOf, layoutKey } from '@/lib/film/layout';

export const RUN_KEY_META = 'runKey';

/** Executions that call a paid model. */
const PAID_EXECUTIONS = new Set(['banana-image', 'banana-image-edit', 'banana-text', 'expand', 'nb3']);
/** Executions run once per picture when an upstream node sends all its versions (store batch loop). */
const BATCHED_EXECUTIONS = new Set(['banana-image', 'banana-image-edit', 'nb3']);
/** Never run: no version, no cost (authored, imported) — except a Prompt in an AI writing mode (R12 L3). */
const NEVER_RUN = new Set(['author', 'import']);

/** R12 L3: a Prompt card in an AI writing mode (New draft / Weave / Continue / Refine) is a paid text card. */
export function isAiWritingPrompt(node: Pick<PipelineNode, 'type' | 'params'>): boolean {
  const mode = node.params?.generationMode;
  return node.type === 'prompt' && typeof mode === 'string' && mode !== 'hand';
}

/**
 * Does Run (card, toolbar, store) do anything for this card? The ONE "never runs" rule (C3): hand-written and
 * imported cards never run; legacy import cards neither; a Prompt in an AI writing mode does.
 */
export function cardRuns(node: Pick<PipelineNode, 'type' | 'params'>): boolean {
  const def = PIPELINE_NODE_DEFS[node.type];
  if (!def || isLegacyImportType(node.type)) return false;
  return !NEVER_RUN.has(def.execution) || isAiWritingPrompt(node);
}

export function isPaidNode(node: Pick<PipelineNode, 'type'> & { params?: Record<string, unknown> }): boolean {
  return PAID_EXECUTIONS.has(PIPELINE_NODE_DEFS[node.type]?.execution ?? '') || isAiWritingPrompt({ type: node.type, params: node.params ?? {} });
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
  // R13 FIX DF5 (ST-J-1): a Film is fresh while its cut is — group members are not wires, so compare the layout key
  // the runner / export stamped with the cut the Film would make now.
  if (node.type === FILM_TYPE) return typeof v?.meta?.filmKey === 'string' && v.meta.filmKey === layoutKey(filmLayoutOf(node, nodes, edges));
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
  const own = runnerOptions(node.type).estimate?.(node, nodes, edges);
  if (own) return { usd: own.usd * factor, runs: own.runs * factor };
  if (isAiWritingPrompt(node)) {
    // One text call: the brief + the card's own text + the tagged Prompts it weaves (Gemini text price).
    const chars = 800 + String(node.params.text ?? '').length + wired.reduce((sum, n) => sum + (front(n)?.text ?? '').length, 0);
    return { usd: runUsd({ route: 'generate', kind: 'text', model: 'text', masked: false }, chars, 0), runs: 1 };
  }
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
  if (node.type === CHARACTER_SHEET_TYPE) {
    // R14 (SHEET P1): price the references the sheet really sends (up to the model cap), not one wired picture.
    const count = clampCount(node.params.variantCount, 6);
    const plan = sheetPlan(node, sheetWiresFromGraph(node, nodes, edges));
    const call: PlanCall = { route: 'generate', kind: 'image', model: 'nb2', imageSize: (normalizeImageSize(node.params.imageSize) as PlanCall['imageSize']) ?? '1K', masked: false };
    return { usd: runUsd(call, plan.prompt.length, plan.pictures.length) * count * factor, runs: count * factor };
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
  /** R12: it would run but cannot yet (first plan blocker) — the card's run state is needs-setup. */
  blocker?: string;
  /** R12 FIX: why it is blocked — set up first, model out of reach, or caught in a loop of wires. */
  blockKind?: BlockKind;
  /** What a blocked card would have cost (never in `usd`: a blocked card is never sent). */
  blockedUsd?: number;
}

export type BlockKind = 'setup' | 'model' | 'loop';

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
  /** R12 run target: the cards in scope (selection + unmet upstream), or null = the whole pipeline. */
  target: string[] | null;
  /** R12 FIX: cards of the run target that would run but cannot (in run order). Never sent by runAll. */
  blocked: QuoteNode[];
  /** What the blocked cards would cost (not part of `usd`). */
  blockedUsd: number;
  /** Cards that will really run (action run, not blocked). 0 = nothing to run. */
  runnable: number;
}

/** The project-wide limit: the lowest "Ask before spending more than" among the Generates on the canvas ($1 default). */
export function projectLimit(nodes: PipelineNode[]): number {
  const limits = nodes.filter((n) => n.type === 'generate').map((n) => confirmLimit(n.params));
  return limits.length ? Math.min(...limits) : 1;
}

/**
 * Layers of independent nodes, in run order (same order as the old runAll). R12 FIX (LK2/PWR-1): nothing is ever
 * dropped — cards Kahn's sort cannot order (in a loop of wires, or downstream of one) come last, as one layer;
 * `unorderable` says why, so the quote lists them as blocked instead of silently skipping them.
 */
export function runLayers(nodes: PipelineNode[], edges: PipelineEdge[], stageOrder: (n: PipelineNode) => number): string[][] {
  return orderForRun(nodes, edges, stageOrder).layers;
}

export interface RunOrder {
  layers: string[][];
  /** Card id → why it cannot be ordered ("in a loop: A → B → A" / "waits for A, which is in a loop"). */
  unorderable: Map<string, string>;
}

export function orderForRun(nodes: PipelineNode[], edges: PipelineEdge[], stageOrder: (n: PipelineNode) => number): RunOrder {
  const indeg: Record<string, number> = {};
  nodes.forEach((n) => (indeg[n.id] = 0));
  edges.forEach((e) => { if (indeg[e.to] !== undefined && indeg[e.from] !== undefined) indeg[e.to] += 1; });
  const done = new Set<string>();
  const layers: string[][] = [];
  const bySlot = (a: PipelineNode, b: PipelineNode) => stageOrder(a) - stageOrder(b) || a.slot - b.slot;
  for (;;) {
    const batch = nodes.filter((n) => !done.has(n.id) && indeg[n.id] === 0).sort(bySlot);
    if (!batch.length) break;
    batch.forEach((n) => done.add(n.id));
    for (const n of batch) for (const e of edges) if (e.from === n.id && indeg[e.to] > 0) indeg[e.to] -= 1;
    layers.push(batch.map((n) => n.id));
  }
  const left = nodes.filter((n) => !done.has(n.id)).sort(bySlot);
  const unorderable = new Map<string, string>();
  if (!left.length) return { layers, unorderable };
  layers.push(left.map((n) => n.id));
  const loops = loopsAmong(left, edges);
  const titleOf = new Map(nodes.map((n) => [n.id, n.title]));
  for (const loop of loops) {
    const path = [...loop, loop[0]].map((id) => titleOf.get(id) ?? id).join(' → ');
    for (const id of loop) unorderable.set(id, `in a loop of wires: ${path}`);
  }
  for (const n of left) {
    if (unorderable.has(n.id)) continue;
    const loop = loops.find((l) => upstreamOf(n.id, edges).has(l[0]));
    unorderable.set(n.id, `waits for ${titleOf.get(loop?.[0] ?? '') ?? 'a card'}, which is in a loop of wires`);
  }
  return { layers, unorderable };
}

/** Every card upstream of `id` (through any wire). */
function upstreamOf(id: string, edges: PipelineEdge[]): Set<string> {
  const seen = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const cur = queue.pop()!;
    for (const e of edges) if (e.to === cur && !seen.has(e.from)) { seen.add(e.from); queue.push(e.from); }
  }
  return seen;
}

/** The loops among `cards` (strongly connected parts with a cycle), each in wire order from its first card. */
function loopsAmong(cards: PipelineNode[], edges: PipelineEdge[]): string[][] {
  const ids = new Set(cards.map((n) => n.id));
  const inner = edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  const loops: string[][] = [];
  const seen = new Set<string>();
  for (const n of cards) {
    if (seen.has(n.id)) continue;
    // Members = reachable from n AND reaching n (n included only when a wire path leads back to it).
    const down = new Set<string>([n.id]);
    const queue = [n.id];
    while (queue.length) { const cur = queue.pop()!; for (const e of inner) if (e.from === cur && !down.has(e.to)) { down.add(e.to); queue.push(e.to); } }
    const up = upstreamOf(n.id, inner);
    const members = cards.map((c) => c.id).filter((id) => down.has(id) && up.has(id));
    if (!members.length) continue; // n is only downstream of a loop
    members.forEach((id) => seen.add(id));
    // Wire order: follow wires inside the loop from n.
    const order = [n.id];
    while (order.length < members.length) {
      const next = inner.find((e) => e.from === order[order.length - 1] && members.includes(e.to) && !order.includes(e.to));
      if (!next) break;
      order.push(next.to);
    }
    members.forEach((id) => { if (!order.includes(id)) order.push(id); });
    loops.push(order);
  }
  return loops;
}

/** Why a card is skipped by a selection run (not counted as "up to date"). */
const OUTSIDE_TARGET = 'outside the run target';

function formatUsdShort(usd: number): string {
  return usd < 0.01 && usd > 0 ? '< $0.01' : `$${usd.toFixed(2)}`;
}

/**
 * R12 run target: the selected cards plus every upstream card they depend on that would run (not up to date),
 * found through upstream cards that would run themselves. Done + unchanged upstream cards stop the walk: their
 * outputs are used as they are. An empty selection = null (the whole pipeline).
 */
export function runTarget(
  selected: readonly string[], nodes: PipelineNode[], edges: PipelineEdge[], full: Record<string, QuoteNode>,
): string[] | null {
  const ids = new Set(nodes.map((n) => n.id));
  const scope = new Set(selected.filter((id) => ids.has(id)));
  if (scope.size === 0) return null;
  const queue = [...scope];
  while (queue.length) {
    const id = queue.pop()!;
    for (const e of edges) {
      if (e.to !== id || scope.has(e.from) || !ids.has(e.from)) continue;
      if (full[e.from]?.action !== 'run') continue;
      scope.add(e.from);
      queue.push(e.from);
    }
  }
  return nodes.filter((n) => scope.has(n.id)).map((n) => n.id);
}

export interface QuoteContext {
  project?: string;
  hasKey?: boolean;
  stageOrder?: (n: PipelineNode) => number;
  only?: readonly string[];
  /** R12 FIX: why a card's model is known to be out of reach (runState `modelBlocked`), else undefined. */
  modelBlock?: (node: PipelineNode) => string | undefined;
}

export function quoteRun(nodes: PipelineNode[], edges: PipelineEdge[], ctx: QuoteContext = {}): RunQuote {
  // R12: a selection quotes the whole canvas first (what would run), then only the target + its unmet upstream.
  const target = ctx.only?.length
    ? runTarget(ctx.only, nodes, edges, quoteRun(nodes, edges, { ...ctx, only: undefined }).nodes)
    : null;
  const inTarget = target ? new Set(target) : null;
  const { layers: order, unorderable } = orderForRun(nodes, edges, ctx.stageOrder ?? (() => 0));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const changes = new Set<string>(); // nodes whose output is about to change
  const out: Record<string, QuoteNode> = {};
  const blocked: QuoteNode[] = [];
  let usd = 0; let runs = 0; let paidRun = 0; let paidSkipped = 0; let blockedUsd = 0; let runnable = 0;
  for (const layer of order) {
    for (const id of layer) {
      const node = byId.get(id)!;
      const upstreamChanges = edges.some((e) => e.to === id && changes.has(e.from));
      const q: QuoteNode = { id, title: node.title, paid: isPaidNode(node), action: 'run', usd: 0, runs: 0 };
      if (!cardRuns(node)) {
        q.action = 'skip'; q.why = 'nothing to run';
      } else if (inTarget && !inTarget.has(id)) {
        q.action = 'skip'; q.why = OUTSIDE_TARGET;
      } else if (node.type === 'generate') {
        const inputs = runInputsFromGraph(id, nodes, edges);
        const plan = generatePlan(node, inputs, { project: ctx.project, hasKey: ctx.hasKey, graph: { nodes, edges } });
        const pending = pendingRun(node, plan, 'all');
        if (!upstreamChanges && pending.upToDate) { q.action = 'skip'; q.why = 'done, nothing changed'; }
        else if (!plan.ok && !upstreamChanges) { q.usd = 0; q.runs = 0; q.why = plan.blockers[0]; q.blocker = plan.blockers[0]; q.blockKind = 'setup'; }
        else if (upstreamChanges) { q.usd = plan.usdTotal; q.runs = plan.items.length; }
        else { q.usd = pending.usd; q.runs = pending.items.length; q.resuming = pending.resuming; }
      } else if (!upstreamChanges && isUpToDate(node, nodes, edges)) {
        q.action = 'skip'; q.why = 'done, nothing changed';
      } else if (q.paid) {
        const est = nodeRunEstimate(node, nodes, edges);
        q.usd = est.usd; q.runs = est.runs;
        // A runner may say why the card cannot run yet (L3: an AI writing Prompt with nothing to work on).
        // R14: the runner decides whether an upstream change can lift its blocker (a lighting matrix never can).
        const setup = runnerOptions(node.type).blocker?.(node, nodes, edges, { upstreamChanges });
        if (setup) { q.why = setup; q.blocker = setup; q.blockKind = 'setup'; }
      }
      // R12 FIX: a card that would run but cannot — caught in a loop, or its model is out of reach — is blocked:
      // listed with the reason, its price kept aside, never sent.
      if (q.action === 'run' && !q.blocker) {
        const loop = unorderable.get(id);
        const model = loop ? undefined : ctx.modelBlock?.(node);
        if (loop || model) { q.blocker = loop ?? model; q.blockKind = loop ? 'loop' : 'model'; }
      }
      if (q.action === 'run' && q.blocker) {
        q.blockedUsd = q.usd; blockedUsd += q.usd; q.usd = 0; q.runs = 0;
        blocked.push(q);
      } else if (q.action === 'run') {
        changes.add(id);
        usd += q.usd; runs += q.runs; runnable += 1;
        if (q.paid) paidRun += 1;
      } else if (q.paid && q.why !== OUTSIDE_TARGET) paidSkipped += 1;
      out[id] = q;
    }
  }
  const limit = projectLimit(nodes);
  const summary = `${paidRun} paid card${paidRun === 1 ? '' : 's'} · ${runs} run${runs === 1 ? '' : 's'} · ≈ ${formatUsdShort(usd)}`
    + (paidSkipped ? ` · ${paidSkipped} up to date (skipped)` : '');
  return { usd, runs, paidRun, paidSkipped, nodes: out, order, limit, needsConfirm: usd > limit, summary, target, blocked, blockedUsd, runnable };
}

/**
 * R12 FIX (LK3): the cards a partial run may still send when some of the target is blocked — every card that
 * would run, minus the blocked ones and everything downstream of them (their inputs would be missing or stale).
 */
export function partialRunIds(quote: RunQuote, edges: PipelineEdge[]): string[] {
  const stop = new Set(quote.blocked.map((b) => b.id));
  const queue = [...stop];
  while (queue.length) {
    const id = queue.pop()!;
    for (const e of edges) if (e.from === id && !stop.has(e.to)) { stop.add(e.to); queue.push(e.to); }
  }
  return quote.order.flat().filter((id) => quote.nodes[id]?.action === 'run' && !stop.has(id));
}

/** The price of a partial run (the cards `partialRunIds` keeps). */
export function partialRunUsd(quote: RunQuote, ids: readonly string[]): number {
  return ids.reduce((sum, id) => sum + (quote.nodes[id]?.usd ?? 0), 0);
}

/**
 * R12 FIX (NB-02/NB-03/PWR-6/SF-10): why the Run button has nothing to do, or null when it has. Blocked cards are
 * not "nothing": the button stays on and its refusal explains them.
 */
export function nothingToRunReason(quote: RunQuote, nodes: Pick<PipelineNode, 'id' | 'type' | 'params'>[], selectedIds: readonly string[]): string | null {
  if (quote.runnable > 0 || quote.blocked.length > 0) return null;
  if (nodes.length === 0) return 'Add a card first — nothing to run';
  const scope = quote.target ? nodes.filter((n) => quote.target!.includes(n.id)) : nodes;
  if (scope.length && scope.every((n) => !cardRuns(n))) {
    const kinds = new Set(scope.map((n) => n.type === 'prompt' ? 'prompt' : PIPELINE_NODE_DEFS[n.type]?.execution === 'import' || isLegacyImportType(n.type) ? 'import' : 'other'));
    const what = kinds.size === 1 && kinds.has('prompt') ? 'Prompt cards are written by hand'
      : kinds.size === 1 && kinds.has('import') ? 'Import cards hold your files'
        : 'These cards are written or imported by hand';
    return `${what} — nothing to run${selectedIds.length ? ' (select a Generate card, or clear the selection to run the pipeline)' : ''}`;
  }
  return quote.paidSkipped > 0 || Object.values(quote.nodes).some((q) => q.why === 'done, nothing changed')
    ? 'Everything is up to date — change a card or its inputs to run again'
    : 'Nothing to run';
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

/**
 * R14 FIX (BRK-13 / BRK-09): a spend confirm only takes a DELIBERATE press — not the second click of the double-click
 * that opened it (`detail > 1`), and not any press in the first CONFIRM_ARM_MS after it appeared under the pointer.
 * Keyboard presses (detail 0) count once the confirm is armed too.
 */
export const CONFIRM_ARM_MS = 400;
export function isDeliberateConfirm(openedAt: number, now: number, detail: number): boolean {
  return detail <= 1 && now - openedAt >= CONFIRM_ARM_MS;
}

/** A confirmed total still covers the run when it did not grow by more than 5 % (+ half a cent). */
export function approvalCovers(approvedUsd: number | undefined, usd: number): boolean {
  return typeof approvedUsd === 'number' && usd <= approvedUsd * 1.05 + 0.005;
}
