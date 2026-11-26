import { describe, it, expect } from 'vitest';
import type { BalloonStyle, TextStyle } from '@/lib/draw/types';
import { FONT_CATALOG, fontShorthand, isFontAvailable, getFont } from '@/lib/draw/text/fonts';
import { frenchSpacing, graphemes, layoutText, prepareText, smartQuotes, applyTransform, NNBSP, NBSP } from '@/lib/draw/text/layout';
import { balloonPath, balloonGeometry } from '@/lib/draw/text/balloon';
import { DEFAULT_TEXT_STYLE, TEXT_PRESETS, SPECIAL_CHARS, presetStyle } from '@/lib/draw/text/presets';

const S = (o: Partial<TextStyle> = {}): TextStyle => ({ ...DEFAULT_TEXT_STYLE, ...o });
/** Fake monospace: 10 px per grapheme (so 'e\u0301' = 10 px), spaces included. */
const mono = (s: string) => graphemes(s).length * 10;

describe('French spacing', () => {
  const src = 'Bonjour ! « Salut » ; oui ?';
  const want = `Bonjour${NNBSP}! «${NNBSP}Salut${NNBSP}» ; oui${NNBSP}?`.replace(' ; ', `${NNBSP}; `);
  it('inserts NNBSP before ; ! ? » and after «', () => {
    expect(frenchSpacing(src)).toBe(want);
  });
  it('is idempotent and never double-inserts', () => {
    const once = frenchSpacing(src);
    expect(frenchSpacing(once)).toBe(once);
    expect(frenchSpacing(frenchSpacing(once))).toBe(once);
    expect(once.includes(`${NNBSP}${NNBSP}`)).toBe(false);
    expect(once.includes(` ${NNBSP}`)).toBe(false);
  });
  it('inserts when no space was typed, NBSP before colon, skips times/URLs/runs/line start', () => {
    expect(frenchSpacing('Quoi?!')).toBe(`Quoi${NNBSP}?!`);
    expect(frenchSpacing('Note: oui')).toBe(`Note${NBSP}: oui`);
    expect(frenchSpacing('À 10:30 sur https://x.fr')).toBe('À 10:30 sur https://x.fr');
    expect(frenchSpacing('!bang')).toBe('!bang');
    expect(frenchSpacing('«Salut»')).toBe(`«${NNBSP}Salut${NNBSP}»`);
  });
  it('prepareText applies it only for French with style.frenchSpacing', () => {
    expect(prepareText('Oui !', S(), 'fr')).toBe(`Oui${NNBSP}!`);
    expect(prepareText('Oui !', S(), 'fr-CA')).toBe(`Oui${NNBSP}!`);
    expect(prepareText('Yes !', S(), 'en')).toBe('Yes !');
    expect(prepareText('Oui !', S({ frenchSpacing: false }), 'fr')).toBe('Oui !');
  });
  it('prepareText is idempotent on French input with quotes', () => {
    const t = `Il dit : "C'est l'été !" ; fin`;
    const once = prepareText(t, S(), 'fr');
    expect(prepareText(once, S(), 'fr')).toBe(once);
    expect(once).toBe(`Il dit${NBSP}: «${NNBSP}C’est l’été${NNBSP}!${NNBSP}»${NNBSP}; fin`);
  });
});

describe('smartQuotes', () => {
  it('en: curly double/single quotes and apostrophes', () => {
    expect(smartQuotes(`He said "it's 'fine'" in the '90s`, 'en')).toBe('He said “it’s ‘fine’” in the ’90s');
    expect(smartQuotes(`rock 'n' roll`, 'en')).toBe('rock ’n’ roll');
  });
  it('fr: guillemets with NNBSP and typographic apostrophe', () => {
    expect(smartQuotes(`"Salut" dit l'ami`, 'fr')).toBe(`«${NNBSP}Salut${NNBSP}» dit l’ami`);
    expect(smartQuotes(`" Salut "`, 'fr')).toBe(`«${NNBSP}Salut${NNBSP}»`);
  });
  it('leaves curly text alone', () => {
    expect(smartQuotes('« déjà »', 'fr')).toBe('« déjà »');
    expect(smartQuotes('“ok”', 'en')).toBe('“ok”');
  });
});

describe('transform', () => {
  it('uppercase per language', () => {
    expect(applyTransform('été œuvre straße', 'uppercase', 'fr')).toBe('ÉTÉ ŒUVRE STRASSE');
    expect(applyTransform('été œuvre straße', 'uppercase', 'de')).toBe('ÉTÉ ŒUVRE STRASSE');
    expect(applyTransform('istanbul', 'uppercase', 'tr')).toBe('İSTANBUL');
    expect(applyTransform('ÉTÉ ŒUVRE', 'lowercase', 'fr')).toBe('été œuvre');
    expect(applyTransform('l’été à paris « ça va »', 'capitalize', 'fr')).toBe('L’été À Paris « Ça Va »');
  });
  it('bad lang tags do not throw', () => {
    expect(applyTransform('é', 'uppercase', '!!bad')).toBe('É');
  });
});

