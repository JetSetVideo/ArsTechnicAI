// ─────────────────────────────────────────────────────────────────────────────
// W10 FIX lane `safety` — save-folder rules as ONE pure function (no fs / os / path import: runs in the browser
// for the plan + runner pre-check, and on the server inside lib/files/saveOutput.ts).
//
// Why: the server only refused a bad folder AFTER the model had been paid (J-critic D1/D12). The Generate runner
// now checks the folder with these rules before the first call; save-output keeps refusing with the same rules.
//
// Rules for "Another folder": a full path (/…, ~/…, file://…, C:\…), never a system folder (/etc, /usr, /System,
// /private, /Library, ~/Library, key/config dot-folders like ~/.ssh, ~/.config …). Same folder / Sub-folder: the picture's folder must not
// be a system folder either. "Owner only" is enforced by the server route (403 for a non-owner session).
// ─────────────────────────────────────────────────────────────────────────────

import { cleanSubfolderText } from './outputName';

export interface SaveFolderInput {
  saveTo?: unknown;
  folder?: unknown;
  subfolder?: unknown;
  /** File path of the picture an output came from (Same folder / Sub-folder). */
  originPath?: unknown;
}

const NOTHING = 'Nothing was sent.';

/** Same list as lib/expand/paths.ts BLOCKED_PREFIXES, plus the macOS roots the critic found open. */
const BLOCKED_PREFIXES = [
  '/etc/', '/var/', '/usr/', '/bin/', '/sbin/', '/sys/', '/proc/', '/dev/', '/boot/', '/root/', '/opt/', '/cores/',
  '/system/', '/private/', '/library/', '/applications/',
  'c:/windows/', 'c:/program files/', 'c:/program files (x86)/', 'c:/system/', 'c:/programdata/',
];

/** Dot-folders in a home folder that are never a save target (keys, shells, package managers, cloud config). */
const HOME_DOT_BLOCKED = [
  '.ssh', '.gnupg', '.aws', '.azure', '.config', '.kube', '.docker', '.local', '.npm', '.cargo', '.rustup',
  '.oh-my-zsh', '.zshrc', '.zprofile', '.bashrc', '.bash_profile', '.profile', '.gitconfig', '.git', '.vscode',
  '.Trash',
  // R16 FIX K7 (BRK-08): folders coding agents READ (skills, agents, prompts) — a text output saved there would be
  // loaded as instructions next session. ~/.hermes/cache/scratch stays open (vitest TMPDIR, agent scratch).
  '.claude', '.codex', '.cursor', '.continue', '.gemini', '.hermes', '.aider', '.windsurf', '.codeium', '.copilot',
  '.github', '.opencode', '.openhands', '.roo', '.cline', '.zed', '.ollama',
].map((d) => d.toLowerCase());

/** Sub-folders of a blocked dot-folder that stay open (home-relative, lower case, trailing slash). */
const HOME_DOT_ALLOWED = ['.hermes/cache/scratch/'];

/**
 * R18 N1: home-relative, lower case, trailing slash ("library/cloudstorage/onedrive-x/pics/"). True for a cloud-sync
 * provider folder or anything below it: `~/Library/CloudStorage/<provider>/…` (OneDrive, Dropbox, Google Drive, Box…)
 * and iCloud Drive `~/Library/Mobile Documents/com~apple~CloudDocs/…`. Never the CloudStorage root itself, never a
 * dot-entry on the way (.Trash, .tmp…), never another Mobile Documents container (app data).
 */
export function isCloudFolder(homeRest: string): boolean {
  const rest = homeRest.endsWith('/') ? homeRest : `${homeRest}/`;
  const m = /^library\/cloudstorage\/([^/]+)\/(.*)$/.exec(rest) ?? /^library\/mobile documents\/(com~apple~clouddocs)\/(.*)$/.exec(rest);
  if (!m) return false;
  const segs = [m[1], ...m[2].split('/').filter(Boolean)];
  return segs.every((s) => !s.startsWith('.'));
}

