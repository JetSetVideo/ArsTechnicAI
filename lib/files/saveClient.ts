// R15 lane SHEET (SH-3 / D10) — the client side of POST /api/pipeline/save-output, shared by runners that save a
// model answer under a name template + folder (Character Sheet today; Generate keeps its own copy for now so its
// file is untouched). Browser-safe: no fs / sharp (the server does the writing in lib/files/saveOutput.ts).

/** What the route answers (lib/files/saveOutput.ts SaveOutputResult, the fields clients read). */
export interface SavedOutput {
  outputPath: string;
  fileName: string;
  folder: string;
  /** Library files only (`/generated/<name>`). */
  url?: string;
  /** Other folders: a small JPEG data URL for the card. */
  thumb?: string;
  width?: number;
  height?: number;
  library?: boolean;
  fellBack?: boolean;
}

export interface SaveOutputBody {
  kind: 'image' | 'text';
  data?: string;
  url?: string;
  text?: string;
  /** File name without extension; may keep `{v}` (the server resolves it against the folder). */
  stem: string;
  format: string;
  saveTo: string;
  folder?: string;
  subfolder?: string;
  originPath?: string;
  projectId?: string;
  lossless?: boolean;
}

/** POST JSON, parse the answer; a non-2xx answer throws its `error` text (plain sentence for the card). */
export async function postJson<T = unknown>(f: typeof fetch, url: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  const resp = await f(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const data = await resp.json().catch(() => ({})) as T & { error?: string };
  if (!resp.ok) throw new Error(typeof data?.error === 'string' && data.error ? data.error : `The file could not be saved (${resp.status})`);
  return data;
}

/**
 * R15 FIX BRK-08: ask the server whether this session may save there (owner-only folders, system folders) BEFORE a
 * paid model call. Nothing is written. Resolves on yes, throws the route's sentence on no (or when it cannot ask).
 */
export async function checkSaveTarget(body: Pick<SaveOutputBody, 'saveTo' | 'folder' | 'subfolder' | 'originPath' | 'projectId'>, opts: { fetch?: typeof fetch } = {}): Promise<void> {
  const f = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  await postJson(f, '/api/pipeline/save-output', { ...body, kind: 'image', stem: 'check', format: 'png', checkOnly: true });
}

/** Does a save to `saveTo` need the server's check first? Only folders outside the project library do. */
export const needsSaveCheck = (saveTo: string): boolean => saveTo === 'folder' || saveTo === 'same' || saveTo === 'subfolder';

/**
 * R15 FIX ADV-02: what a card shows for a saved output. Library files have their `/generated/…` URL; a file saved
 * to another folder is read back through GET /api/pipeline/save-output?file= — never the inline `thumb`, which the
 * autosave would copy into the shared library as an imp-* file.
 */
export function savedPictureUrl(saved: Pick<SavedOutput, 'url' | 'outputPath' | 'library'>): string | undefined {
  if (saved.url) return saved.url;
  if (!saved.outputPath) return undefined;
  return `/api/pipeline/save-output?file=${encodeURIComponent(saved.outputPath)}`;
}

/**
 * Save one output through /api/pipeline/save-output. Never overwrites (a taken name gets _2). Throws when the
 * route refuses or answers without a file name.
 */
export async function saveOutputFile(body: SaveOutputBody, opts: { fetch?: typeof fetch } = {}): Promise<SavedOutput> {
  const f = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const headers: Record<string, string> = body.projectId ? { 'x-ars-project': encodeURIComponent(body.projectId) } : {};
  const saved = await postJson<SavedOutput>(f, '/api/pipeline/save-output', body, headers);
  if (!saved || typeof saved.fileName !== 'string' || !saved.fileName) throw new Error('The save answered without a file name');
  return saved;
}
