// R16 PERF-02/04/05 — one memo layer for the Generate plan and the keys derived from it.
//
// Before R16, one keystroke in a Prompt wired into 50 Generate cards made ~150 `generatePlan` calls (card note, card
// pricing, toolbar quote) and ~150 `batchKeyOf` hashes, plus an O(n²) short-id pass per card. Every UI surface now asks
// this module instead, so a store write re-plans each card AT MOST once, and a write that does not touch a card's inputs
// (drag, select, an unrelated card's edit) re-plans nothing.
//
// Rules:
// - The cache key is IDENTITY-based (never serialised): the card's params/title, and for its whole wired upstream
//   (every ancestor, any depth) the wire objects + each source's params/variants/active version/outputAll/title, plus
//   the node count (a deleted or added card can change missing-tag / lineage lookups) and the plan options.
// - UI only. The runner keeps calling `generatePlan` directly at run time (its inputs come from the run context), so a
//   cached preview can never decide what is paid.
// - Plans, items and keys are treated as immutable by every caller.
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { generatePlan, runInputsFromGraph, type GeneratePlan } from '@/lib/pipeline/generatePlan';
import { shortCardId } from '@/lib/pipeline/nodeDisplay';

// ── Graph indexes, one per array identity ────────────────────────────────────

const NODE_INDEX = new WeakMap<readonly PipelineNode[], Map<string, PipelineNode>>();
const EDGES_INTO = new WeakMap<readonly PipelineEdge[], Map<string, PipelineEdge[]>>();

export function nodeIndex(nodes: readonly PipelineNode[]): Map<string, PipelineNode> {
  let m = NODE_INDEX.get(nodes);
  if (!m) { m = new Map(nodes.map((n) => [n.id, n])); NODE_INDEX.set(nodes, m); }
  return m;
}

export function edgesInto(edges: readonly PipelineEdge[]): Map<string, PipelineEdge[]> {
  let m = EDGES_INTO.get(edges);
  if (!m) {
    m = new Map();
    for (const e of edges) { const list = m.get(e.to); if (list) list.push(e); else m.set(e.to, [e]); }
    EDGES_INTO.set(edges, m);
  }
  return m;
}

/**
 * What a card's plan can read, as identities: its own params/title, then breadth-first over every wire INTO it and into
 * its ancestors (Prompt variables, @tags, Style DNA and Character inputs live one or more levels up).
 */
export function planDeps(node: Pick<PipelineNode, 'id' | 'title' | 'params'> & { variants?: PipelineNode['variants'] }, nodes: readonly PipelineNode[], edges: readonly PipelineEdge[], extra = ''): unknown[] {
  const byId = nodeIndex(nodes);
  const into = edgesInto(edges);
  // R16 CARD P4: the plan's `{v}` name preview counts this card's own versions.
  const deps: unknown[] = [extra, nodes.length, node.params, node.title, node.variants];
  const seen = new Set<string>([node.id]);
  const queue = [node.id];
  for (let q = 0; q < queue.length; q += 1) {
    for (const e of into.get(queue[q]) ?? []) {
      const src = byId.get(e.from);
      deps.push(e, e.from, src?.params, src?.variants, src?.activeVariantId, src?.outputAll, src?.title);
      if (src && !seen.has(src.id)) { seen.add(src.id); queue.push(src.id); }
    }
  }
  return deps;
}

const sameDeps = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

// ── Plans ────────────────────────────────────────────────────────────────────

export interface PlanOptions { project?: string; hasKey?: boolean }

interface PlanEntry { deps: unknown[]; plan: GeneratePlan }
const PLAN_CAP = 512;
const PLANS = new Map<string, PlanEntry>();
let planComputes = 0;

/**
 * `generatePlan(node, runInputsFromGraph(node.id, nodes, edges), { project, hasKey, graph: { nodes, edges } })`,
 * memoised per card + options. Returns the SAME plan object while nothing the plan reads has changed.
 */
export function planFromGraph(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[], opts: PlanOptions = {}): GeneratePlan {
  // generatePlan reads only `hasKey === false` (one blocker); true and "not checked" give the same plan, so the card
  // face (no key at hand) and the toolbar quote (hasKey: true) share ONE plan per card. Pinned by r16-perf.test.ts.
  const extra = `${opts.project ?? ''}|${opts.hasKey === false ? 'nokey' : 'key'}`;
  const key = `${node.id}|${extra}`;
  const deps = planDeps(node, nodes, edges, extra);
  const hit = PLANS.get(key);
  if (hit && sameDeps(hit.deps, deps)) return hit.plan;
  planComputes += 1;
  const plan = generatePlan(node, runInputsFromGraph(node.id, nodes, edges), { project: opts.project, hasKey: opts.hasKey === false ? false : undefined, graph: { nodes, edges } });
  PLANS.delete(key);
  PLANS.set(key, { deps, plan });
  if (PLANS.size > PLAN_CAP) PLANS.delete(PLANS.keys().next().value as string);
  return plan;
}

/** Drop a card's cached plans (unmount / delete). */
export function forgetPlans(nodeId: string): void {
  for (const k of [...PLANS.keys()]) if (k.startsWith(`${nodeId}|`)) PLANS.delete(k);
}

// ── Keys derived from a plan (runners/generate.ts calls these — SPEND proposal) ─────

const BATCH_KEYS = new WeakMap<GeneratePlan, Map<string, { params: unknown; key: string }>>();
const ITEM_KEYS = new WeakMap<object, string>();
let batchComputes = 0;

/** `batchKeyOf(plan, scope, params)` once per (plan, scope, params identity). */
export function memoBatchKey(plan: GeneratePlan, scope: string, params: unknown, compute: () => string): string {
  let per = BATCH_KEYS.get(plan);
  if (!per) { per = new Map(); BATCH_KEYS.set(plan, per); }
  const hit = per.get(scope);
  if (hit && hit.params === params) return hit.key;
  batchComputes += 1;
  const key = compute();
  per.set(scope, { params, key });
  return key;
}

/** `itemKey(plan, item)` once per item object (an item belongs to exactly one plan). */
export function memoItemKey(item: object, compute: () => string): string {
  const hit = ITEM_KEYS.get(item);
  if (hit !== undefined) return hit;
  const key = compute();
  ITEM_KEYS.set(item, key);
  return key;
}

// ── Short card ids (PERF-04: was O(n²) per store write, once per card) ──────

let lastIdsKey = '';
let lastShort = new Map<string, string>();
const SHORT_BY_NODES = new WeakMap<readonly PipelineNode[], Map<string, string>>();

/** `shortCardId(id, every id)` for every card, computed once per set of ids (positions/params never recompute it). */
export function shortIdsOf(nodes: readonly PipelineNode[]): Map<string, string> {
  const byNodes = SHORT_BY_NODES.get(nodes);
  if (byNodes) return byNodes;
  const ids = nodes.map((n) => n.id);
  const idsKey = ids.join('\u0000');
  if (idsKey !== lastIdsKey) {
    lastIdsKey = idsKey;
    lastShort = new Map(ids.map((id) => [id, shortCardId(id, ids)]));
  }
  SHORT_BY_NODES.set(nodes, lastShort);
  return lastShort;
}

export const shortIdOf = (id: string, nodes: readonly PipelineNode[]): string => shortIdsOf(nodes).get(id) ?? shortCardId(id, nodes.map((n) => n.id));

/** Counters for tests and perf walks (how many real plans / batch keys were computed). */
export const planCacheStats = () => ({ plans: planComputes, batchKeys: batchComputes, cached: PLANS.size });
