// ─────────────────────────────────────────────────────────────────────────────
// R15.2 lane INGEST (CH-9c, decision E3) — move LEGACY data-URL pictures into the library, once.
//
//   promoteLegacyPicture(nodeId, variantId)  data URL → library file (/api/import/picture, master kept; or the copy the
//                                            held-pictures recorder already made) → the version is rewritten to the
//                                            file URL in ONE labelled undo step "Saved <file> to the library". The wired
//                                            Character ref is added / follows in the SAME write (bible sync), keeping
//                                            its id; a pure URL move keeps the Character version's date, so cards that
//                                            ran on it (Sheet) stay up to date.
//   installLegacyPromotion(store, deps)      after load and after edits: promotes every data-URL picture of an Import
//                                            card or wired into a Character's refs (lib/pipeline/legacyPictures.ts).
//                                            Each picture is tried ONCE per tab (an Undo of the move is respected).
//   useWaitingLine(characterId)              "1 picture waiting for the library…" / "1 picture could not be added: …"
//
// Never synchronous on load, never writes when the upload failed, never drops the data URL before the server answered.
// Mounted by components/workshop/flow/useCanvasInput.ts (browser only; vitest injects its own uploader).
// ─────────────────────────────────────────────────────────────────────────────

import { useSyncExternalStore } from 'react';
import { v4 as uuidv4 } from 'uuid';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useToastStore } from '@/stores/toastStore';
import { pictureKey } from '@/lib/pipeline/canvasPictures';
import { consistentBibleNodes } from '@/lib/pipeline/bibleSync';
import { BIBLE_NODE_TYPE, bibleOf } from '@/lib/bible';
import {
  isDataPicture, legacyPicturesToPromote, waitingLine, waitingRefsOf, withPromotedPicture, type LibraryFile,
} from '@/lib/pipeline/legacyPictures';
import { noteUploadedPicture, refreshCanvasPictures, sharedPictureUpload, uploadedPictureUrl } from '@/hooks/useCanvasPictures';
import { uploadImportPicture } from '../nodePanels/importFlow';

// ── Status (card subtitle / panel read it) ──────────────────────────────────

export interface PromotionFailure { nodeId: string; variantId: string; name: string; reason: string; feeds: string[] }
const pending = new Set<string>();
const failures = new Map<string, PromotionFailure>();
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

// ── One promotion ───────────────────────────────────────────────────────────

