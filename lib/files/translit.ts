// R15 FIX lane SHEET (BRK-07) — Latin spelling of names for ASCII-only file names (PURE, client + server safe).
// The project library (public/generated) only takes plain ASCII names, so "Мара" used to become "-" and every
// Chinese / Japanese / Korean / Greek / Russian character name shared "sheet_vN". Scripts with a simple, well-known
// spelling are transliterated (Cyrillic, Greek, Korean Hangul, Japanese kana, a few Latin letters NFKD keeps);
// letters with no table here (Chinese/Japanese kanji, Arabic, Hebrew, Thai…) keep a short, unique code ("u674e")
// so two different names never share a file name. Folders the user picks keep the real Unicode letters.

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', є: 'ye', і: 'i', ї: 'yi', ґ: 'g', ў: 'u', ђ: 'dj', ј: 'j',
  љ: 'lj', њ: 'nj', ћ: 'c', џ: 'dz', ѓ: 'gj', ќ: 'kj', ѕ: 'dz',
};

const GREEK: Record<string, string> = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x',
  ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o',
};

/** Latin letters NFKD does not split into base + accent. */
const LATIN: Record<string, string> = {
  ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i', ħ: 'h', ŋ: 'ng',
};

// Japanese kana (Hepburn). Katakana is mapped onto hiragana first (same sounds, code point − 0x60).
const KANA_BASE = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
const KANA_ROMA = ['a', 'i', 'u', 'e', 'o', 'ka', 'ki', 'ku', 'ke', 'ko', 'sa', 'shi', 'su', 'se', 'so', 'ta', 'chi', 'tsu',
  'te', 'to', 'na', 'ni', 'nu', 'ne', 'no', 'ha', 'hi', 'fu', 'he', 'ho', 'ma', 'mi', 'mu', 'me', 'mo', 'ya', 'yu', 'yo',
  'ra', 'ri', 'ru', 're', 'ro', 'wa', 'wo', 'n'];
const KANA_VOICED = 'がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ';
const KANA_VOICED_ROMA = ['ga', 'gi', 'gu', 'ge', 'go', 'za', 'ji', 'zu', 'ze', 'zo', 'da', 'ji', 'zu', 'de', 'do',
  'ba', 'bi', 'bu', 'be', 'bo', 'pa', 'pi', 'pu', 'pe', 'po'];
const KANA: Record<string, string> = {};
[...KANA_BASE].forEach((c, i) => { KANA[c] = KANA_ROMA[i]; });
[...KANA_VOICED].forEach((c, i) => { KANA[c] = KANA_VOICED_ROMA[i]; });
const SMALL_Y: Record<string, string> = { ゃ: 'a', ゅ: 'u', ょ: 'o' };
const SMALL_VOWEL: Record<string, string> = { ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o' };

// Korean Hangul syllables (Revised Romanization, syllable by syllable).
const HANGUL_LEAD = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const HANGUL_VOWEL = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi',
  'yu', 'eu', 'ui', 'i'];
const HANGUL_TAIL = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't',
  'ng', 't', 't', 'k', 't', 'p', 't'];

const toHiragana = (c: string): string => {
  const code = c.codePointAt(0) ?? 0;
  return code >= 0x30a1 && code <= 0x30f6 ? String.fromCodePoint(code - 0x60) : c;
};

function kanaRun(chars: string[], start: number): { text: string; used: number } {
  const c = toHiragana(chars[start]);
  const next = chars[start + 1] ? toHiragana(chars[start + 1]) : '';
  if (c === 'っ') {
    // Small tsu doubles the next consonant.
    const after = next ? kanaRun(chars, start + 1) : { text: '', used: 0 };
    return { text: after.text ? after.text[0] + after.text : '', used: 1 + after.used };
  }
  if (c === 'ー') return { text: '', used: 1 };
  const base = KANA[c] ?? SMALL_VOWEL[c];
  if (base === undefined) return { text: '', used: 0 };
  if (next && SMALL_Y[next] && base.endsWith('i') && base.length > 1) {
    const stem = base === 'shi' || base === 'chi' || base === 'ji' ? base.slice(0, -1) : `${base.slice(0, -1)}y`;
    return { text: stem + SMALL_Y[next], used: 2 };
  }
  return { text: base, used: 1 };
}

const isKana = (c: string) => /[\u3041-\u3096\u30a1-\u30fa\u30fc]/.test(c);
const isLetterOrDigit = (c: string) => /[\p{L}\p{N}]/u.test(c);

/**
 * "Мара Восс" → "Mara Voss", "김민준" → "gimminjun", "さくら" → "sakura", "Ζωή" → "Zoi", "李雷" → "u674e-u96f7".
 * ASCII stays as is; accents are dropped (é → e). Separators and punctuation are kept for the caller's own rule.
 */
export function latinName(text: string): string {
  const chars = [...String(text ?? '').normalize('NFC')];
  let out = '';
  let lastCode = false;
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x80) { out += ch; lastCode = false; continue; }
    const lower = ch.toLowerCase();
    const upper = lower !== ch;
    const cap = (s: string) => (upper && s ? s[0].toUpperCase() + s.slice(1) : s);
    let mapped: string | undefined = CYRILLIC[lower] ?? GREEK[lower.normalize('NFD').replace(/[\u0300-\u036f]/g, '')] ?? LATIN[lower];
    if (mapped !== undefined) { out += cap(mapped); lastCode = false; continue; }
    if (code >= 0xac00 && code <= 0xd7a3) {
      const s = code - 0xac00;
      out += HANGUL_LEAD[Math.floor(s / 588)] + HANGUL_VOWEL[Math.floor((s % 588) / 28)] + HANGUL_TAIL[s % 28];
      lastCode = false;
      continue;
    }
    if (isKana(ch)) {
      const run = kanaRun(chars, i);
      if (run.used > 0) { out += run.text; i += run.used - 1; lastCode = false; continue; }
    }
    const folded = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    if (/^[\x20-\x7e]+$/.test(folded)) { out += folded; lastCode = false; continue; }
    if (isLetterOrDigit(ch)) {
      // No spelling table for this script: a short unique code per letter keeps two names apart.
      out += `${lastCode ? '-' : ''}u${code.toString(16)}`;
      lastCode = true;
      continue;
    }
    out += ' ';
    lastCode = false;
  }
  return out;
}
