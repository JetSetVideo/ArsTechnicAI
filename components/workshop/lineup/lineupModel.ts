// R14 lane STUDIO-BRIDGE — lineup (CB-07), pure part: which picture of a bible stands in the lineup, who is in it,
// and the blueprint pieces that put the lineup picture (+ an optional AI pass) on the canvas.
import { BIBLE_NODE_TYPE, bibleOf, isRefStale, type CharacterBible } from '@/lib/bible';
import type { BlueprintConnection, BlueprintNode } from '@/types/blueprint';
import type { PipelineNode } from '@/types/pipeline';

export interface LineupMember { id: string; name: string; heightCm: number; url: string }

/** What /api/bibles/lineup answers. */
export interface LineupPicture {
  url: string; width: number; height: number; pxPerCm: number; baselineY: number;
  /** Measured on the composed picture (drawn figure heights), not on the planned boxes. */
  ratioError: number;
  /** Names of members whose picture does not look full-body (too wide for a standing figure). */
  notFullBody?: string[];
  items: { id?: string; name: string; heightCm: number; x: number; w: number; top: number; heightPx: number; label: string }[];
}

/**
 * The bible's lineup picture = a FULL-BODY figure (BRK-14, CB-07 "built from each bible's turnaround"): the fresh
 * turnaround front, else any fresh turnaround view, else the user's own front picture, else the hero master, else
 * the first own picture. Hero candidates (portraits, never the approved one) and face-sheet heads never stand in it.
 */
export function lineupPictureOf(bible: CharacterBible): string | undefined {
  const usable = bible.refs.filter((r) => !isRefStale(bible, r) && r.board !== 'face' && (r.board !== 'hero' || r.id === bible.heroRefId));
  const turnaround = usable.filter((r) => r.board === 'turnaround');
  const own = usable.filter((r) => r.source !== 'board');
  return turnaround.find((r) => r.tags.view === 'front')?.url
    ?? turnaround[0]?.url
    ?? own.find((r) => r.tags.view === 'front')?.url
    ?? bible.refs.find((r) => r.id === bible.heroRefId)?.url
    ?? own[0]?.url
    ?? usable[0]?.url;
}

/** Lineup members from bible cards (canvas order); `missing` names the cards without a height or a picture. */
export function lineupMembersOf(nodes: PipelineNode[], only?: ReadonlySet<string>): { members: LineupMember[]; missing: string[] } {
  const members: LineupMember[] = [];
  const missing: string[] = [];
  for (const n of nodes) {
    if (n.type !== BIBLE_NODE_TYPE || (only && !only.has(n.id))) continue;
    const bible = bibleOf(n);
    const name = bible.name || n.title || 'Character';
    const url = lineupPictureOf(bible);
    if (!bible.heightCm || !url) { missing.push(`${name} (${!bible.heightCm ? 'no height' : 'no picture'})`); continue; }
    members.push({ id: n.id, name, heightCm: bible.heightCm, url });
  }
  return { members, missing };
}

export async function makeLineupPicture(members: LineupMember[], opts: { projectId?: string; title?: string } = {}): Promise<LineupPicture> {
  const resp = await fetch('/api/bibles/lineup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(opts.projectId ? { 'x-ars-project': opts.projectId } : {}) },
    body: JSON.stringify({ members, title: opts.title }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || `Lineup failed (${resp.status})`);
  return data as LineupPicture;
}

/** Blueprint node of the Lineup picture (an Import that gets the picture as its version on insert). */
export function lineupBlueprintNode(id: string, pic: Pick<LineupPicture, 'url' | 'width' | 'height'>, x: number, y: number): BlueprintNode {
  return { id, moduleId: 'import', x, y, title: 'Lineup', parameters: { kind: 'picture', file: pic.url, lineup: { width: pic.width, height: pic.height } } };
}

/**
 * Optional AI pass (paid, priced by the normal Run quote): Prompt + Generate 21:9 fed the free lineup picture and
 * every bible — nothing runs until the user presses Run and confirms the price.
 */
export function aiPassBlueprint(lineupId: string, characterIds: string[], names: string[], x: number, y: number): { nodes: BlueprintNode[]; connections: BlueprintConnection[] } {
  const promptId = `${lineupId}-ai-prompt`;
  const genId = `${lineupId}-ai`;
  const text = `Redraw this height lineup as one clean full-body picture of ${names.join(', ')} standing side by side on one floor line. Keep every figure exactly as tall as in the lineup picture, in the same order, with the same height labels.`;
  return {
    nodes: [
      { id: promptId, moduleId: 'prompt', x, y, title: 'Lineup · AI pass brief', parameters: { text } },
      { id: genId, moduleId: 'generate', x: x + 380, y, title: 'Lineup · AI pass', parameters: { mode: 'image', aspectRatio: '21:9' } },
    ],
    connections: [
      { id: `${genId}-p`, fromNodeId: promptId, fromPort: 'text', toNodeId: genId, toPort: 'prompt' },
      { id: `${genId}-l`, fromNodeId: lineupId, fromPort: 'out', toNodeId: genId, toPort: 'pictures' },
      ...characterIds.map((c, i) => ({ id: `${genId}-c${i}`, fromNodeId: c, fromPort: 'character', toNodeId: genId, toPort: 'characters' })),
    ],
  };
}
