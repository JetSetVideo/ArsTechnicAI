// R13 lane EXPORT — pure Film render plan (lib/media/filmRender.ts). No ffmpeg here: the real renders are in
// artifacts/r13-film/export/HANDOFF.md (ffprobe 15.000000 s / 360 frames at 1080×1920).
import { describe, expect, it } from 'vitest';
import {
  buildFilmRender, checkFilmBody, filmOutputName, filmSlug, generatedNameOf, sizeForFormat, xfadeOf,
  type FilmRenderClip,
} from '@/lib/media/filmRender';
import { isGeneratedName } from '@/lib/storage/generatedFiles';

const still = (name: string, sec: number, transition?: string, transitionSec?: number): FilmRenderClip => ({
  src: `/generated/${name}`, path: `/abs/${name}`, kind: 'image', sec,
  ...(transition ? { transition } : {}), ...(transitionSec ? { transitionSec } : {}), label: name,
});
const SIZE = { width: 1080, height: 1920 };
const plan = (clips: FilmRenderClip[], fps = 24) => buildFilmRender({ clips, size: SIZE, fps, outPath: '/out/film.mp4' });
const reel = () => [still('a.png', 2), still('b.png', 2), still('c.png', 2), still('d.png', 4.5), still('e.png', 4.5)];

describe('film render plan — exact length', () => {
  it('2/2/2/4.5/4.5 at 24 fps → 360 frames = 15 s, capped with -frames:v, no concat demuxer', () => {
    const p = plan(reel());
    expect(p.frames).toEqual([48, 48, 48, 108, 108]);
    expect(p.totalFrames).toBe(360);
    expect(p.expectedSec).toBe(15);
    expect(p.args.join(' ')).toContain('-frames:v 360');
    expect(p.args).not.toContain('concat');               // no demuxer (its duplicate last frame added ~3 s)
    expect(p.filtergraph).toContain('concat=n=5:v=1:a=0');
    expect(p.filtergraph.match(/trim=end_frame=(\d+)/g)).toEqual(
      ['trim=end_frame=48', 'trim=end_frame=48', 'trim=end_frame=48', 'trim=end_frame=108', 'trim=end_frame=108', 'trim=end_frame=360']);
  });

  it('every input is scaled + padded to the export size and the output file comes last', () => {
    const p = plan(reel());
    expect(p.filtergraph.split('scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920').length - 1).toBe(5);
    expect(p.args.at(-1)).toBe('/out/film.mp4');
    expect(p.args.filter((a) => a === '-i')).toHaveLength(5);
    expect(p.args).toContain('-an');
  });

  it('rounds each clip to whole frames (no drift) at 30 fps', () => {
    const p = plan([still('a.png', 1 / 3), still('b.png', 0.2)], 30);
    expect(p.frames).toEqual([10, 6]);
    expect(p.expectedSec).toBeCloseTo(16 / 30, 9);
  });
});

describe('film render plan — video clips', () => {
  it('seeks to inSec and cuts the band length; the clip is never stretched', () => {
    const v: FilmRenderClip = { src: '/generated/c.mp4', path: '/abs/c.mp4', kind: 'video', sec: 2, inSec: 1, outSec: 3 };
    const p = plan([still('a.png', 2), v, still('b.png', 2)]);
    const i = p.args.indexOf('/abs/c.mp4');
    expect(p.args.slice(i - 5, i)).toEqual(['-ss', '1', '-t', expect.any(String), '-i']);
    expect(p.args.filter((a) => a === '-loop')).toHaveLength(2);           // only the two stills loop
    expect(p.filtergraph).toContain('[1:v]scale=1080:1920');
    expect(p.totalFrames).toBe(144);
  });

  it('an incoming transition into a video starts it earlier in the source, or holds its first frame', () => {
    const early: FilmRenderClip = { src: '/generated/c.mp4', path: '/abs/c.mp4', kind: 'video', sec: 2, inSec: 1, outSec: 3 };
    const p1 = plan([still('a.png', 2, 'dissolve', 0.5), early]);
    expect(p1.args[p1.args.indexOf('/abs/c.mp4') - 4]).toBe('0.5');       // -ss 1 − 0.5
    const atZero: FilmRenderClip = { ...early, inSec: 0, outSec: 2 };
    const p2 = plan([still('a.png', 2, 'dissolve', 0.5), atZero]);
    expect(p2.filtergraph).toContain('tpad=start_mode=clone:start=12');
  });
});

