/**
 * Font catalogue for the Drawing Studio text tool (lane `typesetter`).
 * System fonts only — no network fonts. Each stack lists the macOS face, then Windows, then Linux
 * (DejaVu / Liberation / Noto / URW clones), and always ends with a CSS generic family.
 *
 * `scripts` is honest about coverage of the *first available* face on common systems:
 * - latin-ext = full French/German/Polish/Czech… (œ, ß, ł, ő, ŷ). Every entry covers French.
 * - greek / cyrillic only where the primary macOS and Windows faces both ship those glyphs
 *   (otherwise the browser falls back glyph-by-glyph, which mixes styles).
 */
import type { TextStyle } from '../types';

export interface FontEntry {
  id: string;
  label: string;
  stack: string;
  category: 'sans' | 'serif' | 'mono' | 'display' | 'script' | 'handwriting' | 'comic';
  weights: number[];
  italic: boolean;
  scripts: ('latin' | 'latin-ext' | 'greek' | 'cyrillic' | 'arabic' | 'hebrew' | 'cjk' | 'devanagari')[];
}

const L = ['latin', 'latin-ext'] as FontEntry['scripts'];
const LGC = ['latin', 'latin-ext', 'greek', 'cyrillic'] as FontEntry['scripts'];

export const FONT_CATALOG: FontEntry[] = [
  { id: 'system', label: 'System UI', category: 'sans', weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], italic: true,
    stack: 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Ubuntu, Cantarell, sans-serif',
    scripts: ['latin', 'latin-ext', 'greek', 'cyrillic', 'arabic', 'hebrew', 'cjk', 'devanagari'] },
  { id: 'helvetica', label: 'Helvetica Neue / Arial', category: 'sans', weights: [300, 400, 500, 700], italic: true,
    stack: '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", "Nimbus Sans", sans-serif', scripts: LGC },
  { id: 'avenir', label: 'Avenir Next', category: 'sans', weights: [400, 500, 600, 700, 800], italic: true,
    stack: '"Avenir Next", Avenir, "Segoe UI", "Century Gothic", "URW Gothic", "DejaVu Sans", sans-serif', scripts: L },
  { id: 'futura', label: 'Futura', category: 'sans', weights: [400, 500, 700], italic: true,
    stack: 'Futura, "Futura PT", "Century Gothic", "URW Gothic", "Avenir Next", sans-serif', scripts: L },
  { id: 'gill-sans', label: 'Gill Sans', category: 'sans', weights: [300, 400, 600, 700], italic: true,
    stack: '"Gill Sans", "Gill Sans MT", Calibri, "Trebuchet MS", "DejaVu Sans", sans-serif', scripts: L },
  { id: 'optima', label: 'Optima', category: 'sans', weights: [400, 700, 800], italic: true,
    stack: 'Optima, Candara, "Segoe UI", "URW Classico", "DejaVu Sans", sans-serif', scripts: L },
  { id: 'georgia', label: 'Georgia', category: 'serif', weights: [400, 700], italic: true,
    stack: 'Georgia, "Times New Roman", "DejaVu Serif", "Liberation Serif", serif', scripts: LGC },
  { id: 'baskerville', label: 'Baskerville', category: 'serif', weights: [400, 600, 700], italic: true,
    stack: 'Baskerville, "Baskerville Old Face", "Libre Baskerville", Garamond, "Times New Roman", serif', scripts: L },
  { id: 'didot', label: 'Didot', category: 'serif', weights: [400, 700], italic: true,
    stack: 'Didot, "Bodoni MT", "Bodoni 72", "Noto Serif Display", "Times New Roman", serif', scripts: L },
  { id: 'palatino', label: 'Palatino', category: 'serif', weights: [400, 700], italic: true,
    stack: 'Palatino, "Palatino Linotype", "Book Antiqua", "URW Palladio L", "P052", serif', scripts: LGC },
  { id: 'times', label: 'Times', category: 'serif', weights: [400, 700], italic: true,
    stack: '"Times New Roman", Times, "Liberation Serif", "Nimbus Roman", serif', scripts: LGC },
  { id: 'rockwell', label: 'Rockwell (slab)', category: 'serif', weights: [400, 700], italic: true,
    stack: 'Rockwell, "Rockwell Nova", "American Typewriter", "Roboto Slab", "DejaVu Serif", serif', scripts: L },
  { id: 'typewriter', label: 'American Typewriter', category: 'mono', weights: [300, 400, 600, 700], italic: false,
    stack: '"American Typewriter", "Courier New", Courier, "Nimbus Mono PS", monospace', scripts: L },
  { id: 'courier', label: 'Courier New', category: 'mono', weights: [400, 700], italic: true,
    stack: '"Courier New", Courier, "Liberation Mono", "Nimbus Mono PS", monospace', scripts: LGC },
  { id: 'menlo', label: 'Menlo / SF Mono', category: 'mono', weights: [400, 700], italic: true,
    stack: 'Menlo, "SF Mono", Monaco, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace', scripts: LGC },
  { id: 'impact', label: 'Impact', category: 'display', weights: [400], italic: false,
    stack: 'Impact, Haettenschweiler, "Arial Narrow Bold", "Anton", "DejaVu Sans Condensed", sans-serif', scripts: LGC },
  { id: 'copperplate', label: 'Copperplate', category: 'display', weights: [300, 400, 700], italic: false,
    stack: 'Copperplate, "Copperplate Gothic Light", "Copperplate Gothic", "Felix Titling", serif', scripts: L },
  { id: 'comic', label: 'Comic (Chalkboard / Comic Sans)', category: 'comic', weights: [400, 700], italic: false,
    stack: '"Chalkboard SE", Chalkboard, "Comic Sans MS", "Comic Neue", "Comic Relief", cursive', scripts: L },
  { id: 'marker', label: 'Marker Felt', category: 'comic', weights: [300, 700], italic: false,
    stack: '"Marker Felt", "Comic Sans MS", "Ink Free", "Comic Neue", fantasy', scripts: L },
  { id: 'hand', label: 'Handwriting (Bradley Hand / Segoe Print)', category: 'handwriting', weights: [400, 700], italic: false,
    stack: '"Bradley Hand", "Segoe Print", "Ink Free", Noteworthy, "Comic Neue", cursive', scripts: L },
  { id: 'noteworthy', label: 'Noteworthy / Segoe Script', category: 'handwriting', weights: [300, 700], italic: false,
    stack: 'Noteworthy, "Segoe Script", "Bradley Hand", "Ink Free", cursive', scripts: L },
  { id: 'script', label: 'Script (Snell Roundhand / Brush Script)', category: 'script', weights: [400, 700, 900], italic: false,
    stack: '"Snell Roundhand", "Brush Script MT", "Lucida Handwriting", "URW Chancery L", "Z003", cursive', scripts: L },
  { id: 'zapfino', label: 'Apple Chancery / Lucida Calligraphy', category: 'script', weights: [400], italic: false,
    stack: '"Apple Chancery", "Lucida Calligraphy", "Monotype Corsiva", "URW Chancery L", cursive', scripts: L },
];

