// The connection to Firebase: Authentication for accounts, and the Realtime Database for the rest. Firebase's own code is
// only loaded when this is used. The database checks who may do what with firebase/rules.json.
//
//   people/UID      { name, email, role, code, guest }
//   invites/CODE    { role, until, guest, spaces: { SPACE: true } }
//   access/SPACE    { limited, people: { UID: true } }, see access.js
//   spaces/SPACE    true, because nobody can ask which there are in rows
//   rows/SPACE/ID   { f: { field: text } }, or { gone: true }
//
// Fields are kept as JSON text, because Firebase leaves out empty lists and null.
import { maySee } from './access.js';
import { problem } from './problem.js';

const VERSION = '13.5.1';
const from = (part) => import(/* The browser gets it. */ `https://www.gstatic.com/firebasejs/${VERSION}/firebase-${part}.js`);
const loadFirebase = async () => {
  try { return Object.assign({}, ...await Promise.all(['app', 'auth', 'database'].map(from))); } catch { throw problem('offline', 'Firebase can’t be reached. Check your connection and try again.'); }
};
const WEEK = 7 * 24 * 60 * 60 * 1000;

const SAID = {
  'auth/invalid-credential': 'That email address and password don’t belong together.',
  'auth/invalid-email': 'Fill in a valid email address.',
  'auth/email-already-in-use': 'There is already an account with that email address. Sign in instead.',
  'auth/weak-password': 'Choose a longer password.',
  'auth/too-many-requests': 'Too many tries. Wait a while and try again.',
};
const asProblem = (error) => {
  if (error.kind) return error;
  if (/network|unavailable|disconnected/i.test(error.code)) return problem('offline', 'Firebase can’t be reached. Check your connection and try again.');
  return problem('refused', SAID[error.code] || (/permission/i.test(`${error.code} ${error.message}`) ? 'You are not allowed to do that.' : 'Firebase did not accept that.'));
};

const readRow = (space, id, raw) => {
  if (raw?.gone || !raw?.f) return { space, id, gone: true };
  try { return { space, id, fields: Object.fromEntries(Object.entries(raw.f).map(([k, v]) => [k, JSON.parse(v)])) }; } catch { return { space, id, gone: true }; }
};
/** Changes as one update, with a value for each path. `guest` is your id when you are one, to see the projects you make. */
export function asUpdate(changes, guest = null) {
  const update = {};
  for (const { space, id, gone } of changes) {
    if (gone !== false || !id.startsWith('project:')) continue;
    update[`spaces/${space}`] = true;
    if (guest) update[`access/${space}/people/${guest}`] = true;
  }
  const text = (set) => Object.fromEntries(Object.entries(set).map(([k, v]) => [k, JSON.stringify(v)]));
  for (const { space, id, set = {}, unset = [], gone } of changes) {
    const at = `rows/${space}/${id}`;
    if (gone) update[at] = { gone: true };
    else if (gone === false) update[at] = { f: text(set) };
    else {
      Object.entries(text(set)).forEach(([k, v]) => { update[`${at}/f/${k}`] = v; });
      unset.forEach((k) => { update[`${at}/f/${k}`] = null; });
    }
  }
  return update;
}

