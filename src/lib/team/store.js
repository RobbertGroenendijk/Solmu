// A store for shared.js that keeps everything in a database, for a team. The rest of the app does not notice: it reads and
// writes the same texts as it does in the browser. This turns them into rows (rows.js), sends only what changed, and takes in
// what others change. Which database it is, is up to the connection: see kinds.js.
import { readMain } from '../board.js';
import { boardKey } from '../projects.js';
import { applyChange, diffRows, fromRows, joinChanges, ordersFor, toRows } from './rows.js';

const PROJECTS = 'solmu:projects';
const LISTS = { 'solmu:projects': 'project', 'solmu:departments': 'department', 'solmu:templates': 'template' };
const TEAM = 'team'; // The space that everyone sees. Every project has one of its own, with its boards and its name.
const spaceOf = (project) => `board-${project}`;
const keyOf = (space) => boardKey(space.slice('board-'.length));
const projectOf = (key) => (key === boardKey('main') ? 'main' : key.slice('solmu:v3:'.length));

export const AT_ONCE = 500; // Changes in one message.
const PLACE = 'solmu:place'; // Which project and board you had open. That is only about you.
const COPY = 'solmu:copy'; // What the database had last, to look at without a connection.
const WAITING = 'solmu:waiting:'; // What was not sent yet, for each tab.

const readJson = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const keepJson = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };

/** Rows of a list, such as the departments, in its order. */
const listRows = (type, list, known) => {
  const orders = ordersFor(list.map((item) => known?.get(`${type}:${item.id}`)?.order));
  return new Map(list.map((item, i) => [`${type}:${item.id}`, JSON.parse(JSON.stringify({ ...item, order: orders[i] }))]));
};

/**
 * connection: { start(onRows, onState), send(changes), stop() }. See guide/sharing.md.
 * account: { id, name, role }, where a 'viewer' can't change anything.
 */
