// R14 lane VOICE — waveform peaks (pure). The server decodes any audio file with ffmpeg to mono 16-bit PCM at a low
// rate and calls `peaksFromPcm`; the card player draws the bars ([data-voice-waveform]). No image file is written.

/** Bars a card waveform draws. */
export const PEAK_BARS = 64;
/** Decode rate for peaks (Hz): enough for a 64-bar overview, tiny for long files. */
export const PEAK_RATE = 2000;

/** Signed 16-bit little-endian PCM → `bars` peak levels 0..1 (3 decimals). Silence → zeros; empty → []. */
export function peaksFromPcm(pcm: Int16Array, bars = PEAK_BARS): number[] {
  if (pcm.length === 0 || bars < 1) return [];
  const per = pcm.length / bars;
  const out: number[] = [];
  for (let b = 0; b < bars; b++) {
    const from = Math.floor(b * per);
    const to = Math.max(from + 1, Math.floor((b + 1) * per));
    let peak = 0;
    for (let i = from; i < to && i < pcm.length; i++) {
      const v = Math.abs(pcm[i]);
      if (v > peak) peak = v;
    }
    out.push(Math.round((peak / 32768) * 1000) / 1000);
  }
  return out;
}

/** Node Buffer / bytes of s16le → Int16Array (copies so alignment never matters). */
export function pcmOf(bytes: Uint8Array): Int16Array {
  const even = bytes.length - (bytes.length % 2);
  const out = new Int16Array(even / 2);
  for (let i = 0; i < even; i += 2) out[i / 2] = (bytes[i] | (bytes[i + 1] << 8)) << 16 >> 16;
  return out;
}

/** Peaks scaled so the loudest bar fills the height (quiet files stay readable); floor 0.04 so silence shows. */
export function displayPeaks(peaks: readonly number[]): number[] {
  const max = Math.max(0, ...peaks);
  return peaks.map((p) => Math.max(0.04, max > 0 ? p / max : 0));
}

/** "0:03" / "1:02:05" for a player clock. */
export function clock(sec: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(sec) ? sec : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}
