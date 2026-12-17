// R14 lane CORE — the bible → prompt phrase compiler (SPEC §3, CB-01). ONE phrase per field group in a FIXED order:
// identity → scale → look → view → expression → light → style → layout. Only fields the user set are sent (a default
// is not a fact); a missing value drops its whole clause (never ", years old", "Wearing .", "Pose: ."). Identity and
// style each appear once. Units: cm + ft/in. Pure.
import {
  BIBLE_LIMITS, INTENSITY_WORDS, lightSetupOf, lookFor, viewOf,
  type BibleRequest, type CharacterBible, type Intensity, type LightSpec,
} from './model';
import { cmToFtIn, formatSizeCm, headsTallForAge } from './lineup';
import type { CompiledStyle } from './style';
import { heightCmOf, isPersonKind, kindFieldsOf, kindOf } from './kinds';
import { namedStateOf, resolveStateRequest } from './states';

export const PHRASE_ORDER = ['identity', 'scale', 'look', 'view', 'expression', 'light', 'style', 'layout'] as const;
export type PhraseKey = typeof PHRASE_ORDER[number];
export interface BiblePhrase { key: PhraseKey; text: string }
export interface CompiledBible { phrases: BiblePhrase[]; text: string; negatives: string[] }

const clean = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().replace(/[.;,\s]+$/, '');
/** Names keep their own punctuation ("Mara V."). */
const nameOf = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const sentence = (s: string) => { const t = s.trim(); return !t ? '' : /[.!?]$/.test(t) ? t : `${t}.`; };

/** The age this request shows: request.age → a named state's years → bible age. */
const ageOf = (bible: CharacterBible, req: BibleRequest) => {
  if (typeof req.age === 'number') return req.age;
  const named = namedStateOf(bible, req);
  return typeof named?.years === 'number' ? named.years : bible.ageYears;
};

const article = (w: string) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
/** R15.2: what a non-person subject is ("a red fox", "a motorbike"); '' for a person / an unnamed 'other'. */
export function subjectWord(bible: CharacterBible): string {
  if (isPersonKind(bible)) return '';
  const species = clean(bible.species);
  if (species) return /^(a|an|the)\s/i.test(species) ? species : article(species);
  const kind = kindOf(bible);
  return kind === 'other' ? '' : article(kind);
}

/** R15.2 CH-11: ONE sentence for a named state — "State “After the battle” (keep the identity lock): loses the left hand; scar." */
export function statePhrase(bible: CharacterBible, req: BibleRequest = {}): string {
  const st = namedStateOf(bible, req);
  if (!st) return '';
  const parts = [clean(st.delta), ...(st.marks ?? []).map(clean)].filter(Boolean);
  return sentence(`State “${clean(st.name)}” (keep the identity lock)${parts.length ? `: ${parts.join('; ')}` : ''}`);
}

/** "Character: Mara Voss, 20 years old, woman; skin tone Monk 3, green eyes, silver bob hair; freckles. Identity lock (never change): a; b." */
export function identityPhrase(bible: CharacterBible, request: BibleRequest = {}): string {
  const req = resolveStateRequest(bible, request);
  const F = kindFieldsOf(bible);
  const person = isPersonKind(bible);
  const age = F.age ? ageOf(bible, req) : undefined;
  const stage = F.age && typeof req.age === 'number' && typeof bible.ageYears === 'number' && req.age !== bible.ageYears
    ? bible.ageStages.find((s) => s.years === req.age) ?? { id: '', years: req.age } : undefined;
  // Person: today's head byte-for-byte. Other kinds: "Subject: Rex, a red fox" / "Subject: a motorbike".
  const what = subjectWord(bible);
  const head = person ? [nameOf(bible.name) || 'the character']
    : [nameOf(bible.name), what].filter(Boolean).length ? [nameOf(bible.name), what].filter(Boolean) : ['the subject'];
  if (!stage && typeof age === 'number') head.push(`${age} years old`);
  if (F.gender && clean(bible.gender)) head.push(clean(bible.gender));
  const hairWord = F.hairWord;
  const body = [
    F.skinTone && typeof bible.skinTone === 'number' ? `skin tone Monk ${bible.skinTone}` : '',
    F.eyes && clean(bible.eyes) ? `${clean(bible.eyes).replace(/\s*eyes$/i, '')} eyes` : '',
    F.hair && clean(bible.hair) ? `${clean(bible.hair).replace(hairWord === 'hair' ? /\s*hair$/i : /\s*(hair|fur)$/i, '')} ${hairWord}` : '',
  ].filter(Boolean).join(', ');
  const out = [sentence(`${F.head}: ${head.join(', ')}${body ? `; ${body}` : ''}${clean(bible.appearance) ? `; ${clean(bible.appearance)}` : ''}`)];
  const lock = bible.identityLock.map(clean).filter(Boolean);
  if (lock.length) out.push(sentence(`Identity lock (never change): ${lock.join('; ')}`));
  if (stage) out.push(sentence(`Same ${person ? 'person' : 'subject'} at ${stage.years} years old${clean(stage.delta) ? `: ${clean(stage.delta)}` : ''}. Keep the identity lock`));
  const st = statePhrase(bible, req);
  if (st) out.push(st);
  return out.join(' ');
}

