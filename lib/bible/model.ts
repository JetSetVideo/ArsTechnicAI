// ─────────────────────────────────────────────────────────────────────────────
// R14 lane CORE — the Character Bible (docs/r14-assets/PROMPT.md §3, CONTRACT.md §1).
// The `character-profile` card's structured record, stored in `params.bible` (JSON-safe, versioned). Pictures and
// audio are `/generated/…` URLs (never data URLs in saved drafts). Old cards have no `bible`: read them with
// `bibleOf(node)` (lib/bible/legacy.ts), which converts lazily and never writes.
// Pure module: no store, no React, no catalog import (catalog → nodes → … → characterRefs → bible must not cycle).
// ─────────────────────────────────────────────────────────────────────────────

export const BIBLE_PARAM = 'bible';
export const BIBLE_NODE_TYPE = 'character-profile';
/** Character input ports (catalog.ts character-profile). */
export const BIBLE_REFS_PORT = 'refs';
export const BIBLE_VOICE_PORT = 'voice';

// ── Vocabularies (ONE list for studio and workshop) ─────────────────────────

/** 8 named views, yaw 0-315 step 45 (0 = facing the camera, positive = the character turns to ITS left). */
export const VIEWS = [
  { id: 'front', yaw: 0, label: 'front' },
  { id: 'front-left', yaw: 45, label: 'three-quarter left' },
  { id: 'left', yaw: 90, label: 'left profile' },
  { id: 'back-left', yaw: 135, label: 'three-quarter back left' },
  { id: 'back', yaw: 180, label: 'back' },
  { id: 'back-right', yaw: 225, label: 'three-quarter back right' },
  { id: 'right', yaw: 270, label: 'right profile' },
  { id: 'front-right', yaw: 315, label: 'three-quarter right' },
] as const;
export type ViewId = typeof VIEWS[number]['id'];

/** 8 core expressions; custom words are allowed anywhere an expression is (`ExpressionId | string`). */
export const EXPRESSIONS = ['neutral', 'joy', 'sadness', 'anger', 'fear', 'surprise', 'disgust', 'contempt'] as const;
export type ExpressionId = typeof EXPRESSIONS[number];
export type Intensity = 1 | 2 | 3;
export const INTENSITY_WORDS: Readonly<Record<Intensity, string>> = { 1: 'subtle', 2: 'moderate', 3: 'strong' };

export const LIGHT_SETUPS = [
  { id: 'flat', label: 'flat' },
  { id: 'three-point', label: 'three-point' },
  { id: 'rembrandt', label: 'Rembrandt' },
  { id: 'butterfly', label: 'butterfly' },
  { id: 'split', label: 'split' },
  { id: 'high-key', label: 'high-key' },
  { id: 'low-key', label: 'low-key' },
  { id: 'rim', label: 'rim' },
] as const;
export type LightSetupId = typeof LIGHT_SETUPS[number]['id'];

export const BUILDS = ['slim', 'average', 'athletic', 'heavy', 'muscular'] as const;
export type BuildId = typeof BUILDS[number];

/** Ranges of §3 (UI clamps with these; `normalizeBible` clamps stored numbers). */
export const BIBLE_LIMITS = {
  name: 60,
  identityLock: { min: 3, max: 12 },
  heightCm: { min: 40, max: 250 },
  headsTall: { min: 3.5, max: 9.5 },
  ageYears: { min: 0, max: 110 },
  ageStages: { min: 1, max: 8 },
  monk: { min: 1, max: 10 },
  /** R15.2 sizes of any kind (1 cm … 100 m). */
  sizeCm: { min: 1, max: 10000 },
  species: 60,
  /** R15.2 FIX F6 (BRK2-06): text caps so a pasted page never reaches a prompt or a saved file. */
  states: 40,
  stateMarks: 20,
  stateDelta: 300,
  mark: 80,
  relations: 40,
  relationKind: 40,
  dirt: { min: 0, max: 3 },
  pitch: { min: -45, max: 45 },
  keyFill: { min: 1, max: 8 },
  kelvin: { min: 1900, max: 10000 },
  voiceSamples: 5,
  voicePitchSt: { min: -12, max: 12 },
  paceWpm: { min: 90, max: 220 },
  energy: { min: 1, max: 5 },
  accentStrength: { min: 0, max: 3 },
} as const;

