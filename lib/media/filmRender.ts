// R13 lane EXPORT — pure Film render plan: clips + size + fps → ffmpeg args / filtergraph + exact expected length.
// No fs, no ffmpeg: /api/video/create resolves files and runs the plan; tests/lib/film-render-plan.test.ts covers it.
//
// Exactness: every clip is cut to an INTEGER frame count at `fps` (trim end_frame) and the output is capped with
// `-frames:v total`, so the file lasts exactly Σ frames / fps (no concat-demuxer duplicate last frame).
//
// Transitions (decision): a transition OUT of clip i lasting D frames EATS INTO THE TAIL of clip i. The incoming
// clip i+1 starts D frames early (stills hold longer; videos start D earlier in the source, or hold their first
// frame when the source has no earlier frames), so it is fully visible exactly at the band border. Every border
// keeps its band time and the total equals the band total. D is clamped to [1, frames(i) − 1].
//   cut → no transition · dissolve → xfade `fade` (cross dissolve) · fade-black → `fadeblack` · fade-white → `fadewhite`.
// Every other value renders as a cut and is listed in `degraded`.

import { KIND_EXTENSIONS, fileExt } from '@/lib/import/importKinds';

export type FilmRenderKind = 'image' | 'video';

/** One clip as the client sends it (CONTRACT D9 — same shape as `meta.film.clips`). */
export interface FilmRenderClipInput {
  src: string; kind: FilmRenderKind; sec: number; inSec?: number; outSec?: number;
  transition?: string; transitionSec?: number; label?: string;
}

/** A clip the route resolved to a file on disk. */
export interface FilmRenderClip extends FilmRenderClipInput { path: string }

export interface FilmRenderSize { width: number; height: number }

export interface FilmRenderOptions {
  clips: FilmRenderClip[];
  size: FilmRenderSize;
  fps: number;
  outPath: string;
  /** Optional soundtrack (muxed, cut to the film length). */
  audioPath?: string;
}

export interface FilmDegraded { index: number; label?: string; transition: string }

export interface FilmRenderPlan {
  args: string[];
  filtergraph: string;
  /** Frames per clip at `fps` (band frames, before transition overlaps). */
  frames: number[];
  totalFrames: number;
  expectedSec: number;
  /** Applied transitions: out of clip `index`, `frames` long, xfade name. */
  transitions: { index: number; frames: number; xfade: string }[];
  degraded: FilmDegraded[];
}

export const DEFAULT_TRANSITION_SEC = 0.5;
export const MAX_FILM_CLIPS = 400;
/** Longest film the route renders (seconds): 2 hours. */
export const MAX_FILM_SEC = 7200;

const XFADE: Record<string, string> = { dissolve: 'fade', 'fade-black': 'fadeblack', 'fade-white': 'fadewhite' };

/** Export frame for a film / project format (long side 1920; 9:16 → 1080×1920). Unknown → 1920×1080. */
export function sizeForFormat(format?: string | null): FilmRenderSize {
  switch (format) {
    case '9:16': return { width: 1080, height: 1920 };
    case '1:1': return { width: 1080, height: 1080 };
    case '4:5': return { width: 1080, height: 1350 };
    case '4:3': return { width: 1440, height: 1080 };
    case '2.35:1': return { width: 1920, height: 818 };
    default: return { width: 1920, height: 1080 };
  }
}

/** `transition` → xfade name, `null` for a cut, `undefined` when unsupported (renders as a cut). */
export function xfadeOf(transition?: string): string | null | undefined {
  if (!transition || transition === 'cut') return null;
  return XFADE[transition];
}

