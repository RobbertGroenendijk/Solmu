// A stand-in for Firebase: one tree of data in memory, that applies firebase/rules.json the way the Realtime Database
// describes it. It is not Firebase, so it can't prove that the real one agrees, but it does run every rule.
import { readFileSync } from 'node:fs';

const { rules } = JSON.parse(readFileSync(new URL('../firebase/rules.json', import.meta.url), 'utf8'));
const partsOf = (path) => path.split('/').filter(Boolean);
const at = (tree, parts) => parts.reduce((v, k) => (v && typeof v === 'object' ? v[k] : undefined), tree) ?? null;
/** The tree with a value put at a path. Empty things don't exist. */
function put(tree, [key, ...rest], value) {
  if (key === undefined) return tidy(value);
  const next = { ...(tree && typeof tree === 'object' ? tree : {}) };
  const made = put(next[key], rest, value);
  if (made === null) delete next[key]; else next[key] = made;
  return Object.keys(next).length ? next : null;
}
function tidy(value) {
  if (value === undefined) throw new Error('undefined can’t be stored');
  if (value === null || typeof value !== 'object') return value;
  const list = Object.entries(value).map(([k, v]) => { if (!k || /[.#$[\]/]/.test(k)) throw new Error(`${k} can’t be a key`); return [k, tidy(v)]; }).filter(([, v]) => v !== null);
  return list.length ? Object.fromEntries(list) : null;
}
/** What `data`, `newData` and `root` are in a rule. */
const look = (tree, parts) => {
  const v = at(tree, parts);
  return {
    val: () => v, exists: () => v !== null, child: (p) => { if (typeof p !== 'string') throw new Error('No path'); return look(tree, [...parts, ...partsOf(p)]); },
    parent: () => { if (!parts.length) throw new Error('No parent'); return look(tree, parts.slice(0, -1)); },
    hasChildren: (keys) => keys.every((k) => at(v, [k]) !== null), isString: () => typeof v === 'string', isNumber: () => typeof v === 'number', isBoolean: () => typeof v === 'boolean',
  };
};
const compiled = new Map();
function holds(rule, names) {
  if (typeof rule === 'boolean') return rule;
  const keys = Object.keys(names);
  const id = `${keys} ${rule}`;
  if (!compiled.has(id)) compiled.set(id, new Function(...keys, `return ${rule.replaceAll('.beginsWith(', '.startsWith(').replaceAll('.contains(', '.includes(').replaceAll('.replace(', '.replaceAll(')}`)); // eslint-disable-line no-new-func
  try { return compiled.get(id)(...Object.values(names)) === true; } catch { return false; }
}
/** The rules on the way to a path: [{ rule, names, parts }]. */
function along(parts) {
  const list = [{ rule: rules, names: {}, parts: [] }];
  for (const key of parts) {
    const { rule, names } = list.at(-1);
    const wild = rule && Object.keys(rule).find((k) => k.startsWith('$'));
    const isOwn = rule && !key.startsWith('.') && key in rule;
    list.push({ rule: isOwn ? rule[key] : wild ? rule[wild] : undefined, names: !isOwn && wild ? { ...names, [wild]: key } : names, parts: [...list.at(-1).parts, key] });
  }
  return list;
}

export function makeFirebase() {
  let tree = null;
  const users = new Map(); // By email.
  const listeners = new Set();
  const denied = () => Object.assign(new Error('PERMISSION_DENIED: Permission denied'), { code: 'PERMISSION_DENIED' });
  const mayRead = (auth, parts) => along(parts).some(({ rule, names, parts: here }) => rule?.['.read'] !== undefined && holds(rule['.read'], { ...names, auth, now: Date.now(), root: look(tree, []), data: look(tree, here) }));
  function mayWrite(auth, parts, next) {
    const ask = (kind) => ({ rule, names, parts: here }) => holds(rule[kind], { ...names, auth, now: Date.now(), root: look(tree, []), data: look(tree, here), newData: look(next, here) });
    if (!along(parts).some((l) => l.rule?.['.write'] !== undefined && ask('.write')(l))) return false;
    const isValid = (l) => at(next, l.parts) === null || l.rule?.['.validate'] === undefined || ask('.validate')(l);
    const below = (here) => { const v = at(next, here); return v && typeof v === 'object' ? Object.keys(v).flatMap((k) => [[...here, k], ...below([...here, k])]) : []; };
    return [parts, ...below(parts)].every((p) => along(p).every(isValid));
  }
  const snap = (parts, value) => ({ key: parts.at(-1) ?? null, val: () => structuredClone(value), exists: () => value !== null });
  function tell(before) {
    for (const l of [...listeners]) {
      if (!listeners.has(l)) continue;
      if (!mayRead(l.auth(), l.parts)) { listeners.delete(l); l.cancel?.(denied()); continue; }
      l.hear(at(before, l.parts), at(tree, l.parts));
    }
  }

  return {
    data: () => tree,
    set: (path, value) => { const before = tree; tree = put(tree, partsOf(path), value); tell(before); },
    addUser: (email, password, uid) => users.set(email, { password, uid }),
    /** The functions of Firebase that the app uses, for one browser. */
    browser() {
      const auth = { currentUser: null, authStateReady: async () => {} };
      const who = () => auth.currentUser && { uid: auth.currentUser.uid };
      const wrong = (code) => Object.assign(new Error(code), { code });
      const update = async (base, values) => {
        let next = tree;
        const paths = Object.keys(values).map((p) => [...partsOf(base), ...partsOf(p)]);
        Object.values(values).forEach((v, i) => { next = put(next, paths[i], v); });
        if (!paths.every((p) => mayWrite(who(), p, next))) throw denied();
        const before = tree;
        tree = next;
        tell(before);
      };
      const listen = (path, cancel, hear) => {
        const l = { parts: partsOf(path), auth: who, cancel, hear };
        if (!mayRead(who(), l.parts)) { queueMicrotask(() => cancel?.(denied())); return () => {}; }
        listeners.add(l);
        queueMicrotask(() => { if (listeners.has(l)) hear(undefined, at(tree, l.parts)); });
        return () => listeners.delete(l);
      };
      const each = (v) => Object.entries(v || {});
      return {
        initializeApp: () => ({}), getAuth: () => auth, getDatabase: () => ({}), ref: (_, path) => path,
        createUserWithEmailAndPassword: async (_, email, password) => {
          if (users.has(email)) throw wrong('auth/email-already-in-use');
          users.set(email, { password, uid: `u${users.size}` });
          auth.currentUser = { uid: users.get(email).uid, email };
          return { user: auth.currentUser };
        },
        signInWithEmailAndPassword: async (_, email, password) => {
          if (users.get(email)?.password !== password) throw wrong('auth/invalid-credential');
          auth.currentUser = { uid: users.get(email).uid, email };
          return { user: auth.currentUser };
        },
        signOut: async () => { auth.currentUser = null; },
        get: async (path) => { if (!mayRead(who(), partsOf(path))) throw denied(); return snap(partsOf(path), at(tree, partsOf(path))); },
        set: (path, value) => update('', { [path]: value }),
        update,
        remove: (path) => update('', { [path]: null }),
        onValue: (path, fn, cancel) => {
          if (path === '.info/connected') { fn(snap(['connected'], true)); return () => {}; }
          return listen(path, cancel, (was, now) => { if (JSON.stringify(was) !== JSON.stringify(now)) fn(snap(partsOf(path), now)); });
        },
        onChildAdded: (path, fn, cancel) => listen(path, cancel, (was, now) => each(now).forEach(([k, v]) => { if (!was || !(k in was)) fn(snap([k], v)); })),
        onChildChanged: (path, fn, cancel) => listen(path, cancel, (was, now) => { if (was) each(now).forEach(([k, v]) => { if (k in was && JSON.stringify(was[k]) !== JSON.stringify(v)) fn(snap([k], v)); }); }),
      };
    },
  };
}
