// Everything that a team can share goes through here: projects, their boards, departments and templates. Without a
// connection it is kept in this browser. With one it is teamStore() in team/store.js. See guide/sharing.md.
//
// What is only about you or this device does not belong here: settings, collapsed cards, your name and backups.

/** Keeps it in this browser. Another store needs the same five functions. */
const browser = {
  /** Gets everything ready, so that read() can answer right away. */
  open: async () => {},
  /** The text at a key, or null. Throws when storage is unavailable. */
  read: (key) => localStorage.getItem(key),
  /** Throws when it can't be kept. */
  write: (key, text) => localStorage.setItem(key, text),
  remove: (key) => localStorage.removeItem(key),
  /** Calls back with the key when something was changed elsewhere, such as in another tab. Returns how to stop. */
  listen: (callback) => {
    const heard = (e) => { if (e.key) callback(e.key, e.newValue); };
    window.addEventListener('storage', heard);
    return () => window.removeEventListener('storage', heard);
  },
};

let store = browser;
/** Call this once, before anything is shown. */
export const openShared = (other = browser) => { store = other; return store.open(); };

export const readShared = (key) => store.read(key);
export const writeShared = (key, text) => store.write(key, text);
export const removeShared = (key) => store.remove(key);
export const listenShared = (callback) => store.listen(callback);
/** Whether a team shares this, instead of it being only in this browser. */
export const isTeam = () => store !== browser;
/** Someone who can only view what a team shares can't change anything. */
export const canChange = () => store.canChange !== false;
/** Does something with what is kept in this browser, while a team is open. It can't wait for anything. */
export function inBrowser(fn) {
  const was = store;
  store = browser;
  try { return fn(); } finally { store = was; }
}
