import { useEffect, useState } from 'react';
import {
  forgetHeld,
  heldFromPictures,
  mergeHeld,
  pictureKey,
  picturesFromNodes,
  type CanvasProjectPictures,
  type HeldPicture,
} from '@/lib/pipeline/canvasPictures';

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

function loadCanvasPictures(): Promise<CanvasProjectPictures[]> {
  if (inFlight) return inFlight;
  inFlight = fetch('/api/workspace/canvas-pictures')
    .then((response) => (response.ok ? response.json() : null))
    .then((data: { projects?: CanvasProjectPictures[] } | null) => {
      const next = withSession(data?.projects ?? []);
      publish(next);
      return next;
    })
    .catch(() => cachedProjects ?? [])
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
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
 * Explorer delete of a kept picture: the caller has already moved the file to the Trash; this
 * drops it from the project's record (server + this session).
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
  const uploaded = new Map<string, string>(); // data key → file URL
  const remember = deps.remember ?? rememberHeld;
  const now = deps.now ?? Date.now;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let again = false;

  const flush = async () => {
    const { currentProjectId, nodes } = store.getState();
    if (!currentProjectId) return;
    const done = sent.get(currentProjectId) ?? new Set<string>();
    sent.set(currentProjectId, done);
    const fresh = picturesFromNodes(nodes as Parameters<typeof picturesFromNodes>[0])
      .filter((picture) => !done.has(picture.key ?? pictureKey(picture.src)));
    if (fresh.length === 0) return;
    const at = now();
    const entries: HeldPicture[] = heldFromPictures(fresh, at);
    for (const picture of fresh) {
      if (!picture.src.startsWith('data:image/')) continue;
      const key = picture.key ?? pictureKey(picture.src);
      let url = uploaded.get(key) ?? null;
      if (!url) {
        url = await deps.upload(picture.src, picture.name || picture.nodeTitle).catch(() => null);
        if (url) uploaded.set(key, url);
      }
      if (url) entries.push({ key, src: url, name: url.split('/').pop() || picture.name, nodeId: picture.nodeId, nodeTitle: picture.nodeTitle, heldAt: at });
    }
    if (entries.length === 0) return;
    remember(currentProjectId, entries);
    if (await deps.post(currentProjectId, entries)) {
      entries.forEach((entry) => done.add(entry.key));
      // Video data URLs etc. cannot become files: do not retry them on every change.
      fresh.forEach((picture) => { if (picture.src.startsWith('data:video/')) done.add(picture.key ?? pictureKey(picture.src)); });
    }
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
    if (state.nodes !== prev.nodes || state.currentProjectId !== prev.currentProjectId) schedule();
  });
  schedule();
  return () => {
    unsubscribe();
    if (timer) clearTimeout(timer);
  };
}
