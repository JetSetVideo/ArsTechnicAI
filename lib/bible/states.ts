// R15.2 lane MODEL — CH-11 states over time. `ageStages` stays the STORED field for age states (no rewrite on load);
// `statesOf(bible)` = age stages (as states named "At N") + named `states`, ordered. Every NEW reader uses statesOf;
// the old ageStages readers keep working untouched. Pure.
import type { BibleRequest, BibleState, CharacterBible, Look } from './model';

/** A state as read by statesOf: `source` tells an age stage (stored in ageStages) from a named state. */
export interface ReadState extends BibleState { source: 'age' | 'named' }

/** "At 45" for an age stage. */
export const ageStateName = (years: number) => `At ${years}`;

/**
 * Age stages first (by years, `order` = their rank), then named states by `order` (stable). Ids are the stored ids
 * (age stage ids stay valid request ids).
 */
export function statesOf(bible: Pick<CharacterBible, 'ageStages' | 'states'>): ReadState[] {
  const ages = [...(bible.ageStages ?? [])].sort((a, b) => a.years - b.years)
    .map((s, i): ReadState => ({
      id: s.id, name: ageStateName(s.years), order: i, years: s.years, source: 'age',
      ...(s.delta ? { delta: s.delta } : {}), ...(typeof s.heightCm === 'number' ? { heightCm: s.heightCm } : {}),
    }));
  const named = (bible.states ?? []).map((s, i) => ({ s, i }))
    .sort((a, b) => (a.s.order - b.s.order) || (a.i - b.i))
    .map(({ s }): ReadState => ({ ...s, source: 'named' }));
  return [...ages, ...named];
}

/** One state by id (age stage or named). */
export function stateOf(bible: Pick<CharacterBible, 'ageStages' | 'states'>, id: string | undefined): ReadState | undefined {
  return id ? statesOf(bible).find((s) => s.id === id) : undefined;
}

/** The look worn in a state: the state's `lookId`, else the first look whose `stateId` is this state. */
export function lookOfState(bible: Pick<CharacterBible, 'looks' | 'ageStages' | 'states'>, stateId: string | undefined): Look | undefined {
  const st = stateOf(bible, stateId);
  if (!st) return undefined;
  return (st.lookId ? bible.looks.find((l) => l.id === st.lookId) : undefined)
    ?? bible.looks.find((l) => l.stateId === st.id);
}

/**
 * A request with `state` resolved (same object back when there is no state): an AGE state becomes `age` (today's
 * age-stage path, unless the request already asks an age); a state's look becomes `look` when none is asked.
 * The named-state sentence itself is compile's job (`namedStateOf`).
 */
export function resolveStateRequest(bible: Pick<CharacterBible, 'looks' | 'ageStages' | 'states'>, req: BibleRequest): BibleRequest {
  if (!req.state) return req;
  const st = stateOf(bible, req.state);
  if (!st) return req;
  const out: BibleRequest = { ...req };
  if (st.source === 'age' && typeof out.age !== 'number' && typeof st.years === 'number') out.age = st.years;
  if (!out.look) { const look = lookOfState(bible, st.id); if (look) out.look = look.id; }
  return out;
}

/** The NAMED state a request shows (age states are handled as `age`). */
export function namedStateOf(bible: Pick<CharacterBible, 'ageStages' | 'states'>, req: BibleRequest): ReadState | undefined {
  const st = stateOf(bible, req.state);
  return st?.source === 'named' ? st : undefined;
}