export function teamStore(connection, account, { delay = 300, retry = 2000, onState = () => {} } = {}) {
  const spaces = new Map(); // What the database has, with your own changes in it.
  const texts = new Map(); // What was read or written last, by key.
  const bases = new Map(); // The same as rows. What you write next is compared with this.
  const listeners = new Set();
  let waiting = []; // Changes that still have to be sent.
  let sending = [];
  let isSending = false;
  let timer = null;
  let wait = retry;
  let copyTimer = null;
  const mine = WAITING + Math.random().toString(36).slice(2, 10);
  let state = { isOnline: false, waiting: 0, problem: null };
  const tell = (patch) => { state = { ...state, waiting: waiting.length + sending.length, ...patch }; onState(state); };

  const place = () => { const raw = readJson(PLACE); return { open: raw?.open, paths: raw?.paths || {} }; };
  const rowsIn = (space) => { if (!spaces.has(space)) spaces.set(space, new Map()); return spaces.get(space); };
  const ofType = (type) => (type === 'project' ? [...spaces.values()].flatMap((rows) => [...rows]) : [...rowsIn(TEAM)]).filter(([id]) => id.startsWith(`${type}:`));

  function read(key) {
    if (texts.has(key)) return texts.get(key);
    let text = null;
    if (LISTS[key]) {
      const rows = ofType(LISTS[key]);
      bases.set(key, new Map(rows));
      const list = rows.sort(([a, x], [b, y]) => x.order - y.order || (a < b ? -1 : 1)).map(([id, { order, ...item }]) => ({ ...item, id: id.slice(id.indexOf(':') + 1) }));
      if (list.length) text = JSON.stringify(key === PROJECTS ? { open: place().open, projects: list } : list);
    } else {
      const rows = spaces.get(spaceOf(projectOf(key)));
      if (rows?.has('board:board')) {
        // As the app will read it, so that what it cleans up does not count as a change of yours.
        const { board } = readMain(fromRows(rows));
        bases.set(key, toRows(board, rows));
        text = JSON.stringify({ board, path: place().paths[projectOf(key)] || [] });
      }
    }
    texts.set(key, text);
    return text;
  }

  function write(key, text) {
    if (texts.get(key) === text) return;
    read(key); // Fills in what to compare with.
    const value = JSON.parse(text);
    const spaceFor = (id) => (key === PROJECTS ? spaceOf(id.slice('project:'.length)) : LISTS[key] ? TEAM : spaceOf(projectOf(key)));
    const before = bases.get(key) || new Map();
    const after = LISTS[key] ? listRows(LISTS[key], key === PROJECTS ? value.projects : value, before) : toRows(value.board, before);
    // A row that reading made up, because it was missing, has to be sent as a whole.
    const changes = diffRows(before, after).map((c) => ({ space: spaceFor(c.id), ...(c.gone === undefined && !rowsIn(spaceFor(c.id)).has(c.id) ? { id: c.id, set: after.get(c.id), gone: false } : c) }));
    const isApproval = (c) => c.id.startsWith('approval:');
    const isMine = (c) => c.id.endsWith(`:${account.id}`);
    if (changes.some((c) => !isApproval(c) || !isMine(c)) && account.role === 'viewer') throw new Error('You can only view this');
    // Nobody approves for someone else, also not by undoing or copying something. Then it has to be approved again.
    const refused = changes.filter((c) => isApproval(c) && c.set && !isMine(c));
    const allowed = changes.map((c) => { const { set, ...rest } = c; return !refused.includes(c) ? c : rest.unset ? rest : null; }).filter(Boolean);
    // What is compared with next time is only what is really there.
    refused.forEach((c) => {
      after.delete(c.id);
      const left = Object.entries(before.get(c.id) || {}).filter(([k]) => !c.unset?.includes(k));
      if (left.length) after.set(c.id, Object.fromEntries(left));
    });
    const { open, paths } = place();
    if (key === PROJECTS) keepJson(PLACE, { open: value.open, paths });
    else if (!LISTS[key]) keepJson(PLACE, { open, paths: { ...paths, [projectOf(key)]: value.path } });
    texts.set(key, text);
    bases.set(key, after);
    add(allowed);
    if (refused.length) setTimeout(() => { texts.delete(key); bases.delete(key); listeners.forEach((callback) => callback(key, read(key))); }, 0);
  }

  function remove(key) {
    const space = spaceOf(projectOf(key));
    if (account.role === 'viewer') throw new Error('You can only view this');
    add([...rowsIn(space).keys()].map((id) => ({ space, id, gone: true })));
    texts.delete(key);
    bases.delete(key);
  }

  function add(changes) {
    if (!changes.length) return;
    const known = new Map(waiting.map((c, i) => [`${c.space} ${c.id}`, i]));
    for (const change of changes) {
      applyChange(rowsIn(change.space), change);
      const at = known.get(`${change.space} ${change.id}`);
      if (at === undefined) waiting.push(change);
      else waiting[at] = { ...joinChanges(waiting[at], change), space: change.space };
    }
    keepWaiting();
    tell({});
    plan(delay);
  }
  const keepWaiting = () => {
    const changes = [...sending, ...waiting];
    if (changes.length) keepJson(mine, { account: account.id, changes });
    else try { localStorage.removeItem(mine); } catch { /* Nothing was kept either. */ }
  };

  function plan(ms) {
    if (isSending) return;
    clearTimeout(timer);
    timer = setTimeout(flush, ms);
  }
  async function flush() {
    clearTimeout(timer);
    if (isSending || !waiting.length) return;
    isSending = true;
    // One project at a time, so that being refused in one leaves the others alone.
    const { space } = waiting[0];
    sending = waiting.filter((c) => c.space === space).slice(0, AT_ONCE);
    waiting = waiting.filter((c) => !sending.includes(c));
    let next = 0;
    try {
      await connection.send(sending);
      sending = [];
      wait = retry;
      tell({ isOnline: true });
    } catch (error) {
      if (error.kind === 'refused') {
        // It would be refused again, so go back to what the database has.
        sending = [];
        waiting = waiting.filter((c) => c.space !== space);
        tell({ problem: 'refused' });
        connection.reload?.();
      } else {
        // What was done in the meantime comes after it.
        const later = new Map(waiting.map((c) => [`${c.space} ${c.id}`, c]));
        waiting = [...sending.map((c) => { const k = `${c.space} ${c.id}`; const then = later.get(k); later.delete(k); return then ? { space: c.space, ...joinChanges(c, then) } : c; }), ...later.values()];
        sending = [];
        next = wait;
        wait = Math.min(wait * 2, 30000);
        tell({ isOnline: false });
      }
    }
    isSending = false;
    keepWaiting();
    if (waiting.length) plan(next);
  }

  /**
   * Takes in rows from the database: { all, rows: [{ space, id, fields, gone }], lost }. With `all`, there are no others.
   * `lost` are the spaces that you don't see any more.
   */
  function onRows({ all, rows, lost = [] }) {
    const touched = new Set();
    const own = [...sending, ...waiting];
    lost.forEach((space) => { if (spaces.delete(space)) touched.add(space); });
    if (all) {
      const before = new Map(spaces);
      spaces.clear();
      rows.forEach(({ space, id, fields, gone }) => { if (!gone) rowsIn(space).set(id, fields); });
      own.forEach((c) => applyChange(rowsIn(c.space), c));
      for (const space of new Set([...before.keys(), ...spaces.keys()])) if (diffRows(before.get(space) || new Map(), rowsIn(space)).length) touched.add(space);
    } else {
      const mineToo = new Map(own.map((c) => [`${c.space} ${c.id}`, []]));
      own.forEach((c) => mineToo.get(`${c.space} ${c.id}`).push(c));
      for (const { space, id, fields, gone } of rows) {
        const [was, now] = [new Map(), new Map()];
        if (rowsIn(space).has(id)) was.set(id, rowsIn(space).get(id));
        if (!gone) now.set(id, fields);
        mineToo.get(`${space} ${id}`)?.forEach((c) => applyChange(now, c));
        if (!diffRows(was, now).length) continue; // Your own change coming back.
        if (now.has(id)) rowsIn(space).set(id, now.get(id)); else rowsIn(space).delete(id);
        touched.add(space);
      }
    }
    for (const key of new Set([...touched].flatMap((space) => (space === TEAM ? Object.keys(LISTS) : [PROJECTS, keyOf(space)])))) {
      const was = texts.get(key);
      texts.delete(key);
      bases.delete(key);
      if (LISTS[key] && was !== undefined && read(key) === was) continue;
      listeners.forEach((callback) => callback(key, read(key)));
    }
    if (touched.size) keepCopy();
  }
  function keepCopy() {
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      const kept = [...spaces].flatMap(([space, rows]) => [...rows].map(([id, fields]) => ({ space, id, fields })));
      // Without room, there is just no copy to look at offline.
      if (!keepJson(COPY, { account: account.id, rows: kept })) try { localStorage.removeItem(COPY); } catch { /* Same. */ }
    }, 3000);
  }

  return {
    async open() {
      // What was not sent before the last visit ended.
      for (const key of Object.keys(localStorage).filter((k) => k.startsWith(WAITING))) {
        const left = readJson(key);
        if (left?.account !== account.id) continue;
        waiting.push(...left.changes);
        localStorage.removeItem(key);
      }
      keepWaiting();
      const onLine = (isOnline) => { tell({ isOnline }); if (isOnline && waiting.length) { wait = retry; plan(0); } };
      try { await connection.start(onRows, onLine); tell({ isOnline: true }); } catch (error) {
        const copy = error.kind === 'offline' && readJson(COPY);
        if (!copy || copy.account !== account.id) throw error;
        onRows({ all: true, rows: copy.rows });
        tell({ isOnline: false });
      }
      if (waiting.length) plan(0);
    },
    read,
    write,
    remove,
    listen: (callback) => { listeners.add(callback); return () => listeners.delete(callback); },
    /** Sends what is waiting right away. */
    flush,
    canChange: account.role !== 'viewer',
    isEmpty: () => !ofType('project').length,
    clearProblem: () => tell({ problem: null }),
    close() { clearTimeout(timer); clearTimeout(copyTimer); listeners.clear(); connection.stop(); },
  };
}

/** Whether something was not sent yet, by anyone in this browser. */
export const hasWaiting = () => Object.keys(localStorage).some((key) => key.startsWith(WAITING));

/** Forgets what a team left in this browser, for when you sign out. Changes that were not sent go too. */
export function forgetTeam() {
  for (const key of Object.keys(localStorage)) if (key === COPY || key === PLACE || key.startsWith(WAITING)) localStorage.removeItem(key);
}