const BY_ID = new Map(FONT_CATALOG.map((f) => [f.id, f]));

export function getFont(id: string): FontEntry {
  return BY_ID.get(id) ?? FONT_CATALOG[0];
}

/** Nearest weight the face actually ships (avoids faux-bold where a real weight exists). */
export function nearestWeight(entry: FontEntry, weight: number): number {
  let best = entry.weights[0] ?? 400;
  for (const w of entry.weights) if (Math.abs(w - weight) < Math.abs(best - weight)) best = w;
  return best;
}

/**
 * Canvas `ctx.font` shorthand: [style] [variant] weight size family.
 * `scale` multiplies the size (document → device). small-caps uses the font-variant slot,
 * which canvas supports in the shorthand (CSS 2.1 variant values only).
 */
export function fontShorthand(style: TextStyle, scale = 1): string {
  const entry = getFont(style.fontId);
  const size = Math.max(0.5, +(style.size * (scale > 0 ? scale : 1)).toFixed(3));
  const parts: string[] = [];
  if (style.italic) parts.push('italic');
  if (style.transform === 'small-caps') parts.push('small-caps');
  parts.push(String(Math.round(Math.min(900, Math.max(100, style.weight || 400)) / 100) * 100));
  parts.push(`${size}px`);
  parts.push(entry.stack);
  return parts.join(' ');
}

/** First family of the stack, quoted for document.fonts.check. */
function primaryFamily(entry: FontEntry): string {
  const first = entry.stack.split(',')[0].trim();
  return first.startsWith('"') ? first : `"${first}"`;
}

/**
 * True when the primary face of the stack is installed in this browser.
 * `document.fonts.check` returns true for unknown local families in some engines, so we also
 * compare glyph widths against two generic fallbacks (a classic width probe). False on the server.
 */
export function isFontAvailable(id: string): boolean {
  if (typeof document === 'undefined') return false;
  const entry = BY_ID.get(id);
  if (!entry) return false;
  const fam = primaryFamily(entry);
  if (/^"?(system-ui|-apple-system)"?$/.test(fam)) return true;
  try {
    if (document.fonts && !document.fonts.check(`16px ${fam}`)) return false;
  } catch { /* fall through to width probe */ }
  try {
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    if (!ctx) return false;
    const probe = 'mmmmmmmmmmlliWW@#éœ«»';
    for (const generic of ['monospace', 'serif', 'sans-serif']) {
      ctx.font = `72px ${generic}`;
      const base = ctx.measureText(probe).width;
      ctx.font = `72px ${fam}, ${generic}`;
      if (Math.abs(ctx.measureText(probe).width - base) > 0.5) return true;
    }
    return false;
  } catch {
    return false;
  }
}
