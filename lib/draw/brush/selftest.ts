import type { SelfTestResult } from '../selftests';
import type { BrushParams, StrokeInput } from '../types';
import { BRUSH_PRESETS, cloneBrush } from './presets';
import { createBrushRenderer } from './rasterize';
import { drawStroke, renderPresetSwatches, sCurvePoints, swatchBrush, swatchUnderlay } from './swatches';

export { renderPresetSwatches } from './swatches';

/** Browser self-checks for the brush engine (run on /dev/draw-selftest). Numbers are measured from pixels. */

const W = 256, H = 128;

function canvas(w = W, h = H) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d', { willReadFrequently: true })! };
}
const alphaAt = (g: CanvasRenderingContext2D, x: number, y: number) => g.getImageData(x, y, 1, 1).data[3] / 255;
function stats(g: CanvasRenderingContext2D, x = 0, y = 0, w = g.canvas.width, h = g.canvas.height) {
  const d = g.getImageData(x, y, w, h).data;
  let painted = 0, max = 0, mid = 0, sum = 0;
  for (let i = 3; i < d.length; i += 4) {
    const a = d[i];
    sum += a / 255;
    if (a > 0) painted++;
    if (a > max) max = a;
    if (a !== 0 && a !== 255) mid++;
  }
  return { painted, max: max / 255, px: d.length / 4, mid, sum };
}
function hash(g: CanvasRenderingContext2D) {
  const d = g.getImageData(0, 0, g.canvas.width, g.canvas.height).data;
  let h = 2166136261;
  for (let i = 0; i < d.length; i++) { h ^= d[i]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
const hline = (y: number, x0 = 16, x1 = W - 16, n = 40, pressure = 1): StrokeInput[] =>
  Array.from({ length: n }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / (n - 1), y, pressure, tiltX: 0, tiltY: 0, t: i * 8, pointerType: 'pen' as const }));
const preset = (id: string) => BRUSH_PRESETS.find((b) => b.id === id)!;
const plain = (patch: Partial<BrushParams>) => cloneBrush(preset('paint-hard-round'), {
  smoothing: { streamline: 0, window: 0, pullString: false }, dynamics: { ...preset('paint-hard-round').dynamics, pressureSize: { points: [[0, 1], [1, 1]] } }, ...patch,
});

