// R14 lane VOICE — Gemini TTS (decision §8.1: Gemini TTS with the Google key from Settings; NO cloning this round).
// PURE: voices, request body, response parsing, price estimate. pages/api/voice/tts.ts sends it; tests fake it.
//
// Request shape (documented, read 2026-12-16 — https://ai.google.dev/gemini-api/docs/speech-generation):
//   POST https://generativelanguage.googleapis.com/v1beta/interactions   header `x-goog-api-key`
//   { model, input: [{ type:'user_input', content:[{ type:'text', text, annotations:[{ type:'speech_metadata', style }] }] }],
//     response_format: { type:'audio' }, generation_config: { speech_config: [{ voice }] } }
// Unary answer: base64 WAV (24 kHz mono 16-bit) in `steps[].content[]` items of `type:'audio'` (SDK `output_audio`).
// Price: lib/usage/pricing.ts (`gemini-3.8-flash-tts`: $9 / 1M audio tokens, 25 tokens / s → $0.0135 per minute).
import { TTS_TOKENS_PER_SEC, ZERO_TOKENS, costOf, priceOf, type UsageTokens } from '@/lib/usage/pricing';
import type { VoiceProfile } from '@/lib/bible';

export const GEMINI_TTS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
export const DEFAULT_TTS_MODEL = 'gemini-3.8-flash-tts';
export const TTS_MODELS = [
  { id: 'gemini-3.8-flash-tts', label: 'Gemini 3.8 Flash TTS' },
  { id: 'gemini-3.8-flash-lite-tts', label: 'Gemini 3.8 Flash-Lite TTS (cheaper)' },
] as const;
/** Longest text one TTS call speaks (characters; ≈ 4.5 min of speech). */
export const TTS_MAX_CHARS = 4000;
/** Average speech rate used for estimates: 15 characters per second (≈ 150 wpm). */
export const CHARS_PER_SEC = 15;

/** The 30 prebuilt studio voices (name — character), docs §Prebuilt voices. */
export const GEMINI_TTS_VOICES: { id: string; trait: string }[] = [
  ['Zephyr', 'Bright'], ['Puck', 'Upbeat'], ['Charon', 'Informative'], ['Kore', 'Firm'], ['Fenrir', 'Excitable'],
  ['Leda', 'Youthful'], ['Orus', 'Firm'], ['Aoede', 'Breezy'], ['Callirrhoe', 'Easy-going'], ['Autonoe', 'Bright'],
  ['Enceladus', 'Breathy'], ['Iapetus', 'Clear'], ['Umbriel', 'Easy-going'], ['Algieba', 'Smooth'], ['Despina', 'Smooth'],
  ['Erinome', 'Clear'], ['Algenib', 'Gravelly'], ['Rasalgethi', 'Informative'], ['Laomedeia', 'Upbeat'], ['Achernar', 'Soft'],
  ['Alnilam', 'Firm'], ['Schedar', 'Even'], ['Gacrux', 'Mature'], ['Pulcherrima', 'Forward'], ['Achird', 'Friendly'],
  ['Zubenelgenubi', 'Casual'], ['Vindemiatrix', 'Gentle'], ['Sadachbia', 'Lively'], ['Sadaltager', 'Knowledgeable'], ['Sulafat', 'Warm'],
].map(([id, trait]) => ({ id, trait }));
export const DEFAULT_TTS_VOICE = 'Kore';

/** A prebuilt name, an Extended Library / designed voice id (`voice_…`). Replicated `voicekey_…` = cloning → refused. */
export function isTtsVoice(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  return GEMINI_TTS_VOICES.some((v) => v.id === id) || /^voice_[A-Za-z0-9_-]{1,120}$/.test(id);
}

export interface TtsRequest {
  text: string;
  voice: string;
  model: string;
  /** Turn-level delivery (speech_metadata.style): short words like "warm, slow, whispered". */
  style?: string;
  /** Pitch shift applied locally after synthesis (ffmpeg), ±12 semitones. */
  pitchSt?: number;
}

export type TtsCheck = { ok: true; req: TtsRequest } | { ok: false; error: string; status: number };

