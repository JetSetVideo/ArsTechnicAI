/**
 * POST /api/video/create
 *
 * Film export (R13 D9) — body `{ clips: [{ src: '/generated/<file>', kind: 'image'|'video', sec, inSec?, outSec?,
 * transition?, transitionSec?, label? }], fps?, size?: {width,height} | format?: '9:16'…, name?, mixes?: [{ src: '/generated/<audio>', gainDb?, label?, role?: 'line'|'bed', startSec? }] (R14: placed — lines one after another, beds under —, mixed at −16 LUFS, ≤ 8) | mix?: '/generated/<audio>' (R13 legacy: padded/cut only), holdForAudio? }`.
 * Plan = lib/media/filmRender.ts (exact total, xfade cut/dissolve/fade-black/fade-white, others → cut + `degraded`).
 * Output `public/generated/film-<slug>-<n>.mp4` written with no overwrite (wx), owner sidecar from `x-ars-project`.
 * Answers `{ url, name, width, height, fps, frames, durationSec, probedSec, degraded, audioSec, audioCutSec, heldSec }`
 * (R14 FIX: audioCutSec > 0 = that much audio was cut at the film end; heldSec = last picture held for the audio).
 *
 * Legacy: an array of base64 image data URLs assembled into an MP4 slideshow (public/exports).
 *
 * Legacy body: {
 *   frames: string[];          // base64 data URLs (image/png or image/jpeg)
 *   duration?: number;         // seconds per frame (default 2)
 *   transition?: 'fade' | 'none'; // default 'fade'
 *   audio?: string;            // optional base64 audio data URL
 *   outputFormat?: { width: number; height: number; fps: number };
 *   platform?: string;         // 'tiktok' | 'instagram' | 'youtube' | 'twitter'
 * }
 */

import { withPrincipal } from '@/lib/auth/requestAuth';
import type { NextApiRequest, NextApiResponse } from 'next';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { v4 as uuidv4 } from 'uuid';
import Ffmpeg from 'fluent-ffmpeg';
import { execFile } from 'child_process';
import { getFfmpegPath, getFfprobePath } from '@/lib/media/ffmpegPath';
import {
  buildFilmRender, checkFilmBody, checkFilmMixes, filmOutputName, filmSlug, scrubPaths, type FilmAudioTrack, type FilmRenderClip,
} from '@/lib/media/filmRender';
import { generatedDir, generatedPath, isGeneratedName } from '@/lib/storage/generatedFiles';
import { cleanProjectId, makeOwnerRecord, ownerSidecarName } from '@/lib/storage/reconcileRules';

Ffmpeg.setFfmpegPath(getFfmpegPath());
Ffmpeg.setFfprobePath(getFfprobePath());

// Platform-specific output presets
const PLATFORM_PRESETS: Record<string, { width: number; height: number; fps: number }> = {
  tiktok:    { width: 1080, height: 1920, fps: 30 },
  instagram: { width: 1080, height: 1080, fps: 30 },
  youtube:   { width: 1920, height: 1080, fps: 30 },
  twitter:   { width: 1280, height: 720,  fps: 30 },
  default:   { width: 1280, height: 720,  fps: 24 },
};