export async function selftest(): Promise<SelfTestResult[]> {
  const out: SelfTestResult[] = [];
  const push = (name: string, ok: boolean, detail: string) => out.push({ area: 'brush', name, ok, detail });
  const guard = (name: string, f: () => void) => { try { f(); } catch (e) { push(name, false, 'threw: ' + String(e)); } };
  if (typeof document === 'undefined') return [{ area: 'brush', name: 'environment', ok: false, detail: 'no document' }];

  // 1. every preset paints (and the opacity ceiling holds)
  let presetOk = 0;
  const fails: string[] = [];
  for (const p of BRUSH_PRESETS) guard(`preset ${p.id}`, () => {
    const { g } = canvas();
    const b = swatchBrush(p, H);
    swatchUnderlay(g, b, W, H);
    const before = hash(g);
    const beforeStats = stats(g);
    const { dabs, dirty } = drawStroke(g, b, sCurvePoints(W, H), { seed: 3, color: '#2040ff' });
    const s = stats(g);
    let ok: boolean, detail: string;
    if (b.eraser) {
      ok = s.sum < beforeStats.sum - 50;
      detail = `${dabs.length} dabs, removed Σα ${(beforeStats.sum - s.sum).toFixed(0)} px-equivalents (${beforeStats.painted - s.painted} px fully cleared)`;
    } else if (b.category === 'smudge') {
      ok = hash(g) !== before;
      detail = `${dabs.length} dabs, canvas changed (smudged bands)`;
    } else {
      const ceiling = b.blend === 'normal' ? b.opacity + 0.02 : 1;
      ok = s.painted > 0 && s.max <= ceiling;
      detail = `${dabs.length} dabs, painted ${s.painted} px, max α ${s.max.toFixed(3)} ≤ opacity ${b.opacity}+0.02`;
    }
    if (dirty) detail += `, dirty ${dirty.w}×${dirty.h}`;
    if (ok) presetOk++; else fails.push(p.id);
    push(`preset ${p.id}`, ok, detail);
  });
  push('all presets paint', presetOk === BRUSH_PRESETS.length, `${presetOk}/${BRUSH_PRESETS.length} presets passed${fails.length ? '; failed: ' + fails.join(', ') : ''}`);

  // 2. stroke opacity ceiling with a self-crossing stroke
  guard('opacity ceiling', () => {
    const { g } = canvas();
    const b = plain({ size: 24, opacity: 0.4, flow: 1, hardness: 1, spacing: 0.05 });
    const zig: StrokeInput[] = [];
    for (let i = 0; i < 60; i++) zig.push({ x: i % 2 ? 230 - i : 20 + i, y: 20 + i * 1.5, pressure: 1, tiltX: 0, tiltY: 0, t: i * 8, pointerType: 'pen' });
    drawStroke(g, b, zig);
    const s = stats(g);
    push('opacity ceiling (self-crossing, flow 1, opacity 0.4)', s.max <= 0.42 && s.max >= 0.38, `max α ${s.max.toFixed(3)} (expected 0.40 ± 0.02), painted ${s.painted} px`);
  });

  // 3. flow builds up under the ceiling
  guard('flow build-up', () => {
    const { g } = canvas();
    const b = plain({ size: 24, opacity: 1, flow: 0.2, hardness: 1, spacing: 0.05 });
    drawStroke(g, b, hline(64));
    const inside = alphaAt(g, 128, 64);
    const { g: g2 } = canvas();
    createBrushRenderer(g2, b, { alphaLock: false }).stamp([{ x: 64, y: 64, size: 24, opacity: 0.2, angle: 0, roundness: 1, color: '#000' }]);
    const single = alphaAt(g2, 64, 64);
    push('flow build-up (flow 0.2)', single > 0.17 && single < 0.23 && inside > 0.6, `single dab α ${single.toFixed(3)}, inside stroke α ${inside.toFixed(3)} (overlapping dabs build up)`);
  });

  // 4. soft vs hard edge profile
  guard('hardness profile', () => {
    const prof = (hardness: number) => {
      const { g } = canvas(128, 128);
      createBrushRenderer(g, plain({ hardness }), { alphaLock: false }).stamp([{ x: 64, y: 64, size: 80, opacity: 1, angle: 0, roundness: 1, color: '#000' }]);
      return [0, 0.5, 0.8, 0.95].map((f) => alphaAt(g, Math.round(64 + f * 40), 64));
    };
    const hard = prof(1), soft = prof(0);
    const ok = hard[0] > 0.97 && hard[2] > 0.97 && soft[0] > 0.9 && soft[1] < 0.75 && soft[2] < 0.25 && soft[3] < hard[3];
    push('soft vs hard edge profile', ok, `α at r·[0,.5,.8,.95] hard=[${hard.map((v) => v.toFixed(2)).join(',')}] soft=[${soft.map((v) => v.toFixed(2)).join(',')}]`);
  });

  // 5. eraser
  guard('eraser', () => {
    const { g } = canvas();
    g.fillStyle = '#ff0000'; g.fillRect(0, 0, W, H);
    drawStroke(g, plain({ size: 20, eraser: true }), hline(64));
    const s = stats(g);
    push('eraser removes pixels (destination-out)', alphaAt(g, 128, 64) === 0 && s.painted < s.px, `α at stroke centre ${alphaAt(g, 128, 64)}, cleared ${s.px - s.painted} px, untouched corner α ${alphaAt(g, 2, 2)}`);
  });

  // 6. alpha lock
  guard('alpha lock', () => {
    const { g } = canvas();
    g.fillStyle = '#ff0000'; g.fillRect(0, 0, W / 2, H);
    drawStroke(g, plain({ size: 30 }), hline(64), { alphaLock: true, color: '#0000ff' });
    const right = stats(g, W / 2, 0, W / 2, H);
    const px = g.getImageData(64, 64, 1, 1).data;
    push('alpha lock keeps transparent pixels transparent (source-atop)', right.painted === 0 && px[2] > 200 && px[3] === 255, `right half painted px ${right.painted}; left pixel rgba(${px.join(',')})`);
  });

  // 7. selection clip
  guard('clip', () => {
    const { g } = canvas();
    const { c: mask, g: mg } = canvas();
    mg.fillStyle = '#fff'; mg.fillRect(0, 0, W / 2, H);
    drawStroke(g, plain({ size: 30 }), hline(64), { clip: mask });
    const right = stats(g, W / 2 + 1, 0, W / 2 - 1, H), left = stats(g, 0, 0, W / 2, H);
    push('clip mask confines paint', right.painted === 0 && left.painted > 500, `inside mask ${left.painted} px, outside mask ${right.painted} px`);
  });

  // 8. determinism
  guard('determinism', () => {
    const b = preset('air-spray');
    const a = canvas(), c = canvas();
    drawStroke(a.g, b, sCurvePoints(W, H), { seed: 99 });
    drawStroke(c.g, b, sCurvePoints(W, H), { seed: 99 });
    const d = canvas();
    drawStroke(d.g, b, sCurvePoints(W, H), { seed: 100 });
    push('same seed → identical pixels', hash(a.g) === hash(c.g) && hash(a.g) !== hash(d.g), `hash seed99 ${hash(a.g)} / ${hash(c.g)}, seed100 ${hash(d.g)}`);
  });

  // 9. grain
  guard('grain', () => {
    const { g } = canvas();
    drawStroke(g, preset('comic-halftone'), hline(64), { color: '#000' });
    const s = stats(g, 40, 50, 170, 28);
    const ratio = s.painted / s.px;
    const tx = canvas(), mv = canvas();
    const base = plain({ size: 40, grain: { id: 'paper', scale: 1, depth: 0.9, mode: 'texturized' } });
    drawStroke(tx.g, base, hline(64));
    drawStroke(mv.g, cloneBrush(base, { grain: { ...base.grain, mode: 'moving' } }), hline(64));
    push('grain (halftone dots, texturized ≠ moving)', ratio > 0.15 && ratio < 0.8 && hash(tx.g) !== hash(mv.g), `halftone coverage ${(ratio * 100).toFixed(1)} % of stroke core; paper texturized hash ${hash(tx.g)} vs moving ${hash(mv.g)}`);
  });

  // 10. pixel-perfect aliasing
  guard('pixel', () => {
    const { g } = canvas();
    drawStroke(g, preset('pixel-1'), sCurvePoints(W, H).map((p) => ({ ...p, pointerType: 'mouse' as const })), { color: '#000' });
    const s = stats(g);
    push('pixel brush is aliased (α ∈ {0,1})', s.mid === 0 && s.painted > 50, `painted ${s.painted} px, partial-alpha px ${s.mid}`);
  });

  // 11. wet mix picks up colour
  guard('wet mix', () => {
    const { g } = canvas();
    g.fillStyle = '#ff0000'; g.fillRect(0, 0, W / 2, H);
    g.fillStyle = '#0000ff'; g.fillRect(W / 2, 0, W / 2, H);
    drawStroke(g, preset('smudge-soft-blend'), hline(64, 30, 220, 50).map((p) => ({ ...p, pointerType: 'mouse' as const })));
    const px = g.getImageData(150, 64, 1, 1).data;
    push('wet mix / smudge drags colour', px[0] > 40, `pixel at x=150 (blue side) rgba(${px.join(',')}) — red dragged in`);
  });

  // 12. dirty rect covers paint
  guard('dirty rect', () => {
    const { g } = canvas();
    const { dirty } = drawStroke(g, plain({ size: 16 }), hline(40, 50, 180, 20));
    const s = stats(g);
    const inside = dirty ? stats(g, dirty.x, dirty.y, dirty.w, dirty.h).painted : 0;
    push('dirty rect contains every painted pixel', !!dirty && inside === s.painted, `dirty ${JSON.stringify(dirty)}, painted ${s.painted}, inside ${inside}`);
  });

  // 13. swatches
  guard('swatches', () => {
    const t0 = performance.now();
    const sw = renderPresetSwatches(96);
    const ids = Object.keys(sw);
    const ok = ids.length === BRUSH_PRESETS.length && ids.every((k) => sw[k].startsWith('data:image/png') && sw[k].length > 300);
    push('renderPresetSwatches(96)', ok, `${ids.length} swatches in ${Math.round(performance.now() - t0)} ms, smallest ${Math.min(...ids.map((k) => sw[k].length))} chars`);
    if (typeof window !== 'undefined') (window as unknown as { __brushSwatches?: Record<string, string> }).__brushSwatches = sw;
  });

  // 14. cost of one stroke on a GPU-backed 1024² layer (the studio's case)
  guard('stroke cost', () => {
    const pts = sCurvePoints(1024, 1024, 120);
    const times = ['ink-studio-pen', 'paint-hard-round', 'pencil-6b', 'wc-round', 'smudge-dulling'].map((id) => {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
      const g = c.getContext('2d')!;
      const t0 = performance.now();
      drawStroke(g, cloneBrush(preset(id), { size: 30 }), pts, { color: '#335' });
      g.getImageData(0, 0, 1, 1); // flush the GPU queue so the time is real
      return `${id} ${(performance.now() - t0).toFixed(0)} ms`;
    });
    push('stroke cost (1024² GPU layer, 120 samples, flushed)', true, times.join('; ') + ' — informational; headless Chrome renders with SwiftShader (software GL)');
  });

  return out;
}
