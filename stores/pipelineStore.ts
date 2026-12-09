import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import type { GroupLayout,
  PipelineNode, PipelineEdge, PipelineGroup, PipelineViewport,
  PipelineStageId, NodeVariant, BananaRequest, BananaResponse,
  AssetLayer, LayerKind, SceneRef, ParamTemplate,
} from '@/types/pipeline';
import type { Blueprint } from '@/types/blueprint';
import { compileBlueprint, workflowIcon } from '@/lib/pipeline/blueprintBridge';
import { rectsOverlap, showStageLane } from '@/lib/pipeline/lanes';
import {
  CLUSTER_PAD_TOP,
  CLUSTER_PAD_X,
  ensureFrameContains,
  findClusterOrigin,
  packCluster,
  placeCluster,
  plateAround,
  type ClusterRect,
} from '@/lib/pipeline/clusterLayout';
import { GROUP_ICON, groupIntoPlate, nextGroupTitle } from '@/lib/pipeline/nodeGroups';
import { dissolveGroup, groupInfo, layoutGroup, leaveInnermost, moveGroup as moveGroupNodes, nestIntoGroup, patchGroup, setGroupCollapsed } from '@/lib/pipeline/groupTree';
import {
  PIPELINE_NODE_DEFS, STAGES, STAGE_ORDER, defaultParams, buildPrompt, portsCompatible,
  describeReferencePictures, migrateLegacyParams,
} from '@/lib/pipeline/catalog';
import { applyGroup, applyUngroup, createLayer, compositeVariant, layerDirectives, pictureForGenerator, transformImage, type ImageTransformOptions } from '@/lib/pipeline/layers';
import { useLogStore } from '@/stores/logStore';
import { freeSpot } from '@/lib/pipeline/placement';
import { clearExpandStop, consumeExpandStop, expandParamsFrom, listExpandSources, parseSourceLines, runExpandOne } from '@/lib/expand/client';
import {
  buildScriptGenerationPrompt,
  expandScriptReferences,
  removeScriptTag,
  syncScriptTagsWithParents,
} from '@/lib/pipeline/scriptComposition';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import { callNb3, type Nb3Request } from '@/lib/nb3/client';
import { runnerFor, runnerOptions, type RunInput, type UpstreamPicture } from '@/lib/pipeline/runners';
import { droppedLinksMessage, findPort, paramsToFit, portDrivingParams, portPicture, reconcileNodeEdges } from '@/lib/pipeline/nodePorts';
import { useToastStore } from '@/stores/toastStore';
import { applyBlueprintGroups, shiftInserted } from '@/lib/pipeline/insertGroups';
import { normalizeAspectRatio } from '@/lib/pipeline/bananaModels';
import '@/lib/pipeline/runners/index';
import { NB3_KIND_LABEL } from '@/lib/nb3/ops';
import type { Nb3Result } from '@/lib/nb3/server';
// W10 FIX safety: one quote for Run pipeline, re-entrancy guard, up-to-date skip (lib/pipeline/runQuote.ts).
import { approvalCovers, isUpToDate, nodeFingerprint, quoteRun, RUN_KEY_META, type RunQuote } from '@/lib/pipeline/runQuote';
import { approveGenerateRun, pendingRun } from '@/lib/pipeline/runners/generate';
import { generatePlan, runInputsFromGraph } from '@/lib/pipeline/generatePlan';
import { isLegacyImportType } from '@/lib/pipeline/nodeDisplay';
import { useUserStore } from '@/stores/userStore';

export { nodeSize };
/** 'retouch' and 'nb3' are old ids (merged into 'edit' in W9); still accepted and opened as Edit. */
export type InspectorTabId = 'params' | 'edit' | 'retouch' | 'nb3' | 'layers' | 'info';

// ── Auto-layout constants (stage lanes → horizontal; slots → vertical) ──────
export const LANE_WIDTH = 324;
export const LANE_GAP = 62;
export const LANE_HEADER = 68;
export const NODE_W = 292;
export const NODE_H = 200;
/** Card top → first port: a card spawned from a wire puts its port at the drop point. */
const PORT_TOP_OFFSET = 52;
export const NODE_GAP = 30;
export const LANE_PAD_X = (LANE_WIDTH - NODE_W) / 2;

export function laneX(stage: PipelineStageId): number {
  return STAGES[stage].order * (LANE_WIDTH + LANE_GAP);
}

export function nodePosition(node: PipelineNode): { x: number; y: number } {
  if (node.x !== undefined && node.y !== undefined) return { x: node.x, y: node.y };
  return {
    x: laneX(node.stage) + LANE_PAD_X,
    y: LANE_HEADER + node.slot * (NODE_H + NODE_GAP),
  };
}

/** Renumber lane members 0..n-1 so a removed node cannot leave a hole in the stack. */
function compactInLane(nodes: PipelineNode[], exceptId?: string | null): PipelineNode[] {
  const slotOf = new Map<string, number>();
  for (const stage of STAGE_ORDER) {
    const members = nodes
      .filter((node) => node.stage === stage && node.inLane !== false && node.id !== exceptId)
      .sort((a, b) => a.slot - b.slot || a.id.localeCompare(b.id));
    members.forEach((member, index) => slotOf.set(member.id, index));
  }
  let changed = false;
  const next = nodes.map((node) => {
    const slot = slotOf.get(node.id);
    if (slot === undefined) return node;
    if (slot === node.slot && node.x === undefined && node.y === undefined) return node;
    changed = true;
    return { ...node, slot, x: undefined, y: undefined };
  });
  return changed ? next : nodes;
}

interface PendingEdge {
  from: string;
  fromPort: string;
  portType: string;
  /** `output` starts on a right-hand port. `input` starts on a left-hand port. */
  origin: 'output' | 'input';
  to?: string;
  toPort?: string;
}

export interface PipelineSnapshotMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  nodeCount: number;
  sceneCount: number;
}

/** Exported for the sync engine, which must drop a stale cached copy after a pull. */
export function pipelineStorageKey(projectId: string): string {
  return `ars:pipeline-workshop:${projectId}`;
}

interface PipelineState {
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  viewport: PipelineViewport;
  selectedId: string | null;
  inspectorTab: InspectorTabId;
  pendingEdge: PendingEdge | null;
  isRunning: boolean;
  runningNodeIds: string[];
  /** Node whose picture should sit behind the graph after the last cook. */
  lastCookedNodeId: string | null;

  // per-project persistence (Workshop state is scoped to whichever project is open)
  currentProjectId: string | null;
  currentProjectName: string;
  isLoadingProject: boolean;
  /** False while the open graph is the blank placeholder, before disk or local storage has been applied. */
  hasLoadedProject: boolean;
  loadForProject: (projectId: string, projectName?: string) => Promise<void>;
  /** Forces an immediate (non-debounced) save — use for unmount/beforeunload. */
  saveForProject: (projectId: string, projectName: string) => void;

  // named workflow snapshots (the "workflow submenu" — save/restore multiple
  // named states per project, in addition to the always-current draft above)
  listSnapshots: (projectId: string) => Promise<PipelineSnapshotMeta[]>;
  saveSnapshot: (projectId: string, projectName: string, name: string) => Promise<void>;
  loadSnapshot: (projectId: string, snapshotId: string) => Promise<void>;
  renameSnapshot: (projectId: string, snapshotId: string, name: string) => Promise<void>;
  deleteSnapshot: (projectId: string, snapshotId: string) => Promise<void>;

  // node ops
  /** `at` = a free card at that scene position (the Add node menu); without it the node joins its stage lane. */
  addNode: (type: string, opts?: { at?: { x: number; y: number } }) => PipelineNode | null;
  removeNode: (id: string) => void;
  removeNodes: (ids: string[]) => void;
  renameNode: (id: string, title: string) => void;
  setParam: (id: string, key: string, value: unknown) => void;
  /**
   * W10: apply `patch` to the node's params (optional) and re-check every wire on it against the RESOLVED ports
   * (nodePorts): edge types refresh, wires that no longer fit are dropped — one state write (one undo step) and a
   * toast "N links removed". Returns the number of dropped wires. setParam routes here for port-driving params
   * (Import `kind`, Generate `mode`, Prompt `variables`).
   */
  retypeNode: (id: string, patch?: Record<string, unknown>) => number;
  moveNodeToSlot: (id: string, stage: PipelineStageId, slot: number) => void;
  setNodePosition: (id: string, x: number, y: number) => void;
  /**
   * W7 (U7): place several nodes at once — one state write, so one undo step.
   * `positions` are absolute scene positions; nodes become free cards (out of their lane).
   */
  moveNodes: (positions: Record<string, { x: number; y: number }>) => void;
  /** Resize/reposition a node cleanly in one undo step. */
  setNodeRect: (id: string, rect: { x?: number; y?: number; width?: number; height?: number }) => void;
  /** Clear custom width/height overrides back to default node dimensions. */
  resetNodeSize: (id: string) => void;
  /** Leaves the node on the open canvas, outside every stage lane. */
  placeFree: (id: string, x: number, y: number) => void;
  /** Stage lane currently under a dragged node, for the highlight. Not saved. */
  dragOverStage: PipelineStageId | null;
  /** Index the dragged node would take in that lane. Not saved. */
  dragInsertIndex: number | null;
  setDragTarget: (stage: PipelineStageId | null, index: number | null) => void;
  /** Node currently following the pointer. Excluded from the lane stack. Not saved. */
  draggingId: string | null;
  setDraggingNode: (id: string | null) => void;
  /** Puts the node in a stage lane at `index` and clears a free position. */
  joinLane: (id: string, stage: PipelineStageId, index?: number) => void;
  /** If the moodboard would hold fewer than two pictures, let the last one go. */
  releaseSparseMoodboard: () => void;
  /** Close holes left by older slot numbers so the border matches the stack. */
  compactLanes: () => void;
  resetNodePosition: (id: string) => void;
  toggleDeck: (id: string) => void;
  setCollapsed: (id: string, collapsed: boolean) => void;

  // variants (vertical stacking)
  addVariant: (nodeId: string, variant: Omit<NodeVariant, 'id' | 'createdAt'>) => NodeVariant;
  selectVariant: (nodeId: string, variantId: string) => void;
  removeVariant: (nodeId: string, variantId: string) => void;
  pinVariant: (nodeId: string, variantId: string) => void;
  updateVariant: (nodeId: string, variantId: string, patch: Partial<NodeVariant>) => void;

  // layers (Photoshop-style, per variant)
  addLayer: (nodeId: string, variantId: string, kind: LayerKind, partial?: Partial<AssetLayer>) => AssetLayer;
  updateLayer: (nodeId: string, variantId: string, layerId: string, patch: Partial<AssetLayer>) => void;
  removeLayer: (nodeId: string, variantId: string, layerId: string) => void;
  duplicateLayer: (nodeId: string, variantId: string, layerId: string) => void;
  reorderLayer: (nodeId: string, variantId: string, layerId: string, dir: 1 | -1) => void;
  /** Folds two or more layers into a named group. Returns the group, or null. */
  groupLayers: (nodeId: string, variantId: string, layerIds: string[]) => AssetLayer | null;
  ungroupLayers: (nodeId: string, variantId: string, groupId: string) => void;
  /**
   * Replaces a variant's layers with what `update` returns (the layer panel's
   * tree operations). Returning the same array is a refused or empty change
   * and writes nothing, so it leaves no undo step.
   */
  setVariantLayers: (nodeId: string, variantId: string, update: (current: AssetLayer[]) => AssetLayer[]) => boolean;
  /** Adds a point to a drawing. `fresh` starts a new stroke. */
  appendDrawPoint: (nodeId: string, variantId: string, layerId: string, point: { x: number; y: number }, color: string, size: number, fresh: boolean) => void;
  /** Flattens image + layers into a new variant (next version). */
  flattenVariant: (nodeId: string, variantId: string) => Promise<void>;
  /** Crop/resize/re-encode the variant image into a new version. */
  transformVariant: (nodeId: string, variantId: string, opts: ImageTransformOptions) => Promise<void>;
  /** Duplicates a version as an editable draft (layers included). */
  duplicateVariant: (nodeId: string, variantId: string) => void;
  /** Edits the text content of a version (script, shot list…). */
  setVariantText: (nodeId: string, variantId: string, text: string) => void;
  /** Edits a Write Script node's text inline, creating an initial draft version if empty. */
  setNodeScriptText: (nodeId: string, text: string) => void;
  /** Removes a @ParentScript tag from a child Write Script and disconnects the parent wire. */
  disconnectScriptParent: (childNodeId: string, parentNodeId: string) => void;
  /** Applies a retouch operation (banana2 image-edit) to a version → new version. */
  retouchVariant: (nodeId: string, variantId: string, opLabel: string, instruction: string, apiKey: string) => Promise<void>;
  /**
   * Nano Banana 3 op on a node picture (lib/nb3): edit (optional hard mask), split
   * into layers, cut out, upscale, layered SVG, perception maps. Results stack as
   * new versions; a layer split becomes ONE version (layer 0 = picture, the rest
   * = movable image layers). `mask` = PNG data URL from buildBaseAndMask, sent
   * with its matching `base`; `noImage` = text-only (layered SVG from a prompt).
   */
  nb3Run: (nodeId: string, variantId: string, op: Nb3Request, apiKey: string, extras?: { base?: string; mask?: string; noImage?: boolean }) => Promise<Nb3Result | null>;

  // edges
  startEdge: (nodeId: string, portId: string, portType: string, side: 'in' | 'out') => void;
  completeEdge: (nodeId: string, portId: string, portType: string, side: 'in' | 'out') => boolean;
  /** Creates a node, places it with its parent, and links the port the drag started from. */
  spawnLinkedNode: (spec: {
    type: string;
    newPortId: string;
    sourceId: string;
    sourcePortId: string;
    sourceSide: 'in' | 'out';
    /** Scene point where the wire was dropped: the new card is placed there. */
    at?: { x: number; y: number };
  }) => string | null;
  cancelEdge: () => void;
  removeEdge: (id: string) => void;

  // selection / viewport / inspector
  select: (id: string | null) => void;
  setInspectorTab: (tab: InspectorTabId) => void;
  openInspectorTab: (id: string, tab: InspectorTabId) => void;
  setViewport: (v: PipelineViewport) => void;

  // layer editor modal
  editorNodeId: string | null;
  openEditor: (nodeId: string) => void;
  closeEditor: () => void;