export const config = { api: { bodyParser: { sizeLimit: '50mb' } } };

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (Array.isArray((req.body as { clips?: unknown })?.clips)) return filmExport(req, res);

  const {
    frames,
    duration = 2,
    transition = 'fade',
    audio,
    platform = 'default',
    outputFormat,
  } = req.body as {
    frames: string[];
    duration?: number;
    transition?: string;
    audio?: string;
    platform?: string;
    outputFormat?: { width: number; height: number; fps: number };
  };

  if (!frames || frames.length === 0) {
    return res.status(400).json({ error: 'At least one frame is required' });
  }

  const preset = outputFormat ?? PLATFORM_PRESETS[platform] ?? PLATFORM_PRESETS.default;
  const tmpDir = path.join(os.tmpdir(), `ars-video-${uuidv4()}`);
  const outDir = path.join(process.cwd(), 'public', 'exports');

  try {
    await fs.mkdir(tmpDir, { recursive: true });
    await fs.mkdir(outDir, { recursive: true });

    // Write frames to disk
    const framePaths: string[] = [];
    for (let i = 0; i < frames.length; i++) {
      const dataUrl = frames[i];
      const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
      const buf = Buffer.from(base64, 'base64');
      const ext = dataUrl.startsWith('data:image/png') ? 'png' : 'jpg';
      const framePath = path.join(tmpDir, `frame_${String(i).padStart(4, '0')}.${ext}`);
      await fs.writeFile(framePath, buf);
      framePaths.push(framePath);
    }

    // Write audio if provided
    let audioPath: string | null = null;
    if (audio) {
      const audioBuf = Buffer.from(audio.replace(/^data:audio\/\w+;base64,/, ''), 'base64');
      audioPath = path.join(tmpDir, 'audio.mp3');
      await fs.writeFile(audioPath, audioBuf);
    }

    const outputName = `video-${uuidv4()}.mp4`;
    const outputPath = path.join(outDir, outputName);

    // Build ffmpeg concat demuxer file
    const concatFile = path.join(tmpDir, 'concat.txt');
    const concatLines = framePaths
      .map((p) => `file '${p}'\nduration ${duration}`)
      .join('\n');
    // Add last frame again (concat demuxer needs final file without duration)
    const lastFrame = framePaths.at(-1)!;
    await fs.writeFile(concatFile, `${concatLines}\nfile '${lastFrame}'\n`);

    await new Promise<void>((resolve, reject) => {
      let cmd = Ffmpeg()
        .input(concatFile)
        .inputOptions(['-f', 'concat', '-safe', '0'])
        .videoFilters(
          transition === 'fade'
            ? [`scale=${preset.width}:${preset.height}:force_original_aspect_ratio=decrease,pad=${preset.width}:${preset.height}:(ow-iw)/2:(oh-ih)/2`]
            : [`scale=${preset.width}:${preset.height}:force_original_aspect_ratio=decrease,pad=${preset.width}:${preset.height}:(ow-iw)/2:(oh-ih)/2`]
        )
        .outputOptions([
          '-r', String(preset.fps),
          '-c:v', 'libx264',
          '-preset', 'fast',
          '-crf', '23',
          '-pix_fmt', 'yuv420p',
          '-movflags', '+faststart',
        ]);

      if (audioPath) {
        cmd = cmd.input(audioPath).audioCodec('aac').audioBitrate('128k').outputOptions(['-shortest']);
      }

      cmd.output(outputPath)
        .on('end', () => resolve())
        .on('error', reject)
        .run();
    });

    // Clean up temp dir
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => { /* best effort */ });

    return res.status(200).json({
      url: `/exports/${outputName}`,
      filename: outputName,
      width: preset.width,
      height: preset.height,
      fps: preset.fps,
      frameCount: frames.length,
    });
  } catch (err) {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => { /* */ });
    console.error('[video/create]', err);
    return res.status(500).json({ error: 'Video creation failed', detail: scrubPaths(String(err)) });
  }
}

function projectHeader(req: NextApiRequest): string | null {
  const raw = req.headers['x-ars-project'];
  if (typeof raw !== 'string') return null;
  try { return decodeURIComponent(raw); } catch { return raw; }
}

function run(bin: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message).trim().split('\n').slice(-3).join(' ')));
      else resolve(stdout);
    });
  });
}

