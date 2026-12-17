// ─────────────────────────────────────────────────────────────────────────────
// R15.2 lane INGEST (CH-9c, decision E3) + R15.2 FIX (F1, F2, F3, BRK2-05, BRK2-11) — move LEGACY data-URL pictures
// into the library.
//
//   promoteLegacyPictures(refs)              data URLs → library files (/api/import/picture, master kept; or the copy
//                                            the held-pictures recorder already made), then ONE write for the batch.
//   promoteLegacyPicture(nodeId, variantId)  the same for one picture (CONTRACT; true = the card now holds the file).
//   installLegacyPromotion(store, opts)      after load and after edits: promotes every data-URL picture of an Import
//                                            card or wired into a Character's refs (lib/pipeline/legacyPictures.ts).
//   useWaitingLine(characterId)              "1 picture waiting for the library…" / "1 picture could not be added: …"
//
// F1 — the move is a LOAD CONVERSION, not an edit: it goes through the store's `convertLoaded(fn)` (no undo step; the
//      same conversion is applied to every undo/redo snapshot, so Undo can never bring the inline data back; autosave
//      persists it). ONE toast summarises the batch ("3 pictures moved to the library"); failures are summarised once
//      and RETRIED on the next attempt in this tab (next edit, or a backed-off timer) — never given up silently.
//      Until the store has `convertLoaded` (proposal P-F1), the write falls back to ONE labelled undo step per batch.
// F2 — the move never makes anything look changed: the version keeps id/dates and records `meta.promotedFrom`
//      (`sha256:<hex>` of the inline picture); every card whose run stamp (runKey / ranKey / Film filmKey) matched
//      BEFORE the move is re-stamped against the moved graph in the same write, so Run pipeline still says nothing to do.
// F3 — identity is pictureKey = SHA-256 of the WHOLE data URL (lib/pipeline/canvasPictures.ts), never a sample.
//
// Never synchronous on load, never writes when the upload failed, never drops the data URL before the server answered.
// Mounted by components/workshop/flow/useCanvasInput.ts (browser only; vitest injects its own uploader).
// ─────────────────────────────────────────────────────────────────────────────

import { useSyncExternalStore } from 'react';
import { v4 as uuidv4 } from 'uuid';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useToastStore } from '@/stores/toastStore';
import { dataPictureHash, pictureKey } from '@/lib/pipeline/canvasPictures';
import { consistentBibleNodes } from '@/lib/pipeline/bibleSync';
import { nodeFingerprint, RAN_KEY_META, RUN_KEY_META } from '@/lib/pipeline/runQuote';
import { FILM_TYPE } from '@/lib/film/model';
import { filmLayoutOf, layoutKey } from '@/lib/film/layout';
import { BIBLE_NODE_TYPE, bibleOf } from '@/lib/bible';
import {
  failedSummary, isDataPicture, legacyPicturesToPromote, movedSummary, pictureDisplayName, waitingLine, waitingRefsOf,
  withPromotedPicture, type LibraryFile,
} from '@/lib/pipeline/legacyPictures';
import { noteUploadedPicture, refreshCanvasPictures, sharedPictureUpload, uploadedPictureUrl } from '@/hooks/useCanvasPictures';
import { uploadImportPicture } from '../nodePanels/importFlow';

// ── Status (card subtitle / panel read it) ──────────────────────────────────

export interface PromotionFailure { nodeId: string; variantId: string; name: string; reason: string; feeds: string[] }
const pending = new Set<string>();
const failures = new Map<string, PromotionFailure>();
/** Picture keys whose failure the user was already told about (a retry that fails again stays quiet). */
const toldFailures = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
const emit = () => { version += 1; listeners.forEach((l) => l()); };
const keyOf = (nodeId: string, variantId: string) => `${nodeId}\u0000${variantId}`;

export function subscribePromotions(l: () => void): () => void { listeners.add(l); return () => { listeners.delete(l); }; }
export function isPromoting(nodeId: string, variantId: string): boolean { return pending.has(keyOf(nodeId, variantId)); }
/** Failed moves of pictures wired into this Character (or of this card's own pictures). */
export function promotionFailuresFor(nodeId: string): PromotionFailure[] {
  return [...failures.values()].filter((f) => f.nodeId === nodeId || f.feeds.includes(nodeId));
}

// ── Dependencies ────────────────────────────────────────────────────────────

