// The connection to Firebase: Authentication for accounts, and the Realtime Database for the rest. Firebase's own code is
// only loaded when this is used. The database checks who may do what with firebase/rules.json.
//
//   people/UID      { name, email, role, code }
//   invites/CODE    { role, until }
//   rows/SPACE/ID   { f: { field: text } }, or { gone: true }
//
// Fields are kept as JSON text, because Firebase leaves out empty lists and null.
import { problem } from './server.js';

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
/** Changes as one update, with a value for each path. */
export function asUpdate(changes) {
  const update = {};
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
  let reloadRows = () => {};
  const start = () => { ready ||= load().then((fb) => { const app = fb.initializeApp(options); return { fb, auth: fb.getAuth(app), db: fb.getDatabase(app) }; }).catch((e) => { ready = null; throw e; }); return ready; };
  /** Runs fn with everything it needs, and says what is wrong in the words of the app. */
  const ask = async (fn) => { try { const s = await start(); return await fn({ ...s, at: (path) => s.fb.ref(s.db, path) }); } catch (error) { throw asProblem(error); } };
  const accountOf = ({ fb, at }, user) => fb.get(at(`people/${user.uid}`)).then((s) => {
    if (!s.exists()) throw problem('refused', 'You have an account, but you are not in this team. Ask for a link to join.');
    const { name, role, email } = s.val();
    return { id: user.uid, name, role, email };
  });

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
      await s.fb.update(s.at('/'), { [`people/${user.uid}`]: { name, email: user.email, role: invite.role, code }, [`invites/${code}`]: null });
      return accountOf(s, user);
    }),
    /** Firebase sends an email with a link. */
    forgot: (email) => ask((s) => s.fb.sendPasswordResetEmail(s.auth, email)),
    signOut: () => ask((s) => s.fb.signOut(s.auth)),
    rename: (name) => ask((s) => s.fb.update(s.at(`people/${s.auth.currentUser.uid}`), { name })),

    start: (onRows, onState) => ask(async (s) => {
      const { fb, at, auth } = s;
      const refused = (error) => { if (asProblem(error).kind === 'refused') onAccount(null); };
      let news = []; // What came in at the same moment goes on together.
      const row = (space) => (child) => {
        if (!news.length) setTimeout(() => { const rows = news; news = []; onRows({ rows }); }, 0);
        news.push(readRow(space, child.key, child.val()));
      };
      const all = (tree) => ({ all: true, rows: Object.entries(tree || {}).flatMap(([space, rows]) => Object.entries(rows).map(([id, raw]) => readRow(space, id, raw))) });
      reloadRows = (snapshot) => onRows(all(snapshot.val()));
      await new Promise((done, fail) => {
        // Firebase waits for a connection by itself, but nobody wants to look at an empty page for long.
        const timer = setTimeout(() => fail(problem('offline', 'Firebase can’t be reached. Check your connection and try again.')), 10000);
        stops.push(fb.onValue(at('rows'), (snapshot) => { clearTimeout(timer); onRows(all(snapshot.val())); done(); }, (error) => { clearTimeout(timer); fail(error); }, { onlyOnce: true }));
        stops.push(fb.onChildAdded(at('rows'), (space) => {
          stops.push(fb.onChildAdded(at(`rows/${space.key}`), row(space.key), refused), fb.onChildChanged(at(`rows/${space.key}`), row(space.key), refused));
        }, refused));
        stops.push(fb.onValue(at('.info/connected'), (snapshot) => onState(snapshot.val() === true)));
      });
      let role = null;
      stops.push(fb.onValue(at(`people/${auth.currentUser.uid}`), (snapshot) => {
        const person = snapshot.val();
        if (!person) onAccount(null);
        else if (role && person.role !== role) onAccount({ id: auth.currentUser.uid, ...person });
        role = person?.role;
      }, refused));
    }),
    stop: () => { stops.forEach((stop) => stop()); stops = []; },
    reload: () => ask(async (s) => reloadRows(await s.fb.get(s.at('rows')))).catch(() => {}),
    send: (changes) => ask((s) => s.fb.update(s.at('/'), asUpdate(changes))),

    people: () => ask(async (s) => Object.entries((await s.fb.get(s.at('people'))).val() || {}).map(([id, { name, email, role }]) => ({ id, name, email, role })).sort((a, b) => a.name.localeCompare(b.name))),
    invite: (role) => ask(async (s) => {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(24)), (v) => v.toString(16).padStart(2, '0')).join('');
      await s.fb.set(s.at(`invites/${code}`), { role, until: Date.now() + WEEK });
      return code;
    }),
    setRole: (id, role) => ask((s) => s.fb.update(s.at(`people/${id}`), { role })),
    removePerson: (id) => ask((s) => s.fb.remove(s.at(`people/${id}`))),
  };
}
