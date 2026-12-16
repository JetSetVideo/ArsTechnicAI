// R13 lane WIRING (SPEC D10, power-user §6): canvas keys into a Film.
//   F      add the picked / selected cards (or the selected group) to the target Film — one undo step; with nothing
//          picked, the card that holds focus. Wholly picked groups go in as group links (DF6). The Film is revealed.
//   ⇧F     jump to the target Film: reveal it and focus its band (PU-J-5).
//   (X toggles the focused card's pick — PipelineNodeCard; ⌘A picks every card — useCanvasSelection.)
//   N, /   open Add node with its search focused.
// Bare keys only (no ⌘/Ctrl/Alt — browser shortcuts stay free), guarded like ⌘G: never in a text field, the
// layers list, a Film band or the Film editor, an open dialog or the link wheel.
import { useEffect } from 'react';
import { focusTargetFilmBand, publishFilmSelection, sendSelectionToFilm } from '../film/links/filmActions';
import { revealCards } from '../film/links/revealCards';
import { focusCanvas } from './canvasAnnouncer';
// The Import card's "▶ Make a film" chip registers itself (registerCardNote holds one note per type).
import '../film/links/MakeFilmChip';

interface SelectionLike {
  pickedOrSelected: readonly string[];
  selectedClusterId: string | null;
}

/** Where a bare-letter shortcut must not fire (typing, layer list, film band/editor, dialogs, wheel). */
const KEY_OWNERS = '[data-layer-tree], [data-film-band], [data-film-editor], [role="dialog"], [data-wheel]';

interface KeyLike {
  key: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  repeat: boolean;
  defaultPrevented: boolean;
  target: EventTarget | null;
}

/** True when a bare-letter shortcut must not fire for this key event. */
export function shortcutBlocked(event: KeyLike): boolean {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return true;
  const target = event.target as HTMLElement | null;
  if (!target || typeof target.closest !== 'function') return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return true;
  if (target.closest(KEY_OWNERS)) return true;
  // A modal (Drawing Studio, Save workflow…) is open while focus fell to <body>.
  return typeof document !== 'undefined' && !!document.querySelector('[role="dialog"][aria-modal="true"]');
}

/** Which film shortcut a key is (null = not ours). `/` may need Shift on some layouts; N and F must not; ⇧F jumps. */
export function filmShortcut(key: string, shiftKey: boolean): 'film' | 'film-band' | 'add-node' | null {
  if (key === '/') return 'add-node';
  const k = key.toLowerCase();
  if (shiftKey) return k === 'f' ? 'film-band' : null;
  if (k === 'f') return 'film';
  if (k === 'n') return 'add-node';
  return null;
}

/** Open the toolbar's Add node menu (its search box takes focus on open). */
function openAddNode(): boolean {
  const toggle = document.querySelector<HTMLButtonElement>('[data-add-node-toggle]');
  if (!toggle) return false;
  if (toggle.getAttribute('aria-expanded') === 'true') {
    document.querySelector<HTMLInputElement>('input[aria-label="Find a group or a node"]')?.focus();
    return true;
  }
  toggle.click();
  return true;
}

export function useFilmShortcuts({ sel }: { sel: SelectionLike; wire: unknown }): void {
  publishFilmSelection({ ids: sel.pickedOrSelected, groupId: sel.selectedClusterId });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const action = filmShortcut(event.key, event.shiftKey);
      if (!action || shortcutBlocked(event)) return;
      if (action === 'add-node') {
        if (openAddNode()) event.preventDefault();
        return;
      }
      event.preventDefault();
      if (action === 'film-band') {
        focusTargetFilmBand();
        return;
      }
      const focused = (event.target as HTMLElement | null)?.closest?.('[data-node][data-node-id]')?.getAttribute('data-node-id') ?? null;
      const filmId = sendSelectionToFilm(focused);
      if (!filmId) return;
      revealCards([filmId]);
      // PU-J-7c: never leave the next key on <body>.
      if (document.activeElement === document.body) focusCanvas(document.querySelector<HTMLElement>('[aria-roledescription="canvas"]'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
