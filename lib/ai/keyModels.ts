// ─────────────────────────────────────────────────────────────────────────────
// R16 lane MODEL (H2 / GN-2) — "the default model follows the key".
//
//   • Free probe: GET /api/providers/google/models with the key in `x-goog-api-key` → the model ids Google LISTS for
//     the key (ListModels; free, no generation). Cached per key hash (client + server); the key is never stored,
//     logged or put in a URL. Listed ≠ proven: ListModels cannot see quota/billing, so a listed model is "listed for
//     your key"; a SUCCESSFUL run is remembered as "worked", a failed one as "failed".
//   • `defaultImageModel(served)` = the CHEAPEST Generate picture model the key serves (1K picture from words);
//     unknown (no probe yet, offline, probe refused) → FALLBACK_MODEL (today's default) — the card then says which
//     model it will use. Existing cards are never re-modelled (P5/P8): only NEW Generate cards read this.
//
// Client-safe; the server half (`listServedModels`) takes `fetch` injected so tests fake ListModels.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useSyncExternalStore } from 'react';
import { FALLBACK_MODEL, GENERATE_MODEL_IDS, MODEL_OPTIONS, NEW_CARD_ORDER, type GenerateModelId } from '@/lib/pipeline/generateModels';
import { MODEL_PRICES } from '@/lib/usage/pricing';

export const KEY_MODELS_ROUTE = '/api/providers/google/models';
export const GL_MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

/** What the app knows about one key. `served` = ids listed for the key (null = not known yet). */
export interface KeyModels {
  status: 'no-key' | 'unknown' | 'loading' | 'ready' | 'error';
  served: string[] | null;
  /** Model ids a real run with this key ANSWERED (session memory). */
  worked: string[];
  /** Model ids a real run with this key failed to reach (session memory). */
  failed: string[];
  /** Plain reason when the probe failed (never contains the key). */
  error?: string;
  /** The default for a NEW Generate card with this key. */
  defaultModel: GenerateModelId;
  /** True when `defaultModel` came from what the key serves (false = fallback, nothing known). */
  fromKey: boolean;
}

// ── Pure rules ───────────────────────────────────────────────────────────────

/** USD of one 1K picture from words (no input picture) — how "cheapest" is ranked. */
export function wordsPictureUsd(id: GenerateModelId): number {
  const p = MODEL_PRICES[MODEL_OPTIONS[id].apiModel];
  if (!p) return Infinity;
  const m = MODEL_OPTIONS[id];
  return (200 * p.input + (m.outTokens[m.defaultSize] ?? 1120) * (p.outputImage ?? 0)) / 1e6 + (p.perImage ?? 0);
}

