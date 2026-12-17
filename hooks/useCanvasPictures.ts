import { useEffect, useState } from 'react';
import {
  forgetHeld,
  generatedFileName,
  heldFromPictures,
  mergeHeld,
  pictureKey,
  picturesFromNodes,
  renameHeld,
  type CanvasPicture,
  type CanvasProjectPictures,
  type HeldPicture,
  type PictureUsage,
} from '@/lib/pipeline/canvasPictures';
import { TRASH_CHANGED } from '@/lib/storage/trashClient';

let cachedProjects: CanvasProjectPictures[] | null = null;
let inFlight: Promise<CanvasProjectPictures[]> | null = null;
const listeners = new Set<(projects: CanvasProjectPictures[]) => void>();

/** Pictures recorded in this session, per project — shown before the next fetch knows them. */
const sessionHeld = new Map<string, HeldPicture[]>();
/** Explorer deletes in this session: never shown again even if a stale fetch still lists them. */
const sessionForgotten = new Map<string, Set<string>>();

function withSession(projects: CanvasProjectPictures[]): CanvasProjectPictures[] {
  const ids = new Set(projects.map((p) => p.projectId));
  const merged = projects.map((project) => {
    const extra = sessionHeld.get(project.projectId) ?? [];
    const gone = sessionForgotten.get(project.projectId);
    let held = extra.length ? mergeHeld(project.held ?? [], extra).pictures : project.held;
    if (held && gone?.size) held = forgetHeld(held, gone);
    return held === project.held ? project : { ...project, held };
  });
  // A project recorded this session that has no saved draft yet.
  for (const [projectId, held] of sessionHeld) {
    if (ids.has(projectId) || held.length === 0) continue;
    merged.push({ projectId, projectName: '', updatedAt: 0, pictures: [], held });
  }
  return merged;
}

function publish(next: CanvasProjectPictures[]) {
  cachedProjects = next;
  listeners.forEach((fn) => fn(next));
}

let staleAgain = false;

function loadCanvasPictures(): Promise<CanvasProjectPictures[]> {
  // A fetch already running may predate the change that asked for this one: run once more after it.
  if (inFlight) { staleAgain = true; return inFlight; }
  inFlight = fetch('/api/workspace/canvas-pictures', { cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : null))
    .then((data: { projects?: CanvasProjectPictures[] } | null) => {
      const next = withSession(data?.projects ?? []);
      publish(next);
      return next;
    })
    .catch(() => cachedProjects ?? [])
    .finally(() => {
      inFlight = null;
      if (staleAgain) { staleAgain = false; void loadCanvasPictures(); }
    });
  return inFlight;
}

// A trash, restore or purge anywhere changes which kept pictures exist (D2): re-read the records.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  const w = window as unknown as { __arsCanvasPicturesTrashListener?: () => void };
  if (w.__arsCanvasPicturesTrashListener) window.removeEventListener(TRASH_CHANGED, w.__arsCanvasPicturesTrashListener);
  w.__arsCanvasPicturesTrashListener = () => { if (cachedProjects) void loadCanvasPictures(); };
  window.addEventListener(TRASH_CHANGED, w.__arsCanvasPicturesTrashListener);
}

/** Re-reads the saved canvases (e.g. after a Trash restore). */
export function refreshCanvasPictures(): Promise<CanvasProjectPictures[]> {
  return loadCanvasPictures();
}

/**
 * Pictures on each project's canvas, plus `held` — every picture that canvas has held (G2).
 * Shared across dashboard views so only one request runs.
 */
export function useCanvasPictures(): CanvasProjectPictures[] {
  const [projects, setProjects] = useState<CanvasProjectPictures[]>(() => cachedProjects ?? []);

  useEffect(() => {
    listeners.add(setProjects);
    if (cachedProjects) {
      setProjects(cachedProjects);
    } else {
      void loadCanvasPictures();
    }
    return () => {
      listeners.delete(setProjects);
    };
  }, []);

  return projects;
}

/** Adds pictures to this session's record and shows them at once. */
export function rememberHeld(projectId: string, pictures: HeldPicture[]): void {
  if (!projectId || pictures.length === 0) return;
  const gone = sessionForgotten.get(projectId);
  if (gone) pictures.forEach((p) => { gone.delete(p.key); gone.delete(p.src); });
  const { pictures: next, changed } = mergeHeld(sessionHeld.get(projectId) ?? [], pictures);
  if (!changed) return;
  sessionHeld.set(projectId, next);
  if (cachedProjects) publish(withSession(cachedProjects));
}

/**
 * Explorer "Remove from this folder" on a kept picture (D1): drops the entry from THIS project's
 * record (server + this session). The file is never touched.
 */
