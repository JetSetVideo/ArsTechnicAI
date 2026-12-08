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

import type { NodeVariant, PipelineNode } from '@/types/pipeline';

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
}

export type NodeRunner = (ctx: RunContext) => Promise<void>;

const RUNNERS = new Map<string, NodeRunner>();

export function registerRunner(type: string, runner: NodeRunner): void {
  RUNNERS.set(type, runner);
}

export function runnerFor(type: string): NodeRunner | undefined {
  return RUNNERS.get(type);
}

/** Test hook. */
export function registeredRunnerTypes(): string[] {
  return [...RUNNERS.keys()].sort();
}
