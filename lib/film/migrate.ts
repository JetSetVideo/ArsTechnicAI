// ─────────────────────────────────────────────────────────────────────────────
// R13 Film — load-time migration (SPEC D1, D11, F-08). Pure; the store runs it inside `loadedGraph` BEFORE the graph
// is set, so it is never an undo step.
//   • every `sequence` card becomes a `film` card in place (same id/position): `clips` wires → `media`, `mix` kept,
//     `timeline` output kept. `shotlist` wires are dropped (Film has no shot-list input) and ANNOUNCED (notice).
//     The sequence's default transition (+ duration) goes onto the blocks of its wires; its other settings
//     (order mode, pacing curve, hold first/last) have no Film meaning and are dropped — announced when set.
//   • old film-strip `scenes` become entries of ONE Film (the first converted sequence, else an existing Film, else
//     a new Film to the right of the scene cards), same order, exact version (`variantId`) and duration (manual),
//     transition and note kept; each scene card gets a `media` wire when it has a picture/video output. A scene on
//     a card without one (text card) is skipped and named in the notice — never an empty block.
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineEdge, PipelineNode, SceneRef } from '@/types/pipeline';
import { portsCompatible } from '@/lib/pipeline/catalog';
import { nodeOutputs } from '@/lib/pipeline/nodePorts';
import { consistentFilmNodes } from './entries';
import {
  clipKey, emptyFilmDoc, FILM_CARD_W, FILM_MEDIA_PORT, FILM_TYPE, filmDocOf, newEntryId, withFilmDoc,
  type FilmEntry,
} from './model';

export const LEGACY_SEQUENCE_TYPE = 'sequence';

export interface FilmMigration {
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  /** Always [] after a migration that consumed scenes; the input array when there were none. */
  scenes: SceneRef[];
  changed: boolean;
  /** What the conversion could not keep (shown once as a toast by the store). */
  notice?: { title: string; detail: string };
}

export interface FilmMigrationOptions {
  newId?: () => string;
  positionOf?: (node: PipelineNode) => { x: number; y: number };
}

/** Sequence settings a Film has no place for (announced when the old card had them set). */
const DROPPED_SEQUENCE_PARAMS: Record<string, string> = {
  orderMode: 'order mode', pacingCurve: 'pacing curve', holdFirst: 'hold first', holdLast: 'hold last',
};

function convertSequence(node: PipelineNode): PipelineNode {
  const { params: _old, ...rest } = node;
  return {
    ...rest,
    type: FILM_TYPE,
    stage: 'assembly',
    title: node.title === 'Sequence' ? 'Film' : node.title,
    width: Math.max(node.width ?? 0, FILM_CARD_W),
    params: { film: emptyFilmDoc() },
  };
}

/** The old sequence's transition out of each clip, applied to the blocks its wires became. */
function sequenceTransition(node: PipelineNode): { transition: string; transitionSec?: number } | undefined {
  const t = node.params?.defaultTransition;
  if (typeof t !== 'string' || !t || t === 'cut') return undefined;
  const sec = Number(node.params?.transitionDuration);
  return { transition: t, ...(sec > 0 ? { transitionSec: sec } : {}) };
}

/** Port on `node` that can feed a Film `media` input (first picture/video output), or undefined. */
export function mediaOutputOf(node: PipelineNode): { id: string; type: PipelineEdge['type'] } | undefined {
  const port = nodeOutputs(node).find((p) => portsCompatible(p.type, 'media'));
  return port ? { id: port.id, type: port.type } : undefined;
}

