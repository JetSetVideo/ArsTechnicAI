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
import { cardCount, describeGroupEdit, lastFitRecord } from '@/lib/pipeline/groupHeader';
import {
  PIPELINE_NODE_DEFS, STAGES, STAGE_ORDER, defaultParams, buildPrompt, portsCompatible,
  describeReferencePictures, migrateLegacyParams,
} from '@/lib/pipeline/catalog';
import { applyGroup, applyUngroup, createLayer, compositeVariant, layerDirectives, pictureForGenerator, transformImage, type ImageTransformOptions } from '@/lib/pipeline/layers';
import { useLogStore } from '@/stores/logStore';
import { freeSpot } from '@/lib/pipeline/placement';
import { clearExpandStop, consumeExpandStop, expandParamsFrom, listExpandSources, parseSourceLines, requestExpandStop, runExpandOne } from '@/lib/expand/client';
import { newGenerateModel, newResizeModel } from '@/lib/ai/keyModels';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import { callNb3, type Nb3Request } from '@/lib/nb3/client';
import { runnerFor, runnerOptions, type RunInput, type UpstreamPicture } from '@/lib/pipeline/runners';
import { consistentPromptGraph, installPromptGraphSync } from '@/lib/pipeline/promptTagsSync';
import { wireText } from '@/lib/pipeline/promptVars';
import { droppedLinksMessage, findPort, paramsToFit, portDrivingParams, portPicture, reconcileNodeEdges } from '@/lib/pipeline/nodePorts';
import { useToastStore } from '@/stores/toastStore';
import { applyBlueprintGroups, shiftInserted } from '@/lib/pipeline/insertGroups';
import { normalizeAspectRatio } from '@/lib/pipeline/bananaModels';
import '@/lib/pipeline/runners/index';
import { approveLightMatrix, LIGHT_ROOM_VARIANT_CAP } from '@/lib/pipeline/runners/lightRoom';
import { approveDialogueRun, DIALOGUE_TYPE } from '@/lib/pipeline/runners/dialogueTts';
import { NB3_KIND_LABEL } from '@/lib/nb3/ops';
import type { Nb3Result } from '@/lib/nb3/server';
// W10 FIX safety: one quote for Run pipeline, re-entrancy guard, up-to-date skip (lib/pipeline/runQuote.ts).
import { acquireRunLock, announceSaved, carryOwnNewVersions, onDraftSaved, otherTabRun, RUNNING_ELSEWHERE, setAdopting, withRevPrefix } from '@/lib/pipeline/tabLock';
import { approvalCovers, DNA_FREE_META, DNA_KEY_META, DNA_REFS_META, dnaFreeFingerprint, isAiWritingPrompt, isPaidNode, isUpToDate, lightMatrixFromGraph, nodeFingerprint, nodeRunEstimate, projectLimit, quoteRun, ranUnchanged, RAN_KEY_META, RUN_KEY_META, wiredStyleRefsStamp, wiredStyleStamp, type RunQuote } from '@/lib/pipeline/runQuote';
import { cardEditLabel, distinctCardTitle, modelBlocked, modelFailureOf, noteModelFailure } from '@/lib/pipeline/runState';
import { approveGenerateRun, madeKeys, MADE_PARAM, pendingRun, withMade, type RunScope } from '@/lib/pipeline/runners/generate';
import { keepsMadeLedger, madeOfVersion } from '@/lib/pipeline/madeLedger';
import { reconcileHonestOutputs } from '@/lib/pipeline/nodes/honestOutputs';
import { generatePlan, runInputsFromGraph } from '@/lib/pipeline/generatePlan';
import { cardName, displayTitle, isLegacyImportType } from '@/lib/pipeline/nodeDisplay';
import { loopRefusal, wouldCloseLoop } from '@/lib/pipeline/wireGesture';
import { useUserStore } from '@/stores/userStore';
// R13 lane CORE: Film node (lib/film/**, docs/r13-film/CONTRACT.md).
import { migrateFilm, mediaOutputOf } from '@/lib/film/migrate';
import { consistentFilmNodes, resolveEntries } from '@/lib/film/entries';
import { filmLayoutOf } from '@/lib/film/layout';
import { moveEntry, removeEntry } from '@/lib/film/timing';
import { FILM_MEDIA_PORT, FILM_TYPE, filmDocOf, newEntryId, withFilmDoc, type FilmDoc, type FilmLayout, type FilmSource } from '@/lib/film/model';
import { projectFilmSeed, seedFilmDoc, type FilmSeed } from '@/lib/film/format';
import { clipsLabel } from '@/lib/film/header';
import { useProjectsStore } from '@/stores/projectsStore';
import { installFilmSync } from '@/lib/pipeline/filmSync';
// R14 lane CORE — Character Bible (docs/r14-assets/CONTRACT.md §3)
import { BIBLE_NODE_TYPE, STYLE_DNA_TYPE, addRefs, addVoices, approveHero, bibleOf, negativeText, styleFromNode, withBible, type CharacterBible, type NewRef, type NewVoice } from '@/lib/bible';
import { installBibleSync } from '@/lib/pipeline/bibleSync';
import { installCharacterNames } from '@/components/workshop/cast/characterNames';
import { autoRatioOnWire } from '@/components/workshop/nodePanels/resizeFaceModel';
import { withCharacterVersion } from '@/lib/pipeline/characterRefs';
import { CUT_VARIANT_CAP } from '@/lib/cut/types';
import { carriedVariants, withDroppedPieces } from '@/lib/cut/pieceList';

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
  /**
   * R16 PERF (integrate): `withNode` maps the card in the SAME write (a Prompt edit updates its working version with
   * its params: one store write per keystroke instead of two, so every Generate card's plan is rebuilt once).
   */
  retypeNode: (id: string, patch?: Record<string, unknown>, withNode?: (node: PipelineNode) => PipelineNode) => number;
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

  /** Legacy film-strip scenes: read from old drafts and migrated into ONE Film node on load (lib/film/migrate.ts). */
  scenes: SceneRef[];

  // R13 Film node (docs/r13-film/CONTRACT.md §3) — each call is ONE undo step with its own history label.
  /** Apply a pure lib/film op to a Film's doc. Same doc back = no write, no undo step (returns false). */
  filmEdit: (filmId: string, label: string, fn: (doc: FilmDoc, layout: FilmLayout) => FilmDoc) => boolean;
  /**
   * Add cards (wired into `media`) and/or groups (group links) to a Film. Target (SPEC D10): `opts.filmId` > the
   * selected Film > the last Film used > the only Film > a NEW Film beside the sources. `index` inserts the new
   * blocks there (band drop). Cards without a picture/video output are skipped (toast). Returns the Film id + how
   * many entries were added, or null when nothing could be added.
   */
  addToFilm: (sources: FilmSource[], opts?: { filmId?: string; index?: number }) => { filmId: string; added: number } | null;
  addGroupToFilm: (groupId: string, opts?: { filmId?: string; index?: number }) => { filmId: string; added: number } | null;
  /** Remove a block; a card entry also loses its wire (when no other block of that card remains). */
  removeFilmEntry: (filmId: string, entryId: string) => void;
  /** R13 FIX DF5: an export's video version on its Film — ONE step "Exported <Film title> to <file name>". */
  addFilmExport: (filmId: string, variant: Omit<NodeVariant, 'id' | 'createdAt'>) => NodeVariant | null;

  // ── R14 Character Bible (docs/r14-assets/CONTRACT.md §3) — each call = ONE undo step with its label ──
  /** Edit a Character's bible (legacy cards are converted on this first edit); false + no step when `fn` returns the same bible. */
  bibleEdit: (nodeId: string, label: string, fn: (bible: CharacterBible) => CharacterBible) => boolean;
  /** Add reference pictures (unique URLs). Returns how many were added. Label "Added N picture(s) to <name>" unless given. */
  addRefsToBible: (nodeId: string, refs: NewRef[], label?: string) => number;
  /** Add voice samples (≤ 5). Returns { added, refused } (names over the cap). Label "Added N voice sample(s) to <name>". */
  addVoiceToBible: (nodeId: string, samples: NewVoice[], label?: string) => { added: number; refused: string[] };
  /** Approve a reference as THE hero master (boards made from another hero turn stale). "Approved hero master of <name>". */
  approveHeroMaster: (nodeId: string, refId: string) => boolean;
  /** R14 FIX STUDIO (STW-12): name the history step of the graph as it is NOW (multi-card inserts made outside the store). */
  labelLastEdit: (label: string) => void;
  /** R17 GX-4: fold / unfold a card to its header (one undo step, labelled). */
  toggleCardFold: (id: string) => void;
  /**
   * R17 integrate (FRAME open item): run `write` INSIDE the card's latest Generate batch step — no step of its own — when
   * that batch step is the newest history entry (nothing edited since, no open edit group). One ⌘Z then undoes the run
   * AND the write (the first-picture auto-fit). Returns false WITHOUT calling `write` otherwise (caller writes normally).
   */
  joinRunStep: (nodeId: string, write: () => void) => boolean;
  /**
   * R15.2 FIX F1: a LOAD conversion (not an edit), e.g. a legacy data-URL picture moved to the library. `fn` is applied to
   * the graph now AND to every undo / redo snapshot (so Undo never brings the old data back); no history step, no log line;
   * autosave persists it. `fn` must return the SAME array when it has nothing to change. False = nothing changed now.
   */
  convertLoaded: (fn: (nodes: PipelineNode[], edges: PipelineEdge[]) => PipelineNode[]) => boolean;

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
  runAll: (apiKey: string, opts?: { approvedUsd?: number; only?: readonly string[]; again?: boolean; first?: boolean }) => Promise<RunAllOutcome>;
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
  // R14: a Light Room matrix keeps every relight of one Relight (MATRIX_MAX_RUNS in runners/lightRoom.ts).
  // R19 P6: a Cut card keeps every piece of its latest run (CUT_VARIANT_CAP = 256, lib/cut/types.ts); older runs drop first.
  if (node.type === 'cut') return CUT_VARIANT_CAP;
  return PIPELINE_NODE_DEFS[node.type]?.execution === 'import' ? IMPORT_VARIANT_CAP : node.type === 'light-room' ? LIGHT_ROOM_VARIANT_CAP : 24;
}

function activeVariant(node: PipelineNode): NodeVariant | undefined {
  return node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
}

