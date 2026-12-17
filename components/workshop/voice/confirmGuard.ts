// R14 FIX (lane VOICE, BRK-09) — two-press spend confirms must not be passed by a double-click.
// The press that SHOWS the price arms the confirm; the spending press only counts when it is a separate, deliberate
// press: not the 2nd+ click of a multi-click (`MouseEvent.detail > 1`) and not within CONFIRM_ARM_MS of arming.
// Keyboard presses have detail 0 and only need the delay.

export const CONFIRM_ARM_MS = 500;

/** True when a press on an armed confirm may spend. */
export function deliberateConfirm(detail: number, armedAt: number, now = Date.now()): boolean {
  return detail <= 1 && now - armedAt >= CONFIRM_ARM_MS;
}
