/**
 * POST /api/expand/pick — open the machine's own file dialog and return the chosen paths.
 *
 * Body: { kind: 'folder' | 'files' }
 * → 200 { paths: string[] } · { cancelled: true } when the dialog is dismissed
 * → 501 when no dialog tool exists (Linux without zenity/kdialog) — paste paths instead.
 *
 * Browsers never reveal where a dropped file lives, so the Expand Image node asks
 * the server (which runs on this same Mac or Ubuntu desktop) to show the native
 * picker: AppleScript `choose folder/file` on macOS, zenity or kdialog on Linux.
 * Loopback owner only: the dialog appears on the server's screen.
 */
import { execFile } from 'child_process';
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal, type Principal } from '@/lib/auth/requestAuth';

const TIMEOUT_MS = 10 * 60 * 1000;

function run(cmd: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? (err as { code: number }).code : -1) : 0;
      resolve({ code, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

export function appleScriptFor(kind: 'folder' | 'files'): string[] {
  const choose = kind === 'folder'
    ? 'set picked to choose folder with prompt "Folders of pictures to expand" with multiple selections allowed'
    : 'set picked to choose file with prompt "Pictures to expand" of type {"public.image"} with multiple selections allowed';
  return [
    'set prevApp to path to frontmost application as text',
    'tell me to activate',
    'try',
    choose,
    'on error number -128',
    'tell application prevApp to activate',
    'return ""',
    'end try',
    'set out to ""',
    'repeat with f in picked',
    'set out to out & POSIX path of f & linefeed',
    'end repeat',
    'tell application prevApp to activate',
    'return out',
  ];
}

async function pick(kind: 'folder' | 'files'): Promise<{ paths: string[] } | { cancelled: true } | { unavailable: string }> {
  const lines = (s: string) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (process.platform === 'darwin') {
    const args = appleScriptFor(kind).flatMap((l) => ['-e', l]);
    const r = await run('/usr/bin/osascript', args);
    if (r.code !== 0) return { unavailable: r.stderr.trim() || 'The macOS file dialog could not open' };
    const paths = lines(r.stdout);
    return paths.length ? { paths } : { cancelled: true };
  }
  if (process.platform === 'linux') {
    const zenityArgs = ['--file-selection', '--multiple', '--separator=\n', '--title=Pictures to expand',
      ...(kind === 'folder' ? ['--directory'] : ['--file-filter=Pictures | *.png *.jpg *.jpeg *.webp *.tif *.tiff *.avif *.gif *.PNG *.JPG *.JPEG'])];
    // Exit 0 = chosen, 1 = cancelled, anything else (incl. not installed) = try kdialog.
    const r = await run('zenity', zenityArgs);
    if (r.code === 0) return { paths: lines(r.stdout) };
    if (r.code === 1) return { cancelled: true };
    const k = await run('kdialog', kind === 'folder'
      ? ['--getexistingdirectory', process.env.HOME ?? '/']
      : ['--getopenfilename', process.env.HOME ?? '/', 'image/png image/jpeg image/webp image/tiff image/avif image/gif', '--multiple', '--separate-output']);
    if (k.code === 0) return { paths: lines(k.stdout) };
    if (k.code === 1) return { cancelled: true };
    return { unavailable: 'No file dialog found. Install one with: sudo apt install zenity — or paste the paths.' };
  }
  return { unavailable: 'File dialogs are supported on macOS and Linux. Paste the paths instead.' };
}

async function handler(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (principal.kind !== 'local') {
    return res.status(403).json({ error: 'The file dialog opens on the server’s own screen, so it is only available on this machine. Paste the paths instead.' });
  }
  const kind = (req.body ?? {}).kind === 'files' ? 'files' : 'folder';
  const out = await pick(kind);
  if ('unavailable' in out) return res.status(501).json({ error: out.unavailable });
  return res.status(200).json(out);
}

export default withPrincipal(handler, { allowLocal: true });
