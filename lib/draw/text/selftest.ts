import type { SelfTestResult } from '../selftests';
import type { TextLayer, TextStyle } from '../types';
import { FONT_CATALOG, isFontAvailable, fontShorthand } from './fonts';
import { DEFAULT_TEXT_STYLE } from './presets';
import { renderTextLayer, textGeometry } from './render';
import { NNBSP } from './layout';

/** Browser self-checks for the text area (run on /dev/draw-selftest). Measured numbers only. */
const SAMPLE = 'L’été à Paris ! « Naïveté, œuvre, Ça » — The quick brown fox';

function layer(style: Partial<TextStyle>, o: Partial<TextLayer> = {}): TextLayer {
  return {
    id: 'selftest-text', name: 't', kind: 'text', parentId: null, visible: true, locked: false, alphaLocked: false,
    opacity: 1, blend: 'normal', clipToBelow: false, createdAt: 0, updatedAt: 0,
    text: SAMPLE, lang: 'fr', box: { x: 40, y: 40, w: 4000, h: 200 },
    style: { ...DEFAULT_TEXT_STYLE, size: 48, color: '#000000', ...style }, ...o,
  };
}

interface Ink { count: number; x0: number; y0: number; x1: number; y1: number; data: Uint8ClampedArray; w: number; h: number }

function draw(l: TextLayer, w = 2400, h = 300): Ink {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  renderTextLayer(ctx, l);
  const data = ctx.getImageData(0, 0, w, h).data;
  let count = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3] > 8) { count++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return { count, x0, y0, x1, y1, data, w, h };
}

function inkIn(ink: Ink, x0: number, x1: number, y0: number, y1: number): number {
  let n = 0;
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(ink.h, Math.ceil(y1)); y++)
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(ink.w, Math.ceil(x1)); x++)
      if (ink.data[(y * ink.w + x) * 4 + 3] > 40) n++;
  return n;
}

/** Column range of the n-th occurrence of `ch` in the first line, shrunk 15 % each side. */
function columns(l: TextLayer, ch: string, nth = 0): { x0: number; x1: number; baseline: number; xh: number } | null {
  const g = textGeometry(l);
  const line = g.lines[0];
  let idx = -1;
  for (let i = 0; i <= nth; i++) { idx = line.text.indexOf(ch, idx + 1); if (idx < 0) return null; }
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.font = fontShorthand(l.style);
  const a = line.absX + ctx.measureText(line.text.slice(0, idx)).width;
  const b = a + ctx.measureText(ch).width;
  const m = (b - a) * 0.15;
  return { x0: a + m, x1: b - m, baseline: line.baseline, xh: g.metrics.xHeight };
}