describe('film render plan — transitions', () => {
  it('dissolve eats into the OUTGOING clip: xfade offset = border − D, total unchanged', () => {
    const clips = reel();
    clips[0] = still('a.png', 2, 'dissolve', 0.5);
    const p = plan(clips);
    expect(p.totalFrames).toBe(360);
    expect(p.transitions).toEqual([{ index: 0, frames: 12, xfade: 'fade' }]);
    // incoming clip b holds 48 + 12 frames; the cut-run b…e is concatenated first
    expect(p.filtergraph).toContain('trim=end_frame=60');
    expect(p.filtergraph).toContain('xfade=transition=fade:duration=0.5:offset=1.5');
  });

  it('fade-black / fade-white map to fadeblack / fadewhite; chained offsets follow band borders', () => {
    const p = plan([still('a.png', 2, 'fade-black'), still('b.png', 2, 'fade-white', 1), still('c.png', 2)]);
    expect(p.filtergraph).toContain('xfade=transition=fadeblack:duration=0.5:offset=1.5');
    expect(p.filtergraph).toContain('xfade=transition=fadewhite:duration=1:offset=3');
    expect(p.totalFrames).toBe(144);
  });

  it('unsupported transitions render as cuts and are listed in degraded', () => {
    const p = plan([still('a.png', 2, 'wipe'), still('b.png', 2, 'morph'), still('c.png', 2, 'cut'), still('d.png', 2)]);
    expect(p.degraded).toEqual([{ index: 0, label: 'a.png', transition: 'wipe' }, { index: 1, label: 'b.png', transition: 'morph' }]);
    expect(p.filtergraph).not.toContain('xfade');
    expect(xfadeOf('cut')).toBeNull();
    expect(xfadeOf('iris')).toBeUndefined();
  });

  it('a transition is clamped below the outgoing clip length; the last clip has none', () => {
    const p = plan([still('a.png', 0.25, 'dissolve', 3), still('b.png', 1, 'dissolve')]);
    expect(p.transitions).toEqual([{ index: 0, frames: 5, xfade: 'fade' }]);
    expect(p.totalFrames).toBe(30);
  });
});

describe('film render request — /generated only, size from format', () => {
  const body = (clips: unknown[], extra: Record<string, unknown> = {}) => checkFilmBody({ clips, ...extra }, isGeneratedName);

  it('accepts /generated/<name> (query stripped, URI-decoded) and rejects everything else', () => {
    expect(generatedNameOf('/generated/imp-1-a.webp?v=2', isGeneratedName)).toBe('imp-1-a.webp');
    expect(generatedNameOf('/generated/a%20b.png', isGeneratedName)).toBeNull();      // space fails the name guard
    for (const bad of ['/generated/../.env.local', '/generated/sub/a.png', '/generated/%2e%2e%2fx', '/exports/a.mp4',
      'public/generated/a.png', '/etc/passwd', 'data:image/png;base64,AAAA', 'https://x.test/generated/a.png', 42, null]) {
      expect(generatedNameOf(bad, isGeneratedName), String(bad)).toBeNull();
    }
    const r = body([{ src: '/generated/a.png', kind: 'image', sec: 2 }, { src: '/generated/../../etc/passwd', kind: 'image', sec: 2, label: 'evil' }]);
    expect(r).toEqual({ ok: false, error: 'clip 2 (evil): src must be a /generated/<file> picture or video' });
  });

  it('validates kind, sec and in/out', () => {
    expect(body([{ src: '/generated/a.png', kind: 'gif', sec: 2 }]).ok).toBe(false);
    expect(body([{ src: '/generated/a.png', kind: 'image', sec: 0 }]).ok).toBe(false);
    expect(body([{ src: '/generated/a.mp4', kind: 'video', sec: 2, inSec: 3, outSec: 1 }]).ok).toBe(false);
    expect(body([]).ok).toBe(false);
  });

  it('size: explicit even size wins, else the film/project format (9:16 → 1080×1920), else 1920×1080', () => {
    const one = [{ src: '/generated/a.png', kind: 'image', sec: 2 }];
    expect(body(one, { format: '9:16' })).toMatchObject({ ok: true, size: { width: 1080, height: 1920 }, fps: 24 });
    expect(body(one, { size: { width: 720, height: 1280 }, fps: 30 })).toMatchObject({ ok: true, size: { width: 720, height: 1280 }, fps: 30 });
    expect(body(one, { size: { width: 721, height: 1280 } }).ok).toBe(false);
    expect(sizeForFormat(undefined)).toEqual({ width: 1920, height: 1080 });
    expect(sizeForFormat('4:5')).toEqual({ width: 1080, height: 1350 });
  });

  it('output names: film-<slug>-<n>.mp4 with a safe slug', () => {
    expect(filmOutputName(filmSlug('Été à Paris — Reel #2'), 3)).toBe('film-ete-a-paris-reel-2-3.mp4');
    expect(filmSlug('../../')).toBe('film');
    expect(isGeneratedName(filmOutputName(filmSlug('x'.repeat(300)), 12))).toBe(true);
  });
});
