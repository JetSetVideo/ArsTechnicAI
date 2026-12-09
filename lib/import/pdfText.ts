// ─────────────────────────────────────────────────────────────────────────────
// W10 Import — best-effort PDF text (server only: uses zlib). No dependency: reads the text-showing operators
// (Tj, TJ, ', ") of every content stream, inflating FlateDecode streams and mapping CID fonts through their
// ToUnicode CMaps when present. Scanned PDFs (pictures only) and exotic encodings come back `unread` — the
// Import card then lists the file as "text not read" instead of inventing text.
// ─────────────────────────────────────────────────────────────────────────────

import zlib from 'zlib';

export interface PdfText {
  text: string;
  pages: number;
  status: 'read' | 'unread';
}

interface RawStream { dict: string; data: Buffer }

/**
 * W10 FIX safety (J-critic D5): a 261 KB PDF can hold a 256 MB Flate stream ("zip bomb"). Every inflate is capped
 * (`maxOutputLength`), the whole file has one decoded budget, and any error ends as `unread` — never a 500.
 */
export const PDF_STREAM_MAX_BYTES = 8 * 1024 * 1024;
export const PDF_TOTAL_MAX_BYTES = 20 * 1024 * 1024;
/** Streams looked at per file (a crafted file with 100k tiny streams costs time, not text). */
export const PDF_MAX_STREAMS = 5000;

class PdfBudgetError extends Error {}

function streams(buf: Buffer): RawStream[] {
  const out: RawStream[] = [];
  const src = buf.toString('latin1');
  // "endstream\n" also ends in "stream\n": without the look-behind it was taken for a new stream and the NEXT real
  // stream was swallowed (every second content stream was lost — W10 FIX safety).
  const re = /(?<!end)stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const start = m.index + m[0].length;
    // The dictionary is the "<< … >>" right before "stream".
    const dictEnd = src.lastIndexOf('>>', m.index);
    const objStart = src.lastIndexOf(' obj', m.index);
    const dict = dictEnd > objStart && objStart >= 0 ? src.slice(objStart, dictEnd + 2) : '';
    const lenMatch = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
    let end = lenMatch ? start + Number(lenMatch[1]) : -1;
    if (end < start || end > src.length || !/^\s*endstream/.test(src.slice(end, end + 20))) {
      end = src.indexOf('endstream', start);
      if (end < 0) break;
      while (end > start && (src[end - 1] === '\n' || src[end - 1] === '\r')) end -= 1;
    }
    out.push({ dict, data: buf.subarray(start, end) });
    re.lastIndex = end;
  }
  return out;
}

/** Inflate with a hard output cap; a stream that would grow past it is a bomb → the whole file is `unread`. */
function inflateCapped(data: Buffer, maxOutputLength: number): Buffer | null {
  for (const fn of [zlib.inflateSync, zlib.inflateRawSync]) {
    try {
      const out = fn(data, { maxOutputLength });
      if (out.length > maxOutputLength) throw new PdfBudgetError('stream too large');
      return out;
    } catch (err) {
      if (err instanceof PdfBudgetError || (err as NodeJS.ErrnoException)?.code === 'ERR_BUFFER_TOO_LARGE' || err instanceof RangeError) {
        throw new PdfBudgetError('stream too large');
      }
      /* not this flavour of deflate: try the next one */
    }
  }
  return null;
}

function decode(s: RawStream, budget: { left: number }): Buffer | null {
  if (/\/Subtype\s*\/Image/.test(s.dict)) return null;
  const filters = /\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(s.dict)?.[1] ?? '';
  let out: Buffer | null = null;
  if (!filters) out = s.data;
  else if (/^\/FlateDecode$|^\[\s*\/FlateDecode\s*\]$/.test(filters.trim())) {
    out = inflateCapped(s.data, Math.min(PDF_STREAM_MAX_BYTES, budget.left));
  }
  // DCT, LZW, ASCII85…: not text we read
  if (out) {
    budget.left -= out.length;
    if (budget.left < 0) throw new PdfBudgetError('decoded text budget spent');
  }
  return out;
}

