// R14 lane VOICE — server helpers shared by pages/api/voice/** (fs + child processes; never import client-side).
import { execFile } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { getFfmpegPath, getFfprobePath } from '@/lib/media/ffmpegPath';
import { scrubPaths } from '@/lib/media/filmRender';
import { generatedDir, generatedPath } from '@/lib/storage/generatedFiles';
import { cleanProjectId, makeOwnerRecord, ownerSidecarName } from '@/lib/storage/reconcileRules';
import { PEAK_BARS, PEAK_RATE, peaksFromPcm, pcmOf } from './peaks';
import { parseSayVoices, type SayVoice } from './say';

export function run(bin: string, args: string[], opts: { encoding?: 'buffer' } = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { maxBuffer: 64 * 1024 * 1024, encoding: 'buffer', ...opts }, (err, stdout, stderr) => {
      if (err) reject(new Error(scrubPaths(String(stderr?.toString() || err.message).trim().split('\n').slice(-3).join(' '))));
      else resolve(stdout as Buffer);
    });
  });
}

let VOICES: Promise<SayVoice[]> | null = null;
/** This Mac's `say` voices (cached for the server's life). [] off macOS. */
export function sayVoices(): Promise<SayVoice[]> {
  if (process.platform !== 'darwin') return Promise.resolve([]);
  VOICES ??= run('/usr/bin/say', ['-v', '?']).then((b) => parseSayVoices(b.toString('utf8'))).catch(() => { VOICES = null; return []; });
  return VOICES;
}

/** Duration (s, 3 dp) by ffprobe; NaN when unreadable. */
export async function probeSeconds(file: string): Promise<number> {
  const out = await run(getFfprobePath(), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).catch(() => null);
  const v = Number(out?.toString().trim());
  return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : NaN;
}

/** 64 peak levels of any audio file (ffmpeg → mono s16le at 2 kHz). */
export async function peaksOfFile(file: string, bars = PEAK_BARS): Promise<number[]> {
  const pcm = await run(getFfmpegPath(), ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(PEAK_RATE), '-f', 's16le', '-']);
  return peaksFromPcm(pcmOf(pcm), bars);
}

/** The `x-ars-project` header (URI-decoded) or null. */
export function projectOf(header: unknown): string | null {
  if (typeof header !== 'string') return null;
  try { return cleanProjectId(decodeURIComponent(header)); } catch { return cleanProjectId(header); }
}

/**
 * Move a finished temp file to `public/generated/<name>` without overwriting (wx); an existing file with the same
 * name is the same content (names are content hashes) and is kept. Writes the owner sidecar (first owner wins).
 * Returns true when this call created the file.
 */
export async function saveGenerated(tmpFile: string, name: string, owner: string | null): Promise<boolean> {
  await fs.mkdir(generatedDir(), { recursive: true });
  let created = true;
  try {
    await fs.copyFile(tmpFile, generatedPath(name), fs.constants.COPYFILE_EXCL);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    created = false;
  }
  if (owner) {
    await fs.writeFile(path.join(generatedDir(), ownerSidecarName(name)), JSON.stringify(makeOwnerRecord(owner)), { flag: 'wx' }).catch(() => { /* first owner wins */ });
  }
  return created;
}
