// ─────────────────────────────────────────────────────────────────────────────
// W10 — custom workflows (lane `workflows`).
//
// A group on the canvas can be saved as a reusable workflow: its cards, inner wires, nested plates, layout and
// card sizes go into a Blueprint with `groups` + `BlueprintNode.groupId` (types/blueprint.ts); the store's
// applyBlueprint rebuilds the plates on insert (lib/pipeline/insertGroups.ts). Per-shot values (prompt text, picked
// pictures/files) are emptied unless the user ticks "Keep values". The border ports the user exposes are kept with
// the workflow so the link wheel can offer it for a dropped wire and wire it on insert.
//
// Pure module: catalog / nodePorts / groupTree / insertGroups values only — never the store or React.
// Files on disk: lib/pipeline/customWorkflowFiles.ts (server), pages/api/workflows/*.
// ─────────────────────────────────────────────────────────────────────────────

import type { Blueprint, BlueprintGroup, BlueprintNode } from '@/types/blueprint';
import type { GroupInfo, PipelineEdge, PipelineNode, PipelinePortType } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS, defaultParams, portsCompatible } from '@/lib/pipeline/catalog';
import { findPort, nodePorts } from '@/lib/pipeline/nodePorts';
import { chainOf, groupInfo, groupMembers } from '@/lib/pipeline/groupTree';
import { applyBlueprintGroups } from '@/lib/pipeline/insertGroups';
import { compileBlueprint, inferCategory } from '@/lib/pipeline/blueprintBridge';
import { CLUSTER_HEADER, findClusterOrigin } from '@/lib/pipeline/clusterLayout';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import { isAutoTitle } from '@/lib/import/importKinds';
import { isLegacyImportType } from '@/lib/pipeline/nodeDisplay';

type Rect = { x: number; y: number; w: number; h: number };

/** One border port of a saved workflow (ids are the BLUEPRINT node ids). */
export interface WorkflowPort {
  nodeId: string;
  portId: string;
  /** `in`: the workflow takes something here; `out`: it sends something out. */
  side: 'in' | 'out';
  type: PipelinePortType;
  label: string;
  nodeTitle: string;
  /** A wire crossed the group border here when it was saved. */
  crossing?: boolean;
}

export interface CustomWorkflow {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  createdAt: number;
  updatedAt: number;
  /** "Keep values" was ticked when saving (prompt text / pictures kept). */
  keptValues: boolean;
  exposed: WorkflowPort[];
  blueprint: Blueprint;
}

/** List row (GET /api/workflows): everything but the blueprint body. */
export interface CustomWorkflowSummary {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  createdAt: number;
  updatedAt: number;
  keptValues: boolean;
  exposed: WorkflowPort[];
  nodeCount: number;
  groupCount: number;
  /** Card titles in order (search + hint). */
  titles: string[];
}

export const WORKFLOW_NAME_MAX = 80;
export const WORKFLOW_NODE_MAX = 200;
export const WORKFLOW_ID_RE = /^wf-[a-z0-9-]{4,64}$/;

export const portKey = (p: Pick<WorkflowPort, 'nodeId' | 'portId' | 'side'>) => `${p.side}:${p.nodeId}:${p.portId}`;

// ── Per-shot values ─────────────────────────────────────────────────────────

/**
 * Params that belong to ONE shot, not to the recipe: the words of a prompt/subject and any picked file. Settings
 * (model, ratio, modes, edit instructions, list variables, Import kind — it drives the port type) stay.
 */
export const PER_SHOT_KEYS: ReadonlySet<string> = new Set([
  'text', 'subject', 'prompt', 'theme', 'action', 'note', 'logline', 'dialogue',
  'file', 'files', 'path', 'paths', 'url', 'urls', 'image', 'images', 'picture', 'pictures',
  'source', 'sourcePath', 'sourceUrl', 'sourceImage', 'folder', 'items',
]);

const FILE_RE = /^(data:|blob:|https?:\/\/|\/generated\/|\/Users\/|\/home\/|file:|[A-Za-z]:\\)/;

