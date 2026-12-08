// Light Room UI state: the rig (params.lights, one store write per gesture = one undo step)
// and the picture wired into the node's Image input.
import { useCallback, useMemo } from 'react';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { readLights, type ExistingLight, type LightSource } from '@/lib/lightroom/lights';
import { activeVariantOf } from '../LayerSystem';

export interface WiredPicture { src: string; nodeId: string; title: string }

export function useWiredPicture(nodeId: string, port: string): WiredPicture | null {
  const edge = usePipelineStore((s) => s.edges.find((e) => e.to === nodeId && e.toPort === port));
  const src = usePipelineStore((s) => (edge ? s.nodes.find((n) => n.id === edge.from) : undefined));
  return useMemo(() => {
    if (!src) return null;
    const image = activeVariantOf(src)?.image;
    return image ? { src: image, nodeId: src.id, title: src.title } : null;
  }, [src]);
}

export function useLightRoom(node: PipelineNode) {
  const setParam = usePipelineStore((s) => s.setParam);
  const raw = node.params.lights;
  const lights = useMemo(() => readLights(raw), [raw]);
  const existing: ExistingLight = node.params.existing === 'keep' || node.params.existing === 'kill' ? node.params.existing : 'reduce';
  /** Write the rig (skipped when nothing changed, so no empty undo step). */
  const commit = useCallback((next: LightSource[]) => {
    if (next === lights) return;
    if (JSON.stringify(next) === JSON.stringify(lights)) return;
    setParam(node.id, 'lights', next);
  }, [lights, node.id, setParam]);
  const set = useCallback((key: string, value: unknown) => setParam(node.id, key, value), [node.id, setParam]);
  return { lights, existing, commit, set };
}
