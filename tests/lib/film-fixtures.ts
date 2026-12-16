// Shared fixtures for the R13 Film suites (pure graph builders, no store).
import type { NodeVariant, PipelineEdge, PipelineNode } from '../../types/pipeline';
import { emptyFilmDoc, type FilmDoc } from '../../lib/film/model';

export function pic(id: string, name: string, extra: Partial<NodeVariant> = {}): NodeVariant {
  return { id, label: name, createdAt: 1, image: `/generated/${id}.webp`, meta: { imported: true, name }, ...extra };
}

export function video(id: string, name: string, durationSec?: number): NodeVariant {
  return {
    id, label: name, createdAt: 1, image: `/generated/${id}-poster.webp`,
    meta: { imported: true, kind: 'video', url: `/generated/${id}.mp4`, name, poster: `/generated/${id}-poster.webp`, ...(durationSec ? { durationSec } : {}) },
  };
}

export function node(id: string, type: string, variants: NodeVariant[] = [], extra: Partial<PipelineNode> = {}): PipelineNode {
  return { id, type, stage: 'visual', title: id, slot: 0, inLane: false, x: 0, y: 0, params: {}, status: 'idle', variants, ...extra };
}

/** A 3-picture Import, variants in file order (variants[0] = first file). */
export function importOf(id: string, names: string[], extra: Partial<PipelineNode> = {}): PipelineNode {
  return node(id, 'import', names.map((n, i) => pic(`${id}-p${i + 1}`, n)), { params: { kind: names.length > 1 ? 'pictures' : 'picture' }, ...extra });
}

export function film(id = 'film1', doc: FilmDoc = emptyFilmDoc()): PipelineNode {
  return node(id, 'film', [], { stage: 'assembly', params: { film: doc } });
}

export function wire(from: string, to = 'film1', fromPort = 'out', type: PipelineEdge['type'] = 'image-set'): PipelineEdge {
  return { id: `e-${from}-${to}`, from, fromPort, to, toPort: 'media', type };
}

let n = 0;
export const ids = () => `id${++n}`;