/** Validate a /api/voice/tts body (key checked by the route). */
export function checkTtsBody(body: unknown): TtsCheck {
  const b = (body ?? {}) as Record<string, unknown>;
  const text = typeof b.text === 'string' ? b.text.trim() : '';
  if (!text) return { ok: false, status: 400, error: 'Nothing to speak: write the line(s) first.' };
  if (text.length > TTS_MAX_CHARS) return { ok: false, status: 400, error: `The text is ${text.length} characters; one TTS call speaks up to ${TTS_MAX_CHARS}.` };
  const voice = b.voice === undefined || b.voice === '' ? DEFAULT_TTS_VOICE : b.voice;
  if (typeof voice === 'string' && voice.startsWith('voicekey_')) return { ok: false, status: 400, error: 'Voice cloning is not available yet (consent and samples are stored for a later release).' };
  if (!isTtsVoice(voice)) return { ok: false, status: 400, error: `Unknown Gemini voice "${String(voice)}".` };
  const model = typeof b.model === 'string' && TTS_MODELS.some((m) => m.id === b.model) ? b.model : DEFAULT_TTS_MODEL;
  const style = typeof b.style === 'string' && b.style.trim() ? b.style.trim().slice(0, 200) : undefined;
  const pitch = Math.round(Math.min(12, Math.max(-12, Number(b.pitchSt) || 0)));
  return { ok: true, req: { text, voice, model, ...(style ? { style } : {}), ...(pitch ? { pitchSt: pitch } : {}) } };
}

/** The documented Interactions body for one single-speaker turn. */
export function ttsRequestBody(req: TtsRequest): Record<string, unknown> {
  return {
    model: req.model,
    input: [{
      type: 'user_input',
      content: [{
        type: 'text', text: req.text,
        ...(req.style ? { annotations: [{ type: 'speech_metadata', style: req.style }] } : {}),
      }],
    }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: req.voice }] },
  };
}

export interface TtsAnswer {
  /** Raw audio bytes (base64) + their mime type (`audio/wav` unary default). */
  data: string;
  mimeType: string;
  tokens: UsageTokens;
  /** True when the provider reported no usage and tokens come from the audio length. */
  estimated: boolean;
}

const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/**
 * Interactions answer → the LAST audio block + usage. Accepts the REST shape (`steps[].content[]`), the SDK
 * convenience `output_audio`, and `outputs[]`. Returns null when no audio came back.
 */
export function parseTtsResponse(json: unknown): TtsAnswer | null {
  const j = (json ?? {}) as Record<string, any>;
  const blocks: any[] = [];
  for (const step of Array.isArray(j.steps) ? j.steps : []) for (const c of Array.isArray(step?.content) ? step.content : []) blocks.push(c);
  for (const c of Array.isArray(j.outputs) ? j.outputs : []) blocks.push(c);
  if (j.output_audio) blocks.push({ type: 'audio', ...j.output_audio });
  const audio = blocks.filter((c) => c && c.type === 'audio' && typeof c.data === 'string' && c.data).at(-1);
  if (!audio) return null;
  const u = (j.usage ?? {}) as Record<string, any>;
  const byModality = Array.isArray(u.output_tokens_by_modality) ? u.output_tokens_by_modality : [];
  const audioTokens = byModality.filter((m: any) => String(m?.modality ?? '').toLowerCase() === 'audio').reduce((s: number, m: any) => s + n(m?.tokens ?? m?.tokenCount), 0)
    || n(u.total_output_tokens);
  const input = n(u.total_input_tokens);
  return {
    data: audio.data, mimeType: String(audio.mime_type ?? audio.mimeType ?? 'audio/wav'),
    tokens: { ...ZERO_TOKENS, input, outputAudio: audioTokens },
    estimated: !audioTokens,
  };
}

/** Tokens for an answer that carried no usage: 25 audio tokens per second of what came back. */
export function tokensForSeconds(text: string, seconds: number): UsageTokens {
  return { ...ZERO_TOKENS, input: Math.ceil(text.length / 4), outputAudio: Math.ceil(seconds * TTS_TOKENS_PER_SEC) };
}

/**
 * R14 FIX (STW-06): seconds of audio in an answer WITHOUT touching the disk, so the paid call is recorded before any
 * file write can fail. Raw PCM (`audio/L16;rate=24000`, `audio/pcm`) = bytes / (rate × 2); WAV = its `data` chunk
 * size / byte rate from the header. NaN when the bytes say nothing usable (the caller falls back to the text estimate).
 */