/** ToUnicode CMaps of the whole file merged (best effort: fonts rarely disagree on the same code). */
function unicodeMap(decoded: string[]): Map<string, string> {
  const map = new Map<string, string>();
  const hexToStr = (hex: string) => {
    let out = '';
    for (let i = 0; i + 4 <= hex.length; i += 4) out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
    if (hex.length === 2) out = String.fromCharCode(parseInt(hex, 16));
    return out;
  };
  for (const text of decoded) {
    if (!text.includes('begincmap')) continue;
    for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const p of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) map.set(p[1].toUpperCase(), hexToStr(p[2]));
    }
    for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const p of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]+)>|\[([^\]]*)\])/g)) {
        const lo = parseInt(p[1], 16); const hi = parseInt(p[2], 16); const width = p[1].length;
        if (hi - lo > 5000) continue;
        const list = p[5] ? [...p[5].matchAll(/<([0-9a-fA-F]+)>/g)].map((x) => x[1]) : null;
        const base = p[4] ? parseInt(p[4], 16) : 0;
        for (let c = lo; c <= hi; c += 1) {
          const key = c.toString(16).toUpperCase().padStart(width, '0');
          map.set(key, list ? hexToStr(list[c - lo] ?? '') : String.fromCharCode(base + (c - lo)));
        }
      }
    }
  }
  return map;
}

function literal(src: string, i: number): [string, number] {
  // src[i] === '('
  let depth = 1; let out = ''; i += 1;
  while (i < src.length && depth > 0) {
    const ch = src[i];
    if (ch === '\\') {
      const n = src[i + 1];
      const esc: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
      if (n in esc) { out += esc[n]; i += 2; continue; }
      if (/[0-7]/.test(n)) {
        const oct = /^[0-7]{1,3}/.exec(src.slice(i + 1, i + 4))![0];
        out += String.fromCharCode(parseInt(oct, 8)); i += 1 + oct.length; continue;
      }
      if (n === '\r' || n === '\n') { i += n === '\r' && src[i + 2] === '\n' ? 3 : 2; continue; }
      i += 1; continue;
    }
    if (ch === '(') depth += 1;
    if (ch === ')') { depth -= 1; if (depth === 0) break; }
    out += ch; i += 1;
  }
  return [out, i + 1];
}

function hexString(hex: string, cmap: Map<string, string>): string {
  const h = hex.replace(/\s+/g, '').toUpperCase();
  if (cmap.size) {
    let out = ''; let ok = 0;
    for (let i = 0; i + 4 <= h.length; i += 4) {
      const v = cmap.get(h.slice(i, i + 4));
      if (v !== undefined) { out += v; ok += 1; }
    }
    if (ok > 0) return out;
    out = '';
    for (let i = 0; i + 2 <= h.length; i += 2) out += cmap.get(h.slice(i, i + 2)) ?? String.fromCharCode(parseInt(h.slice(i, i + 2), 16));
    return out;
  }
  let out = '';
  for (let i = 0; i + 2 <= h.length; i += 2) out += String.fromCharCode(parseInt(h.slice(i, i + 2), 16));
  return out;
}