export interface PromoteDeps {
  /** Upload a picture file; returns what /api/import/picture answered. */
  upload: (file: File, projectId?: string) => Promise<LibraryFile>;
  /** A file already made of this data picture (recorder copy / held record), or null. */
  known: (key: string, projectId?: string | null) => Promise<string | null> | string | null;
  /** Turn a data URL into a File (browser: fetch → blob). */
  toFile: (dataUrl: string, name: string) => Promise<File>;
  /** Tell the user moves failed (default: ONE warning toast per batch). */
  notify?: (title: string, message: string) => void;
  /** Tell the user pictures moved (default: ONE info toast per batch). */
  inform?: (title: string, message: string) => void;
  newId?: () => string;
}

async function dataUrlToFile(dataUrl: string, name: string): Promise<File> {
  const blob = await (await fetch(dataUrl)).blob();
  const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  const base = /\.[a-z0-9]{2,5}$/i.test(name) ? name : `${name || 'picture'}.${ext}`;
  return new File([blob], base, { type: blob.type });
}

const timeout = <T,>(p: Promise<T>, ms: number, fallback: T) => Promise.race([p, new Promise<T>((ok) => setTimeout(() => ok(fallback), ms))]);

export const defaultPromoteDeps = (): PromoteDeps => ({
  upload: (file, projectId) => uploadImportPicture(file, projectId),
  known: async (key, projectId) => {
    const now = uploadedPictureUrl(key, projectId);
    if (now || !projectId) return now;
    // The held-pictures record of an earlier session may already hold a copy (Explorer "kept" rows): read it once.
    await timeout(refreshCanvasPictures(), 2500, []);
    return uploadedPictureUrl(key, projectId);
  },
  toFile: dataUrlToFile,
});

let deps: PromoteDeps | null = null;
const getDeps = () => (deps ??= defaultPromoteDeps());
/** Tests: inject the uploader (null = browser defaults); also forgets statuses. */
export function setPromoteDeps(next: PromoteDeps | null): void { deps = next; pending.clear(); failures.clear(); toldFailures.clear(); emit(); }

const charName = (nodes: PipelineNode[], id: string) => {
  const c = nodes.find((n) => n.id === id);
  return c ? (bibleOf(c).name.trim() || c.title || 'Character') : 'Character';
};

// ── The conversion (pure on a graph; applied to the graph now AND to every history snapshot) ──────────────────

/**
 * Characters whose wired refs only MOVED (same ref ids, URLs followed their version): keep their version's date, so a
 * card that ran on that Character (Sheet) is not made stale by a change of where the same picture lives.
 */
function keepDatesOfPureMoves(before: PipelineNode[], after: PipelineNode[]): PipelineNode[] {
  return after.map((n) => {
    if (n.type !== BIBLE_NODE_TYPE) return n;
    const old = before.find((o) => o.id === n.id);
    if (!old || old === n) return n;
    const a = bibleOf(old).refs.map((r) => r.id).join('|');
    const b = bibleOf(n).refs.map((r) => r.id).join('|');
    if (a !== b) return n;
    const oldFront = old.variants.find((v) => v.id === old.activeVariantId) ?? old.variants[0];
    if (!oldFront) return n;
    return { ...n, variants: n.variants.map((v) => (v.id === oldFront.id && v.updatedAt !== oldFront.updatedAt ? { ...v, updatedAt: oldFront.updatedAt } : v)) };
  });
}

/**
 * F2: every card whose run stamp matched its inputs BEFORE the move matches them AFTER it (runKey / ranKey for run
 * cards, filmKey for Films). Stamps that were already stale stay stale — the move never makes a stale card fresh.
 */
export function keepStampsAfterMove(before: PipelineNode[], after: PipelineNode[], edges: PipelineEdge[]): PipelineNode[] {
  if (before === after) return after;
  let changed = false;
  const next = after.map((n) => {
    const old = before.find((o) => o.id === n.id);
    const was = old?.variants[0];
    const cur = n.variants[0];
    if (!old || !was || !cur || cur.id !== was.id || !was.meta) return n;
    const wasMeta = was.meta;
    const patch: Record<string, unknown> = {};
    if (n.type === FILM_TYPE) {
      const key = wasMeta.filmKey;
      if (typeof key === 'string' && key === layoutKey(filmLayoutOf(old, before, edges))) {
        const now = layoutKey(filmLayoutOf(n, after, edges));
        if (now !== key) patch.filmKey = now;
      }
    } else {
      const stamps = [RUN_KEY_META, RAN_KEY_META].filter((k) => typeof wasMeta[k] === 'string');
      if (stamps.length) {
        const oldFp = nodeFingerprint(old, before, edges);
        const oldFpSave = nodeFingerprint(old, before, edges, { withSaveParams: true });
        for (const k of stamps) {
          const key = wasMeta[k];
          const now = key === oldFp ? nodeFingerprint(n, after, edges)
            : key === oldFpSave ? nodeFingerprint(n, after, edges, { withSaveParams: true }) : null;
          if (now && now !== key) patch[k] = now;
        }
      }
    }
    if (!Object.keys(patch).length) return n;
    changed = true;
    return { ...n, variants: n.variants.map((v, i) => (i === 0 ? { ...v, meta: { ...(v.meta ?? {}), ...patch } } : v)) };
  });
  return changed ? next : after;
}

