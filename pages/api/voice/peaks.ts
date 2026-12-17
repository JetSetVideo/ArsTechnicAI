/**
 * GET /api/voice/peaks?src=/generated/<audio> — waveform of a library audio file for the card player (R14 lane
 * VOICE): `{ peaks: number[64] (0..1), durationSec }`. Decoded by ffmpeg (any format: wav, mp3, m4a, aiff, flac…),
 * nothing is written; cached in memory per file size + mtime.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import fs from 'fs/promises';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { KIND_EXTENSIONS, fileExt } from '@/lib/import/importKinds';
import { generatedNameOf } from '@/lib/media/filmRender';
import { generatedPath, isGeneratedName } from '@/lib/storage/generatedFiles';
import { peaksOfFile, probeSeconds } from '@/lib/voice/server';

const CACHE = new Map<string, { peaks: number[]; durationSec: number }>();
const CACHE_MAX = 300;

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const name = generatedNameOf(req.query.src, isGeneratedName);
  if (!name || !KIND_EXTENSIONS.audio.includes(fileExt(name))) return res.status(400).json({ error: 'src must be a /generated/<audio file>' });
  const file = generatedPath(name);
  const st = await fs.stat(file).catch(() => null);
  if (!st?.isFile()) return res.status(404).json({ error: `File not found: ${name}` });
  const key = `${name}|${st.size}|${st.mtimeMs}`;
  let hit = CACHE.get(key);
  if (!hit) {
    try {
      const [peaks, durationSec] = await Promise.all([peaksOfFile(file), probeSeconds(file)]);
      hit = { peaks, durationSec };
    } catch {
      return res.status(422).json({ error: `${name} could not be decoded.` });
    }
    if (CACHE.size >= CACHE_MAX) CACHE.delete(CACHE.keys().next().value as string);
    CACHE.set(key, hit);
  }
  res.setHeader('Cache-Control', 'private, max-age=300');
  return res.status(200).json(hit);
}

export default withPrincipal(handler, { allowLocal: true });
