// R13 lane DOCK — preview clock, viewer frame (crossfades), ruler maths, project runtime.
import { describe, expect, it } from 'vitest';
import { createFilmClock, type ClockEnv } from '@/components/workshop/film/player/filmClock';
import { viewerFrame } from '@/components/workshop/film/player/viewerLayers';
import { anchoredScroll, rulerTicks } from '@/components/workshop/film/player/ruler';
import { fitPxPerSec } from '@/lib/film/header';
import { runtimeSecOf } from '@/lib/film/format';
import type { FilmBlock, FilmClip, FilmLayout } from '@/lib/film/model';

/** A fake env: manual time, rAF never fires (throttled tab), timers run on `advance`. */
function fakeEnv() {
  let now = 0;
  let timers: { at: number; cb: () => void; id: number }[] = [];
  let nextId = 1;
  const env: ClockEnv = {
    now: () => now,
    raf: () => 0,
    cancelRaf: () => {},
    setTimer: (cb, ms) => { const id = nextId++; timers.push({ at: now + ms, cb, id }); return id; },
    clearTimer: (id) => { timers = timers.filter((t) => t.id !== id); },
  };
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const due = timers[0];
      if (!due || due.at > end) break;
      timers.shift();
      now = due.at;
      due.cb();
    }
    now = end;
  };
  return { env, advance, time: () => now };
}

const clip = (i: number, entryId: string, startF: number, frames: number, media: 'image' | 'video' = 'image'): FilmClip => ({
  key: `n${i}:v`, entryId, nodeId: `n${i}`, variantId: 'v', media, src: `/generated/${i}.webp`, label: `c${i}`,
  groupPath: [], frames, startF, endF: startF + frames, index: i, ...(media === 'video' ? { inF: 24, outF: 24 + frames, sourceFrames: 240 } : {}),
});
function layoutOf(clips: FilmClip[], transitions: Record<string, { transition: string; transitionSec?: number }> = {}): FilmLayout {
  const ids = [...new Set(clips.map((c) => c.entryId))];
  const blocks: FilmBlock[] = ids.map((id, index) => {
    const own = clips.filter((c) => c.entryId === id);
    return {
      entryId: id, index, label: id, timing: 'auto', clips: own, brackets: [], missing: false,
      startF: own[0].startF, endF: own[own.length - 1].endF,
      entry: { id, source: { kind: 'node', id }, timing: 'auto', transition: transitions[id]?.transition ?? 'cut', transitionSec: transitions[id]?.transitionSec },
    };
  });
  const totalF = clips[clips.length - 1].endF;
  return { fps: 24, totalF, totalSec: totalF / 24, blocks, clips, minF: 5, stillF: 72 };
}

describe('film clock (wall-clock derived)', () => {
  it('reaches the end in exactly total seconds with rAF never firing', () => {
    const { env, advance, time } = fakeEnv();
    const clock = createFilmClock(env);
    clock.setTotal(9);
    clock.play();
    let endedAt = -1;
    clock.subscribe(() => { if (!clock.get().playing && endedAt < 0) endedAt = time(); });
    advance(4000);
    expect(clock.get().t).toBeCloseTo(4, 1);
    advance(6000);
    expect(clock.get()).toMatchObject({ t: 9, playing: false });
    expect(Math.abs(endedAt - 9000)).toBeLessThanOrEqual(1);
  });

  it('pause keeps t, play at the end restarts from 0, seek clamps, a shorter film stops the clock', () => {
    const { env, advance } = fakeEnv();
    const clock = createFilmClock(env);
    clock.setTotal(5);
    clock.play();
    advance(1500);
    clock.pause();
    advance(3000);
    expect(clock.get().t).toBeCloseTo(1.5, 5);
    clock.seek(99);
    expect(clock.get().t).toBe(5);
    clock.play();
    expect(clock.get()).toMatchObject({ t: 0, playing: true });
    advance(3000);
    clock.setTotal(2);
    expect(clock.get()).toMatchObject({ t: 2, playing: false, total: 2 });
  });
});

