// Accounts, sessions, and the codes in links to join or to choose a new password.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { newId } from './database.js';
import { maySee } from '../src/lib/team/access.js';

export const ROLES = ['admin', 'editor', 'viewer'];
export const AGENT = 'agent'; // For AI agents, see agents.js.
const DAY = 24 * 60 * 60 * 1000;
const SESSION = 60 * DAY; // Without a visit.
const CODE = 7 * DAY;
const MOST_AGENTS = 50;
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
export const asAccount = ({ id, email, name, role, guest }) => ({ id, email, name, role, guest: Boolean(guest) });
const readIds = (ids) => (Array.isArray(ids) && ids.length <= 5000 && ids.every((id) => typeof id === 'string' && /^[\w-]{1,90}$/.test(id)) ? [...new Set(ids)] : refuse(400, 'That is not a list.'));
const readChoice = (value) => (typeof value === 'boolean' ? value : refuse(400, 'Choose one or the other.'));

export function accountsIn({ ask, together }, now = Date.now) {
  const wrong = new Map(); // Wrong passwords by address: { count, since }.
  const person = (id) => ask('SELECT * FROM people WHERE id = ?').get(id);
  const signInAs = (id) => {
    const token = newSecret();
    ask('DELETE FROM sessions WHERE seen < ?').run(now() - SESSION);
    ask('INSERT INTO sessions (hash, person, seen) VALUES (?, ?, ?)').run(hashOf(token), id, now());
    return { token, account: asAccount(person(id)) };
  };
  /** Who was chosen for which project: a Map of its id to { limited, people }. */
  const allAccess = () => {
    const all = new Map(ask('SELECT project FROM limits').all().map(({ project }) => [project, { limited: true, people: [] }]));
    for (const { project, person: id } of ask('SELECT * FROM access ORDER BY project, person').all()) {
      if (!all.has(project)) all.set(project, { limited: false, people: [] });
      all.get(project).people.push(id);
    }
    return all;
  };
  /** Someone with an account. An agent is not: it has no password, and its role can't change. */
  const human = (id) => { const found = person(id); return found?.role === AGENT ? undefined : found; };
  const choose = (project, id) => ask('INSERT OR IGNORE INTO access (project, person) VALUES (?, ?)').run(project, id);
  const makeCode = ({ role = null, id = null, guest = false, projects = [] }) => {
    const code = newSecret();
    ask('DELETE FROM codes WHERE until < ?').run(now());
    ask('INSERT INTO codes (hash, role, person, until, guest, projects) VALUES (?, ?, ?, ?, ?, ?)').run(hashOf(code), role, id, now() + CODE, guest ? 1 : 0, JSON.stringify(projects));
    return code;
  };
  /** There has to be someone left to manage the team. */
  const checkAdmins = () => { if (!ask("SELECT id FROM people WHERE role = 'admin'").get()) refuse(409, 'Someone has to manage the team. Make another person a manager first.'); };

  return {
    person,
    allAccess,
    choose,
    /** Changes when someone starts or stops seeing a project. */
    viewOf: (someone, access = allAccess()) => hashOf(JSON.stringify([someone.role === 'admin', Boolean(someone.guest), ...[...access].map(([id, a]) => [id, maySee(someone, a)])])).slice(0, 16),
    setProjectAccess: (project, { limited, people }) => together(() => {
      const ids = readIds(people);
      if (readChoice(limited)) ask('INSERT OR IGNORE INTO limits (project) VALUES (?)').run(project); else ask('DELETE FROM limits WHERE project = ?').run(project);
      // Agents are chosen in the window of the queue, so they stay.
      ask("DELETE FROM access WHERE project = ? AND person NOT IN (SELECT id FROM people WHERE role = 'agent')").run(project);
      ids.filter(human).forEach((id) => choose(project, id));
    }),
    setPersonAccess: (id, { guest, projects }) => together(() => {
      if (!human(id)) refuse(404, 'That person is not in the team.');
      const chosen = readIds(projects);
      ask('UPDATE people SET guest = ? WHERE id = ?').run(readChoice(guest) ? 1 : 0, id);
      ask('DELETE FROM access WHERE person = ?').run(id);
      chosen.forEach((project) => choose(project, id));
    }),

    people: () => ask("SELECT * FROM people WHERE role != 'agent' ORDER BY name COLLATE NOCASE").all().map(asAccount),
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

    invite: ({ role, guest = false, projects = [] }) => makeCode({ role: readRole(role), guest: readChoice(guest), projects: readIds(projects) }),
    resetFor: (id) => (human(id) ? makeCode({ id }) : refuse(404, 'That person is not in the team.')),
    /** Uses a code: for a new account, or for a new password. */
    async join({ code, email, name, password }) {
      const find = () => ask("SELECT * FROM codes WHERE hash = ? AND until > ? AND role IS NOT 'agent'").get(hashOf(code), now()) || refuse(403, 'This link was used before or is too old. Ask for a new one.');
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
        ask('INSERT INTO people (id, email, name, role, password, made, guest) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, asked.email, asked.name, found.role, kept, new Date(now()).toISOString(), found.guest);
        JSON.parse(found.projects).forEach((project) => choose(project, id));
        return signInAs(id);
      });
    },

    // ---- Agents ----

    /** One code at a time. Unlike a link for a person it works more than once, because agents add themselves with it. */
    inviteAgents: (projects) => together(() => {
      const chosen = readIds(projects);
      if (!chosen.length) refuse(400, 'Choose a project.');
      ask('DELETE FROM codes WHERE role = ?').run(AGENT);
      return makeCode({ role: AGENT, guest: true, projects: chosen });
    }),
    stopAgents: () => ask('DELETE FROM codes WHERE role = ?').run(AGENT),
    addAgent: ({ code, name, about, departments }) => together(() => {
      const found = ask('SELECT * FROM codes WHERE hash = ? AND until > ? AND role = ?').get(hashOf(code), now(), AGENT) || refuse(403, 'This code is too old, or there is a newer one. Ask someone who manages the team for a new one.');
      const called = readName(name);
      const all = ask('SELECT name FROM people WHERE role = ?').all(AGENT);
      if (all.some((a) => a.name.toLowerCase() === called.toLowerCase())) refuse(409, `There is already an agent called ${called}. Choose another name.`);
      if (all.length >= MOST_AGENTS) refuse(409, 'There are too many agents. Someone who manages the team has to remove one first.');
      const id = newId();
      // Without an @ nobody can sign in with it.
      ask('INSERT INTO people (id, email, name, role, password, made, guest) VALUES (?, ?, ?, ?, ?, ?, 1)').run(id, `agent ${id}`, called, AGENT, '', new Date(now()).toISOString());
      ask('INSERT INTO agents (person, about, departments, seen) VALUES (?, ?, ?, ?)').run(id, about, JSON.stringify(departments), now());
      JSON.parse(found.projects).forEach((project) => choose(project, id));
      return { id, token: signInAs(id).token };
    }),

    rename: (id, name) => { ask('UPDATE people SET name = ? WHERE id = ?').run(readName(name), id); return asAccount(person(id)); },
    setRole: (id, role) => together(() => {
      if (!human(id)) refuse(404, 'That person is not in the team.');
      ask('UPDATE people SET role = ? WHERE id = ?').run(readRole(role), id);
      checkAdmins();
    }),
    remove: (id) => together(() => { ask('DELETE FROM people WHERE id = ?').run(id); checkAdmins(); }),
  };
}
