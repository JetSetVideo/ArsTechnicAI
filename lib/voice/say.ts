// R14 lane VOICE — free local voice preview (macOS `say` + ffmpeg). PURE: voice list parsing, the name guard,
// request checks and the exact `say` / ffmpeg arguments. pages/api/voice/preview.ts runs them; tests cover them.
import { BIBLE_DEFAULTS, BIBLE_LIMITS } from '@/lib/bible';

/** Longest test line the free preview speaks (characters). */
export const PREVIEW_MAX_CHARS = 500;
/** Default pace (words per minute) when the profile has none: macOS `say` default is ~175. */
export const DEFAULT_WPM = 175;
/** Spoken loudness the voice files are normalised to (dialogue standard, CONTRACT §3 `loudnessLufs`). */
export const VOICE_LUFS: number = BIBLE_DEFAULTS.loudnessLufs;

export interface SayVoice { name: string; locale: string; sample: string }

/** `say -v '?'` output → voices. Names may hold spaces and brackets: "Flo (Français (France))". */
export function parseSayVoices(output: string): SayVoice[] {
  const out: SayVoice[] = [];
  for (const line of output.split('\n')) {
    const m = /^(.+?)\s+([a-z]{2,3}[_-][A-Za-z0-9]{2,4})\s+#\s?(.*)$/.exec(line.trimEnd());
    if (m) out.push({ name: m[1].trim(), locale: m[2].replace('-', '_'), sample: m[3].trim() });
  }
  return out;
}

/** Default macOS voice for a language ("fr", "fr-FR", "en_GB"): exact locale first, then the language. */
export function defaultSayVoice(voices: SayVoice[], language?: string): string | undefined {
  const want = (language || 'en_US').replace('-', '_');
  const lang = want.slice(0, 2).toLowerCase();
  const exact = voices.find((v) => v.locale.toLowerCase() === want.toLowerCase());
  const same = voices.find((v) => v.locale.slice(0, 2).toLowerCase() === lang);
  return (exact ?? same ?? voices.find((v) => v.locale === 'en_US') ?? voices[0])?.name;
}

export interface PreviewRequest {
  text: string;
  voice: string;
  wpm: number;
  pitchSt: number;
  /** Label for the file name ("mara-voss"). */
  label?: string;
}

export type PreviewCheck = { ok: true; req: PreviewRequest } | { ok: false; error: string; status: number };

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Validate a preview body against the voices this Mac has (name guard: only an EXACT listed name reaches `say`).
 * Text: 1..500 characters (longer is refused, never cut). Pace is clamped to 90-220 wpm, pitch to ±12 semitones.
 */
export function checkPreviewBody(body: unknown, voices: SayVoice[]): PreviewCheck {
  const b = (body ?? {}) as Record<string, unknown>;
  const text = typeof b.text === 'string' ? b.text.replace(/\s+/g, ' ').trim() : '';
  if (!text) return { ok: false, status: 400, error: 'Write a test line first.' };
  if (text.length > PREVIEW_MAX_CHARS) {
    return { ok: false, status: 400, error: `The test line is ${text.length} characters; the free preview speaks up to ${PREVIEW_MAX_CHARS}.` };
  }
  const voice = typeof b.voice === 'string' && b.voice.trim() ? b.voice.trim() : defaultSayVoice(voices, typeof b.language === 'string' ? b.language : undefined);
  if (!voice || !voices.some((v) => v.name === voice)) return { ok: false, status: 400, error: `Unknown voice "${String(b.voice ?? '')}" — pick one of this Mac's voices.` };
  const { min: wMin, max: wMax } = BIBLE_LIMITS.paceWpm;
  const { min: pMin, max: pMax } = BIBLE_LIMITS.voicePitchSt;
  const wpm = Math.round(clamp(num(b.wpm) ?? DEFAULT_WPM, wMin, wMax));
  const pitchSt = Math.round(clamp(num(b.pitchSt) ?? 0, pMin, pMax));
  const label = typeof b.label === 'string' ? b.label.slice(0, 60) : undefined;
  return { ok: true, req: { text, voice, wpm, pitchSt, ...(label ? { label } : {}) } };
}

/** `say` arguments: the text comes from a FILE (`-f`), so a line starting with "-" is never read as an option. */
export function sayArgs(req: Pick<PreviewRequest, 'voice' | 'wpm'>, textFile: string, outAiff: string): string[] {
  return ['-v', req.voice, '-r', String(req.wpm), '-f', textFile, '-o', outAiff];
}

/**
 * ffmpeg audio filter: optional pitch shift (resample trick, tempo kept) → loudness −16 LUFS → 44.1 kHz.
 * `rate` = the source sample rate (say writes 22050 Hz AIFF).
 */
export function voiceFilter(pitchSt: number, rate = 22050, lufs = VOICE_LUFS): string {
  const parts: string[] = [];
  if (pitchSt) {
    const f = 2 ** (pitchSt / 12);
    parts.push(`asetrate=${Math.round(rate * f)}`, `aresample=${rate}`, `atempo=${(1 / f).toFixed(6)}`);
  }
  parts.push(`loudnorm=I=${lufs}:TP=-1.5:LRA=11`, 'aresample=44100');
  return parts.join(',');
}

/** ffmpeg args: any input → mono MP3 at −16 LUFS (pitch shifted when asked). */
export function mp3Args(input: string, output: string, opts: { pitchSt?: number; rate?: number; lufs?: number } = {}): string[] {
  return [
    '-hide_banner', '-nostdin', '-y', '-i', input,
    '-af', voiceFilter(opts.pitchSt ?? 0, opts.rate, opts.lufs),
    '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '128k', output,
  ];
}

/** Small stable hash (FNV-1a, base 36) — same request → same file name. */
export function voiceHash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  let h2 = 5381;
  for (let i = 0; i < text.length; i += 1) h2 = (Math.imul(h2, 33) ^ text.charCodeAt(i)) | 0;
  return `${(h >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

/** File-name slug ("Mara Voss" → "mara-voss"), ≤ 32 chars, never empty. */
export function voiceSlug(label: unknown, fallback = 'voice'): string {
  const s = String(label ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '');
  return s || fallback;
}

/** `voice-<slug>-<hash>.mp3` (preview) — a valid /generated name (lib/storage/generatedFiles FILE_RE). */
export function previewFileName(req: PreviewRequest): string {
  return `voice-${voiceSlug(req.label)}-${voiceHash(JSON.stringify([req.text, req.voice, req.wpm, req.pitchSt]))}.mp3`;
}