/** UI defaults of §3. Phrases are only sent for fields the user SET (defaults are not facts). */
export const BIBLE_DEFAULTS = {
  heightCm: 175,
  ageYears: 30,
  headsTallAdult: 7.5,
  build: 'average' as BuildId,
  view: 'front' as ViewId,
  expression: { id: 'neutral', intensity: 2 as Intensity },
  light: { setup: 'flat' as LightSetupId, azimuth: 45, elevation: 30, keyFill: 2, kelvin: 5600, time: 'noon' },
  loudnessLufs: -16,
} as const;

// ── Records ─────────────────────────────────────────────────────────────────

/** Tags of a reference picture — what the picture shows. `look` = Look id, `age` = years. */
export interface RefTags {
  view?: ViewId;
  expression?: string;
  look?: string;
  light?: string;
  age?: number;
}

/** Where a reference came from: picked/dropped files, a wired Import (kept in step by bibleSync), a board run, the Home studio. */
export type RefSource = 'import' | 'wired' | 'board' | 'studio';

export interface BibleLink { nodeId: string; variantId: string }

export interface BibleRef {
  id: string;
  url: string;
  tags: RefTags;
  approved?: boolean;
  source: RefSource;
  /** `wired`: the Import version it mirrors (removed when the wire / version goes). */
  link?: BibleLink;
  /** `board`: which board made it (hero, face, turnaround, expressions, lineup, looks, lighting, ages, style). */
  board?: string;
  /** Hero-master key this picture was made from (lib/bible/stale.ts); differs from the current one → stale. */
  heroKey?: string;
  width?: number;
  height?: number;
  name?: string;
}

export interface Look {
  id: string;
  name: string;
  makeup?: string;
  hair?: string;
  wardrobe?: string;
  /** 0 clean … 3 filthy. */
  dirt?: number;
  /** R15.2 CH-11: the state this look is worn from (BibleState id). */
  stateId?: string;
}

export interface AgeStage {
  id: string;
  years: number;
  /** What changes at this age ("grey temples, reading glasses"). */
  delta?: string;
  heightCm?: number;
}

export interface VoiceSample {
  id: string;
  url: string;
  label?: string;
  durationSec?: number;
  format?: string;
  link?: BibleLink;
}

export interface VoiceProfile {
  samples: VoiceSample[];
  /** 'say' = free local preview (macOS), 'gemini' = metered TTS. */
  engine?: 'say' | 'gemini';
  voiceId?: string;
  language?: string;
  pitchSt?: number;
  paceWpm?: number;
  energy?: number;
  timbre?: string[];
  accent?: string;
  accentStrength?: number;
  loudnessLufs?: number;
  testLine?: string;
  /** Legacy `voiceStyle` (natural, gravelly…). */
  style?: string;
}

export interface Consent {
  subject?: string;
  scope: ('likeness' | 'voice')[];
  /** ISO date. */
  expires?: string;
  /** Signed form / recorded consent sentence (`/generated/…`). */
  file?: string;
  recordedAt?: number;
}

/** R15.2 CH-11 — what the character is (absent = 'person', today's behaviour). */
export const BIBLE_KINDS = ['person', 'animal', 'creature', 'object', 'vehicle', 'other'] as const;
export type BibleKind = typeof BIBLE_KINDS[number];
export const SIZE_UNITS = ['cm', 'm', 'in', 'ft'] as const;
export type SizeUnit = typeof SIZE_UNITS[number];

/** R15.2 CH-10 — picked colours as `#RRGGBB` (display only; prompts keep sending the WORDS / Monk step). */
export interface BibleColours { eyes?: string; hair?: string; skin?: string }

/**
 * R15.2 CH-11 — a named state over time ("After the battle"). Age stages stay stored in `ageStages`; read both
 * through `statesOf(bible)` (lib/bible/states.ts). `marks` = state-bound particularities (permanent ones = identityLock).
 */
