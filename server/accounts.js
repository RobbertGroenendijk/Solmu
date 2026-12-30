// Accounts, sessions, and the codes in links to join or to choose a new password.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { newId } from './database.js';

export const ROLES = ['admin', 'editor', 'viewer'];
const DAY = 24 * 60 * 60 * 1000;
const SESSION = 60 * DAY; // Without a visit.
const CODE = 7 * DAY;
const TRIES = 10; // Wrong passwords for one address, within the time below.
const TRIES_FOR = 15 * 60 * 1000;

export class Refused extends Error { constructor(status, text) { super(text); this.status = status; } }
const refuse = (status, text) => { throw new Refused(status, text); };

// Codes and sessions are kept as a hash, so whoever sees the database can't use them.
const hashOf = (secret) => createHash('sha256').update(String(secret)).digest('hex');
const newSecret = () => randomBytes(32).toString('base64url');

const stretch = promisify(scrypt);
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
async function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}:${(await stretch(password, salt, 32, COST)).toString('base64')}`;
}
async function isPassword(password, kept) {
  const [salt, hash] = kept.split(':').map((part) => Buffer.from(part, 'base64'));
  return timingSafeEqual(await stretch(password, salt, 32, COST), hash);
}
const NOBODY = hashPassword(newSecret()); // Takes as long to check for an address without an account.

const readEmail = (email) => {
  const text = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return text.length <= 200 && /^[^\s@]+@[^\s@]+$/.test(text) ? text : refuse(400, 'Fill in a valid email address.');
};
const readName = (name) => (typeof name === 'string' && name.trim() ? name.trim().slice(0, 100) : refuse(400, 'Fill in your name.'));
const readPassword = (password) => {
  if (typeof password !== 'string' || password.length < 10) refuse(400, 'Choose a password of at least 10 characters.');
  return password.length <= 200 ? password : refuse(400, 'That password is too long.');
};
export const readRole = (role) => (ROLES.includes(role) ? role : refuse(400, 'There is no such role.'));
export const asAccount = ({ id, email, name, role }) => ({ id, email, name, role });

export function accountsIn({ ask, together }, now = Date.now) {
  const wrong = new Map(); // Wrong passwords by address: { count, since }.
  const person = (id) => ask('SELECT * FROM people WHERE id = ?').get(id);
  const signInAs = (id) => {
    const token = newSecret();
    ask('DELETE FROM sessions WHERE seen < ?').run(now() - SESSION);
    ask('INSERT INTO sessions (hash, person, seen) VALUES (?, ?, ?)').run(hashOf(token), id, now());
    return { token, account: asAccount(person(id)) };
  };
  const makeCode = ({ role = null, id = null }) => {
    const code = newSecret();
    ask('DELETE FROM codes WHERE until < ?').run(now());
    ask('INSERT INTO codes (hash, role, person, until) VALUES (?, ?, ?, ?)').run(hashOf(code), role, id, now() + CODE);
    return code;
  };
  /** There has to be someone left to manage the team. */
  const checkAdmins = () => { if (!ask("SELECT id FROM people WHERE role = 'admin'").get()) refuse(409, 'Someone has to manage the team. Make another person a manager first.'); };

  return {
    people: () => ask('SELECT * FROM people ORDER BY name COLLATE NOCASE').all().map(asAccount),
    byEmail: (email) => ask('SELECT * FROM people WHERE email = ?').get(readEmail(email)),

    /** The person that a session belongs to, or null. */
    whose(token) {
      if (!token) return null;
      const session = ask('SELECT * FROM sessions WHERE hash = ?').get(hashOf(token));
      if (!session || session.seen < now() - SESSION) return null;
      if (session.seen < now() - DAY) ask('UPDATE sessions SET seen = ? WHERE hash = ?').run(now(), session.hash);
      return person(session.person);
    },
    async signIn({ email, password }) {
      const address = readEmail(email);
      for (const [key, w] of wrong) if (now() - w.since > TRIES_FOR) wrong.delete(key);
      const tries = wrong.get(address) || { count: 0, since: now() };
      if (tries.count >= TRIES) refuse(429, 'Too many wrong passwords. Try again in 15 minutes.');
      // Counted before checking, so that trying many at once doesn't help.
      wrong.set(address, { ...tries, count: tries.count + 1 });
      const found = ask('SELECT * FROM people WHERE email = ?').get(address);
      const isRight = await isPassword(typeof password === 'string' ? password.slice(0, 200) : '', found?.password || await NOBODY);
      if (!found || !isRight) refuse(403, 'That email address and password don’t belong together.');
      wrong.delete(address);
      return signInAs(found.id);
    },
    signOut: (token) => ask('DELETE FROM sessions WHERE hash = ?').run(hashOf(token)),

    invite: (role) => makeCode({ role: readRole(role) }),
    resetFor: (id) => (person(id) ? makeCode({ id }) : refuse(404, 'That person is not in the team.')),
    /** Uses a code: for a new account, or for a new password. */
    async join({ code, email, name, password }) {
      const find = () => ask('SELECT * FROM codes WHERE hash = ? AND until > ?').get(hashOf(code), now()) || refuse(403, 'This link was used before or is too old. Ask for a new one.');
      const isNew = !find().person;
      const asked = isNew ? { email: readEmail(email), name: readName(name) } : null;
      const kept = await hashPassword(readPassword(password));
      return together(() => {
        const found = find(); // Again, because the password took a moment.
        ask('DELETE FROM codes WHERE hash = ?').run(found.hash);
        if (!isNew) {
          ask('UPDATE people SET password = ? WHERE id = ?').run(kept, found.person);
          ask('DELETE FROM sessions WHERE person = ?').run(found.person);
          wrong.delete(person(found.person).email);
          return signInAs(found.person);
        }
        if (ask('SELECT id FROM people WHERE email = ?').get(asked.email)) refuse(409, 'There is already an account with that email address. Sign in instead.');
        const id = newId();
        ask('INSERT INTO people (id, email, name, role, password, made) VALUES (?, ?, ?, ?, ?, ?)').run(id, asked.email, asked.name, found.role, kept, new Date(now()).toISOString());
        return signInAs(id);
      });
    },

    rename: (id, name) => { ask('UPDATE people SET name = ? WHERE id = ?').run(readName(name), id); return asAccount(person(id)); },
    setRole: (id, role) => together(() => {
      if (!person(id)) refuse(404, 'That person is not in the team.');
      ask('UPDATE people SET role = ? WHERE id = ?').run(readRole(role), id);
      checkAdmins();
    }),
    remove: (id) => together(() => { ask('DELETE FROM people WHERE id = ?').run(id); checkAdmins(); }),
  };
}
