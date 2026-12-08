// ─────────────────────────────────────────────────────────────────────────────
// Expand Image — line the model's redraw up with the original. Pure, no I/O.
//
// Image models repaint the whole frame, including the part that was already
// there, and they often nudge it: a few pixels of shift, a percent of zoom, a
// slightly different exposure. Pasting the true original back over a shifted
// redraw breaks every line that crosses the seam. So before compositing we
// search (on small greyscale copies) for the scale + shift that best maps the
// original onto the redraw, and measure the colour difference between them.
// ─────────────────────────────────────────────────────────────────────────────

export interface Gray { data: Float32Array | Uint8Array; w: number; h: number }
export interface SmallRect { x: number; y: number; w: number; h: number }

export interface Alignment {
  /** Model content size relative to the original (1 = same). */
  scale: number;
  /** Shift of the original's centre inside the model frame, in the small image's pixels. */
  dx: number;
  dy: number;
  /** Mean squared error (mean-removed) at the best fit and with no correction. */
  error: number;
  identityError: number;
}

function sample(img: Gray, x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const i = y0 * img.w + x0;
  const d = img.data;
  return (d[i] * (1 - fx) + d[i + 1] * fx) * (1 - fy) + (d[i + img.w] * (1 - fx) + d[i + img.w + 1] * fx) * fy;
}

/**
 * Mean-removed MSE between the original (orig, sized like rect) and the model
 * image sampled through: x = cx + s·(u − ow/2) + dx (same for y).
 */
export function fitError(model: Gray, orig: Gray, rect: SmallRect, s: number, dx: number, dy: number, stride = 1): number {
  if (
    !Number.isFinite(stride) || stride <= 0 ||
    !Number.isFinite(s) || !Number.isFinite(dx) || !Number.isFinite(dy) ||
    !rect || !Number.isFinite(rect.x) || !Number.isFinite(rect.y) || !Number.isFinite(rect.w) || !Number.isFinite(rect.h) ||
    !model || !model.data || !Number.isFinite(model.w) || !Number.isFinite(model.h) || model.w < 2 || model.h < 2 ||
    !orig || !orig.data || !Number.isFinite(orig.w) || !Number.isFinite(orig.h) || orig.w <= 0 || orig.h <= 0 ||
    model.data.length < model.w * model.h ||
    orig.data.length < orig.w * orig.h
  ) {
    return Infinity;
  }
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  let n = 0;
  let sumA = 0; let sumB = 0; let sumAA = 0; let sumBB = 0; let sumAB = 0;
  for (let v = 0; v < orig.h; v += stride) {
    const y = cy + s * (v + 0.5 - orig.h / 2) + dy - 0.5;
    if (y < 0 || y >= model.h - 1) continue;
    for (let u = 0; u < orig.w; u += stride) {
      const x = cx + s * (u + 0.5 - orig.w / 2) + dx - 0.5;
      if (x < 0 || x >= model.w - 1) continue;
      const a = orig.data[v * orig.w + u];
      const b = sample(model, x, y);
      n += 1; sumA += a; sumB += b; sumAA += a * a; sumBB += b * b; sumAB += a * b;
    }
  }
  if (n === 0 || n < (orig.w * orig.h) / (stride * stride) / 2) return Infinity; // mostly outside the frame
  // E[(a − ā − (b − b̄))²]
  const ma = sumA / n;
  const mb = sumB / n;
  const err = (sumAA / n - ma * ma) + (sumBB / n - mb * mb) - 2 * (sumAB / n - ma * mb);
  return Number.isFinite(err) ? err : Infinity;
}