function looksLikeFile(value: unknown): boolean {
  if (typeof value === 'string') return FILE_RE.test(value.trim());
  if (Array.isArray(value)) return value.length > 0 && value.every((v) => looksLikeFile(v) || (v && typeof v === 'object' && looksLikeFile((v as { url?: unknown; src?: unknown }).url ?? (v as { src?: unknown }).src)));
  return false;
}

/**
 * W10 fix (lane reuse): params that are the RECIPE even though they hold words or pictures — a Prompt's wording
 * (Malik: "the prompt is the recipe"; Ana can still tick "Clear prompt text too") and a Character's model-sheet
 * pictures (who the character is, not one shot).
 */
const RECIPE_KEYS: Readonly<Record<string, ReadonlySet<string>>> = {
  prompt: new Set(['text', 'negative', 'listsText']),
  'character-profile': new Set(['refs']),
};

export interface EmptyOptions {
  /** Also empty a Prompt's main text (Ana's "Clear prompt text too"). */
  clearPromptText?: boolean;
}

const isImportType = (type: string) => type === 'import' || isLegacyImportType(type);

/** Params with per-shot values reset to the node's defaults (or removed). Pure; same object back when clean. */
export function emptyPerShotValues(type: string, params: Record<string, unknown>, opts: EmptyOptions = {}): Record<string, unknown> {
  const def = PIPELINE_NODE_DEFS[type];
  const defaults = def ? defaultParams(def) : {};
  const recipe = RECIPE_KEYS[type];
  let changed = false;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (recipe?.has(key) && !(opts.clearPromptText && type === 'prompt' && key === 'text')) { out[key] = value; continue; }
    // An emptied Import gives its automatic title back ("Import"), so the copy is not called "ref_scout.png".
    if (isImportType(type) && key === 'autoTitle') { changed = true; continue; }
    const selectLike = def?.params.find((p) => p.id === key && (p.widget === 'select' || p.widget === 'toggle' || p.widget === 'slider' || p.widget === 'number' || p.widget === 'aspect'));
    const perShot = !selectLike && (PER_SHOT_KEYS.has(key) || looksLikeFile(value));
    if (!perShot) { out[key] = value; continue; }
    const fallback = defaults[key];
    const empty = typeof value === 'string' ? '' : Array.isArray(value) ? [] : undefined;
    const next = fallback !== undefined && !looksLikeFile(fallback) ? fallback : empty;
    if (next !== undefined) out[key] = next;
    if (next !== value) changed = true;
  }
  return changed ? out : params;
}

// ── Group → blueprint ───────────────────────────────────────────────────────

function posOf(node: PipelineNode, positionOf?: (n: PipelineNode) => { x: number; y: number }) {
  if (node.x !== undefined && node.y !== undefined) return { x: node.x, y: node.y };
  return positionOf ? positionOf(node) : { x: 0, y: 0 };
}

function shiftFrame(frame: GroupInfo['frame'], dx: number, dy: number) {
  return frame ? { x: frame.x - dx, y: frame.y - dy, w: frame.w, h: frame.h } : undefined;
}

export interface GroupToBlueprintOptions {
  name: string;
  description?: string;
  keepValues?: boolean;
  /** Keep values off: also empty Prompt main text. */
  clearPromptText?: boolean;
  /** Turn the last number in each name template into a per-copy counter `{shot:NN}` (default true). */
  countNames?: boolean;
  id?: string;
  now?: number;
  positionOf?: (n: PipelineNode) => { x: number; y: number };
}

/**
 * The group `groupId` (with its subgroups) as a Blueprint: member cards (blueprint ids = canvas ids), wires with
 * both ends inside, `groups` (the root plate + every nested plate, parents first) and `groupId` on each card.
 * Coordinates are moved so the root plate's corner is (0, 0). Variants (pictures, strokes, regions) never travel.
 */
