// ─────────────────────────────────────────────────────────────────────────────
// R18 FIX O5 (lane SAFE) — client helper for "Can't show it here — saved before this version · Show it here".
// Client-safe (fetch only; never import lib/files/saveOutput.ts in the browser).
//
//   const file = savedFileOfUrl(version.image);            // the path behind /api/pipeline/save-output?file=…
//   const st = await savedPictureStatus(file, where);       // { ok } | { ok:false, reason, canRegister? }
//   if (!st.ok && st.canRegister) → show "Can't show it here — saved before this version · Show it here"
//   const r = await showItHere(file, where);                // the owner's click; registers THAT one file
//   if (r.ok) <img src={previewUrlOf(file, Date.now())}>     // bust the cached failure
//
// `where` = { projectId, nodeId, versionId } of the card version (optional, but send them: the server then checks that
// THIS version of THIS card names the file).
// ─────────────────────────────────────────────────────────────────────────────

/** Reason word the server sends for a pre-R18 Resize result that "Show it here" can register. */
export const SAVED_BEFORE_REASON = 'saved before this version';

export interface ShowItHereWhere { projectId?: string; nodeId?: string; versionId?: string }
export type SavedPictureStatus = { ok: true } | { ok: false; reason: string; canRegister?: boolean };
export type ShowItHereOutcome = { ok: true; known: boolean } | { ok: false; reason: string };

const PREVIEW_PREFIX = '/api/pipeline/save-output?';

/** The saved file a card picture URL previews, or null (library pictures, data URLs…). */
export function savedFileOfUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !url.startsWith(PREVIEW_PREFIX)) return null;
  try { return new URLSearchParams(url.slice(PREVIEW_PREFIX.length)).get('file'); } catch { return null; }
}

/** The preview URL for a saved file; `bust` makes the browser fetch it again after "Show it here". */
export function previewUrlOf(file: string, bust?: string | number): string {
  return `${PREVIEW_PREFIX}file=${encodeURIComponent(file)}${bust !== undefined ? `&r=${encodeURIComponent(String(bust))}` : ''}`;
}

function whereQuery(where: ShowItHereWhere): string {
  const q = new URLSearchParams();
  for (const k of ['projectId', 'nodeId', 'versionId'] as const) if (where[k]) q.set(k, String(where[k]));
  const s = q.toString();
  return s ? `&${s}` : '';
}

/** Why the picture does / does not show (read-only, owner only). Network or 403 → a plain reason, never throws. */
export async function savedPictureStatus(file: string, where: ShowItHereWhere = {}, fetchImpl: typeof fetch = fetch): Promise<SavedPictureStatus> {
  try {
    const r = await fetchImpl(`/api/pipeline/register-saved?file=${encodeURIComponent(file)}${whereQuery(where)}`, { cache: 'no-store' });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; reason?: string; canRegister?: boolean; error?: string };
    if (!r.ok) return { ok: false, reason: r.status === 403 ? 'only the machine owner can see local files' : (j.error ?? 'this app cannot read the file') };
    if (j.ok) return { ok: true };
    return { ok: false, reason: j.reason ?? 'this app cannot read the file', ...(j.canRegister ? { canRegister: true } : {}) };
  } catch {
    return { ok: false, reason: 'the app is not reachable' };
  }
}

/** The owner's "Show it here" click: registers THAT one file. Never throws; `reason` is a plain sentence. */
export async function showItHere(file: string, where: ShowItHereWhere = {}, fetchImpl: typeof fetch = fetch): Promise<ShowItHereOutcome> {
  try {
    const r = await fetchImpl('/api/pipeline/register-saved', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file, ...where }),
    });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; known?: boolean; error?: string };
    if (r.ok && j.ok) return { ok: true, known: j.known === true };
    return { ok: false, reason: j.error ?? (r.status === 403 ? 'Only the machine owner can show local files' : "Can't show it here") };
  } catch {
    return { ok: false, reason: 'The app is not reachable' };
  }
}
