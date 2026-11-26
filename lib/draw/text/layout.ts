/**
 * Text layout for the Drawing Studio (lane `typesetter`). PURE: no DOM, no canvas.
 * The caller passes `measure(s)` (canvas measureText in the browser, a fake in tests).
 *
 * Typography conventions implemented:
 * - fr: guillemets « … » with U+202F (narrow no-break space, NNBSP) inside; apostrophe ’;
 *   NNBSP before ; ! ? » and after «; U+00A0 (NBSP) before : (Imprimerie nationale usage).
 * - en: “double” and ‘single’ curly quotes; apostrophe ’ (also in “rock ’n’ roll”, “’90s”).
 * - de: „…“ and ‚…‘. Other languages: en-style curly quotes.
 * Everything is idempotent: running prepareText twice yields the same string.
 */
import type { TextStyle } from '../types';

export interface LaidLine {
  text: string;
  /** Rendered width in px, letterSpacing included (= maxWidth for justified lines). */
  width: number;
  /** Offset from the box's left edge after alignment. */
  x: number;
  /** Top of the line box, from the box's top edge (baseline sits inside lineHeight·size). */
  y: number;
  /** Justify only: extra px added to every breakable space (U+0020) of this line. */
  wordSpacing?: number;
}

export const NNBSP = '\u202F';
export const NBSP = '\u00A0';
/** Any horizontal space that French spacing may replace. */
const ANY_SPACE = '[ \\u00A0\\u202F\\u2009\\u2007\\u2008\\u200A\\t]';

function baseLang(lang: string): string {
  return (lang || 'en').toLowerCase().split(/[-_]/)[0];
}
export function isFrench(lang: string): boolean {
  return baseLang(lang) === 'fr';
}

// ───────────────────────────── graphemes ─────────────────────────────

type SegmenterCtor = new (locale?: string, o?: { granularity: 'grapheme' }) => {
  segment(s: string): Iterable<{ segment: string }>;
};

/** Split into user-perceived characters (grapheme clusters). 'e\u0301' stays one unit. */
export function graphemes(s: string, opts?: { noSegmenter?: boolean }): string[] {
  if (!s) return [];
  const Seg = (globalThis as { Intl?: { Segmenter?: SegmenterCtor } }).Intl?.Segmenter;
  if (Seg && !opts?.noSegmenter) {
    const out: string[] = [];
    for (const part of new Seg(undefined, { granularity: 'grapheme' }).segment(s)) out.push(part.segment);
    return out;
  }
  // Fallback: base + combining marks / variation selectors, ZWJ sequences, regional-indicator pairs.
  const re = /(?:\p{RI}\p{RI})|(?:[^\p{M}\u200D\uFE0F\p{Emoji_Modifier}](?:[\p{M}\uFE0F\p{Emoji_Modifier}]|\u200D[^\p{M}])*)|[\p{M}\u200D\uFE0F\p{Emoji_Modifier}]+/gu;
  return s.match(re) ?? [s];
}

// ───────────────────────────── quotes ─────────────────────────────