export function groupToBlueprint(
  nodes: readonly PipelineNode[],
  edges: readonly PipelineEdge[],
  groupId: string,
  opts: GroupToBlueprintOptions,
): Blueprint {
  const members = groupMembers(nodes, groupId);
  const root = groupInfo(nodes, groupId);
  const memberIds = new Set(members.map((n) => n.id));
  const cardRects = members.map((n) => ({ ...posOf(n, opts.positionOf), ...nodeSize(n) }));
  const origin = root?.frame
    ? { x: root.frame.x, y: root.frame.y }
    : cardRects.length
      ? { x: Math.min(...cardRects.map((r) => r.x)), y: Math.min(...cardRects.map((r) => r.y)) }
      : { x: 0, y: 0 };

  // Group chain below (and including) the root, parents before children.
  const groups = new Map<string, BlueprintGroup>();
  for (const n of members) {
    const chain = chainOf(n);
    const at = chain.findIndex((g) => g.id === groupId);
    if (at < 0) continue;
    chain.slice(at).forEach((g, i, sub) => {
      if (groups.has(g.id)) return;
      groups.set(g.id, {
        id: g.id,
        ...(i > 0 ? { parentId: sub[i - 1].id } : {}),
        ...(g.title !== undefined ? { title: g.title } : {}),
        ...(g.icon !== undefined ? { icon: g.icon } : {}),
        ...(g.frame ? { frame: shiftFrame(g.frame, origin.x, origin.y) } : {}),
        ...(g.layout !== undefined ? { layout: g.layout } : {}),
        ...(g.collapsed !== undefined ? { collapsed: g.collapsed } : {}),
        ...(g.portsOpen !== undefined ? { portsOpen: g.portsOpen } : {}),
      });
    });
  }
  // Rename the root plate after the workflow when it still carries a default "Group N" title.
  const rootGroup = groups.get(groupId);
  if (rootGroup && (!rootGroup.title || /^Group \d+$/.test(rootGroup.title))) rootGroup.title = opts.name;

  const bpNodes: BlueprintNode[] = members.map((n) => {
    const at = posOf(n, opts.positionOf);
    const params = opts.keepValues ? { ...n.params } : { ...emptyPerShotValues(n.type, n.params ?? {}, { clearPromptText: opts.clearPromptText }) };
    if (opts.countNames !== false) {
      for (const key of NAME_TEMPLATE_KEYS) {
        const t = params[key];
        const counted = typeof t === 'string' ? shotTemplate(t) : null;
        if (counted) params[key] = counted.template;
      }
    }
    const def = PIPELINE_NODE_DEFS[n.type];
    // Emptied Imports: an automatic title (file name, "Import · 3 pictures") goes; a user rename stays.
    const autoNamed = !opts.keepValues && isImportType(n.type) && (isAutoTitle(n.title, n.params ?? {})
      || n.variants.some((v) => v.label === n.title || v.meta?.name === n.title));
    return {
      id: n.id,
      moduleId: n.type,
      x: at.x - origin.x,
      y: at.y - origin.y,
      parameters: params,
      ...(n.clusterId ? { groupId: n.clusterId } : {}),
      ...(n.title && n.title !== def?.title && !autoNamed ? { title: n.title } : {}),
      ...(typeof n.width === 'number' ? { width: n.width } : {}),
      ...(typeof n.height === 'number' ? { height: n.height } : {}),
    };
  });
  const now = opts.now ?? Date.now();
  return {
    id: opts.id ?? `bp-${groupId}`,
    name: opts.name,
    ...(opts.description ? { description: opts.description } : {}),
    category: inferCategory(members),
    nodes: bpNodes,
    connections: edges
      .filter((e) => memberIds.has(e.from) && memberIds.has(e.to))
      .map((e) => ({ id: e.id, fromNodeId: e.from, fromPort: e.fromPort, toNodeId: e.to, toPort: e.toPort })),
    parameters: [],
    groups: [...groups.values()],
    version: '1.0.0',
    createdAt: now,
    updatedAt: now,
  };
}

// ── Shot counter in name templates (W10 fix, lane reuse — Ana: "shot 4, 5 must not reuse shot03") ──────────

/** Params that hold an output-name template. */
export const NAME_TEMPLATE_KEYS = ['nameTemplate'] as const;