export interface BibleState {
  id: string;
  name: string;
  order: number;
  years?: number;
  delta?: string;
  heightCm?: number;
  marks?: string[];
  lookId?: string;
}

/** R15.2 CH-11 — story relation ("sister of"); never sent to image prompts. */
export interface BibleRelation {
  id: string;
  kind: string;
  to: { nodeId?: string; savedId?: string; name: string };
}

export interface BibleNotes { role?: string; personality?: string; want?: string; need?: string; arc?: string }

export interface CharacterBible {
  v: 1;
  name: string;
  gender?: string;
  identityLock: string[];
  heightCm?: number;
  headsTall?: number;
  build?: string;
  ageYears?: number;
  ageStages: AgeStage[];
  /** Monk skin tone scale 1-10. */
  skinTone?: number;
  eyes?: string;
  hair?: string;
  /** Free description (legacy `appearance`); never repeats a structured field. */
  appearance?: string;
  looks: Look[];
  activeLookId?: string;
  voice: VoiceProfile;
  consent?: Consent;
  refs: BibleRef[];
  heroRefId?: string;
  notes: BibleNotes;
  /**
   * Wired pictures / voice samples the user removed (STW-02): the Import version stays wired but is no longer mirrored.
   * Dropped again when the wire stops carrying that version (re-wiring brings it back).
   */
  excluded?: BibleLink[];
  // ── R15.2 (all optional; absent = today's person bible, prompts byte-identical) ──
  kind?: BibleKind;
  /** Species / object word ("fox", "motorbike"). */
  species?: string;
  lengthCm?: number;
  widthCm?: number;
  /** Display unit for sizes (storage is always cm). */
  sizeUnit?: SizeUnit;
  colours?: BibleColours;
  states?: BibleState[];
  relations?: BibleRelation[];
  /** Id of the saved library copy (lib/assets/bibleFiles.ts) this card was placed from / saved to. */
  savedId?: string;
}

// ── Requests (what a consumer asks the bible for) ───────────────────────────

export interface LightSpec {
  setup: string;
  /** Key azimuth°, 0 = from the camera, 90 = from screen right. */
  azimuth?: number;
  elevation?: number;
  keyFill?: number;
  kelvin?: number;
  time?: string;
}

