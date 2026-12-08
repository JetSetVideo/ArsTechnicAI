// ─────────────────────────────────────────────────────────────────────────────
// Light Room — the light-plan picture (sent to Nano Banana 3 as a labelled
// reference) and the free approximate preview.
//
// `guideShapes` / `previewShapes` are pure (tested in vitest); the painters
// only execute their commands on a Canvas 2D context (browser only).
// ─────────────────────────────────────────────────────────────────────────────

import { isOffFrame, type ExistingLight, type LightSource } from './lights';
import { displayHex, lightRgb } from './color';

export const GUIDE_MAX_SIDE = 2048;
/** Base picture brightness in the light plan (P-dp-1 §1.4). */
export const GUIDE_DARKEN = 0.45;

export type GuideShape =
  | { kind: 'ring'; n: number; x: number; y: number; r: number; color: string }
  | { kind: 'arrow'; n: number; x1: number; y1: number; x2: number; y2: number; width: number; color: string }
  | { kind: 'disc'; n: number; x: number; y: number; r: number; fill: string; outline: string; outlineWidth: number }
  | { kind: 'number'; n: number; x: number; y: number; text: string; size: number; color: string }
  | { kind: 'chevron'; n: number; x: number; y: number; size: number; dir: 'left' | 'right' | 'up' | 'down'; color: string };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Draw commands for the light plan at w×h pixels. Only lights that are on, numbered in list order. */
export function guideShapes(lights: LightSource[], w: number, h: number): GuideShape[] {
  const long = Math.max(w, h);
  const r = 0.022 * long;
  const out: GuideShape[] = [];
  lights.filter((l) => l.on).forEach((l, i) => {
    const n = i + 1;
    const off = isOffFrame(l);
    // Off-frame lights sit on the clamped edge, inset by the disc radius so they stay readable.
    const px = off ? Math.min(w - r, Math.max(r, clamp01(l.x) * w)) : l.x * w;
    const py = off ? Math.min(h - r, Math.max(r, clamp01(l.y) * h)) : l.y * h;
    const color = displayHex(l.color);
    out.push({ kind: 'ring', n, x: px, y: py, r: (0.03 + l.softness * 0.12) * long, color });
    out.push({ kind: 'arrow', n, x1: px, y1: py, x2: l.aimX * w, y2: l.aimY * h, width: Math.max(2, long / 512), color });
    out.push({ kind: 'disc', n, x: px, y: py, r, fill: color, outline: '#FFFFFF', outlineWidth: Math.max(2, long / 1024) });
    out.push({ kind: 'number', n, x: px, y: py, text: String(n), size: r * 1.2, color: '#000000' });
    if (off) {
      const dir = l.x < 0 ? 'left' : l.x > 1 ? 'right' : l.y < 0 ? 'up' : 'down';
      const d = r * 1.9;
      const cx = dir === 'left' ? px - d : dir === 'right' ? px + d : px;
      const cy = dir === 'up' ? py - d : dir === 'down' ? py + d : py;
      out.push({ kind: 'chevron', n, x: cx, y: cy, size: r * 0.8, dir, color: '#FFFFFF' });
    }
  });
  return out;
}

