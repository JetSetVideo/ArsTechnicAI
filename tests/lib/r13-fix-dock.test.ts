// R13 FIX lane FX-DOCK — Fit scale (DF11 / SB-J2 / SB-J7), inline pictures before export (DF4 / ST-J-2) and the
// export route's input + error hygiene (ST-J-11).
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_PX_PER_SEC, MIN_PX_PER_SEC, clampFitPxPerSec, useFilmEditor } from '@/components/workshop/film/filmEditorStore';
import { FIT_MIN_PX_PER_SEC } from '@/lib/film/header';
import { uploadInlineClips, type FilmExportRequest } from '@/components/workshop/film/export/filmExport';
import { MAX_FILM_SEC, checkFilmBody, isMediaName, scrubPaths } from '@/lib/media/filmRender';
import { isGeneratedName } from '@/lib/storage/generatedFiles';

describe('dock zoom — Fit always fits, trims keep the scale (DF11)', () => {
  beforeEach(() => useFilmEditor.setState({ openFilmId: null, pxPerSec: null, keepFit: false }));

  it('a fitted scale may go below the manual floor, down to 0.5 px/s', () => {
    // 60 panels × 2 s in an 870-px timeline = 7.25 px/s (the old floor of 10 overflowed by ~330 px).
    useFilmEditor.getState().setFittedPxPerSec(870 / 120);
    expect(useFilmEditor.getState().pxPerSec).toBeCloseTo(7.25, 5);
    expect(clampFitPxPerSec(0.01)).toBe(FIT_MIN_PX_PER_SEC);
    expect(clampFitPxPerSec(1000)).toBe(MAX_PX_PER_SEC);
  });

  it('manual zoom keeps 10..400 and turns Fit off', () => {
    const st = useFilmEditor.getState();
    st.setKeepFit(true);
    st.setPxPerSec(3);
    expect(useFilmEditor.getState()).toMatchObject({ pxPerSec: MIN_PX_PER_SEC, keepFit: false });
    useFilmEditor.getState().setPxPerSec(9999);
    expect(useFilmEditor.getState().pxPerSec).toBe(MAX_PX_PER_SEC);
  });

  it('opening a film resets to "fit once, then keep" (Fit not toggled on)', () => {
    useFilmEditor.setState({ keepFit: true, pxPerSec: 55 });
    useFilmEditor.getState().open('film-1');
    expect(useFilmEditor.getState()).toMatchObject({ openFilmId: 'film-1', pxPerSec: null, keepFit: false });
  });
});

describe('export — inline pictures are saved to the library first (DF4)', () => {
  const body = (srcs: string[]): FilmExportRequest => ({
    name: 'Film', fps: 24, size: { width: 1920, height: 1080 },
    clips: srcs.map((src, i) => ({ src, kind: 'image', sec: 2, label: `p${i + 1}.png` })),
  });

  it('uploads each distinct data: source once and sends /generated URLs', async () => {
    const calls: string[] = [];
    const upload = async (src: string, label: string) => { calls.push(label); return `/generated/imp-${calls.length}.webp`; };
    const out = await uploadInlineClips(body(['data:image/png;base64,AAAA', '/generated/a.webp', 'data:image/png;base64,AAAA']), upload);
    expect(calls).toEqual(['p1.png']);
    expect(out.clips.map((c) => c.src)).toEqual(['/generated/imp-1.webp', '/generated/a.webp', '/generated/imp-1.webp']);
    expect(checkFilmBody(out, isGeneratedName).ok).toBe(true);
  });

  it('returns the same body when nothing is inline (no upload)', async () => {
    const b = body(['/generated/a.webp']);
    expect(await uploadInlineClips(b, async () => { throw new Error('no upload expected'); })).toBe(b);
  });
});

describe('export route hygiene (ST-J-11)', () => {
  const clip = (src: string, sec = 2) => ({ src, kind: 'image', sec });

  it('refuses /generated files that are not pictures or videos', () => {
    const r = checkFilmBody({ clips: [clip('/generated/generations.json')] }, isGeneratedName);
    expect(r).toEqual({ ok: false, error: 'clip 1: generations.json is not a picture or video file' });
    expect(isMediaName('imp-1-a.webp')).toBe(true);
    expect(isMediaName('film-a-1.MP4')).toBe(true);
    expect(isMediaName('.imp-1.owner.json')).toBe(false);
  });

  it('caps the total film length', () => {
    const clips = Array.from({ length: 3 }, () => clip('/generated/a.webp', 3000));
    expect(checkFilmBody({ clips }, isGeneratedName)).toEqual({ ok: false, error: `The film is longer than ${MAX_FILM_SEC / 3600} hours.` });
  });

  it('never returns absolute paths in an error detail', () => {
    const msg = 'Error opening input file /Users/me/Desktop/ArsTechnicAI/public/generated/x.webp: Invalid data; out /tmp/ars-film-1/film.mp4';
    const out = scrubPaths(msg);
    expect(out).toBe('Error opening input file x.webp: Invalid data; out film.mp4');
    expect(out).not.toMatch(/\/Users|\/tmp/);
  });
});
