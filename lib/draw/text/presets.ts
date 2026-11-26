/**
 * Lettering presets (lane `typesetter`). Labels in en + fr.
 * Balloon tails are null in presets: the studio sets `tail` (document px) where the user drops it.
 */
import type { BalloonStyle, TextStyle } from '../types';

export const DEFAULT_TEXT_STYLE: TextStyle = {
  fontId: 'helvetica',
  weight: 400,
  italic: false,
  underline: false,
  strike: false,
  size: 32,
  color: '#111111',
  letterSpacing: 0,
  lineHeight: 1.2,
  align: 'left',
  transform: 'none',
  stroke: null,
  shadow: null,
  glow: null,
  background: null,
  /** Applied only when the layer's lang is French (fr, fr-CA…). */
  frenchSpacing: true,
};

const balloon = (shape: BalloonStyle['shape'], o: Partial<BalloonStyle> = {}): BalloonStyle => ({
  shape, tail: null, fill: '#ffffff', stroke: '#111111', strokeWidth: 2.5, padding: 14, ...o,
});

export const TEXT_PRESETS: { id: string; label: { en: string; fr: string }; style: Partial<TextStyle>; balloon?: BalloonStyle }[] = [
  { id: 'dialogue', label: { en: 'Comic dialogue', fr: 'Dialogue BD' },
    style: { fontId: 'comic', weight: 400, size: 22, color: '#111111', align: 'center', transform: 'uppercase', lineHeight: 1.15, letterSpacing: 0.02 },
    balloon: balloon('speech') },
  { id: 'thought', label: { en: 'Thought', fr: 'Pensée' },
    style: { fontId: 'comic', weight: 400, italic: false, size: 20, color: '#222222', align: 'center', transform: 'uppercase', lineHeight: 1.15 },
    balloon: balloon('thought', { strokeWidth: 2, padding: 18 }) },
  { id: 'shout', label: { en: 'Shout', fr: 'Cri' },
    style: { fontId: 'comic', weight: 700, size: 30, color: '#111111', align: 'center', transform: 'uppercase', lineHeight: 1.05, letterSpacing: 0.03 },
    balloon: balloon('shout', { strokeWidth: 3, padding: 22 }) },
  { id: 'whisper', label: { en: 'Whisper', fr: 'Chuchotement' },
    style: { fontId: 'comic', weight: 400, italic: true, size: 18, color: '#333333', align: 'center', transform: 'lowercase', lineHeight: 1.2 },
    balloon: balloon('whisper', { strokeWidth: 1.5, stroke: '#444444' }) },
  { id: 'caption', label: { en: 'Caption box', fr: 'Récitatif' },
    style: { fontId: 'comic', weight: 400, size: 20, color: '#111111', align: 'left', transform: 'uppercase', lineHeight: 1.2 },
    balloon: balloon('caption', { fill: '#f6e7a8', strokeWidth: 2, padding: 10 }) },
  { id: 'sfx', label: { en: 'SFX (sound effect)', fr: 'Onomatopée' },
    style: { fontId: 'impact', weight: 400, size: 96, color: '#ffd23f', align: 'center', transform: 'uppercase', letterSpacing: 0.04, lineHeight: 1,
      stroke: { color: '#111111', width: 6 }, shadow: { color: 'rgba(0,0,0,0.55)', blur: 0, dx: 6, dy: 6 } } },
  { id: 'title-neon', label: { en: 'Neon title', fr: 'Titre néon' },
    style: { fontId: 'futura', weight: 500, size: 72, color: '#fdf4ff', align: 'center', letterSpacing: 0.06, lineHeight: 1.1,
      glow: { color: '#ff2bd6', blur: 24 } } },
  { id: 'subtitle', label: { en: 'Subtitle', fr: 'Sous-titre' },
    style: { fontId: 'helvetica', weight: 600, size: 28, color: '#ffffff', align: 'center', lineHeight: 1.25,
      stroke: { color: '#000000', width: 2.5 }, shadow: { color: 'rgba(0,0,0,0.6)', blur: 4, dx: 0, dy: 2 } } },
  { id: 'handwritten', label: { en: 'Handwritten note', fr: 'Note manuscrite' },
    style: { fontId: 'hand', weight: 400, size: 26, color: '#1d3a8a', align: 'left', lineHeight: 1.35 } },
  { id: 'typewriter', label: { en: 'Typewriter report', fr: 'Rapport dactylographié' },
    style: { fontId: 'typewriter', weight: 400, size: 18, color: '#2b2b2b', align: 'left', lineHeight: 1.5,
      background: { color: '#f3ecd8', padding: 16, radius: 2 } } },
  { id: 'poster', label: { en: 'Poster headline', fr: 'Titre d’affiche' },
    style: { fontId: 'impact', weight: 400, size: 64, color: '#111111', align: 'center', transform: 'uppercase', lineHeight: 1 } },
];

/** Characters for the on-screen picker (studio inserts them at the caret). */
export const SPECIAL_CHARS: Record<'fr' | 'en' | 'punct', string[]> = {
  fr: [
    'é', 'è', 'ê', 'ë', 'à', 'â', 'ä', 'ç', 'î', 'ï', 'ô', 'ö', 'û', 'ù', 'ü', 'ÿ', 'œ', 'æ',
    'É', 'È', 'Ê', 'Ë', 'À', 'Â', 'Ç', 'Î', 'Ï', 'Ô', 'Û', 'Ù', 'Ü', 'Ÿ', 'Œ', 'Æ',
  ],
  en: ['“', '”', '‘', '’', '£', '$', '¢', '©', '®', '™', '½', '¼', '¾', 'ñ', 'ö', 'ü', 'ß'],
  punct: [
    '«', '»', '’', '…', '—', '–', '•', '·', '€', '°', '§', '¶', '№', '†', '‡', '×', '÷', '±',
    '‰', '‹', '›', '„', '“', '¡', '¿', '♪', '♥', '★', '\u202F', '\u00A0',
  ],
};

/** Merge a preset's partial style onto the default (helper for the studio). */
export function presetStyle(id: string): TextStyle {
  const p = TEXT_PRESETS.find((x) => x.id === id);
  return { ...DEFAULT_TEXT_STYLE, ...(p?.style ?? {}) };
}
