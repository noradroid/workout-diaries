// Per-device preferences, kept in this browser. Missing or unreadable storage means the defaults.
export interface Settings { staleHints: boolean } // "Muscles to work on" in the diary
export const SETTINGS_KEY = "wd-settings";
const DEFAULTS: Settings = { staleHints: true };

export function readSettings(): Settings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") }; }
  catch { return DEFAULTS; }
}

export function writeSettings(s: Settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* blocked storage: applies until reload */ }
}