export function findAlignment(
  model: Gray,
  orig: Gray,
  rect: SmallRect,
  opts: { maxShift?: number; maxScale?: number } = {},
): Alignment {
  const defaultShift = rect && Number.isFinite(rect.w) && Number.isFinite(rect.h)
    ? Math.max(2, Math.round(Math.min(Math.max(0, rect.w), Math.max(0, rect.h)) * 0.04))
    : 2;
  const maxShift = typeof opts.maxShift === 'number' && Number.isFinite(opts.maxShift) && opts.maxShift >= 0
    ? opts.maxShift
    : defaultShift;
  const maxScale = typeof opts.maxScale === 'number' && Number.isFinite(opts.maxScale) && opts.maxScale >= 0
    ? opts.maxScale
    : 0.05;
  const identityError = fitError(model, orig, rect, 1, 0, 0);
  let best = { scale: 1, dx: 0, dy: 0, error: identityError };
  // Coarse: every 2 px, scale step 0.01, every other pixel sampled.
  for (let s = 1 - maxScale; s <= 1 + maxScale + 1e-9; s += 0.01) {
    for (let dy = -maxShift; dy <= maxShift; dy += 2) {
      for (let dx = -maxShift; dx <= maxShift; dx += 2) {
        const e = fitError(model, orig, rect, s, dx, dy, 2);
        if (e < best.error) best = { scale: s, dx, dy, error: e };
      }
    }
  }
  // Fine: ±1.5 px in 0.25 px steps, ±0.01 scale in 0.0025 steps, full sampling.
  const start = { ...best };
  best = { ...start, error: fitError(model, orig, rect, start.scale, start.dx, start.dy) };
  for (let s = start.scale - 0.01; s <= start.scale + 0.01 + 1e-9; s += 0.0025) {
    for (let dy = start.dy - 1.5; dy <= start.dy + 1.5 + 1e-9; dy += 0.25) {
      for (let dx = start.dx - 1.5; dx <= start.dx + 1.5 + 1e-9; dx += 0.25) {
        const e = fitError(model, orig, rect, s, dx, dy);
        if (e < best.error) best = { scale: s, dx, dy, error: e };
      }
    }
  }
  return { ...best, scale: Math.round(best.scale * 10000) / 10000, identityError };
}

/** Worth correcting: clearly better than leaving it, and not a degenerate fit. */
export function alignmentHelps(a: Alignment): boolean {
  if (
    !a ||
    !Number.isFinite(a.error) ||
    !Number.isFinite(a.identityError) ||
    !Number.isFinite(a.scale) ||
    !Number.isFinite(a.dx) ||
    !Number.isFinite(a.dy)
  ) {
    return false;
  }
  const moved = Math.abs(a.scale - 1) > 0.002 || Math.abs(a.dx) >= 0.5 || Math.abs(a.dy) >= 0.5;
  return moved && a.error < a.identityError * 0.9;
}

export interface ChannelStats { mean: number[]; std: number[] }

export function channelStats(rgb: Uint8Array | Buffer, channels: number): ChannelStats {
  if (!rgb || !Number.isInteger(channels) || channels < 3 || rgb.length < channels) {
    return { mean: [0, 0, 0], std: [0, 0, 0] };
  }
  const n = Math.floor(rgb.length / channels);
  const mean = [0, 0, 0];
  const sq = [0, 0, 0];
  for (let i = 0; i < n; i += 1) {
    for (let c = 0; c < 3; c += 1) {
      const v = rgb[i * channels + c];
      mean[c] += v;
      sq[c] += v * v;
    }
  }
  return {
    mean: mean.map((m) => m / Math.max(1, n)),
    std: sq.map((s, c) => Math.sqrt(Math.max(0, s / Math.max(1, n) - (mean[c] / Math.max(1, n)) ** 2))),
  };
}

/**
 * Per-channel gain/offset that maps the model's redraw of the original onto the
 * real original, so the new area inherits the original's exposure and colour.
 * Bounded so a bad fit can never wreck the picture.
 */
export function colourTransfer(model: ChannelStats, original: ChannelStats): { a: number[]; b: number[]; needed: boolean } {
  const valid = [0, 1, 2].every(
    (c) =>
      typeof model?.mean?.[c] === 'number' && Number.isFinite(model.mean[c]) &&
      typeof model?.std?.[c] === 'number' && Number.isFinite(model.std[c]) &&
      typeof original?.mean?.[c] === 'number' && Number.isFinite(original.mean[c]) &&
      typeof original?.std?.[c] === 'number' && Number.isFinite(original.std[c]),
  );
  if (!valid) {
    return { a: [1, 1, 1], b: [0, 0, 0], needed: false };
  }
  const a = [0, 1, 2].map((c) => {
    const g = model.std[c] > 1 ? original.std[c] / model.std[c] : 1;
    return Math.max(0.8, Math.min(1.25, g));
  });
  const b = [0, 1, 2].map((c) => Math.max(-40, Math.min(40, original.mean[c] - a[c] * model.mean[c])));
  // A huge gap means the model painted something else over the original's area:
  // the stats are not comparable, so leave the colours alone.
  const trustworthy = [0, 1, 2].every((c) => Math.abs(original.mean[c] - model.mean[c]) <= 48);
  const needed = trustworthy && [0, 1, 2].some((c) => Math.abs(a[c] - 1) > 0.02 || Math.abs(a[c] * model.mean[c] + b[c] - model.mean[c]) > 1.5);
  return { a, b, needed };
}