/** The upstream version a run reads: the batch pick when there is one, else the front version. */
function pickFrom(node: PipelineNode, pick?: Record<string, string>): NodeVariant | undefined {
  const id = pick?.[node.id];
  // R19 FIX integrate (P-CUT-1): a batch pick may name a Cut piece kept in the card's piece list.
  return (id && (node.variants.find((v) => v.id === id) ?? carriedVariants(node).find((v) => v.id === id))) || activeVariant(node);
}

/** Executions that make one new version from one input picture — these run once per picture in a batch. */
const BATCHABLE_EXECUTIONS = new Set(['banana-image', 'banana-image-edit', 'nb3']);

/** W10 FIX safety: what runAll did. */
export type RunAllOutcome =
  | { status: 'busy' }
  | { status: 'needs-confirm'; quote: RunQuote }
  | { status: 'ran'; quote: RunQuote; /** R15 FIX BRK-01: cards not run because their price grew past the approval. */ priceGrew?: string[] };

/** Node ids whose runNode call is in flight (covers the batch loop, which does not mark runningNodeIds). */
const ACTIVE_RUNS = new Set<string>();

/**
 * R15 FIX (BRK-01): what Run pipeline approved for each paid card it is running (its quoted share). runNode re-prices
 * the card right before it is sent — at the start and again right before a runner gets the card — and refuses when
 * the card now costs more than its share (+5 %, approvalCovers): params changed mid-run (6 sheets instead of 1),
 * more upstream pictures… Generate has its own batch approval (approveGenerateRun).
 */
const RUN_APPROVALS = new Map<string, number>();
export const PRICE_GREW = 'Not run: the price grew';
function priceGrewRefusal(id: string, nodes: PipelineNode[], edges: PipelineEdge[]): string | null {
  const approved = RUN_APPROVALS.get(id);
  const node = nodes.find((n) => n.id === id);
  if (approved === undefined || !node || node.type === 'generate') return null;
  const now = nodeRunEstimate(node, nodes, edges).usd;
  if (approvalCovers(approved, now)) return null;
  return `${PRICE_GREW} from ≈ $${approved.toFixed(2)} to ≈ $${now.toFixed(2)} after you confirmed — nothing was sent. Run it again to see and approve the new price.`;
}

/**
 * R19 SPEND (P1, audit fix 2 — store backstop): an OUTER runNode on a paid card (not Generate: its runner keeps its
 * own approval) that Run pipeline / Run this card did not approve (no RUN_APPROVALS entry) is refused when it would
 * re-pay a card that is done and unchanged, or cost more than the project limit. Any future button that calls
 * runNode directly therefore cannot spend silently twice or above the limit. Nothing is sent, the card is untouched.
 */
export const SPEND_REFUSED = 'Not run from here';
const SPEND_REFUSALS = new Map<string, string>();
/**
 * R19 SPEND — the approved path for code that calls runNode directly (tests, real-runner harnesses): approve `id` for
 * `usd` (default: its current estimate) while `run` executes, exactly as runAll does for a quoted card. The backstop and
 * the price-grew guard then treat it as a toolbar-approved run.
 *   await withRunApproval(id, () => usePipelineStore.getState().runNode(id, 'k'));
 */
export async function withRunApproval<T>(id: string, run: () => Promise<T>, usd?: number): Promise<T> {
  const st = usePipelineStore.getState();
  const node = st.nodes.find((n) => n.id === id);
  RUN_APPROVALS.set(id, usd ?? (node ? nodeRunEstimate(node, st.nodes, st.edges).usd : 0));
  try { return await run(); } finally { RUN_APPROVALS.delete(id); }
}
/** The last backstop refusal for a card (tests / walks), or undefined. */
export function lastSpendRefusal(id: string): string | undefined { return SPEND_REFUSALS.get(id); }
function spendRefusal(id: string, nodes: PipelineNode[], edges: PipelineEdge[]): string | null {
  const node = nodes.find((n) => n.id === id);
  if (!node || node.type === 'generate' || RUN_APPROVALS.has(id) || !isPaidNode(node)) return null;
  if (isUpToDate(node, nodes, edges) || ranUnchanged(node, nodes, edges)) {
    return `${SPEND_REFUSED}: ${node.title} already ran on these inputs — running it again pays again. Use Run this card or the toolbar Run (it asks first). Nothing was sent.`;
  }
  const usd = nodeRunEstimate(node, nodes, edges).usd;
  const limit = projectLimit(nodes);
  if (usd > limit) {
    return `${SPEND_REFUSED}: ${node.title} costs ≈ $${usd.toFixed(2)}, above your $${limit.toFixed(2)} limit. Use Run this card or the toolbar Run (it asks first). Nothing was sent.`;
  }
  return null;
}

/**
 * R15 FIX (ADV-01): how the last runner call of a card ended. A warning raised BEFORE the first output is advice
 * ("No hero master approved…"): the run is complete and the card is up to date. A warning after an output (a refused
 * save, "N more not run") or a Stop leaves it not up to date — but a re-run on the same inputs still pays again.
 */
const RUN_OUTCOME = new Map<string, { clean: boolean; error?: string }>();
/** `pick` sentinel: "the guarded outer call, no version picked" (behaves like no pick). */
const GUARDED: Record<string, string> = Object.freeze({}) as Record<string, string>;

/** Legacy import card (video/audio/script/3D) with nothing typed or picked: Run must not invent a "spec" version. */
function legacyImportIsEmpty(node: PipelineNode): boolean {
  const def = PIPELINE_NODE_DEFS[node.type];
  return !(def?.params ?? []).some((p) => (p.widget === 'file' || p.widget === 'text' || p.widget === 'textarea')
    && typeof node.params[p.id] === 'string' && (node.params[p.id] as string).trim() !== '');
}

/**
 * R12 fix L1: a loaded graph (this browser's cache or the draft on disk) with Write Script cards converted and
 * @tags in step BEFORE it is set, so the conversion is part of the load (never an undo step, never left for the
 * first unrelated edit). Wires the conversion could not keep are announced.
 */
function loadedGraph(rawNodes: PipelineNode[], rawEdges: PipelineEdge[] | undefined, rawScenes?: SceneRef[]): { nodes: PipelineNode[]; edges: PipelineEdge[]; scenes: SceneRef[] } {
  // R13: `sequence` cards + old film-strip scenes become ONE Film (lib/film/migrate.ts) as part of the load.
  const film = migrateFilm((Array.isArray(rawNodes) ? rawNodes : []).map(normalizeLoadedNode), Array.isArray(rawEdges) ? rawEdges : [], Array.isArray(rawScenes) ? rawScenes : [], { newId: uuidv4, positionOf: nodePosition });
  if (film.notice) useToastStore.getState().info(film.notice.title, film.notice.detail);
  const graph = consistentPromptGraph(film.nodes, film.edges, { positionOf: nodePosition });
  if (graph.notice) useToastStore.getState().info(graph.notice.title, graph.notice.detail);
  // R19 CATALOG: Animate Image now sends a still picture, Music / SFX a text brief — wires that still fit are
  // retyped (no fingerprint moves), wires that cannot carry anything are removed and named, as part of the load.
  const honest = reconcileHonestOutputs(graph.nodes, graph.edges);
  if (honest.notice) useToastStore.getState().info(honest.notice.title, honest.notice.detail);
  // R13 FIX DF3: Films without their own frame/target take the project's once, as part of the load.
  return { nodes: seededFilms(consistentFilmNodes(graph.nodes, honest.edges, uuidv4), currentFilmSeed()), edges: honest.edges, scenes: film.scenes };
}

/** R13 FIX DF3: what a new / first-loaded Film takes from the open project (frame + runtime). */
function currentFilmSeed(): FilmSeed {
  const projectId = usePipelineStore.getState().currentProjectId;
  return projectFilmSeed(projectId ? useProjectsStore.getState().projects.find((p) => p.id === projectId) : undefined);
}

/** Seed every Film doc that lacks a frame/target (same array when nothing changes). */
function seededFilms(nodes: PipelineNode[], seed: FilmSeed): PipelineNode[] {
  if (seed.format === undefined && seed.targetSec === undefined) return nodes;
  let changed = false;
  const next = nodes.map((n) => {
    if (n.type !== FILM_TYPE) return n;
    const out = withFilmDoc(n, seedFilmDoc(filmDocOf(n), seed));
    if (out !== n) changed = true;
    return out;
  });
  return changed ? next : nodes;
}

// R13: the history label of the next edit when it is exactly this graph (filmEdit / addToFilm / removeFilmEntry).
let pendingEditLabel: { nodes: PipelineNode[]; edges: PipelineEdge[]; label: string } | null = null;
/** R14: set the label of the edit just made (the count is known only after the pure op ran). */
function relabelLast(label: string): void {
  if (pendingEditLabel) pendingEditLabel = { ...pendingEditLabel, label };
}
/** R14: a Character's name for history labels ("Mara Voss", else the card title). */
const bibleName = (card: PipelineNode) => bibleOf(card).name.trim() || card.title;
/** R13 D10: the Film the user last added to or edited ("last used" target). */
let lastFilmId: string | null = null;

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

// ── R19 FIX SPEND (Q2, BRK-06): draft revisions — two tabs never lose a paid version ──────────────────────────────
// Every draft carries `rev`; this tab remembers the revision it loaded / last saved (`draftRev`, undefined = unknown,
// an older cache). A save sends it; the server refuses one based on an older revision (409) and this tab then ADOPTS
// the newer draft (never writes over versions it has not seen). Another tab's save is announced over the tab channel
// and adopted at once. Versions this tab made since its last load / save (`knownVersionIds`) are carried over, so a
// paid picture is never dropped either way. Saves of one tab are chained (one in flight, the latest payload next).
let draftRev: number | undefined;
let draftRevProject: string | null = null;
let knownVersionIds = new Set<string>();
let saveInFlight: Promise<void> | null = null;
let saveQueued: { projectId: string; projectName: string; payload: ReturnType<typeof buildPersistPayload> } | null = null;
/** True while a reload of the newer draft is being applied (its own store writes are not edits to save). */
let adoptingDraft = false;