const OPEN_CONTEXT = /[\s([{\u2014\u2013\-/«“‘„‚<]/u;

/** Curly quotes and apostrophes by language. Already-curly text is left as is. */
export function smartQuotes(text: string, lang: string): string {
  if (!text) return text;
  const l = baseLang(lang);
  const fr = l === 'fr';
  const de = l === 'de';
  const chars = Array.from(text);
  let out = '';
  let inside = false;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const prev = out.length ? out[out.length - 1] : '';
    const next = chars[i + 1] ?? '';
    if (c === "'") {
      const prevIsWordChar = /[\p{L}\p{N}]/u.test(prev);
      const nextIsWordChar = /[\p{L}\p{N}]/u.test(next);
      if (fr) { out += '’'; continue; }               // French: always the apostrophe
      if (prevIsWordChar) { out += '’'; continue; }  // it's, students', l'eau
      // ’90s / ’n’ (elision before a digit or a lone letter followed by ’) stays an apostrophe
      if (/\d/.test(next) || (/[\p{L}]/u.test(next) && chars[i + 2] === "'")) { out += '’'; continue; }
      const opening = (!prev || OPEN_CONTEXT.test(prev)) && nextIsWordChar;
      out += opening ? (de ? '‚' : '‘') : (de ? '‘' : '’');
      continue;
    }
    if (c === '"') {
      const ctxOpen = !prev || OPEN_CONTEXT.test(prev);
      const nextBlank = next === '' || /\s/.test(next);
      const isOpen: boolean = ctxOpen && (!nextBlank || !inside);
      inside = isOpen;
      if (isOpen) {
        if (fr) {
          out += '«' + NNBSP;
          // swallow spaces typed after the straight quote: "  Salut" → «␯Salut
          while (chars[i + 1] !== undefined && new RegExp(`^${ANY_SPACE}$`, 'u').test(chars[i + 1])) i++;
        } else out += de ? '„' : '“';
      } else {
        if (fr) {
          out = out.replace(new RegExp(`${ANY_SPACE}+$`, 'u'), '');
          out += NNBSP + '»';
        } else out += de ? '“' : '”';
      }
      continue;
    }
    out += c;
  }
  return out;
}

// ───────────────────────────── French spacing ─────────────────────────────

/**
 * NNBSP before ; ! ? » and after «, NBSP before :. Existing spaces of any kind are normalised,
 * never doubled. Skips: start of line, punctuation runs (“?!” gets one space), clock times and
 * ratios (10:30), URLs (http://), emoticons are left alone when glued to a bracket.
 */
export function frenchSpacing(text: string): string {
  if (!text) return text;
  let s = text;
  // before ; ! ? »
  s = s.replace(new RegExp(`(${ANY_SPACE}*)([;!?»])`, 'gu'), (m, sp: string, p: string, off: number, all: string) => {
    const before = all.slice(0, off);
    const prevCh = before.slice(-1);
    if (!before || prevCh === '\n') return m;                 // line start
    if (!sp && /[;!?:»«(\[]/.test(prevCh) && p !== '»') return m; // run like ?! or ...
    if (!sp && prevCh === '«') return m;
    if (p === ';' && /[)(]/.test(all[off + m.length] ?? '')) return m; // ;)  ;(
    return NNBSP + p;
  });
  // before :
  s = s.replace(new RegExp(`(${ANY_SPACE}*):`, 'gu'), (m, sp: string, off: number, all: string) => {
    const before = all.slice(0, off);
    const prevCh = before.slice(-1);
    const nextCh = all[off + m.length] ?? '';
    if (!before || prevCh === '\n') return m;
    if (!sp && /\d/.test(prevCh) && /\d/.test(nextCh)) return m; // 10:30, 16:9
    if (!sp && nextCh === '/') return m;                         // http://
    if (!sp && /[;!?:»«(\[]/.test(prevCh)) return m;
    return NBSP + ':';
  });
  // after «
  s = s.replace(new RegExp(`«(${ANY_SPACE}*)`, 'gu'), (m, _sp: string, off: number, all: string) => {
    const nextCh = all[off + m.length] ?? '';
    if (!nextCh || nextCh === '\n') return m;
    return '«' + NNBSP;
  });
  return s;
}

// ───────────────────────────── transform ─────────────────────────────

function upper(s: string, lang: string): string {
  try { return s.toLocaleUpperCase(lang || undefined); } catch { return s.toUpperCase(); }
}
function lower(s: string, lang: string): string {
  try { return s.toLocaleLowerCase(lang || undefined); } catch { return s.toLowerCase(); }
}

export function applyTransform(text: string, transform: TextStyle['transform'], lang: string): string {
  switch (transform) {
    case 'uppercase': return upper(text, lang);       // é→É, œ→Œ, ß→SS, i→İ in tr
    case 'lowercase': return lower(text, lang);
    case 'capitalize':
      return text.replace(/(^|[\s\u00A0\u202F«“‘„(\[\-–—/])(\p{L}\p{M}*)/gu, (_m, pre: string, ch: string) => pre + upper(ch, lang));
    default: return text;                             // 'none', 'small-caps' (font-variant)
  }
}

/** Transform, smart quotes and (French + style.frenchSpacing) spacing, in an idempotent order. */
export function prepareText(text: string, style: TextStyle, lang: string): string {
  let s = (text ?? '').replace(/\r\n?/g, '\n');
  s = smartQuotes(s, lang);
  if (style.frenchSpacing && isFrench(lang)) s = frenchSpacing(s);
  s = applyTransform(s, style.transform, lang);
  return s;
}

// ───────────────────────────── layout ─────────────────────────────

/** Width of a run with tracking: letterSpacing (em) between graphemes, none after the last. */
export function trackedWidth(s: string, measure: (s: string) => number, letterSpacingPx: number): number {
  if (!s) return 0;
  const w = measure(s);
  if (!letterSpacingPx) return w;
  return w + letterSpacingPx * Math.max(0, graphemes(s).length - 1);
}

/** Break opportunities: U+0020 and tabs only. NBSP/NNBSP glue words (« Salut », Bonjour !). */
const BREAK_SPACE = /[ \t]+/;

function splitLongWord(word: string, fits: (s: string) => boolean): string[] {
  const parts: string[] = [];
  const gs = graphemes(word);
  let cur = '';
  for (const g of gs) {
    if (cur && !fits(cur + g)) {
      // prefer a break just after a hyphen/dash inside the current chunk
      const hy = Math.max(cur.lastIndexOf('-'), cur.lastIndexOf('–'), cur.lastIndexOf('—'), cur.lastIndexOf('/'));
      if (hy > 0 && hy < cur.length - 1) {
        parts.push(cur.slice(0, hy + 1));
        cur = cur.slice(hy + 1) + g;
        if (!fits(cur)) { parts.push(cur.slice(0, -g.length)); cur = g; }
        continue;
      }
      parts.push(cur);
      cur = g;
    } else cur += g;
  }
  if (cur) parts.push(cur);
  return parts;
}

export function layoutText(
  text: string,
  style: TextStyle,
  maxWidth: number,
  measure: (s: string) => number,
  lang: string,
): { lines: LaidLine[]; width: number; height: number } {
  const prepared = prepareText(text, style, lang);
  const lsPx = (style.letterSpacing || 0) * style.size;
  const lineH = Math.max(0, (style.lineHeight || 1.2) * style.size);
  const limit = Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth : Infinity;
  const W = (s: string) => trackedWidth(s, measure, lsPx);
  const fits = (s: string) => W(s) <= limit + 1e-6;

  type Raw = { text: string; width: number; last: boolean };
  const raw: Raw[] = [];
  for (const para of prepared.split('\n')) {
    const words = para.split(BREAK_SPACE).filter((w, i, a) => w !== '' || a.length === 1);
    if (words.length === 0 || (words.length === 1 && words[0] === '')) {
      raw.push({ text: '', width: 0, last: true });
      continue;
    }
    let line = '';
    const start = raw.length;
    const pushLine = (s: string) => raw.push({ text: s, width: W(s), last: false });
    for (const word of words) {
      if (!word) continue;
      const cand = line ? `${line} ${word}` : word;
      if (fits(cand)) { line = cand; continue; }
      if (line) { pushLine(line); line = ''; }
      if (fits(word)) { line = word; continue; }
      const chunks = splitLongWord(word, fits);
      for (let k = 0; k < chunks.length - 1; k++) pushLine(chunks[k]);
      line = chunks[chunks.length - 1] ?? '';
    }
    pushLine(line);
    if (raw.length > start) raw[raw.length - 1].last = true;
  }

  const natural = raw.reduce((m, r) => Math.max(m, r.width), 0);
  const ref = Number.isFinite(limit) ? limit : natural;
  const lines: LaidLine[] = raw.map((r, i) => {
    const y = i * lineH;
    const free = Math.max(0, ref - r.width);
    if (style.align === 'justify' && !r.last && Number.isFinite(limit)) {
      const spaces = (r.text.match(/ /g) ?? []).length;
      if (spaces > 0) return { text: r.text, width: limit, x: 0, y, wordSpacing: free / spaces };
      return { text: r.text, width: r.width, x: 0, y };
    }
    const x = style.align === 'center' ? free / 2 : style.align === 'right' ? free : 0;
    return { text: r.text, width: r.width, x, y };
  });
  const width = lines.reduce((m, l) => Math.max(m, l.width), 0);
  return { lines, width, height: lines.length * lineH };
}