/** `options` is what the Firebase console gives for a web app. `load` is only there for the tests. */
export function firebaseConnection({ options, load = loadFirebase }) {
  let ready = null;
  let onAccount = () => {};
  let stops = [];
  let reloadRows = async () => {};
  const start = () => { ready ||= load().then((fb) => { const app = fb.initializeApp(options); return { fb, auth: fb.getAuth(app), db: fb.getDatabase(app) }; }).catch((e) => { ready = null; throw e; }); return ready; };
  /** Runs fn with everything it needs, and says what is wrong in the words of the app. */
  const ask = async (fn) => { try { const s = await start(); return await fn({ ...s, at: (path) => s.fb.ref(s.db, path) }); } catch (error) { throw asProblem(error); } };
  const accountOf = ({ fb, at }, user) => fb.get(at(`people/${user.uid}`)).then((s) => {
    if (!s.exists()) throw problem('refused', 'You have an account, but you are not in this team. Ask for a link to join.');
    const { name, role, email, guest } = s.val();
    return { id: user.uid, name, role, email, guest: guest === true };
  });
  const readAccess = (raw) => new Map(Object.entries(raw || {}).map(([space, a]) => [space, { limited: a.limited === true, people: Object.keys(a.people || {}) }]));
  const projectOf = (space) => space.slice('board-'.length);
  let isGuest = false;

  return {
    kind: 'firebase',
    account: () => ask(async (s) => {
      await s.auth.authStateReady();
      return s.auth.currentUser ? accountOf(s, s.auth.currentUser).catch((e) => { if (asProblem(e).kind === 'offline') throw e; return null; }) : null;
    }),
    onAccount: (callback) => { onAccount = callback; },
    signIn: ({ email, password }) => ask(async (s) => accountOf(s, (await s.fb.signInWithEmailAndPassword(s.auth, email, password)).user)),
    join: ({ code, email, name, password }) => ask(async (s) => {
      // Someone who was in the team before still has an account.
      const { user } = await s.fb.createUserWithEmailAndPassword(s.auth, email, password).catch((error) => {
        if (error.code !== 'auth/email-already-in-use') throw error;
        return s.fb.signInWithEmailAndPassword(s.auth, email, password).catch(() => { throw error; });
      });
      const invite = (await s.fb.get(s.at(`invites/${code}`))).val();
      if (!invite || invite.until < Date.now()) throw problem('refused', 'This link was used before or is too old. Ask for a new one.');
      // Together, so a link works once.
      await s.fb.update(s.at('/'), { [`people/${user.uid}`]: { name, email: user.email, role: invite.role, code, ...(invite.guest ? { guest: true } : {}) }, [`invites/${code}`]: null,
        ...Object.fromEntries(Object.keys(invite.spaces || {}).map((space) => [`access/${space}/people/${user.uid}`, true])) });
      return accountOf(s, user);
    }),
    /** Firebase sends an email with a link. */
    forgot: (email) => ask((s) => s.fb.sendPasswordResetEmail(s.auth, email)),
    signOut: () => ask((s) => s.fb.signOut(s.auth)),
    rename: (name) => ask((s) => s.fb.update(s.at(`people/${s.auth.currentUser.uid}`), { name })),

    start: (onRows, onState) => ask(async (s) => {
      const { fb, at, auth } = s;
      const uid = auth.currentUser.uid;
      let person = null;
      let access = new Map();
      let known = []; // Every space there is.
      const following = new Map(); // Those that you see, with how to stop.
      const seen = () => ['team', ...known.filter((space) => maySee(person, access.get(space)))];

      let news = []; // What came in at the same moment goes on together.
      const row = (space) => (child) => {
        if (!news.length) setTimeout(() => { const rows = news.filter((r) => following.has(r.space)); news = []; onRows({ rows }); }, 0);
        news.push(readRow(space, child.key, child.val()));
      };
      const lose = (space) => { following.get(space)?.forEach((stop) => stop()); following.delete(space); onRows({ rows: [], lost: [space] }); };
      const follow = (space) => {
        following.set(space, []);
        // It is refused when you lose access just now. Then the news about that is on its way.
        const refused = () => { if (following.has(space)) lose(space); };
        following.get(space).push(fb.onChildAdded(at(`rows/${space}`), row(space), refused), fb.onChildChanged(at(`rows/${space}`), row(space), refused));
      };
      /** Starts and stops following projects when you see others than before. */
      const look = () => {
        if (!person) return;
        const now = seen();
        [...following.keys()].filter((space) => !now.includes(space)).forEach(lose);
        now.filter((space) => !following.has(space)).forEach(follow);
      };
      const load = async () => {
        const [me, a, spaces] = await Promise.all([`people/${uid}`, 'access', 'spaces'].map((path) => fb.get(at(path))));
        if (!me.exists()) throw problem('signed-out', 'You are not in this team any more.');
        person = { ...me.val(), id: uid };
        isGuest = person.guest === true;
        access = readAccess(a.val());
        known = Object.keys(spaces.val() || {});
        const rows = await Promise.all(seen().map(async (space) => Object.entries((await fb.get(at(`rows/${space}`))).val() || {}).map(([id, raw]) => readRow(space, id, raw))));
        onRows({ all: true, rows: rows.flat() });
      };
      reloadRows = load;
      stops.push(() => { following.forEach((list) => list.forEach((stop) => stop())); following.clear(); });
      // Firebase waits for a connection by itself, but nobody wants to look at an empty page for long.
      let timer;
      await Promise.race([load(), new Promise((_, fail) => { timer = setTimeout(() => fail(problem('offline', 'Firebase can’t be reached. Check your connection and try again.')), 10000); })]).finally(() => clearTimeout(timer));
      const out = (error) => { if (asProblem(error).kind === 'refused') onAccount(null); };
      stops.push(
        fb.onValue(at('.info/connected'), (snapshot) => onState(snapshot.val() === true)),
        fb.onValue(at(`people/${uid}`), (snapshot) => {
          const was = person;
          person = snapshot.val() && { ...snapshot.val(), id: uid };
          if (!person) { onAccount(null); return; }
          isGuest = person.guest === true;
          if (person.role !== was.role) { onAccount({ id: uid, name: person.name, role: person.role, email: person.email, guest: isGuest }); return; }
          look();
        }, out),
        fb.onValue(at('access'), (snapshot) => { access = readAccess(snapshot.val()); look(); }, out),
        fb.onValue(at('spaces'), (snapshot) => { known = Object.keys(snapshot.val() || {}); look(); }, out),
      );
    }),
    stop: () => { stops.forEach((stop) => stop()); stops = []; },
    reload: () => reloadRows().catch(() => {}),
    send: (changes) => ask((s) => s.fb.update(s.at('/'), asUpdate(changes, isGuest ? s.auth.currentUser.uid : null))),

    people: () => ask(async (s) => Object.entries((await s.fb.get(s.at('people'))).val() || {}).map(([id, { name, email, role, guest }]) => ({ id, name, email, role, guest: guest === true })).sort((a, b) => a.name.localeCompare(b.name))),
    invite: ({ role, guest = false, projects = [] }) => ask(async (s) => {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(24)), (v) => v.toString(16).padStart(2, '0')).join('');
      await s.fb.set(s.at(`invites/${code}`), { role, until: Date.now() + WEEK, ...(guest ? { guest: true } : {}), ...(projects.length ? { spaces: Object.fromEntries(projects.map((id) => [`board-${id}`, true])) } : {}) });
      return code;
    }),
    access: () => ask(async (s) => {
      const me = await accountOf(s, s.auth.currentUser);
      return new Map([...readAccess((await s.fb.get(s.at('access'))).val())].filter(([, a]) => maySee(me, a)).map(([space, a]) => [projectOf(space), a]));
    }),
    setProjectAccess: (id, { limited, people }) => ask((s) => s.fb.set(s.at(`access/board-${id}`), { limited, people: Object.fromEntries(people.map((p) => [p, true])) })),
    setPersonAccess: (id, { guest, projects }) => ask(async (s) => {
      const spaces = projects.map((p) => `board-${p}`);
      const had = [...readAccess((await s.fb.get(s.at('access'))).val())].filter(([, a]) => a.people.includes(id)).map(([space]) => space);
      await s.fb.update(s.at('/'), { [`people/${id}/guest`]: guest || null, ...Object.fromEntries(had.map((space) => [`access/${space}/people/${id}`, null])), ...Object.fromEntries(spaces.map((space) => [`access/${space}/people/${id}`, true])) });
    }),
    setRole: (id, role) => ask((s) => s.fb.update(s.at(`people/${id}`), { role })),
    removePerson: (id) => ask(async (s) => {
      const had = [...readAccess((await s.fb.get(s.at('access'))).val())].filter(([, a]) => a.people.includes(id));
      await s.fb.update(s.at('/'), { [`people/${id}`]: null, ...Object.fromEntries(had.map(([space]) => [`access/${space}/people/${id}`, null])) });
    }),
  };
}

