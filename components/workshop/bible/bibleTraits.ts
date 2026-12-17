// R15.2 lane BIBLE-UI — pure edits behind the new Character panel parts (CH-10 colours, CH-11 kind / size / states over
// time / relations / looks over time, E7 prompt title). No store, no React: each edit returns the SAME bible when
// nothing changes (so `bibleEdit` writes no undo step). Prompts never see a hex (SPEC2 E2): colour picks write the WORD
// the prompt already sends (eyes / hair) or the Monk STEP (skinTone); the hex is display-only (`colours`).
import {
  BIBLE_LIMITS, BIBLE_KINDS, EYE_COLOURS, HAIR_COLOURS, MONK_SCALE, KIND_FIELDS, kindOf, namedColour, nearestNamed, newBibleId, normalizeHex,
  type BibleColours, type BibleKind, type BibleRelation, type BibleState, type CharacterBible, type NamedColour, type SizeUnit,
} from '@/lib/bible';

export type ColourPart = 'eyes' | 'hair';
export const COLOUR_LISTS: Readonly<Record<ColourPart, readonly NamedColour[]>> = { eyes: EYE_COLOURS, hair: HAIR_COLOURS };

/** Plain explanation shown under the skin swatches (no jargon without its meaning). */
export const MONK_HELP = 'Monk skin tone scale: 10 skin colours used by Google to describe skin fairly — 1 = lightest, 10 = deepest. The prompt sends the number, e.g. "skin tone Monk 3".';

const clean = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

function withColour(bible: CharacterBible, part: 'eyes' | 'hair' | 'skin', hex: string | undefined): CharacterBible {
  const cur = bible.colours?.[part];
  if (cur === hex) return bible;
  const colours: BibleColours = { ...(bible.colours ?? {}) };
  if (hex) colours[part] = hex; else delete colours[part];
  const next: CharacterBible = { ...bible, colours };
  if (!Object.keys(colours).length) delete next.colours;
  return next;
}

/** The hex shown for a part: the stored pick, else the named swatch of the typed word (legacy bibles), else none. */
export function shownHex(bible: CharacterBible, part: ColourPart): string | undefined {
  return bible.colours?.[part] ?? namedColour(bible[part], COLOUR_LISTS[part])?.hex;
}

/** The swatch that is \"on\" for a part (by word first, so a typed \"Green\" lights the Green swatch). */
export function pickedSwatch(bible: CharacterBible, part: ColourPart): NamedColour | undefined {
  const list = COLOUR_LISTS[part];
  return namedColour(bible[part], list) ?? (bible.colours?.[part] ? list.find((c) => c.hex === bible.colours?.[part]) : undefined);
}

/** Swatch click: the word (what the prompt sends) AND the hex, in one edit. */
export function pickColour(bible: CharacterBible, part: ColourPart, c: NamedColour): CharacterBible {
  const worded = clean(bible[part]) === c.name ? bible : { ...bible, [part]: c.name };
  return withColour(worded, part, c.hex);
}

/** Typed word: a known colour name lights its swatch (hex follows), any other word clears the hex. */
export function typeColourWord(bible: CharacterBible, part: ColourPart, word: string): CharacterBible {
  const w = clean(word);
  let next: CharacterBible = bible;
  if (clean(bible[part]) !== w || (bible[part] !== undefined && !w)) {
    next = { ...bible };
    if (w) next[part] = w; else delete next[part];
  }
  const known = namedColour(w, COLOUR_LISTS[part]);
  const keep = known ? known.hex : undefined;
  return withColour(next, part, keep);
}

/** Custom hex (\"More colours…\" / typed hex): stored as is, the word = the nearest named colour. Refused → reason. */
export function customColour(bible: CharacterBible, part: ColourPart, raw: string): CharacterBible | string {
  const t = clean(raw);
  if (!t) return withColour(bible, part, undefined);
  const hex = normalizeHex(t.startsWith('#') ? t : `#${t}`);
  if (!hex) return `"${t}" is not a colour code — use #RRGGBB, e.g. #4f7a3a.`;
  const near = nearestNamed(hex, COLOUR_LISTS[part]);
  const worded = near && clean(bible[part]) !== near.name ? { ...bible, [part]: near.name } : bible;
  return withColour(worded, part, hex);
}

