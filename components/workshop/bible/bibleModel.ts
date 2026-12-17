// ─────────────────────────────────────────────────────────────────────────────
// R14 lane BIBLE-PANEL — pure helpers behind the Character Bible card face + inspector (docs/r14-assets/CONTRACT.md).
// No store, no React, no DOM: sorting dropped files, parsing typed lists, the card's counts and every bible edit the
// panel makes (each returns the SAME bible when nothing changes → `bibleEdit` writes no undo step).
// ─────────────────────────────────────────────────────────────────────────────

import {
  BIBLE_LIMITS, cmToFtIn, formatHeight, heightCmOf, isPersonKind, newBibleId, parseHeightText, removeBibleItem, staleRefIds,
  type AgeStage, type BibleRef, type CharacterBible, type Look, type RefTags,
} from '@/lib/bible';
import { classifyFile, type FileLike, type SkippedFile } from '@/lib/import/importKinds';

// ── Drop sorting (CB-04: pictures and audio sorted automatically, rejected files named) ──

export interface SortedDrop<F extends FileLike> {
  pictures: F[];
  audio: F[];
  rejected: SkippedFile[];
}

/** Split a drop: pictures → references, audio → voice samples, everything else named with a reason. */
export function sortBibleDrop<F extends FileLike>(files: readonly F[]): SortedDrop<F> {
  const out: SortedDrop<F> = { pictures: [], audio: [], rejected: [] };
  for (const f of files) {
    const c = classifyFile(f);
    if ('skip' in c) out.rejected.push({ name: f.name, reason: c.skip });
    else if (c.kind === 'picture') out.pictures.push(f);
    else if (c.kind === 'audio') out.audio.push(f);
    else out.rejected.push({ name: f.name, reason: `${c.kind === '3d' ? '3D model' : c.kind} — a character takes pictures and voice samples` });
  }
  return out;
}

/** Toast text naming every file that was not added: "notes.txt (document — …) · c.wav (over the 5-sample limit)". */
export function rejectedText(rejected: readonly SkippedFile[]): string {
  return rejected.map((r) => `${r.name} (${r.reason})`).join(' · ');
}

/** History label of one drop: "Added 3 pictures and 2 voice samples to Mara". */
export function dropLabel(name: string, pictures: number, voices: number): string {
  const parts = [
    pictures ? `${pictures} picture${pictures === 1 ? '' : 's'}` : '',
    voices ? `${voices} voice sample${voices === 1 ? '' : 's'}` : '',
  ].filter(Boolean);
  return `Added ${parts.join(' and ')} to ${name}`;
}

// ── Typed lists ──

/**
 * Tolerant reader: "20, 45, 70" → [20, 45, 70] (sorted, unique, clamped 0-110, at most 8), non-numbers ignored.
 * The panel uses the strict `parseAgesText` (lib/bible) so a typo is refused instead of wiping the stages (BRK-02).
 */
export function parseAges(text: string): number[] {
  const L = BIBLE_LIMITS.ageYears;
  const years = (text.match(/\d+(?:\.\d+)?/g) ?? []).map((s) => Math.round(Number(s))).filter((n) => Number.isFinite(n))
    .map((n) => Math.min(L.max, Math.max(L.min, n)));
  return [...new Set(years)].sort((a, b) => a - b).slice(0, BIBLE_LIMITS.ageStages.max);
}

/** Identity lock typed one per line (or separated by ";") → trimmed items, at most 12. */
export function parseLock(text: string): string[] {
  return text.split(/\n|;/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, BIBLE_LIMITS.identityLock.max);
}

/** Typed height → cm through the ONE shared parser (lib/bible/lineup.ts parseHeightText); undefined when refused. */
export function parseHeight(text: string): number | undefined {
  const r = parseHeightText(text);
  return 'cm' in r ? r.cm : undefined;
}

/** Height chip text: "172 cm · 5′8″" ('' when unset). */
export function heightChip(cm: number | undefined): string {
  return typeof cm === 'number' ? `${Math.round(cm)} cm · ${cmToFtIn(cm).text}` : '';
}

// ── Card face ──

export interface CardFacts {
  name: string;
  hero?: BibleRef;
  heroIsApproved: boolean;
  height: string;
  refs: number;
  voices: number;
  looks: number;
  ages: number;
  stale: number;
}