describe('graphemes', () => {
  it('keeps combining accents and emoji together (with and without Intl.Segmenter)', () => {
    for (const noSegmenter of [false, true]) {
      expect(graphemes('e\u0301te\u0301', { noSegmenter })).toEqual(['e\u0301', 't', 'e\u0301']);
      expect(graphemes('a👍🏽b', { noSegmenter }).length).toBe(3);
    }
  });
});

describe('layoutText', () => {
  it('wraps greedily at the width', () => {
    const r = layoutText('aaa bbb ccc ddd', S({ size: 10, lineHeight: 1.5 }), 75, mono, 'en');
    expect(r.lines.map((l) => l.text)).toEqual(['aaa bbb', 'ccc ddd']);
    expect(r.lines[0].width).toBe(70);
    expect(r.lines[1].y).toBe(15);
    expect(r.height).toBe(30);
    expect(r.width).toBe(70);
  });
  it('breaks a long word by graphemes, never inside "e\\u0301"', () => {
    const word = 'e\u0301'.repeat(7);
    const r = layoutText(word, S(), 30, mono, 'en');
    expect(r.lines.map((l) => graphemes(l.text).length)).toEqual([3, 3, 1]);
    for (const l of r.lines) expect(l.text.startsWith('\u0301')).toBe(false);
    expect(r.lines.map((l) => l.text).join('')).toBe(word);
  });
  it('NNBSP keeps "!" with its word', () => {
    // "Bonjour !" → "Bonjour\u202F!" = 9 graphemes = 90 px; width 85 cannot split at the NNBSP
    const r = layoutText('Salut Bonjour !', S(), 100, mono, 'fr');
    expect(r.lines.map((l) => l.text)).toEqual(['Salut', `Bonjour${NNBSP}!`]);
  });
  it('justify stretches all lines but the last of each paragraph', () => {
    const r = layoutText('aa bb cc dd ee ff\nshort line', S({ align: 'justify' }), 85, mono, 'en');
    expect(r.lines.map((l) => l.text)).toEqual(['aa bb cc', 'dd ee ff', 'short', 'line']);
    expect(r.lines[0].width).toBe(85);                       // justified
    expect(r.lines[0].wordSpacing).toBeCloseTo((85 - 80) / 2);
    expect(r.lines[1].width).toBe(80);                       // last line of paragraph 1: natural
    expect(r.lines[1].wordSpacing).toBeUndefined();
    expect(r.lines[2].width).toBe(50);                       // no space to stretch
    expect(r.lines[3].width).toBe(40);
  });
  it('respects \\n, empty lines and alignment', () => {
    const r = layoutText('ab\n\ncd', S({ align: 'right', size: 10, lineHeight: 1 }), 100, mono, 'en');
    expect(r.lines.map((l) => l.text)).toEqual(['ab', '', 'cd']);
    expect(r.lines[0].x).toBe(80);
    expect(r.height).toBe(30);
    const c = layoutText('ab', S({ align: 'center' }), 100, mono, 'en');
    expect(c.lines[0].x).toBe(40);
  });
  it('applies letterSpacing to the measured width', () => {
    const r = layoutText('abcd', S({ size: 10, letterSpacing: 0.5 }), 1000, mono, 'en');
    expect(r.lines[0].width).toBe(40 + 3 * 5);
    const w = layoutText('aaa bbb', S({ size: 10, letterSpacing: 0.5 }), 80, mono, 'en');
    expect(w.lines.length).toBe(2); // 70 + 6·5 = 100 > 80
  });
  it('no width → single line per paragraph', () => {
    const r = layoutText('one two three', S(), 0, mono, 'en');
    expect(r.lines.length).toBe(1);
  });
});