const SHOT_TOKEN_RE = /\{shot(?::(\d+))?\}/;

/**
 * A name template as saved in a workflow: the LAST number written in its literal text (outside `{tokens}`)
 * becomes the counter `{shot:NN}` (NN = that number, its digits = the padding): `{scene}_shot03_v{n}` →
 * `{scene}_shot{shot:03}_v{n}`. A typed `{shot}` counts from 1 with 2 digits. Null when there is no number.
 */
export function shotTemplate(template: string): { template: string; start: number; pad: number } | null {
  const typed = SHOT_TOKEN_RE.exec(template);
  if (typed) {
    const digits = typed[1] ?? '00';
    return { template: template.replace(SHOT_TOKEN_RE, `{shot:${digits}}`), start: Number(digits), pad: digits.length };
  }
  // Last digit run that is not inside {...}.
  let depth = 0; let end = -1; let start = -1;
  for (let i = 0; i < template.length; i++) {
    const c = template[i];
    if (c === '{') depth += 1;
    else if (c === '}') depth = Math.max(0, depth - 1);
    else if (depth === 0 && c >= '0' && c <= '9') {
      if (i === end) end = i + 1; else { start = i; end = i + 1; }
    }
  }
  if (start < 0) return null;
  const digits = template.slice(start, end);
  return { template: `${template.slice(0, start)}{shot:${digits}}${template.slice(end)}`, start: Number(digits), pad: digits.length };
}

/** Counter info of a saved template (`{shot:NN}`), else null. */
export function shotCounter(template: string): { start: number; pad: number } | null {
  const m = SHOT_TOKEN_RE.exec(template);
  if (!m) return null;
  const digits = m[1] ?? '00';
  return { start: Number(digits), pad: digits.length };
}

