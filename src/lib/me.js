// Who you are, for comments and history. Kept in this browser, unless you are signed in: then it is your account. The id
// stays the same when you change your name.
import { newId } from './graph.js';

const KEY = 'solmu:me';
let known = null;
let account = null;
let onRename = () => {};
/** Uses an account, or null for the name in this browser. Changing your name goes to `rename` then. */
export const useAccount = (next, rename = () => {}) => { account = next && { id: next.id, name: next.name }; onRename = rename; };

/** { id, name } */
export function me() {
  if (account) return account;
  if (known) return known;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (/^[\w-]+$/.test(raw?.id ?? '')) known = { id: raw.id, name: typeof raw.name === 'string' ? raw.name : '' };
  } catch { /* Not here before, or storage is unavailable. */ }
  if (!known) { known = { id: `u-${newId()}`, name: '' }; keep(); }
  return known;
}
function keep() {
  try { localStorage.setItem(KEY, JSON.stringify(known)); } catch { /* Forgotten after this visit. */ }
}
export function setMyName(name) {
  if (account) { account = { ...account, name }; onRename(name); return; }
  known = { ...me(), name };
  keep();
}
