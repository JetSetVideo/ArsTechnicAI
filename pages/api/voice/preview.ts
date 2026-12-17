/**
 * POST /api/voice/preview — FREE local voice preview (R14 lane VOICE, CB-09): macOS `say` → ffmpeg → MP3.
 *
 * Body `{ text (≤ 500 chars), voice?: <a `say -v '?'` name>, language?, wpm? (90-220), pitchSt? (±12), label? }`.
 * Name guard: only a voice this Mac lists reaches `say` (execFile, text read from a temp file). Longer text → 400.
 * Output `public/generated/voice-<slug>-<hash>.mp3` (same request → same file, never overwritten) + owner sidecar
 * from `x-ars-project`, normalised to −16 LUFS. Answers `{ url, name, durationSec, peaks, voice, wpm, pitchSt, engine:'say' }`.
 * GET → `{ voices: [{ name, locale, sample }] }` (this Mac's voices, for the voice profile picker).
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { getFfmpegPath } from '@/lib/media/ffmpegPath';
import { scrubPaths } from '@/lib/media/filmRender';
import { checkPreviewBody, mp3Args, previewFileName, sayArgs } from '@/lib/voice/say';
import { peaksOfFile, probeSeconds, projectOf, run, saveGenerated, sayVoices } from '@/lib/voice/server';
import { generatedPath } from '@/lib/storage/generatedFiles';

async function handler(req: NextApiRequest, res: NextApiResponse) {
  const voices = await sayVoices();
  if (req.method === 'GET') return res.status(200).json({ voices });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!voices.length) return res.status(501).json({ error: 'The free preview needs macOS (the `say` command).' });
  const check = checkPreviewBody(req.body, voices);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const { req: preview } = check;
  const name = previewFileName(preview);
  const owner = projectOf(req.headers['x-ars-project']);

  const tmp = path.join(os.tmpdir(), `ars-voice-${randomUUID()}`);
  try {
    const existing = await fs.stat(generatedPath(name)).catch(() => null);
    if (!existing?.isFile()) {
      await fs.mkdir(tmp, { recursive: true });
      const textFile = path.join(tmp, 'line.txt');
      const aiff = path.join(tmp, 'line.aiff');
      const mp3 = path.join(tmp, 'line.mp3');
      await fs.writeFile(textFile, preview.text, 'utf8');
      await run('/usr/bin/say', sayArgs(preview, textFile, aiff));
      await run(getFfmpegPath(), mp3Args(aiff, mp3, { pitchSt: preview.pitchSt }));
      await saveGenerated(mp3, name, owner);
    } else {
      await saveGenerated(generatedPath(name), name, owner);
    }
    const file = generatedPath(name);
    const [durationSec, peaks] = await Promise.all([probeSeconds(file), peaksOfFile(file)]);
    return res.status(200).json({
      url: `/generated/${name}`, name, durationSec, peaks, engine: 'say',
      voice: preview.voice, wpm: preview.wpm, pitchSt: preview.pitchSt,
    });
  } catch (err) {
    console.error('[voice/preview]', err);
    return res.status(500).json({ error: 'The preview could not be rendered.', detail: scrubPaths(String((err as Error).message ?? err)) });
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => { /* best effort */ });
  }
}

// Owner over trusted loopback, or a signed-in user (lib/auth/requestAuth).
export default withPrincipal(handler, { allowLocal: true });
