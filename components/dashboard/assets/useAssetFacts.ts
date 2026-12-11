/**
 * Loads what the app recorded about the home library's assets (round 10, lane ASSETS):
 *   - the Workshop draft of every project that has a canvas asset in the grid (`/api/workspace/load?projectId=`),
 *     for `meta.model`, `meta.from`, wires, Expand/Resize sources, real sizes;
 *   - `public/generated/generations.json` for the old `gen_*` files;
 *   - `HEAD` on file URLs whose byte size nobody recorded.
 * Everything is cached for the page session (module scope) and indexed by the pure lib/assets/assetFacts.ts.
 * Read-only: GET/HEAD requests only.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  EMPTY_FACTS, indexFacts, nodeKeyOf, type AssetFacts, type DraftLike, type FactAsset, type GenerationEntry,
} from '@/lib/assets/assetFacts';

const drafts = new Map<string, DraftLike | null>();
const pending = new Map<string, Promise<void>>();
let generations: GenerationEntry[] | null = null;
let generationsLoad: Promise<void> | null = null;
const headBytes = new Map<string, number | null>();
const headPending = new Map<string, Promise<void>>();

function loadDraft(projectId: string): Promise<void> {
  if (drafts.has(projectId)) return Promise.resolve();
  const running = pending.get(projectId);
  if (running) return running;
  const p = fetch(`/api/workspace/load?projectId=${encodeURIComponent(projectId)}`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((data: { pipeline?: { nodes?: DraftLike['nodes']; edges?: DraftLike['edges'] } | null } | null) => {
      const pipe = data?.pipeline;
      drafts.set(projectId, pipe?.nodes ? { projectId, nodes: pipe.nodes, edges: pipe.edges ?? [] } : null);
    })
    .catch(() => { drafts.set(projectId, null); })
    .finally(() => pending.delete(projectId));
  pending.set(projectId, p);
  return p;
}

function loadGenerations(): Promise<void> {
  if (generations) return Promise.resolve();
  generationsLoad ??= fetch('/generated/generations.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((data: { generations?: GenerationEntry[] } | null) => { generations = Array.isArray(data?.generations) ? data!.generations! : []; })
    .catch(() => { generations = []; });
  return generationsLoad;
}

async function inBatches<T>(items: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(fn));
}

/** Byte size of a same-origin file URL, from its Content-Length (null when unknown). */
function loadHead(url: string): Promise<void> {
  if (headBytes.has(url)) return Promise.resolve();
  const running = headPending.get(url);
  if (running) return running;
  const p = fetch(url, { method: 'HEAD' })
    .then((r) => {
      const n = Number(r.headers.get('content-length'));
      headBytes.set(url, r.ok && Number.isFinite(n) && n > 0 ? n : null);
    })
    .catch(() => { headBytes.set(url, null); })
    .finally(() => headPending.delete(url));
  headPending.set(url, p);
  return p;
}

export interface AssetFactsState {
  facts: AssetFacts;
  loading: boolean;
  /** Byte sizes measured with HEAD, by file URL. */
  headBytes: ReadonlyMap<string, number | null>;
}

export function useAssetFacts(assets: FactAsset[]): AssetFactsState {
  const projectIds = useMemo(() => {
    const ids = new Set<string>();
    for (const a of assets) {
      const key = nodeKeyOf(a);
      if (key) ids.add(key.slice(0, key.lastIndexOf(':')));
    }
    return [...ids].sort();
  }, [assets]);
  const idsKey = projectIds.join('|');
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    void Promise.all([loadGenerations(), inBatches(projectIds, 3, loadDraft)]).then(() => {
      if (!live) return;
      setLoading(false);
      setVersion((v) => v + 1);
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  const facts = useMemo(() => {
    if (version === 0) return EMPTY_FACTS;
    const list = projectIds.map((id) => drafts.get(id)).filter((d): d is DraftLike => !!d);
    return indexFacts(list, generations ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, idsKey]);

  // File URLs with no recorded byte size: ask the server once.
  const fileUrls = useMemo(() => {
    const urls = new Set<string>();
    for (const a of assets) {
      if (a.metadata?.fileSize || a.size) continue;
      const src = a.thumbnail || '';
      if (src.startsWith('/generated/') || src.startsWith('/api/files/')) urls.add(src);
    }
    return [...urls].filter((u) => !headBytes.has(u));
  }, [assets]);
  const [headVersion, setHeadVersion] = useState(0);
  useEffect(() => {
    if (fileUrls.length === 0) return;
    let live = true;
    void inBatches(fileUrls, 4, loadHead).then(() => { if (live) setHeadVersion((v) => v + 1); });
    return () => { live = false; };
  }, [fileUrls]);

  // A new Map identity per HEAD batch so consumers re-render.
  const heads = useMemo(() => new Map(headBytes), [headVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  return { facts, loading, headBytes: heads };
}
