// R14 lane CORE — hero-master freshness (SPEC §4, CB-08). Every board picture records the hero key it was made
// from (`BibleRef.heroKey`, board versions `meta.heroKey`); approving another hero master changes the key, so boards
// 2-9 show as stale until re-run. Pure.
import { heroOf, type BibleRef, type CharacterBible } from './model';

/** Current hero key ('' when no hero master is approved). */
export function heroKeyOf(bible: CharacterBible): string {
  const hero = heroOf(bible);
  return hero ? `${hero.id}|${hero.url}` : '';
}

/** A ref is stale when it was made from another hero master (refs without a heroKey — imports — never are). */
export function isRefStale(bible: CharacterBible, ref: BibleRef): boolean {
  if (ref.id === bible.heroRefId || ref.heroKey === undefined) return false;
  return ref.heroKey !== heroKeyOf(bible);
}

export const staleRefIds = (bible: CharacterBible) => bible.refs.filter((r) => isRefStale(bible, r)).map((r) => r.id);

/** A board version (`meta.heroKey`) is stale when the bible's hero changed since. Undefined key = never stale. */
export function isBoardStale(bible: CharacterBible, meta: Record<string, unknown> | undefined): boolean {
  const k = meta?.heroKey;
  return typeof k === 'string' && k !== heroKeyOf(bible);
}

/** Pure: make `refId` the hero master (approved). Same bible back when it already is / the ref is unknown. */
export function approveHero(bible: CharacterBible, refId: string): CharacterBible {
  const ref = bible.refs.find((r) => r.id === refId);
  if (!ref || (bible.heroRefId === refId && ref.approved)) return bible;
  return { ...bible, heroRefId: refId, refs: bible.refs.map((r) => (r.id === refId ? { ...r, approved: true } : r)) };
}
