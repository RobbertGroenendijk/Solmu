// Going from one database to another, or back to only this browser. The page loads again, so nothing of the last one is left.
import { choose, currentChoice } from './index.js';
import { isSameChoice } from './kinds.js';
import { forgetTeam, hasWaiting } from './store.js';

const LAST = 'solmu:account'; // Who was signed in last, to open the copy without a connection.
export const lastAccount = () => { try { return JSON.parse(localStorage.getItem(LAST)); } catch { return null; } };
export const keepAccount = (account) => { try { if (account) localStorage.setItem(LAST, JSON.stringify(account)); else localStorage.removeItem(LAST); } catch { /* Only online then. */ } };

const FIRST = 'solmu:first-code';
/** A code for the first manager, that goes into the setup of a database. It stays the same until it is used. */
export function firstCode() {
  let code = null;
  try { code = localStorage.getItem(FIRST); } catch { /* A new one every time. */ }
  if (!code) {
    code = Array.from(crypto.getRandomValues(new Uint8Array(24)), (v) => v.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(FIRST, code); } catch { /* Same. */ }
  }
  return code;
}
export const isFirstCode = (code) => { try { return Boolean(code) && localStorage.getItem(FIRST) === code; } catch { return false; } };
export const forgetFirstCode = () => { try { localStorage.removeItem(FIRST); } catch { /* It was not kept. */ } };

/** Opens the app again with what was chosen, or null for only this browser. `hash` is what to open. */
export function switchTo(choice, hash = '') {
  const now = currentChoice().choice;
  const isSame = choice && now ? isSameChoice(choice, now) : !choice && !now;
  if (!isSame) {
    if (hasWaiting() && !window.confirm('Some of your changes were not sent yet. Go on and lose them?')) return;
    forgetTeam();
    keepAccount(null);
  }
  choose(choice);
  window.history.replaceState(null, '', window.location.pathname + window.location.search + hash);
  window.location.reload();
}
