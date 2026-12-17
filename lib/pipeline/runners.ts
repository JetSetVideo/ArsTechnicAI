// ─────────────────────────────────────────────────────────────────────────────
// Node runner registry (W7 foundation).
//
// A node type with a registered runner is executed by it instead of the
// built-in banana/local branches of `runNode` (stores/pipelineStore.ts). Lanes
// register runners from their OWN files (lib/pipeline/runners/<lane>.ts), which
// lib/pipeline/runners/index.ts imports once — so no lane edits the store.
//
// The runner gets everything it needs through `RunContext`; it must not import
// the store (circular). It throws to report an error; the store marks the node.
// ─────────────────────────────────────────────────────────────────────────────

import type { NodeVariant, PipelineEdge, PipelineNode, PipelinePortType } from '@/types/pipeline';

/**
 * W10: one wire arriving at the running node, with the RAW upstream node (params, every version, layers, meta).
 * Runners read Prompt negatives (`variant.meta.negative`), Annotate regions (`variant.layers`), Import kind
 * (`source.params.kind`) etc. from here; `pictures`/`texts` stay the flattened convenience view.
 */
export interface RunInput {
  /** The wire itself (from, fromPort, to, toPort, type = resolved source port type at run time). */
  edge: PipelineEdge;
  /** Input port id on THIS node (= edge.toPort). */
  port: string;
  /** Resolved type of the source OUTPUT port (nodePorts), e.g. Import `out` with kind 'pictures' → 'image-set'. */
  type: PipelinePortType;
  /** Upstream node snapshot at run start (do not mutate). */
  source: PipelineNode;
  /** The version this run uses: the batch pick, else the front version. Undefined when the source is empty. */
  variant?: NodeVariant;
  /**
   * Every version the wire carries: ALL of an import node's / an outputAll node's versions (a set), else
   * `[variant]` (or [] when empty).
   */
  variants: NodeVariant[];
}

/** One picture arriving on an input port, with where it came from (lineage). */
export interface UpstreamPicture {
  /** Data URL or /generated/… URL, already flattened with its layer marks. */
  src: string;
  nodeId: string;
  variantId: string;
  /** Input port on THIS node it arrived on. */
  port: string;
  /** Title of the source node (for labelled references). */
  title: string;
  /** Original file path on disk when the source was imported from one (meta.path). */
  path?: string;
  width?: number;
  height?: number;
}

/** Lineage stamp every derived version carries (P-graph-2): survives wire deletion. */
export interface LineageRef { nodeId: string; variantId: string; port?: string }

export interface RunContext {
  node: PipelineNode;
  apiKey: string;
  /** Pictures wired in, per port, in wire order. */
  pictures: UpstreamPicture[];
  /** Text wired in, per input port id. */
  texts: Record<string, string>;
  /** Stack a new version on this node (newest first). `meta.from` is filled in from `from`. */
  addVersion: (v: Omit<NodeVariant, 'id' | 'createdAt'> & { from?: LineageRef[] }) => NodeVariant;
  /** 0..1 progress shown on the card. */
  progress: (p: number) => void;
  /** True once the user pressed Stop (runners should check between paid calls). */
  stopped: () => boolean;
  /** Non-fatal note shown on the node after a successful run ("3 saved, 1 failed: …"). */
  warn?: (message: string) => void;
  /** Every pictured version of each wired IMPORT node (a folder batch); other sources appear only in `pictures`. */
  allPictures?: UpstreamPicture[];
  /**
   * W10: every wire into this node, in wire order, with the raw upstream node + version(s). The store ALWAYS sets
   * it (optional only so older hand-built test contexts still type-check): read it as `ctx.inputs ?? []`.
   */
  inputs?: RunInput[];
  /** W10: the whole canvas at run time (read-only), e.g. for a wired Prompt's own `{variable}` wires. */
  graph?: { nodes: PipelineNode[]; edges: PipelineEdge[] };
}

export type NodeRunner = (ctx: RunContext) => Promise<void>;

export interface RunnerOptions {
  /**
   * W10: the runner does its own batching (Generate: set × list variables). The store then skips its
   * "upstream sends ALL pictures → run once per picture" loop and calls the runner ONCE with every input.
   */
  ownsBatch?: boolean;
  /**
   * R12 FIX (L3): why this card cannot run as it is (the quote lists it as blocked · set up first, nothing is sent),
   * or undefined. Pure; read by quoteRun (lib/pipeline/runQuote.ts).
   */
  blocker?: (node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[], ctx?: { upstreamChanges?: boolean }) => string | undefined;
  /**
   * R14: what one Run of this card really costs (the runner's own plan), or undefined to use the generic estimate.
   * Pure; read by nodeRunEstimate (lib/pipeline/runQuote.ts) so Run all never under-quotes a runner-owned card.
   */
  estimate?: (node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]) => { usd: number; runs: number } | undefined;
}

const RUNNERS = new Map<string, NodeRunner>();
const OPTIONS = new Map<string, RunnerOptions>();

export function registerRunner(type: string, runner: NodeRunner, options: RunnerOptions = {}): void {
  RUNNERS.set(type, runner);
  OPTIONS.set(type, options);
}

export function runnerFor(type: string): NodeRunner | undefined {
  return RUNNERS.get(type);
}

export function runnerOptions(type: string): RunnerOptions {
  return OPTIONS.get(type) ?? {};
}

/** Test hook. */
export function registeredRunnerTypes(): string[] {
  return [...RUNNERS.keys()].sort();
}