/** Fit inside GUIDE_MAX_SIDE, keeping the ratio. */
export function guideSize(w: number, h: number): { w: number; h: number } {
  const s = Math.min(1, GUIDE_MAX_SIDE / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

/** Minimal 2D context surface the painters use (a real CanvasRenderingContext2D satisfies it). */
type Ctx = CanvasRenderingContext2D;

export function paintGuideShapes(ctx: Ctx, shapes: GuideShape[]): void {
  for (const s of shapes) {
    ctx.save();
    switch (s.kind) {
      case 'ring':
        ctx.setLineDash([s.r * 0.12, s.r * 0.1]);
        ctx.lineWidth = Math.max(2, s.r * 0.03);
        ctx.strokeStyle = s.color;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.stroke();
        break;
      case 'arrow': {
        const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
        const head = s.width * 4;
        ctx.strokeStyle = s.color; ctx.fillStyle = s.color; ctx.lineWidth = s.width; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2 - Math.cos(a) * head * 0.6, s.y2 - Math.sin(a) * head * 0.6); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(s.x2, s.y2);
        ctx.lineTo(s.x2 - head * Math.cos(a - 0.45), s.y2 - head * Math.sin(a - 0.45));
        ctx.lineTo(s.x2 - head * Math.cos(a + 0.45), s.y2 - head * Math.sin(a + 0.45));
        ctx.closePath(); ctx.fill();
        break;
      }
      case 'disc':
        ctx.fillStyle = s.fill; ctx.strokeStyle = s.outline; ctx.lineWidth = s.outlineWidth;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        break;
      case 'number':
        ctx.fillStyle = s.color; ctx.font = `bold ${Math.round(s.size)}px Helvetica, Arial, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(s.text, s.x, s.y + s.size * 0.05);
        break;
      case 'chevron': {
        const z = s.size;
        const rot = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[s.dir];
        ctx.translate(s.x, s.y); ctx.rotate(rot);
        ctx.strokeStyle = s.color; ctx.lineWidth = Math.max(2, z * 0.3); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(-z * 0.4, -z); ctx.lineTo(z * 0.5, 0); ctx.lineTo(-z * 0.4, z); ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }
}

// ── Free approximate preview ────────────────────────────────────────────────

export const EXISTING_MULTIPLY: Record<ExistingLight, number> = { keep: 1, reduce: 0.5, kill: 0.15 };

export interface PreviewGlow { x: number; y: number; r: number; rgb: [number, number, number]; alpha: number }

/** Radial glows for the preview: radius grows with softness, alpha with power. Only lights that are on. */
export function previewShapes(lights: LightSource[], w: number, h: number): PreviewGlow[] {
  const long = Math.max(w, h);
  return lights.filter((l) => l.on).map((l) => {
    // Light lands between the fixture and its aim point; behind-lights stay on the fixture (rim).
    const t = l.place === 'behind' ? 0.15 : 0.45;
    const x = (l.x + (l.aimX - l.x) * t) * w;
    const y = (l.y + (l.aimY - l.y) * t) * h;
    return { x, y, r: (0.22 + l.softness * 0.5) * long, rgb: lightRgb(l.color), alpha: Math.min(1, 0.1 + l.power * 0.085) };
  });
}

/** Paint the approximate relight of `img` into ctx (already sized w×h). */
export function paintPreview(ctx: Ctx, img: CanvasImageSource, lights: LightSource[], existing: ExistingLight, w: number, h: number): void {
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(img, 0, 0, w, h);
  const m = EXISTING_MULTIPLY[existing] ?? 0.5;
  if (m < 1) {
    ctx.globalCompositeOperation = 'multiply';
    const v = Math.round(255 * m);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, 0, w, h);
  }
  for (const g of previewShapes(lights, w, h)) {
    for (const op of ['soft-light', 'screen'] as const) {
      const grad = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
      const [r, gg, b] = g.rgb;
      const a = op === 'screen' ? g.alpha * 0.55 : g.alpha;
      grad.addColorStop(0, `rgba(${r},${gg},${b},${a})`);
      grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      ctx.globalCompositeOperation = op;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
  }
  ctx.restore();
}

// ── Browser renderers ───────────────────────────────────────────────────────

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Picture could not be loaded'));
    img.src = src;
  });
}

/** Paint the light plan for an already-loaded picture into ctx (w×h). */
export function paintGuide(ctx: Ctx, img: CanvasImageSource, lights: LightSource[], w: number, h: number): void {
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  ctx.filter = `grayscale(1) brightness(${GUIDE_DARKEN})`;
  ctx.drawImage(img, 0, 0, w, h);
  ctx.filter = 'none';
  ctx.restore();
  paintGuideShapes(ctx, guideShapes(lights, w, h));
}

/** The light plan as a PNG data URL at the source's size (≤ 2048 long side). Browser only. */
export async function renderGuidePicture(src: string, lights: LightSource[]): Promise<{ dataUrl: string; width: number; height: number; srcWidth: number; srcHeight: number }> {
  if (typeof document === 'undefined') throw new Error('The light plan is drawn in the browser');
  const img = await loadImg(src);
  const { w, h } = guideSize(img.naturalWidth, img.naturalHeight);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  paintGuide(ctx, img, lights, w, h);
  return { dataUrl: c.toDataURL('image/png'), width: w, height: h, srcWidth: img.naturalWidth, srcHeight: img.naturalHeight };
}