export function answerSeconds(mimeType: string, base64: string): number {
  const bytes = Buffer.from(base64, 'base64');
  if (/l16|pcm/i.test(mimeType)) {
    const rate = Number(/rate=(\d+)/i.exec(mimeType)?.[1]) || 24000;
    return bytes.length / (rate * 2);
  }
  if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') return NaN;
  const byteRate = bytes.readUInt32LE(28);
  for (let at = 12; at + 8 <= bytes.length;) {
    const id = bytes.toString('ascii', at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    if (id === 'data') return byteRate > 0 ? Math.min(size, bytes.length - at - 8) / byteRate : NaN;
    at += 8 + size + (size % 2);
  }
  return NaN;
}

/** Largest single TTS call the route accepts, approved or not (4000 chars ≈ $0.12 at the 2027 price). */
export const TTS_MAX_CALL_USD = 0.5;

/**
 * R14 FIX (STW-07): server-side spend guard. Every paid call must carry `approvedUsd` — the price the user accepted
 * (Dialogue Run / confirm, voice-profile confirm) — and the route's own estimate must not exceed it.
 */
export function checkTtsApproval(approvedUsd: unknown, estimateUsd: number): { ok: true } | { ok: false; status: number; error: string } {
  if (estimateUsd > TTS_MAX_CALL_USD) return { ok: false, status: 402, error: `≈ $${estimateUsd.toFixed(4)} is above the $${TTS_MAX_CALL_USD} limit of one voice call. Nothing was spent.` };
  const ok = typeof approvedUsd === 'number' && Number.isFinite(approvedUsd) && approvedUsd * 1.0001 + 1e-9 >= estimateUsd;
  return ok ? { ok: true } : { ok: false, status: 402, error: `This voice call costs ≈ $${estimateUsd.toFixed(4)} and its price was not approved. Nothing was spent.` };
}

/** Seconds of speech a text gives (≈ 15 chars/s, at least 1 s). */
export function estimateSeconds(text: string): number {
  return Math.max(1, Math.round((text.trim().length / CHARS_PER_SEC) * 10) / 10);
}

/** ≈ USD of one TTS call for `text` (list price in force at `at`). */
export function estimateTtsUsd(text: string, model = DEFAULT_TTS_MODEL, at = Date.now()): number {
  return costOf(model, tokensForSeconds(text, estimateSeconds(text)), { at }) ?? 0;
}

/** USD per spoken minute at `at` — shown next to the engine choice. */
export function usdPerMinute(model = DEFAULT_TTS_MODEL, at = Date.now()): number {
  return ((priceOf(model, at)?.outputAudio ?? 0) * TTS_TOKENS_PER_SEC * 60) / 1e6;
}

const ENERGY_WORDS: Record<number, string> = { 1: 'very calm', 2: 'calm', 4: 'energetic', 5: 'very energetic' };

/**
 * Short delivery words for `speech_metadata.style` from the voice profile + a line's own performance (Dialogue
 * emotion/pace). Neutral values are left out (the docs advise empty style for plain reads).
 */
export function ttsStyle(profile: Partial<VoiceProfile>, line: { emotion?: string; pace?: string } = {}): string {
  const parts: string[] = [];
  if (line.emotion && line.emotion !== 'neutral') parts.push(line.emotion);
  if (profile.style && profile.style !== 'natural') parts.push(profile.style);
  if (profile.timbre?.length) parts.push(...profile.timbre);
  const energy = profile.energy ? ENERGY_WORDS[profile.energy] : undefined;
  if (energy) parts.push(energy);
  const pace = line.pace && line.pace !== 'natural' ? line.pace.replace('-', ' ') : profile.paceWpm ? (profile.paceWpm < 140 ? 'slow' : profile.paceWpm > 190 ? 'fast' : '') : '';
  if (pace) parts.push(`${pace} pace`);
  if (profile.accent) parts.push(`${['', 'light ', '', 'strong '][profile.accentStrength ?? 2] ?? ''}${profile.accent} accent`);
  return [...new Set(parts.map((p) => p.trim()).filter(Boolean))].join(', ');
}
