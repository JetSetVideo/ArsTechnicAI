// ─────────────────────────────────────────────────────────────────────────────
// R12 P1 — Write Script (`script-gen`) cards become Prompt cards. PURE.
//
// Runs on every graph that enters the store (load, sync, blueprint insert, starter seed): the card keeps its id,
// size, versions and params; its writing settings become the Prompt's AI writing mode, and its brief (logline,
// setting, genre, tone, structure, notes…) stays in params, shown and edited in the Prompt panel's AI writing
// section (PROMPT_BRIEF_FIELDS in lib/pipeline/nodes/prompt.ts). A card that still had the default title
// "Write Script" becomes "Script" (numbered when taken), so its @chip never reads like another "Prompt" card.
// Wires are re-attached to the equivalent ports, each re-attached wire typed `text`:
//   in  `scripts` / `logline` → `context` (label "Prompt", the @tag port)
//   out `script`              → `text`
//   in  `moodboard`           → dropped (a Prompt takes no pictures); `droppedWiresNotice` tells the user.
// R12 fix L7: a converted card leaves the Script lane: it becomes a free card (stage of a Prompt) at the spot where
// it was drawn (`positionOf`, given by the store), so no "Script" lane plate is drawn over the free cards.
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { portVariables } from '@/lib/pipeline/promptVars';
import { TAG_INPUT_PORT } from '@/lib/pipeline/promptTags';

export const LEGACY_SCRIPT_TYPE = 'script-gen';
const LEGACY_SCRIPT_TITLE = 'Write Script';
const CONVERTED_TITLE = 'Script';
/** Stage of a Prompt card (lib/pipeline/nodes/prompt.ts); kept here so this module stays catalog-free. */
const PROMPT_STAGE = 'visual';
const IN_PORT_MAP: Record<string, string> = { scripts: TAG_INPUT_PORT, logline: TAG_INPUT_PORT };
const OUT_PORT_MAP: Record<string, string> = { script: 'text' };

export interface MigrationOptions {
  /** Where the card is drawn now (the store's lane layout); without it a lane card keeps its lane. */
  positionOf?: (node: PipelineNode) => { x: number; y: number };
}

export interface ScriptMigration {
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  /** Cards converted. 0 = the same arrays came back. */
  migrated: number;
  /** Wires with no equivalent port (Moodboard into Write Script). */
  droppedWires: number;
  /** Titles of the converted cards that lost a wire (for the notice). */
  droppedFrom: string[];
}

/** "Script", or "Script 2", "Script 3"… when a card already has that title (case-insensitive). */
function distinctTitle(taken: Set<string>): string {
  let title = CONVERTED_TITLE;
  for (let i = 2; taken.has(title.toLowerCase()); i++) title = `${CONVERTED_TITLE} ${i}`;
  taken.add(title.toLowerCase());
  return title;
}

/** Free card at its drawn spot (R12 fix L7); unchanged placement when the spot is unknown. */
function placement(node: PipelineNode, opts: MigrationOptions): Partial<PipelineNode> {
  const at = node.x !== undefined && node.y !== undefined ? { x: node.x, y: node.y } : opts.positionOf?.(node);
  return at ? { x: at.x, y: at.y, inLane: false, stage: PROMPT_STAGE } : {};
}

function promptFromScript(node: PipelineNode, taken: Set<string>, opts: MigrationOptions): PipelineNode {
  const front = node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
  const text = typeof front?.text === 'string' ? front.text : typeof node.params.text === 'string' ? node.params.text : '';
  const mode = typeof node.params.generationMode === 'string' ? node.params.generationMode : 'generate';
  return {
    ...node,
    ...placement(node, opts),
    type: 'prompt',
    title: !node.title || node.title === LEGACY_SCRIPT_TITLE ? distinctTitle(taken) : node.title,
    params: {
      ...node.params,
      text,
      negative: typeof node.params.negative === 'string' ? node.params.negative : '',
      lists: {},
      variables: portVariables(text, '', {}),
      generationMode: mode,
    },
  };
}

/** Convert every Write Script card and its wires. Same arrays back when there is none. */
export function migrateScriptCards(nodes: PipelineNode[], edges: PipelineEdge[], opts: MigrationOptions = {}): ScriptMigration {
  const legacy = new Set(nodes.filter((n) => n.type === LEGACY_SCRIPT_TYPE).map((n) => n.id));
  if (!legacy.size) return { nodes, edges, migrated: 0, droppedWires: 0, droppedFrom: [] };
  const taken = new Set(nodes.filter((n) => !legacy.has(n.id)).map((n) => (n.title || '').toLowerCase()));
  const converted = new Map(nodes.filter((n) => legacy.has(n.id)).map((n) => [n.id, promptFromScript(n, taken, opts)]));
  const droppedFrom: string[] = [];
  let droppedWires = 0;
  const seen = new Set<string>();
  const nextEdges: PipelineEdge[] = [];
  for (const edge of edges) {
    let e = edge;
    if (legacy.has(e.to)) {
      const port = IN_PORT_MAP[e.toPort] ?? (e.toPort === TAG_INPUT_PORT ? TAG_INPUT_PORT : null);
      if (!port) {
        droppedWires += 1;
        const title = converted.get(e.to)?.title ?? '';
        if (!droppedFrom.includes(title)) droppedFrom.push(title);
        continue;
      }
      e = { ...e, toPort: port, type: 'text' };
    }
    if (legacy.has(e.from)) {
      const port = OUT_PORT_MAP[e.fromPort] ?? e.fromPort;
      e = { ...e, fromPort: port, type: 'text' };
    }
    const key = `${e.from}:${e.fromPort}>${e.to}:${e.toPort}`;
    if (seen.has(key)) continue;
    seen.add(key);
    nextEdges.push(e);
  }
  return {
    nodes: nodes.map((n) => converted.get(n.id) ?? n),
    edges: nextEdges,
    migrated: legacy.size,
    droppedWires,
    droppedFrom,
  };
}

/** The notice for wires a conversion removed (null when none). */
export function droppedWiresNotice(m: Pick<ScriptMigration, 'droppedWires' | 'droppedFrom'>): { title: string; detail: string } | null {
  if (!m.droppedWires) return null;
  const n = m.droppedWires;
  const who = m.droppedFrom.filter(Boolean).join(', ') || CONVERTED_TITLE;
  return {
    title: `${who}: ${n} picture wire${n === 1 ? '' : 's'} removed`,
    detail: 'Write Script cards are Prompt cards now, and a Prompt takes no pictures. Wire the moodboard into a Generate card instead.',
  };
}