/** `/generated/<name>` (query/hash stripped, URI-decoded) → `<name>` when `isName` accepts it, else null. */
export function generatedNameOf(src: unknown, isName: (name: unknown) => boolean): string | null {
  if (typeof src !== 'string' || !src.startsWith('/generated/')) return null;
  let name = src.slice('/generated/'.length).replace(/[?#].*$/, '');
  try { name = decodeURIComponent(name); } catch { return null; }
  return isName(name) ? name : null;
}

/** File-name slug for `film-<slug>-<n>.mp4`. */
export function filmSlug(title: unknown): string {
  const s = String(title ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');
  return s || 'film';
}

export function filmOutputName(slug: string, n: number): string {
  return `film-${slug}-${n}.mp4`;
}

export type FilmBodyCheck =
  | { ok: true; clips: (FilmRenderClipInput & { name: string })[]; fps: number; size: FilmRenderSize }
  | { ok: false; error: string };

/**
 * Validate a `clips` request body. Every `src` must be `/generated/<name>` accepted by `isName`
 * (lib/storage/generatedFiles.ts `isGeneratedName`); anything else rejects the whole request.
 */
export function checkFilmBody(body: unknown, isName: (name: unknown) => boolean): FilmBodyCheck {
  const b = (body ?? {}) as Record<string, unknown>;
  const raw = b.clips;
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: 'clips: at least one clip is required' };
  if (raw.length > MAX_FILM_CLIPS) return { ok: false, error: `clips: at most ${MAX_FILM_CLIPS} clips` };
  const fps = Number(b.fps ?? 24);
  if (!Number.isFinite(fps) || fps < 1 || fps > 120) return { ok: false, error: 'fps must be between 1 and 120' };
  const size = sizeOf(b.size, b.format);
  if (!size) return { ok: false, error: 'size must be even width/height between 16 and 4096' };
  const clips: (FilmRenderClipInput & { name: string })[] = [];
  let totalSec = 0;
  for (let i = 0; i < raw.length; i++) {
    const c = (raw[i] ?? {}) as Record<string, unknown>;
    const where = `clip ${i + 1}${typeof c.label === 'string' ? ` (${c.label})` : ''}`;
    const name = generatedNameOf(c.src, isName);
    if (!name) return { ok: false, error: `${where}: src must be a /generated/<file> picture or video` };
    const kind = c.kind === 'video' ? 'video' : c.kind === 'image' ? 'image' : null;
    if (!kind) return { ok: false, error: `${where}: kind must be image or video` };
    if (!isMediaName(name)) return { ok: false, error: `${where}: ${name} is not a picture or video file` };
    const sec = Number(c.sec);
    if (!Number.isFinite(sec) || sec <= 0 || sec > 3600) return { ok: false, error: `${where}: sec must be > 0` };
    const inSec = c.inSec === undefined ? undefined : Number(c.inSec);
    const outSec = c.outSec === undefined ? undefined : Number(c.outSec);
    if (inSec !== undefined && (!Number.isFinite(inSec) || inSec < 0)) return { ok: false, error: `${where}: inSec must be ≥ 0` };
    if (outSec !== undefined && (!Number.isFinite(outSec) || outSec <= (inSec ?? 0))) return { ok: false, error: `${where}: outSec must be after inSec` };
    const transitionSec = c.transitionSec === undefined ? undefined : Number(c.transitionSec);
    totalSec += sec;
    if (totalSec > MAX_FILM_SEC) return { ok: false, error: `The film is longer than ${MAX_FILM_SEC / 3600} hours.` };
    clips.push({
      src: c.src as string, name, kind, sec,
      ...(inSec !== undefined ? { inSec } : {}), ...(outSec !== undefined ? { outSec } : {}),
      ...(typeof c.transition === 'string' ? { transition: c.transition } : {}),
      ...(transitionSec !== undefined && Number.isFinite(transitionSec) && transitionSec > 0 ? { transitionSec } : {}),
      ...(typeof c.label === 'string' ? { label: c.label.slice(0, 200) } : {}),
    });
  }
  return { ok: true, clips, fps, size };
}

/** A picture or video file name (Import kinds): `/generated` also holds JSON, audio and sidecars. */
export function isMediaName(name: string): boolean {
  const ext = fileExt(name);
  return KIND_EXTENSIONS.picture.includes(ext) || KIND_EXTENSIONS.video.includes(ext);
}

/** Error text safe to send to the client: every absolute path is cut down to its file name. */
export function scrubPaths(text: string): string {
  return text.replace(/(?:[A-Za-z]:)?(?:[\\/][^\s\\/'":]+)+[\\/]([^\s\\/'":]+)/g, '$1');
}

function sizeOf(size: unknown, format: unknown): FilmRenderSize | null {
  if (size === undefined || size === null) return sizeForFormat(typeof format === 'string' ? format : undefined);
  const s = size as Record<string, unknown>;
  const width = Number(s.width), height = Number(s.height);
  const ok = (v: number) => Number.isInteger(v) && v >= 16 && v <= 4096 && v % 2 === 0;
  return ok(width) && ok(height) ? { width, height } : null;
}

const sec = (frames: number, fps: number) => Number((frames / fps).toFixed(6)).toString();

/** Build the ffmpeg invocation (args WITHOUT the binary) for an exact film render. */
export function buildFilmRender(opts: FilmRenderOptions): FilmRenderPlan {
  const { clips, size: { width: W, height: H }, fps, outPath } = opts;
  if (clips.length === 0) throw new Error('A film needs at least one clip.');
  const frames = clips.map((c) => Math.max(1, Math.round(c.sec * fps)));
  const totalFrames = frames.reduce((a, b) => a + b, 0);

  // Transition OUT of clip i (none after the last clip).
  const degraded: FilmDegraded[] = [];
  const transitions: FilmRenderPlan['transitions'] = [];
  const outT: number[] = clips.map((c, i) => {
    if (i === clips.length - 1) return 0;
    const x = xfadeOf(c.transition);
    if (x === undefined) { degraded.push({ index: i, ...(c.label ? { label: c.label } : {}), transition: c.transition as string }); return 0; }
    if (x === null) return 0;
    const d = Math.min(Math.max(1, Math.round((c.transitionSec ?? DEFAULT_TRANSITION_SEC) * fps)), frames[i] - 1);
    if (d < 1) return 0;
    transitions.push({ index: i, frames: d, xfade: x });
    return d;
  });

  const args: string[] = ['-hide_banner', '-nostdin', '-y'];
  const chains: string[] = [];
  clips.forEach((c, i) => {
    const lead = i > 0 ? outT[i - 1] : 0;          // incoming transition: start `lead` frames early
    const segF = frames[i] + lead;
    let startPad = 0;
    if (c.kind === 'video') {
      const inF = Math.round((c.inSec ?? 0) * fps);
      const startF = Math.max(0, inF - lead);
      startPad = lead - (inF - startF);              // frames the source cannot give before its in point
      const readF = segF - startPad;
      args.push('-ss', sec(startF, fps), '-t', sec(readF + 2, fps), '-i', c.path);
    } else {
      args.push('-loop', '1', '-framerate', String(fps), '-t', sec(segF + 1, fps), '-i', c.path);
    }
    chains.push(
      `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,` +
      `fps=${fps},format=yuv420p,` +
      (startPad > 0 ? `tpad=start_mode=clone:start=${startPad},` : '') +
      `tpad=stop_mode=clone:stop=${segF},trim=end_frame=${segF},setpts=PTS-STARTPTS,settb=1/${fps}[s${i}]`,
    );
  });

  // Runs of cut-joined clips → concat; runs joined by transitions → xfade at the outgoing clip's tail.
  const runs: number[][] = [[0]];
  for (let i = 1; i < clips.length; i++) {
    if (outT[i - 1] > 0) runs.push([i]); else runs[runs.length - 1].push(i);
  }
  const runLabel = runs.map((run, r) => {
    if (run.length === 1) return `s${run[0]}`;
    chains.push(`${run.map((i) => `[s${i}]`).join('')}concat=n=${run.length}:v=1:a=0,settb=1/${fps}[r${r}]`);
    return `r${r}`;
  });
  let cur = runLabel[0];
  let doneF = runs[0].reduce((a, i) => a + frames[i], 0);   // output length so far = Σ band frames
  for (let r = 1; r < runs.length; r++) {
    const into = runs[r][0] - 1;                              // clip whose tail the transition eats
    const d = outT[into];
    const x = transitions.find((t) => t.index === into)!.xfade;
    const label = r === runs.length - 1 ? 'vx' : `x${r}`;
    chains.push(`[${cur}][${runLabel[r]}]xfade=transition=${x}:duration=${sec(d, fps)}:offset=${sec(doneF - d, fps)},settb=1/${fps}[${label}]`);
    cur = label;
    doneF += runs[r].reduce((a, i) => a + frames[i], 0);
  }
  chains.push(`[${cur}]trim=end_frame=${totalFrames},setpts=PTS-STARTPTS[vout]`);
  if (opts.audioPath) {
    args.push('-i', opts.audioPath);
    chains.push(`[${clips.length}:a:0]apad,atrim=end=${sec(totalFrames, fps)},asetpts=PTS-STARTPTS[aout]`);
  }
  const filtergraph = chains.join(';');

  args.push('-filter_complex', filtergraph, '-map', '[vout]');
  if (opts.audioPath) args.push('-map', '[aout]', '-c:a', 'aac', '-b:a', '160k');
  else args.push('-an');
  args.push(
    '-r', String(fps), '-frames:v', String(totalFrames),
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    outPath,
  );
  return { args, filtergraph, frames, totalFrames, expectedSec: totalFrames / fps, transitions, degraded };
}