/** The template with its counter filled: `{scene}_shot{shot:03}_v{n}` + 4 → `{scene}_shot04_v{n}`. */
export function fillShot(template: string, n: number): string {
  return template.replace(SHOT_TOKEN_RE, (_m, d?: string) => String(n).padStart((d ?? '00').length, '0'));
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Next shot number for an insert: one more than the highest number already used on the canvas by a template of
 * the same shape (the source group's `shot03`, earlier copies' `shot04`…), and never below the saved start + 1.
 * Null when the blueprint has no counter.
 */
export function nextShotNumber(bp: Pick<Blueprint, 'nodes'>, canvas: readonly { params?: Record<string, unknown> }[]): number | null {
  let best: number | null = null;
  for (const n of bp.nodes) {
    for (const key of NAME_TEMPLATE_KEYS) {
      const t = n.parameters?.[key];
      if (typeof t !== 'string') continue;
      const c = shotCounter(t);
      if (!c) continue;
      const parts = t.split(SHOT_TOKEN_RE);
      const re = new RegExp(`^${escapeRe(parts[0])}(\\d+)${escapeRe(parts[parts.length - 1])}$`);
      let max = c.start;
      for (const node of canvas) {
        const v = node.params?.[key];
        const m = typeof v === 'string' ? re.exec(v) : null;
        if (m) max = Math.max(max, Number(m[1]));
      }
      best = Math.max(best ?? 0, max + 1);
    }
  }
  return best;
}

/** The blueprint with every `{shot:NN}` counter filled with `n` (a new object; the saved one is untouched). */
export function withShotNumber(bp: Blueprint, n: number): Blueprint {
  let changed = false;
  const nodes = bp.nodes.map((node) => {
    let params = node.parameters;
    for (const key of NAME_TEMPLATE_KEYS) {
      const t = params?.[key];
      if (typeof t === 'string' && shotCounter(t)) { params = { ...params, [key]: fillShot(t, n) }; changed = true; }
    }
    return params === node.parameters ? node : { ...node, parameters: params };
  });
  return changed ? { ...bp, nodes } : bp;
}

/** Name templates of a group as the Save dialog shows them: current → saved counter (null when no number). */
export function groupNameTemplates(nodes: readonly PipelineNode[], groupId: string): { nodeId: string; title: string; template: string; counted: ReturnType<typeof shotTemplate> }[] {
  const out: { nodeId: string; title: string; template: string; counted: ReturnType<typeof shotTemplate> }[] = [];
  for (const n of groupMembers(nodes, groupId)) {
    for (const key of NAME_TEMPLATE_KEYS) {
      const t = n.params?.[key];
      if (typeof t === 'string' && t.trim()) out.push({ nodeId: n.id, title: n.title, template: t, counted: shotTemplate(t) });
    }
  }
  return out;
}

// ── Border ports ────────────────────────────────────────────────────────────

/**
 * Ports a saved workflow can expose, crossing wires first (checked by default in the dialog), then the open
 * ports of member cards: inputs nothing inside feeds, outputs nothing inside reads.
 */
export function borderPortCandidates(
  nodes: readonly PipelineNode[],
  edges: readonly PipelineEdge[],
  groupId: string,
): WorkflowPort[] {
  const members = groupMembers(nodes, groupId);
  const ids = new Set(members.map((n) => n.id));
  const byId = new Map(members.map((n) => [n.id, n]));
  const out: WorkflowPort[] = [];
  const seen = new Set<string>();
  const push = (node: PipelineNode, portId: string, side: 'in' | 'out', crossing: boolean) => {
    const port = findPort(node, portId, side);
    if (!port) return;
    const p: WorkflowPort = { nodeId: node.id, portId, side, type: port.type, label: port.label, nodeTitle: node.title, ...(crossing ? { crossing: true } : {}) };
    const key = portKey(p);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(p);
  };
  for (const e of edges) {
    const fromIn = ids.has(e.from); const toIn = ids.has(e.to);
    if (fromIn === toIn) continue;
    if (toIn) push(byId.get(e.to)!, e.toPort, 'in', true);
    else push(byId.get(e.from)!, e.fromPort, 'out', true);
  }
  const fedInside = new Set(edges.filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => `${e.to}:${e.toPort}`));
  const readInside = new Set(edges.filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => `${e.from}:${e.fromPort}`));
  for (const n of members) {
    const ports = nodePorts(n);
    for (const p of ports.inputs) if (!fedInside.has(`${n.id}:${p.id}`)) push(n, p.id, 'in', false);
    for (const p of ports.outputs) if (!readInside.has(`${n.id}:${p.id}`)) push(n, p.id, 'out', false);
  }
  return out;
}

// ── Workflow records ────────────────────────────────────────────────────────

export function newWorkflowId(rand: () => string = () => Math.random().toString(36).slice(2, 10)): string {
  return `wf-${Date.now().toString(36)}-${rand()}`.toLowerCase();
}

export function makeWorkflow(args: {
  nodes: readonly PipelineNode[];
  edges: readonly PipelineEdge[];
  groupId: string;
  name: string;
  exposed: readonly WorkflowPort[];
  keepValues: boolean;
  clearPromptText?: boolean;
  countNames?: boolean;
  id?: string;
  now?: number;
  positionOf?: (n: PipelineNode) => { x: number; y: number };
}): CustomWorkflow {
  const id = args.id ?? newWorkflowId();
  const now = args.now ?? Date.now();
  const name = cleanName(args.name) || 'My workflow';
  const blueprint = groupToBlueprint(args.nodes, args.edges, args.groupId, {
    name, keepValues: args.keepValues, clearPromptText: args.clearPromptText, countNames: args.countNames, id, now, positionOf: args.positionOf,
  });
  const ids = new Set(blueprint.nodes.map((n) => n.id));
  const root = groupInfo(args.nodes, args.groupId);
  return {
    id, name, createdAt: now, updatedAt: now, keptValues: args.keepValues,
    ...(root?.icon ? { icon: root.icon } : {}),
    exposed: args.exposed.filter((p) => ids.has(p.nodeId)).map((p) => ({ ...p })),
    blueprint,
  };
}

export function cleanName(name: unknown): string {
  return typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, WORKFLOW_NAME_MAX) : '';
}

