// Which team is open, if any, and how things stand with it.
import { CONNECTION } from '../../config.js';
import { firebaseConnection } from './firebase.js';
import { serverConnection } from './server.js';

/** The connection to use, or null when everything stays in this browser. Solmu's server says in the page that it is there. */
export function connectionFor(chosen = CONNECTION, said = document.querySelector('meta[name="solmu-connection"]')?.content) {
  if (said === 'server') return serverConnection();
  if (chosen.kind === 'server') return serverConnection(chosen);
  return chosen.kind === 'firebase' ? firebaseConnection(chosen) : null;
}

export const ROLES = [
  { id: 'admin', name: 'Manager', hint: 'Can change everything, and decides who is in the team' },
  { id: 'editor', name: 'Editor', hint: 'Can change everything' },
  { id: 'viewer', name: 'Viewer', hint: 'Can look at everything' },
];

/** What a link was opened for: { what: 'join' or 'reset', code }, or null. */
export function readLink(hash) {
  const [, what, code] = hash.match(/^#(join|reset)=([\w-]+)$/) || [];
  return what ? { what, code } : null;
}
export const linkTo = (what, code, here = window.location) => `${here.origin}${here.pathname}#${what}=${code}`;

let team = null; // { account, connection, state, signOut }
const listeners = new Set();
export const currentTeam = () => team;
export function setTeam(next) { team = next; listeners.forEach((callback) => callback()); }
export const onTeam = (callback) => { listeners.add(callback); return () => listeners.delete(callback); };
