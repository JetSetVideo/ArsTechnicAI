// R19 lane CUT-UI — the pictures a Cut card will cut: every picture wired into it (an Import of N, or a card that
// hands all its versions on — `outputAll`), else the front version of the wired card. One stable string selector
// (no data URLs in the key) + a hook that loads each picture's pixel size once (meta width/height when known).
import { useEffect, useMemo, useState } from 'react';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import type { Size } from '@/lib/cut/types';
import { cutSourceOf } from '@/lib/cut/plan';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { usePipelineStore } from '@/stores/pipelineStore';

export interface CutSource {
  key: string;
  nodeId: string;
  variantId: string;
  name: string;
  src: string;
  /**
   * R19 FIX Q4: the px size of what Cut really cuts (`cutSourceOf`: an import's ORIGINAL, else the version) — the plan and
   * facts use it; the stage still SHOWS `src` (cuts are relative). 0 when unknown (the hook measures `measure`).
   */
  w: number;
  h: number;
  /** The file whose pixels are cut (the import's original when there is one) — measured when w/h are unknown. */
  measure: string;
}

const front = (n: PipelineNode): NodeVariant | undefined => n.variants.find((v) => v.id === n.activeVariantId) ?? n.variants[0];

function nameOf(src: PipelineNode, v: NodeVariant): string {
  const m = v.meta ?? {};
  const raw = typeof m.name === 'string' && m.name ? m.name : typeof v.label === 'string' && v.label ? v.label : src.title || 'picture';
  return raw.replace(/\.[a-z0-9]{2,5}$/i, '');
}

/** Pure: wired pictures in wire / version order. Exported for tests. */
export function cutSourcesOf(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): CutSource[] {
  const out: CutSource[] = [];
  for (const e of edges) {
    if (e.to !== node.id) continue;
    const src = nodes.find((n) => n.id === e.from);
    if (!src) continue;
    const all = PIPELINE_NODE_DEFS[src.type]?.execution === 'import' || !!src.outputAll;
    const list = (all ? src.variants : [front(src)]).filter((v): v is NodeVariant => !!v?.image);
    for (const v of list) {
      const cut = cutSourceOf(v);
      out.push({
        key: `${src.id}:${v.id}`, nodeId: src.id, variantId: v.id, name: nameOf(src, v), src: v.image!,
        w: cut?.w || 0, h: cut?.h || 0, measure: cut?.src || v.image!,
      });
    }
  }
  return out;
}

const sizeCache = new Map<string, Size>();
function loadSize(src: string): Promise<Size> {
  const hit = sizeCache.get(src);
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { const s = { w: img.naturalWidth || 1, h: img.naturalHeight || 1 }; sizeCache.set(src, s); resolve(s); };
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = src;
  });
}

/** Hook: the wired pictures with their sizes (measured when the meta has none). */
export function useCutSources(node: PipelineNode): CutSource[] {
  // A stable string: ids + sizes + a short hash of the src, never the data URL itself.
  const key = usePipelineStore((s) => JSON.stringify(cutSourcesOf(node, s.nodes, s.edges).map((x) => [x.key, x.w, x.h, x.src.length, x.src.slice(-24), x.measure.slice(-24)])));
  const list = useMemo(() => {
    const st = usePipelineStore.getState();
    const live = st.nodes.find((n) => n.id === node.id) ?? node;
    return cutSourcesOf(live, st.nodes, st.edges);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  useEffect(() => {
    let alive = true;
    for (const s of list) {
      if ((s.w && s.h) || sizes[s.key]) continue;
      void loadSize(s.measure).then((sz) => { if (alive && sz.w) setSizes((m) => ({ ...m, [s.key]: sz })); });
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);
  return useMemo(() => list.map((s) => (s.w && s.h ? s : { ...s, w: sizes[s.key]?.w ?? 0, h: sizes[s.key]?.h ?? 0 })), [list, sizes]);
}
