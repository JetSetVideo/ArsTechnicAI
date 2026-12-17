/**
 * POST /api/voice/tts — METERED Gemini TTS (R14 lane VOICE, CB-09, decision §8.1). Paid: every call is recorded in
 * the spend ledger (`recordUsage`, feature `voice-tts`). Callers go through the spend guard first (Dialogue runner
 * `approveDialogueRun`, voice profile confirm above the limit) and the route checks it again (R14 FIX STW-07): the body
 * must carry `approvedUsd` ≥ the route's own estimate (and one call stays ≤ TTS_MAX_CALL_USD), else 402 before any
 * call. The paid answer is recorded in the ledger BEFORE any disk write (STW-06). No cloning: `voicekey_…` refused.
 *
 * Body `{ text (≤ 4000 chars), voice?: prebuilt name | voice_…, model?: gemini-3.8-flash(-lite)-tts, style?, pitchSt?, label?,
 * apiKey, approvedUsd, dryRun? }`. Key from the request like the other model routes (sent to Google as `x-goog-api-key`).
 * `dryRun: true` → `{ usd, seconds, model }` without any call. Success → the WAV is normalised to −16 LUFS MP3 at
 * `public/generated/voice-tts-<slug>-<hash>.mp3` (+ owner sidecar from `x-ars-project`) and the answer is
 * `{ url, name, durationSec, peaks, model, voice, usd, estimated, engine:'gemini' }`.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { getFfmpegPath } from '@/lib/media/ffmpegPath';
import { scrubPaths } from '@/lib/media/filmRender';
import { recordUsage } from '@/lib/usage/ledger';
import { costOf } from '@/lib/usage/pricing';
import { generatedPath } from '@/lib/storage/generatedFiles';
import {
  GEMINI_TTS_URL, answerSeconds, checkTtsApproval, checkTtsBody, estimateSeconds, estimateTtsUsd, parseTtsResponse, tokensForSeconds, ttsRequestBody,
} from '@/lib/voice/gemini';
import { mp3Args, voiceHash, voiceSlug } from '@/lib/voice/say';
import { peaksOfFile, probeSeconds, projectOf, run, saveGenerated } from '@/lib/voice/server';

export const config = { api: { bodyParser: { sizeLimit: '1mb' } } };

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = (req.body ?? {}) as Record<string, unknown>;
  const check = checkTtsBody(body);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const tts = check.req;
  if (body.dryRun === true) {
    return res.status(200).json({ usd: estimateTtsUsd(tts.text, tts.model), seconds: estimateSeconds(tts.text), model: tts.model });
  }
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  if (!apiKey) return res.status(400).json({ error: 'Add your Google key in Settings to use Gemini TTS (or use the free local voice).' });
  const approval = checkTtsApproval(body.approvedUsd, estimateTtsUsd(tts.text, tts.model));
  if (!approval.ok) return res.status(approval.status).json({ error: approval.error, code: 'not-approved' });

  let resp: Response;
  try {
    resp = await fetch(GEMINI_TTS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(ttsRequestBody(tts)),
    });
  } catch {
    return res.status(502).json({ error: 'Could not reach Gemini TTS — nothing was spoken.' });
  }
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const message = String((data as any)?.error?.message ?? `Gemini TTS failed (${resp.status}).`);
    const notFound = resp.status === 404 || /not found/i.test(message);
    return res.status(notFound ? 502 : resp.status).json({
      error: notFound ? `Model unavailable (${tts.model}). Use a Google AI Studio key with Gemini TTS access.` : message,
      ...(notFound ? { code: 'model-unavailable', tried: [tts.model], suggestion: message } : {}),
    });
  }
  const answer = parseTtsResponse(data);
  if (!answer) return res.status(502).json({ error: 'Gemini TTS sent back no audio.' });
  // The call is paid now: record it before anything else (mkdir, writes, ffmpeg) can fail.
  const spokenSec = answer.estimated ? answerSeconds(answer.mimeType, answer.data) : NaN;
  const tokens = answer.estimated ? tokensForSeconds(tts.text, Number.isFinite(spokenSec) ? spokenSec : estimateSeconds(tts.text)) : answer.tokens;
  await recordUsage({ model: tts.model, provider: 'google', feature: 'voice-tts', tokens, estimated: answer.estimated });
  const usd = costOf(tts.model, tokens);

  const owner = projectOf(req.headers['x-ars-project']);
  const tmp = path.join(os.tmpdir(), `ars-tts-${randomUUID()}`);
  try {
    await fs.mkdir(tmp, { recursive: true });
    const raw = path.join(tmp, /l16|pcm/i.test(answer.mimeType) ? 'tts.pcm' : 'tts.wav');
    await fs.writeFile(raw, Buffer.from(answer.data, 'base64'));
    const name = `voice-tts-${voiceSlug(body.label)}-${voiceHash(answer.data.slice(0, 4096) + answer.data.length + tts.voice)}.mp3`;
    const mp3 = path.join(tmp, 'tts.mp3');
    const input = raw.endsWith('.pcm') ? ['-f', 's16le', '-ar', '24000', '-ac', '1'] : [];
    const args = mp3Args(raw, mp3, { rate: 24000, pitchSt: tts.pitchSt });
    // Raw PCM needs its format BEFORE `-i` (args = -hide_banner -nostdin -y | -i <raw> …).
    await run(getFfmpegPath(), [...args.slice(0, 3), ...input, ...args.slice(3)]);
    await saveGenerated(mp3, name, owner);
    const file = generatedPath(name);
    const [durationSec, peaks] = await Promise.all([probeSeconds(file), peaksOfFile(file)]);
    return res.status(200).json({
      url: `/generated/${name}`, name, durationSec, peaks, engine: 'gemini',
      model: tts.model, voice: tts.voice, usd, estimated: answer.estimated,
    });
  } catch (err) {
    console.error('[voice/tts]', err);
    return res.status(500).json({ error: 'The speech came back but could not be saved.', detail: scrubPaths(String((err as Error).message ?? err)) });
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => { /* best effort */ });
  }
}

// Owner over trusted loopback, or a signed-in user (lib/auth/requestAuth).
export default withPrincipal(handler, { allowLocal: true });