/** Invisible characters some disks ignore in names (zero-width, bidi marks, soft hyphen, BOM). */
const IGNORABLE = /[\u00ad\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]/g;

/**
 * R18 FIX O6 (BRK-06): the name the Mac disk compares. APFS / HFS+ are case-insensitive with Unicode folding, so
 * `~/.awſ` (long s) IS `~/.aws` on disk while `toLowerCase()` keeps them apart. Every folder check compares
 * `foldPathName(x)`: NFKC (ſ → s, K (Kelvin) → K, ligatures, full-width letters), lower case, ß → ss, invisible
 * characters dropped, NFKC again. Folding only ever makes two names EQUAL, so a check can only refuse more.
 */
export function foldPathName(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/ß/g, 'ss').replace(IGNORABLE, '').normalize('NFKC').toLowerCase();
}

/** True when `abs` is `root` or inside it (case-insensitive with Unicode folding: the Mac disk is). */
function isInside(abs: string, root: string): boolean {
  const a = `${foldPathName(normalise(abs)).replace(/\/+$/, '')}/`;
  const r = `${foldPathName(normalise(root)).replace(/\/+$/, '')}/`;
  return r !== '/' && a.startsWith(r);
}

/** POSIX-style normalise without node:path ("a/./b/../c" → "a/c"; never climbs above the root). */
function normalise(p: string): string {
  const unified = p.replace(/\\/g, '/');
  const drive = /^[a-zA-Z]:\//.exec(unified)?.[0] ?? '';
  const rest = unified.slice(drive.length);
  const lead = rest.startsWith('/') ? '/' : '';
  const out: string[] = [];
  for (const seg of rest.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') { out.pop(); continue; }
    out.push(seg);
  }
  return `${drive}${lead}${out.join('/')}`;
}

/** What people paste → "/abs/path", "~/rel/to/home" or "C:/…"; null when it is not a full path. */
export function fullPathOf(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.includes('\0')) return null;
  let p = raw.trim();
  if ((p.startsWith('"') && p.endsWith('"')) || (p.startsWith("'") && p.endsWith("'"))) p = p.slice(1, -1).trim();
  if (p.startsWith('file://')) {
    try { p = decodeURIComponent(new URL(p).pathname); } catch { return null; }
  }
  if (!/^[a-zA-Z]:[\\/]/.test(p)) p = p.replace(/\\(.)/g, '$1'); // Terminal-escaped spaces (My\ Photos)
  if (p === '~') return '~';
  if (p.startsWith('~/')) return `~/${normalise(p.slice(2))}`.replace(/\/$/, '');
  if (p.startsWith('/') || /^[a-zA-Z]:\//.test(p.replace(/\\/g, '/'))) return normalise(p) || '/';
  return null;
}

/**
 * True for a folder nobody should write generated files into. `home` (server: os.homedir()) lets absolute
 * paths under the home folder be checked like "~/…"; without it, /Users/<name>/ and /home/<name>/ are matched.
 */
