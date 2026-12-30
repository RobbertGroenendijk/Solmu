// Who you are, for comments and history. Kept in this browser, until there are accounts to take its place. The id stays
// the same when you change your name.
import { newId } from './graph.js';

const KEY = 'solmu:me';
let known = null;

/** { id, name } */
export function me() {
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
  known = { ...me(), name };
  keep();
}