export function summarize(wf: CustomWorkflow): CustomWorkflowSummary {
  return {
    id: wf.id, name: wf.name,
    ...(wf.description ? { description: wf.description } : {}),
    ...(wf.icon ? { icon: wf.icon } : {}),
    createdAt: wf.createdAt, updatedAt: wf.updatedAt, keptValues: wf.keptValues, exposed: wf.exposed,
    nodeCount: wf.blueprint.nodes.length,
    groupCount: wf.blueprint.groups?.length ?? 0,
    titles: wf.blueprint.nodes.map((n) => n.title || PIPELINE_NODE_DEFS[n.moduleId]?.title || n.moduleId),
  };
}

/** Server-side check of a posted workflow. Returns the cleaned record or an error sentence. */
export function validateWorkflow(input: unknown): { ok: true; workflow: CustomWorkflow } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') return { ok: false, error: 'No workflow in the request.' };
  const wf = input as Partial<CustomWorkflow>;
  if (typeof wf.id !== 'string' || !WORKFLOW_ID_RE.test(wf.id)) return { ok: false, error: 'The workflow id is not valid.' };
  const name = cleanName(wf.name);
  if (!name) return { ok: false, error: 'Give the workflow a name.' };
  const bp = wf.blueprint;
  if (!bp || typeof bp !== 'object' || !Array.isArray(bp.nodes) || !Array.isArray(bp.connections)) {
    return { ok: false, error: 'The workflow has no cards.' };
  }
  if (bp.nodes.length === 0) return { ok: false, error: 'The workflow has no cards.' };
  if (bp.nodes.length > WORKFLOW_NODE_MAX) return { ok: false, error: `A workflow holds at most ${WORKFLOW_NODE_MAX} cards.` };
  if (bp.nodes.some((n) => !n || typeof n.id !== 'string' || typeof n.moduleId !== 'string' || !Number.isFinite(n.x) || !Number.isFinite(n.y))) {
    return { ok: false, error: 'A card in the workflow is broken.' };
  }
  const ids = new Set(bp.nodes.map((n) => n.id));
  const exposed = Array.isArray(wf.exposed)
    ? wf.exposed.filter((p) => p && ids.has(p.nodeId) && typeof p.portId === 'string' && (p.side === 'in' || p.side === 'out'))
    : [];
  const now = Date.now();
  return {
    ok: true,
    workflow: {
      id: wf.id,
      name,
      ...(typeof wf.description === 'string' && wf.description.trim() ? { description: wf.description.trim().slice(0, 400) } : {}),
      ...(typeof wf.icon === 'string' && wf.icon.length < 40 ? { icon: wf.icon } : {}),
      createdAt: Number.isFinite(wf.createdAt) ? Number(wf.createdAt) : now,
      updatedAt: now,
      keptValues: wf.keptValues === true,
      exposed,
      blueprint: { ...bp, id: wf.id, name },
    },
  };
}

// ── Insert ──────────────────────────────────────────────────────────────────

/** The blueprint to insert (name follows the workflow's current name). */
export function workflowBlueprint(wf: CustomWorkflow): Blueprint {
  return { ...wf.blueprint, id: wf.id, name: wf.name };
}

/** Width/height the inserted workflow takes (same maths as the store's grouped applyBlueprint). */
export function insertBounds(bp: Blueprint): Rect {
  const compiled = compileBlueprint(bp);
  if (!bp.groups?.length || !compiled.sourceIds) {
    const r = compiled.nodes.map((n) => ({ x: 0, y: 0, ...nodeSize(n) }));
    return { x: 0, y: 0, w: Math.max(0, ...r.map((q) => q.w)), h: r.reduce((s, q) => s + q.h, 0) };
  }
  return applyBlueprintGroups({ blueprint: bp, nodes: compiled.nodes, sourceIds: compiled.sourceIds, newId: () => 'x', sizeOf: (n) => nodeSize(n) }).bounds;
}

