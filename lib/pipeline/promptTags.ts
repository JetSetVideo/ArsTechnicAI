// ─────────────────────────────────────────────────────────────────────────────
// R12 lane PROMPT — @tags on the graph. PURE: no store, no catalog values (promptVars imports this module).
//
// An @tag `@{script:<cardId>}` (storage name kept from Write Script) stands for the whole text of another card
// wired into the Prompt's `context` input (label "Prompt"). Wired ⇔ tagged: wiring a card adds its tag at the end
// of the text, unwiring removes it, deleting a chip unwires it (ScriptTagEditor). Expansion is recursive and
// cycle-safe (`expandTagsTree`); the tree keeps each part's source card for Unroll.
// ─────────────────────────────────────────────────────────────────────────────

import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { CHARACTER_TYPE, characterFill } from '@/lib/pipeline/characterRefs';
import {
  expandTagsTree, parseScriptSegments, syncScriptTagsWithParents, tagTreeText,
  type TagSource, type TagTreePart,
} from '@/lib/pipeline/scriptComposition';

/** Input port whose wires are the @tag sources (Prompt). The legacy Write Script port `scripts` is migrated to it. */
export const TAG_INPUT_PORT = 'context';
/** Card types that own @tags in their text. */
export const TAG_OWNER_TYPES: ReadonlySet<string> = new Set(['prompt']);

function frontVariant(node: PipelineNode): NodeVariant | undefined {
  return node.variants?.find((v) => v.id === node.activeVariantId) ?? node.variants?.[0];
}

/** The raw words a card contributes when tagged (its own @tags not yet expanded). */
export function tagSourceText(node: PipelineNode): string {
  if (node.type === CHARACTER_TYPE) return characterFill(node);
  const v = frontVariant(node);
  if (typeof v?.text === 'string') return v.text;
  if (node.type === 'prompt' && typeof node.params?.text === 'string') return node.params.text;
  return '';
}

/** Resolver for `expandTagsTree` over a node list. */
export function tagResolver(nodes: readonly PipelineNode[]): (id: string) => TagSource | undefined {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return (id) => {
    const n = byId.get(id);
    return n ? { title: n.title || n.type, text: tagSourceText(n) } : undefined;
  };
}

/** Cards wired into `nodeId`'s tag port, in wire order, unique. */
export function tagParentIds(nodeId: string, edges: readonly PipelineEdge[]): string[] {
  const ids: string[] = [];
  for (const e of edges) if (e.to === nodeId && e.toPort === TAG_INPUT_PORT && !ids.includes(e.from)) ids.push(e.from);
  return ids;
}

/** The expansion tree + final text of any raw text owned by `rootId`. */
export function expandText(raw: string, nodes: readonly PipelineNode[], rootId?: string): { parts: TagTreePart[]; text: string } {
  const parts = expandTagsTree(raw, tagResolver(nodes), rootId);
  return { parts, text: tagTreeText(parts) };
}

/** Ids tagged in a text (unique, in order). */
export function taggedIds(raw: string): string[] {
  const out: string[] = [];
  for (const seg of parseScriptSegments(raw)) if (seg.kind === 'ref' && !out.includes(seg.nodeId)) out.push(seg.nodeId);
  return out;
}

export interface TagChipInfo {
  nodeId: string;
  /** Card title, or '' when the card no longer exists. */
  title: string;
  /** Stage of the source card (UI maps it to the card colour); undefined when missing. */
  stage?: string;
  missing: boolean;
}

/** What a chip shows for `@{script:<id>}`: the card's title and stage, or a missing-card flag. */
export function tagChip(id: string, nodes: readonly PipelineNode[]): TagChipInfo {
  const n = nodes.find((x) => x.id === id);
  return n ? { nodeId: id, title: n.title || n.type, stage: n.stage, missing: false } : { nodeId: id, title: '', missing: true };
}

/** Tag ids in `raw` whose card is not on the canvas (shown as red "missing card" chips, skipped when sent). */
export function missingTagIds(raw: string, nodes: readonly PipelineNode[]): string[] {
  const ids = new Set(nodes.map((n) => n.id));
  return taggedIds(raw).filter((id) => !ids.has(id));
}