export async function forgetHeldPicture(projectId: string, keys: string[]): Promise<void> {
  const gone = sessionForgotten.get(projectId) ?? new Set<string>();
  keys.forEach((k) => gone.add(k));
  sessionForgotten.set(projectId, gone);
  sessionHeld.set(projectId, forgetHeld(sessionHeld.get(projectId) ?? [], keys));
  if (cachedProjects) publish(withSession(cachedProjects));
  await fetch('/api/workspace/canvas-pictures-record', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'forget', projectId, keys }),
  });
}

function patchHeld(fn: (projectId: string, held: HeldPicture[]) => HeldPicture[]): void {
  for (const [projectId, held] of sessionHeld) sessionHeld.set(projectId, fn(projectId, held));
  if (!cachedProjects) return;
  publish(cachedProjects.map((project) => {
    if (!project.held) return project;
    const held = fn(project.projectId, project.held);
    return held === project.held ? project : { ...project, held };
  }));
}

/** Rename on a kept row (D9): relabels the record entry. Returns false when the server refused. */
export async function renameHeldPicture(projectId: string, key: string, name: string): Promise<boolean> {
  const label = name.trim();
  if (!projectId || !key || !label) return false;
  patchHeld((id, held) => (id === projectId ? renameHeld(held, key, label) : held));
  try {
    const res = await fetch('/api/workspace/canvas-pictures-record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'rename', projectId, key, name: label }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** The file went to the Trash: hide every entry for it at once (the server marks them too). */
export function markHeldPictureGone(src: string): void {
  const name = generatedFileName(src);
  patchHeld((_id, held) => {
    let changed = false;
    const next = held.map((entry) => {
      const same = name ? generatedFileName(entry.src) === name : entry.src === src;
      if (!same || entry.gone) return entry;
      changed = true;
      return { ...entry, gone: true };
    });
    return changed ? next : held;
  });
}

/**
 * Who else uses a kept picture's file (D1): other projects' records + saved canvases (server),
 * the live canvas and the Explorer/Library rows (caller passes them). Null = could not check.
 */
export async function heldPictureUsage(
  projectId: string,
  src: string,
  local: { liveCanvas?: CanvasPicture[]; liveProjectId?: string | null; listings?: string[] } = {},
): Promise<PictureUsage | null> {
  try {
    const res = await fetch(`/api/workspace/canvas-pictures-record?projectId=${encodeURIComponent(projectId)}&usage=${encodeURIComponent(src)}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json() as { records?: string[]; canvases?: string[] };
    const canvases = new Set(data.canvases ?? []);
    // The open project's live canvas is the truth: its saved draft can lag behind a delete.
    if (local.liveProjectId && local.liveCanvas) canvases.delete(local.liveProjectId);
    const name = generatedFileName(src);
    const onLive = (local.liveCanvas ?? []).some((p) => p.src === src || (!!name && generatedFileName(p.src) === name));
    if (onLive && local.liveProjectId) canvases.add(local.liveProjectId);
    return { records: data.records ?? [], canvases: [...canvases], listings: local.listings ?? [] };
  } catch {
    return null;
  }
}

// R15.2 CH-9c: ONE upload per data picture in this tab, shared by the held-pictures recorder and the legacy-picture
// promoter (components/workshop/import/promotePicture.ts) — whichever starts first, the other reuses its file.
const uploadedByKey = new Map<string, string>();
const uploadsInFlight = new Map<string, Promise<string | null>>();

/** The library file this tab (or the project's held record) already made of a data picture (key = pictureKey). */
export function uploadedPictureUrl(key: string, projectId?: string | null): string | null {
  const mine = uploadedByKey.get(key);
  if (mine) return mine;
  if (!projectId) return null;
  const project = cachedProjects?.find((p) => p.projectId === projectId);
  const held = [...(sessionHeld.get(projectId) ?? []), ...(project?.held ?? [])];
  const hit = held.find((h) => h.key === key && !h.gone && h.src.startsWith('/generated/'));
  return hit ? hit.src : null;
}

/** Run `upload` for this key unless a file exists / an upload is running (then share it). Failures are not cached. */
export function sharedPictureUpload(key: string, upload: () => Promise<string | null>): Promise<string | null> {
  const done = uploadedByKey.get(key);
  if (done) return Promise.resolve(done);
  const running = uploadsInFlight.get(key);
  if (running) return running;
  const job = upload().catch(() => null).then((url) => {
    if (url) uploadedByKey.set(key, url);
    return url;
  }).finally(() => { uploadsInFlight.delete(key); });
  uploadsInFlight.set(key, job);
  return job;
}

/** Record a file made elsewhere for a data picture (the promoter's master upload). */
export function noteUploadedPicture(key: string, url: string): void {
  if (key && url) uploadedByKey.set(key, url);
}

/** What the recorder needs from the pipeline store (subset, so tests can fake it). */
export interface HeldRecorderStore {
  getState(): { currentProjectId?: string | null; nodes: unknown[] };
  subscribe(listener: (state: { currentProjectId?: string | null; nodes: unknown[] }, prev: { currentProjectId?: string | null; nodes: unknown[] }) => void): () => void;
}

export interface HeldRecorderDeps {
  /** Saves a data-URL picture as a file; returns its URL (POST /api/import/picture). */
  upload: (dataUrl: string, name: string) => Promise<string | null>;
  /** Sends entries to the record (POST /api/workspace/canvas-pictures-record). */
  post: (projectId: string, pictures: HeldPicture[]) => Promise<boolean>;
  remember?: (projectId: string, pictures: HeldPicture[]) => void;
  delayMs?: number;
  now?: () => number;
}

async function dataUrlToFile(dataUrl: string, name: string): Promise<File> {
  const blob = await (await fetch(dataUrl)).blob();
  const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  const base = /\.[a-z0-9]{2,5}$/i.test(name) ? name : `${name || 'picture'}.${ext}`;
  return new File([blob], base, { type: blob.type });
}

export const defaultHeldRecorderDeps = (
  uploadFile: (file: File) => Promise<string | null>,
): HeldRecorderDeps => ({
  upload: async (dataUrl, name) => uploadFile(await dataUrlToFile(dataUrl, name)),
  post: async (projectId, pictures) => {
    try {
      const res = await fetch('/api/workspace/canvas-pictures-record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'record', projectId, pictures }),
      });
      return res.ok;
    } catch {
      return false;
    }
  },
});

/**
 * Watches the canvas and records every picture it holds into the project's durable record, so
 * deleting nodes or a whole group never takes a picture out of the project folder. Pictures that
 * only exist as data URLs are saved as files first (the record never holds inline data).
 * Returns a stop function. Idempotent per store.
 */
export function startHeldPictureRecorder(store: HeldRecorderStore, deps: HeldRecorderDeps): () => void {
  const sent = new Map<string, Set<string>>();
  const uploaded = uploadedByKey; // data key → file URL (shared with the legacy-picture promoter, CH-9c)
  // Pictures seen on each project's canvas and not yet in its record. Collected at every change
  // (not at flush time), so a picture deleted within the debounce is still recorded.
  const pending = new Map<string, Map<string, CanvasPicture>>();
  const remember = deps.remember ?? rememberHeld;
  const now = deps.now ?? Date.now;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let again = false;

  const collect = (projectId: string | null | undefined, nodes: unknown[]) => {
    if (!projectId) return;
    const done = sent.get(projectId);
    const list = pending.get(projectId) ?? new Map<string, CanvasPicture>();
    for (const picture of picturesFromNodes(nodes as Parameters<typeof picturesFromNodes>[0])) {
      const key = picture.key ?? pictureKey(picture.src);
      if (!done?.has(key) && !list.has(key)) list.set(key, picture);
    }
    if (list.size) pending.set(projectId, list);
  };

  const flushProject = async (projectId: string) => {
    const done = sent.get(projectId) ?? new Set<string>();
    sent.set(projectId, done);
    const list = pending.get(projectId);
    if (!list) return;
    const fresh = [...list.values()].filter((picture) => !done.has(picture.key ?? pictureKey(picture.src)));
    if (fresh.length === 0) { pending.delete(projectId); return; }
    const at = now();
    const entries: HeldPicture[] = heldFromPictures(fresh, at);
    for (const picture of fresh) {
      if (!picture.src.startsWith('data:image/')) continue;
      const key = picture.key ?? pictureKey(picture.src);
      let url = uploaded.get(key) ?? null;
      if (!url) url = await sharedPictureUpload(key, () => deps.upload(picture.src, picture.name || picture.nodeTitle));
      if (url) entries.push({ key, src: url, name: url.split('/').pop() || picture.name, nodeId: picture.nodeId, nodeTitle: picture.nodeTitle, heldAt: at });
    }
    if (entries.length === 0) return;
    remember(projectId, entries);
    if (await deps.post(projectId, entries)) {
      entries.forEach((entry) => done.add(entry.key));
      // Video data URLs etc. cannot become files: do not retry them on every change.
      fresh.forEach((picture) => { if (picture.src.startsWith('data:video/')) done.add(picture.key ?? pictureKey(picture.src)); });
      for (const key of [...list.keys()]) if (done.has(key)) list.delete(key);
      if (list.size === 0) pending.delete(projectId);
    }
  };

  const flush = async () => {
    for (const projectId of [...pending.keys()]) await flushProject(projectId);
  };

  const run = () => {
    if (running) { again = true; return; }
    running = flush().catch(() => undefined).finally(() => {
      running = null;
      if (again) { again = false; schedule(); }
    });
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; run(); }, deps.delayMs ?? 500);
  };

  const unsubscribe = store.subscribe((state, prev) => {
    if (state.nodes !== prev.nodes || state.currentProjectId !== prev.currentProjectId) {
      collect(state.currentProjectId, state.nodes);
      schedule();
    }
  });
  const first = store.getState();
  collect(first.currentProjectId, first.nodes);
  schedule();
  return () => {
    unsubscribe();
    if (timer) clearTimeout(timer);
  };
}