export interface PictureMove { nodeId: string; variantId: string; dataUrl: string; file: LibraryFile; hash: string }
export type GraphConversion = (nodes: PipelineNode[], edges: PipelineEdge[]) => PipelineNode[];

/** The batch as ONE graph function (SAME array when none of its data URLs is in that graph). */
export function promotionConversion(moves: PictureMove[], newId: () => string = uuidv4): GraphConversion {
  return (nodes, edges) => {
    let moved = nodes;
    for (const m of moves) moved = withPromotedPicture(moved, m.nodeId, m.variantId, m.dataUrl, m.file, `sha256:${m.hash}`);
    if (moved === nodes) return nodes;
    const synced = keepDatesOfPureMoves(nodes, consistentBibleNodes(moved, edges, newId));
    return keepStampsAfterMove(nodes, synced, edges);
  };
}

type ConvertingStore = { convertLoaded?: (fn: GraphConversion) => boolean };

/** Does the store write promotions without an undo step (proposal P-F1 applied)? */
export function promotionIsLoadConversion(): boolean {
  return typeof (usePipelineStore.getState() as unknown as ConvertingStore).convertLoaded === 'function';
}

/** F1: write as a load conversion (no undo step) when the store can; else ONE labelled undo step (pre-P-F1 fallback). */
function writeConversion(convert: GraphConversion, label: string): boolean {
  const s = usePipelineStore.getState();
  const convertLoaded = (s as unknown as ConvertingStore).convertLoaded;
  if (typeof convertLoaded === 'function') return convertLoaded(convert);
  const next = convert(s.nodes, s.edges);
  if (next === s.nodes) return false;
  usePipelineStore.setState({ nodes: next });
  usePipelineStore.getState().labelLastEdit(label);
  return true;
}

// ── Promotion (batch) ───────────────────────────────────────────────────────

export interface PictureRef { nodeId: string; variantId: string }
export interface PromotionResult { moved: PictureRef[]; failed: PictureRef[]; skipped: PictureRef[] }

const UPLOADS_AT_ONCE = 3;

/**
 * Move these data-URL pictures into the library: upload each (or reuse a copy of the SAME content), then ONE write for
 * every picture that got a file, ONE toast for the moves and ONE for new failures. Failed pictures keep their data URL.
 */