/** What the card face shows. The picture is the approved hero master, else the first reference (not approved). */
export function cardFacts(bible: CharacterBible): CardFacts {
  const hero = bible.heroRefId ? bible.refs.find((r) => r.id === bible.heroRefId) : undefined;
  return {
    name: bible.name.trim(),
    hero: hero ?? bible.refs[0],
    heroIsApproved: !!hero,
    height: heightChip(heightCmOf(bible)),
    refs: bible.refs.length,
    voices: bible.voice.samples.length,
    looks: bible.looks.length,
    ages: bible.ageStages.length,
    stale: staleRefIds(bible).length,
  };
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ── Edits (pure; same bible back when nothing changes) ──

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Set (or clear with undefined) one optional scalar field. */
export function setField<K extends 'name' | 'gender' | 'eyes' | 'hair' | 'appearance' | 'build' | 'heightCm' | 'headsTall' | 'ageYears' | 'skinTone'>(
  bible: CharacterBible, key: K, value: CharacterBible[K] | undefined,
): CharacterBible {
  let v = value;
  if (typeof v === 'string') v = (v.replace(/\s+/g, ' ').trim() || undefined) as CharacterBible[K] | undefined;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) v = undefined;
    // F6: a person's height stays 40-250 cm; other kinds take any size (a mouse, a ship).
    else if (key === 'heightCm') { const r = isPersonKind(bible) ? BIBLE_LIMITS.heightCm : BIBLE_LIMITS.sizeCm; v = clamp(Math.round(v), r.min, r.max) as CharacterBible[K]; }
    else if (key === 'headsTall') v = clamp(Math.round(v * 2) / 2, BIBLE_LIMITS.headsTall.min, BIBLE_LIMITS.headsTall.max) as CharacterBible[K];
    else if (key === 'ageYears') v = clamp(Math.round(v), BIBLE_LIMITS.ageYears.min, BIBLE_LIMITS.ageYears.max) as CharacterBible[K];
    else if (key === 'skinTone') v = clamp(Math.round(v), BIBLE_LIMITS.monk.min, BIBLE_LIMITS.monk.max) as CharacterBible[K];
  }
  if (key === 'name') {
    const name = ((v as string | undefined) ?? '').slice(0, BIBLE_LIMITS.name);
    return name === bible.name ? bible : { ...bible, name };
  }
  if (bible[key] === v) return bible;
  const next = { ...bible };
  if (v === undefined) delete next[key]; else next[key] = v as CharacterBible[K];
  return next;
}

export function setLock(bible: CharacterBible, items: string[]): CharacterBible {
  return items.length === bible.identityLock.length && items.every((x, i) => x === bible.identityLock[i]) ? bible : { ...bible, identityLock: items };
}

/** Age stages = these years; deltas/heights of years that stay are kept. */
export function setAgeYears(bible: CharacterBible, years: number[], newId: (p: string) => string = newBibleId): CharacterBible {
  const same = years.length === bible.ageStages.length && years.every((y, i) => bible.ageStages[i]?.years === y);
  if (same) return bible;
  const ageStages: AgeStage[] = years.map((y) => bible.ageStages.find((s) => s.years === y) ?? { id: newId('age'), years: y });
  return { ...bible, ageStages };
}

export function setAgeDelta(bible: CharacterBible, id: string, delta: string): CharacterBible {
  const d = delta.replace(/\s+/g, ' ').trim() || undefined;
  const st = bible.ageStages.find((s) => s.id === id);
  if (!st || st.delta === d) return bible;
  return { ...bible, ageStages: bible.ageStages.map((s) => (s.id === id ? (d ? { ...s, delta: d } : (({ delta: _x, ...rest }) => rest)(s)) : s)) };
}

/** Next free look name: "Look A", "Look B"… */
export function nextLookName(bible: CharacterBible): string {
  for (let i = 0; i < 26; i += 1) {
    const n = `Look ${String.fromCharCode(65 + i)}`;
    if (!bible.looks.some((l) => l.name === n)) return n;
  }
  return `Look ${bible.looks.length + 1}`;
}

export function addLook(bible: CharacterBible, name?: string, newId: (p: string) => string = newBibleId): { bible: CharacterBible; look: Look } {
  const look: Look = { id: newId('look'), name: name?.trim() || nextLookName(bible) };
  return { bible: { ...bible, looks: [...bible.looks, look] }, look };
}

