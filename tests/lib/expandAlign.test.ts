import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { alignmentHelps, channelStats, colourTransfer, findAlignment, fitError, type Gray } from '@/lib/expand/align';
import { fitModelOutput } from '@/lib/expand/server';

/** Smooth random texture (sum of sines) so bilinear sampling is meaningful. */
function texture(w: number, h: number, seed = 1): (x: number, y: number) => number {
  const waves = Array.from({ length: 6 }, (_, i) => ({
    fx: 0.05 + ((seed * 37 + i * 13) % 17) / 90,
    fy: 0.04 + ((seed * 53 + i * 7) % 19) / 95,
    p: i * 1.7 + seed,
  }));
  void w; void h;
  return (x, y) => 128 + waves.reduce((acc, wv) => acc + 18 * Math.sin(wv.fx * x + wv.fy * y + wv.p), 0);
}

function render(w: number, h: number, f: (x: number, y: number) => number): Gray {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) data[y * w + x] = f(x + 0.5, y + 0.5);
  return { data, w, h };
}

describe('findAlignment', () => {
  const f = texture(200, 120, 3);
  const rect = { x: 50, y: 20, w: 100, h: 80 };
  // The original: what sits in rect.
  const orig = render(rect.w, rect.h, (u, v) => f(rect.x + u, rect.y + v));

  it('finds no correction when the model kept the original in place', () => {
    const model = render(200, 120, f);
    const a = findAlignment(model, orig, rect);
    expect(a.scale).toBeCloseTo(1, 2);
    expect(Math.abs(a.dx)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(a.dy)).toBeLessThanOrEqual(0.5);
    expect(alignmentHelps(a)).toBe(false);
  });

  it('recovers a shift and a zoom the model introduced', () => {
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    const s = 1.03; const dx = 3; const dy = -2;
    // model(x) shows original content at (x − c − d)/s + c
    const model = render(200, 120, (x, y) => f((x - cx - dx) / s + cx, (y - cy - dy) / s + cy));
    const a = findAlignment(model, orig, rect);
    expect(a.scale).toBeCloseTo(s, 2);
    expect(a.dx).toBeCloseTo(dx, 0);
    expect(a.dy).toBeCloseTo(dy, 0);
    expect(alignmentHelps(a)).toBe(true);
    expect(a.error).toBeLessThan(a.identityError * 0.2);
  });

  it('is robust to an exposure change (mean-removed error)', () => {
    const model = render(200, 120, (x, y) => f(x, y) + 25);
    expect(fitError(model, orig, rect, 1, 0, 0)).toBeLessThan(1e-6);
  });
});

describe('colourTransfer', () => {
  it('maps the redraw stats onto the original, bounded', () => {
    const t = colourTransfer({ mean: [100, 100, 100], std: [20, 20, 20] }, { mean: [110, 95, 100], std: [22, 20, 20] });
    expect(t.needed).toBe(true);
    expect(t.a[0]).toBeCloseTo(1.1, 2);
    expect(t.a[0] * 100 + t.b[0]).toBeCloseTo(110, 5);
    const wild = colourTransfer({ mean: [10, 10, 10], std: [2, 2, 2] }, { mean: [250, 250, 250], std: [90, 90, 90] });
    expect(Math.max(...wild.a)).toBeLessThanOrEqual(1.25);
    expect(Math.max(...wild.b)).toBeLessThanOrEqual(40);
    expect(wild.needed).toBe(false); // 240 apart: the model drew something else, do not trust
    expect(colourTransfer({ mean: [100, 100, 100], std: [20, 20, 20] }, { mean: [100.5, 100, 100], std: [20, 20, 20] }).needed).toBe(false);
  });
  it('channelStats reads RGB(A) buffers', () => {
    const st = channelStats(Buffer.from([10, 20, 30, 255, 30, 40, 50, 255]), 4);
    expect(st.mean).toEqual([20, 30, 40]);
    expect(st.std[0]).toBeCloseTo(10, 5);
  });
});

describe('fitModelOutput (sharp)', () => {
  it('undoes a model shift so the redraw lines up with the original', async () => {
    const W = 480; const H = 270;
    const f = texture(W, H, 5);
    const rgb = (g: (x: number, y: number) => number, w: number, h: number) => {
      const buf = Buffer.alloc(w * h * 3);
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
        const v = Math.max(0, Math.min(255, Math.round(g(x + 0.5, y + 0.5))));
        buf[(y * w + x) * 3] = v; buf[(y * w + x) * 3 + 1] = v; buf[(y * w + x) * 3 + 2] = v;
      }
      return sharp(buf, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
    };
    const rect = { x: 120, y: 0, w: 240, h: 270 };
    const source = await rgb((u, v) => f(rect.x + u, v), rect.w, rect.h);
    // Model moved everything 6 px right and brightened it.
    const model = await rgb((x, y) => f(x - 6, y) + 12, W, H);
    const { base, correction } = await fitModelOutput(model, source, { w: W, h: H }, rect, rect, { w: W, h: H }, { x: 0, y: 0 });
    expect(correction).toBeDefined();
    expect(correction!.dx).toBeCloseTo(6, 0);
    expect(correction!.colour).toBe(true);
    const out = await sharp(base).greyscale().raw().toBuffer();
    const raw = await sharp(model).greyscale().raw().toBuffer();
    // Just outside the original's left edge the base now continues the original's texture
    // (compared with the uncorrected model output, which is 6 px off and 12 levels brighter).
    const meanErr = (img: Buffer) => {
      let err = 0; let n = 0;
      for (let y = 40; y < 230; y += 3) for (const x of [100, 110, 118]) { err += Math.abs(img[y * W + x] - f(x + 0.5, y + 0.5)); n += 1; }
      return err / n;
    };
    expect(meanErr(out)).toBeLessThan(meanErr(raw) * 0.3);
  });
});