/** "172 cm (5′8″) tall, 7.5 heads tall, athletic build." ('' when nothing set). */
export function scalePhrase(bible: CharacterBible, request: BibleRequest = {}): string {
  const req = resolveStateRequest(bible, request);
  if (!isPersonKind(bible)) return subjectScalePhrase(bible, req);
  const age = ageOf(bible, req);
  const stage = typeof req.age === 'number' ? bible.ageStages.find((s) => s.years === req.age) : undefined;
  const cm = stage?.heightCm ?? namedStateOf(bible, req)?.heightCm ?? heightCmOf(bible);
  const parts: string[] = [];
  if (typeof cm === 'number') parts.push(`${Math.round(cm)} cm (${cmToFtIn(cm).text}) tall`);
  const heads = typeof bible.headsTall === 'number' && !stage ? bible.headsTall : typeof age === 'number' ? headsTallForAge(age) : undefined;
  if (typeof heads === 'number' && (parts.length || typeof bible.headsTall === 'number')) parts.push(`${heads} heads tall`);
  if (clean(bible.build)) parts.push(`${clean(bible.build)} build`);
  return parts.length ? sentence(parts.join(', ')) : '';
}

/** R15.2 non-person scale: "4.5 m long, 1.8 m wide, 1.5 m tall, heavy build." (no heads, no ft/in). */
function subjectScalePhrase(bible: CharacterBible, req: BibleRequest): string {
  const F = kindFieldsOf(bible);
  const tall = namedStateOf(bible, req)?.heightCm ?? bible.heightCm;
  const parts: string[] = [];
  if (F.lengthCm && typeof bible.lengthCm === 'number') parts.push(`${formatSizeCm(bible.lengthCm)} long`);
  if (F.widthCm && typeof bible.widthCm === 'number') parts.push(`${formatSizeCm(bible.widthCm)} wide`);
  if (F.heightCm && typeof tall === 'number') parts.push(`${formatSizeCm(tall)} tall`);
  if (F.build && clean(bible.build)) parts.push(`${clean(bible.build)} build`);
  return parts.length ? sentence(parts.join(', ')) : '';
}

/** "Look “Smoky”: make-up: smoky eyes; hair: slicked back; wearing black leather jacket; lightly dirty." */
export function lookPhrase(bible: CharacterBible, request: BibleRequest = {}): string {
  const req = resolveStateRequest(bible, request);
  const look = lookFor(bible, req.look);
  if (!look) return '';
  const parts: string[] = [];
  if (clean(look.makeup)) parts.push(`make-up: ${clean(look.makeup)}`);
  if (clean(look.hair)) parts.push(`hair: ${clean(look.hair)}`);
  const w = clean(look.wardrobe).replace(/^(wearing|dressed in)\s+/i, '');
  if (w) parts.push(`wearing ${w}`);
  const dirt = typeof look.dirt === 'number' ? Math.round(look.dirt) : 0;
  if (dirt > 0) parts.push(['', 'lightly dirty', 'dirty', 'filthy'][Math.min(3, dirt)]);
  if (!parts.length) return '';
  const named = bible.looks.length > 1 && clean(look.name) ? `Look “${clean(look.name)}”: ` : '';
  return sentence(`${named}${parts.join('; ')}`);
}

/** "front view (0°), eye level, orthographic." */
export function viewPhrase(req: BibleRequest = {}): string {
  const view = viewOf(req.view);
  if (!view && req.pitch === undefined && req.lens === undefined) return '';
  const parts: string[] = [];
  if (view) parts.push(`${view.label} view (${view.yaw}°)`);
  if (typeof req.pitch === 'number') {
    const p = Math.max(BIBLE_LIMITS.pitch.min, Math.min(BIBLE_LIMITS.pitch.max, Math.round(req.pitch)));
    parts.push(p === 0 ? 'eye level' : p > 0 ? `high angle, camera ${p}° above eye level` : `low angle, camera ${-p}° below eye level`);
  } else if (view) parts.push('eye level');
  if (req.lens === 'ortho') parts.push('orthographic');
  else if (typeof req.lens === 'number') parts.push(`${Math.round(req.lens)} mm lens`);
  return sentence(parts.join(', '));
}

