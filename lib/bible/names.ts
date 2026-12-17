// R15 lane CAST (CH-6, D9) — default names for new Characters. Pure: no store, no randomness unless the caller passes
// a random seed. Never two Characters with the same generated name on one canvas, never "New character" / "Unnamed".
// Kept out of lib/bible/index.ts on purpose (other lanes edit the bible barrel); import '@/lib/bible/names'.

/**
 * Curated first names, culturally varied (short, easy to read on a card at 11 px, no titles or surnames). Order is
 * interleaved by region so a seeded walk through the list never gives three names from one culture in a row.
 */
export const CHARACTER_NAMES: readonly string[] = [
  'Mara', 'Kenji', 'Amara', 'Mateo', 'Ingrid', 'Ravi', 'Zainab', 'Tomás', 'Mei', 'Oskar',
  'Nia', 'Hamid', 'Lucía', 'Arjun', 'Freya', 'Kwame', 'Yuki', 'Dmitri', 'Leila', 'Joon',
  'Aiyana', 'Pablo', 'Sanna', 'Tariq', 'Ines', 'Kofi', 'Hana', 'Luca', 'Priya', 'Emeka',
  'Sofia', 'Akira', 'Nadia', 'Rafael', 'Astrid', 'Omar', 'Ling', 'Bruno', 'Ayesha', 'Tane',
  'Elif', 'Diego', 'Signe', 'Kian', 'Wanjiru', 'Hiro', 'Noor', 'Pierre', 'Chiara', 'Sipho',
  'Anaïs', 'Farid', 'Maya', 'Lars', 'Esi', 'Tenzin', 'Valentina', 'Yusuf', 'Kaia', 'Ana',
];

/** What never counts as a real name (old defaults). */
const PLACEHOLDERS = new Set(['', 'character', 'new character', 'unnamed character', 'unnamed']);

/** R15 FIX BRK-06 / R15.2 FIX BRK2-08: invisible characters (zero-width space/joiners, word joiner, BOM, soft hyphen,
 *  bidi marks) never make a name different — "Mara" + U+200B is "Mara". */
const INVISIBLE = /[\u00ad\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
/** THE name comparison key (generated names, copy names, rename refusals): NFC, invisibles dropped, spaces folded, case-free. */
export const nameKey = (name: string) => name.normalize('NFC').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim().toLocaleLowerCase();
const key = nameKey;
const firstWord = (name: string) => key(name).split(' ')[0] ?? '';

/** Is this a placeholder rather than a name the user (or the generator) gave? */
export const isPlaceholderName = (name: string | undefined | null) => PLACEHOLDERS.has(key(name ?? ''));

/** Small deterministic PRNG (mulberry32): same seed → same sequence, in every runtime. */
function rng(seed: number): () => number {
  let a = (Math.floor(seed) >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A name for one new Character, distinct from every name in `existing` (case/space-insensitive; "Mara Voss" also
 * takes "Mara"). The seed picks where the walk through CHARACTER_NAMES starts and its stride, so tests are exact and
 * the app (random seed) does not always start with the same name. When every curated name is taken: "Character N"
 * with the smallest free N ≥ 2.
 */
export function nextCharacterName(existing: readonly string[], seed = 0): string {
  const taken = new Set<string>();
  for (const name of existing) {
    if (isPlaceholderName(name)) continue;
    taken.add(key(name));
    taken.add(firstWord(name));
  }
  const n = CHARACTER_NAMES.length;
  const next = rng(seed);
  const start = Math.floor(next() * n);
  // A stride coprime with n visits every name exactly once (n = 60 → strides from the units mod 60).
  const strides = [1, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 49, 53, 59].filter((s) => gcd(s, n) === 1);
  const stride = strides[Math.floor(next() * strides.length)] ?? 1;
  for (let i = 0; i < n; i += 1) {
    const name = CHARACTER_NAMES[(start + i * stride) % n];
    if (!taken.has(key(name))) return name;
  }
  for (let k = 2; ; k += 1) {
    const name = `Character ${k}`;
    if (!taken.has(key(name))) return name;
  }
}

/** `count` names in a row, each distinct from `existing` and from the ones before it. */
export function nextCharacterNames(count: number, existing: readonly string[], seed = 0): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) out.push(nextCharacterName([...existing, ...out], seed + i * 7919));
  return out;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/**
 * R15.2 CH-12: the name a placed copy takes — `name` itself when no Character on the canvas is called that, else
 * "<name> 2", "<name> 3"… (smallest free number). Placeholders and an empty name stay as they are.
 */
export function copyName(name: string, existing: readonly string[]): string {
  // Invisible characters never survive into a placed name (a zero-width twin would read as a duplicate).
  const clean = name.normalize('NFC').replace(/[\u00ad\u180e\u200b\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  if (isPlaceholderName(clean)) return clean;
  const taken = new Set(existing.map(key));
  if (!taken.has(key(clean))) return clean;
  const base = clean.replace(/\s+\d+$/, '') || clean;
  for (let k = 2; ; k += 1) {
    const next = `${base} ${k}`;
    if (!taken.has(key(next))) return next;
  }
}

/** A seed for live use (not tests): differs per call. */
export const randomNameSeed = () => Math.floor(Math.random() * 2 ** 31);
