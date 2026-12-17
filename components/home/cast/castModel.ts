// R14 lane STUDIO-BRIDGE — Cast dialog (CB-11), pure part: N rows typed once → N Character Bibles + ONE Generate
// whose `characters` input takes the whole cast (+ a brief Prompt). Every fact is typed once, in the dialog.
import { BIBLE_LIMITS, BIBLE_NODE_TYPE, emptyBible, formatHeight, parseHeightText, type CharacterBible } from '@/lib/bible';
import type { Blueprint, BlueprintConnection, BlueprintNode } from '@/types/blueprint';
import { nextCharacterName } from '@/lib/bible/names';

export interface CastRow { id: string; name: string; heightCm: string; age: string; wardrobe: string }

export const CAST_MAX = 8;

export const newCastRow = (i: number): CastRow => ({ id: `cast-row-${i + 1}`, name: '', heightCm: '', age: '', wardrobe: '' });

/**
 * R15 CH-6 (D9): one name per row — the typed one, else a generated first name (lib/bible/names.ts) distinct from
 * every typed name, every earlier suggestion and `existing` (e.g. the Characters already on the canvas). Rows keep
 * the same suggestion while other rows are typed only when they do not collide. Use as the name field placeholder.
 */
export function castNameSuggestions(rows: CastRow[], seed = 0, existing: readonly string[] = []): string[] {
  const taken = [...existing, ...rows.map((r) => r.name.trim()).filter(Boolean)];
  return rows.map((r, i) => {
    if (r.name.trim()) return r.name.trim();
    const name = nextCharacterName(taken, seed + i * 7919);
    taken.push(name);
    return name;
  });
}

/** Rows with something typed but no name get their suggestion (so "Create" never makes an unnamed Character). */
export function withSuggestedNames(rows: CastRow[], seed = 0, existing: readonly string[] = []): CastRow[] {
  const names = castNameSuggestions(rows, seed, existing);
  return rows.map((r, i) => (isBlankRow(r) || r.name.trim() ? r : { ...r, name: names[i] }));
}

/** Height text → cm ("172", "172 cm", "5'8\"", "5′8″"), or null when blank / out of range. */
export function parseHeightCm(text: string): number | null {
  // R14 FIX (STW-04): the same parser as the bible panel, so both read a typed height the same way.
  const r = parseHeightText(text);
  return 'cm' in r ? Math.round(r.cm) : null;
}

/** Row problems in plain words ("Row 2: height 300 is not between 40 and 250 cm"). Blank rows are skipped. */
export function castProblems(rows: CastRow[]): string[] {
  const out: string[] = [];
  const { min, max } = BIBLE_LIMITS.heightCm;
  const names = new Set<string>();
  rows.forEach((r, i) => {
    if (isBlankRow(r)) return;
    const name = r.name.trim();
    if (!name) out.push(`Row ${i + 1}: name is empty`);
    else if (names.has(name.toLowerCase())) out.push(`Row ${i + 1}: ${name} is already in the cast`);
    names.add(name.toLowerCase());
    if (r.heightCm.trim() && parseHeightCm(r.heightCm) === null) out.push(`Row ${i + 1}: height ${r.heightCm.trim()} is not between ${min} and ${max} cm`);
    const age = r.age.trim();
    if (age && !(Number(age) >= BIBLE_LIMITS.ageYears.min && Number(age) <= BIBLE_LIMITS.ageYears.max)) out.push(`Row ${i + 1}: age ${age} is not a number of years`);
  });
  return out;
}

export const isBlankRow = (r: CastRow) => !r.name.trim() && !r.heightCm.trim() && !r.age.trim() && !r.wardrobe.trim();

/** One row → its bible (only typed fields are set). */
export function castRowBible(row: CastRow): CharacterBible {
  const bible = emptyBible();
  bible.name = row.name.trim().slice(0, 60);
  const cm = parseHeightCm(row.heightCm);
  if (cm !== null) bible.heightCm = cm;
  const age = Number(row.age.trim());
  if (row.age.trim() && Number.isFinite(age)) bible.ageYears = Math.round(age);
  if (row.wardrobe.trim()) {
    bible.looks = [{ id: 'look-a', name: 'Natural', wardrobe: row.wardrobe.trim() }];
    bible.activeLookId = 'look-a';
  }
  return bible;
}

/** Lineup preview members of the typed rows (named rows with a height). */
export function castLineupMembers(rows: CastRow[]): { id: string; name: string; heightCm: number }[] {
  return rows.flatMap((r) => {
    const cm = parseHeightCm(r.heightCm);
    return r.name.trim() && cm !== null ? [{ id: r.id, name: r.name.trim(), heightCm: cm }] : [];
  });
}

/** "Mara Voss · 172 cm (5′8″) · 20 years" — the row summary used by the dialog and the toast. */
export function castRowSummary(row: CastRow): string {
  const cm = parseHeightCm(row.heightCm);
  return [row.name.trim(), cm !== null ? formatHeight(cm) : '', row.age.trim() ? `${row.age.trim()} years` : ''].filter(Boolean).join(' · ');
}

/**
 * The cast as a one-off blueprint (`bp-cast-…`, removed after insert by useProjectLifecycle): one Character per
 * row (`params.bible`), a scene brief Prompt and ONE Generate with every Character wired into `characters`.
 */
export function castToBlueprint(rows: CastRow[], opts: { title?: string; now?: number } = {}): Blueprint {
  const now = opts.now ?? Date.now();
  const cast = rows.filter((r) => !isBlankRow(r) && r.name.trim()).slice(0, CAST_MAX);
  const nodes: BlueprintNode[] = [];
  const connections: BlueprintConnection[] = [];
  cast.forEach((row, i) => {
    const bible = castRowBible(row);
    const id = `cast-character-${i + 1}`;
    nodes.push({ id, moduleId: BIBLE_NODE_TYPE, x: 40, y: 80 + i * 300, title: bible.name, parameters: { name: bible.name, bible } });
  });
  const names = cast.map((r) => r.name.trim());
  nodes.push({
    id: 'cast-brief', moduleId: 'prompt', x: 420, y: 80, title: 'Scene brief',
    parameters: { text: `${names.join(', ')} together in one scene.` },
  });
  nodes.push({ id: 'cast-generate', moduleId: 'generate', x: 800, y: 80, title: `${names.join(', ')} · scene`, parameters: { mode: 'image' } });
  connections.push({ id: 'cast-e-brief', fromNodeId: 'cast-brief', fromPort: 'text', toNodeId: 'cast-generate', toPort: 'prompt' });
  nodes.forEach((n) => {
    if (n.moduleId !== BIBLE_NODE_TYPE) return;
    connections.push({ id: `cast-e-${n.id}`, fromNodeId: n.id, fromPort: 'character', toNodeId: 'cast-generate', toPort: 'characters' });
  });
  const title = opts.title?.trim() || `Cast — ${names.join(', ')}`;
  return {
    id: `bp-cast-${now}`, name: title, description: `Cast of ${cast.length} created in the Cast dialog.`, category: 'image',
    nodes, connections, parameters: [], version: '1.0.0', createdAt: now, updatedAt: now,
  };
}
