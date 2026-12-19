// R16 FIX K5 (lane FACE, ADV-01/11): the names the next Generate run REALLY writes into the Library, for the card face
// and the panel output line. The server resolves them (GET /api/pipeline/next-names → lane SAFE's `nextFreeNames`:
// `{v}`, a taken name → `_2`); this module caches one answer per name set and refreshes after every save.
//
// - One cache entry per stem list (JSON key). Entries remember the library "epoch" they were read at; the epoch moves
//   when any card gets a new version (a save happened), on window focus (files may change outside the app) and on
//   `refreshNextNames()`. A stale entry keeps showing its last answer until the fresh one arrives (no flicker back to
//   the guess).
// - A refused answer (403 not the owner, offline) caches `null`: the line then keeps the plan's guess and says so.
// - Requests are debounced (typing a name template) and deduplicated (several cards with the same names).
import React from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { checkedNamesFrom, nextNamesQuery, type CheckedNames, type OutputLinePlan } from '@/lib/files/outputName';

export const NEXT_NAMES_URL = '/api/pipeline/next-names';
export const NEXT_NAMES_DEBOUNCE_MS = 200;

interface Entry { names: CheckedNames | null; epoch: number; pending: boolean }
const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();
let epoch = 0;
let version = 0;
const MAX_ENTRIES = 200;

function emit(): void { version += 1; listeners.forEach((fn) => fn()); }
function subscribe(fn: () => void): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }
const snapshot = (): number => version;

/** Every cached answer is stale from now on (the next render asks again). */
export function refreshNextNames(): void { epoch += 1; emit(); }

/** Test hook. */
export function resetNextNames(): void { cache.clear(); epoch = 0; emit(); }

export function nextNamesUrl(stems: readonly string[]): string {
  return `${NEXT_NAMES_URL}?stems=${encodeURIComponent(JSON.stringify(stems))}`;
}

/** Ask the server once for `query` (deduplicated per key + epoch). Resolves when the cache holds the answer. */
export async function loadNextNames(query: { stems: string[]; lastAt: number }, f: typeof fetch = fetch): Promise<CheckedNames | null> {
  const key = JSON.stringify(query.stems);
  const hit = cache.get(key);
  if (hit && (hit.pending || hit.epoch === epoch)) return hit.names;
  const at = epoch;
  cache.set(key, { names: hit?.names ?? null, epoch: hit?.epoch ?? -1, pending: true });
  let names: CheckedNames | null = null;
  try {
    const resp = await f(nextNamesUrl(query.stems), { headers: { accept: 'application/json' } });
    if (resp.ok) names = checkedNamesFrom(query, ((await resp.json()) as { names?: unknown })?.names);
  } catch { names = null; }
  cache.delete(key); // re-insert = newest (the map is an LRU by insertion order)
  cache.set(key, { names, epoch: at, pending: false });
  while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
  emit();
  return names;
}

/** Cached answer for a stem list (stale answers included), or null. */
export function cachedNextNames(stems: readonly string[] | null | undefined): CheckedNames | null {
  if (!stems?.length) return null;
  return cache.get(JSON.stringify(stems))?.names ?? null;
}

// A new version anywhere = a file was saved (or undo/redo moved versions): names may be taken now.
let lastSaves = '';
let watching = false;
function watchSaves(): void {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  const sig = (): string => {
    let s = '';
    for (const n of usePipelineStore.getState().nodes) if (n.type === 'generate' && n.variants.length) s += `${n.id}:${n.variants[0].id};`;
    return s;
  };
  lastSaves = sig();
  usePipelineStore.subscribe((st, prev) => {
    if (st.nodes === prev.nodes) return;
    const next = sig();
    if (next !== lastSaves) { lastSaves = next; refreshNextNames(); }
  });
  window.addEventListener('focus', () => refreshNextNames());
}

/**
 * The checked first / last names for this plan (null until the server answered, for other folders, for non-owners).
 * Pass the result as `outputLine(plan, params, checked)`.
 */
export function useCheckedNames(plan: OutputLinePlan, params: Record<string, unknown> | undefined): CheckedNames | null {
  React.useSyncExternalStore(subscribe, snapshot, snapshot);
  const query = React.useMemo(() => nextNamesQuery(plan, params ?? {}), [plan, params]);
  const key = query ? JSON.stringify(query.stems) : '';
  const entry = key ? cache.get(key) : undefined;
  const stale = !!query && (!entry || (!entry.pending && entry.epoch !== epoch));
  const asked = React.useRef(false);
  React.useEffect(() => {
    watchSaves();
    if (!stale || !query) return undefined;
    // First ask of this card: now; a changed set (typing a template) or a refresh: debounced.
    const wait = asked.current ? NEXT_NAMES_DEBOUNCE_MS : 0;
    asked.current = true;
    const t = window.setTimeout(() => { void loadNextNames(query); }, wait);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, stale]);
  return entry?.names ?? null;
}