export interface PromoteDeps {
  /** Upload a picture file; returns what /api/import/picture answered. */
  upload: (file: File, projectId?: string) => Promise<LibraryFile>;
  /** A file already made of this data picture (recorder copy / held record), or null. */
  known: (key: string, projectId?: string | null) => Promise<string | null> | string | null;
  /** Turn a data URL into a File (browser: fetch → blob). */
  toFile: (dataUrl: string, name: string) => Promise<File>;
  /** Tell the user a move failed (default: one warning toast). */
  notify?: (title: string, message: string) => void;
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
export function setPromoteDeps(next: PromoteDeps | null): void { deps = next; pending.clear(); failures.clear(); emit(); }

const charName = (nodes: PipelineNode[], id: string) => {
  const c = nodes.find((n) => n.id === id);
  return c ? (bibleOf(c).name.trim() || c.title || 'Character') : 'Character';
};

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
 * Move one data-URL picture into the library and rewrite its version (CONTRACT: `promoteLegacyPicture`).
 * true = the card now holds the file URL. false = nothing to do, changed meanwhile, or the upload failed (told once).
 */
export async function promoteLegacyPicture(nodeId: string, variantId: string): Promise<boolean> {
  const store = usePipelineStore;
  const first = store.getState();
  const node = first.nodes.find((n) => n.id === nodeId);
  const v = node?.variants.find((x) => x.id === variantId);
  if (!node || !v || !isDataPicture(v.image)) return false;
  const id = keyOf(nodeId, variantId);
  if (pending.has(id)) return false;
  const dataUrl = v.image;
  const item = legacyPicturesToPromote(first.nodes, first.edges).find((p) => p.nodeId === nodeId && p.variantId === variantId);
  const name = item?.name ?? (v.label || node.title || 'picture');
  const feeds = item?.feeds ?? [];
  const projectId = first.currentProjectId ?? undefined;
  const d = getDeps();
  const key = pictureKey(dataUrl);
  pending.add(id); failures.delete(id); emit();
  let file: LibraryFile | null = null;
  let reason = 'the library did not answer';
  try {
    // Claim the shared upload slot FIRST (synchronously), so the held-pictures recorder waits for this job instead of
    // racing it with its own working-copy upload; the job reuses a copy the record already has.
    let answered: LibraryFile | null = null;
    const url = await sharedPictureUpload(key, async () => {
      const known = await d.known(key, projectId);
      if (known) return known;
      try {
        answered = await d.upload(await d.toFile(dataUrl, name), projectId);
        return answered.url;
      } catch (err) {
        reason = err instanceof Error && err.message ? err.message.replace(/^.*?:\s*/, '') : reason;
        throw err;
      }
    });
    if (url) {
      file = answered ?? { url };
      noteUploadedPicture(key, url);
    }
  } catch (err) {
    reason = err instanceof Error && err.message ? err.message : reason;
  } finally {
    pending.delete(id);
  }
  if (!file) {
    failures.set(id, { nodeId, variantId, name, reason, feeds });
    emit();
    const now = store.getState();
    const title = feeds.length
      ? `1 picture could not be added to ${feeds.map((c) => charName(now.nodes, c)).join(', ')}`
      : `Could not save ${name} to the library`;
    (d.notify ?? ((t, m) => useToastStore.getState().addToast({ type: 'warning', duration: 8000, title: t, message: m })))(title, `${name}: ${reason}`);
    return false;
  }
  // Write against the graph as it is NOW (the user may have edited, undone or switched project meanwhile).
  const now = store.getState();
  if (now.isLoadingProject) { emit(); return false; }
  const moved = withPromotedPicture(now.nodes, nodeId, variantId, dataUrl, file);
  if (moved === now.nodes) { emit(); return false; }
  const synced = keepDatesOfPureMoves(now.nodes, consistentBibleNodes(moved, now.edges, d.newId ?? uuidv4));
  const fileName = file.url.split('/').pop() || name;
  store.setState({ nodes: synced });
  store.getState().labelLastEdit(`Saved ${fileName} to the library`);
  emit();
  return true;
}

// ── Automatic promotion (after load, after edits) ───────────────────────────

interface PromoterStore {
  getState: () => { nodes: PipelineNode[]; edges: PipelineEdge[]; isLoadingProject?: boolean; currentProjectId?: string | null };
  subscribe: (l: (s: { nodes: PipelineNode[]; edges: PipelineEdge[]; isLoadingProject?: boolean }, p: { nodes: PipelineNode[]; edges: PipelineEdge[]; isLoadingProject?: boolean }) => void) => () => void;
}

/**
 * Promote every legacy data-URL picture once (per tab). Debounced; never during a load. Returns the stop function.
 * `promote` is injectable for tests.
 */
export function installLegacyPromotion(store: PromoterStore, opts: { delayMs?: number; promote?: (nodeId: string, variantId: string) => Promise<boolean>; promoteDeps?: PromoteDeps } = {}): () => void {
  if (opts.promoteDeps) deps = opts.promoteDeps;
  const tried = new Set<string>();
  const promote = opts.promote ?? promoteLegacyPicture;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let again = false;
  const scan = async () => {
    if (running) { again = true; return; }
    const s = store.getState();
    if (s.isLoadingProject) return;
    const todo = legacyPicturesToPromote(s.nodes, s.edges).filter((p) => !tried.has(`${keyOf(p.nodeId, p.variantId)}\u0000${pictureKey(p.dataUrl)}`));
    if (!todo.length) return;
    running = true;
    try {
      for (const p of todo) {
        tried.add(`${keyOf(p.nodeId, p.variantId)}\u0000${pictureKey(p.dataUrl)}`);
        await promote(p.nodeId, p.variantId).catch(() => false);
      }
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void scan(); }, opts.delayMs ?? 300);
  };
  const stop = store.subscribe((state, prev) => {
    if (state.isLoadingProject) return;
    if (state.nodes === prev.nodes && state.edges === prev.edges && !prev.isLoadingProject) return;
    schedule();
  });
  schedule();
  return () => { stop(); if (timer) clearTimeout(timer); };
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
