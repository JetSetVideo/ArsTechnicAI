/**
 * R12 fix A5: the canvas says what is selected (polite live region), so a keyboard / screen-reader user knows what
 * the inspector shows and what "Run selection" will run.
 */

export interface AnnouncedCard { title: string; typeTitle: string }

/**
 * The sentence for the current selection. `selected` = the card the inspector shows; `pickedCount` = cards picked
 * with Shift / marquee. Empty string = nothing to say (no selection).
 */
export function selectionMessage(selected: AnnouncedCard | null, pickedCount: number): string {
  if (pickedCount > 1) return `${pickedCount} cards picked`;
  if (selected) {
    const kind = selected.title === selected.typeTitle ? `${selected.typeTitle} card` : `${selected.typeTitle} card ${selected.title}`;
    return `Selected ${kind}`;
  }
  if (pickedCount === 1) return '1 card picked';
  return '';
}

/** Accessible name of a card wrapper: "<title> · <type> card". */
export function cardGroupLabel(card: AnnouncedCard): string {
  return card.title === card.typeTitle ? `${card.typeTitle} card` : `${card.title} · ${card.typeTitle} card`;
}
