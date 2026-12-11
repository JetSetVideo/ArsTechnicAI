import { create } from 'zustand';

/**
 * R12 fix A5/A1: one polite live region for the canvas (selection changes, wires made by keyboard, cards added).
 * WorkshopFlow renders it; anything on the canvas calls `announce(text)`.
 */
interface AnnouncerState {
  message: string;
  /** Bumped on every call so the same sentence twice is read twice. */
  serial: number;
  announce: (message: string) => void;
}

export const useCanvasAnnouncer = create<AnnouncerState>((set) => ({
  message: '',
  serial: 0,
  announce: (message) => set((state) => ({ message, serial: state.serial + 1 })),
}));

export const announce = (message: string): void => useCanvasAnnouncer.getState().announce(message);

/**
 * Move focus to a card after it appears (Add node, link wheel pick): its title field, else its text, else its
 * first focusable port, else the card itself. `preventScroll`: the canvas never scrolls, the view reveals the card.
 */
export function focusCard(root: HTMLElement | null, id: string): void {
  // setTimeout, not rAF: a hidden tab never fires rAF and focus must still land.
  window.setTimeout(() => {
    const card = root?.querySelector<HTMLElement>(`[data-node][data-node-id="${CSS.escape(id)}"]`);
    if (!card) return;
    const target = card.querySelector<HTMLElement>('[data-node-title-input]')
      ?? card.querySelector<HTMLElement>('[role="textbox"]')
      ?? card.querySelector<HTMLElement>('[data-port][tabindex="0"]')
      ?? card;
    target.focus({ preventScroll: true });
  }, 60);
}

/** Return focus to the canvas region (after Delete wire, a closed chooser…) without scrolling it. */
export function focusCanvas(root: HTMLElement | null): void {
  root?.focus({ preventScroll: true });
}