const versionIdsOf = (nodes: readonly PipelineNode[]) => new Set(nodes.flatMap((n) => n.variants.map((v) => v.id)));
/** What this tab last loaded / adopted / saved (serialized, no rev): a save of exactly that is skipped — a tab that only
 *  opened the project never bumps the revision (no needless "updated from another tab" / refused save). */
let lastPersisted: { projectId: string; plain: string } | null = null;
function noteDraftRev(projectId: string, rev: number | undefined, nodes: readonly PipelineNode[]) {
  draftRevProject = projectId;
  draftRev = rev;
  knownVersionIds = versionIdsOf(nodes);
}
/** Remember the loaded graph as "already on disk" (after the load's set, when the store holds it). */
function noteLoadedPayload(projectId: string) {
  try { lastPersisted = { projectId, plain: JSON.stringify(buildPersistPayload(usePipelineStore.getState())) }; } catch { lastPersisted = null; }
}
/** Tests / walks: the draft revision this tab is based on. */
export const currentDraftRev = (): number | undefined => draftRev;

/** Writes localStorage + disk from ONE serialized payload (not two). Resolves when the disk save answered. */
function persistNow(projectId: string, projectName: string, payload: ReturnType<typeof buildPersistPayload>): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (saveInFlight) {
    // One save at a time: the next one must carry the revision this one gets back.
    saveQueued = { projectId, projectName, payload };
    return saveInFlight;
  }
  const plain = JSON.stringify(payload);
  if (lastPersisted && lastPersisted.projectId === projectId && lastPersisted.plain === plain) return Promise.resolve();
  const run = (async () => {
    const base = draftRevProject === projectId ? draftRev : undefined;
    // `rev` FIRST (pages/api/workspace/save.ts reads it from the head; withRevPrefix updates the cache cheaply).
    const body = base === undefined ? payload : { rev: base, ...payload };
    const serialized = base === undefined ? plain : (plain === '{}' ? `{"rev":${base}}` : `{"rev":${base},${plain.slice(1)}`);
    try {
      localStorage.setItem(pipelineStorageKey(projectId), serialized);
    } catch {
      // Quota errors are non-fatal — the disk save below still runs.
    }
    try {
      const res = await fetch('/api/workspace/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, projectName, pipeline: body }),
      });
      const data = await res.json().catch(() => ({})) as { pipelineRev?: number; code?: string; rev?: number };
      if (res.status === 409 && data.code === 'stale-draft') {
        saveQueued = null;
        // A change of this tab's VIEW only (pan / zoom / folded stages) is no lost edit: adopt quietly, keep the view.
        await adoptNewerDraft(projectId, viewOnlyChange(projectId, payload) ? 'other-tab' : 'refused');
        return;
      }
      if (res.ok && typeof data.pipelineRev === 'number' && usePipelineStore.getState().currentProjectId === projectId) {
        noteDraftRev(projectId, data.pipelineRev, payload.nodes);
        lastPersisted = { projectId, plain };
        try {
          if (base !== undefined) localStorage.setItem(pipelineStorageKey(projectId), withRevPrefix(serialized, data.pipelineRev));
          else localStorage.setItem(pipelineStorageKey(projectId), JSON.stringify({ rev: data.pipelineRev, ...payload }));
        } catch { /* quota */ }
        announceSaved(projectId, data.pipelineRev);
      }
    } catch {
      // Offline / server down: the cache above holds it; the next save retries.
    }
  })();
  saveInFlight = run.finally(() => {
    saveInFlight = null;
    const q = saveQueued;
    saveQueued = null;
    if (q && usePipelineStore.getState().currentProjectId === q.projectId) void persistNow(q.projectId, q.projectName, buildPersistPayload(usePipelineStore.getState()));
  });
  return saveInFlight;
}

const VIEW_KEYS = ['viewport', 'openStages', 'collapsedStages'] as const;
const withoutView = (o: Record<string, unknown>) => { const c = { ...o }; for (const k of VIEW_KEYS) delete c[k]; return JSON.stringify(c); };
/** The refused payload differs from what this tab last had on disk only by its view. */
function viewOnlyChange(projectId: string, payload: ReturnType<typeof buildPersistPayload>): boolean {
  if (!lastPersisted || lastPersisted.projectId !== projectId) return false;
  try { return withoutView(JSON.parse(lastPersisted.plain)) === withoutView(payload as unknown as Record<string, unknown>); } catch { return false; }
}

/**
 * R19 FIX SPEND (Q2): the draft on disk is newer than this tab's (another tab / window saved it). Load it, put back the
 * versions this tab made since its last save, start a fresh history (undo into the old graph would bring the stale
 * state back) and say why. `refused` = this tab's own save was refused (its last change is not kept).
 */
async function adoptNewerDraft(projectId: string, why: 'refused' | 'other-tab' | 'opened'): Promise<void> {
  if (typeof window === 'undefined') return;
  setAdopting(projectId, true);
  try { await adoptNewerDraftNow(projectId, why); } finally { setAdopting(projectId, false); }
}
async function adoptNewerDraftNow(projectId: string, why: 'refused' | 'other-tab' | 'opened'): Promise<void> {
  let p: { rev?: number; nodes?: PipelineNode[]; edges?: PipelineEdge[]; scenes?: SceneRef[]; viewport?: PipelineViewport; collapsedStages?: PipelineStageId[]; openStages?: PipelineStageId[]; paramTemplates?: unknown[]; lastCookedNodeId?: string | null } | undefined;
  try {
    const res = await fetch(`/api/workspace/load?projectId=${encodeURIComponent(projectId)}`, { cache: 'no-store' });
    if (!res.ok) return;
    p = (await res.json())?.pipeline;
  } catch { return; }
  const st = usePipelineStore.getState();
  if (!p || st.currentProjectId !== projectId) return;
  const graph = loadedGraph(p.nodes ?? [], p.edges, p.scenes);
  const carry = carryOwnNewVersions(graph.nodes, st.nodes, knownVersionIds);
  adoptingDraft = true;
  try {
    usePipelineStore.setState({
      nodes: carry.nodes.map((n) => {
        // A card running in THIS tab keeps its live state (its versions are carried; its status stays running).
        const live = st.runningNodeIds.includes(n.id) ? st.nodes.find((x) => x.id === n.id) : undefined;
        return live ? { ...n, status: live.status, progress: live.progress } : n;
      }),
      edges: graph.edges, scenes: graph.scenes,
      collapsedStages: p.collapsedStages ?? st.collapsedStages,
      openStages: p.openStages ?? st.openStages,
      paramTemplates: (p.paramTemplates as PipelineState['paramTemplates']) ?? st.paramTemplates,
      lastCookedNodeId: p.lastCookedNodeId ?? null,
    });
  } finally {
    adoptingDraft = false;
  }
  resetUndo();
  noteDraftRev(projectId, typeof p.rev === 'number' ? p.rev : 0, graph.nodes);
  const before = versionIdsOf(st.nodes);
  const after = versionIdsOf(carry.nodes);
  const versionsMoved = before.size !== after.size || [...after].some((id) => !before.has(id));
  if (_pipelinePersistTimer) { clearTimeout(_pipelinePersistTimer); _pipelinePersistTimer = null; }
  try {
    localStorage.setItem(pipelineStorageKey(projectId), JSON.stringify({ rev: draftRev, ...buildPersistPayload({ ...usePipelineStore.getState(), nodes: graph.nodes } as PipelineState) }));
  } catch { /* quota */ }
  // Versions made here that the newer draft lacks: save them on top of it (now based on its revision).
  // Saved NOW (not after the 2 s debounce): the other tabs must see them before their Run comes back on.
  if (carry.carried > 0) void persistNow(projectId, usePipelineStore.getState().currentProjectName, buildPersistPayload(usePipelineStore.getState()));
  else noteLoadedPayload(projectId);
  const toast = useToastStore.getState();
  // Refused, but nothing of this tab is lost (its new versions were carried, the rest was the same): say it plainly.
  if (why === 'refused') {
    try {
      const mine = withoutView(buildPersistPayload(st) as unknown as Record<string, unknown>);
      const now = withoutView(buildPersistPayload(usePipelineStore.getState()) as unknown as Record<string, unknown>);
      if (mine === now) why = 'other-tab';
    } catch { /* keep the warning */ }
  }
  if (why === 'refused') {
    toast.addToast({ type: 'warning', duration: 9000, title: 'Not saved — this project changed in another tab',
      message: `Another tab or window saved this project after this one opened it. The newer version is shown${carry.carried ? ` (with the ${carry.carried} version${carry.carried === 1 ? '' : 's'} made here)` : ''}; your last edit here was not kept, so nothing it had not seen was overwritten.` });
  } else if (why === 'other-tab') {
    // Only when it brought something new (a run's versions) — layout-only saves of the other tab adopt silently.
    if (!versionsMoved) return;
    toast.info('Updated from another tab', `This project was saved in another tab — its newer version is shown here${carry.carried ? `, with the ${carry.carried} version${carry.carried === 1 ? '' : 's'} made here` : ''}, so nothing is paid twice.`);
  } else {
    toast.info('Opened the newer version', 'Another tab or window saved this project after this browser cached it — the saved version is shown.');
  }
}

/** R19 FIX SPEND (Q2): save now (run end), resolved when the disk answered — the run lock is released after it. */
export function flushPipelineSave(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  const s = usePipelineStore.getState();
  if (s.isLoadingProject || !s.hasLoadedProject || !s.currentProjectId) return Promise.resolve();
  if (_pipelinePersistTimer) { clearTimeout(_pipelinePersistTimer); _pipelinePersistTimer = null; }
  const done = (async () => {
    await persistNow(s.currentProjectId!, s.currentProjectName, buildPersistPayload(s));
    // A save queued behind the one in flight runs next: wait for the chain to settle.
    for (let i = 0; i < 5 && saveInFlight; i += 1) await saveInFlight;
  })();
  // Never hold another tab's Run hostage to a hung request.
  return Promise.race([done, new Promise<void>((r) => setTimeout(r, 5000))]);
}

/** Release a run lock only after this tab's result reached the disk (the other tab then adopts it, then may run). */
function releaseAfterSave(release: (() => void) | null): void {
  if (!release) return;
  void flushPipelineSave().finally(release);
}