export function isBlockedFolder(abs: string, home?: string, appRoots: readonly string[] = []): boolean {
  if (typeof abs !== 'string' || !abs.trim()) return true;
  // R16 FIX K7: the app's own checkout and data folder (.ars-data) — code and state the app/agents load.
  if (appRoots.some((r) => typeof r === 'string' && r.trim() && isInside(abs.trim(), r.trim()))) return true;
  // R18 FIX O6: compare folded names (the disk's view), never the typed spelling.
  let p = foldPathName(normalise(abs.trim()));
  if (p === '~' || p.startsWith('~/')) p = `/~home${p.slice(1)}`;
  else if (home) {
    const h = foldPathName(normalise(home)).replace(/\/$/, '');
    if (h && (p === h || p.startsWith(`${h}/`))) p = `/~home${p.slice(h.length)}`;
  }
  const lower = `${p.replace(/\/+$/, '')}/`;
  if (lower === '/' || /^[a-z]:\/$/.test(lower)) return true;
  if (BLOCKED_PREFIXES.some((prefix) => lower.startsWith(prefix))) return true;
  // R16 SEC-04: `/Volumes/Macintosh HD` is the start disk again (a link to /), so `/Volumes/<disk>/etc`,
  // `/Volumes/<disk>/Users/<me>/Library`… are the same system folders. The server also resolves real paths.
  const onVolume = /^\/volumes\/[^/]+(\/.*)$/.exec(lower)?.[1];
  if (onVolume && BLOCKED_PREFIXES.some((prefix) => onVolume.startsWith(prefix))) return true;
  // Home folders (as "~", or a literal /Users/<x>, /home/<x>): Library and the dot-folders that hold keys,
  // shell and tool config (.ssh, .config…). Other dot-folders (app caches, scratch dirs) stay allowed.
  const homeRest = /^\/~home\/(.*)$/.exec(lower)?.[1] ?? /^\/(?:volumes\/[^/]+\/)?(?:users|home)\/[^/]+\/(.*)$/.exec(lower)?.[1];
  // R18 N1: cloud-sync folders are the user's own folders (OneDrive, Dropbox, Google Drive, iCloud Drive) even though
  // macOS keeps them under ~/Library. Only a provider folder and below; the CloudStorage root, dot-entries and every
  // other ~/Library folder stay blocked.
  if (homeRest !== undefined && isCloudFolder(homeRest)) return false;
  if (homeRest !== undefined && (/^library\//.test(homeRest)
    || (HOME_DOT_BLOCKED.some((d) => homeRest.startsWith(`${d}/`)) && !HOME_DOT_ALLOWED.some((a) => homeRest.startsWith(a))))) return true;
  return false;
}

/** Parent folder of a file path, pure ("/a/b/c.png" → "/a/b"). */
function dirOf(p: string): string {
  const n = normalise(p);
  const i = n.lastIndexOf('/');
  return i <= 0 ? '/' : n.slice(0, i);
}

/**
 * The save-folder check, shared by plan (panel), runner (before paying) and server (save-output).
 * Returns null when the folder is fine, else one plain sentence. Project folder never fails.
 */
export function checkSaveFolder(input: SaveFolderInput, opts: { home?: string; appRoots?: readonly string[] } = {}): string | null {
  const saveTo = typeof input.saveTo === 'string' && input.saveTo ? input.saveTo : 'project';
  const sub = cleanSubfolderText(input.subfolder);
  if (saveTo === 'folder') {
    const raw = typeof input.folder === 'string' ? input.folder.trim() : '';
    if (!raw) return `Save to: choose a folder (or save to the project folder). ${NOTHING}`;
    const full = fullPathOf(raw);
    if (!full) return `Save to: “${raw.slice(0, 80)}” is not a full path — use one starting with / or ~ (or Choose folder…). ${NOTHING}`;
    const target = sub ? `${full}/${sub}` : full;
    if (isBlockedFolder(target, opts.home, opts.appRoots)) return `Save to: “${full}” is a system folder — pick a folder of your own. ${NOTHING}`;
    return null;
  }
  if ((saveTo === 'same' || saveTo === 'subfolder') && typeof input.originPath === 'string' && input.originPath.trim()) {
    const full = fullPathOf(input.originPath);
    if (!full) return null; // no usable folder → the server saves to the project folder (fellBack)
    const dir = dirOf(full);
    const target = saveTo === 'subfolder' ? `${dir}/${sub || 'generated'}` : dir;
    if (isBlockedFolder(target, opts.home, opts.appRoots)) return `Save to: the picture sits in a system folder (${dir}) — save to the project folder instead. ${NOTHING}`;
  }
  return null;
}
