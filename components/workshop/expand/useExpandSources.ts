// What an Expand Image node will process: the listed local pictures, or the
// picture wired into its Image input. Shared by the Source and Placement fields.
import { useEffect, useState } from 'react';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { listExpandSources, parseSourceLines, previewUrl, type ListResponse } from '@/lib/expand/client';
import { usableOriginPath } from '@/lib/expand/resize';

export interface PreviewSource {
  key: string;
  label: string;
  src: string;      // <img> src
  width: number;
  height: number;
  folder?: string;
  /** Absolute file path a wired picture came from (Same folder works only with one). */
  path?: string;
}

export interface ExpandSourcesState {
  status: 'empty' | 'loading' | 'ready' | 'error';
  list?: ListResponse;
  error?: string;
  sources: PreviewSource[];
  fromWire: boolean;
}

const cache = new Map<string, ListResponse>();
const inflight = new Map<string, Promise<ListResponse>>();

/** One request per distinct source list, shared by every field that asks. */
function fetchList(key: string, lines: string[], recursive: boolean, nameTemplate?: string): Promise<ListResponse> {
  const running = inflight.get(key);
  if (running) return running;
  const p = listExpandSources(lines, { recursive, nameTemplate })
    .then((list) => { cache.set(key, list); return list; })
    .finally(() => { inflight.delete(key); });
  inflight.set(key, p);
  return p;
}

function loadSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => reject(new Error('Picture failed to load'));
    img.src = src;
  });
}

export function useExpandSources(node: PipelineNode, refreshToken = 0): ExpandSourcesState {
  const lines = parseSourceLines(node.params.sources);
  const recursive = node.params.recursive === true;
  const nameTemplate = typeof node.params.nameTemplate === 'string' ? node.params.nameTemplate : undefined;
  const key = JSON.stringify({ lines, recursive, nameTemplate });

  // Wired pictures as a stable string (zustand compares by value): an import node sends all of them.
  const wired = usePipelineStore((s) => {
    const edge = s.edges.find((e) => e.to === node.id && e.toPort === 'image');
    const from = edge && s.nodes.find((n) => n.id === edge.from);
    if (!from) return '';
    const all = PIPELINE_NODE_DEFS[from.type]?.execution === 'import'
      ? from.variants.filter((x) => x.image)
      : [from.variants.find((x) => x.id === from.activeVariantId) ?? from.variants[0]].filter((x) => x?.image);
    return JSON.stringify(all.map((x) => [
      typeof x!.meta?.name === 'string' ? x!.meta.name : from.title, x!.image,
      typeof x!.meta?.path === 'string' ? x!.meta.path : typeof x!.meta?.outputPath === 'string' ? x!.meta.outputPath : '',
    ]));
  });

  const [state, setState] = useState<ExpandSourcesState>({ status: 'empty', sources: [], fromWire: false });

  useEffect(() => {
    let alive = true;
    if (lines.length > 0) {
      const hit = refreshToken === 0 ? cache.get(key) : undefined;
      const apply = (list: ListResponse) => {
        if (!alive) return;
        setState({
          status: list.files.length ? 'ready' : 'error',
          error: list.files.length ? undefined : (list.errors[0] ? `${list.errors[0].path}: ${list.errors[0].error}` : 'No pictures found here'),
          list,
          fromWire: false,
          sources: list.files.map((f) => ({
            key: f.path, label: f.name, src: previewUrl(f.path, 512), width: f.width, height: f.height, folder: f.folder,
          })),
        });
      };
      if (hit) { apply(hit); return () => { alive = false; }; }
      setState((s) => ({ ...s, status: 'loading' }));
      const timer = setTimeout(() => {
        fetchList(key, lines, recursive, nameTemplate)
          .then(apply)
          .catch((err) => {
            if (!alive) return;
            setState({ status: 'error', error: err instanceof Error ? err.message : String(err), sources: [], fromWire: false });
          });
      }, 350);
      return () => { alive = false; clearTimeout(timer); };
    }
    const list = wired ? (JSON.parse(wired) as [string, string, string][]) : [];
    if (list.length > 0) {
      Promise.all(list.slice(0, 60).map(([label, image, p], i) => loadSize(image)
        .then(({ w, h }): PreviewSource => {
          const abs = usableOriginPath(p);
          const out: PreviewSource = { key: `wire-${i}`, label, src: image, width: w, height: h };
          if (abs) { out.path = abs; out.folder = abs.replace(/[\\/][^\\/]*$/, ''); }
          return out;
        })
        .catch(() => null)))
        .then((found) => {
          if (!alive) return;
          const sources = found.filter((x): x is PreviewSource => !!x);
          setState(sources.length
            ? { status: 'ready', fromWire: true, sources }
            : { status: 'error', error: 'The wired picture could not be read', sources: [], fromWire: true });
        });
      return () => { alive = false; };
    }
    setState({ status: 'empty', sources: [], fromWire: false });
    return () => { alive = false; };
  }, [key, wired, refreshToken]); // eslint-disable-line react-hooks/exhaustive-deps

  return state;
}