describe('viewer frame', () => {
  const cutLayout = layoutOf([clip(0, 'a', 0, 72), clip(1, 'b', 72, 72, 'video'), clip(2, 'c', 144, 72)]);
  it('shows the clip under the playhead and preloads the next one', () => {
    const f = viewerFrame(cutLayout, 1);
    expect(f.layers.map((l) => [l.clip.key, l.opacity])).toEqual([['n0:v', 1], ['n1:v', 0]]);
    expect(f.layers[1].videoSec).toBeUndefined();
  });
  it('video clips map the playhead to in + local seconds', () => {
    const f = viewerFrame(cutLayout, 4);
    expect(f.layers[0].clip.key).toBe('n1:v');
    expect(f.layers[0].videoSec).toBeCloseTo(1 + 1, 5); // inF 24 = 1 s, 1 s into the clip
  });
  it('a dissolve blends centred on the cut; the total is unchanged', () => {
    const l = layoutOf([clip(0, 'a', 0, 72), clip(1, 'b', 72, 72)], { a: { transition: 'dissolve', transitionSec: 1 } });
    const at = (t: number) => viewerFrame(l, t).layers.filter((x) => x.opacity > 0).map((x) => [x.clip.key, +x.opacity.toFixed(2)]);
    expect(at(2.4)).toEqual([['n0:v', 1]]);
    expect(at(3)).toEqual([['n0:v', 1], ['n1:v', 0.5]]);
    expect(at(3.25)).toEqual([['n0:v', 1], ['n1:v', 0.75]]);
    expect(at(3.6)).toEqual([['n1:v', 1]]);
  });
  it('fade to black goes out then in over a black backdrop', () => {
    const l = layoutOf([clip(0, 'a', 0, 72), clip(1, 'b', 72, 72)], { a: { transition: 'fade-black', transitionSec: 1 } });
    const mid = viewerFrame(l, 3);
    expect(mid.backdrop).toBe('black');
    expect(mid.layers.slice(0, 2).map((x) => x.opacity)).toEqual([0, 0]);
    expect(viewerFrame(l, 2.75).layers[0].opacity).toBeCloseTo(0.5, 5);
  });
  it('inner borders of a block never blend', () => {
    const l = layoutOf([clip(0, 'a', 0, 72), clip(1, 'a', 72, 72)], { a: { transition: 'dissolve', transitionSec: 1 } });
    expect(viewerFrame(l, 3).layers.filter((x) => x.opacity > 0)).toHaveLength(1);
  });
});

describe('ruler + zoom maths', () => {
  it('major ticks are ≥ 72 px apart and labelled in whole steps', () => {
    expect(rulerTicks(9, 100).step).toBe(1);
    expect(rulerTicks(9, 100).major).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(rulerTicks(600, 10).step).toBe(10);
    expect(rulerTicks(9, 400).step).toBe(0.2);
  });
  it('zoom keeps the playhead at the same screen x; fit fills the width', () => {
    const before = 16 + 4 * 100 - 50;
    const scroll = anchoredScroll(50, 4, 100, 200, 16);
    expect(16 + 4 * 200 - scroll).toBe(before);
    expect(fitPxPerSec(9, 932, 16)).toBe(100);
    expect(fitPxPerSec(0, 932, 16)).toBeNull();
  });
});

describe('project runtime', () => {
  it('reads the Create Project runtime chips and typed values', () => {
    expect(runtimeSecOf('15s · 4 pages')).toBe(15);
    expect(runtimeSecOf('3 min')).toBe(180);
    expect(runtimeSecOf('90 min')).toBe(5400);
    expect(runtimeSecOf('0:45')).toBe(45);
    expect(runtimeSecOf('8 pages')).toBeUndefined();
    expect(runtimeSecOf(undefined)).toBeUndefined();
  });
});