  // film strip — ordered scenes of the final video
  scenes: SceneRef[];
  stripOpen: boolean;
  toggleStrip: () => void;
  addSceneFromNode: (nodeId: string) => void;
  removeScene: (sceneId: string) => void;
  moveScene: (sceneId: string, dir: 1 | -1) => void;
  /** Absolute reorder for film-strip drag-and-drop (insert before `toIndex`). */
  reorderScene: (sceneId: string, toIndex: number) => void;
  updateScene: (sceneId: string, patch: Partial<SceneRef>) => void;

  // prompt templates — reproducible parameter recipes per node type
  paramTemplates: ParamTemplate[];
  saveTemplate: (nodeId: string, name: string) => void;
  applyTemplate: (nodeId: string, templateName: string) => void;
  deleteTemplate: (nodeType: string, templateName: string) => void;

  // groups (auto-formed, one per populated stage)
  groups: () => PipelineGroup[];
  toggleGroupCollapsed: (stage: PipelineStageId) => void;
  collapsedStages: PipelineStageId[];
  /** Stages the user opened from the add menu, kept even while empty. */
  openStages: PipelineStageId[];
  openStage: (stage: PipelineStageId) => void;
  closeStage: (stage: PipelineStageId) => void;

  // execution
  /**
   * `pick` (internal): use this version of an upstream node instead of its front one — set by the
   * batch loop when an upstream node sends all its pictures (`outputAll`).
   */
  runNode: (id: string, apiKey: string, pick?: Record<string, string>) => Promise<void>;
  /** Output port sends every pictured version (batch) instead of the front one. */
  setOutputAll: (id: string, all: boolean) => void;
  /**
   * Run pipeline (W10 FIX safety): prices the whole run first (lib/pipeline/runQuote.ts), refuses with
   * `needs-confirm` when the total is over the project limit and `approvedUsd` (the total the user confirmed) does
   * not cover it, skips done + unchanged nodes, and does nothing while any node runs (`busy`).
   */
  runAll: (apiKey: string, opts?: { approvedUsd?: number }) => Promise<RunAllOutcome>;
  stopRun: () => void;
  /** Drops errors left by retired Gemini ids so the node can be run again. */
  clearRetiredModelErrors: () => void;

  /** How many workshop edits can be returned. Not persisted. */
  undoDepth: number;
  /** Sentence for the edit Undo will return, or null when the stack is empty. */
  undoLabel: string | null;
  undo: () => void;
  /** Re-applies the last undone edit (⇧⌘Z / Ctrl+Y). Any new edit clears what can be redone. */
  redo: () => void;
  redoDepth: number;
  redoLabel: string | null;

  // graph helpers
  seedStarterFlow: (options?: { beside?: boolean }) => void;
  /** Drops a saved blueprint onto this workshop. `insert` keeps the current nodes. */
  applyBlueprint: (
    blueprint: Blueprint,
    mode: 'replace' | 'insert',
    focus?: { x: number; y: number; viewW?: number; viewH?: number },
  ) => string[];
  /** Reflow every card in a workflow plate so they fill the new frame. */
  resizeCluster: (clusterId: string, frame: ClusterRect) => void;
  /** Fold or open a workflow plate, the same way a stage group folds. */
  toggleClusterCollapsed: (clusterId: string) => void;
  /** Puts the nodes into a new named group (plate). Returns its id, or null. */
  groupNodes: (ids: string[], title?: string) => string | null;
  /** Dissolves a group; its cards stay where they are. */
  ungroupCluster: (clusterId: string) => void;
  /** Takes cards out of their group; they stay where they are. */
  removeFromGroup: (ids: string[]) => void;
  renameCluster: (clusterId: string, title: string) => void;
  /** Moves a whole group (cards, subgroups, plates) by a scene offset — one write, one undo step. */
  moveGroup: (clusterId: string, dx: number, dy: number) => void;
  /** Free / row / column / grid: arranges the group's direct children and fits the plate. */
  setGroupLayout: (clusterId: string, layout: GroupLayout) => void;
  /** Expands / retracts the group's border port widgets (W8 G5). */
  setGroupPortsOpen: (clusterId: string, open: boolean) => void;
  clearAll: () => void;
}

/** Active output payload of a node (text or image) for downstream consumption. */
const RETIRED_MODEL_ERROR = /banana2 generation failed|no longer available|models\/gemini-2\.0-flash|model is not available/i;

function withoutRetiredModelError(node: PipelineNode): PipelineNode {
  if (!node.error || !RETIRED_MODEL_ERROR.test(node.error)) return node;
  const next = { ...node, error: undefined };
  if (next.status === 'error') next.status = 'idle';
  return next;
}

/**
 * Every node entering the store (localStorage, disk, or another device via sync)
 * passes here. Nodes written by another version of the app may lack fields the
 * UI iterates — a node without `variants` crashed the whole dashboard.
 */
function normalizeLoadedNode(node: PipelineNode): PipelineNode {
  const safe = Array.isArray(node.variants) ? node : { ...node, variants: [] };
  // W7 D12: '2.39:1' (no longer offered — Gemini refuses it) → '21:9'; same object when nothing changes.
  const params = migrateLegacyParams(safe.type, safe.params ?? {});
  return withoutRetiredModelError(params === safe.params ? safe : { ...safe, params });
}

/** Generated results keep the 24 newest; an import node holds a whole folder. */
export const IMPORT_VARIANT_CAP = 300;
function variantCap(node: PipelineNode): number {
  return PIPELINE_NODE_DEFS[node.type]?.execution === 'import' ? IMPORT_VARIANT_CAP : 24;
}

function activeVariant(node: PipelineNode): NodeVariant | undefined {
  return node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
}

/** The upstream version a run reads: the batch pick when there is one, else the front version. */
function pickFrom(node: PipelineNode, pick?: Record<string, string>): NodeVariant | undefined {
  const id = pick?.[node.id];
  return (id && node.variants.find((v) => v.id === id)) || activeVariant(node);
}

/** Executions that make one new version from one input picture — these run once per picture in a batch. */
const BATCHABLE_EXECUTIONS = new Set(['banana-image', 'banana-image-edit', 'nb3']);

/** W10 FIX safety: what runAll did. */
export type RunAllOutcome =
  | { status: 'busy' }
  | { status: 'needs-confirm'; quote: RunQuote }
  | { status: 'ran'; quote: RunQuote };

/** Node ids whose runNode call is in flight (covers the batch loop, which does not mark runningNodeIds). */
const ACTIVE_RUNS = new Set<string>();
/** `pick` sentinel: "the guarded outer call, no version picked" (behaves like no pick). */
const GUARDED: Record<string, string> = Object.freeze({}) as Record<string, string>;

/** Legacy import card (video/audio/script/3D) with nothing typed or picked: Run must not invent a "spec" version. */
function legacyImportIsEmpty(node: PipelineNode): boolean {
  const def = PIPELINE_NODE_DEFS[node.type];
  return !(def?.params ?? []).some((p) => (p.widget === 'file' || p.widget === 'text' || p.widget === 'textarea')
    && typeof node.params[p.id] === 'string' && (node.params[p.id] as string).trim() !== '');
}

function scriptParentIdsOf(nodeId: string, nodes: PipelineNode[], edges: PipelineEdge[]): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const e of edges) {
    if (e.to !== nodeId) continue;
    const src = nodes.find((n) => n.id === e.from);
    if (!src) continue;
    const isScriptEdge =
      e.toPort === 'scripts' ||
      (e.toPort === 'logline' && (src.type === 'script-gen' || src.type === 'script-import'));
    if (isScriptEdge && !seen.has(src.id)) {
      seen.add(src.id);
      ids.push(src.id);
    }
  }
  return ids;
}

function resolveExpandedScriptText(node: PipelineNode, nodes: PipelineNode[]): string {
  const raw = activeVariant(node)?.text ?? '';
  if (!raw) return '';
  return expandScriptReferences(raw, (refId) => {
    const src = nodes.find((n) => n.id === refId);
    if (!src) return undefined;
    return { title: src.title, text: activeVariant(src)?.text ?? '' };
  });
}

async function callBanana(req: BananaRequest): Promise<BananaResponse> {
  const resp = await fetch('/api/pipeline/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
  const data = (await resp.json()) as BananaResponse;
  if (!resp.ok) throw new Error(data.error || `Generation failed (${resp.status})`);
  return data;
}

const EMPTY_VIEWPORT: PipelineViewport = { x: 60, y: 40, zoom: 0.85 };

// ── Debounced, dirty-checked autosave ───────────────────────────────────────
// Mirrors stores/canvasStore.ts's schedulePersist: only serialize+write when
// something persisted-relevant actually changed, and coalesce rapid changes
// (e.g. dragging a node, typing a param) into one write every DEBOUNCE_MS
// instead of firing on a blind interval regardless of activity.
const PERSIST_DEBOUNCE_MS = 2000;
let _pipelinePersistTimer: ReturnType<typeof setTimeout> | null = null;

function buildPersistPayload(s: PipelineState) {
  return {
    nodes: s.nodes.map((n) => ({ ...n, status: 'idle' as const })),
    edges: s.edges,
    viewport: s.viewport,
    collapsedStages: s.collapsedStages,
    openStages: s.openStages,
    scenes: s.scenes,
    paramTemplates: s.paramTemplates,
    lastCookedNodeId: s.lastCookedNodeId,
  };
}

/** Writes localStorage + disk from ONE serialized payload (not two). */
function persistNow(projectId: string, projectName: string, payload: ReturnType<typeof buildPersistPayload>) {
  if (typeof window === 'undefined') return;
  const serialized = JSON.stringify(payload);
  try {
    localStorage.setItem(pipelineStorageKey(projectId), serialized);
  } catch {
    // Quota errors are non-fatal — the disk save below still runs.
  }
  fetch('/api/workspace/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId, projectName, pipeline: payload }),
  }).catch(() => {});
}

function schedulePipelinePersist() {
  if (typeof window === 'undefined') return;
  if (_pipelinePersistTimer) clearTimeout(_pipelinePersistTimer);
  _pipelinePersistTimer = setTimeout(() => {
    _pipelinePersistTimer = null;
    const s = usePipelineStore.getState();
    if (s.isLoadingProject || !s.hasLoadedProject || !s.currentProjectId) return;
    persistNow(s.currentProjectId, s.currentProjectName, buildPersistPayload(s));
  }, PERSIST_DEBOUNCE_MS);
}

const UNDO_LIMIT = 40;
const UNDO_GROUP_MS = 160;

interface UndoEntry {
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  scenes: SceneRef[];
  collapsedStages: PipelineStageId[];
  selectedId: string | null;
  lastCookedNodeId: string | null;
}

const undoStack: UndoEntry[] = [];
const undoLabels: string[] = [];
let undoGroup: { baseline: UndoEntry; timer: ReturnType<typeof setTimeout> } | null = null;
let restoringUndo = false;
/** Undone edits, newest last: what redo puts back (state AFTER the edit + its label). */
const redoStack: { entry: UndoEntry; label: string }[] = [];

function describeEdit(before: UndoEntry, after: PipelineState): string {
  const beforeIds = new Set(before.nodes.map((node) => node.id));
  const afterIds = new Set(after.nodes.map((node) => node.id));
  const added = after.nodes.filter((node) => !beforeIds.has(node.id));
  const removed = before.nodes.filter((node) => !afterIds.has(node.id));
  if (before.nodes.length > 0 && after.nodes.length === 0) return 'Cleared the workshop';
  if (added.length === 1 && removed.length === 0) return `Added ${added[0].title}`;
  if (removed.length === 1 && added.length === 0) return `Removed ${removed[0].title}`;
  if (added.length > 1 && removed.length === 0) return `Added ${added.length} nodes`;
  if (removed.length > 1 && added.length === 0) {
    const clusterId = removed[0].clusterId;
    if (clusterId && removed.every((node) => node.clusterId === clusterId)) {
      return `Removed ${removed[0].clusterTitle || 'a workflow'}`;
    }
    return `Removed ${removed.length} nodes`;
  }
  if (added.length > 0 && removed.length > 0) return `Loaded a blueprint (${added.length} nodes)`;

  const beforeEdgeIds = new Set(before.edges.map((edge) => edge.id));
  const afterEdgeIds = new Set(after.edges.map((edge) => edge.id));
  const linked = after.edges.filter((edge) => !beforeEdgeIds.has(edge.id));
  const unlinked = before.edges.filter((edge) => !afterEdgeIds.has(edge.id));
  if (linked.length === 1 && unlinked.length === 0) {
    const edge = linked[0];
    const from = after.nodes.find((node) => node.id === edge.from)?.title ?? 'a node';
    const to = after.nodes.find((node) => node.id === edge.to)?.title ?? 'a node';
    return `Linked ${from} to ${to}`;
  }
  if (unlinked.length >= 1 && linked.length === 0) return unlinked.length === 1 ? 'Removed a link' : `Removed ${unlinked.length} links`;

  for (const node of after.nodes) {
    const prev = before.nodes.find((item) => item.id === node.id);
    if (!prev) continue;
    if (prev.clusterId !== node.clusterId) {
      if (!node.clusterId) return `Ungrouped ${prev.clusterTitle || 'a group'}`;
      const count = after.nodes.filter((item) => item.clusterId === node.clusterId).length;
      return `Grouped ${count} node${count === 1 ? '' : 's'} as ${node.clusterTitle || 'a group'}`;
    }
    if (prev.clusterTitle !== node.clusterTitle) return `Renamed group ${prev.clusterTitle || ''} to ${node.clusterTitle || ''}`.replace(/\s+/g, ' ').trim();
    if (prev.title !== node.title) return `Renamed ${prev.title}`;
    if (prev.width !== node.width || prev.height !== node.height) return `Resized ${node.title}`;
    if (prev.x !== node.x || prev.y !== node.y || prev.slot !== node.slot) return `Moved ${node.title}`;
    if (prev.params !== node.params) return `Edited ${node.title}`;
    if (prev.variants !== node.variants || prev.activeVariantId !== node.activeVariantId) return `Updated ${node.title}`;
    if (prev.clusterCollapsed !== node.clusterCollapsed) return node.clusterCollapsed ? 'Closed a workflow' : 'Opened a workflow';
  }
  if (before.scenes !== after.scenes) return 'Updated the film strip';
  if (before.collapsedStages !== after.collapsedStages) return 'Folded a stage';
  return 'Edited the pipeline';
}

