// R15 CH-3 — the Character's "Full prompt": the EXACT text a Character Sheet sends (`sheetPlan`, the same function the
// Sheet runner and the Run quote use), split into one chip per part. Pure (no React, no store) so tests read it.
//
// Source of the text: the first Character Sheet this Character drives (its first `character` wire), else a new
// Sheet with default settings ("what a Sheet would send"). The parts are rebuilt with the same bible compiler
// (`compileBible`) and joined back; when the join is not byte-identical to `sheetPlan().prompt`, the view falls back
// to ONE part holding the exact prompt — the shown text is never an approximation.
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import {
  CHARACTER_SHEET_TYPE, SHEET_LAYOUTS, sheetPlan, sheetStyle, sheetWiresFromGraph,
} from '@/lib/pipeline/runners/characterSheet';
import { bibleOf, compileBible, refsLine, type BibleRequest, type Intensity, type PhraseKey } from '@/lib/bible';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import type { BibleSectionKey } from './bibleSections';
import { cardName } from '@/lib/pipeline/nodeDisplay';

export type PromptPartKey = PhraseKey | 'refs' | 'sheet' | 'prompt';
export interface PromptPart { key: PromptPartKey; label: string; text: string; section?: BibleSectionKey }
export interface CharacterPromptView {
  /** 'sheet' = a wired Character Sheet's own request; 'preview' = a new Sheet with default settings. */
  source: 'sheet' | 'preview';
  sheetId?: string;
  sheetTitle?: string;
  /** R15.2 E7: the Sheet card's name as the user sees it (card header / Explorer), for the block's title. */
  sheetName?: string;
  prompt: string;
  negative: string;
  parts: PromptPart[];
  /** false = parts could not be rebuilt exactly; `parts` is then the single exact prompt. */
  split: boolean;
  pictures: number;
}

const LABELS: Record<PromptPartKey, string> = {
  refs: 'References', sheet: 'Sheet', identity: 'Identity', scale: 'Body and scale', look: 'Look', view: 'View',
  expression: 'Expression', light: 'Light', style: 'Style', layout: 'Layout', prompt: 'Prompt',
};
const SECTION: Partial<Record<PromptPartKey, BibleSectionKey>> = {
  refs: 'refs', identity: 'identity', scale: 'body', look: 'looks', style: 'style',
};

const INTENSITY: Record<string, Intensity> = { subtle: 1, moderate: 2, strong: 3, extreme: 3 };
const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/** The bible request a Sheet asks for (mirrors sheetPlan; any drift is caught by the exact-join check). */
function sheetRequest(p: Record<string, unknown>): BibleRequest {
  const shape = SHEET_LAYOUTS[str(p.layout)] ?? SHEET_LAYOUTS.turnaround;
  const pose = str(p.pose);
  const emotion = str(p.emotion);
  return {
    ...shape.request,
    ...(emotion && (emotion !== 'neutral' || str(p.layout) !== 'expressions') ? { expression: { id: emotion, intensity: INTENSITY[str(p.emotionIntensity)] ?? 2 } } : {}),
    layout: `${shape.layout}${pose ? `. Pose: ${pose}` : ''}. Neutral background, consistent identity across views`,
    model: str(p.model) || undefined,
  };
}

/** The first Sheet whose (first) Character wire comes from this card. */
export function drivenSheet(characterId: string, nodes: PipelineNode[], edges: PipelineEdge[]): PipelineNode | undefined {
  for (const e of edges) {
    if (e.from !== characterId || e.toPort !== 'character') continue;
    const sheet = nodes.find((n) => n.id === e.to && n.type === CHARACTER_SHEET_TYPE);
    if (!sheet) continue;
    const first = edges.find((x) => x.to === sheet.id && x.toPort === 'character');
    if (first?.from === characterId) return sheet;
  }
  return undefined;
}

export function characterPromptView(character: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): CharacterPromptView {
  const sheet = drivenSheet(character.id, nodes, edges);
  const def = PIPELINE_NODE_DEFS[CHARACTER_SHEET_TYPE];
  const sheetNode: PipelineNode = sheet ?? {
    id: '__preview-sheet', type: CHARACTER_SHEET_TYPE, stage: def?.stage ?? 'assets', title: def?.title ?? 'Character Sheet',
    slot: 0, params: def ? defaultParams(def) : {}, status: 'idle', variants: [],
  } as PipelineNode;
  const wires = sheet
    ? sheetWiresFromGraph(sheet, nodes, edges)
    : { character: character, style: undefined, face: undefined, graph: { nodes, edges } };
  const plan = sheetPlan(sheetNode, wires);

  const { style } = sheetStyle(sheetNode.params, wires.style);
  const compiled = compileBible(bibleOf(character), sheetRequest(sheetNode.params ?? {}), style);
  const raw: { key: PromptPartKey; text: string }[] = [
    { key: 'refs', text: refsLine(plan.pictures) },
    { key: 'sheet', text: 'Character reference sheet.' },
    ...compiled.phrases.map((p) => ({ key: p.key as PromptPartKey, text: p.text })),
  ];
  const rebuilt: PromptPart[] = raw.filter((p) => p.text).map((p) => {
    const section = SECTION[p.key];
    return section ? { ...p, label: LABELS[p.key], section } : { ...p, label: LABELS[p.key] };
  });
  const split = rebuilt.map((p) => p.text).join(' ') === plan.prompt;
  return {
    source: sheet ? 'sheet' : 'preview',
    ...(sheet ? { sheetId: sheet.id, sheetTitle: sheet.title, sheetName: cardName(sheet) } : {}),
    prompt: plan.prompt,
    negative: plan.negative,
    parts: split ? rebuilt : [{ key: 'prompt', label: LABELS.prompt, text: plan.prompt }],
    split,
    pictures: plan.pictures.length,
  };
}
