// R17 integrate (FACE P2 / PANEL PP2): window events the AppShell listens to, so a card or a panel can open Settings on a
// given tab or reveal the Explorer without faking the ⌘, shortcut or clicking the Explorer rail by its title.
// Client-only; no store import (AppShell owns the layout + Settings state).

export const OPEN_SETTINGS_EVENT = 'ars:open-settings';
export const OPEN_EXPLORER_EVENT = 'ars:open-explorer';

/** Settings tab ids (SettingsModal) a caller may ask for. */
export type ShellSettingsTab = 'account' | 'models' | 'appearance' | 'security' | 'publishing' | 'admin' | 'shortcuts' | 'search' | 'data' | 'storage' | 'usage' | 'about';

/** Open Settings, on `tab` when given (the Google key lives under AI Models = 'models'). */
export function openSettings(tab?: ShellSettingsTab): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT, { detail: tab ? { tab } : {} }));
}

/** Show the left Explorer (no-op when it is already open). */
export function openExplorer(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_EXPLORER_EVENT));
}
