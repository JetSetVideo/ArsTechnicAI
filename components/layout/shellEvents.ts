// R17 integrate (FACE P2 / PANEL PP2): window events the AppShell listens to, so a card or a panel can open Settings on a
// given tab or reveal the Explorer without faking the ⌘, shortcut or clicking the Explorer rail by its title.
// Client-only; no store import (AppShell owns the layout + Settings state).

export const OPEN_SETTINGS_EVENT = 'ars:open-settings';
export const OPEN_EXPLORER_EVENT = 'ars:open-explorer';

/** Settings tab ids (SettingsModal) a caller may ask for. */
export type ShellSettingsTab = 'account' | 'models' | 'appearance' | 'security' | 'publishing' | 'admin' | 'shortcuts' | 'search' | 'data' | 'storage' | 'usage' | 'about';

export const SETTINGS_TABS: readonly ShellSettingsTab[] = ['account', 'models', 'appearance', 'security', 'publishing', 'admin', 'shortcuts', 'search', 'data', 'storage', 'usage', 'about'];

/** R17 FIX M10 (BRK-08): only real tab ids open a tab — anything else (a typo, markup) opens the default tab. */
export function isSettingsTab(v: unknown): v is ShellSettingsTab {
  return typeof v === 'string' && (SETTINGS_TABS as readonly string[]).includes(v);
}

/** A field Settings scrolls to and focuses when it opens ("Check the key" → the API key field). */
export type ShellSettingsFocus = 'key';

/**
 * What an `ars:open-settings` event asks for, checked: an unknown tab → no tab (Settings opens on its default);
 * AI Models opens ON the key field unless the caller says otherwise (every caller that sends someone there is
 * "check / add your key"). Pure.
 */
export function settingsRequest(detail: unknown): { tab?: ShellSettingsTab; focus?: ShellSettingsFocus } {
  const d = (detail && typeof detail === 'object' ? detail : {}) as { tab?: unknown; focus?: unknown };
  const tab = isSettingsTab(d.tab) ? d.tab : undefined;
  const focus = d.focus === 'key' ? 'key' : d.focus === undefined && tab === 'models' ? 'key' : undefined;
  return { ...(tab ? { tab } : {}), ...(focus ? { focus } : {}) };
}

/** Open Settings, on `tab` when given (the Google key lives under AI Models = 'models'; it opens on the key field). */
export function openSettings(tab?: ShellSettingsTab, opts: { focus?: ShellSettingsFocus | 'none' } = {}): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT, { detail: { ...(tab ? { tab } : {}), ...(opts.focus ? { focus: opts.focus } : {}) } }));
}

/** Show the left Explorer (no-op when it is already open). */
export function openExplorer(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_EXPLORER_EVENT));
}