/** "moderate joy expression, same face." — '' for a bible whose kind has no face (object, vehicle: R15.2 FIX ADV2-13). */
export function expressionPhrase(req: BibleRequest = {}, bible?: Pick<CharacterBible, 'kind'>): string {
  if (!req.expression) return '';
  if (bible && !kindFieldsOf(bible).face) return '';
  const e = typeof req.expression === 'string' ? { id: req.expression, intensity: 2 as Intensity } : req.expression;
  const id = clean(e.id).replace(/-/g, ' ');
  if (!id) return '';
  const intensity = INTENSITY_WORDS[(e.intensity ?? 2) as Intensity] ?? 'moderate';
  return sentence(`${intensity} ${id} expression, same face`);
}

const DIRS = ['front', 'front-right', 'right', 'back-right', 'back', 'back-left', 'left', 'front-left'];
/** Key azimuth° → "front-right" (0 = from the camera, clockwise seen from above). */
export const azimuthWord = (deg: number) => DIRS[((Math.round(deg / 45) % 8) + 8) % 8];

/** "Rembrandt lighting, key from front-right at 30°, key-to-fill 2:1, 5600 K, golden hour." */
export function lightPhrase(req: BibleRequest = {}): string {
  if (!req.light) return '';
  const l: LightSpec = typeof req.light === 'string' ? { setup: req.light } : req.light;
  const setup = lightSetupOf(l.setup)?.label ?? clean(l.setup);
  if (!setup) return '';
  const parts = [`${setup} lighting`];
  if (typeof l.azimuth === 'number') parts.push(`key from ${azimuthWord(l.azimuth)}${typeof l.elevation === 'number' ? ` at ${Math.round(l.elevation)}°` : ''}`);
  if (typeof l.keyFill === 'number') parts.push(`key-to-fill ${Math.round(l.keyFill * 10) / 10}:1`);
  if (typeof l.kelvin === 'number') parts.push(`${Math.round(l.kelvin)} K`);
  if (clean(l.time)) parts.push(clean(l.time));
  return sentence(parts.join(', '));
}

/**
 * Compile a bible for one request. `style` = the compiled Style DNA (lib/bible/style.ts) — its negatives come back
 * in `negatives` (request negative channel), never in `text`.
 */
export function compileBible(bible: CharacterBible, req: BibleRequest = {}, style?: CompiledStyle): CompiledBible {
  const by: Record<PhraseKey, string> = {
    identity: identityPhrase(bible, req),
    scale: scalePhrase(bible, req),
    look: lookPhrase(bible, req),
    view: viewPhrase(req),
    expression: expressionPhrase(req, bible),
    light: lightPhrase(req),
    style: style?.positive ?? '',
    layout: sentence(clean(req.layout)),
  };
  // Each phrase is a sentence of the prompt: capital first letter ("Wearing a raincoat.", "Front view (0°)…").
  const phrases = PHRASE_ORDER.filter((k) => by[k]).map((key) => ({ key, text: by[key].charAt(0).toUpperCase() + by[key].slice(1) }));
  return { phrases, text: phrases.map((p) => p.text).join(' '), negatives: style?.negatives ?? [] };
}

/** Compact line for the Character's version / Prompt `{var}` / Generate "Characters:" — "Mara — 20 years old, woman; wearing a raincoat". */
export function bibleLine(bible: CharacterBible): string {
  const name = nameOf(bible.name);
  const F = kindFieldsOf(bible);
  const who = [subjectWord(bible), F.age && typeof bible.ageYears === 'number' ? `${bible.ageYears} years old` : '', F.gender ? clean(bible.gender) : ''].filter(Boolean).join(', ');
  const look = lookFor(bible);
  const wardrobe = clean(look?.wardrobe).replace(/^(wearing|dressed in)\s+/i, '');
  const parts = [who, clean(bible.appearance), wardrobe ? `wearing ${wardrobe}` : ''].filter(Boolean);
  const rest = parts.join('; ');
  return name && rest ? `${name} — ${rest}` : name || rest;
}
