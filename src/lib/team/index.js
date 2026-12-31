// Which database is used, and which team is open, if any.
import { CONNECTION } from '../../config.js';
import { isSameChoice, kindOf, readChoice } from './kinds.js';

const CHOSEN = 'solmu:connection'; // What was chosen in this browser: a choice, or { kind: 'none' }.
const saysServer = () => globalThis.document?.querySelector('meta[name="solmu-connection"]')?.content === 'server';

/**
 * Which database to use: { choice, from }. `choice` is { kind, ...options }, or null when everything stays in this browser.
 * `from` is 'page' when Solmu's own server serves this page and says so, 'browser' when it was chosen here, or 'app' when it
 * comes from config.js.
 */
export function currentChoice() {
  if (saysServer()) return { choice: { kind: 'server' }, from: 'page' };
  let kept = null;
  try { kept = JSON.parse(localStorage.getItem(CHOSEN)); } catch { /* Then what the app came with. */ }
  if (kept?.kind === 'none') return { choice: null, from: 'browser' };
  const chosen = readChoice(kept);
  if (chosen) return { choice: chosen, from: 'browser' };
  return { choice: CONNECTION.kind === 'none' ? null : CONNECTION, from: 'app' };
}
/** What the app itself came with. */
export const builtIn = () => (CONNECTION.kind === 'none' ? null : CONNECTION);
/** Remembers a choice in this browser, or null to keep everything in here. Load the page again after this. */
export function choose(choice) {
  if (isSameChoice(choice, builtIn()) && Boolean(choice) === Boolean(builtIn())) localStorage.removeItem(CHOSEN);
  else localStorage.setItem(CHOSEN, JSON.stringify(choice ? readChoice(choice) : { kind: 'none' }));
}

export const connectionFor = (choice) => (choice ? kindOf(choice)?.connect(choice) || null : null);

export const ROLES = [
  { id: 'admin', name: 'Manager', hint: 'Can change everything, and decides who is in the team' },
  { id: 'editor', name: 'Editor', hint: 'Can change everything' },
  { id: 'viewer', name: 'Viewer', hint: 'Can look at everything' },
];

const asCode = (choice) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(choice)))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const fromCode = (code) => { try { return readChoice(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))))); } catch { return null; } };

/**
 * What a link was opened for: { what, code, to }, or null. `what` is 'join', 'reset', or 'team' to only sign in. `to` is the
 * database it belongs to, when the app does not come with it.
 */
export function readLink(hash) {
  const [, what, code, , to] = hash.match(/^#(join|reset)=([\w-]+)(&to=([\w-]+))?$/) || [];
  if (what) return { what, code, ...(to ? { to: fromCode(to) } : {}) };
  const team = hash.match(/^#team=([\w-]+)$/);
  return team ? { what: 'team', to: fromCode(team[1]) } : null;
}
/** A link for someone else. What was only chosen in this browser goes along, because they don't have it. */
export function linkTo(what, code, here = window.location) {
  const { choice, from } = currentChoice();
  const to = from === 'browser' && choice ? asCode(choice) : null;
  if (what === 'team') return `${here.origin}${here.pathname}${to ? `#team=${to}` : ''}`;
  return `${here.origin}${here.pathname}#${what}=${code}${to ? `&to=${to}` : ''}`;
}

let team = null; // { account, connection, state, signOut }
const listeners = new Set();
export const currentTeam = () => team;
export function setTeam(next) { team = next; listeners.forEach((callback) => callback()); }
export const onTeam = (callback) => { listeners.add(callback); return () => listeners.delete(callback); };