/** Skin tone = a Monk step (1-10) or none; a step pick drops any custom skin hex. */
export function setSkinStep(bible: CharacterBible, step: number | undefined): CharacterBible {
  const s = step === undefined ? undefined : MONK_SCALE.find((m) => m.step === Math.round(step))?.step;
  let next = bible;
  if (bible.skinTone !== s) {
    next = { ...bible };
    if (s === undefined) delete next.skinTone; else next.skinTone = s;
  }
  return withColour(next, 'skin', undefined);
}

/** History word of a skin step: \"Monk 3 (light)\". */
export function skinWord(step: number | undefined): string {
  const m = MONK_SCALE.find((x) => x.step === step);
  return m ? `Monk ${m.step} (${m.name.replace(/^\d+ — /, '')})` : 'not set';
}

// ── Kind ──

export const KIND_HELP: Readonly<Record<BibleKind, string>> = {
  person: 'A human character (age, skin tone, heads tall).',
  animal: 'An animal — species, fur colour, length.',
  creature: 'A creature or monster — what it is, size.',
  object: 'A prop or object that keeps its look across shots.',
  vehicle: 'A car, ship, bike… — type, length and width.',
  other: 'Anything else that must look the same in every shot.',
};

export function setKind(bible: CharacterBible, kind: BibleKind): CharacterBible {
  if (!BIBLE_KINDS.includes(kind)) return bible;
  if (kindOf(bible) === kind) return bible;
  const next = { ...bible };
  if (kind === 'person') delete next.kind; else next.kind = kind;
  return next;
}

export function setSpecies(bible: CharacterBible, word: string): CharacterBible {
  const w = clean(word) || undefined;
  if (bible.species === w) return bible;
  const next = { ...bible };
  if (w) next.species = w; else delete next.species;
  return next;
}

// ── Size (stored in cm; the unit is display only) ──

const PER_UNIT: Readonly<Record<SizeUnit, number>> = { cm: 1, m: 100, in: 2.54, ft: 30.48 };
export const UNIT_WORDS: Readonly<Record<SizeUnit, string>> = { cm: 'centimetres', m: 'metres', in: 'inches', ft: 'feet' };

/** \"4.5 m\", \"180 cm\", \"14 ft\" — the number in the card's display unit. */
export function formatSize(cm: number | undefined, unit: SizeUnit = 'cm'): string {
  if (cm === undefined) return '';
  const v = cm / PER_UNIT[unit];
  const r = unit === 'cm' ? Math.round(v) : Math.round(v * 100) / 100;
  return `${r} ${unit}`;
}