export function updateLook(bible: CharacterBible, id: string, patch: Partial<Omit<Look, 'id'>>): CharacterBible {
  const look = bible.looks.find((l) => l.id === id);
  if (!look) return bible;
  const next: Look = { ...look };
  let changed = false;
  for (const [k, raw] of Object.entries(patch) as [keyof Look, unknown][]) {
    let v = raw;
    if (typeof v === 'string') v = v.replace(/\s+/g, ' ').trim() || undefined;
    if (k === 'name' && !v) continue; // a look always has a name
    if (k === 'dirt' && typeof v === 'number') v = clamp(Math.round(v), 0, 3) || undefined;
    if (next[k] === v) continue;
    changed = true;
    if (v === undefined) delete next[k]; else (next as unknown as Record<string, unknown>)[k] = v;
  }
  return changed ? { ...bible, looks: bible.looks.map((l) => (l.id === id ? next : l)) } : bible;
}

/** Remove a look; refs tagged with it lose the tag, the active look moves on. */
export function removeLook(bible: CharacterBible, id: string): CharacterBible {
  if (!bible.looks.some((l) => l.id === id)) return bible;
  const next: CharacterBible = {
    ...bible,
    looks: bible.looks.filter((l) => l.id !== id),
    refs: bible.refs.map((r) => (r.tags.look === id ? { ...r, tags: (({ look: _l, ...t }) => t)(r.tags) } : r)),
  };
  if (next.activeLookId === id) delete next.activeLookId;
  return next;
}

export function setActiveLook(bible: CharacterBible, id: string): CharacterBible {
  return bible.activeLookId === id || !bible.looks.some((l) => l.id === id) ? bible : { ...bible, activeLookId: id };
}

export type TagKey = keyof RefTags;

/** Set or clear (empty / undefined) one tag of one reference. */
export function tagRef(bible: CharacterBible, refId: string, key: TagKey, value: string | number | undefined): CharacterBible {
  const ref = bible.refs.find((r) => r.id === refId);
  if (!ref) return bible;
  const v = value === '' || value === undefined || (typeof value === 'number' && !Number.isFinite(value)) ? undefined : value;
  if (ref.tags[key] === v) return bible;
  const tags: RefTags = { ...ref.tags };
  if (v === undefined) delete tags[key]; else (tags as Record<string, unknown>)[key] = key === 'age' ? Number(v) : v;
  return { ...bible, refs: bible.refs.map((r) => (r.id === refId ? { ...r, tags } : r)) };
}

/**
 * Remove a reference (the hero master too: the bible then has none until another is approved). A wired one stays
 * removed while its wire stays (STW-02, lib/bible/edit.ts removeBibleItem).
 */
export const removeRef = (bible: CharacterBible, refId: string): CharacterBible => removeBibleItem(bible, 'ref', refId);
export const removeVoice = (bible: CharacterBible, sampleId: string): CharacterBible => removeBibleItem(bible, 'voice', sampleId);

/** Consent record: subject + scope; `recordedAt` stamped when it is first given a scope. Empty → removed. */
export function setConsent(bible: CharacterBible, patch: { subject?: string; scope?: ('likeness' | 'voice')[]; expires?: string }, now = Date.now()): CharacterBible {
  const cur = bible.consent ?? { scope: [] };
  const next = { ...cur, ...patch };
  if (patch.subject !== undefined) next.subject = patch.subject.trim() || undefined;
  if (patch.expires !== undefined) next.expires = patch.expires || undefined;
  for (const k of ['subject', 'expires'] as const) if (next[k] === undefined) delete next[k];
  if (!next.subject && !next.scope.length && !next.expires && !next.file) {
    if (!bible.consent) return bible;
    const out = { ...bible };
    delete out.consent;
    return out;
  }
  if (next.scope.length && !next.recordedAt) next.recordedAt = now;
  const same = JSON.stringify(next) === JSON.stringify(cur);
  return same ? bible : { ...bible, consent: next };
}

/** Short tag line under a reference thumbnail (empty → "untagged"). */
export function refTagLine(bible: CharacterBible, ref: BibleRef): string {
  const t = ref.tags;
  const look = t.look ? bible.looks.find((l) => l.id === t.look)?.name : undefined;
  return [t.view, t.expression, look, t.light, t.age !== undefined ? `age ${t.age}` : undefined].filter(Boolean).join(' · ') || 'untagged';
}

export { formatHeight };