export async function promoteLegacyPictures(refs: PictureRef[]): Promise<PromotionResult> {
  const store = usePipelineStore;
  const first = store.getState();
  const listed = legacyPicturesToPromote(first.nodes, first.edges);
  const result: PromotionResult = { moved: [], failed: [], skipped: [] };
  type Job = { ref: PictureRef; id: string; dataUrl: string; name: string; feeds: string[]; key: string };
  const work: Job[] = [];
  for (const ref of refs) {
    const node = first.nodes.find((n) => n.id === ref.nodeId);
    const v = node?.variants.find((x) => x.id === ref.variantId);
    const id = keyOf(ref.nodeId, ref.variantId);
    if (!node || !v || !isDataPicture(v.image) || pending.has(id) || work.some((w) => w.id === id)) { result.skipped.push(ref); continue; }
    const item = listed.find((p) => p.nodeId === ref.nodeId && p.variantId === ref.variantId);
    work.push({ ref, id, dataUrl: v.image, name: item?.name ?? (v.label || node.title || 'picture'), feeds: item?.feeds ?? [], key: pictureKey(v.image) });
  }
  if (!work.length) return result;
  const projectId = first.currentProjectId ?? undefined;
  const d = getDeps();
  for (const w of work) { pending.add(w.id); failures.delete(w.id); }
  emit();

  const moves: (PictureMove & { name: string })[] = [];
  const failedNow: (PromotionFailure & { key: string })[] = [];
  const one = async (w: Job) => {
    let answered: LibraryFile | null = null;
    let reason = 'the library did not answer';
    try {
      // Claim the shared upload slot FIRST (synchronously), so the held-pictures recorder waits for this job instead of
      // racing it with its own working-copy upload; the job reuses a copy that already exists (same WHOLE-content key).
      const url = await sharedPictureUpload(w.key, async () => {
        const known = await d.known(w.key, projectId);
        if (known) return known;
        try {
          answered = await d.upload(await d.toFile(w.dataUrl, w.name), projectId);
          return answered.url;
        } catch (err) {
          reason = err instanceof Error && err.message ? err.message.replace(/^.*?:\s*/, '') : reason;
          throw err;
        }
      });
      if (url) {
        noteUploadedPicture(w.key, url);
        moves.push({ ...w.ref, dataUrl: w.dataUrl, file: answered ?? { url }, hash: dataPictureHash(w.dataUrl), name: w.name });
        return;
      }
    } catch (err) {
      reason = err instanceof Error && err.message ? err.message : reason;
    } finally {
      pending.delete(w.id);
    }
    failedNow.push({ ...w.ref, name: w.name, reason, feeds: w.feeds, key: w.key });
  };
  const queue = [...work];
  await Promise.all(Array.from({ length: Math.min(UPLOADS_AT_ONCE, queue.length) }, async () => {
    for (let w = queue.shift(); w; w = queue.shift()) await one(w);
  }));

  // Failures: remembered for the status line; the user is told ONCE per picture (a retry failing again stays quiet).
  for (const f of failedNow) {
    failures.set(keyOf(f.nodeId, f.variantId), { nodeId: f.nodeId, variantId: f.variantId, name: f.name, reason: f.reason, feeds: f.feeds });
    result.failed.push({ nodeId: f.nodeId, variantId: f.variantId });
  }
  const untold = failedNow.filter((f) => !toldFailures.has(f.key));
  if (untold.length) {
    untold.forEach((f) => toldFailures.add(f.key));
    const now = store.getState();
    const title = failedSummary(untold, (c) => charName(now.nodes, c));
    const shown = untold.slice(0, 3).map((f) => `${f.name}: ${f.reason}`).join(' · ') + (untold.length > 3 ? ` · and ${untold.length - 3} more` : '');
    const message = untold.length === 1 ? shown : `${shown}. They stay on their cards and are tried again after your next change.`;
    (d.notify ?? ((t, m) => useToastStore.getState().addToast({ type: 'warning', duration: 8000, title: t, message: m })))(title, message);
  }

  // Write against the graph as it is NOW (the user may have edited, undone or switched project meanwhile).
  if (moves.length) {
    const now = store.getState();
    const wrote = !now.isLoadingProject && writeConversion(promotionConversion(moves, d.newId ?? uuidv4), movedSummary(moves.map((m) => m.name)));
    const after = store.getState().nodes;
    const landed = wrote
      ? moves.filter((m) => after.some((n) => n.id === m.nodeId && n.variants.some((v) => v.id === m.variantId && v.image === m.file.url)))
      : [];
    for (const m of moves) {
      if (landed.includes(m)) { result.moved.push({ nodeId: m.nodeId, variantId: m.variantId }); toldFailures.delete(pictureKey(m.dataUrl)); }
      else result.skipped.push({ nodeId: m.nodeId, variantId: m.variantId });
    }
    if (landed.length) {
      const names = landed.map((m) => pictureDisplayName(m.name));
      const msg = landed.length === 1
        ? `${names[0]} is now a file in the library, so it stays with this project.`
        : `${names.slice(0, 3).join(', ')}${landed.length > 3 ? ` and ${landed.length - 3} more` : ''} are now files in the library, so they stay with this project.`;
      (d.inform ?? ((t, m) => useToastStore.getState().addToast({ type: 'info', duration: 5000, title: t, message: m })))(movedSummary(landed.map((m) => m.name)), msg);
    }
  }
  emit();
  return result;
}

/**
 * Move one data-URL picture into the library (CONTRACT: `promoteLegacyPicture`).
 * true = the card now holds the file URL. false = nothing to do, changed meanwhile, or the upload failed (told once).
 */
export async function promoteLegacyPicture(nodeId: string, variantId: string): Promise<boolean> {
  return (await promoteLegacyPictures([{ nodeId, variantId }])).moved.length > 0;
}

// ── Automatic promotion (after load, after edits) ───────────────────────────