/**
 * R12 L3: a version written by a Prompt's AI writing RUN (Run pipeline / card Run). It is the card's OUTPUT; the
 * card's own words (the brief, with its @tags) stay in `params.text`, so a later run reads the same brief and
 * "Everything is up to date" holds until the brief, the settings or a tagged card change.
 */
export function isWrittenOutput(v: NodeVariant | undefined): boolean {
  return v?.meta?.aiOutput === true;
}

/** The words the user edits on a Prompt: its brief when the front version is an AI output, else the front text. */
export function promptBrief(node: PipelineNode): string {
  if (isWrittenOutput(frontVariant(node))) return typeof node.params?.text === 'string' ? node.params.text : '';
  return tagSourceText(node);
}

/** Write the brief of a Prompt node (params.text, and the front version unless it is an AI output). */
function withPromptText(node: PipelineNode, text: string): PipelineNode {
  const front = frontVariant(node);
  const touchFront = !!front && !isWrittenOutput(front);
  if (node.params?.text === text && (!touchFront || front!.text === text)) return node;
  return {
    ...node,
    params: { ...node.params, text },
    variants: touchFront ? node.variants.map((v) => (v.id === front!.id ? { ...v, text } : v)) : node.variants,
  };
}

/**
 * Keep every Prompt's @tags equal to its wired tag sources: newly wired cards get a tag (in place of a typed
 * `@Title`, else at the end), tags of unwired cards go with their separator. Tags to cards that no longer exist
 * are KEPT (red "missing card" chip; the user removes them). Same array back when nothing changed.
 */
export function syncPromptTags(nodes: PipelineNode[], edges: readonly PipelineEdge[]): PipelineNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const opts = {
    keep: (id: string) => !byId.has(id),
    titleOf: (id: string) => byId.get(id)?.title || undefined,
  };
  let changed = false;
  const next = nodes.map((node) => {
    if (!TAG_OWNER_TYPES.has(node.type)) return node;
    const raw = promptBrief(node);
    const parents = tagParentIds(node.id, edges);
    if (!parents.length && !taggedIds(raw).length) return node;
    const synced = syncScriptTagsWithParents(raw, parents, opts);
    if (synced === raw) return node;
    const out = withPromptText(node, synced);
    if (out !== node) changed = true;
    return out;
  });
  return changed ? next : nodes;
}

export interface TagCandidate {
  nodeId: string;
  title: string;
  stage?: string;
  /** Already wired into the Prompt input (tagging it only places the chip). */
  wired: boolean;
}

/** Cards downstream of `nodeId` (tagging one of them would close a loop). */
function downstreamOf(nodeId: string, edges: readonly PipelineEdge[]): Set<string> {
  const out = new Set<string>();
  const queue = [nodeId];
  while (queue.length) {
    const id = queue.pop()!;
    for (const e of edges) if (e.from === id && !out.has(e.to)) { out.add(e.to); queue.push(e.to); }
  }
  return out;
}

/**
 * NB-05: what typing `@query` in a Prompt offers — wired tag sources first, then every other Prompt card on the
 * canvas, filtered by title (accent- and case-insensitive prefix/word match). Cards downstream of the Prompt are
 * left out (the wire would make a loop), and so is the Prompt itself.
 */
export function tagCandidates(nodeId: string, nodes: readonly PipelineNode[], edges: readonly PipelineEdge[], query = ''): TagCandidate[] {
  const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const q = fold(query.trim());
  const wired = tagParentIds(nodeId, edges);
  const blocked = downstreamOf(nodeId, edges);
  const matches = (title: string) => !q || fold(title).split(/[\s·—-]+/).some((w) => w.startsWith(q)) || fold(title).startsWith(q);
  const out: TagCandidate[] = [];
  for (const id of wired) {
    const n = nodes.find((x) => x.id === id);
    if (n && matches(n.title || n.type)) out.push({ nodeId: id, title: n.title || n.type, stage: n.stage, wired: true });
  }
  for (const n of nodes) {
    if (n.id === nodeId || wired.includes(n.id) || blocked.has(n.id) || !TAG_OWNER_TYPES.has(n.type)) continue;
    if (matches(n.title || n.type)) out.push({ nodeId: n.id, title: n.title || n.type, stage: n.stage, wired: false });
  }
  return out;
}