function headLabel(): string | null {
  if (undoGroup) return describeEdit(undoGroup.baseline, usePipelineStore.getState());
  return undoLabels[undoLabels.length - 1] ?? null;
}

function undoEntryOf(state: PipelineState): UndoEntry {
  return {
    nodes: state.nodes,
    edges: state.edges,
    scenes: state.scenes,
    collapsedStages: state.collapsedStages,
    selectedId: state.selectedId,
    lastCookedNodeId: state.lastCookedNodeId,
  };
}

function nodeEdited(before: PipelineNode, after: PipelineNode): boolean {
  return before.type !== after.type
    || before.stage !== after.stage
    || before.title !== after.title
    || before.slot !== after.slot
    || before.x !== after.x
    || before.y !== after.y
    || before.width !== after.width
    || before.height !== after.height
    || before.inLane !== after.inLane
    || before.params !== after.params
    || before.variants !== after.variants
    || before.activeVariantId !== after.activeVariantId
    || before.collapsed !== after.collapsed
    || before.deckOpen !== after.deckOpen
    || before.outputAll !== after.outputAll
    || before.clusterFrame?.x !== after.clusterFrame?.x
    || before.clusterFrame?.y !== after.clusterFrame?.y
    || before.clusterFrame?.w !== after.clusterFrame?.w
    || before.clusterFrame?.h !== after.clusterFrame?.h
    || before.clusterCollapsed !== after.clusterCollapsed
    || before.clusterLayout !== after.clusterLayout
    || before.clusterParents !== after.clusterParents
    || before.clusterPortsOpen !== after.clusterPortsOpen
    || before.clusterId !== after.clusterId
    || before.clusterTitle !== after.clusterTitle;
}

function graphEdited(prev: PipelineState, state: PipelineState): boolean {
  if (prev.edges !== state.edges || prev.scenes !== state.scenes || prev.collapsedStages !== state.collapsedStages) return true;
  if (prev.nodes === state.nodes) return false;
  if (prev.nodes.length !== state.nodes.length) return true;
  for (let i = 0; i < state.nodes.length; i += 1) {
    if (prev.nodes[i] !== state.nodes[i] && nodeEdited(prev.nodes[i], state.nodes[i])) return true;
  }
  return false;
}

function publishUndo() {
  const depth = undoStack.length + (undoGroup ? 1 : 0);
  const label = headLabel();
  const redoDepth = redoStack.length;
  const redoLabel = redoStack[redoStack.length - 1]?.label ?? null;
  const state = usePipelineStore.getState();
  if (state.undoDepth !== depth || state.undoLabel !== label || state.redoDepth !== redoDepth || state.redoLabel !== redoLabel) {
    usePipelineStore.setState({ undoDepth: depth, undoLabel: label, redoDepth, redoLabel });
  }
}

function commitUndoGroup() {
  if (!undoGroup) return;
  const label = describeEdit(undoGroup.baseline, usePipelineStore.getState());
  undoStack.push(undoGroup.baseline);
  undoLabels.push(label);
  if (undoStack.length > UNDO_LIMIT) {
    undoStack.shift();
    undoLabels.shift();
  }
  undoGroup = null;
  useLogStore.getState().log('workshop_edit', label, undefined, true);
  publishUndo();
}

function rememberUndo(prev: PipelineState) {
  redoStack.length = 0; // a new edit forks history: nothing left to redo
  if (!undoGroup) undoGroup = { baseline: undoEntryOf(prev), timer: setTimeout(commitUndoGroup, UNDO_GROUP_MS) };
  else {
    clearTimeout(undoGroup.timer);
    undoGroup.timer = setTimeout(commitUndoGroup, UNDO_GROUP_MS);
  }
  publishUndo();
}

function applyUndo(entry: UndoEntry) {
  restoringUndo = true;
  usePipelineStore.setState({
    ...entry,
    pendingEdge: null,
  });
  restoringUndo = false;
  publishUndo();
}

function noteReturned() {
  useLogStore.getState().markLatestReturned();
}

function resetUndo() {
  if (undoGroup) clearTimeout(undoGroup.timer);
  undoGroup = null;
  undoStack.length = 0;
  undoLabels.length = 0;
  redoStack.length = 0;
  publishUndo();
}