/** Another tab runs on this project: refuse (nothing sent) with a toast. Returns true when refused. */
function refusedElsewhere(projectId: string | null): boolean {
  const other = otherTabRun(projectId);
  if (!other) return false;
  useToastStore.getState().addToast({ type: 'warning', duration: 6000, title: `Not run — ${RUNNING_ELSEWHERE.toLowerCase()}`,
    message: 'This project is running in another tab. Run is off here until it finishes and this tab shows its result, so nothing is paid twice. Nothing was sent.' });
  return true;
}

function schedulePipelinePersist() {
  if (typeof window === 'undefined' || adoptingDraft) return;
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

/**
 * R16 STAB-03: a Generate batch's versions = ONE undo step. `batchRun` → the history entry taken just before its first
 * version (the step's baseline), the card and how many versions it added. Later versions of the run add no step:
 * they are written into every newer snapshot too, so undoing an edit made DURING the run never drops a paid picture.
 */
const batchSteps = new Map<string, { entry: UndoEntry; nodeId: string; title: string; count: number; kind: 'picture' | 'text' }>();

function batchStepLabel(step: { count: number; title: string; kind: 'picture' | 'text' }): string {
  return `Generated ${step.count} ${step.kind}${step.count === 1 ? '' : 's'} with ${step.title}`;
}

/** Undone batch steps waiting on the redo stack (redo makes the step's new baseline its entry again). */
const redoBatch = new WeakMap<object, { entry: UndoEntry }>();

/** The batch step whose baseline is `entry` (undo of it removes the run's versions — the files stay in the Library). */
function batchStepOf(entry: UndoEntry) {
  for (const [run, step] of batchSteps) if (step.entry === entry) return { run, step };
  return null;
}

/**
 * History / undo label of one edit (the user-facing word for a node is "card"). Group edits
 * (group, ungroup, rename, arrange, fold, fit, frame resize, header drag) are worded by
 * describeGroupEdit in lib/pipeline/groupHeader.ts; the rest is about cards, links and stages.
 */
function describeEdit(before: UndoEntry, after: PipelineState): string {
  if (pendingEditLabel && pendingEditLabel.nodes === after.nodes && pendingEditLabel.edges === after.edges) return pendingEditLabel.label;
  const beforeIds = new Set(before.nodes.map((node) => node.id));
  const afterIds = new Set(after.nodes.map((node) => node.id));
  const added = after.nodes.filter((node) => !beforeIds.has(node.id));
  const removed = before.nodes.filter((node) => !afterIds.has(node.id));
  if (before.nodes.length > 0 && after.nodes.length === 0) return 'Cleared the workshop';
  if (added.length === 1 && removed.length === 0) return `Added ${added[0].title}`;
  if (removed.length === 1 && added.length === 0) return `Removed ${removed[0].title}`;
  if (added.length > 1 && removed.length === 0) return `Added ${cardCount(added.length)}`;
  if (removed.length > 1 && added.length === 0) {
    const clusterId = removed[0].clusterId;
    if (clusterId && removed.every((node) => node.clusterId === clusterId)) {
      return `Removed ${removed[0].clusterTitle || 'a workflow'}`;
    }
    return `Removed ${cardCount(removed.length)}`;
  }
  if (added.length > 0 && removed.length > 0) return `Loaded a blueprint (${cardCount(added.length)})`;

  const beforeEdgeIds = new Set(before.edges.map((edge) => edge.id));
  const afterEdgeIds = new Set(after.edges.map((edge) => edge.id));
  const linked = after.edges.filter((edge) => !beforeEdgeIds.has(edge.id));
  const unlinked = before.edges.filter((edge) => !afterEdgeIds.has(edge.id));
  if (linked.length === 1 && unlinked.length === 0) {
    const edge = linked[0];
    const from = after.nodes.find((node) => node.id === edge.from)?.title ?? 'a card';
    const to = after.nodes.find((node) => node.id === edge.to)?.title ?? 'a card';
    return `Linked ${from} to ${to}`;
  }
  if (unlinked.length >= 1 && linked.length === 0) return unlinked.length === 1 ? 'Removed a link' : `Removed ${unlinked.length} links`;

  const groupEdit = describeGroupEdit(before.nodes, after.nodes, lastFitRecord());
  if (groupEdit) return groupEdit;

  for (const node of after.nodes) {
    const prev = before.nodes.find((item) => item.id === node.id);
    if (!prev) continue;
    if (prev.title !== node.title) {
      // R13 FIX SB-J6: pictures imported into a card also re-title it ("Import · 4 pictures") — say what happened.
      const known = new Set(prev.variants.map((v) => v.id));
      const fresh = node.variants.filter((v) => !known.has(v.id) && v.meta?.imported).length;
      if (fresh > 0) return `Imported ${fresh} picture${fresh === 1 ? '' : 's'} into ${node.title}`;
      return `Renamed ${prev.title}`;
    }
    if (prev.width !== node.width || prev.height !== node.height) return `Resized ${node.title}`;
    if (prev.x !== node.x || prev.y !== node.y || prev.slot !== node.slot) return `Moved ${node.title}`;
    if (prev.params !== node.params) return cardEditLabel(prev, node) ?? `Edited ${node.title}`;
    if (prev.variants !== node.variants && node.variants[0]?.meta?.exported && node.variants[0] !== prev.variants[0]) return `Exported ${node.title} to ${String(node.variants[0].meta.name ?? 'MP4')}`;
    // R13 FIX DF5: a Film run re-versions its cut.
    if (node.type === FILM_TYPE && prev.variants !== node.variants && node.variants[0] !== prev.variants[0]) return `Updated the ${node.title} timeline`;
    if (prev.variants !== node.variants || prev.activeVariantId !== node.activeVariantId) return cardEditLabel(prev, node) ?? `Updated ${node.title}`;
  }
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
    || before.cardFolded !== after.cardFolded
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

/** R16 STAB-02: a snapshot taken mid-run says `status: 'running'`; only a run the store is really doing may say so. */
function settleRunning(nodes: PipelineNode[]): PipelineNode[] {
  const running = new Set(usePipelineStore.getState().runningNodeIds);
  if (!nodes.some((n) => n.status === 'running' && !running.has(n.id))) return nodes;
  return nodes.map((n) => (n.status === 'running' && !running.has(n.id) ? { ...n, status: 'idle', progress: undefined } : n));
}

/**
 * R16 FIX K1: undo/redo restore cards as they were, but what was PAID stays paid — each Generate keeps the made-item
 * ledger it has now (`params.__made`), so an undone batch is "made before" (Run again asks first), never new.
 */
function carryMade(nodes: PipelineNode[]): PipelineNode[] {
  const now = new Map(usePipelineStore.getState().nodes.map((n) => [n.id, n]));
  let changed = false;
  const out = nodes.map((n) => {
    const cur = now.get(n.id);
    if (!keepsMadeLedger(n.type) || !cur || cur.params?.[MADE_PARAM] === n.params?.[MADE_PARAM]) return n;
    const keys = madeKeys(cur);
    if (!keys.length) return n;
    const params = withMade(n, keys);
    if (params === n.params) return n;
    changed = true;
    return { ...n, params };
  });
  return changed ? out : nodes;
}

/** R16 FIX K3 (BRK-04): the running card whose versions `entry` would change (undo/redo is refused while it runs). */
function runningCardTouched(entry: UndoEntry): PipelineNode | null {
  const st = usePipelineStore.getState();
  const running = new Set([...st.runningNodeIds, ...ACTIVE_RUNS]);
  if (!running.size) return null;
  for (const id of running) {
    const cur = st.nodes.find((n) => n.id === id);
    if (!cur) continue;
    const then = entry.nodes.find((n) => n.id === id);
    if (!then) return cur;
    if (then.variants.length !== cur.variants.length || then.variants.some((v, i) => v.id !== cur.variants[i]?.id)) return cur;
  }
  return null;
}

/** R16 FIX K3: "Stop the run first" — one toast, not a pile of them. */
function refuseWhileRunning(card: PipelineNode, what: 'Undo' | 'Redo') {
  const toasts = useToastStore.getState();
  const title = 'Stop the run first';
  toasts.toasts.filter((t) => t.title === title).forEach((t) => toasts.removeToast(t.id));
  toasts.addToast({
    type: 'warning', title, duration: 6000,
    message: `${card.title || 'Generate'} is running. ${what} would take paid pictures off the card while it is still making them — press Stop, then ${what.toLowerCase()}. Nothing was changed.`,
  });
}

function applyUndo(entry: UndoEntry) {
  restoringUndo = true;
  usePipelineStore.setState({
    ...entry,
    nodes: carryMade(settleRunning(entry.nodes)),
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
  batchSteps.clear();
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
                  const graph = loadedGraph(localNodes, data.edges, data.scenes);
                  // R19 FIX SPEND (Q2): the cache's revision; another tab / window may have saved a newer draft since.
                  const cacheRev = typeof data.rev === 'number' ? data.rev : undefined;
                  noteDraftRev(projectId, cacheRev, graph.nodes);
                  void fetch(`/api/workspace/load?projectId=${encodeURIComponent(projectId)}&rev=1`, { cache: 'no-store' })
                    .then((r) => (r.ok ? r.json() : null))
                    .then((d: { rev?: number } | null) => {
                      if (typeof d?.rev === 'number' && d.rev > (cacheRev ?? 0) && get().currentProjectId === projectId) void adoptNewerDraft(projectId, 'opened');
                    })
                    .catch(() => {});
                  set({
                    nodes: graph.nodes, edges: graph.edges,
                    viewport: data.viewport ?? EMPTY_VIEWPORT,
                    collapsedStages: data.collapsedStages ?? [],
                    openStages: data.openStages ?? [],
                    scenes: graph.scenes, paramTemplates: data.paramTemplates ?? [],
                    lastCookedNodeId: data.lastCookedNodeId ?? null,
                    isLoadingProject: false,
                    hasLoadedProject: true,
                  });
                  noteLoadedPayload(projectId);
                  return;
                }
              } catch {
                // Unreadable cache — load the draft from disk instead.
              }
            }
          }
          // A project with no draft yet starts at revision 0 (its first save makes it 1).
          noteDraftRev(projectId, 0, []);
          const res = await fetch(`/api/workspace/load?projectId=${encodeURIComponent(projectId)}`);
          if (res.ok) {
            const data = await res.json();
            const p = data?.pipeline;
            if (p && get().currentProjectId === projectId) {
              const graph = loadedGraph(p.nodes ?? [], p.edges, p.scenes);
              noteDraftRev(projectId, typeof p.rev === 'number' ? p.rev : 0, graph.nodes);
              set({
                nodes: graph.nodes, edges: graph.edges,
                viewport: p.viewport ?? EMPTY_VIEWPORT,
                collapsedStages: p.collapsedStages ?? [],
                openStages: p.openStages ?? [],
                scenes: graph.scenes, paramTemplates: p.paramTemplates ?? [],
                lastCookedNodeId: p.lastCookedNodeId ?? null,
                hasLoadedProject: true,
              });
              noteLoadedPayload(projectId);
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
          // R13 (architect A5): snapshots go through the same load conversion (one undo step = the snapshot load).
          const graph = loadedGraph(data.nodes ?? [], data.edges, data.scenes);
          // R13 FIX ST-J-7: one step that says what it was, not its diff ("Added Film").
          pendingEditLabel = { nodes: graph.nodes, edges: graph.edges, label: `Restored saved version “${String(data.name ?? 'Untitled')}”` };
          set({
            nodes: graph.nodes, edges: graph.edges,
            viewport: data.viewport ?? get().viewport,
            collapsedStages: data.collapsedStages ?? [],
            openStages: data.openStages ?? [],
            scenes: graph.scenes, paramTemplates: data.paramTemplates ?? [],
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
        const params = defaultParams(def);
        // R16 H2: a NEW Generate asks for the cheapest model the workshop key serves (free probe + run memory); unknown → nb2.
        if (type === 'generate') params.model = newGenerateModel();
        // R18 N3: a NEW Resize asks for Nano Banana 3 unless the key is known not to serve it (used only in Extend).
        if (type === 'image-expand') params.model = newResizeModel();
        const node: PipelineNode = {
          id: uuidv4(),
          type,
          stage: def.stage,
          // R17 FIX M7 (ADV-05): a second Generate is "Generate 2" — distinct default file names ({node} = title); existing cards keep theirs.
          title: type === 'generate' ? distinctCardTitle(def.title, type, get().nodes) : def.title,
          slot: siblings.length,
          // R13 FIX DF3: a new Film takes the project's frame + runtime into its own doc.
          params: type === FILM_TYPE ? { ...params, film: seedFilmDoc(filmDocOf({ params }), currentFilmSeed()) } : params,
          status: 'idle',
          variants: [],
          // R19 P6: a new Cut hands ALL its pieces on (the next card runs per piece); the scrubber can still pick one.
          ...(type === 'cut' ? { outputAll: true } : {}),
          ...(def.defaultWidth ? { width: def.defaultWidth } : {}),
          ...(def.defaultHeight ? { height: def.defaultHeight } : {}),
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
        // R16 STR-02/STAB-02 (SPEND P-SPEND-1): a deleted card stops its run before the next paid call (every runner
        // checks ctx.stopped()); an Undo of the delete then shows it idle, not "Running…" (applyUndo).
        for (const id of get().runningNodeIds) if (drop.has(id)) requestExpandStop(id);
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

      retypeNode: (id, patch, withNode) => {
        const state = get();
        const node = state.nodes.find((n) => n.id === id);
        if (!node) return 0;
        const nodes = (patch && Object.keys(patch).length) || withNode
          ? state.nodes.map((n) => {
            if (n.id !== id) return n;
            const next = patch && Object.keys(patch).length ? { ...n, params: { ...n.params, ...patch } } : n;
            return withNode ? withNode(next) : next;
          })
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
        // R16 FIX K1: a Generate item made = its key in the card's ledger (outside versions: undo/delete/cap never lose it).
        // R18 N4: Resize keeps the same ledger (adding a picture to a done batch pays for that picture only).
        // R19 P5: every keyed card type (Generate, Resize, the NB3 tools — madeLedger `keepsMadeLedger`).
        const made = madeOfVersion(node?.type, v);
        const addTo = (n: PipelineNode): PipelineNode => {
          if (n.id !== nodeId) return n;
          const all = [v, ...n.variants];
          const cap = variantCap(n);
          // R19 FIX integrate (P-CUT-1, BRK-11): pieces the cap pushes off a Cut card join its piece list — the Pieces
          // port still hands on every saved piece (carriedVariants).
          const pieceList = n.type === 'cut' && all.length > cap ? withDroppedPieces(n.pieceList, all.slice(cap)) : n.pieceList;
          return { ...n, ...(made ? { params: withMade(n, made) } : {}), variants: all.slice(0, cap), ...(pieceList ? { pieceList } : {}), activeVariantId: v.id };
        };
        // R16 STAB-03: a version from a running Generate batch joins that batch's ONE undo step.
        const run = typeof v.meta?.batchRun === 'string' ? v.meta.batchRun : undefined;
        if (run && node && get().runningNodeIds.includes(nodeId)) {
          const step = batchSteps.get(run);
          const at = step ? undoStack.indexOf(step.entry) : -1;
          if (step && at >= 0) {
            step.count += 1;
            // Every snapshot NEWER than the batch's baseline gets the version too (edits made during the run).
            const inject = (e: UndoEntry): UndoEntry => (e.nodes.some((n) => n.id === nodeId) ? { ...e, nodes: e.nodes.map(addTo) } : e);
            for (let i = at + 1; i < undoStack.length; i += 1) {
              const old = undoStack[i];
              const next = inject(old);
              if (next === old) continue;
              undoStack[i] = next;
              for (const other of batchSteps.values()) if (other.entry === old) other.entry = next;
            }
            if (undoGroup) undoGroup.baseline = inject(undoGroup.baseline);
            for (const item of redoStack) item.entry = inject(item.entry);
            const oldLabel = undoLabels[at];
            undoLabels[at] = batchStepLabel(step);
            useLogStore.getState().relabel?.(oldLabel, undoLabels[at]);
            restoringUndo = true; // no step of its own; autosave still sees it
            try { set((s) => ({ nodes: s.nodes.map(addTo) })); } finally { restoringUndo = false; }
            publishUndo();
            return v;
          }
          // First version of the run: its own labelled step (any open edit group is closed first, never merged in).
          if (undoGroup) { clearTimeout(undoGroup.timer); commitUndoGroup(); }
          const baseline = undoEntryOf(get());
          const fresh = { entry: baseline, nodeId, title: node.title || 'Generate', count: 1, kind: (v.image || !v.text ? 'picture' : 'text') as 'picture' | 'text' };
          restoringUndo = true;
          try { set((s) => ({ nodes: s.nodes.map(addTo) })); } finally { restoringUndo = false; }
          redoStack.length = 0;
          undoStack.push(baseline);
          undoLabels.push(batchStepLabel(fresh));
          if (undoStack.length > UNDO_LIMIT) { undoStack.shift(); undoLabels.shift(); }
          batchSteps.set(run, fresh);
          useLogStore.getState().log('workshop_edit', batchStepLabel(fresh), undefined, true);
          publishUndo();
          return v;
        }
        set((s) => ({ nodes: s.nodes.map(addTo) }));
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
        // R12 fix: a wire that would close a loop is refused here, for every wiring path (drag, click, keyboard, chooser).
        if (wouldCloseLoop(filtered, fromId, toId)) {
          set({ pendingEdge: null });
          const titleOf = (id: string) => { const n = nodes.find((node) => node.id === id); return n ? displayTitle(n) : 'This card'; };
          const refusal = loopRefusal(titleOf(fromId), titleOf(toId));
          const toasts = useToastStore.getState();
          toasts.toasts.filter((t) => t.title === refusal.title && t.message === refusal.message).forEach((t) => toasts.removeToast(t.id));
          toasts.addToast({ type: 'warning', title: refusal.title, message: refusal.message, duration: 6000 });
          return false;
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
        // R18 FIX O10 (UX P1): a still-untouched Resize card Fits to a format different from the picture wired into it —
        // same write as the edge (one undo step); stored ratios / cards with versions are never touched.
        const autoRatio = autoRatioOnWire(nodes.find((node) => node.id === toId), toPort, nodes.find((node) => node.id === fromId));
        if (autoRatio) {
          set({
            edges: nextEdges,
            pendingEdge: null,
            nodes: nodes.map((node) => (node.id === toId ? { ...node, params: { ...node.params, ratio: autoRatio } } : node)),
          });
          return true;
        }
        set({ edges: nextEdges, pendingEdge: null });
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
        // R16 H2: same default-from-the-key for a Generate spawned off a wire (fitParams never sets a model).
        const startParams = { ...defaultParams(def), ...(type === 'generate' ? { model: newGenerateModel() } : type === 'image-expand' ? { model: newResizeModel() } : {}), ...fitParams };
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
          ...(type === 'cut' ? { outputAll: true } : {}), // R19 P6: same rule as addNode
          ...(def.defaultWidth ? { width: def.defaultWidth } : {}),
          ...(def.defaultHeight ? { height: def.defaultHeight } : {}),
        };
        // R18 FIX O10 (UX P1): a Resize card spawned off a picture wire Fits to a different format (same rule as completeEdge).
        const spawnRatio = sourceSide === 'out' ? autoRatioOnWire(node, newPort.id, source) : null;
        if (spawnRatio) node.params = { ...node.params, ratio: spawnRatio };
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
        return id;
      },

      cancelEdge: () => set({ pendingEdge: null }),

      removeEdge: (id) => set({ edges: get().edges.filter((e) => e.id !== id) }),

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

      // ── R13 Film node (docs/r13-film/CONTRACT.md §3) ──
      filmEdit: (filmId, label, fn) => {
        const { nodes, edges } = get();
        const film = nodes.find((n) => n.id === filmId && n.type === FILM_TYPE);
        if (!film) return false;
        const doc = filmDocOf(film);
        const next = fn(doc, filmLayoutOf(film, nodes, edges, nodePosition));
        if (next === doc) return false;
        const nextNodes = nodes.map((n) => (n.id === filmId ? withFilmDoc(n, next) : n));
        pendingEditLabel = { nodes: nextNodes, edges, label };
        lastFilmId = filmId;
        set({ nodes: nextNodes });
        return true;
      },

      addToFilm: (sources, opts = {}) => {
        const state = get();
        const films = state.nodes.filter((n) => n.type === FILM_TYPE);
        const selected = state.nodes.find((n) => n.id === state.selectedId && n.type === FILM_TYPE);
        const existing = (opts.filmId && films.find((n) => n.id === opts.filmId))
          || selected
          || (lastFilmId ? films.find((n) => n.id === lastFilmId) : undefined)
          || (films.length === 1 ? films[0] : undefined);
        const byId = new Map(state.nodes.map((n) => [n.id, n]));
        const cards = sources.flatMap((src) => {
          if (src.kind !== 'node') return [];
          const node = byId.get(src.id);
          return node && node.type !== FILM_TYPE ? [node] : [];
        });
        const fits = cards.filter((n) => mediaOutputOf(n));
        const refused = cards.length - fits.length;
        const groups = sources.filter((src) => src.kind === 'group').map((src) => src.id);
        if (fits.length === 0 && groups.length === 0) {
          if (refused > 0) useToastStore.getState().info('Nothing to add to the film', refused === 1 ? 'This card has no picture or video.' : `These ${refused} cards have no picture or video.`);
          return null;
        }
        let nodes = state.nodes;
        let film = existing;
        if (!film) {
          const def = PIPELINE_NODE_DEFS[FILM_TYPE];
          const placed = [...fits, ...state.nodes.filter((n) => groups.some((g) => n.clusterId === g || n.clusterParents?.some((p) => p.id === g)))];
          const right = placed.length ? Math.max(...placed.map((n) => nodePosition(n).x + nodeSize(n).w)) : 0;
          const top = placed.length ? Math.min(...placed.map((n) => nodePosition(n).y)) : 0;
          const want = { w: def.defaultWidth ?? NODE_W, h: def.defaultHeight ?? NODE_H };
          const taken = state.nodes.map((n) => ({ ...nodePosition(n), ...nodeSize(n) }));
          const spot = freeSpot({ x: right + 120, y: top }, want, taken, 1);
          film = {
            id: uuidv4(), type: FILM_TYPE, stage: def.stage, title: def.title, slot: 0, inLane: false,
            // R13 FIX SB-J1: the default height too, or the card band's timestamps sit under the footer.
            x: Math.round(spot.x), y: Math.round(spot.y), width: want.w, height: want.h,
            params: { ...defaultParams(def), film: seedFilmDoc(filmDocOf({ params: defaultParams(def) }), currentFilmSeed()) },
            status: 'idle', variants: [],
          };
          nodes = [...nodes, film];
        }
        const filmId = film.id;
        let edges = state.edges;
        for (const card of fits) {
          if (edges.some((e) => e.from === card.id && e.to === filmId && e.toPort === FILM_MEDIA_PORT)) continue;
          if (wouldCloseLoop(edges, card.id, filmId)) continue;
          const out = mediaOutputOf(card)!;
          edges = [...edges, { id: uuidv4(), from: card.id, fromPort: out.id, to: filmId, toPort: FILM_MEDIA_PORT, type: out.type }];
        }
        const before = filmDocOf(nodes.find((n) => n.id === filmId));
        const linkedGroups = new Set(before.entries.filter((e) => e.source.kind === 'group').map((e) => e.source.id));
        let doc: FilmDoc = before;
        for (const g of groups) {
          if (linkedGroups.has(g)) continue;
          linkedGroups.add(g);
          doc = { ...doc, entries: [...doc.entries, { id: newEntryId(), source: { kind: 'group', id: g }, timing: 'auto', transition: 'cut' }] };
        }
        nodes = nodes.map((n) => (n.id === filmId ? withFilmDoc(n, doc) : n));
        nodes = consistentFilmNodes(nodes, edges, uuidv4);
        let after = filmDocOf(nodes.find((n) => n.id === filmId));
        const fresh = after.entries.filter((e) => !before.entries.some((b) => b.id === e.id));
        if (fresh.length === 0 && edges === state.edges && nodes.length === state.nodes.length) return { filmId, added: 0 };
        if (opts.index !== undefined) {
          fresh.forEach((e, i) => { after = moveEntry(after, e.id, (opts.index as number) + i); });
          nodes = nodes.map((n) => (n.id === filmId ? withFilmDoc(n, after) : n));
        }
        const clips = resolveEntries(after, filmId, nodes, edges, { positionOf: nodePosition })
          .filter((r) => fresh.some((e) => e.id === r.entry.id))
          .reduce((sum, r) => sum + r.assets.length, 0);
        const filmTitle = nodes.find((n) => n.id === filmId)?.title ?? 'Film';
        pendingEditLabel = { nodes, edges, label: `Added ${clipsLabel(clips)} to ${filmTitle}` };
        lastFilmId = filmId;
        set({ nodes, edges });
        if (refused > 0) useToastStore.getState().info('Some cards were skipped', `${refused} card${refused === 1 ? ' has' : 's have'} no picture or video.`);
        return { filmId, added: fresh.length };
      },

      addGroupToFilm: (groupId, opts) => get().addToFilm([{ kind: 'group', id: groupId }], opts),

      removeFilmEntry: (filmId, entryId) => {
        const { nodes, edges } = get();
        const film = nodes.find((n) => n.id === filmId && n.type === FILM_TYPE);
        const doc = filmDocOf(film);
        const entry = doc.entries.find((e) => e.id === entryId);
        if (!film || !entry) return;
        const next = removeEntry(doc, entryId);
        const src = entry.source;
        const lastOfCard = src.kind === 'node' && !next.entries.some((e) => e.source.kind === 'node' && e.source.id === src.id);
        const nextEdges = lastOfCard
          ? edges.filter((e) => !(e.from === src.id && e.to === filmId && e.toPort === FILM_MEDIA_PORT))
          : edges;
        const label = resolveEntries(doc, filmId, nodes, edges, { positionOf: nodePosition }).find((r) => r.entry.id === entryId)?.label ?? 'a block';
        const nextNodes = nodes.map((n) => (n.id === filmId ? withFilmDoc(n, next) : n));
        pendingEditLabel = { nodes: nextNodes, edges: nextEdges, label: `Removed ${label} from ${film.title}` };
        lastFilmId = filmId;
        set({ nodes: nextNodes, edges: nextEdges });
      },

      addFilmExport: (filmId, variant) => {
        const film = get().nodes.find((n) => n.id === filmId && n.type === FILM_TYPE);
        if (!film) return null;
        const v = get().addVariant(filmId, variant);
        const { nodes, edges } = get();
        const name = String(variant.meta?.name ?? 'MP4');
        pendingEditLabel = { nodes, edges, label: `Exported ${film.title} to ${name}` };
        lastFilmId = filmId;
        return v;
      },

      // ── R14 Character Bible ──
      labelLastEdit: (label) => {
        const { nodes, edges } = get();
        pendingEditLabel = { nodes, edges, label };
      },
      toggleCardFold: (id) => {
        const node = get().nodes.find((n) => n.id === id);
        if (!node) return;
        const folded = !node.cardFolded;
        const nodes = get().nodes.map((n) => (n.id === id ? { ...n, cardFolded: folded || undefined } : n));
        set({ nodes });
        get().labelLastEdit(`${folded ? 'Folded' : 'Unfolded'} ${cardName(node)}`);
      },
      joinRunStep: (nodeId, write) => {
        const top = undoStack[undoStack.length - 1];
        if (!top || undoGroup) return false;
        let onTop = false;
        for (const step of batchSteps.values()) if (step.nodeId === nodeId && step.entry === top) onTop = true;
        if (!onTop) return false;
        restoringUndo = true; // the undo subscriber skips it (as for later versions of the run); autosave still sees it
        try { write(); } finally { restoringUndo = false; }
        publishUndo();
        return true;
      },
      convertLoaded: (fn) => {
        const mapEntry = (entry: UndoEntry): UndoEntry => {
          const converted = fn(entry.nodes, entry.edges);
          return converted === entry.nodes ? entry : { ...entry, nodes: converted };
        };
        for (let i = 0; i < undoStack.length; i += 1) undoStack[i] = mapEntry(undoStack[i]);
        for (const item of redoStack) item.entry = mapEntry(item.entry);
        if (undoGroup) undoGroup.baseline = mapEntry(undoGroup.baseline);
        const { nodes, edges } = get();
        const next = fn(nodes, edges);
        if (next === nodes) return false;
        // A label waiting for the user's own open edit keeps naming it after the conversion.
        if (pendingEditLabel && pendingEditLabel.nodes === nodes && pendingEditLabel.edges === edges) pendingEditLabel = { ...pendingEditLabel, nodes: next };
        restoringUndo = true; // the undo subscriber skips this write (as for undo/redo); autosave still sees it
        try { set({ nodes: next }); } finally { restoringUndo = false; }
        return true;
      },
      bibleEdit: (nodeId, label, fn) => {
        const { nodes, edges } = get();
        const card = nodes.find((n) => n.id === nodeId && n.type === BIBLE_NODE_TYPE);
        if (!card) return false;
        const bible = bibleOf(card);
        const next = fn(bible);
        if (next === bible) return false;
        const nextNodes = nodes.map((n) => (n.id === nodeId ? withCharacterVersion(withBible(n, next), uuidv4) : n));
        pendingEditLabel = { nodes: nextNodes, edges, label };
        set({ nodes: nextNodes });
        return true;
      },

      addRefsToBible: (nodeId, refs, label) => {
        const card = get().nodes.find((n) => n.id === nodeId);
        if (!card) return 0;
        const before = bibleOf(card).refs.length;
        let added = 0;
        get().bibleEdit(nodeId, label ?? '', (b) => { const out = addRefs(b, refs); added = out.refs.length - before; return out; });
        if (added && !label) relabelLast(`Added ${added} picture${added === 1 ? '' : 's'} to ${bibleName(card)}`);
        return added;
      },

      addVoiceToBible: (nodeId, samples, label) => {
        const card = get().nodes.find((n) => n.id === nodeId);
        if (!card) return { added: 0, refused: [] };
        let result = { added: 0, refused: [] as string[] };
        get().bibleEdit(nodeId, label ?? '', (b) => {
          const out = addVoices(b, samples);
          result = { added: out.bible.voice.samples.length - b.voice.samples.length, refused: out.refused };
          return out.bible;
        });
        if (result.added && !label) relabelLast(`Added ${result.added} voice sample${result.added === 1 ? '' : 's'} to ${bibleName(card)}`);
        return result;
      },

      approveHeroMaster: (nodeId, refId) => {
        const card = get().nodes.find((n) => n.id === nodeId);
        if (!card) return false;
        return get().bibleEdit(nodeId, `Approved hero master of ${bibleName(card)}`, (b) => approveHero(b, refId));
      },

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
          // R19 SPEND backstop: an unapproved re-pay / over-the-limit spend is refused before anything else.
          const refusal = spendRefusal(id, get().nodes, get().edges);
          if (refusal) {
            SPEND_REFUSALS.set(id, refusal);
            useToastStore.getState().addToast({ type: 'warning', duration: 7000, title: 'Not run — nothing was sent', message: refusal });
            return;
          }
          SPEND_REFUSALS.delete(id);
          // R19 FIX SPEND (Q2): never while another tab runs this project (re-entrant inside runAll's own lock).
          const pid = get().currentProjectId;
          if (refusedElsewhere(pid)) return;
          const lock = acquireRunLock(pid, get().nodes.find((n) => n.id === id)?.title ?? 'a card');
          if (!lock) return;
          ACTIVE_RUNS.add(id);
          const startState = get();
          const startNode = startState.nodes.find((n) => n.id === id);
          const runKey = startNode ? nodeFingerprint(startNode, startState.nodes, startState.edges) : undefined;
          // R19 INTEGRATE (F1): the wired Style DNA this run reads (stamped with runKey; undefined = none wired).
          const dnaKey = startNode ? wiredStyleStamp(startNode, startState.nodes, startState.edges) : undefined;
          // R19 FIX SPEND (Q3, BRK-08): …and the DNA's reference pictures it sends (compared only when recorded).
          const dnaRefs = startNode ? wiredStyleRefsStamp(startNode, startState.nodes, startState.edges) : undefined;
          const dnaFree = startNode ? dnaFreeFingerprint(startNode, startState.nodes, startState.edges) : undefined;
          const frontBefore = startNode?.variants[0]?.id;
          RUN_OUTCOME.delete(id);
          try {
            await get().runNode(id, apiKey, GUARDED);
          } finally {
            ACTIVE_RUNS.delete(id);
            // A clean run is stamped with what it read: Run pipeline skips it until params or inputs change.
            // (Generate stamps its own batch keys per saved item — lib/pipeline/runners/generate.ts.)
            const after = get().nodes.find((n) => n.id === id);
            // R13 FIX DF5: a Film is up to date by its layout key (meta.filmKey) — no stamp, no extra undo step.
            const outcome = RUN_OUTCOME.get(id);
            RUN_OUTCOME.delete(id);
            // R15 FIX ADV-01: advice-only warnings (raised before any output) do not block freshness.
            const clean = !after?.error || (!!outcome?.clean && after.error === outcome.error);
            // …and any run that made a new version is stamped `ranKey`, so re-paying the same inputs is always confirmed.
            const made = !!after?.variants.length && after.variants[0].id !== frontBefore;
            if (runKey && after && after.type !== 'generate' && after.type !== FILM_TYPE && after.status === 'done' && after.variants.length && (clean || made)) {
              // R12 L3: an AI writing Prompt rewrites its own text — stamp what it reads AFTER the run, or it would
              // never be up to date (Run pipeline would write it again every time).
              const stamp = isAiWritingPrompt(after) ? nodeFingerprint(after, get().nodes, get().edges) : runKey;
              set((st) => ({ nodes: st.nodes.map((n) => (n.id !== id ? n : {
                ...n,
                variants: [{ ...n.variants[0], meta: { ...(n.variants[0].meta ?? {}), ...(clean ? { [RUN_KEY_META]: stamp } : {}), [RAN_KEY_META]: stamp, [DNA_KEY_META]: dnaKey, ...(dnaRefs !== undefined ? { [DNA_REFS_META]: dnaRefs } : {}), ...(dnaFree !== undefined && !isAiWritingPrompt(after) ? { [DNA_FREE_META]: dnaFree } : {}) } }, ...n.variants.slice(1)],
              })) }));
            }
            releaseAfterSave(lock);
          }
          return;
        }
        const fresh = pick === GUARDED;
        const state = get();
        const node = state.nodes.find((n) => n.id === id);
        if (!node) return;
        // R15 FIX BRK-01: a card Run pipeline approved is re-priced before anything is sent.
        const grew = fresh ? priceGrewRefusal(id, state.nodes, state.edges) : null;
        if (grew) { set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? { ...n, status: 'error', error: grew, progress: undefined } : n)) })); return; }
        const def = PIPELINE_NODE_DEFS[node.type];
        if (!def) return;

        // W10: hand-authored nodes (Prompt, Sketch, Annotate) are never run — no version, no runner, no cost.
        // R12 L3: a Prompt in an AI writing mode runs (paid text call) once its runner is registered.
        if (def.execution === 'author' && !(isAiWritingPrompt(node) && runnerFor(node.type))) {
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
            .find((n): n is PipelineNode => !!n && !!n.outputAll && carriedVariants(n).filter((v) => v.image).length > 1);
          if (batchSrc) {
            const shots = carriedVariants(batchSrc).filter((v) => v.image);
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
                variants: carriesAll && !pick?.[src.id] ? carriedVariants(src) : v ? [v] : [],
              });
              const wired = wireText(src, v, state.nodes, state.edges);
              if (wired) texts[e.toPort] = (texts[e.toPort] ? `${texts[e.toPort]}\n` : '') + wired;
              // W10: a node with several picture outputs (Sketch `composite`) sends the one this wire leaves from.
              const portSrc = portPicture(v, e.fromPort);
              // R13: a Film reads the graph, never pixels — no flattening/fetching of every wired picture.
              // R16 PERF-06 (P-PARENT-1): an ownsBatch runner (Generate) reads ctx.inputs and fetches each item's picture itself.
              const picture = node.type === FILM_TYPE || runnerOptions(node.type).ownsBatch ? undefined
                : await pictureForGenerator(v && portSrc !== v.image ? { ...v, image: portSrc, layers: undefined } : v);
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
              for (const v of carriedVariants(src)) {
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
            let made = 0;
            let afterOutput = false;
            // R15 FIX BRK-01: re-price right before the runner reads the card (params may have changed while the
            // pictures were fetched); the runner gets exactly the card that was priced.
            const runState = get();
            const grewNow = priceGrewRefusal(id, runState.nodes, runState.edges);
            if (grewNow) throw new Error(grewNow);
            await runner({
              warn: (message) => { if (made > 0) afterOutput = true; warning = warning ? `${warning} · ${message}` : message; },
              allPictures,
              inputs,
              graph: { nodes: runState.nodes, edges: runState.edges },
              node: runState.nodes.find((n) => n.id === id) ?? node,
              apiKey,
              pictures,
              texts,
              addVersion: ({ from, ...v }) => {
                const added = get().addVariant(id, {
                  ...v,
                  meta: { ...(v.meta ?? {}), ...(from?.length ? { from } : {}) },
                });
                if (added.image) set({ lastCookedNodeId: id });
                made += 1;
                return added;
              },
              progress: (p) => mark({ progress: Math.max(0, Math.min(1, p)) }),
              stopped: () => (stopHit ||= consumeExpandStop(id)),
            });
            mark({ status: 'done', progress: undefined, error: warning });
            RUN_OUTCOME.set(id, { clean: !afterOutput && !stopHit, error: warning });
          } catch (err) {
            // R12 LK1/LK9: any runner's model failure (NB3 cards, AI writing Prompts…) turns the card into Fix model,
            // and the key remembers the models it could not reach.
            const failure = modelFailureOf(err);
            if (failure) noteModelFailure(id, failure, apiKey);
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
          // R13: `sequence` is legacy (converted into a Film on load); a stray one just reports it.
          if (node.type === 'sequence') {
            mark({ status: 'error', error: 'Sequence is now Film — reopen the project to convert it.' });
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
          // R14 CORE (CB-02): a wired Style DNA's "Always avoid" travels in the request's negative channel.
          const negatives: string[] = [];
          for (const e of inEdges) {
            const src = state.nodes.find((n) => n.id === e.from);
            if (!src) continue;
            if (src.type === STYLE_DNA_TYPE) negatives.push(...styleFromNode(src).negatives);
            const v = pickFrom(src, pick);
            // R12 fix L2: a Prompt sends its words with @tags expanded and {variables} filled, never raw tokens.
            const resolvedText = wireText(src, v, state.nodes, state.edges);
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

          let prompt = buildPrompt(def, node.params, upstreamText);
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
            // R19 P2: the route takes no seed — never label a version with one it did not use.
            const seed = undefined;
            const result = await callBanana({
              kind,
              prompt,
              model: requestedModel,
              images: kind === 'image-edit' ? upstreamImages : upstreamImages.slice(0, 6),
              aspectRatio: normalizeAspectRatio(node.params.aspectRatio),
              imageSize: kind !== 'text' && typeof node.params.imageSize === 'string' ? node.params.imageSize : undefined,
              temperature: typeof node.params.temperature === 'number' ? node.params.temperature : undefined,
              ...(negatives.length && kind !== 'text' ? { negative: negativeText(negatives) } : {}),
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
        // R12 FIX: blocked cards (loop, model out of reach, set up first) are listed in the quote and never sent.
        const modelBlock = (n: PipelineNode) => (modelBlocked(n, apiKey) ? 'model unavailable to your key' : undefined);
        // R15 RP-1 (D1): `again` = the user asked to run done + unchanged cards again; a paid re-run needs approval.
        const again = opts?.again === true;
        // R16 FIX K2: "Try 1 first" = the selected Generate's first item not made yet, through the same quote + approval.
        const first = opts?.first === true && !!opts.only?.length;
        const quote = quoteRun(get().nodes, get().edges, { project, hasKey: !!apiKey, stageOrder, only: opts.only, modelBlock, again, first });
        if (quote.needsConfirm && !approvalCovers(opts.approvedUsd, quote.usd)) return { status: 'needs-confirm', quote };
        // R18 FIX MONEY (P-PARENT-1): the click approved what the toolbar showed — a run that grew since then asks first.
        if (opts.approvedUsd !== undefined && quote.usd > 0 && !approvalCovers(opts.approvedUsd, quote.usd)) return { status: 'needs-confirm', quote };
        // R19 FIX SPEND (Q2, BRK-06): one tab runs a project at a time (cross-tab lease); the lock is released only
        // after this run's versions are saved, so the other tab adopts them before it can quote / run again.
        const pid = get().currentProjectId;
        if (refusedElsewhere(pid)) return { status: 'busy' };
        const lock = acquireRunLock(pid, 'Run pipeline');
        if (!lock) return { status: 'busy' };
        set({ isRunning: true });
        // R15 FIX BRK-01: cards refused because their price grew past the approval, and everything downstream of them
        // (their inputs did not change as approved) — never sent.
        const halted = new Set<string>();
        const grewTitles: string[] = [];
        try {
          // Topological layers (ties: stage order, slot); each layer's independent nodes run concurrently.
          for (const layer of quote.order) {
            if (!get().isRunning) break;
            const todo = layer.filter((id) => quote.nodes[id]?.action === 'run' && !quote.nodes[id]?.blocker);
            await Promise.all(todo.map(async (id) => {
              const q = quote.nodes[id];
              const now = get();
              const node = now.nodes.find((n) => n.id === id);
              if (!node) return;
              if (now.edges.some((e) => e.to === id && halted.has(e.from))) { halted.add(id); return; }
              if (node.type === 'generate') {
                // Re-check now that upstream ran: an unchanged, complete batch is not paid again.
                const plan = generatePlan(node, runInputsFromGraph(id, now.nodes, now.edges), { project, hasKey: !!apiKey, graph: { nodes: now.nodes, edges: now.edges } });
                const scope: RunScope = first && opts.only!.includes(id) ? 'first' : 'all';
                if (!q.again && pendingRun(node, plan, scope).upToDate) return;
                // The quoted price is the approval: the runner refuses a batch that grew past it.
                approveGenerateRun(id, scope, q.usd);
              } else if (q.paid && !q.again && isUpToDate(node, now.nodes, now.edges)) {
                return;
              }
              // R15 FIX BRK-01: every other paid card is approved for its quoted share; runNode re-prices it before sending.
              if (q.paid && node.type !== 'generate') {
                RUN_APPROVALS.set(id, q.usd);
                // R19 SPEND (P1): the toolbar quote/confirm IS the approval the bespoke runners ask for — a lighting
                // matrix (exactly the plan that was quoted) and a Gemini TTS line above its card's own limit.
                if (node.type === 'light-room') { const plan = lightMatrixFromGraph(node, now.nodes, now.edges); if (plan.active) approveLightMatrix(id, plan); }
                if (node.type === DIALOGUE_TYPE) approveDialogueRun(id, q.usd);
              }
              try {
                await get().runNode(id, apiKey);
              } finally {
                RUN_APPROVALS.delete(id);
              }
              const after = get().nodes.find((n) => n.id === id);
              if (after?.error?.startsWith(PRICE_GREW)) { halted.add(id); grewTitles.push(after.title); }
            }));
          }
          if (grewTitles.length) {
            useToastStore.getState().addToast({
              type: 'warning', duration: 8000,
              title: `Not run: ${grewTitles.length === 1 ? `${grewTitles[0]} costs` : `${grewTitles.length} cards cost`} more than you approved`,
              message: `${grewTitles.join(', ')} changed after you confirmed — nothing was sent for ${grewTitles.length === 1 ? 'it' : 'them'} or the cards after. Press Run again to see the new price.`,
            });
          }
          return { status: 'ran', quote, ...(grewTitles.length ? { priceGrew: grewTitles } : {}) };
        } finally {
          set({ isRunning: false });
          releaseAfterSave(lock);
        }
      },

      // R18 N6: toolbar Stop also stops a running Resize/Generate batch after its current picture (the runner polls
      // consumeExpandStop). The inspector's own "Expand & save" button (the old per-card Stop) is gone.
      stopRun: () => {
        for (const id of get().runningNodeIds) requestExpandStop(id);
        set({ isRunning: false });
      },

      clearRetiredModelErrors: () => {
        const nodes = get().nodes.map(normalizeLoadedNode);
        if (nodes.some((node, index) => node !== get().nodes[index])) set({ nodes });
      },

      undo: () => {
        const current = undoEntryOf(get());
        // An edit still inside its grouping window gets its History line first, so Undo marks a real line
        // and a later Redo has that line to re-apply.
        if (undoGroup) {
          clearTimeout(undoGroup.timer);
          commitUndoGroup();
        }
        // R16 FIX K3 (BRK-04): never take a running card's versions off it (they are paid; the batch still runs).
        const peek = undoStack[undoStack.length - 1];
        const busy = peek ? runningCardTouched(peek) : null;
        if (busy) { refuseWhileRunning(busy, 'Undo'); return; }
        const entry = undoStack.pop();
        if (!entry) return;
        const label = undoLabels.pop() ?? 'Edited the pipeline';
        redoStack.push({ entry: current, label });
        noteReturned();
        applyUndo(entry);
        // R16 STAB-03: undoing a batch removes its versions from the card, never the paid files — say so.
        const batch = batchStepOf(entry);
        if (batch) {
          redoBatch.set(redoStack[redoStack.length - 1], batch.step);
          const { count, kind } = batch.step;
          useToastStore.getState().info(
            `Undid: ${label}`,
            `The ${count === 1 ? kind : `${count} ${kind}s`} stay${count === 1 ? 's' : ''} in the Library (nothing is deleted). Redo puts ${count === 1 ? 'it' : 'them'} back on the card; running it again would pay again.`,
          );
        }
      },

      redo: () => {
        const peek = redoStack[redoStack.length - 1];
        const busy = peek ? runningCardTouched(peek.entry) : null;
        if (busy) { refuseWhileRunning(busy, 'Redo'); return; }
        const next = redoStack.pop();
        if (!next) return;
        if (undoGroup) commitUndoGroup();
        const base = undoEntryOf(get());
        undoStack.push(base);
        undoLabels.push(next.label);
        // R16 STAB-03: a redone batch is the same batch step again (its Undo says the files stay in the Library).
        const batch = redoBatch.get(next);
        if (batch) batch.entry = base;
        if (undoStack.length > UNDO_LIMIT) { undoStack.shift(); undoLabels.shift(); }
        // The History list mirrors the stacks: Redo re-applies the original line instead of adding one.
        useLogStore.getState().markLatestRestored();
        applyUndo(next.entry);
      },

      seedStarterFlow: (options) => {
        if (get().nodes.length > 0 && !options?.beside) return;
        const add = (type: string) => get().addNode(type);
        const mood = add('moodboard-gen');
        const dna = add('style-dna');
        const log = add('logline-gen');
        // R12: the screenplay is a Prompt card in "New draft" AI writing mode (it runs as a paid text card).
        const script = add('prompt');
        if (script) {
          set((s) => ({ nodes: s.nodes.map((n) => (n.id === script.id
            ? { ...n, title: 'Script', params: { ...n.params, generationMode: 'generate' } } : n)) }));
        }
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
        add('music-gen'); // R19 P2: writes a music brief (text) — Mix takes audio, so it stays unwired in the demo
        const mix = add('audio-mix');
        const seq = add('film');
        const subs = add('subtitle-gen');
        const fmt = add('format-profile');
        const link = (a: ReturnType<typeof add>, ap: string, b: ReturnType<typeof add>, bp: string, t: string) => {
          if (!a || !b) return;
          set((s) => ({
            edges: [...s.edges, { id: uuidv4(), from: a.id, fromPort: ap, to: b.id, toPort: bp, type: t as PipelineEdge['type'] }],
          }));
        };
        link(mood, 'images', dna, 'refs', 'image-set');
        link(log, 'logline', script, 'context', 'text');
        link(script, 'text', breakdown, 'script', 'text');
        link(script, 'text', char, 'script', 'text');
        link(char, 'character', sheet, 'character', 'character');
        link(dna, 'style', sheet, 'style', 'style');
        link(script, 'text', shots, 'script', 'text');
        link(shots, 'shotlist', board, 'shotlist', 'shotlist');
        link(char, 'character', board, 'characters', 'character');
        link(loc, 'location', board, 'location', 'location');
        link(dna, 'style', board, 'style', 'style');
        // Prompt Lab path: moodboard + script → crafted prompts
        link(mood, 'images', pcraft, 'moodboard', 'image-set');
        link(script, 'text', pcraft, 'script', 'text');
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
        link(script, 'text', tts, 'script', 'text');
        link(char, 'character', tts, 'character', 'character');
        link(tts, 'audio', mix, 'dialogue', 'audio');
        link(anim, 'video', seq, 'media', 'image');
        link(mix, 'mix', seq, 'mix', 'audio');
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

// R12 lane PROMPT: Write Script cards become Prompt cards and every Prompt's @tags follow its wires, after any edit
// (load, sync, blueprint insert, wire) — same tick, so one undo step with the edit (lib/pipeline/promptTagsSync.ts).
installPromptGraphSync(usePipelineStore, {
  positionOf: nodePosition,
  notify: (title, detail) => useToastStore.getState().info(title, detail),
  warn: (message) => console.warn(message),
});

// R13 lane CORE: every Film's entries follow its `media` wires and group links, same tick = same undo step
// (lib/pipeline/filmSync.ts).
installFilmSync(usePipelineStore, { warn: (message) => console.warn(message) });

// R14 lane CORE: Imports wired into a Character's `refs` / `voice` inputs ⇔ the bible's wired references / voice
// samples, same tick = same undo step; never on load (lib/pipeline/bibleSync.ts).
installBibleSync(usePipelineStore, { newId: uuidv4, warn: (message) => console.warn(message) });

// R15 lane CAST (CH-6, D9): every Character added without a name gets a distinct generated one, same tick = same
// undo step as the add; never on load / undo (components/workshop/cast/characterNames.ts).
installCharacterNames(usePipelineStore, { newId: uuidv4 });

// R19 FIX SPEND (Q2, BRK-06): another tab of this browser saved a newer draft of the open project → adopt it now, so
// this tab's toolbar sees that tab's run ("Run again", asked) instead of paying for it a second time.
onDraftSaved((pid, rev) => {
  const st = usePipelineStore.getState();
  if (pid !== st.currentProjectId || draftRevProject !== pid || !st.hasLoadedProject || st.isLoadingProject) return;
  if (typeof draftRev === 'number' && rev <= draftRev) return;
  void adoptNewerDraft(pid, 'other-tab');
});