function pathPoints(d: string): { x: number; y: number }[] {
  // Parse M/L/C/Q/A commands into end/control points (arc flags skipped).
  const out: { x: number; y: number }[] = [];
  const re = /([MLCQAZ])([^MLCQAZ]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) {
    const nums = (m[2].match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (m[1] === 'A') { for (let i = 0; i + 6 < nums.length + 1; i += 7) out.push({ x: nums[i + 5], y: nums[i + 6] }); }
    else for (let i = 0; i + 1 < nums.length; i += 2) out.push({ x: nums[i], y: nums[i + 1] });
  }
  return out;
}

describe('balloonPath', () => {
  const box = { x: 100, y: 100, w: 200, h: 60 };
  const base = (shape: BalloonStyle['shape'], tail: BalloonStyle['tail'] = { x: 150, y: 320 }): BalloonStyle =>
    ({ shape, tail, fill: '#fff', stroke: '#000', strokeWidth: 2, padding: 10 });

  for (const shape of ['speech', 'whisper', 'shout', 'caption'] as const) {
    it(`${shape}: closed path whose tail reaches the tail point`, () => {
      const d = balloonPath(box, base(shape));
      expect(d.startsWith('M')).toBe(true);
      expect(d.trim().endsWith('Z')).toBe(true);
      const pts = pathPoints(d);
      expect(pts.some((p) => Math.abs(p.x - 150) < 0.01 && Math.abs(p.y - 320) < 0.01)).toBe(true);
      const g = balloonGeometry(box, base(shape));
      expect(g.bounds!.y + g.bounds!.h).toBeCloseTo(320, 1);
    });
  }
  it('thought: cloud + bubbles, last bubble centred on the tail point', () => {
    const d = balloonPath(box, base('thought'));
    const subpaths = d.split('M').filter((s) => s.trim());
    expect(subpaths.length).toBeGreaterThanOrEqual(3);
    for (const sp of subpaths) expect(sp.trim().endsWith('Z')).toBe(true);
    const last = pathPoints('M' + subpaths[subpaths.length - 1]);
    const cx = (last[0].x + last[1].x) / 2, cy = (last[0].y + last[1].y) / 2;
    expect(cx).toBeCloseTo(150, 1);
    expect(cy).toBeCloseTo(320, 1);
  });
  it('encloses the padded text box', () => {
    for (const shape of ['speech', 'thought', 'shout', 'caption'] as const) {
      const g = balloonGeometry(box, base(shape, null));
      expect(g.bounds!.x).toBeLessThanOrEqual(box.x - 10 + 0.01);
      expect(g.bounds!.x + g.bounds!.w).toBeGreaterThanOrEqual(box.x + box.w + 10 - 0.01);
    }
  });
  it('no tail when tail is inside, none = empty', () => {
    const d = balloonPath(box, base('speech', { x: 200, y: 130 }));
    expect(d.includes('Q')).toBe(false);
    expect(balloonPath(box, base('none'))).toBe('');
  });
});

describe('presets & catalog', () => {
  const keys = Object.keys(DEFAULT_TEXT_STYLE).sort();
  it('every preset yields a valid TextStyle', () => {
    expect(TEXT_PRESETS.length).toBeGreaterThanOrEqual(9);
    const ids = new Set<string>();
    for (const p of TEXT_PRESETS) {
      expect(ids.has(p.id)).toBe(false); ids.add(p.id);
      expect(p.label.en && p.label.fr).toBeTruthy();
      const s = presetStyle(p.id);
      expect(Object.keys(s).sort()).toEqual(keys);
      expect(FONT_CATALOG.some((f) => f.id === s.fontId)).toBe(true);
      expect(s.weight).toBeGreaterThanOrEqual(100); expect(s.weight).toBeLessThanOrEqual(900);
      expect(s.size).toBeGreaterThan(0); expect(s.lineHeight).toBeGreaterThan(0);
      expect(['left', 'center', 'right', 'justify']).toContain(s.align);
      if (s.stroke) expect(s.stroke.width).toBeGreaterThan(0);
      for (const k of Object.keys(p.style)) expect(keys).toContain(k);
    }
    for (const need of ['dialogue', 'thought', 'shout', 'whisper', 'caption', 'sfx', 'title-neon', 'subtitle', 'handwritten', 'typewriter'])
      expect(ids.has(need)).toBe(true);
  });
  it('FONT_CATALOG: ≥16 unique ids, every stack ends with a generic family', () => {
    expect(FONT_CATALOG.length).toBeGreaterThanOrEqual(16);
    expect(new Set(FONT_CATALOG.map((f) => f.id)).size).toBe(FONT_CATALOG.length);
    for (const f of FONT_CATALOG) {
      const last = f.stack.split(',').pop()!.trim();
      expect(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui']).toContain(last);
      expect(f.stack).not.toMatch(/url\(|https?:/);
      expect(f.scripts).toContain('latin-ext');
      expect(f.weights.length).toBeGreaterThan(0);
    }
    const cats = new Set(FONT_CATALOG.map((f) => f.category));
    for (const c of ['sans', 'serif', 'mono', 'display', 'script', 'handwriting', 'comic']) expect(cats.has(c as never)).toBe(true);
  });
  it('fontShorthand handles italic, small-caps, weight and scale', () => {
    expect(fontShorthand(S({ fontId: 'georgia', italic: true, weight: 700, size: 20, transform: 'small-caps' }), 2))
      .toBe(`italic small-caps 700 40px ${getFont('georgia').stack}`);
    expect(fontShorthand(S({ fontId: 'nope', size: 12 }))).toBe(`400 12px ${FONT_CATALOG[0].stack}`);
  });
  it('isFontAvailable is false on the server', () => {
    expect(isFontAvailable('helvetica')).toBe(false);
  });
  it('SPECIAL_CHARS covers French letters and punctuation', () => {
    for (const c of ['é', 'œ', 'Œ', 'Ç', 'Ÿ', 'æ', 'Æ']) expect(SPECIAL_CHARS.fr).toContain(c);
    for (const c of ['«', '»', '’', '…', '—', '–', '€', '№']) expect(SPECIAL_CHARS.punct).toContain(c);
  });
});
