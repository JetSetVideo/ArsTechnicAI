// R15.2 lane MODEL — CH-11 "a Character can be anything": which fields each kind uses (pure table). Absent kind =
// 'person' = today's behaviour (every prompt byte-identical). UI shows only the fields a kind uses; compile reads the
// same table so a vehicle never says "years old" or "heads tall".
import { BIBLE_LIMITS, type BibleKind, type CharacterBible } from './model';

export interface KindFields {
  /** "Character:" (person) or "Subject:" (everything else) at the head of the identity sentence. */
  head: 'Character' | 'Subject';
  species: boolean;
  age: boolean;
  gender: boolean;
  /** Monk skin tone. */
  skinTone: boolean;
  eyes: boolean;
  hair: boolean;
  /** Word used after the hair colour ("auburn hair", "red fur"). */
  hairWord: string;
  heightCm: boolean;
  lengthCm: boolean;
  widthCm: boolean;
  headsTall: boolean;
  build: boolean;
  voice: boolean;
  looks: boolean;
  /** R15.2 FIX: has a face (expressions, "same face"). false for objects / vehicles. */
  face: boolean;
  /** Plain UI label for the species/what-it-is field. */
  speciesLabel: string;
}

const PERSON: KindFields = {
  head: 'Character', species: false, age: true, gender: true, skinTone: true, eyes: true, hair: true, hairWord: 'hair',
  heightCm: true, lengthCm: false, widthCm: false, headsTall: true, build: true, voice: true, looks: true, face: true, speciesLabel: '',
};

export const KIND_FIELDS: Readonly<Record<BibleKind, KindFields>> = {
  person: PERSON,
  animal: {
    ...PERSON, head: 'Subject', species: true, skinTone: false, hairWord: 'fur', lengthCm: true, widthCm: false,
    headsTall: false, speciesLabel: 'Species',
  },
  creature: {
    ...PERSON, head: 'Subject', species: true, skinTone: false, lengthCm: true, widthCm: true, headsTall: false,
    speciesLabel: 'What it is',
  },
  object: {
    ...PERSON, head: 'Subject', species: true, age: false, gender: false, skinTone: false, eyes: false, hair: false,
    lengthCm: true, widthCm: true, headsTall: false, build: false, voice: false, looks: true, face: false, speciesLabel: 'What it is',
  },
  vehicle: {
    ...PERSON, head: 'Subject', species: true, age: false, gender: false, skinTone: false, eyes: false, hair: false,
    lengthCm: true, widthCm: true, headsTall: false, build: false, voice: false, looks: true, face: false, speciesLabel: 'Type',
  },
  other: {
    ...PERSON, head: 'Subject', species: true, skinTone: false, lengthCm: true, widthCm: true, headsTall: false,
    speciesLabel: 'What it is',
  },
};

const LABELS: Readonly<Record<BibleKind, string>> = {
  person: 'Person', animal: 'Animal', creature: 'Creature', object: 'Object', vehicle: 'Vehicle', other: 'Other',
};

/** The bible's kind (absent = 'person'). */
export const kindOf = (bible: Pick<CharacterBible, 'kind'>): BibleKind => bible.kind ?? 'person';
/** Plain label for a kind ("Vehicle"); absent → "Person". */
export const kindLabel = (kind: BibleKind | undefined): string => LABELS[kind ?? 'person'];
/** Field table of a bible's kind. */
export const kindFieldsOf = (bible: Pick<CharacterBible, 'kind'>): KindFields => KIND_FIELDS[kindOf(bible)];
/** Is this the person kind (today's behaviour)? */
export const isPersonKind = (bible: Pick<CharacterBible, 'kind'>) => kindOf(bible) === 'person';

/**
 * R15.2 FIX F6 (BRK2-07): the height a bible MEANS for its kind. Stored heights keep any size (1 cm-100 m) so a kind
 * flip never rewrites them; a person reads it inside 40-250 cm (the range normalizeBible used to store), so every
 * person prompt stays byte-identical.
 */
export function heightCmOf(bible: Pick<CharacterBible, 'kind' | 'heightCm'>): number | undefined {
  const h = bible.heightCm;
  if (typeof h !== 'number' || !Number.isFinite(h)) return undefined;
  if (kindOf(bible) !== 'person') return h;
  const { min, max } = BIBLE_LIMITS.heightCm;
  return Math.min(max, Math.max(min, h));
}