/** Typed size → cm. A bare number uses the display unit; \"4.5 m\", \"180cm\", \"14 ft\", \"60 in\" convert. */
export function parseSizeText(text: string, unit: SizeUnit = 'cm'): { cm?: number } | { error: string } {
  const t = clean(text).toLowerCase().replace(',', '.');
  if (!t) return {};
  const m = /^(\d+(?:\.\d+)?)\s*(cm|m|in|ft|metres?|meters?|inch(?:es)?|feet|foot|'|″|")?$/.exec(t);
  if (!m) return { error: `"${clean(text)}" is not a size — type a number, e.g. 4.5 m or 180 cm.` };
  const word = m[2] ?? unit;
  const u: SizeUnit = /^(cm)$/.test(word) ? 'cm' : /^(m|metres?|meters?)$/.test(word) ? 'm' : /^(in|inch(?:es)?|″|")$/.test(word) ? 'in' : 'ft';
  const cm = Number(m[1]) * PER_UNIT[u];
  if (!(cm >= 1 && cm <= 10000)) return { error: 'A size must be between 1 cm and 100 m.' };
  return { cm: Math.round(cm * 10) / 10 };
}

export function setSize(bible: CharacterBible, key: 'lengthCm' | 'widthCm' | 'heightCm', cm: number | undefined): CharacterBible {
  if (bible[key] === cm) return bible;
  const next = { ...bible };
  if (cm === undefined) delete next[key]; else next[key] = cm;
  return next;
}

export function setSizeUnit(bible: CharacterBible, unit: SizeUnit): CharacterBible {
  if ((bible.sizeUnit ?? 'cm') === unit) return bible;
  const next = { ...bible };
  if (unit === 'cm') delete next.sizeUnit; else next.sizeUnit = unit;
  return next;
}

// ── States over time (named states; age stages stay in ageStages and are edited in Age) ──

export function nextStateName(bible: CharacterBible): string {
  const names = new Set((bible.states ?? []).map((s) => s.name.toLowerCase()));
  for (let i = 1; i < 100; i += 1) { const n = `State ${i}`; if (!names.has(n.toLowerCase())) return n; }
  return `State ${(bible.states?.length ?? 0) + 1}`;
}

export function addState(bible: CharacterBible, name?: string, newId: (p: string) => string = newBibleId): { bible: CharacterBible; state: BibleState } {
  const states = bible.states ?? [];
  // F6: at the cap the SAME bible comes back (no undo step); the panel says why (`stateCapProblem`).
  if (states.length >= BIBLE_LIMITS.states) return { bible, state: states[states.length - 1] };
  const order = states.reduce((m, s) => Math.max(m, s.order + 1), 0);
  const state: BibleState = { id: newId('state'), name: (clean(name) || nextStateName(bible)).slice(0, BIBLE_LIMITS.name), order };
  return { bible: { ...bible, states: [...states, state] }, state };
}

/** Patch one named state: name (never empty), delta (\"what changes\"), marks (list), lookId (\"\" = none). */
export function updateState(bible: CharacterBible, id: string, patch: { name?: string; delta?: string; marks?: string[]; lookId?: string }): CharacterBible {
  const st = bible.states?.find((s) => s.id === id);
  if (!st) return bible;
  const next: BibleState = { ...st };
  if (patch.name !== undefined) { const n = clean(patch.name).slice(0, BIBLE_LIMITS.name).trim(); if (n) next.name = n; }
  if (patch.delta !== undefined) { const d = clean(patch.delta).slice(0, BIBLE_LIMITS.stateDelta).trim(); if (d) next.delta = d; else delete next.delta; }
  if (patch.marks !== undefined) {
    const m = patch.marks.map((x) => clean(x).slice(0, BIBLE_LIMITS.mark).trim()).filter(Boolean).slice(0, BIBLE_LIMITS.stateMarks);
    if (m.length) next.marks = m; else delete next.marks;
  }
  if (patch.lookId !== undefined) { if (patch.lookId && bible.looks.some((l) => l.id === patch.lookId)) next.lookId = patch.lookId; else delete next.lookId; }
  if (JSON.stringify(next) === JSON.stringify(st)) return bible;
  return { ...bible, states: bible.states!.map((s) => (s.id === id ? next : s)) };
}

/** Remove a named state; looks worn from it forget it. */
export function removeState(bible: CharacterBible, id: string): CharacterBible {
  if (!bible.states?.some((s) => s.id === id)) return bible;
  const states = bible.states.filter((s) => s.id !== id);
  const next: CharacterBible = { ...bible, looks: bible.looks.map((l) => (l.stateId === id ? (({ stateId: _s, ...rest }) => rest)(l) : l)) };
  if (states.length) next.states = states; else delete next.states;
  return next;
}

/** Move a named state one step earlier (-1) or later (+1); orders are rewritten 0..n-1. */
export function moveState(bible: CharacterBible, id: string, dir: -1 | 1): CharacterBible {
  const list = [...(bible.states ?? [])].sort((a, b) => a.order - b.order);
  const i = list.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return bible;
  [list[i], list[j]] = [list[j], list[i]];
  return { ...bible, states: list.map((s, k) => ({ ...s, order: k })) };
}

/** Look worn from a state (\"\" = any time). */
export function setLookState(bible: CharacterBible, lookId: string, stateId: string): CharacterBible {
  const look = bible.looks.find((l) => l.id === lookId);
  if (!look) return bible;
  const valid = stateId && ((bible.states ?? []).some((s) => s.id === stateId) || bible.ageStages.some((s) => s.id === stateId));
  const want = valid ? stateId : undefined;
  if (look.stateId === want) return bible;
  return { ...bible, looks: bible.looks.map((l) => (l.id !== lookId ? l : want ? { ...l, stateId: want } : (({ stateId: _s, ...rest }) => rest)(l))) };
}

/** Marks typed one per line (or \";\"). */
export const parseMarks = (text: string): string[] => text.split(/\n|;/).map(clean).filter(Boolean).slice(0, BIBLE_LIMITS.stateMarks);

// ── F6 caps: the field REFUSES with a reason (nothing is cut silently while typing) ──

const tooLong = (what: string, n: number, max: number) => `${what} is ${n} characters — keep it to ${max} or fewer.`;
/** Reason a state's \"What changes\" text is refused, else undefined. */
export function deltaProblem(text: string): string | undefined {
  const n = clean(text).length;
  return n > BIBLE_LIMITS.stateDelta ? tooLong('“What changes”', n, BIBLE_LIMITS.stateDelta) : undefined;
}
/** Reason a marks list is refused (too many marks or one too long), else undefined. */
export function marksProblem(text: string): string | undefined {
  const marks = text.split(/\n|;/).map(clean).filter(Boolean);
  if (marks.length > BIBLE_LIMITS.stateMarks) return `${marks.length} marks — keep it to ${BIBLE_LIMITS.stateMarks} or fewer.`;
  const long = marks.find((m) => m.length > BIBLE_LIMITS.mark);
  return long ? tooLong(`The mark “${long.slice(0, 24)}…”`, long.length, BIBLE_LIMITS.mark) : undefined;
}
/** Reason a relation word is refused, else undefined. */
export function relationKindProblem(text: string): string | undefined {
  const n = clean(text).length;
  return n > BIBLE_LIMITS.relationKind ? tooLong('The relation', n, BIBLE_LIMITS.relationKind) : undefined;
}
/** Why \"Add state\" does nothing (cap reached), else undefined. */
export const stateCapProblem = (bible: CharacterBible): string | undefined =>
  ((bible.states?.length ?? 0) >= BIBLE_LIMITS.states ? `A character keeps at most ${BIBLE_LIMITS.states} states — remove one first.` : undefined);
/** Why \"Add relation\" does nothing (cap reached), else undefined. */
export const relationCapProblem = (bible: CharacterBible): string | undefined =>
  ((bible.relations?.length ?? 0) >= BIBLE_LIMITS.relations ? `A character keeps at most ${BIBLE_LIMITS.relations} relations — remove one first.` : undefined);

// ── Relations (story only — never sent to picture prompts) ──

export const RELATION_WORDS = ['sister of', 'brother of', 'mother of', 'father of', 'child of', 'friend of', 'partner of', 'rival of', 'enemy of', 'owner of', 'pet of', 'drives'] as const;

export function addRelation(bible: CharacterBible, kind: string, to: BibleRelation['to'], newId: (p: string) => string = newBibleId): CharacterBible {
  const k = clean(kind).slice(0, BIBLE_LIMITS.relationKind).trim() || 'related to';
  const name = clean(to.name).slice(0, BIBLE_LIMITS.name).trim();
  if (!name || relationCapProblem(bible)) return bible;
  const rel: BibleRelation = { id: newId('rel'), kind: k, to: { ...to, name } };
  return { ...bible, relations: [...(bible.relations ?? []), rel] };
}

export function updateRelation(bible: CharacterBible, id: string, patch: { kind?: string; to?: BibleRelation['to'] }): CharacterBible {
  const rel = bible.relations?.find((r) => r.id === id);
  if (!rel) return bible;
  const next: BibleRelation = { ...rel };
  if (patch.kind !== undefined) { const k = clean(patch.kind).slice(0, BIBLE_LIMITS.relationKind).trim(); if (k) next.kind = k; }
  if (patch.to) { const name = clean(patch.to.name); if (name) next.to = { ...patch.to, name }; }
  if (JSON.stringify(next) === JSON.stringify(rel)) return bible;
  return { ...bible, relations: bible.relations!.map((r) => (r.id === id ? next : r)) };
}

export function removeRelation(bible: CharacterBible, id: string): CharacterBible {
  if (!bible.relations?.some((r) => r.id === id)) return bible;
  const relations = bible.relations.filter((r) => r.id !== id);
  const next = { ...bible };
  if (relations.length) next.relations = relations; else delete next.relations;
  return next;
}

/** The name a relation shows: the linked card's CURRENT name, else the stored one (card gone). */
export function relationTargetName(rel: BibleRelation, liveName: (nodeId: string) => string | undefined): { name: string; onCanvas: boolean } {
  const live = rel.to.nodeId ? liveName(rel.to.nodeId) : undefined;
  return live ? { name: live, onCanvas: true } : { name: rel.to.name, onCanvas: false };
}

// ── Kind-aware visibility (panel) ──

export const fieldsOf = (bible: CharacterBible) => KIND_FIELDS[kindOf(bible)];

/**
 * R15.2 FIX ADV2-13: values the user set that this kind does NOT send (a vehicle's age, an animal's skin tone). They
 * stay stored (a kind flip never deletes them, F6) and the panel lists them as \"kept, not sent\" — never silently.
 */
export function keptNotSent(bible: CharacterBible): string[] {
  const f = fieldsOf(bible);
  const out: string[] = [];
  if (!f.age && (bible.ageYears !== undefined || bible.ageStages.length)) {
    out.push(bible.ageStages.length ? `ages ${[...(bible.ageYears !== undefined ? [bible.ageYears] : []), ...bible.ageStages.map((s) => s.years)].join(', ')}` : `age ${bible.ageYears}`);
  }
  if (!f.gender && clean(bible.gender)) out.push(`who (${clean(bible.gender)})`);
  if (!f.skinTone && bible.skinTone !== undefined) out.push(`skin tone Monk ${bible.skinTone}`);
  if (!f.eyes && clean(bible.eyes)) out.push(`eyes (${clean(bible.eyes)})`);
  if (!f.hair && clean(bible.hair)) out.push(`hair (${clean(bible.hair)})`);
  if (!f.headsTall && bible.headsTall !== undefined) out.push(`${bible.headsTall} heads tall`);
  if (!f.build && clean(bible.build)) out.push(`${clean(bible.build)} build`);
  if (!f.lengthCm && bible.lengthCm !== undefined) out.push(`length ${formatSize(bible.lengthCm, bible.sizeUnit)}`);
  if (!f.widthCm && bible.widthCm !== undefined) out.push(`width ${formatSize(bible.widthCm, bible.sizeUnit)}`);
  return out;
}

/** \"Not sent for a vehicle (kept if you switch back): age 35.\" — '' when nothing is hidden. */
export function keptNotSentLine(bible: CharacterBible): string {
  const kept = keptNotSent(bible);
  if (!kept.length) return '';
  const k = kindOf(bible);
  const a = /^[aeiou]/.test(k) ? 'an' : 'a';
  return `Not sent for ${a} ${k} (kept if you switch back): ${kept.join(', ')}.`;
}

// ── E7: whose prompt the \"Full prompt\" block shows ──

/**
 * \"What the Character Sheet 'Sheet 1' will send\" — names the Sheet card; preview → a new Sheet. A name that already
 * says \"Character Sheet\" is not doubled (ADV2-15): \"What 'Character Sheet' will send\".
 */
export function promptTitle(view: { source: 'sheet' | 'preview'; sheetName?: string }): string {
  if (view.source !== 'sheet') return 'What a new Character Sheet would send (none is wired to this Character yet)';
  const name = clean(view.sheetName) || 'Character Sheet';
  return /character\s*sheet/i.test(name) ? `What '${name}' will send` : `What the Character Sheet '${name}' will send`;
}
