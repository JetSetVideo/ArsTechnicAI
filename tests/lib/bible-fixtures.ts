// R14 Character Bible test fixtures (pure graph builders, no store).
import type { NodeVariant, PipelineEdge, PipelineNode } from '../../types/pipeline';
import { emptyBible, type CharacterBible } from '../../lib/bible/model';

export const PNG = 'data:image/png;base64,iVBORw0KGgo=';

export function node(id: string, type: string, variants: NodeVariant[] = [], extra: Partial<PipelineNode> = {}): PipelineNode {
  return { id, type, stage: 'world', title: id, slot: 0, inLane: false, x: 0, y: 0, params: {}, status: 'idle', variants, ...extra };
}

export function pictures(id: string, names: string[], url = (i: number) => `/generated/${id}-p${i + 1}.webp`): PipelineNode {
  return node(id, 'import', names.map((n, i) => ({ id: `${id}-p${i + 1}`, label: n, createdAt: 1, image: url(i), meta: { imported: true, name: n } })),
    { stage: 'visual', params: { kind: names.length > 1 ? 'pictures' : 'picture' } });
}

export function audio(id: string, names: string[]): PipelineNode {
  return node(id, 'import', names.map((n, i) => ({ id: `${id}-a${i + 1}`, label: n, createdAt: 1, meta: { imported: true, name: n, kind: 'audio', url: `/generated/${id}-a${i + 1}.wav`, format: 'wav', durationSec: 12 } })),
    { stage: 'visual', params: { kind: 'audio' } });
}

export const edge = (from: string, to: string, toPort: string, type: PipelineEdge['type'] = 'image-set', fromPort = 'out'): PipelineEdge =>
  ({ id: `e-${from}-${to}-${toPort}`, from, fromPort, to, toPort, type });

/** Mara Voss, 20, three-trait identity lock, one look, 172 cm. */
export function mara(extra: Partial<CharacterBible> = {}): CharacterBible {
  return {
    ...emptyBible(),
    name: 'Mara Voss', gender: 'woman', ageYears: 20, heightCm: 172, build: 'athletic',
    identityLock: ['freckles across the nose', 'left eyebrow scar', 'green eyes'],
    looks: [{ id: 'look-a', name: 'Natural', wardrobe: 'yellow raincoat', makeup: 'none' }],
    ...extra,
  };
}

/** The old W10 Character params (no bible). */
export const LEGACY_PARAMS = {
  name: 'Mara Voss', role: 'protagonist', age: 20, gender: 'young woman', appearance: 'short silver bob, freckles',
  wardrobe: 'yellow raincoat', voiceStyle: 'natural', accent: 'soft Scottish', refs: ['/generated/a.webp', '/generated/b.webp', '/generated/c.webp'],
};