export interface BibleRequest {
  view?: ViewId;
  /** −45 (low, looking up) … 45 (high, looking down). */
  pitch?: number;
  /** focal length in mm, or 'ortho'. */
  lens?: number | 'ortho';
  expression?: string | { id: string; intensity?: Intensity };
  /** Look id (else the active look, else the first). */
  look?: string;
  light?: string | LightSpec;
  /** Years; ≠ the bible's age → the age-stage phrase. */
  age?: number;
  /** R15.2: BibleState id (statesOf) → one state sentence (+ its look when no `look` asked). */
  state?: string;
  /** Free layout sentence a board adds at the end ("Turnaround: front, left, back, right on one baseline"). */
  layout?: string;
  /** Model id → reference cap (refs.ts refCap). */
  model?: string;
  /** Max references to return (overrides the model cap when lower). */
  budget?: number;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

export const emptyBible = (): CharacterBible => ({
  v: 1, name: '', identityLock: [], ageStages: [], looks: [], voice: { samples: [] }, refs: [], notes: {},
});

let idSeq = 0;
/** Short unique id for refs / looks / stages / samples (`ref-…`). */
export function newBibleId(prefix: string): string {
  idSeq = (idSeq + 1) % 1e6;
  return `${prefix}-${Date.now().toString(36)}${idSeq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const viewOf = (id: string | undefined) => VIEWS.find((v) => v.id === id);
export const lightSetupOf = (id: string | undefined) => LIGHT_SETUPS.find((l) => l.id === id);

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim() : undefined);
const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const clampOpt = (v: unknown, r: { min: number; max: number }) => { const n = num(v); return n === undefined ? undefined : clamp(n, r.min, r.max); };

/**
 * A tolerant reader of a stored bible (old/partial/hand-edited JSON → a complete record). Pure; returns a NEW
 * object — callers memoise (legacy.ts bibleOf). Unknown keys are dropped; numbers clamped to BIBLE_LIMITS.
 */
export function normalizeBible(raw: unknown): CharacterBible {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const L = BIBLE_LIMITS;
  const voiceRaw = (r.voice && typeof r.voice === 'object' ? r.voice : {}) as Record<string, unknown>;
  const notesRaw = (r.notes && typeof r.notes === 'object' ? r.notes : {}) as Record<string, unknown>;
  // BRK-03: unique ids and URLs, only file URLs (no javascript:/vbscript:), voice numbers clamped, unknown keys dropped.
  const seenRefIds = new Set<string>();
  const seenUrls = new Set<string>();
  const uniqueId = (want: string | undefined, prefix: string, i: number, seen: Set<string>) => {
    let id = want ?? `${prefix}-${i + 1}`;
    for (let k = 2; seen.has(id); k += 1) id = `${want ?? prefix}-${k}`;
    seen.add(id);
    return id;
  };
  const refs = list<BibleRef>(r.refs).filter((x) => x && isFileUrl(x.url))
    .filter((x) => { const u = x.url.trim(); if (seenUrls.has(u)) return false; seenUrls.add(u); return true; })
    .map((x, i) => ({ ...x, url: x.url.trim(), id: uniqueId(text(x.id), 'ref', i, seenRefIds), tags: { ...(x.tags ?? {}) }, source: REF_SOURCES.includes(x.source) ? x.source : 'import' as RefSource }));
  const looks = list<Look>(r.looks).filter((x) => x && typeof x === 'object')
    .map((x, i) => {
      const look: Look = { ...x, id: text(x.id) ?? `look-${i + 1}`, name: text(x.name) ?? `Look ${String.fromCharCode(65 + i)}`, ...(x.dirt !== undefined ? { dirt: clampOpt(x.dirt, L.dirt) } : {}) };
      if (x.stateId !== undefined) { const sid = text(x.stateId); if (sid) look.stateId = sid; else delete look.stateId; }
      return look;
    });
  const seenYears = new Set<number>();
  const ageStages = list<AgeStage>(r.ageStages).filter((x) => x && num(x.years) !== undefined)
    .map((x, i) => ({ ...x, id: text(x.id) ?? `age-${i + 1}`, years: Math.round(clamp(num(x.years)!, L.ageYears.min, L.ageYears.max)) }))
    .filter((x) => { if (seenYears.has(x.years)) return false; seenYears.add(x.years); return true; })
    .slice(0, L.ageStages.max);
  const seenVoiceIds = new Set<string>();
  const seenVoiceUrls = new Set<string>();
  const out: CharacterBible = {
    v: 1,
    name: (text(r.name) ?? '').slice(0, L.name),
    identityLock: list<unknown>(r.identityLock).map(text).filter((x): x is string => !!x).slice(0, L.identityLock.max),
    ageStages,
    looks,
    voice: {
      ...voiceProfileOf(voiceRaw),
      samples: list<VoiceSample>(voiceRaw.samples).filter((x) => x && isFileUrl(x.url))
        .filter((x) => { const u = x.url.trim(); if (seenVoiceUrls.has(u)) return false; seenVoiceUrls.add(u); return true; })
        .slice(0, L.voiceSamples)
        .map((x, i) => ({ ...x, url: x.url.trim(), id: uniqueId(text(x.id), 'voice', i, seenVoiceIds) })),
    },
    refs,
    notes: Object.fromEntries(Object.entries(notesRaw).filter(([k, v]) => NOTE_KEYS.includes(k) && typeof v === 'string' && v.trim())) as BibleNotes,
  };
  const excluded = list<BibleLink>(r.excluded).filter((x) => x && typeof x.nodeId === 'string' && typeof x.variantId === 'string')
    .map((x) => ({ nodeId: x.nodeId, variantId: x.variantId }));
  const opt: Partial<CharacterBible> = {
    gender: text(r.gender),
    // R15.2 FIX F6 (BRK2-07): the STORED height never depends on the kind (a kind flip must not rewrite it); a person's
    // 40-250 cm range is applied when it is READ (`heightCmOf`, lib/bible/kinds.ts).
    heightCm: clampOpt(r.heightCm, L.sizeCm), headsTall: clampOpt(r.headsTall, L.headsTall),
    build: text(r.build), ageYears: clampOpt(r.ageYears, L.ageYears), skinTone: clampOpt(r.skinTone, L.monk),
    eyes: text(r.eyes), hair: text(r.hair), appearance: text(r.appearance), activeLookId: text(r.activeLookId),
    heroRefId: text(r.heroRefId), consent: r.consent && typeof r.consent === 'object' ? { ...(r.consent as Consent), scope: Array.isArray((r.consent as Consent).scope) ? (r.consent as Consent).scope : [] } : undefined,
    excluded: excluded.length ? excluded : undefined,
    ...r152Fields(r),
  };
  for (const [k, v] of Object.entries(opt)) if (v !== undefined) (out as unknown as Record<string, unknown>)[k] = v;
  if (out.heroRefId && !out.refs.some((x) => x.id === out.heroRefId)) delete out.heroRefId;
  return out;
}

const HEX = /^#[0-9a-f]{6}$/i;
/** `#RRGGBB` (lower-case) or undefined; `#abc` short form expanded. */
export function normalizeHex(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  let t = v.trim();
  if (/^#?[0-9a-f]{3}$/i.test(t)) t = `#${t.replace('#', '').split('').map((c) => c + c).join('')}`;
  if (/^[0-9a-f]{6}$/i.test(t)) t = `#${t}`;
  return HEX.test(t) ? t.toLowerCase() : undefined;
}

/** R15.2 optional fields (kind, species, sizes, colours, states, relations, savedId) — undefined when absent/invalid. */
function r152Fields(r: Record<string, unknown>): Partial<CharacterBible> {
  const L = BIBLE_LIMITS;
  const out: Partial<CharacterBible> = {};
  if (BIBLE_KINDS.includes(r.kind as BibleKind)) out.kind = r.kind as BibleKind;
  const species = text(r.species);
  if (species) out.species = species.slice(0, L.species);
  const lengthCm = clampOpt(r.lengthCm, L.sizeCm);
  if (lengthCm !== undefined) out.lengthCm = lengthCm;
  const widthCm = clampOpt(r.widthCm, L.sizeCm);
  if (widthCm !== undefined) out.widthCm = widthCm;
  if (SIZE_UNITS.includes(r.sizeUnit as SizeUnit)) out.sizeUnit = r.sizeUnit as SizeUnit;
  if (r.colours && typeof r.colours === 'object') {
    const c = r.colours as Record<string, unknown>;
    const colours: BibleColours = {};
    for (const k of ['eyes', 'hair', 'skin'] as const) { const h = normalizeHex(c[k]); if (h) colours[k] = h; }
    if (Object.keys(colours).length) out.colours = colours;
  }
  const seenStates = new Set<string>();
  const states = list<BibleState>(r.states).filter((x) => x && typeof x === 'object' && text(x.name))
    .slice(0, L.states)
    .map((x, i): BibleState => {
      let id = text(x.id) ?? `state-${i + 1}`;
      for (let k = 2; seenStates.has(id); k += 1) id = `${text(x.id) ?? 'state'}-${k}`;
      seenStates.add(id);
      const s: BibleState = { id, name: text(x.name)!.slice(0, L.name), order: num(x.order) ?? i };
      const years = clampOpt(x.years, L.ageYears);
      if (years !== undefined) s.years = Math.round(years);
      const delta = text(x.delta)?.slice(0, L.stateDelta).trim();
      if (delta) s.delta = delta;
      const h = clampOpt(x.heightCm, L.sizeCm);
      if (h !== undefined) s.heightCm = h;
      const marks = list<unknown>(x.marks).map(text).filter((m): m is string => !!m).map((m) => m.slice(0, L.mark).trim()).slice(0, L.stateMarks);
      if (marks.length) s.marks = marks;
      const lookId = text(x.lookId);
      if (lookId) s.lookId = lookId;
      return s;
    });
  if (states.length) out.states = states;
  const seenRel = new Set<string>();
  const relations = list<BibleRelation>(r.relations)
    .filter((x) => x && typeof x === 'object' && text(x.kind) && x.to && typeof x.to === 'object' && text(x.to.name))
    .slice(0, L.relations)
    .map((x, i): BibleRelation => {
      let id = text(x.id) ?? `rel-${i + 1}`;
      for (let k = 2; seenRel.has(id); k += 1) id = `${text(x.id) ?? 'rel'}-${k}`;
      seenRel.add(id);
      const to: BibleRelation['to'] = { name: text(x.to.name)!.slice(0, L.name) };
      const nodeId = text(x.to.nodeId); if (nodeId) to.nodeId = nodeId;
      const savedId = text(x.to.savedId); if (isSavedId(savedId)) to.savedId = savedId;
      return { id, kind: text(x.kind)!.slice(0, L.relationKind).trim(), to };
    });
  if (relations.length) out.relations = relations;
  const savedId = text(r.savedId);
  if (isSavedId(savedId)) out.savedId = savedId;
  return out;
}

/** Saved-copy id shape — same rule as `isSavedBibleId` (lib/assets/bibleFiles.ts, server-only module): a bad id
 *  ("../../etc") is dropped so the card can still be saved (the server mints a new one). BRK2-06. */
const SAVED_ID = /^[a-z0-9]{6,24}$/;
const isSavedId = (v: string | undefined): v is string => !!v && SAVED_ID.test(v);

const REF_SOURCES: RefSource[] = ['import', 'wired', 'board', 'studio'];
const NOTE_KEYS = ['role', 'personality', 'want', 'need', 'arc'];
/** A reference / sample URL a bible may hold: a library or web file, or (in memory only) a data/blob URL — never a script URL. */
export function isFileUrl(u: unknown): u is string {
  if (typeof u !== 'string' || !u.trim()) return false;
  const t = u.trim().toLowerCase();
  return t.startsWith('/') ? !t.startsWith('//') : /^(https?:|data:image\/|data:audio\/|blob:)/.test(t);
}

/** The voice profile's known keys, numbers clamped to BIBLE_LIMITS (unknown keys dropped). */
function voiceProfileOf(v: Record<string, unknown>): Omit<VoiceProfile, 'samples'> {
  const L = BIBLE_LIMITS;
  const p: Omit<VoiceProfile, 'samples'> = {
    engine: v.engine === 'say' || v.engine === 'gemini' ? v.engine : undefined,
    voiceId: text(v.voiceId), language: text(v.language),
    pitchSt: clampOpt(v.pitchSt, L.voicePitchSt), paceWpm: clampOpt(v.paceWpm, L.paceWpm), energy: clampOpt(v.energy, L.energy),
    timbre: Array.isArray(v.timbre) ? v.timbre.map(text).filter((x): x is string => !!x) : undefined,
    accent: text(v.accent), accentStrength: clampOpt(v.accentStrength, L.accentStrength),
    loudnessLufs: clampOpt(v.loudnessLufs, { min: -40, max: 0 }), testLine: text(v.testLine), style: text(v.style),
  };
  for (const k of Object.keys(p) as (keyof typeof p)[]) if (p[k] === undefined) delete p[k];
  return p;
}

/** The look a request uses: asked id → active → first. */
export function lookFor(bible: CharacterBible, id?: string): Look | undefined {
  return (id ? bible.looks.find((l) => l.id === id) : undefined)
    ?? (bible.activeLookId ? bible.looks.find((l) => l.id === bible.activeLookId) : undefined)
    ?? bible.looks[0];
}

/** Hero master reference (undefined when none approved). */
export function heroOf(bible: CharacterBible): BibleRef | undefined {
  return bible.heroRefId ? bible.refs.find((r) => r.id === bible.heroRefId) : undefined;
}