// ---- How to choose it, in the app ----

const NEEDED = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'appId'];
/** The options from what the Firebase console shows, which is a piece of code. Only the texts in it are used. */
export function readOptions(text) {
  const found = Object.fromEntries([...String(text).matchAll(/["']?\b([a-zA-Z]+)["']?\s*:\s*["']([^"'\n]*)["']/g)].map(([, k, v]) => [k, v]));
  return Object.fromEntries([...NEEDED, 'storageBucket', 'messagingSenderId'].filter((k) => found[k]).map((k) => [k, found[k]]));
}
export const firebase = {
  kind: 'firebase',
  name: 'Firebase',
  hint: 'A service from Google. You make the first manager by hand',
  guide: 'firebase.md',
  fields: [{
    id: 'options', label: 'Options of the web app', isLong: true, placeholder: "const firebaseConfig = {\n  apiKey: '...',\n  databaseURL: '...',\n};", help: 'Paste what the Firebase console shows under Project settings, Your apps.',
    tidy: (text) => (typeof text === 'string' ? readOptions(text) : text),
    show: (options) => (options ? JSON.stringify(options, null, 2) : ''),
    check: (options) => {
      const missing = NEEDED.filter((k) => typeof options?.[k] !== 'string');
      if (missing.length) return `This is missing: ${missing.join(', ')}.`;
      return /^https:\/\/[^\s/?#@]+\/?$/.test(options.databaseURL) ? null : 'The databaseURL looks like https://name.firebaseio.com.';
    },
  }],
  steps: () => [
    { text: 'Make a project, turn on Email/Password under Authentication, and make a Realtime Database.', link: { text: 'Open Firebase', href: 'https://console.firebase.google.com/' } },
    { text: 'Publish the rules under the database. They decide who sees and changes what.', link: { text: 'Open the rules', href: 'https://github.com/RobbertGroenendijk/Solmu/blob/main/firebase/rules.json' } },
    { text: 'Make the first manager by hand, as the guide explains.' },
  ],
  address: ({ options }) => options.projectId,
  connect: firebaseConnection,
  async test({ options }) {
    const wrong = (text) => ({ isReady: false, hasManager: false, notes: [{ is: 'wrong', text }] });
    // Nobody is signed in, so a database with the rules says 401.
    const status = await fetch(`${options.databaseURL.replace(/\/$/, '')}/people.json?shallow=true`).then((r) => r.status).catch(() => 0);
    if (status === 200) return wrong('Everyone can read this database. Publish the rules first.');
    if (status !== 401) return wrong('The database can’t be reached. Check the databaseURL.');
    return { isReady: true, hasManager: true, notes: [{ is: 'good', text: 'The database answers, and is closed to strangers.' }, { is: 'careful', text: 'This can’t check whether the rules are Solmu’s, and whether there is a manager.' }] };
  },
};