export async function selftest(): Promise<SelfTestResult[]> {
  const out: SelfTestResult[] = [];
  const push = (name: string, ok: boolean, detail: string) => out.push({ area: 'text', name, ok, detail });
  if (typeof document === 'undefined') return [{ area: 'text', name: 'environment', ok: false, detail: 'no document' }];
  try { await document.fonts?.ready; } catch { /* ignore */ }

  // 1. ink per font
  const fonts = ['helvetica', 'georgia', 'comic', 'typewriter', 'impact', 'script'];
  const inks = fonts.map((id) => ({ id, ink: draw(layer({ fontId: id })) }));
  push('non-zero ink for every font', inks.every((r) => r.ink.count > 500),
    inks.map((r) => `${r.id}=${r.ink.count}px w${r.ink.x1 - r.ink.x0}`).join(', '));

  // 2. accents present: ink above the x-height over 'é' / 'ï', none over control 'u'; cedilla below baseline under 'Ç'
  for (const id of ['helvetica', 'georgia', 'comic']) {
    const l = layer({ fontId: id, size: 64 });
    const ink = draw(l, 3200, 300);
    const e = columns(l, 'é'), i = columns(l, 'ï'), u = columns(l, 'u'), c = columns(l, 'Ç'), a = columns(l, 'a', 1);
    if (!e || !i || !u || !c || !a) { push(`accents present (${id})`, false, 'glyph not found in laid line'); continue; }
    const above = (r: NonNullable<typeof e>) => inkIn(ink, r.x0, r.x1, r.baseline - r.xh * 2.2, r.baseline - r.xh - 64 * 0.05);
    const below = (r: NonNullable<typeof e>) => inkIn(ink, r.x0, r.x1, r.baseline + 64 * 0.06, r.baseline + 64 * 0.4);
    const eA = above(e), iA = above(i), uA = above(u), cB = below(c), aB = below(a);
    push(`accents present (${id})`, eA > 15 && iA > 8 && uA <= 3 && cB > 8 && aB <= 3,
      `ink above x-height: é=${eA}px ï=${iA}px (control u=${uA}px); below baseline: Ç=${cB}px (control a=${aB}px)`);
  }

  // 3. French spacing reaches the canvas: NNBSP in the laid line and '!' on the same line as 'Paris'
  {
    const narrow = layer({ fontId: 'helvetica', size: 40 }, { box: { x: 40, y: 40, w: 230, h: 400 } });
    const g = textGeometry(narrow);
    const lineWithBang = g.lines.find((ln) => ln.text.includes('!'));
    push('French NNBSP keeps "!" with its word', !!lineWithBang && lineWithBang.text.includes(`Paris${NNBSP}!`),
      `lines=${JSON.stringify(g.lines.map((ln) => ln.text.replace(/\u202F/g, '⍽').replace(/\u00A0/g, '·')))}`);
  }

  // 4. stroke widens the ink bbox
  {
    const plain = draw(layer({ fontId: 'impact' }));
    const stroked = draw(layer({ fontId: 'impact', stroke: { color: '#ff0000', width: 4 } }));
    const dw = (stroked.x1 - stroked.x0) - (plain.x1 - plain.x0), dh = (stroked.y1 - stroked.y0) - (plain.y1 - plain.y0);
    push('outline widens ink bbox', dw >= 6 && dh >= 6 && stroked.count > plain.count,
      `bbox +${dw}×+${dh}px (outline 4px each side ⇒ ≈8), ink ${plain.count}→${stroked.count}px`);
  }

  // 5. glow spills alpha outside the glyph bbox
  {
    const plain = draw(layer({ fontId: 'futura', color: '#ffffff' }));
    const glow = draw(layer({ fontId: 'futura', color: '#ffffff', glow: { color: '#ff2bd6', blur: 20 } }));
    let outside = 0;
    for (let y = 0; y < glow.h; y++) for (let x = 0; x < glow.w; x++) {
      if (x >= plain.x0 && x <= plain.x1 && y >= plain.y0 && y <= plain.y1) continue;
      if (glow.data[(y * glow.w + x) * 4 + 3] > 8) outside++;
    }
    push('neon glow extends beyond glyph bbox', outside > 1000,
      `${outside}px of glow alpha outside the plain bbox (${plain.x0},${plain.y0})-(${plain.x1},${plain.y1}); glow bbox (${glow.x0},${glow.y0})-(${glow.x1},${glow.y1})`);
  }

  // 6. balloon: tail tip inked, measureTextLayer bounds contain all ink; every shape renders
  {
    const l = layer({ fontId: 'comic', size: 28, align: 'center', transform: 'uppercase' },
      { text: 'Halte ! Qui va là ?', box: { x: 300, y: 60, w: 260, h: 100 },
        balloon: { shape: 'speech', tail: { x: 330, y: 260 }, fill: '#ffffff', stroke: '#000000', strokeWidth: 3, padding: 14 } });
    const ink = draw(l, 900, 320);
    const tip = inkIn(ink, 326, 335, 250, 262);
    const g = textGeometry(l);
    const bb = g.bounds;
    const inside = ink.x0 >= bb.x - 2 && ink.x1 <= bb.x + bb.w + 2 && ink.y0 >= bb.y - 2 && ink.y1 <= bb.y + bb.h + 2;
    push('speech balloon tail reaches its point; measured bounds contain the ink', tip > 3 && inside,
      `ink at tail tip=${tip}px; ink bbox (${ink.x0},${ink.y0})-(${ink.x1},${ink.y1}) ⊂ bounds (${bb.x.toFixed(1)},${bb.y.toFixed(1)},${bb.w.toFixed(1)}×${bb.h.toFixed(1)}); lines=${JSON.stringify(g.lines.map((ln) => ln.text.replace(/\u202F/g, '⍽')))}`);
    const kinds = (['thought', 'shout', 'whisper', 'caption'] as const).map((shape) => {
      const k = draw({ ...l, balloon: { ...l.balloon!, shape } }, 900, 320);
      return `${shape}=${k.count}px`;
    });
    push('every balloon shape renders', !kinds.some((s) => s.endsWith('=0px')), kinds.join(', '));
  }

  // 7. font availability in this browser
  const avail = FONT_CATALOG.filter((f) => isFontAvailable(f.id)).map((f) => f.id);
  const missing = FONT_CATALOG.filter((f) => !avail.includes(f.id)).map((f) => f.id);
  push('catalog fonts available here', avail.length >= 1,
    `${avail.length}/${FONT_CATALOG.length} primary faces installed: ${avail.join(', ')}; falling back: ${missing.join(', ') || 'none'}`);

  return out;
}
