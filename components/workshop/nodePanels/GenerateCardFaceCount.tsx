// R17 FIX FACE (M8 / ADV-11) — "How many" is a stepper ( − 1 + ), never a slider: one click on the old range input set
// 4 pictures where the user aimed for 3, and the next Run paid for 4 with no confirm (under the $1 limit). A stepper
// moves by exactly one per click, says the number in words, and can't jump. The face word "1 picture" opens it in the
// panel (`[data-gen-param="variantCount"]` — the face's field request focuses its first button).
//
// R17 fix-integrate: ONE stepper — the panel's CountStepper (typed entry, "each" unit, text mode) is the mounted one and
// uses `stepCount` below; the face's duplicate HowManyStepper component was retired so the two never drift apart.

/** Pure: the next count after a − / + press, clamped to [min, max] (whole numbers). */
export function stepCount(value: number, delta: -1 | 1, min = 1, max = 6): number {
  const v = Number.isFinite(value) ? Math.round(value) : min;
  return Math.max(min, Math.min(max, v + delta));
}

/** "1 picture" / "4 pictures". */
export const countWords = (n: number): string => `${n} ${n === 1 ? 'picture' : 'pictures'}`;

