// Which cards you collapsed or opened yourself, by the key of their task. This is about how you look at the work, so it
// is kept in this browser like a setting, and is not part of the work or of undo.
const KEY = 'solmu:folds';

/** { taskKey: true when collapsed, false when open }. Cards that are not in it do as the setting says. */
export function loadFolds() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'boolean')) : {};
  } catch { return {}; }
}

export function saveFolds(folds) {
  try { localStorage.setItem(KEY, JSON.stringify(folds)); } catch { /* Forgotten after this visit. */ }
}
