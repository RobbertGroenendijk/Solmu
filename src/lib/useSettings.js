import { useState } from 'react';
import { defaults, loadSettings, saveSetting } from './settings.js';

/** The settings of this browser, for any app: [settings, set(id, value)]. */
export function useSettings() {
  const [settings, setSettings] = useState(loadSettings);
  const set = (id, value) => { saveSetting(id, value); setSettings((s) => ({ ...s, [id]: value })); };
  return [settings, set];
}
/** Puts settings back to how they were at first: all of them, or only these. */
export const resetSettings = (set, ids = null) => Object.entries(defaults()).forEach(([id, value]) => { if (!ids || ids.includes(id)) set(id, value); });