/** Text of one content stream (operators only; graphics ignored). */
export function contentText(src: string, cmap: Map<string, string> = new Map()): string {
  let out = '';
  const operands: (string | number | (string | number)[])[] = [];
  let i = 0;
  const pushText = (s: string) => { out += s; };
  while (i < src.length) {
    const ch = src[i];
    if (ch === '(') { const [s, j] = literal(src, i); operands.push(s); i = j; continue; }
    if (ch === '<' && src[i + 1] !== '<') {
      const j = src.indexOf('>', i);
      if (j < 0) break;
      operands.push(hexString(src.slice(i + 1, j), cmap)); i = j + 1; continue;
    }
    if (ch === '[') {
      // TJ array: strings + kerning numbers (a big negative gap = a space).
      const arr: (string | number)[] = []; i += 1;
      while (i < src.length && src[i] !== ']') {
        const c = src[i];
        if (c === '(') { const [s, j] = literal(src, i); arr.push(s); i = j; continue; }
        if (c === '<') { const j = src.indexOf('>', i); if (j < 0) { i = src.length; break; } arr.push(hexString(src.slice(i + 1, j), cmap)); i = j + 1; continue; }
        const nm = /^-?\d*\.?\d+/.exec(src.slice(i, i + 24));
        if (nm) { arr.push(Number(nm[0])); i += nm[0].length; continue; }
        i += 1;
      }
      operands.push(arr); i += 1; continue;
    }
    if (ch === '%') { const j = src.indexOf('\n', i); i = j < 0 ? src.length : j + 1; continue; }
    const word = /^[A-Za-z'"*]+/.exec(src.slice(i, i + 8));
    if (word) {
      const op = word[0];
      i += op.length;
      if (op === 'Tj' || op === "'" || op === '"') {
        if (op !== 'Tj') pushText('\n');
        const s = operands[operands.length - 1];
        if (typeof s === 'string') pushText(s);
      } else if (op === 'TJ') {
        const arr = operands[operands.length - 1];
        if (Array.isArray(arr)) for (const part of arr) {
          if (typeof part === 'string') pushText(part);
          else if (part < -200 && !out.endsWith(' ')) pushText(' ');
        }
      } else if (op === 'Td' || op === 'TD') {
        const ty = operands[operands.length - 1];
        if (typeof ty === 'number' && ty !== 0) pushText('\n');
        else if (!out.endsWith(' ') && !out.endsWith('\n')) pushText(' ');
      } else if (op === 'T*' || op === 'ET') {
        if (!out.endsWith('\n')) pushText('\n');
      } else if (op === 'Tm') {
        if (!out.endsWith('\n')) pushText('\n');
      }
      operands.length = 0;
      continue;
    }
    const nm = /^-?\d*\.?\d+/.exec(src.slice(i, i + 24));
    if (nm) { operands.push(Number(nm[0])); i += nm[0].length; continue; }
    if (ch === '/') { const nmw = /^\/[^\s/[\]()<>{}%]*/.exec(src.slice(i, i + 128)); operands.push(nmw?.[0] ?? '/'); i += nmw?.[0].length ?? 1; continue; }
    i += 1;
  }
  return out;
}

function tidy(text: string): string {
  return text
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/** Readable letters vs junk: under 60 % letters/digits/punctuation = we probably decoded garbage. */
function looksReadable(text: string): boolean {
  const letters = (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
  if (letters < 1) return false;
  const visible = text.replace(/\s/g, '').length;
  const junk = (text.match(/[\u0000-\u0008\u000e-\u001f\ufffd]/g) ?? []).length;
  return junk / Math.max(1, visible) < 0.1 && letters / Math.max(1, visible) > 0.5;
}

/** Best-effort text of a PDF. Never throws: a bomb, a broken file or any parser error → `unread` ("text not read"). */
export function extractPdfText(buf: Buffer): PdfText {
  let pages = 0;
  try {
    return readPdf(buf, (n) => { pages = n; });
  } catch {
    return { text: '', pages, status: 'unread' };
  }
}

function readPdf(buf: Buffer, setPages: (n: number) => void): PdfText {
  const head = buf.subarray(0, 1024).toString('latin1');
  if (!head.includes('%PDF')) return { text: '', pages: 0, status: 'unread' };
  const raw = buf.toString('latin1');
  const pages = (raw.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
  setPages(pages);
  const decoded: string[] = [];
  const budget = { left: PDF_TOTAL_MAX_BYTES };
  const all = streams(buf);
  if (all.length > PDF_MAX_STREAMS) return { text: '', pages, status: 'unread' };
  for (const s of all) {
    const d = decode(s, budget);
    if (d) decoded.push(d.toString('latin1'));
  }
  const cmap = unicodeMap(decoded);
  const parts: string[] = [];
  for (const d of decoded) {
    if (d.includes('begincmap')) continue;
    if (!/\bT[jJ]\b|'|"/.test(d) || !/\bBT\b/.test(d)) continue;
    parts.push(contentText(d, cmap));
  }
  const text = tidy(parts.join('\n'));
  if (!looksReadable(text)) return { text: '', pages, status: 'unread' };
  return { text, pages, status: 'read' };
}