export const usePipelineStore = create<PipelineState>()(
    (set, get) => ({
      nodes: [],
      edges: [],
      viewport: { x: 60, y: 40, zoom: 0.85 },
      selectedId: null,
      inspectorTab: 'params',
      pendingEdge: null,
      dragOverStage: null,
      dragInsertIndex: null,
      draggingId: null,
      isRunning: false,
      runningNodeIds: [],
      lastCookedNodeId: null,
      undoDepth: 0,
      undoLabel: null,
      redoDepth: 0,
      redoLabel: null,
      collapsedStages: [],
      openStages: [],
      currentProjectId: null,
      currentProjectName: '',
      isLoadingProject: false,
      hasLoadedProject: false,

      loadForProject: async (projectId, projectName) => {
        if (!projectId || get().currentProjectId === projectId) return;
        // Reset first so a project switch never bleeds the previous project's
        // nodes/scenes into the new one while the async load is in flight.
        // hasLoadedProject stays false until a real graph is applied, so the
        // blank reset cannot be saved over the draft.
        set({
          nodes: [], edges: [], viewport: EMPTY_VIEWPORT, collapsedStages: [], openStages: [],
          dragOverStage: null, dragInsertIndex: null, draggingId: null,
          scenes: [], paramTemplates: [], selectedId: null, lastCookedNodeId: null,
          currentProjectId: projectId, currentProjectName: projectName ?? '',
          isLoadingProject: true,
          hasLoadedProject: false,
        });
        try {
          if (typeof window !== 'undefined') {
            const raw = localStorage.getItem(pipelineStorageKey(projectId));
            if (raw) {
              try {
                const data = JSON.parse(raw);
                const localNodes = Array.isArray(data.nodes) ? data.nodes : [];
                // An empty cache is this browser's placeholder, not the draft.
                // The other launch may have saved the picture to disk.
                if (localNodes.length > 0) {
                  set({
                    nodes: localNodes.map(normalizeLoadedNode), edges: data.edges ?? [],
                    viewport: data.viewport ?? EMPTY_VIEWPORT,
                    collapsedStages: data.collapsedStages ?? [],
                    openStages: data.openStages ?? [],
                    scenes: data.scenes ?? [], paramTemplates: data.paramTemplates ?? [],
                    lastCookedNodeId: data.lastCookedNodeId ?? null,
                    isLoadingProject: false,
                    hasLoadedProject: true,
                  });
                  return;
                }
              } catch {
                // Unreadable cache — load the draft from disk instead.
              }
            }
          }
          const res = await fetch(`/api/workspace/load?projectId=${encodeURIComponent(projectId)}`);
          if (res.ok) {
            const data = await res.json();
            const p = data?.pipeline;
            if (p && get().currentProjectId === projectId) {
              set({
                nodes: (p.nodes ?? []).map(normalizeLoadedNode), edges: p.edges ?? [],
                viewport: p.viewport ?? EMPTY_VIEWPORT,
                collapsedStages: p.collapsedStages ?? [],
                openStages: p.openStages ?? [],
                scenes: p.scenes ?? [], paramTemplates: p.paramTemplates ?? [],
                lastCookedNodeId: p.lastCookedNodeId ?? null,
                hasLoadedProject: true,
              });
            }
          }
        } catch {
          // Non-fatal — project simply opens with an empty Workshop.
        } finally {
          // Loaded, missing, or failed: the blank reset is over, so later edits
          // (including a genuinely empty new project) are allowed to save.
          // An empty save still cannot erase a draft that already has nodes;
          // pages/api/workspace/save.ts refuses that.
          if (get().currentProjectId === projectId) {
            set({ isLoadingProject: false, hasLoadedProject: true });
          }
        }
      },

      saveForProject: (projectId, projectName) => {
        if (!projectId || typeof window === 'undefined') return;
        // Guard against writing another project's in-memory state under this
        // key if loadForProject(projectId) hasn't completed/run yet.
        if (get().currentProjectId !== projectId) return;
        if (get().isLoadingProject || !get().hasLoadedProject) return;
        // Flush immediately (unmount/beforeunload path) — cancel any pending
        // debounced write since this supersedes it.
        if (_pipelinePersistTimer) { clearTimeout(_pipelinePersistTimer); _pipelinePersistTimer = null; }
        persistNow(projectId, projectName, buildPersistPayload(get()));
      },

      listSnapshots: async (projectId) => {
        try {
          const res = await fetch(`/api/workspace/pipelines?projectId=${encodeURIComponent(projectId)}`);
          if (!res.ok) return [];
          const data = await res.json();
          return (data.snapshots ?? []) as PipelineSnapshotMeta[];
        } catch {
          return [];
        }
      },

      saveSnapshot: async (projectId, projectName, name) => {
        const s = get();
        const payload = {
          projectId, projectName, name,
          nodes: s.nodes.map((n) => ({ ...n, status: 'idle' as const })),
          edges: s.edges, viewport: s.viewport, collapsedStages: s.collapsedStages,
          openStages: s.openStages,
          scenes: s.scenes, paramTemplates: s.paramTemplates,
        };
        await fetch('/api/workspace/pipelines', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(() => {});
      },

      loadSnapshot: async (projectId, snapshotId) => {
        try {
          const res = await fetch(`/api/workspace/pipelines?projectId=${encodeURIComponent(projectId)}&snapshotId=${encodeURIComponent(snapshotId)}`);
          if (!res.ok) return;
          const data = await res.json();
          set({
            nodes: data.nodes ?? [], edges: data.edges ?? [],
            viewport: data.viewport ?? get().viewport,
            collapsedStages: data.collapsedStages ?? [],
            openStages: data.openStages ?? [],
            scenes: data.scenes ?? [], paramTemplates: data.paramTemplates ?? [],
            selectedId: null,
          });
        } catch {
          // Non-fatal — the current draft is left untouched on failure.
        }
      },

      renameSnapshot: async (projectId, snapshotId, name) => {
        await fetch('/api/workspace/pipelines', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId, snapshotId, name }),
        }).catch(() => {});
      },

      deleteSnapshot: async (projectId, snapshotId) => {
        await fetch(`/api/workspace/pipelines?projectId=${encodeURIComponent(projectId)}&snapshotId=${encodeURIComponent(snapshotId)}`, {
          method: 'DELETE',
        }).catch(() => {});
      },

      addNode: (type, opts) => {
        const def = PIPELINE_NODE_DEFS[type];
        if (!def) return null;
        const siblings = get().nodes.filter((n) => n.stage === def.stage);
        const node: PipelineNode = {
          id: uuidv4(),
          type,
          stage: def.stage,
          title: def.title,
          slot: siblings.length,
          params: defaultParams(def),
          status: 'idle',
          variants: [],
          ...(opts?.at ? { inLane: false, x: Math.round(opts.at.x), y: Math.round(opts.at.y) } : {}),
        };
        set((s) => ({ nodes: [...s.nodes, node], selectedId: node.id }));
        return node;
      },

      removeNode: (id) => {
        get().removeNodes([id]);
      },

      removeNodes: (ids) => {
        const drop = new Set(ids);
        if (drop.size === 0) return;
        set((s) => {
          const kept = s.nodes.filter((node) => !drop.has(node.id));
          const laneNodes = new Map<string, typeof kept>();
          for (const node of kept) {
            if (node.inLane === false) continue;
            const list = laneNodes.get(node.stage) ?? [];
            list.push(node);
            laneNodes.set(node.stage, list);
          }
          const slotOf = new Map<string, number>();
          for (const list of laneNodes.values()) {
            list.sort((a, b) => a.slot - b.slot || a.id.localeCompare(b.id));
            list.forEach((node, index) => slotOf.set(node.id, index));
          }
          return {
            nodes: kept.map((node) => {
              const slot = slotOf.get(node.id);
              return slot === undefined || slot === node.slot ? node : { ...node, slot };
            }),
            edges: s.edges.filter((edge) => !drop.has(edge.from) && !drop.has(edge.to)),
            selectedId: s.selectedId && drop.has(s.selectedId) ? null : s.selectedId,
            lastCookedNodeId: s.lastCookedNodeId && drop.has(s.lastCookedNodeId) ? null : s.lastCookedNodeId,
          };
        });
      },

      renameNode: (id, title) =>
        set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? { ...n, title } : n)) })),

      setParam: (id, key, value) => {
        const node = get().nodes.find((n) => n.id === id);
        // W10: a param that changes the node's ports re-checks its wires (one undo step + toast).
        if (node && portDrivingParams(node.type).includes(key)) {
          get().retypeNode(id, { [key]: value });
          return;
        }
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === id ? { ...n, params: { ...n.params, [key]: value } } : n
          ),
        }));
      },

      retypeNode: (id, patch) => {
        const state = get();
        const node = state.nodes.find((n) => n.id === id);
        if (!node) return 0;
        const nodes = patch && Object.keys(patch).length
          ? state.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...patch } } : n))
          : state.nodes;
        const { edges, dropped } = reconcileNodeEdges(nodes, state.edges, id);
        if (nodes === state.nodes && edges === state.edges) return 0;
        set({ nodes, edges });
        if (dropped.length > 0) {
          const title = nodes.find((n) => n.id === id)?.title || PIPELINE_NODE_DEFS[node.type]?.title || 'This node';
          useToastStore.getState().info(droppedLinksMessage(dropped.length), `${title} changed what it sends or takes — links that no longer fit were removed. Undo puts them back.`);
        }
        return dropped.length;
      },

      moveNodeToSlot: (id, stage, slot) => {
        set((s) => {
          const node = s.nodes.find((n) => n.id === id);
          if (!node) return s;
          const rest = s.nodes.filter((n) => n.id !== id);
          const target = rest
            .filter((n) => n.stage === stage && n.inLane !== false)
            .sort((a, b) => a.slot - b.slot || a.id.localeCompare(b.id));
          const index = Math.max(0, Math.min(slot, target.length));
          const ordered = [
            ...target.slice(0, index),
            { ...node, stage, inLane: true as const, x: undefined, y: undefined },
            ...target.slice(index),
          ];
          const slotOf = new Map(ordered.map((n, i) => [n.id, i]));
          const source = node.stage === stage
            ? []
            : rest
              .filter((n) => n.stage === node.stage && n.inLane !== false)
              .sort((a, b) => a.slot - b.slot || a.id.localeCompare(b.id));
          const sourceSlot = new Map(source.map((n, i) => [n.id, i]));
          const nodes = rest.map((n) => {
            if (slotOf.has(n.id)) {
              const nextSlot = slotOf.get(n.id)!;
              return { ...n, stage, slot: nextSlot, inLane: true as const, x: undefined, y: undefined };
            }
            if (sourceSlot.has(n.id)) {
              return { ...n, slot: sourceSlot.get(n.id)!, x: undefined, y: undefined };
            }
            return n;
          });
          return { nodes: [...nodes, { ...node, stage, slot: slotOf.get(id)!, inLane: true, x: undefined, y: undefined }] };
        });
      },

      setNodePosition: (id, x, y) =>
        set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? { ...n, x, y } : n)) })),

      moveNodes: (positions) =>
        set((s) => ({
          nodes: s.nodes.map((n) => {
            const at = positions[n.id];
            if (!at) return n;
            const x = Math.round(at.x); const y = Math.round(at.y);
            return n.x === x && n.y === y ? n : { ...n, x, y, inLane: false };
          }),
        })),

      setNodeRect: (id, rect) =>
        set((s) => {
          const updated = compactInLane(s.nodes.map((n) => {
            if (n.id !== id) return n;
            const currentPos = nodePosition(n);
            const nextX = rect.x !== undefined ? Math.round(rect.x) : currentPos.x;
            const nextY = rect.y !== undefined ? Math.round(rect.y) : currentPos.y;
            const nextW = rect.width !== undefined ? Math.round(rect.width) : n.width;
            const nextH = rect.height !== undefined ? Math.round(rect.height) : n.height;
            const customSized = nextW !== undefined || nextH !== undefined;
            return {
              ...n,
              x: customSized ? nextX : n.x,
              y: customSized ? nextY : n.y,
              inLane: customSized ? false : n.inLane,
              width: nextW,
              height: nextH,
            };
          }));
          const target = updated.find((n) => n.id === id);
          if (!target?.clusterId) return { nodes: updated };
          const members = updated.filter((n) => n.clusterId === target.clusterId);
          const childrenPlate = plateAround(members.map((member) => {
            const at = nodePosition(member);
            const size = nodeSize(member);
            return { x: at.x, y: at.y, w: size.w, h: size.h };
          }));
          const stored = members.find((m) => m.clusterFrame)?.clusterFrame ?? childrenPlate;
          const nextFrame = ensureFrameContains(stored, childrenPlate);
          if (
            nextFrame.x === stored.x
            && nextFrame.y === stored.y
            && nextFrame.w === stored.w
            && nextFrame.h === stored.h
          ) {
            return { nodes: updated };
          }
          return {
            nodes: updated.map((n) => (
              n.clusterId === target.clusterId ? { ...n, clusterFrame: nextFrame } : n
            )),
          };
        }),

      resetNodeSize: (id) =>
        set((s) => ({
          nodes: s.nodes.map((n) => (n.id === id ? { ...n, width: undefined, height: undefined } : n)),
        })),

      placeFree: (id, x, y) =>
        set((s) => ({
          nodes: compactInLane(s.nodes.map((n) => {
            if (n.id !== id) return n;
            const home = n.type === 'image-import' ? PIPELINE_NODE_DEFS[n.type]?.stage ?? n.stage : n.stage;
            return { ...n, x, y, inLane: false, stage: home };
          })),
        })),

      setDragTarget: (stage, index) => {
        const current = get();
        if (current.dragOverStage === stage && current.dragInsertIndex === index) return;
        set({ dragOverStage: stage, dragInsertIndex: index });
      },

      setDraggingNode: (id) => {
        const current = get();
        if (current.draggingId === id) return;
        if (!id) {
          set({ draggingId: null });
          return;
        }
        set({ draggingId: id, nodes: compactInLane(current.nodes, id) });
      },

      joinLane: (id, stage, index) => {
        const members = get().nodes.filter((n) => n.stage === stage && n.id !== id && n.inLane !== false);
        const at = index == null ? members.length : Math.max(0, Math.min(index, members.length));
        get().moveNodeToSlot(id, stage, at);
        if (get().collapsedStages.includes(stage)) {
          set({ collapsedStages: get().collapsedStages.filter((item) => item !== stage) });
        }
      },

      compactLanes: () => {
        const nodes = compactInLane(get().nodes);
        if (nodes !== get().nodes) set({ nodes });
      },

      releaseSparseMoodboard: () => {
        if (get().openStages.includes('concept')) return;
        const nodes = get().nodes;
        if (showStageLane(nodes, 'concept')) return;
        const stranded = nodes.filter((n) => n.stage === 'concept' && n.inLane !== false && n.type === 'image-import');
        if (stranded.length === 0) return;
        set({
          nodes: compactInLane(nodes.map((n) => {
            if (!stranded.some((item) => item.id === n.id)) return n;
            const at = nodePosition(n);
            return { ...n, inLane: false, x: at.x, y: at.y, stage: 'visual' as const };
          })),
        });
      },

      resetNodePosition: (id) =>
        set((s) => ({
          nodes: s.nodes.map((n) => (n.id === id ? { ...n, x: undefined, y: undefined } : n)),
        })),

      setOutputAll: (id, all) =>
        set((s) => ({
          nodes: s.nodes.map((n) => (n.id === id && !!n.outputAll !== all ? { ...n, outputAll: all || undefined } : n)),
        })),

      toggleDeck: (id) =>
        set((s) => ({
          selectedId: id,
          // Fan the on-card version stack open/closed; only one node stays fanned.
          nodes: s.nodes.map((n) => {
            if (n.id === id) return { ...n, deckOpen: !n.deckOpen };
            return n.deckOpen ? { ...n, deckOpen: false } : n;
          }),
        })),

      setCollapsed: (id, collapsed) =>
        set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? { ...n, collapsed } : n)) })),

      addVariant: (nodeId, variant) => {
        const node = get().nodes.find((n) => n.id === nodeId);
        const nextVersion = 1 + Math.max(0, ...(node?.variants ?? []).map((v) => v.version ?? 0));
        const now = Date.now();
        const v: NodeVariant = {
          layers: [],
          ...variant,
          id: uuidv4(),
          createdAt: now,
          updatedAt: now,
          version: variant.version ?? nextVersion,
        };
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === nodeId
              ? { ...n, variants: [v, ...n.variants].slice(0, variantCap(n)), activeVariantId: v.id }
              : n
          ),
        }));
        return v;
      },

      updateVariant: (nodeId, variantId, patch) =>
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  variants: n.variants.map((v) =>
                    v.id === variantId ? { ...v, ...patch, updatedAt: Date.now() } : v
                  ),
                }
              : n
          ),
        })),

      selectVariant: (nodeId, variantId) =>
        set((s) => ({
          nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, activeVariantId: variantId } : n)),
        })),

      removeVariant: (nodeId, variantId) =>
        set((s) => ({
          nodes: s.nodes.map((n) => {
            if (n.id !== nodeId) return n;
            const variants = n.variants.filter((v) => v.id !== variantId);
            return {
              ...n,
              variants,
              activeVariantId:
                n.activeVariantId === variantId ? variants[0]?.id : n.activeVariantId,
            };
          }),
        })),

      pinVariant: (nodeId, variantId) =>
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  variants: n.variants.map((v) =>
                    v.id === variantId ? { ...v, pinned: !v.pinned } : v
                  ),
                }
              : n
          ),
        })),

      addLayer: (nodeId, variantId, kind, partial) => {
        const layer = createLayer(kind, partial);
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  variants: n.variants.map((v) =>
                    v.id === variantId
                      ? { ...v, layers: [...(v.layers ?? []), layer], updatedAt: Date.now() }
                      : v
                  ),
                }
              : n
          ),
        }));
        return layer;
      },

      updateLayer: (nodeId, variantId, layerId, patch) =>
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  variants: n.variants.map((v) =>
                    v.id === variantId
                      ? {
                          ...v,
                          updatedAt: Date.now(),
                          layers: (v.layers ?? []).map((l) =>
                            l.id === layerId ? { ...l, ...patch, updatedAt: Date.now() } : l
                          ),
                        }
                      : v
                  ),
                }
              : n
          ),
        })),

      removeLayer: (nodeId, variantId, layerId) =>
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  variants: n.variants.map((v) => {
                    if (v.id !== variantId) return v;
                    const drop = new Set<string>([layerId]);
                    const all = v.layers ?? [];
                    let grew = true;
                    while (grew) {
                      grew = false;
                      for (const layer of all) {
                        if (layer.parentId && drop.has(layer.parentId) && !drop.has(layer.id)) {
                          drop.add(layer.id);
                          grew = true;
                        }
                      }
                    }
                    return { ...v, updatedAt: Date.now(), layers: all.filter((l) => !drop.has(l.id)) };
                  }),
                }
              : n
          ),
        })),

      duplicateLayer: (nodeId, variantId, layerId) => {
        const node = get().nodes.find((n) => n.id === nodeId);
        const variant = node?.variants.find((v) => v.id === variantId);
        const src = variant?.layers?.find((l) => l.id === layerId);
        if (!src) return;
        const copy = createLayer(src.kind, {
          ...src,
          id: undefined as unknown as string,
          name: `${src.name} copy`,
          x: Math.min(0.95, src.x + 0.03),
          y: Math.min(0.95, src.y + 0.03),
        });
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  variants: n.variants.map((v) =>
                    v.id === variantId
                      ? { ...v, updatedAt: Date.now(), layers: [...(v.layers ?? []), copy] }
                      : v
                  ),
                }
              : n
          ),
        }));
      },

      groupLayers: (nodeId, variantId, layerIds) => {
        const node = get().nodes.find((n) => n.id === nodeId);
        const variant = node?.variants.find((v) => v.id === variantId);
        if (!variant) return null;
        const group = createLayer('group');
        const current = variant.layers ?? [];
        const next = applyGroup(current, layerIds, group);
        if (next === current) return null;
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  variants: n.variants.map((v) => (v.id === variantId ? { ...v, layers: next, updatedAt: Date.now() } : v)),
                }
              : n
          ),
        }));
        return group;
      },

      setVariantLayers: (nodeId, variantId, update) => {
        const node = get().nodes.find((n) => n.id === nodeId);
        const variant = node?.variants.find((v) => v.id === variantId);
        if (!variant) return false;
        const current = variant.layers ?? [];
        const next = update(current);
        if (next === current) return false;
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  variants: n.variants.map((v) => (v.id === variantId ? { ...v, layers: next, updatedAt: Date.now() } : v)),
                }
              : n
          ),
        }));
        return true;
      },

      ungroupLayers: (nodeId, variantId, groupId) =>
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  variants: n.variants.map((v) =>
                    v.id === variantId
                      ? { ...v, layers: applyUngroup(v.layers ?? [], groupId), updatedAt: Date.now() }
                      : v
                  ),
                }
              : n
          ),
        })),

      appendDrawPoint: (nodeId, variantId, layerId, point, color, size, fresh) =>
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  variants: n.variants.map((v) => {
                    if (v.id !== variantId) return v;
                    return {
                      ...v,
                      updatedAt: Date.now(),
                      layers: (v.layers ?? []).map((layer) => {
                        if (layer.id !== layerId) return layer;
                        const strokes = [...(layer.strokes ?? [])];
                        if (fresh || strokes.length === 0) {
                          strokes.push({ color, size, points: [point] });
                        } else {
                          const last = strokes[strokes.length - 1];
                          strokes[strokes.length - 1] = { ...last, points: [...last.points, point] };
                        }
                        return { ...layer, strokes, updatedAt: Date.now() };
                      }),
                    };
                  }),
                }
              : n
          ),
        })),

      reorderLayer: (nodeId, variantId, layerId, dir) =>
        set((s) => ({
          nodes: s.nodes.map((n) => {
            if (n.id !== nodeId) return n;
            return {
              ...n,
              variants: n.variants.map((v) => {
                if (v.id !== variantId || !v.layers) return v;
                const idx = v.layers.findIndex((l) => l.id === layerId);
                const target = idx + dir;
                if (idx < 0 || target < 0 || target >= v.layers.length) return v;
                const layers = [...v.layers];
                [layers[idx], layers[target]] = [layers[target], layers[idx]];
                return { ...v, layers, updatedAt: Date.now() };
              }),
            };
          }),
        })),

      flattenVariant: async (nodeId, variantId) => {
        const node = get().nodes.find((n) => n.id === nodeId);
        const variant = node?.variants.find((v) => v.id === variantId);
        if (!node || !variant?.image) return;
        const flat = await compositeVariant(variant);
        get().addVariant(nodeId, {
          label: `${variant.label} · flattened`,
          image: flat,
          text: variant.text,
          seed: variant.seed,
          paramsSnapshot: variant.paramsSnapshot,
          parentVariantId: variant.id,
          meta: { ...variant.meta, flattenedFrom: variant.id },
          layers: [],
        });
      },

      transformVariant: async (nodeId, variantId, opts) => {
        const node = get().nodes.find((n) => n.id === nodeId);
        const variant = node?.variants.find((v) => v.id === variantId);
        if (!node || !variant?.image) return;
        const { dataUrl, width, height } = await transformImage(variant.image, opts);
        const fmt = opts.format ?? 'png';
        get().addVariant(nodeId, {
          label: `${variant.label} · ${opts.aspect ?? 'same'} ${width}×${height} ${fmt}`,
          image: dataUrl,
          text: variant.text,
          seed: variant.seed,
          paramsSnapshot: variant.paramsSnapshot,
          parentVariantId: variant.id,
          layers: variant.layers ?? [],
          meta: { ...variant.meta, transform: { ...opts, width, height } },
        });
      },

      duplicateVariant: (nodeId, variantId) => {
        const node = get().nodes.find((n) => n.id === nodeId);
        const variant = node?.variants.find((v) => v.id === variantId);
        if (!node || !variant) return;
        get().addVariant(nodeId, {
          label: `${variant.label} · draft`,
          image: variant.image,
          text: variant.text,
          seed: variant.seed,
          paramsSnapshot: variant.paramsSnapshot,
          parentVariantId: variant.id,
          layers: (variant.layers ?? []).map((l) => ({ ...l })),
          meta: { ...variant.meta, duplicatedFrom: variant.id },
        });
      },

      setVariantText: (nodeId, variantId, text) =>
        get().updateVariant(nodeId, variantId, { text }),

      setNodeScriptText: (nodeId, text) => {
        const node = get().nodes.find((n) => n.id === nodeId);
        if (!node) return;
        const current = activeVariant(node);
        if (current) {
          get().updateVariant(nodeId, current.id, { text });
        } else {
          get().addVariant(nodeId, { label: 'Manual draft', text });
        }
      },

      disconnectScriptParent: (childNodeId, parentNodeId) => {
        const state = get();
        const remainingEdges = state.edges.filter(
          (e) => !(e.to === childNodeId && e.from === parentNodeId),
        );
        const child = state.nodes.find((n) => n.id === childNodeId);
        const current = child ? activeVariant(child) : undefined;
        set({ edges: remainingEdges });
        if (child && current && typeof current.text === 'string') {
          const nextText = removeScriptTag(current.text, parentNodeId);
          get().updateVariant(childNodeId, current.id, { text: nextText });
        }
      },

      retouchVariant: async (nodeId, variantId, opLabel, instruction, apiKey) => {
        const node = get().nodes.find((n) => n.id === nodeId);
        const variant = node?.variants.find((v) => v.id === variantId);
        if (!node || !variant?.image) return;
        const mark = (patch: Partial<PipelineNode>) =>
          set((s) => ({ nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)) }));
        mark({ status: 'running', error: undefined });
        set((s) => ({ runningNodeIds: [...s.runningNodeIds, nodeId] }));
        try {
          const directives = layerDirectives(variant);
          const picture = (await pictureForGenerator(variant)) ?? variant.image;
          const result = await callBanana({
            kind: 'image-edit',
            prompt: `${instruction} ${directives}`.trim(),
            images: [picture],
            apiKey,
          });
          get().addVariant(nodeId, {
            label: `${variant.label} · ${opLabel}`,
            image: result.dataUrl,
            text: result.text,
            seed: variant.seed,
            parentVariantId: variant.id,
            paramsSnapshot: { __prompt: instruction },
            layers: [],
            meta: { ...variant.meta, model: result.model, retouch: opLabel },
          });
          mark({ status: 'done' });
          if (result.dataUrl) set({ lastCookedNodeId: nodeId });
        } catch (err) {
          mark({ status: 'error', error: err instanceof Error ? err.message : String(err) });
        } finally {
          set((s) => ({ runningNodeIds: s.runningNodeIds.filter((r) => r !== nodeId) }));
        }
      },

      nb3Run: async (nodeId, variantId, op, apiKey, extras) => {
        const node = get().nodes.find((n) => n.id === nodeId);
        const variant = node?.variants.find((v) => v.id === variantId);
        if (!node || (!variant?.image && op.kind !== 'svg')) return null;
        const mark = (patch: Partial<PipelineNode>) =>
          set((s) => ({ nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)) }));
        mark({ status: 'running', error: undefined });
        set((s) => ({ runningNodeIds: [...s.runningNodeIds, nodeId] }));
        const label = NB3_KIND_LABEL[op.kind];
        try {
          const image = extras?.noImage
            ? undefined
            : extras?.base ?? (variant?.image ? (await pictureForGenerator(variant)) ?? variant.image : undefined);
          const result = await callNb3({ apiKey, op, image, mask: extras?.mask });
          const { svg: _parentSvg, ...inherited } = (variant?.meta ?? {}) as Record<string, unknown>;
          const meta = {
            ...inherited,
            from: variant ? [{ nodeId, variantId: variant.id }] : undefined,
            model: result.model,
            nb3: op.kind,
            cost: result.cost,
            tokens: result.tokens,
            ...(op.prompt ? { prompt: op.prompt } : {}),
          };
          const base = { seed: variant?.seed, parentVariantId: variant?.id, paramsSnapshot: { __prompt: op.prompt ?? label } };
          if (op.kind === 'layers' && result.images.length > 1) {
            const [bg, ...fg] = result.images;
            const names = (op.targets ?? []).map((t) => t.trim()).filter(Boolean);
            get().addVariant(nodeId, {
              ...base,
              label: `${variant?.label ?? 'Picture'} · ${result.images.length} layers`,
              image: bg.url,
              layers: fg.map((pic, i) => createLayer('image', {
                name: names[i] || `Layer ${i + 1}`, image: pic.url, x: 0, y: 0, w: 1, h: 1,
              })),
              meta: { ...meta, width: bg.width, height: bg.height, layerCount: result.images.length },
            });
          } else {
            const pics = result.images.length ? result.images : [];
            if (!pics.length && result.svgUrl) {
              get().addVariant(nodeId, { ...base, label: `${variant?.label ?? 'Picture'} · ${label}`, image: result.svgUrl, layers: [], meta: { ...meta, svg: result.svgUrl } });
            }
            // Oldest first so the first returned picture ends on top of the deck.
            [...pics].reverse().forEach((pic, ri) => {
              const i = pics.length - 1 - ri;
              const which = op.kind === 'cutout' ? (op.targets ?? [])[i]?.trim() : undefined;
              get().addVariant(nodeId, {
                ...base,
                label: `${variant?.label ?? 'Picture'} · ${which || label}${pics.length > 1 && !which ? ` ${i + 1}` : ''}`,
                image: pic.url,
                layers: [],
                meta: { ...meta, width: pic.width, height: pic.height, ...(result.svgUrl && i === 0 ? { svg: result.svgUrl } : {}) },
              });
            });
          }
          mark({ status: 'done' });
          set({ lastCookedNodeId: nodeId });
          return result;
        } catch (err) {
          mark({ status: 'error', error: err instanceof Error ? err.message : String(err) });
          return null;
        } finally {
          set((s) => ({ runningNodeIds: s.runningNodeIds.filter((r) => r !== nodeId) }));
        }
      },

      startEdge: (nodeId, portId, portType, side) => {
        if (side === 'out') {
          set({ pendingEdge: { from: nodeId, fromPort: portId, portType, origin: 'output' } });
          return;
        }
        set({ pendingEdge: { from: '', fromPort: '', portType, origin: 'input', to: nodeId, toPort: portId } });
      },

      completeEdge: (nodeId, portId, portType, side) => {
        const { pendingEdge, edges, nodes } = get();
        if (!pendingEdge) return false;
        let fromId = '';
        let fromPort = '';
        let toId = '';
        let toPort = '';
        let edgeType = portType;
        if (pendingEdge.origin === 'output') {
          if (side !== 'in') {
            set({ pendingEdge: null });
            return false;
          }
          fromId = pendingEdge.from;
          fromPort = pendingEdge.fromPort;
          toId = nodeId;
          toPort = portId;
          edgeType = pendingEdge.portType;
          if (!portsCompatible(edgeType, portType)) {
            set({ pendingEdge: null });
            return false;
          }
        } else {
          if (side !== 'out' || !pendingEdge.to || !pendingEdge.toPort) {
            set({ pendingEdge: null });
            return false;
          }
          fromId = nodeId;
          fromPort = portId;
          toId = pendingEdge.to;
          toPort = pendingEdge.toPort;
          edgeType = portType;
          if (!portsCompatible(portType, pendingEdge.portType)) {
            set({ pendingEdge: null });
            return false;
          }
        }
        if (!fromId || fromId === toId) {
          set({ pendingEdge: null });
          return false;
        }
        // W10: the store re-resolves both ends (nodePorts) — a caller's stale port type cannot sneak a misfit in.
        const fromOut = findPort(nodes.find((node) => node.id === fromId), fromPort, 'out');
        const input = findPort(nodes.find((node) => node.id === toId), toPort, 'in');
        if (fromOut && input) {
          if (!portsCompatible(fromOut.type, input.type)) {
            set({ pendingEdge: null });
            return false;
          }
          edgeType = fromOut.type;
        }
        const filtered = input?.multi
          ? edges
          : edges.filter((edge) => !(edge.to === toId && edge.toPort === toPort));
        if (filtered.some((edge) => edge.from === fromId && edge.fromPort === fromPort && edge.to === toId && edge.toPort === toPort)) {
          set({ pendingEdge: null });
          return true;
        }
        const edge: PipelineEdge = {
          id: uuidv4(),
          from: fromId,
          fromPort,
          to: toId,
          toPort,
          type: edgeType as PipelineEdge['type'],
        };
        const nextEdges = [...filtered, edge];
        set({ edges: nextEdges, pendingEdge: null });
        const targetNode = get().nodes.find((n) => n.id === toId);
        if (targetNode?.type === 'script-gen') {
          const parentIds = scriptParentIdsOf(toId, get().nodes, nextEdges);
          if (parentIds.length > 0) {
            const currentText = activeVariant(targetNode)?.text ?? '';
            const synced = syncScriptTagsWithParents(currentText, parentIds);
            if (synced !== currentText) get().setNodeScriptText(toId, synced);
          }
        }
        return true;
      },

      spawnLinkedNode: ({ type, newPortId, sourceId, sourcePortId, sourceSide, at: dropAt }) => {
        const def = PIPELINE_NODE_DEFS[type];
        const state = get();
        const source = state.nodes.find((node) => node.id === sourceId);
        const sourcePort = findPort(source, sourcePortId, sourceSide);
        if (!def || !source || !sourcePort) return null;
        // W10: a new Import / Generate takes the kind / mode that makes its port fit the wire (null = cannot fit).
        const fitParams = paramsToFit(type, newPortId, sourceSide === 'out' ? 'in' : 'out', sourcePort.type);
        if (!fitParams) return null;
        const startParams = { ...defaultParams(def), ...fitParams };
        const newPort = findPort({ type, params: startParams }, newPortId, sourceSide === 'out' ? 'in' : 'out');
        if (!newPort) return null;

        const id = uuidv4();
        const node: PipelineNode = {
          id,
          type,
          stage: def.stage,
          title: def.title,
          slot: state.nodes.filter((item) => item.stage === def.stage && item.inLane !== false).length,
          params: startParams,
          status: 'idle',
          variants: [],
        };
        const fromId = sourceSide === 'out' ? source.id : id;
        const fromPort = sourceSide === 'out' ? sourcePort.id : newPort.id;
        const toId = sourceSide === 'out' ? id : source.id;
        const toPort = sourceSide === 'out' ? newPort.id : sourcePort.id;
        const edge: PipelineEdge = {
          id: uuidv4(),
          from: fromId,
          fromPort,
          to: toId,
          toPort,
          type: (sourceSide === 'out' ? sourcePort.type : newPort.type) as PipelineEdge['type'],
        };

        let nodes = state.nodes;
        const openStages = state.openStages;
        if (source.clusterId) {
          const frame = source.clusterFrame
            ?? nodes.find((item) => item.clusterId === source.clusterId)?.clusterFrame;
          node.inLane = false;
          node.clusterId = source.clusterId;
          node.clusterTitle = source.clusterTitle;
          node.clusterIcon = source.clusterIcon;
          node.clusterCollapsed = false;
          const members = nodes
            .filter((item) => item.clusterId === source.clusterId)
            .map((item) => ({ ...item, clusterCollapsed: false as const }));
          const ids = [...members.map((item) => item.id), id];
          const internal = [...state.edges.filter((item) => ids.includes(item.from) && ids.includes(item.to)), edge];
          const sizeOf = (memberId: string) => {
            if (memberId === id) return nodeSize(node);
            const member = members.find((item) => item.id === memberId);
            return member ? nodeSize(member) : { w: NODE_W, h: NODE_H };
          };
          const packed = packCluster(ids, internal, sizeOf);
          const origin = frame
            ? { x: frame.x, y: frame.y }
            : {
                x: nodePosition(source).x - CLUSTER_PAD_X,
                y: nodePosition(source).y - CLUSTER_PAD_TOP,
              };
          const plate = { x: origin.x, y: origin.y, w: packed.width, h: packed.height };
          const placed = placeCluster(ids, internal, plate, sizeOf);
          const at = placed.get(id);
          if (at) {
            node.x = at.x;
            node.y = at.y;
          }
          node.clusterFrame = plate;
          nodes = [
            ...nodes.filter((item) => item.clusterId !== source.clusterId),
            ...members.map((member) => {
              const pos = placed.get(member.id);
              return pos
                ? { ...member, x: pos.x, y: pos.y, inLane: false as const, clusterFrame: plate, clusterCollapsed: false }
                : { ...member, clusterCollapsed: false };
            }),
            node,
          ];
        } else {
          // A free card where the wire was dropped (else beside the source), never on another card
          // and never pulled into a stage lane: lanes only take what the user drags into them.
          const from = nodePosition(source);
          const preferred = dropAt
            ? { x: sourceSide === 'out' ? dropAt.x : dropAt.x - NODE_W, y: dropAt.y - PORT_TOP_OFFSET }
            : { x: sourceSide === 'out' ? from.x + NODE_W + 72 : from.x - (NODE_W + 72), y: from.y };
          const taken = nodes.map((item) => ({ ...nodePosition(item), w: NODE_W, h: NODE_H }));
          const spot = freeSpot(preferred, { w: NODE_W, h: NODE_H }, taken, sourceSide === 'out' ? 1 : -1);
          node.inLane = false;
          node.x = Math.round(spot.x);
          node.y = Math.round(spot.y);
          nodes = [...nodes, node];
        }

        const input = findPort(nodes.find((item) => item.id === toId), toPort, 'in');
        const edges = input?.multi
          ? state.edges
          : state.edges.filter((item) => !(item.to === toId && item.toPort === toPort));
        const nextEdges = [...edges, edge];
        set({
          nodes,
          edges: nextEdges,
          openStages,
          selectedId: id,
          pendingEdge: null,
          collapsedStages: state.collapsedStages.filter((stage) => stage !== node.stage),
        });
        const targetNode = get().nodes.find((n) => n.id === toId);
        if (targetNode?.type === 'script-gen') {
          const parentIds = scriptParentIdsOf(toId, get().nodes, nextEdges);
          if (parentIds.length > 0) {
            const currentText = activeVariant(targetNode)?.text ?? '';
            const synced = syncScriptTagsWithParents(currentText, parentIds);
            if (synced !== currentText) get().setNodeScriptText(toId, synced);
          }
        }
        return id;
      },

      cancelEdge: () => set({ pendingEdge: null }),

      removeEdge: (id) => {
        const edge = get().edges.find((e) => e.id === id);
        const nextEdges = get().edges.filter((e) => e.id !== id);
        set({ edges: nextEdges });
        if (edge) {
          const targetNode = get().nodes.find((n) => n.id === edge.to);
          if (targetNode?.type === 'script-gen') {
            const current = activeVariant(targetNode);
            if (current && typeof current.text === 'string') {
              const parentIds = scriptParentIdsOf(edge.to, get().nodes, nextEdges);
              const synced = syncScriptTagsWithParents(current.text, parentIds);
              if (synced !== current.text) get().updateVariant(edge.to, current.id, { text: synced });
            }
          }
        }
      },

      select: (id) => set({ selectedId: id }),
      setInspectorTab: (inspectorTab) => set({ inspectorTab }),
      openInspectorTab: (id, inspectorTab) =>
        set((s) => ({
          selectedId: id,
          inspectorTab,
          nodes: s.nodes.some((n) => n.deckOpen) ? s.nodes.map((n) => (n.deckOpen ? { ...n, deckOpen: false } : n)) : s.nodes,
        })),
      setViewport: (viewport) => set({ viewport }),

      editorNodeId: null,
      openEditor: (nodeId) => set({ editorNodeId: nodeId }),
      closeEditor: () => set({ editorNodeId: null }),

      scenes: [],
      stripOpen: true,
      toggleStrip: () => set((s) => ({ stripOpen: !s.stripOpen })),

      addSceneFromNode: (nodeId) => {
        const node = get().nodes.find((n) => n.id === nodeId);
        const variant = node ? activeVariant(node) : undefined;
        if (!node || !variant?.image) return;
        const scene: SceneRef = {
          id: uuidv4(),
          nodeId,
          variantId: variant.id,
          label: `${node.title} v${variant.version ?? 1}`,
          duration: 3,
          transition: 'cut',
        };
        set((s) => ({ scenes: [...s.scenes, scene], stripOpen: true }));
      },

      removeScene: (sceneId) =>
        set((s) => ({ scenes: s.scenes.filter((sc) => sc.id !== sceneId) })),

      moveScene: (sceneId, dir) =>
        set((s) => {
          const idx = s.scenes.findIndex((sc) => sc.id === sceneId);
          const target = idx + dir;
          if (idx < 0 || target < 0 || target >= s.scenes.length) return s;
          const scenes = [...s.scenes];
          [scenes[idx], scenes[target]] = [scenes[target], scenes[idx]];
          return { scenes };
        }),

      reorderScene: (sceneId, toIndex) =>
        set((s) => {
          const from = s.scenes.findIndex((sc) => sc.id === sceneId);
          if (from < 0) return s;
          const clamped = Math.max(0, Math.min(s.scenes.length - 1, Math.floor(toIndex)));
          if (from === clamped) return s;
          const scenes = [...s.scenes];
          const [item] = scenes.splice(from, 1);
          scenes.splice(clamped, 0, item);
          return { scenes };
        }),

      updateScene: (sceneId, patch) =>
        set((s) => ({
          scenes: s.scenes.map((sc) => (sc.id === sceneId ? { ...sc, ...patch } : sc)),
        })),

      paramTemplates: [],

      saveTemplate: (nodeId, name) => {
        const node = get().nodes.find((n) => n.id === nodeId);
        if (!node || !name.trim()) return;
        const tpl: ParamTemplate = {
          name: name.trim(),
          nodeType: node.type,
          params: { ...node.params },
          createdAt: Date.now(),
        };
        set((s) => ({
          paramTemplates: [
            ...s.paramTemplates.filter((t) => !(t.nodeType === tpl.nodeType && t.name === tpl.name)),
            tpl,
          ],
        }));
      },

      applyTemplate: (nodeId, templateName) => {
        const node = get().nodes.find((n) => n.id === nodeId);
        const tpl = get().paramTemplates.find(
          (t) => t.nodeType === node?.type && t.name === templateName
        );
        if (!node || !tpl) return;
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === nodeId ? { ...n, params: { ...n.params, ...tpl.params } } : n
          ),
        }));
      },

      deleteTemplate: (nodeType, templateName) =>
        set((s) => ({
          paramTemplates: s.paramTemplates.filter(
            (t) => !(t.nodeType === nodeType && t.name === templateName)
          ),
        })),

      groups: () => {
        const { nodes, collapsedStages, openStages, draggingId } = get();
        const dragging = nodes.find((node) => node.id === draggingId);
        const sticky = dragging && dragging.inLane !== false ? dragging.stage : null;
        const resting = draggingId ? nodes.filter((node) => node.id !== draggingId) : nodes;
        return STAGE_ORDER.filter((stage) => (
          openStages.includes(stage) || stage === sticky || showStageLane(resting, stage)
        )).map((stage) => ({
          id: `group-${stage}`,
          stage,
          nodeIds: resting
            .filter((n) => n.stage === stage && n.inLane !== false)
            .sort((a, b) => a.slot - b.slot)
            .map((n) => n.id),
          collapsed: collapsedStages.includes(stage),
        }));
      },

      openStage: (stage) =>
        set((s) => (s.openStages.includes(stage) ? s : { openStages: [...s.openStages, stage] })),

      closeStage: (stage) =>
        set((s) => ({ openStages: s.openStages.filter((item) => item !== stage) })),

      toggleGroupCollapsed: (stage) =>
        set((s) => ({
          collapsedStages: s.collapsedStages.includes(stage)
            ? s.collapsedStages.filter((st) => st !== stage)
            : [...s.collapsedStages, stage],
        })),

      runNode: async (id, apiKey, pick) => {
        // W10 FIX safety (J-critic D3): one run per node at a time — a second click / Run pipeline while it runs
        // is ignored (it used to pay for the whole batch again). The outer call takes the guard and re-enters with
        // the GUARDED sentinel; the store's own batch loop passes real picks (sequential, unguarded).
        if (!pick) {
          if (ACTIVE_RUNS.has(id) || get().runningNodeIds.includes(id)) return;
          ACTIVE_RUNS.add(id);
          const startState = get();
          const startNode = startState.nodes.find((n) => n.id === id);
          const runKey = startNode ? nodeFingerprint(startNode, startState.nodes, startState.edges) : undefined;
          try {
            await get().runNode(id, apiKey, GUARDED);
          } finally {
            ACTIVE_RUNS.delete(id);
            // A clean run is stamped with what it read: Run pipeline skips it until params or inputs change.
            // (Generate stamps its own batch keys per saved item — lib/pipeline/runners/generate.ts.)
            const after = get().nodes.find((n) => n.id === id);
            if (runKey && after && after.type !== 'generate' && after.status === 'done' && !after.error && after.variants.length) {
              set((st) => ({ nodes: st.nodes.map((n) => (n.id !== id ? n : {
                ...n,
                variants: [{ ...n.variants[0], meta: { ...(n.variants[0].meta ?? {}), [RUN_KEY_META]: runKey } }, ...n.variants.slice(1)],
              })) }));
            }
          }
          return;
        }
        const fresh = pick === GUARDED;
        const state = get();
        const node = state.nodes.find((n) => n.id === id);
        if (!node) return;
        const def = PIPELINE_NODE_DEFS[node.type];
        if (!def) return;

        // W10: hand-authored nodes (Prompt, Sketch, Annotate) are never run — no version, no runner, no cost.
        if (def.execution === 'author') {
          if (node.status !== 'idle' || node.error) {
            set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? { ...n, status: 'idle', error: undefined, progress: undefined } : n)) }));
          }
          return;
        }

        // ── Batch: an upstream node set to send ALL its pictures → run once per picture ──
        // (W10: a runner registered with `ownsBatch` gets every input in ONE call and batches itself.)
        if (fresh && BATCHABLE_EXECUTIONS.has(def.execution) && !runnerOptions(node.type).ownsBatch) {
          const batchSrc = state.edges
            .filter((e) => e.to === id)
            .map((e) => state.nodes.find((n) => n.id === e.from))
            .find((n): n is PipelineNode => !!n && !!n.outputAll && n.variants.filter((v) => v.image).length > 1);
          if (batchSrc) {
            const shots = batchSrc.variants.filter((v) => v.image);
            const errors: string[] = [];
            clearExpandStop(id);
            for (let i = 0; i < shots.length; i++) {
              if (consumeExpandStop(id)) break;
              await get().runNode(id, apiKey, { [batchSrc.id]: shots[i].id });
              const after = get().nodes.find((n) => n.id === id);
              if (after?.status === 'error') errors.push(`${shots[i].label || `#${i + 1}`}: ${after.error ?? 'failed'}`);
            }
            if (errors.length) {
              set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? {
                ...n, status: errors.length === shots.length ? 'error' : 'done',
                error: `${shots.length - errors.length}/${shots.length} pictures done · ${errors.join(' · ')}`,
              } : n)) }));
            }
            return;
          }
        }

        const mark = (patch: Partial<PipelineNode>) =>
          set((s) => ({
            nodes: s.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
          }));

        // ── Registered runners (W7: NB3 nodes, Light Room, Camera Angle…) ──
        const runner = runnerFor(node.type);
        if (runner) {
          mark({ status: 'running', error: undefined, progress: 0 });
          set((s) => ({ runningNodeIds: [...s.runningNodeIds, id] }));
          clearExpandStop(id);
          let stopHit = false;
          try {
            const pictures: UpstreamPicture[] = [];
            const texts: Record<string, string> = {};
            const inputs: RunInput[] = [];
            for (const e of state.edges.filter((edge) => edge.to === id)) {
              const src = state.nodes.find((n) => n.id === e.from);
              if (!src) continue;
              const v = pickFrom(src, pick);
              const carriesAll = PIPELINE_NODE_DEFS[src.type]?.execution === 'import' || !!src.outputAll;
              inputs.push({
                edge: e,
                port: e.toPort,
                type: findPort(src, e.fromPort, 'out')?.type ?? e.type,
                source: src,
                variant: v,
                variants: carriesAll && !pick?.[src.id] ? src.variants : v ? [v] : [],
              });
              if (v?.text) texts[e.toPort] = (texts[e.toPort] ? `${texts[e.toPort]}\n` : '') + v.text;
              // W10: a node with several picture outputs (Sketch `composite`) sends the one this wire leaves from.
              const portSrc = portPicture(v, e.fromPort);
              const picture = await pictureForGenerator(v && portSrc !== v.image ? { ...v, image: portSrc, layers: undefined } : v);
              if (picture && v) {
                pictures.push({
                  src: picture, nodeId: src.id, variantId: v.id, port: e.toPort, title: src.title,
                  path: typeof v.meta?.path === 'string' ? v.meta.path : typeof v.meta?.outputPath === 'string' ? v.meta.outputPath : undefined,
                  width: typeof v.meta?.width === 'number' ? v.meta.width : undefined,
                  height: typeof v.meta?.height === 'number' ? v.meta.height : undefined,
                });
              }
            }
            // Import nodes send their whole batch (a folder) through allPictures.
            const allPictures: UpstreamPicture[] = [];
            for (const e of state.edges.filter((edge) => edge.to === id)) {
              const src = state.nodes.find((n) => n.id === e.from);
              if (!src || (PIPELINE_NODE_DEFS[src.type]?.execution !== 'import' && !src.outputAll)) continue;
              for (const v of src.variants) {
                if (!v.image) continue;
                allPictures.push({
                  src: v.image, nodeId: src.id, variantId: v.id, port: e.toPort, title: v.label || src.title,
                  path: typeof v.meta?.path === 'string' ? v.meta.path : undefined,
                  width: typeof v.meta?.width === 'number' ? v.meta.width : undefined,
                  height: typeof v.meta?.height === 'number' ? v.meta.height : undefined,
                });
              }
            }
            let warning: string | undefined;
            await runner({
              warn: (message) => { warning = warning ? `${warning} · ${message}` : message; },
              allPictures,
              inputs,
              graph: { nodes: get().nodes, edges: get().edges },
              node: get().nodes.find((n) => n.id === id) ?? node,
              apiKey,
              pictures,
              texts,
              addVersion: ({ from, ...v }) => {
                const added = get().addVariant(id, {
                  ...v,
                  meta: { ...(v.meta ?? {}), ...(from?.length ? { from } : {}) },
                });
                if (added.image) set({ lastCookedNodeId: id });
                return added;
              },
              progress: (p) => mark({ progress: Math.max(0, Math.min(1, p)) }),
              stopped: () => (stopHit ||= consumeExpandStop(id)),
            });
            mark({ status: 'done', progress: undefined, error: warning });
          } catch (err) {
            mark({ status: 'error', progress: undefined, error: err instanceof Error ? err.message : String(err) });
          } finally {
            set((s) => ({ runningNodeIds: s.runningNodeIds.filter((r) => r !== id) }));
          }
          return;
        }

        // W10 FIX safety (J-critic D9): an EMPTY legacy video/audio/script/3D import has nothing to send either —
        // no junk "Import Video spec · Trim in (s): 0" version (one with pasted text / a file keeps its spec).
        if (node.type === 'image-import' || node.type === 'moodboard-import' || node.type === 'import'
          || (isLegacyImportType(node.type) && legacyImportIsEmpty(node))) {
          // Pictures arrive by import, not by running: nothing to compute, and no duplicate version.
          if (node.status === 'done') mark({ status: 'idle', error: undefined });
          return;
        }

        if (def.execution === 'import' || def.execution === 'manual' || def.execution === 'compose' || def.execution === 'local') {
          // ── Sequence: assemble the Edit Decision List from the film strip ──
          if (node.type === 'sequence') {
            const scenes = get().scenes;
            const inEdges = state.edges.filter((e) => e.to === id);
            const audioIn = inEdges.some((e) => e.toPort === 'mix');
            if (scenes.length === 0) {
              mark({ status: 'error', error: 'Film strip is empty — add pictures via a node\'s Info tab → "Add to film".' });
              return;
            }
            let clock = 0;
            const rows = scenes.map((sc, i) => {
              const inTc = clock.toFixed(1);
              clock += sc.duration;
              return `${String(i + 1).padStart(3, '0')}  ${inTc.padStart(6)}s → ${clock.toFixed(1).padStart(6)}s  ${sc.label}  [${sc.transition} → next]${sc.note ? `  · ${sc.note}` : ''}`;
            });
            const edl = [
              `EDL — ${scenes.length} scenes · ${clock.toFixed(1)}s total · audio: ${audioIn ? 'mixed track attached' : 'none'}`,
              `pacing: ${node.params.pacingCurve ?? 'even'} · default transition: ${node.params.defaultTransition ?? 'cut'}`,
              '─'.repeat(56),
              ...rows,
            ].join('\n');
            get().addVariant(id, {
              label: `Cut · ${scenes.length} scenes · ${clock.toFixed(1)}s`,
              text: edl,
              paramsSnapshot: { ...node.params },
              meta: { edl: scenes.map((sc) => ({ nodeId: sc.nodeId, variantId: sc.variantId, duration: sc.duration, transition: sc.transition })) },
            });
            mark({ status: 'done', error: undefined });
            return;
          }

          // ── Audio mix: build the mix sheet from upstream stems ──
          if (node.type === 'audio-mix') {
            const inEdges = state.edges.filter((e) => e.to === id);
            const stems: Record<string, string[]> = { dialogue: [], music: [], sfx: [] };
            for (const e of inEdges) {
              const src = state.nodes.find((n) => n.id === e.from);
              const v = src ? pickFrom(src, pick) : undefined;
              if (v?.text && stems[e.toPort]) stems[e.toPort].push(`${src!.title}: ${v.text.split('\n')[0].slice(0, 80)}`);
            }
            const sheet = [
              `MIX SHEET — target ${node.params.loudnessTarget ?? '-14'} LUFS · limiter: ${node.params.limiter ? 'on' : 'off'}`,
              `dialogue ${node.params.dialogueLevel ?? 0} dB (${stems.dialogue.length} stem${stems.dialogue.length === 1 ? '' : 's'})`,
              ...stems.dialogue.map((s) => `  · ${s}`),
              `music ${node.params.musicLevel ?? -12} dB, auto-duck ${node.params.ducking ? `${node.params.duckAmount ?? -9} dB under dialogue` : 'off'} (${stems.music.length})`,
              ...stems.music.map((s) => `  · ${s}`),
              `sfx ${node.params.sfxLevel ?? -8} dB (${stems.sfx.length})`,
              ...stems.sfx.map((s) => `  · ${s}`),
            ].join('\n');
            get().addVariant(id, {
              label: 'Mix sheet',
              text: sheet,
              paramsSnapshot: { ...node.params },
            });
            mark({ status: 'done', error: undefined });
            return;
          }

          // W10: spec-only nodes (video processing is not built): say so, and refuse without an input.
          if (def.specOnly && !state.edges.some((e) => e.to === id)) {
            mark({ status: 'error', error: `${def.specOnly}. Wire an input first — this node only writes a plan.` });
            return;
          }
          // Non-model nodes: snapshot params as a "variant" so downstream can read them
          const summary = [
            ...(def.specOnly ? [`${def.specOnly}.`] : []),
            ...def.params
              .filter((p) => node.params[p.id] !== undefined && node.params[p.id] !== '')
              .map((p) => `${p.label}: ${Array.isArray(node.params[p.id]) ? (node.params[p.id] as unknown[]).join(', ') : String(node.params[p.id])}`),
          ].join('\n');
          const image = typeof node.params.file === 'string' ? (node.params.file as string) : undefined;
          // W10: no junk versions — re-running with unchanged params keeps the front version.
          const front = activeVariant(node);
          if (front && (front.text ?? '') === summary && front.image === image) {
            mark({ status: 'done', error: undefined });
            return;
          }
          get().addVariant(id, {
            label: `${def.title} ${def.specOnly ? 'plan' : 'spec'}`,
            text: summary,
            paramsSnapshot: { ...node.params },
            image,
          });
          mark({ status: 'done', error: undefined });
          return;
        }

        // ── Expand Image: outpaint local pictures (or the wired picture) to a new size ──
        if (def.execution === 'expand') {
          mark({ status: 'running', error: undefined, progress: 0 });
          set((s) => ({ runningNodeIds: [...s.runningNodeIds, id] }));
          clearExpandStop(id);
          try {
            // Wired pictures: an import node sends ALL its pictures (a folder → a batch), others their active result.
            const wired: { variant: NodeVariant; name: string }[] = [];
            let upstreamPrompt = '';
            for (const e of state.edges.filter((edge) => edge.to === id)) {
              const src = state.nodes.find((n) => n.id === e.from);
              if (!src) continue;
              const v = pickFrom(src, pick);
              if (e.toPort === 'prompt' && v?.text) upstreamPrompt += ` ${v.text}`;
              if (e.toPort === 'image' && wired.length === 0) {
                const all = PIPELINE_NODE_DEFS[src.type]?.execution === 'import'
                  ? src.variants.filter((item) => item.image)
                  : v ? [v] : [];
                for (const item of all) {
                  wired.push({ variant: item, name: (typeof item.meta?.name === 'string' ? item.meta.name : undefined) ?? src.title });
                }
              }
            }
            const params = expandParamsFrom(node.params, upstreamPrompt);
            const lines = parseSourceLines(node.params.sources);
            const jobs: { source: { path?: string; dataUrl?: string; name?: string }; label: string }[] = [];
            const problems: string[] = [];
            if (lines.length > 0) {
              const listed = await listExpandSources(lines, { recursive: node.params.recursive === true, nameTemplate: params.nameTemplate });
              for (const f of listed.files) jobs.push({ source: { path: f.path }, label: f.name });
              for (const e of listed.errors) problems.push(`${e.path}: ${e.error}`);
              if (listed.truncated) problems.push('Listing stopped at 500 pictures.');
            } else {
              for (const w of wired) {
                const dataUrl = await pictureForGenerator(w.variant);
                if (dataUrl) jobs.push({ source: { dataUrl, name: w.name }, label: w.name });
              }
            }
            if (jobs.length === 0) {
              throw new Error(problems[0] ?? 'Nothing to expand. Paste a picture or folder path in Source, or wire a picture into the Image input.');
            }
            const perPicture = Math.max(1, Math.min(4, Number(node.params.variantCount ?? 1)));
            const total = jobs.length * perPicture;
            const seedParam = Number(node.params.seed ?? -1);
            let done = 0;
            let saved = 0;
            outer: for (const job of jobs) {
              for (let i = 0; i < perPicture; i += 1) {
                if (consumeExpandStop(id)) { problems.push(`Stopped after ${done} of ${total}.`); break outer; }
                const seed = seedParam >= 0 ? seedParam + i : undefined;
                try {
                  const r = await runExpandOne({ ...params, source: job.source, seed, n: i + 1, apiKey });
                  get().addVariant(id, {
                    label: r.fileName,
                    image: r.thumb,
                    seed,
                    paramsSnapshot: { ...node.params },
                    meta: {
                      name: r.fileName, outputPath: r.outputPath, folder: r.folder, url: r.url,
                      source: r.source.path ?? job.label, width: r.canvas.w, height: r.canvas.h,
                      model: r.model, generated: r.generated,
                    },
                  });
                  saved += 1;
                  set({ lastCookedNodeId: id });
                } catch (err) {
                  const message = err instanceof Error ? err.message : String(err);
                  problems.push(`${job.label}: ${message}`);
                  // A bad key or an exhausted quota fails every picture the same way.
                  if (/api key|quota|rate limit|permission/i.test(message)) break outer;
                }
                done += 1;
                mark({ progress: done / total });
              }
            }
            if (saved === 0) mark({ status: 'error', error: problems.join('\n') || 'Nothing was expanded', progress: undefined });
            else mark({
              status: 'done',
              progress: undefined,
              error: problems.length ? `${saved} saved, ${problems.length} problem${problems.length > 1 ? 's' : ''}:\n${problems.join('\n')}` : undefined,
            });
          } catch (err) {
            mark({ status: 'error', error: err instanceof Error ? err.message : String(err), progress: undefined });
          } finally {
            clearExpandStop(id);
            set((s) => ({ runningNodeIds: s.runningNodeIds.filter((r) => r !== id) }));
          }
          return;
        }

        mark({ status: 'running', error: undefined });
        set((s) => ({ runningNodeIds: [...s.runningNodeIds, id] }));

        try {
          // Gather upstream context
          const inEdges = state.edges.filter((e) => e.to === id);
          const upstreamText: Record<string, string> = {};
          const upstreamImages: string[] = [];
          const maskDirectives: string[] = [];
          const lineage: { nodeId: string; variantId: string; port: string }[] = [];
          const pictureRefs: { title: string; portLabel?: string; sourceType?: string }[] = [];
          for (const e of inEdges) {
            const src = state.nodes.find((n) => n.id === e.from);
            if (!src) continue;
            const v = pickFrom(src, pick);
            const resolvedText = src.type === 'script-gen'
              ? resolveExpandedScriptText(src, state.nodes)
              : (v?.text ?? '');
            if (resolvedText) {
              upstreamText[e.toPort] = (upstreamText[e.toPort] ? upstreamText[e.toPort] + '\n' : '') + resolvedText;
            }
            const picture = await pictureForGenerator(v);
            if (picture) {
              upstreamImages.push(picture);
              pictureRefs.push({
                title: v?.label && v.label !== src.title ? `${src.title} — ${v.label}` : src.title,
                portLabel: findPort(node, e.toPort, 'in')?.label,
                sourceType: src.type,
              });
            }
            if (v) lineage.push({ nodeId: src.id, variantId: v.id, port: e.toPort });
            // Drawings, notes, and masks on the upstream picture travel with it.
            const directives = layerDirectives(v);
            if (directives) maskDirectives.push(directives);
          }

          let prompt: string;
          if (node.type === 'script-gen') {
            const parentIds = scriptParentIdsOf(id, state.nodes, state.edges);
            const currentRawText = syncScriptTagsWithParents(activeVariant(node)?.text ?? '', parentIds);
            const linkedParents = parentIds.map((pid) => {
              const p = state.nodes.find((n) => n.id === pid);
              return {
                title: p?.title ?? 'Script',
                text: p ? resolveExpandedScriptText(p, state.nodes) : '',
              };
            });
            const expandedCurrentText = expandScriptReferences(currentRawText, (refId) => {
              const src = state.nodes.find((n) => n.id === refId);
              if (!src) return undefined;
              return { title: src.title, text: resolveExpandedScriptText(src, state.nodes) };
            });
            prompt = buildScriptGenerationPrompt({
              params: node.params,
              currentRawText,
              expandedCurrentText,
              upstreamLogline: upstreamText.logline,
              linkedParents,
            });
          } else {
            prompt = buildPrompt(def, node.params, upstreamText);
          }
          if (def.execution === 'banana-image' && pictureRefs.length > 0) {
            // Same order and cap as `images` below, so "1)" names the first attached picture.
            const line = describeReferencePictures(pictureRefs.slice(0, 6));
            if (line) prompt = `${line} ${prompt}`.trim();
          }
          if ((def.execution === 'banana-image-edit' || def.execution === 'banana-image') && maskDirectives.length > 0) {
            prompt = `${prompt} The source picture includes these layer notes: ${maskDirectives.join(' ')}`.trim();
          }
          const count = Math.max(1, Math.min(6, Number(node.params.variantCount ?? 1)));
          const kind: BananaRequest['kind'] =
            def.execution === 'banana-text' ? 'text'
            : def.execution === 'banana-image-edit' ? 'image-edit'
            : 'image';
          const requestedModel = typeof node.params.model === 'string' && node.params.model.trim()
            ? node.params.model.trim()
            : undefined;

          for (let i = 0; i < count; i++) {
            const seedParam = Number(node.params.seed ?? -1);
            const seed = seedParam >= 0 ? seedParam + i : Math.floor(Math.random() * 1e9);
            const result = await callBanana({
              kind,
              prompt,
              model: requestedModel,
              images: kind === 'image-edit' ? upstreamImages : upstreamImages.slice(0, 6),
              aspectRatio: normalizeAspectRatio(node.params.aspectRatio),
              imageSize: kind !== 'text' && typeof node.params.imageSize === 'string' ? node.params.imageSize : undefined,
              temperature: typeof node.params.temperature === 'number' ? node.params.temperature : undefined,
              apiKey,
            });
            get().addVariant(id, {
              label: `v${node.variants.length + i + 1}`,
              text: result.text,
              image: result.dataUrl,
              seed,
              paramsSnapshot: { ...node.params, __prompt: prompt },
              // W7 lineage (P-graph-2): which upstream versions made this one — survives wire deletion.
              meta: { model: result.model, ...(result.imageSize ? { imageSize: result.imageSize } : {}), ...(lineage.length ? { from: lineage } : {}) },
            });
            if (result.dataUrl) set({ lastCookedNodeId: id });
          }
          mark({ status: 'done' });
        } catch (err) {
          mark({ status: 'error', error: err instanceof Error ? err.message : String(err) });
        } finally {
          set((s) => ({ runningNodeIds: s.runningNodeIds.filter((r) => r !== id) }));
        }
      },

      runAll: async (apiKey, opts = {}) => {
        // W10 FIX safety: never while anything runs (a panel Run all + Run pipeline paid twice — J-critic D3).
        if (get().isRunning || get().runningNodeIds.length > 0 || ACTIVE_RUNS.size > 0) return { status: 'busy' };
        const project = useUserStore.getState().currentProject?.name;
        const stageOrder = (n: PipelineNode) => STAGES[n.stage]?.order ?? 0;
        // Price the WHOLE run first (J-critic D2): every paid node's plan, batch-multiplied; done + unchanged skipped.
        const quote = quoteRun(get().nodes, get().edges, { project, hasKey: !!apiKey, stageOrder });
        if (quote.needsConfirm && !approvalCovers(opts.approvedUsd, quote.usd)) return { status: 'needs-confirm', quote };
        set({ isRunning: true });
        try {
          // Topological layers (ties: stage order, slot); each layer's independent nodes run concurrently.
          for (const layer of quote.order) {
            if (!get().isRunning) break;
            const todo = layer.filter((id) => quote.nodes[id]?.action === 'run');
            await Promise.all(todo.map(async (id) => {
              const q = quote.nodes[id];
              const now = get();
              const node = now.nodes.find((n) => n.id === id);
              if (!node) return;
              if (node.type === 'generate') {
                // Re-check now that upstream ran: an unchanged, complete batch is not paid again.
                const plan = generatePlan(node, runInputsFromGraph(id, now.nodes, now.edges), { project, hasKey: !!apiKey, graph: { nodes: now.nodes, edges: now.edges } });
                if (pendingRun(node, plan, 'all').upToDate) return;
                // The quoted price is the approval: the runner refuses a batch that grew past it.
                approveGenerateRun(id, 'all', q.usd);
              } else if (q.paid && isUpToDate(node, now.nodes, now.edges)) {
                return;
              }
              await get().runNode(id, apiKey);
            }));
          }
          return { status: 'ran', quote };
        } finally {
          set({ isRunning: false });
        }
      },

      stopRun: () => set({ isRunning: false }),

      clearRetiredModelErrors: () => {
        const nodes = get().nodes.map(normalizeLoadedNode);
        if (nodes.some((node, index) => node !== get().nodes[index])) set({ nodes });
      },

      undo: () => {
        const current = undoEntryOf(get());
        if (undoGroup) {
          const baseline = undoGroup.baseline;
          const label = describeEdit(baseline, get());
          clearTimeout(undoGroup.timer);
          undoGroup = null;
          redoStack.push({ entry: current, label });
          applyUndo(baseline);
          return;
        }
        const entry = undoStack.pop();
        if (!entry) return;
        const label = undoLabels.pop() ?? 'Edited the pipeline';
        redoStack.push({ entry: current, label });
        noteReturned();
        applyUndo(entry);
      },

      redo: () => {
        const next = redoStack.pop();
        if (!next) return;
        if (undoGroup) commitUndoGroup();
        undoStack.push(undoEntryOf(get()));
        undoLabels.push(next.label);
        if (undoStack.length > UNDO_LIMIT) { undoStack.shift(); undoLabels.shift(); }
        useLogStore.getState().log('workshop_edit', `Redid: ${next.label}`, undefined, true);
        applyUndo(next.entry);
      },

      seedStarterFlow: (options) => {
        if (get().nodes.length > 0 && !options?.beside) return;
        const add = (type: string) => get().addNode(type);
        const mood = add('moodboard-gen');
        const dna = add('style-dna');
        const log = add('logline-gen');
        const script = add('script-gen');
        const pcraft = add('prompt-craft');
        const sketch = add('sketch-gen');
        const breakdown = add('script-breakdown');
        const char = add('character-profile');
        const sheet = add('character-sheet-gen');
        const loc = add('location-profile');
        const shots = add('shotlist-gen');
        const board = add('storyboard-frame');
        const key = add('keyframe-gen');
        const edit = add('image-edit');
        const anim = add('image-to-video');
        const tts = add('dialogue-tts');
        const music = add('music-gen');
        const mix = add('audio-mix');
        const seq = add('sequence');
        const subs = add('subtitle-gen');
        const fmt = add('format-profile');
        const link = (a: ReturnType<typeof add>, ap: string, b: ReturnType<typeof add>, bp: string, t: string) => {
          if (!a || !b) return;
          set((s) => ({
            edges: [...s.edges, { id: uuidv4(), from: a.id, fromPort: ap, to: b.id, toPort: bp, type: t as PipelineEdge['type'] }],
          }));
        };
        link(mood, 'images', dna, 'refs', 'image-set');
        link(log, 'logline', script, 'logline', 'text');
        link(script, 'script', breakdown, 'script', 'script');
        link(script, 'script', char, 'script', 'script');
        link(char, 'character', sheet, 'character', 'character');
        link(dna, 'style', sheet, 'style', 'style');
        link(script, 'script', shots, 'script', 'script');
        link(shots, 'shotlist', board, 'shotlist', 'shotlist');
        link(char, 'character', board, 'characters', 'character');
        link(loc, 'location', board, 'location', 'location');
        link(dna, 'style', board, 'style', 'style');
        // Prompt Lab path: moodboard + script → crafted prompts
        link(mood, 'images', pcraft, 'moodboard', 'image-set');
        link(script, 'script', pcraft, 'script', 'script');
        // Sketch-guided path: prompts → rough sketch → key visual
        link(pcraft, 'prompts', sketch, 'prompt', 'text');
        link(dna, 'style', sketch, 'style', 'style');
        link(sketch, 'sketch', key, 'sketch', 'image');
        // Alternative direct path: prompts → key visual (skip sketch)
        link(pcraft, 'prompts', key, 'prompt', 'text');
        link(board, 'frame', key, 'board', 'image');
        link(dna, 'style', key, 'style', 'style');
        link(key, 'image', edit, 'image', 'image');
        link(edit, 'image', anim, 'image', 'image');
        link(script, 'script', tts, 'script', 'script');
        link(char, 'character', tts, 'character', 'character');
        link(tts, 'audio', mix, 'dialogue', 'audio');
        link(music, 'audio', mix, 'music', 'audio');
        link(anim, 'video', seq, 'clips', 'video');
        link(mix, 'mix', seq, 'mix', 'audio');
        link(shots, 'shotlist', seq, 'shotlist', 'shotlist');
        link(script, 'script', subs, 'script', 'script');
        link(seq, 'timeline', fmt, 'timeline', 'timeline');
        set({ selectedId: null });
      },

      applyBlueprint: (blueprint, mode, focus) => {
        const compiled = compileBlueprint(blueprint);
        if (compiled.nodes.length === 0) return compiled.warnings;
        const state = get();
        const zoom = state.viewport.zoom || 1;
        const viewW = focus?.viewW ?? 1280;
        const viewH = focus?.viewH ?? 800;
        const center = focus
          ? { x: focus.x, y: focus.y }
          : {
              x: (viewW / 2 - state.viewport.x) / zoom,
              y: (viewH / 2 - state.viewport.y) / zoom,
            };
        const obstacles = mode === 'replace'
          ? []
          : state.nodes.map((node) => {
              const at = nodePosition(node);
              return { x: at.x - 16, y: at.y - 16, w: NODE_W + 32, h: NODE_H + 32 };
            });
        const view = {
          x: -state.viewport.x / zoom,
          y: -state.viewport.y / zoom,
          w: viewW / zoom,
          h: viewH / zoom,
        };
        // W10: a blueprint that carries its group chain (custom workflow) keeps its plates, nesting and layout;
        // the whole thing moves together into free space.
        if (blueprint.groups?.length && compiled.sourceIds) {
          const grouped = applyBlueprintGroups({
            blueprint, nodes: compiled.nodes, sourceIds: compiled.sourceIds, newId: uuidv4, sizeOf: (node) => nodeSize(node),
          });
          const b = grouped.bounds;
          const at = findClusterOrigin(center, b.w, b.h, obstacles, view);
          const placedNodes = shiftInserted(grouped.nodes, at.x - b.x, at.y - b.y);
          const inView = at.x >= view.x + 8 && at.y >= view.y + 8 && at.x + b.w <= view.x + view.w - 8 && at.y + b.h <= view.y + view.h - 8;
          const nextViewport = inView
            ? state.viewport
            : { ...state.viewport, x: viewW / 2 - (at.x + b.w / 2) * zoom, y: viewH / 2 - (at.y + b.h / 2) * zoom };
          set({
            nodes: mode === 'replace' ? placedNodes : [...state.nodes, ...placedNodes],
            edges: mode === 'replace' ? compiled.edges : [...state.edges, ...compiled.edges],
            selectedId: placedNodes[0]?.id ?? (mode === 'replace' ? null : state.selectedId),
            pendingEdge: null,
            ...(mode === 'replace' ? { lastCookedNodeId: null } : {}),
            viewport: nextViewport,
          });
          return compiled.warnings;
        }
        const packed = packCluster(
          compiled.nodes.map((node) => node.id),
          compiled.edges,
        );
        const origin = findClusterOrigin(center, packed.width, packed.height, obstacles, view);
        const clusterId = uuidv4();
        const clusterFrame = { x: origin.x, y: origin.y, w: packed.width, h: packed.height };
        const placed = compiled.nodes.map((node) => {
          const at = packed.positions.get(node.id) ?? { x: CLUSTER_PAD_X, y: CLUSTER_PAD_TOP };
          return {
            ...node,
            inLane: false as const,
            x: origin.x + at.x,
            y: origin.y + at.y,
            clusterId,
            clusterTitle: blueprint.name,
            clusterIcon: workflowIcon(blueprint.id, blueprint.name),
            clusterFrame,
          };
        });
        const frameRight = origin.x + packed.width;
        const frameBottom = origin.y + packed.height;
        const inside = origin.x >= view.x + 8
          && origin.y >= view.y + 8
          && frameRight <= view.x + view.w - 8
          && frameBottom <= view.y + view.h - 8;
        const viewport = inside
          ? state.viewport
          : {
              ...state.viewport,
              x: viewW / 2 - (origin.x + packed.width / 2) * zoom,
              y: viewH / 2 - (origin.y + packed.height / 2) * zoom,
            };
        if (mode === 'replace') {
          set({
            nodes: placed,
            edges: compiled.edges,
            selectedId: placed[0]?.id ?? null,
            pendingEdge: null,
            lastCookedNodeId: null,
            viewport,
          });
          return compiled.warnings;
        }
        set({
          nodes: [...state.nodes, ...placed],
          edges: [...state.edges, ...compiled.edges],
          selectedId: placed[0]?.id ?? state.selectedId,
          pendingEdge: null,
          viewport,
        });
        return compiled.warnings;
      },

      resizeCluster: (clusterId, frame) => {
        const state = get();
        const members = state.nodes.filter((node) => node.clusterId === clusterId);
        const hasSubgroups = state.nodes.some((node) => node.clusterParents?.some((g) => g.id === clusterId));
        const arranged = groupInfo(state.nodes, clusterId)?.layout;
        if (hasSubgroups || members.length === 0 || (arranged && arranged !== 'free')) {
          // Nested or arranged plates: the border moves, the cards stay (no repack over subgroups).
          const nodes = patchGroup(state.nodes, clusterId, (g) => ({ ...g, frame }));
          if (nodes !== state.nodes) set({ nodes });
          return;
        }
        const ids = members.map((node) => node.id);
        const idSet = new Set(ids);
        const sizeOf = (memberId: string) => {
          const member = members.find((node) => node.id === memberId);
          return member ? nodeSize(member) : { w: NODE_W, h: NODE_H };
        };
        const placed = placeCluster(
          ids,
          state.edges.filter((edge) => idSet.has(edge.from) && idSet.has(edge.to)),
          frame,
          sizeOf,
        );
        set({
          nodes: state.nodes.map((node) => {
            const at = placed.get(node.id);
            if (!at) return node;
            return { ...node, x: at.x, y: at.y, clusterFrame: frame };
          }),
        });
      },

      toggleClusterCollapsed: (clusterId) => {
        const info = groupInfo(get().nodes, clusterId);
        if (!info) return;
        set({ nodes: setGroupCollapsed(get().nodes, clusterId, !info.collapsed) });
      },

      groupNodes: (ids, title) => {
        const state = get();
        const clusterId = uuidv4();
        const picked = state.nodes.filter((node) => ids.includes(node.id));
        const allFree = picked.length > 0 && picked.every((node) => node.inLane === false && node.x !== undefined && node.y !== undefined);
        if (allFree) {
          // Free cards (the usual case): nest inside the group they share → a subgroup, never a
          // plate on top of another plate. A parent laid out in row/column/grid re-arranges.
          let nested = nestIntoGroup(state.nodes, ids, { id: clusterId, title: title?.trim() || nextGroupTitle(state.nodes), icon: GROUP_ICON });
          if (nested === state.nodes) return null;
          const parent = nested.find((node) => node.clusterId === clusterId)?.clusterParents?.slice(-1)[0];
          if (parent?.layout && parent.layout !== 'free') nested = layoutGroup(nested, parent.id, parent.layout);
          set({ nodes: nested, selectedId: null });
          return clusterId;
        }
        const nodes = groupIntoPlate(state.nodes, ids, {
          clusterId,
          title: title?.trim() || nextGroupTitle(state.nodes),
          edges: state.edges,
          compact: (list) => compactInLane(list),
        });
        if (nodes === state.nodes) return null;
        set({ nodes, selectedId: null });
        return clusterId;
      },

      ungroupCluster: (clusterId) => {
        const nodes = dissolveGroup(get().nodes, clusterId);
        if (nodes !== get().nodes) set({ nodes });
      },

      removeFromGroup: (ids) => {
        const nodes = leaveInnermost(get().nodes, ids);
        if (nodes !== get().nodes) set({ nodes });
      },

      renameCluster: (clusterId, title) => {
        const clean = title.trim();
        if (!clean) return;
        const nodes = patchGroup(get().nodes, clusterId, (g) => (g.title === clean ? g : { ...g, title: clean }));
        if (nodes !== get().nodes) set({ nodes });
      },

      moveGroup: (clusterId, dx, dy) => {
        const nodes = moveGroupNodes(get().nodes, clusterId, dx, dy);
        if (nodes !== get().nodes) set({ nodes });
      },

      setGroupPortsOpen: (clusterId, open) => {
        const nodes = patchGroup(get().nodes, clusterId, (g) => (!!g.portsOpen === open ? g : { ...g, portsOpen: open }));
        if (nodes !== get().nodes) set({ nodes });
      },

      setGroupLayout: (clusterId, layout) => {
        const nodes = layoutGroup(get().nodes, clusterId, layout);
        if (nodes !== get().nodes) set({ nodes });
      },

      clearAll: () =>
        set({ nodes: [], edges: [], selectedId: null, pendingEdge: null, isRunning: false, runningNodeIds: [], collapsedStages: [], openStages: [], lastCookedNodeId: null }),
    })
);

// Dirty-check: zustand only creates new array/object references for a field
// when it actually changes, so comparing references (not deep-equality) is a
// cheap, reliable way to know whether anything persisted-relevant moved —
// avoids blindly re-serializing base64-heavy variant images on a timer
// regardless of whether the user did anything (the prior behavior).
usePipelineStore.subscribe((state, prev) => {
  if (
    state.nodes !== prev.nodes ||
    state.edges !== prev.edges ||
    state.viewport !== prev.viewport ||
    state.collapsedStages !== prev.collapsedStages ||
    state.openStages !== prev.openStages ||
    state.scenes !== prev.scenes ||
    state.paramTemplates !== prev.paramTemplates ||
    state.lastCookedNodeId !== prev.lastCookedNodeId
  ) {
    schedulePipelinePersist();
  }
});

usePipelineStore.subscribe((state, prev) => {
  if (restoringUndo) return;
  if (state.currentProjectId !== prev.currentProjectId || state.isLoadingProject) {
    resetUndo();
    return;
  }
  if (prev.isLoadingProject) return;
  if (graphEdited(prev, state)) rememberUndo(prev);
});