export function migrateFilm(
  rawNodes: PipelineNode[],
  rawEdges: PipelineEdge[],
  rawScenes: SceneRef[] | undefined,
  opts: FilmMigrationOptions = {},
): FilmMigration {
  const scenes = Array.isArray(rawScenes) ? rawScenes : [];
  const hasSequence = rawNodes.some((n) => n.type === LEGACY_SEQUENCE_TYPE);
  if (!hasSequence && scenes.length === 0) return { nodes: rawNodes, edges: rawEdges, scenes: rawScenes ?? [], changed: false };
  const newId = opts.newId ?? newEntryId;
  const positionOf = opts.positionOf ?? ((n: PipelineNode) => ({ x: n.x ?? 0, y: n.y ?? 0 }));

  const converted = new Set<string>();
  const transitions = new Map<string, { transition: string; transitionSec?: number }>();
  const droppedSettings = new Set<string>();
  let nodes = rawNodes.map((n) => {
    if (n.type !== LEGACY_SEQUENCE_TYPE) return n;
    converted.add(n.id);
    const t = sequenceTransition(n);
    if (t) transitions.set(n.id, t);
    for (const [k, word] of Object.entries(DROPPED_SEQUENCE_PARAMS)) {
      const v = n.params?.[k];
      if (v !== undefined && v !== '' && v !== false && v !== 0 && v !== 'auto' && v !== 'linear') droppedSettings.add(word);
    }
    return convertSequence(n);
  });
  let droppedWires = 0;
  let edges = rawEdges.flatMap((e): PipelineEdge[] => {
    if (!converted.has(e.to)) return [e];
    if (e.toPort === 'clips') return [{ ...e, toPort: FILM_MEDIA_PORT }];
    if (e.toPort === 'shotlist') { droppedWires += 1; return []; }
    return [e];
  });
  const skippedScenes: string[] = [];

  if (scenes.length > 0) {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    let film = nodes.find((n) => converted.has(n.id)) ?? nodes.find((n) => n.type === FILM_TYPE);
    if (!film) {
      const sceneNodes = scenes.map((s) => byId.get(s.nodeId)).filter((n): n is PipelineNode => !!n);
      const spots = sceneNodes.map((n) => ({ ...positionOf(n), w: n.width ?? 292 }));
      const x = spots.length ? Math.max(...spots.map((s) => s.x + s.w)) + 120 : 0;
      const y = spots.length ? Math.min(...spots.map((s) => s.y)) : 0;
      film = {
        id: newId(), type: FILM_TYPE, stage: 'assembly', title: 'Film', slot: 0, inLane: false,
        x: Math.round(x), y: Math.round(y), width: FILM_CARD_W,
        params: { film: emptyFilmDoc() }, status: 'idle', variants: [],
      };
      nodes = [...nodes, film];
    }
    const filmId = film.id;
    const doc = filmDocOf(film);
    const entries: FilmEntry[] = [];
    for (const scene of scenes) {
      const source = byId.get(scene.nodeId);
      if (!source) continue;
      const out = mediaOutputOf(source);
      if (!out) { skippedScenes.push(source.title); continue; }
      if (!edges.some((e) => e.from === source.id && e.to === filmId && e.toPort === FILM_MEDIA_PORT)) {
        edges = [...edges, { id: newId(), from: source.id, fromPort: out.id, to: filmId, toPort: FILM_MEDIA_PORT, type: out.type }];
      }
      entries.push({
        id: newId(),
        source: { kind: 'node', id: source.id },
        variantId: scene.variantId,
        timing: 'manual',
        clips: { [clipKey(source.id, scene.variantId)]: { frames: Math.max(1, Math.round((Number(scene.duration) || 3) * doc.fps)) } },
        transition: scene.transition || 'cut',
        ...(scene.note ? { note: scene.note } : {}),
      });
    }
    nodes = nodes.map((n) => (n.id === filmId ? withFilmDoc(n, { ...doc, entries: [...entries, ...doc.entries] }) : n));
  }

  nodes = consistentFilmNodes(nodes, edges, newId);
  // Blocks made from a converted sequence's wires keep its transition (it used to apply between every clip).
  if (transitions.size > 0) {
    nodes = nodes.map((n) => {
      const t = transitions.get(n.id);
      if (!t) return n;
      const doc = filmDocOf(n);
      return withFilmDoc(n, { ...doc, entries: doc.entries.map((e) => (e.variantId || e.transition !== 'cut' ? e : { ...e, ...t })) });
    });
  }
  const notice = migrationNotice(droppedWires, skippedScenes, [...droppedSettings]);
  return { nodes, edges, scenes: [], changed: true, ...(notice ? { notice } : {}) };
}

function migrationNotice(droppedWires: number, skippedScenes: string[], settings: string[]): FilmMigration['notice'] {
  const lines: string[] = [];
  if (droppedWires > 0) lines.push(`${droppedWires === 1 ? 'A shot-list link was' : `${droppedWires} shot-list links were`} removed: a Film takes pictures and videos only.`);
  if (skippedScenes.length > 0) {
    lines.push(`${skippedScenes.length === 1 ? 'One scene was' : `${skippedScenes.length} scenes were`} left out because ${skippedScenes.length === 1 ? 'its card has' : 'their cards have'} no picture or video: ${skippedScenes.join(', ')}.`);
  }
  if (settings.length > 0) lines.push(`Sequence settings with no Film equivalent were dropped: ${settings.join(', ')}.`);
  return lines.length ? { title: 'Converted to Film', detail: lines.join(' ') } : undefined;
}
