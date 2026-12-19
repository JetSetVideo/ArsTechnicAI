// R17 lane FACE (GX-7 / L7): "Show in Explorer" — open the left Explorer, unfold the project folder and select the
// row that lists a card's saved picture. Client-only (DOM + stores); no fetch, no paid call.
//
// The Explorer's project folder is DERIVED inside ExplorerPanel (`mergeProjectPictures`): a Generate version is its
// own row at `<project folder>/~canvas/<nodeId>/<encodeURIComponent(variantId)>` (canvasPictureFiles). The project folder
// is `/projects/<id>` or the open project's `currentProjectPath`, so both are tried; the selected row is then looked up
// in the DOM (`[role=treeitem][aria-selected=true]`) and scrolled into view. A disk-scanned row naming the same file
// (filesListingPicture over the file store) is the fallback. Versions the 24-cap dropped have no row: the caller says
// where the file is kept instead.
import { useFileStore } from '@/stores/fileStore';
import { useUserStore } from '@/stores/userStore';
import { openExplorer } from './shellEvents';
import { CANVAS_FILE_SEGMENT, filesListingPicture } from '@/lib/pipeline/canvasPictures';

export interface RevealTarget {
  nodeId: string;
  variantId: string;
  /** Picture src (`/generated/<file>` …) for the file-name fallback. */
  src?: string;
}

export type RevealResult = { ok: true; path: string } | { ok: false; reason: 'no-explorer' | 'no-row' };

const EXPLORER = '#explorer-panel-left-sidebar';

/** Every folder path above `path` ("/projects/x/~canvas/n/v" → "/projects", "/projects/x", …). */
export function parentPaths(path: string): string[] {
  const parts = path.split('/').filter(Boolean);
  const out: string[] = [];
  for (let i = 1; i < parts.length; i += 1) out.push(`/${parts.slice(0, i).join('/')}`);
  return out;
}

/** Candidate Explorer row paths for a card version, most likely first. Pure. */
export function revealCandidates(t: RevealTarget, project: { id?: string; path?: string }): string[] {
  const tail = `${CANVAS_FILE_SEGMENT}${t.nodeId}/${encodeURIComponent(t.variantId)}`;
  const bases = [project.path, project.id ? `/projects/${project.id}` : undefined].filter((b): b is string => !!b);
  return [...new Set(bases.map((b) => `${b.replace(/\/$/, '')}${tail}`))];
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function ensureExplorerOpen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  if (document.querySelector(EXPLORER)) return true;
  openExplorer(); // AppShell's `ars:open-explorer` event (R17 integrate) — no click on the rail by its title.
  for (let i = 0; i < 10 && !document.querySelector(EXPLORER); i += 1) await wait(40);
  return !!document.querySelector(EXPLORER);
}

function selectedRow(): HTMLElement | null {
  return document.querySelector<HTMLElement>(`${EXPLORER} [role=treeitem][aria-selected="true"]`);
}

async function trySelect(path: string): Promise<boolean> {
  const fs = useFileStore.getState();
  for (const p of parentPaths(path)) fs.expandPath(p);
  fs.selectPath(path);
  for (let i = 0; i < 8; i += 1) {
    await wait(40);
    if (useFileStore.getState().selectedPath !== path) return false;
    const row = selectedRow();
    if (row) {
      row.scrollIntoView({ block: 'center' });
      return true;
    }
  }
  return false;
}

/** Open the Explorer on the row of this version. Resolves `{ ok:false }` when no row lists it (24-cap, filter). */
export async function revealInExplorer(t: RevealTarget): Promise<RevealResult> {
  if (!(await ensureExplorerOpen())) return { ok: false, reason: 'no-explorer' };
  const project = useUserStore.getState().currentProject as { id?: string } | null | undefined;
  const path = useFileStore.getState().currentProjectPath;
  const candidates = revealCandidates(t, { id: project?.id, path });
  if (t.src) candidates.push(...filesListingPicture(useFileStore.getState().rootNodes, t.src));
  for (const c of candidates) {
    if (await trySelect(c)) return { ok: true, path: c };
  }
  return { ok: false, reason: 'no-row' };
}