/** Generate picture models whose API id is in `served`, cheapest first (ties: table order). */
export function servedImageModels(served: readonly string[] | null | undefined, failed: readonly string[] = []): GenerateModelId[] {
  if (!served) return [];
  const ids = new Set(served.map((s) => s.replace(/^models\//, '')));
  const bad = new Set(failed);
  return GENERATE_MODEL_IDS
    .filter((id) => ids.has(MODEL_OPTIONS[id].apiModel) && !bad.has(MODEL_OPTIONS[id].apiModel))
    .sort((a, b) => wordsPictureUsd(a) - wordsPictureUsd(b) || GENERATE_MODEL_IDS.indexOf(a) - GENERATE_MODEL_IDS.indexOf(b));
}

/**
 * R17 MODEL (GX-2): menu order for ANY list of Google API model ids — the ones the key serves (listed or worked, not
 * failed) first, then the rest; inside each part the caller's order is kept (stable). `served` null = unknown →
 * the list comes back as given. Pure.
 */
export function servedFirst(apiModels: readonly string[], served: readonly string[] | null | undefined, memory: { worked?: readonly string[]; failed?: readonly string[] } = {}): string[] {
  if (!served && !memory.worked?.length) return [...apiModels];
  const ok = new Set([...(served ?? []), ...(memory.worked ?? [])].map((s) => s.replace(/^models\//, '')));
  const bad = new Set(memory.failed ?? []);
  const isServed = (m: string) => ok.has(m) && !bad.has(m);
  return [...apiModels.filter(isServed), ...apiModels.filter((m) => !isServed(m))];
}

/**
 * The model a NEW Generate card should ask for. `served` = listed ids (null/undefined = unknown → fallback).
 * Models that WORKED for the key count as served even when the list is unknown; models that FAILED are skipped.
 */
export function defaultImageModel(served: readonly string[] | null | undefined, memory: { worked?: readonly string[]; failed?: readonly string[] } = {}): GenerateModelId {
  const known = served || memory.worked?.length ? [...(served ?? []), ...(memory.worked ?? [])] : null;
  // R17 L6: Google's order (NB3 first), never the price alone (Lite / legacy 2.5 are cheaper but not made for references).
  const usable = new Set(servedImageModels(known, memory.failed));
  return NEW_CARD_ORDER.find((id) => usable.has(id)) ?? FALLBACK_MODEL;
}

/** ListModels JSON page → ids that can generate content (the only ones Generate may call). */
export function idsFromListModels(json: unknown): { ids: string[]; next: string } {
  const j = (json && typeof json === 'object' ? json : {}) as { models?: unknown; nextPageToken?: unknown };
  const ids: string[] = [];
  for (const m of Array.isArray(j.models) ? j.models : []) {
    const methods: unknown[] = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
    // NB3 is served through the Interactions API; it is still listed with generateContent (Google: "existing
    // generateContent integrations continue to work"). Keep any id that lists a generation method.
    if (!methods.some((x) => x === 'generateContent' || x === 'createInteraction' || x === 'interactions')) continue;
    const id = String(m?.name ?? '').replace(/^models\//, '');
    if (id) ids.push(id);
  }
  return { ids, next: typeof j.nextPageToken === 'string' ? j.nextPageToken : '' };
}

/** Short stable hash of a key (FNV-1a, same family as runState's): the key itself is never kept. */
export function keyHash(apiKey: string | undefined): string {
  let h = 2166136261;
  const k = apiKey ?? '';
  for (let i = 0; i < k.length; i += 1) h = Math.imul(h ^ k.charCodeAt(i), 16777619);
  return `${(h >>> 0).toString(36)}.${k.length}`;
}

// ── Server half (route) ─────────────────────────────────────────────────────

export type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const SERVER_TTL_MS = 10 * 60 * 1000;
const SERVER_CACHE = new Map<string, { at: number; ids: string[] }>();

/**
 * R16 FIX K8 (BRK-07): the SERVER cache is shared by every caller, so it is keyed by a real digest — SHA-256 of the
 * key (Web Crypto: Node 18+, Deno; no node import, this module is client-safe). `keyHash` (32-bit FNV) stays for the
 * per-tab client memory only. null when Web Crypto is missing → the server simply does not cache.
 */
export async function serverKeyDigest(apiKey: string): Promise<string | null> {
  const subtle = (globalThis as { crypto?: { subtle?: { digest(a: string, d: Uint8Array): Promise<ArrayBuffer> } } }).crypto?.subtle;
  if (!subtle) return null;
  const buf = await subtle.digest('SHA-256', new TextEncoder().encode(apiKey));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * ListModels for a key (≤ 3 pages of 100). Free: no generation. Throws `{status, message}` (key-free) on a refusal.
 * Cached per key SHA-256 for 10 min (`now` injectable for tests).
 */
export async function listServedModels(apiKey: string, fetchImpl: FetchLike, now = Date.now()): Promise<{ ids: string[]; cached: boolean }> {
  const hash = await serverKeyDigest(apiKey);
  const hit = hash ? SERVER_CACHE.get(hash) : undefined;
  if (hit && now - hit.at < SERVER_TTL_MS) return { ids: hit.ids, cached: true };
  const ids: string[] = [];
  let token = '';
  for (let page = 0; page < 3; page += 1) {
    const url = `${GL_MODELS_URL}?pageSize=100${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`;
    const resp = await fetchImpl(url, { headers: { 'x-goog-api-key': apiKey } });
    if (!resp.ok) {
      const status = resp.status;
      const message = status === 400 || status === 401 || status === 403
        ? 'Google refused this key (check it in Settings → AI Provider).'
        : status === 429 ? 'Google is rate-limiting this key — try again in a minute.'
          : `Google could not list models (${status}).`;
      throw Object.assign(new Error(message), { status });
    }
    const page1 = idsFromListModels(await resp.json().catch(() => ({})));
    ids.push(...page1.ids);
    token = page1.next;
    if (!token) break;
  }
  const unique = [...new Set(ids)];
  if (hash) {
    SERVER_CACHE.set(hash, { at: now, ids: unique });
    if (SERVER_CACHE.size > 500) SERVER_CACHE.delete(SERVER_CACHE.keys().next().value as string);
  }
  return { ids: unique, cached: false };
}

/** Test hook. */
export function clearServerModelCache(): void { SERVER_CACHE.clear(); }

// ── Client memory (per tab, per key hash) ───────────────────────────────────

interface Entry { status: KeyModels['status']; served: string[] | null; worked: Set<string>; failed: Set<string>; error?: string; at: number }
const CLIENT = new Map<string, Entry>();
const INFLIGHT = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
let version = 0;
const emit = () => { version += 1; listeners.forEach((fn) => fn()); };
const CLIENT_TTL_MS = 30 * 60 * 1000;

const entryOf = (apiKey: string): Entry => {
  const h = keyHash(apiKey);
  let e = CLIENT.get(h);
  if (!e) { e = { status: 'unknown', served: null, worked: new Set(), failed: new Set(), at: 0 }; CLIENT.set(h, e); }
  return e;
};

/** Remember a REAL run outcome for a key (H2: successes are remembered as well as failures). */
export function noteModelOutcome(apiKey: string | undefined, apiModel: string, ok: boolean): void {
  if (!apiKey || !apiModel) return;
  const e = entryOf(apiKey);
  const id = apiModel.replace(/^models\//, '');
  const [add, drop] = ok ? [e.worked, e.failed] : [e.failed, e.worked];
  if (add.has(id) && !drop.has(id)) return;
  add.add(id);
  drop.delete(id);
  emit();
}

/** Snapshot for a key (sync; never fetches). */
export function keyModelsFor(apiKey: string | undefined): KeyModels {
  if (!apiKey) return { status: 'no-key', served: null, worked: [], failed: [], defaultModel: FALLBACK_MODEL, fromKey: false };
  const e = CLIENT.get(keyHash(apiKey));
  const worked = e ? [...e.worked] : [];
  const failed = e ? [...e.failed] : [];
  const served = e?.served ?? null;
  const fromKey = servedImageModels(served || worked.length ? [...(served ?? []), ...worked] : null, failed).length > 0;
  return {
    status: e?.status ?? 'unknown', served, worked, failed, ...(e?.error ? { error: e.error } : {}),
    defaultModel: defaultImageModel(served, { worked, failed }), fromKey,
  };
}

/** Run the free probe once per key (deduped, TTL-cached). `fetchImpl` injectable for tests. */
export function probeKeyModels(apiKey: string | undefined, fetchImpl: FetchLike = (u, i) => fetch(u, i) as never, now = Date.now()): Promise<void> {
  if (!apiKey) return Promise.resolve();
  const h = keyHash(apiKey);
  const e = entryOf(apiKey);
  if (e.status === 'ready' && now - e.at < CLIENT_TTL_MS) return Promise.resolve();
  const running = INFLIGHT.get(h);
  if (running) return running;
  e.status = 'loading';
  emit();
  const p = (async () => {
    try {
      const resp = await fetchImpl(KEY_MODELS_ROUTE, { headers: { 'x-goog-api-key': apiKey } });
      const body = (await resp.json().catch(() => ({}))) as { models?: unknown; error?: unknown };
      if (!resp.ok || !Array.isArray(body.models)) {
        e.status = 'error';
        e.error = typeof body.error === 'string' ? body.error : `Could not list models (${resp.status}).`;
      } else {
        e.status = 'ready';
        e.served = body.models.filter((m): m is string => typeof m === 'string');
        e.error = undefined;
      }
    } catch {
      e.status = 'error';
      e.error = 'Could not reach the model list (offline?).';
    } finally {
      e.at = now;
      INFLIGHT.delete(h);
      emit();
    }
  })();
  INFLIGHT.set(h, p);
  return p;
}

/** Test hook: forget every key. */
export function clearKeyModels(): void { CLIENT.clear(); INFLIGHT.clear(); activeKey = undefined; emit(); }

/** The workshop's current key (set by `useKeyModels`); read by `newGenerateModel()` at add time. Never exported. */
let activeKey: string | undefined;
/** Tell the module which key the workshop uses (useKeyModels does it; tests may call it). */
export function setActiveKey(apiKey: string | undefined): void { activeKey = apiKey || undefined; }

/**
 * H2: the `model` param for a NEW Generate card (store addNode / spawnLinkedNode / blueprint-less adds). Sync, never
 * fetches: what the last probe + run memory know for the workshop's key, else FALLBACK_MODEL.
 */
export function newGenerateModel(): GenerateModelId { return keyModelsFor(activeKey).defaultModel; }

/**
 * R18 N3: the `model` param (Google API id, as Resize stores it) for a NEW Resize card's Extend. Same rule as
 * Generate (NEW_CARD_ORDER: Nano Banana 3 first — the only pixel-exact Extend — unless the key is known not to serve
 * it); unknown key → Nano Banana 3. Existing cards are never re-modelled. Sync, never fetches.
 */
export function newResizeModel(apiKey: string | undefined = activeKey): string {
  return MODEL_OPTIONS[keyModelsFor(apiKey).defaultModel].apiModel;
}

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const snapshotCache = new Map<string, { v: number; value: KeyModels }>();

/**
 * React: what the key serves + the default for a new Generate card. Starts the free probe on mount (once per key).
 * `apiKey` = the workshop's Google key (WorkshopFlow passes it to panels as `apiKey`).
 */
export function useKeyModels(apiKey?: string): KeyModels {
  useEffect(() => { setActiveKey(apiKey); void probeKeyModels(apiKey); }, [apiKey]);
  return useSyncExternalStore(subscribe, () => {
    const k = keyHash(apiKey);
    const hit = snapshotCache.get(k);
    if (hit && hit.v === version) return hit.value;
    const value = keyModelsFor(apiKey);
    snapshotCache.set(k, { v: version, value });
    return value;
  }, () => keyModelsFor(undefined));
}

/** One line for the card/panel: which model a new card uses and why. */
export function defaultModelReason(k: KeyModels): string {
  const name = MODEL_OPTIONS[k.defaultModel].short;
  if (k.status === 'no-key') return `${name} (no Google key yet)`;
  if (k.fromKey) return k.worked.includes(MODEL_OPTIONS[k.defaultModel].apiModel) ? `${name} · worked with your key` : `${name} · listed for your key, cheapest`;
  if (k.status === 'loading') return `${name} (checking your key…)`;
  return `${name} (your key's models are not known yet)`;
}