interface PromoterStore {
  getState: () => { nodes: PipelineNode[]; edges: PipelineEdge[]; isLoadingProject?: boolean; currentProjectId?: string | null };
  subscribe: (l: (s: { nodes: PipelineNode[]; edges: PipelineEdge[]; isLoadingProject?: boolean }, p: { nodes: PipelineNode[]; edges: PipelineEdge[]; isLoadingProject?: boolean }) => void) => () => void;
}

/** A failed picture is tried again at the next scan once this long has passed (BRK2-11). */
export const RETRY_GAP_MS = 2000;
/** Without any edit, failed pictures are retried on a backed-off timer: 5 s, 10 s, 20 s … capped at 5 min. */
const RETRY_TIMER_MS = 5000;
const RETRY_TIMER_MAX_MS = 5 * 60 * 1000;

/**
 * Promote every legacy data-URL picture (debounced; never during a load; one batch per scan). Moved pictures are not
 * tried again in this tab; FAILED ones are retried at the next scan after RETRY_GAP_MS (next edit) and on a backed-off
 * timer (BRK2-11). `promote` / `now` are injectable for tests. Returns the stop function.
 */
export function installLegacyPromotion(store: PromoterStore, opts: {
  delayMs?: number; promote?: (refs: PictureRef[]) => Promise<PromotionResult>; promoteDeps?: PromoteDeps; now?: () => number;
} = {}): () => void {
  if (opts.promoteDeps) deps = opts.promoteDeps;
  const done = new Set<string>();
  const failedAt = new Map<string, number>();
  const promote = opts.promote ?? promoteLegacyPictures;
  const clock = opts.now ?? Date.now;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let streak = 0;
  let running = false;
  let again = false;
  let stopped = false;
  const tag = (p: { nodeId: string; variantId: string; dataUrl: string }) => `${keyOf(p.nodeId, p.variantId)}\u0000${pictureKey(p.dataUrl)}`;
  const scan = async () => {
    if (stopped) return;
    if (running) { again = true; return; }
    const s = store.getState();
    if (s.isLoadingProject) return;
    const t = clock();
    const todo = legacyPicturesToPromote(s.nodes, s.edges)
      .filter((p) => { const k = tag(p); const at = failedAt.get(k); return !done.has(k) && (at === undefined || t - at >= RETRY_GAP_MS); });
    if (!todo.length) return;
    running = true;
    try {
      const res = await promote(todo.map((p) => ({ nodeId: p.nodeId, variantId: p.variantId }))).catch(() => null);
      const failed = new Set((res ? res.failed : todo).map((r) => keyOf(r.nodeId, r.variantId)));
      for (const p of todo) {
        const k = tag(p);
        if (failed.has(keyOf(p.nodeId, p.variantId))) failedAt.set(k, clock());
        else { done.add(k); failedAt.delete(k); }
      }
      if (failed.size) {
        streak += 1;
        if (retryTimer) clearTimeout(retryTimer);
        if (!stopped) retryTimer = setTimeout(() => { retryTimer = null; void scan(); }, Math.min(RETRY_TIMER_MS * 2 ** (streak - 1), RETRY_TIMER_MAX_MS));
      } else streak = 0;
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  };
  const schedule = () => {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void scan(); }, opts.delayMs ?? 300);
  };
  const stop = store.subscribe((state, prev) => {
    if (state.isLoadingProject) return;
    if (state.nodes === prev.nodes && state.edges === prev.edges && !prev.isLoadingProject) return;
    schedule();
  });
  schedule();
  return () => { stopped = true; stop(); if (timer) clearTimeout(timer); if (retryTimer) clearTimeout(retryTimer); };
}

/** Browser mount (idempotent across HMR). */
export function mountLegacyPromotion(): void {
  if (typeof document === 'undefined') return;
  const w = window as unknown as { __arsLegacyPromotionStop?: () => void };
  w.__arsLegacyPromotionStop?.();
  w.__arsLegacyPromotionStop = installLegacyPromotion(usePipelineStore as unknown as PromoterStore);
}

// ── UI hook ────────────────────────────────────────────────────────────────

/** Status line for a Character (or an Import card): waiting / failed pictures, '' when all are library files. */
export function useWaitingLine(nodeId: string): string {
  const waiting = usePipelineStore((s) => {
    const self = s.nodes.find((n) => n.id === nodeId);
    if (!self) return 0;
    if (self.type === BIBLE_NODE_TYPE) return waitingRefsOf(nodeId, s.nodes, s.edges).length;
    return self.variants.filter((v) => isDataPicture(v.image)).length;
  });
  useSyncExternalStore(subscribePromotions, () => version, () => 0);
  return waitingLine(waiting, promotionFailuresFor(nodeId));
}