/** Everything already on the canvas, in scene px: every card and every plate frame (nested ones too). */
export function canvasObstacles(nodes: readonly PipelineNode[], positionOf?: (n: PipelineNode) => { x: number; y: number }): Rect[] {
  const out: Rect[] = [];
  const frames = new Map<string, Rect>();
  for (const n of nodes) {
    out.push({ ...posOf(n, positionOf), ...nodeSize(n) });
    for (const g of chainOf(n)) if (g.frame && !frames.has(g.id)) frames.set(g.id, g.frame);
  }
  return [...out, ...frames.values()];
}

/**
 * Centre (scene px) to hand to applyBlueprint so the whole workflow lands in FREE space near `center`: clear of
 * every card and plate by `margin`. The store keeps a centre whose rectangle is clear of its own (smaller)
 * obstacle set, so passing this as `focus` places the workflow exactly here.
 */
export function freeInsertCenter(args: {
  bounds: { w: number; h: number };
  obstacles: readonly Rect[];
  center: { x: number; y: number };
  view?: Rect;
  margin?: number;
  /**
   * Plate headers rise ABOVE their frame when zoomed out (W8 `--head-k`, measured 54 px at 30 %): keep that much
   * extra room above every obstacle (its own header) and below it (the new plate's header).
   */
  rise?: number;
}): { x: number; y: number } {
  const m = args.margin ?? 48;
  const rise = args.rise ?? CLUSTER_HEADER * 2;
  const padded = args.obstacles.map((r) => ({ x: r.x - m, y: r.y - m - rise, w: r.w + m * 2, h: r.h + m * 2 + rise * 2 }));
  const at = findClusterOrigin(args.center, args.bounds.w, args.bounds.h, padded, args.view);
  return { x: at.x + args.bounds.w / 2, y: at.y + args.bounds.h / 2 };
}

/**
 * Canvas ids of freshly inserted nodes, keyed by blueprint node id: compileBlueprint keeps the blueprint's node
 * order (unknown types skipped) and applyBlueprint appends them in that order.
 */
export function insertedIdMap(bp: Blueprint, before: ReadonlySet<string>, after: readonly PipelineNode[]): Map<string, string> {
  const fresh = after.filter((n) => !before.has(n.id));
  const known = bp.nodes.filter((n) => PIPELINE_NODE_DEFS[n.moduleId]);
  const map = new Map<string, string>();
  known.forEach((n, i) => { if (fresh[i] && fresh[i].type === n.moduleId) map.set(n.id, fresh[i].id); });
  return map;
}

// ── Wheel / menus ───────────────────────────────────────────────────────────

/**
 * Exposed port of a workflow that a dropped wire can plug into. `wireSide` = the side of the port the wire was
 * dragged FROM ('out' → the workflow needs an exposed input).
 */
export function wirePortFor(
  wf: Pick<CustomWorkflowSummary, 'exposed'>,
  wireType: string,
  wireSide: 'in' | 'out',
): WorkflowPort | undefined {
  const want = wireSide === 'out' ? 'in' : 'out';
  return wf.exposed.find((p) => p.side === want && (want === 'in' ? portsCompatible(wireType, p.type) : portsCompatible(p.type, wireType)));
}

/** "takes Picture · sends Picture" hint from the exposed ports. */
export function exposedHint(wf: Pick<CustomWorkflowSummary, 'exposed' | 'nodeCount'>): string {
  const ins = [...new Set(wf.exposed.filter((p) => p.side === 'in').map((p) => p.label))];
  const outs = [...new Set(wf.exposed.filter((p) => p.side === 'out').map((p) => p.label))];
  const parts = [`${wf.nodeCount} card${wf.nodeCount === 1 ? '' : 's'}`];
  if (ins.length) parts.push(`takes ${ins.slice(0, 3).join(', ')}`);
  if (outs.length) parts.push(`sends ${outs.slice(0, 3).join(', ')}`);
  return parts.join(' · ');
}

export function matchesWorkflow(wf: Pick<CustomWorkflowSummary, 'name' | 'titles' | 'description'>, q: string): boolean {
  const query = q.trim().toLowerCase();
  if (!query) return true;
  return `${wf.name} ${wf.description ?? ''} ${wf.titles.join(' ')} workflow my workflows`.toLowerCase().includes(query);
}
