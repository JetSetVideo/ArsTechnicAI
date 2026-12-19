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
  const clean = bases.map((b) => b.replace(/\/$/, ''));
  // R18 FIX O9 (ADV-03): a version that is not a Generate save (`meta.generated` unset — every free Resize result) is
  // listed on its CARD's row (`<project>/~canvas/<node>`, groupedCanvasAssets): try that row after the version's own.
  return [...new Set([...clean.map((b) => `${b}${tail}`), ...clean.map((b) => `${b}${CANVAS_FILE_SEGMENT}${t.nodeId}`)])];
}

/**
 * R18 FIX O9 (ADV-03): the honest sentence when no Explorer row lists a saved file (one wording for the card strip and
 * the Versions head): where it is kept, by name. Pure.
 */
export function revealMissText(row: { name?: string; where?: string; library?: boolean }): string {
  const name = row.name ? ` as ${row.name}` : '';
  if (row.library || row.where === 'Library' || row.where === PROJECT_PLACE) return `Not listed in the Explorer — kept in the project folder${name}`;
  return `Saved outside the project — in ${row.where || 'its folder'}${name} (the Explorer lists project files only)`;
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
  const candidates = revealOrder(revealCandidates(t, { id: project?.id, path }),
    t.src ? filesListingPicture(useFileStore.getState().rootNodes, t.src) : []);
  for (const c of candidates) {
    if (await trySelect(c)) return { ok: true, path: c };
  }
  return { ok: false, reason: 'no-row' };
}

/** Folder of the Explorer that lists the app's shared Library (public/generated files no project owns). */
export const LIBRARY_FOLDER = '/library';

/**
 * R17 FIX M7 (ADV-04): one meaning per word. "Library" = the app's shared picture library only (the Explorer's Library
 * folder: files no project owns). A Generate save with `saveTo: 'project'` is owned by the project, so the Explorer lists
 * it under the PROJECT's folder (disk scan: owner → project folder; live: the canvas row) — that place is called
 * "Project folder" on every surface, and Show in Explorer reveals that row.
 */
export const PROJECT_PLACE = 'Project folder';
/** The word for a save place: the plan/version word "Library" (saveTo 'project') → "Project folder"; real folders unchanged. */
export const placeWord = (where: string): string => (where === 'Library' ? PROJECT_PLACE : where);
/** The same in a sentence (tooltips of the shared output line): "in Library" / "the Library" → the project folder. */
export const placeText = (text: string): string =>
  text.replace(/\bthe Library\b/g, 'the project folder').replace(/\bin Library\b/g, 'in the project folder').replace(/\bLibrary\b/g, PROJECT_PLACE);

/**
 * Rows to try, in order: the project folder's canvas row (where the Explorer lists a card's saved picture), then a
 * Library folder row naming the file (older saves no project owns), then any other row naming it. Pure.
 */
export function revealOrder(canvasRows: string[], fileRows: string[]): string[] {
  const lib = fileRows.filter((p) => p.startsWith(`${LIBRARY_FOLDER}/`));
  const other = fileRows.filter((p) => !p.startsWith(`${LIBRARY_FOLDER}/`));
  return [...new Set([...canvasRows, ...lib, ...other])];
}

/**
 * R17 FIX M6 (ADV-03): a file name split for a MIDDLE ellipsis — the head may be cut (CSS text-overflow), the tail
 * never: it keeps the part that tells the files of one batch apart (`_generate_4.png`, `_1_2.webp`) and the
 * extension. Tail = the last two `_`/`-` parts + extension when that fits in `max` characters, else the last part,
 * else the last `max - 4` characters. Pure.
 */
export function splitFileName(name: string, max = 16): { head: string; tail: string } {
  const s = String(name ?? '');
  if (s.length <= max) return { head: '', tail: s };
  const ext = /\.[A-Za-z0-9]{1,5}$/.exec(s)?.[0] ?? '';
  const stem = s.slice(0, s.length - ext.length);
  const cuts: number[] = [];
  for (let i = stem.length - 1; i > 0 && cuts.length < 2; i -= 1) if (stem[i] === '_' || stem[i] === '-') cuts.push(i);
  // `cuts` = [last separator, the one before]: try the longer tail first, then the shorter one.
  const fits = [...cuts].reverse().find((c) => s.length - c <= max);
  const at = fits ?? s.length - Math.max(4, max - 4);
  if (at <= 0) return { head: '', tail: s };
  return { head: s.slice(0, at), tail: s.slice(at) };
}
