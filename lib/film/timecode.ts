// R13 Film — time parsing / formatting (SPEC D5). Pure.
//   Accepted: `3`, `3.5`, `0:03.5`, `1:02.3`, `12f` (frames), and relative `+1`, `-0.5` (against `current`).
//   Rejected: empty, garbage, a result ≤ 0 — the caller keeps the old value and writes no undo step.
//   Display: `s.f` under one minute (`3.5`), `m:ss.f` from one minute (`1:02.3`).

export type ParsedTime = { ok: true; frames: number; relative: boolean } | { ok: false; reason: string };

export function secToFrames(sec: number, fps: number): number {
  return Math.round(sec * fps);
}

const NUM = '(\\d+(?:\\.\\d*)?|\\.\\d+)';
const ABS = new RegExp(`^(?:(\\d+):)?(?:(\\d+):)?${NUM}$`);

/** Absolute seconds of `m:ss.f` / `h:mm:ss.f` / `s.f`, or NaN. */
function absSeconds(text: string): number {
  const m = ABS.exec(text);
  if (!m) return NaN;
  const parts = [m[1], m[2]].filter((p): p is string => p !== undefined).map(Number);
  const sec = Number(m[3]);
  if (parts.length > 0 && sec >= 60) return NaN;
  return parts.reduce((acc, p) => acc * 60 + p, 0) * 60 + sec;
}

/**
 * Parse a typed time into frames at `fps`. `current` (frames) is required for relative input (`+1`, `-0.5`).
 * `12f` is 12 frames (relative too: `+3f`).
 */
export function parseTime(input: string, fps: number, current?: number): ParsedTime {
  const text = input.trim().replace(/\s+/g, '').replace(',', '.').replace(/s$/i, '');
  if (!text) return { ok: false, reason: 'Type a time, like 3.5 or 0:03.5' };
  const sign = text[0] === '+' ? 1 : text[0] === '-' ? -1 : 0;
  const body = sign ? text.slice(1) : text;
  let frames: number;
  const f = /^(\d+)f$/i.exec(body);
  if (f) frames = Number(f[1]);
  else {
    const sec = absSeconds(body);
    if (!Number.isFinite(sec)) return { ok: false, reason: `“${input.trim()}” is not a time` };
    frames = secToFrames(sec, fps);
  }
  if (sign) {
    if (current === undefined) return { ok: false, reason: 'Nothing to add to' };
    frames = current + sign * frames;
  }
  if (!(frames > 0)) return { ok: false, reason: 'A time must be longer than 0' };
  return { ok: true, frames, relative: sign !== 0 };
}

/** `3.5` / `1:02.3` (tenths). */
export function formatTime(frames: number, fps: number): string {
  const tenths = Math.round((frames / fps) * 10);
  const negative = tenths < 0;
  const abs = Math.abs(tenths);
  const sec = Math.floor(abs / 10);
  const tenth = abs % 10;
  const out = sec < 60
    ? `${sec}.${tenth}`
    : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}.${tenth}`;
  return negative ? `-${out}` : out;
}

/** `3.5 s` / `1:02.3` — for labels ("Trimmed photo2 to 3.5 s"). */
export function formatDuration(frames: number, fps: number): string {
  const t = formatTime(frames, fps);
  return t.includes(':') ? t : `${t} s`;
}