/** Seconds of a media file (ffprobe), NaN when unknown. */
function probeSec(file: string): Promise<number> {
  return run(getFfprobePath(), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
    .then((out) => Number(out.trim())).catch(() => NaN);
}

/** Copy the finished render to the first free `film-<slug>-<n>.mp4` (COPYFILE_EXCL = wx: never overwrites). */
async function saveFilm(tmpFile: string, slug: string): Promise<string> {
  for (let n = 1; n < 10000; n++) {
    const name = filmOutputName(slug, n);
    try {
      await fs.copyFile(tmpFile, generatedPath(name), fs.constants.COPYFILE_EXCL);
      return name;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
  }
  throw new Error('No free film file name.');
}

async function filmExport(req: NextApiRequest, res: NextApiResponse) {
  const check = checkFilmBody(req.body, isGeneratedName);
  if (!check.ok) return res.status(400).json({ error: check.error });
  const body = req.body as { name?: unknown; holdForAudio?: unknown };
  const missing: string[] = [];
  const clips: FilmRenderClip[] = [];
  for (const [i, c] of check.clips.entries()) {
    const file = generatedPath(c.name);
    const st = await fs.stat(file).catch(() => null);
    if (!st?.isFile()) missing.push(`clip ${i + 1}${c.label ? ` (${c.label})` : ''}`);
    clips.push({ ...c, path: file });
  }
  // R14 (lane VOICE): `mixes[]` (every Film `mix` wire) → placed + mixed soundtrack; the legacy single `mix` keeps
  // the R13 path (`audioPath`, padded/cut only — STW-05).
  const mixCheck = checkFilmMixes(req.body, isGeneratedName);
  if (!mixCheck.ok) return res.status(400).json({ error: mixCheck.error });
  let audioPath: string | undefined;
  if (mixCheck.legacy) {
    audioPath = generatedPath(mixCheck.legacy);
    if (!(await fs.stat(audioPath).catch(() => null))?.isFile()) missing.push('soundtrack');
  }
  const audioTracks: FilmAudioTrack[] = [];
  for (const t of mixCheck.tracks) {
    const file = generatedPath(t.name);
    if (!(await fs.stat(file).catch(() => null))?.isFile()) { missing.push(`soundtrack ${t.label ?? t.name}`); continue; }
    // Durations place the lines one after another and tell the user what the film end cuts (BRK-11, ADVOCATE-22).
    const durationSec = await probeSec(file);
    audioTracks.push({
      path: file, ...(t.gainDb ? { gainDb: t.gainDb } : {}), ...(t.label ? { label: t.label } : {}), ...(t.role ? { role: t.role } : {}),
      ...(t.startSec !== undefined ? { startSec: t.startSec } : {}), ...(Number.isFinite(durationSec) ? { durationSec } : {}),
    });
  }
  if (missing.length) return res.status(404).json({ error: `File not found for ${missing.join(', ')}.` });

  const tmpDir = path.join(os.tmpdir(), `ars-film-${uuidv4()}`);
  try {
    await fs.mkdir(tmpDir, { recursive: true });
    await fs.mkdir(generatedDir(), { recursive: true });
    const tmpOut = path.join(tmpDir, 'film.mp4');
    const plan = buildFilmRender({
      clips, size: check.size, fps: check.fps, outPath: tmpOut,
      ...(audioTracks.length ? { audioTracks, holdForAudio: body.holdForAudio === true } : audioPath ? { audioPath } : {}),
    });
    await run(getFfmpegPath(), ['-v', 'error', ...plan.args]);
    const probed = await run(getFfprobePath(), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', tmpOut])
      .then((out) => Number(out.trim())).catch(() => NaN);
    const name = await saveFilm(tmpOut, filmSlug(body.name));
    const owner = cleanProjectId(projectHeader(req));
    if (owner) {
      await fs.writeFile(path.join(generatedDir(), ownerSidecarName(name)), JSON.stringify(makeOwnerRecord(owner)), { flag: 'wx' }).catch(() => { /* kept: first owner wins */ });
    }
    return res.status(200).json({
      url: `/generated/${name}`, name, width: check.size.width, height: check.size.height, fps: check.fps,
      frames: plan.totalFrames, durationSec: plan.expectedSec, ...(Number.isFinite(probed) ? { probedSec: probed } : {}),
      degraded: plan.degraded,
      ...(audioTracks.length ? { audioSec: plan.audioSec, audioCutSec: plan.audioCutSec, heldSec: plan.heldFrames / check.fps } : {}),
    });
  } catch (err) {
    console.error('[video/create film]', err);
    return res.status(500).json({ error: 'The film could not be rendered.', detail: scrubPaths(String((err as Error).message ?? err)) });
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => { /* best effort */ });
  }
}

// Owner over trusted loopback, or a signed-in user (lib/auth/requestAuth).
export default withPrincipal(handler, { allowLocal: true });
