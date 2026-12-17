// R15 lane CAST (CH-6) — pure part of the Explorer "Characters" list: one row per Character card on the canvas,
// avatar = hero master (else the first reference), rename rules. No React, no store (tests import it directly).
import type { PipelineNode } from '@/types/pipeline';
import { BIBLE_NODE_TYPE, bibleOf, heroOf } from '@/lib/bible';

export interface CharacterRow { id: string; name: string; avatar?: string; refs: number }

export const NAME_MAX = 60;
/** Shown when a card has no name yet (old projects). The SAME words as the card face. */
export const UNNAMED = 'Unnamed character';

/** Rows in canvas order (the order the cards were added). */
export function characterRows(nodes: readonly PipelineNode[]): CharacterRow[] {
  return nodes.filter((n) => n.type === BIBLE_NODE_TYPE).map((n) => {
    const bible = bibleOf(n);
    const avatar = (heroOf(bible) ?? bible.refs[0])?.url;
    return { id: n.id, name: bible.name.trim(), ...(avatar ? { avatar } : {}), refs: bible.refs.length };
  });
}

/** R15 FIX BRK-06: invisible characters (zero-width space/joiners, word joiner, BOM, soft hyphen) never make a name
 *  different — "Mara" + U+200B is "Mara". */
const INVISIBLE = /[\u00ad\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
/** Stored names lose only the characters that never mean anything (ZWNJ / ZWJ stay: Persian and Indic names use them). */
const NO_MEANING = /[\u00ad\u180e\u200b\u2060\ufeff]/g;
const key = (s: string) => s.normalize('NFC').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim().toLocaleLowerCase();

/** Typed text → the name to store ('' when nothing usable). */
export const cleanName = (typed: string) => typed.normalize('NFC').replace(NO_MEANING, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

/**
 * Why a rename is refused, in plain words, or null when it is fine. `others` = names of the OTHER Characters.
 * An unchanged or empty name is not a problem: the field just closes without an edit.
 * ONE rule for every place a Character is renamed (Explorer list, inspector Name field).
 */
export function renameProblem(typed: string, others: readonly string[]): string | null {
  const name = cleanName(typed);
  if (!name) return null;
  if (others.some((o) => key(o) === key(name))) return `Another character is already called ${name}.`;
  return null;
}

/** Names of the Characters other than `selfId` (for renameProblem). */
export function otherCharacterNames(nodes: readonly PipelineNode[], selfId: string): string[] {
  return characterRows(nodes).filter((r) => r.id !== selfId && r.name).map((r) => r.name);
}

/** History label of a rename (SPEC D9). */
export const renameLabel = (name: string) => `Renamed character to ${name}`;
