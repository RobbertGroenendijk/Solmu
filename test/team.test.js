import test from 'node:test';
import assert from 'node:assert/strict';

const saved = {};
globalThis.localStorage = new Proxy({ getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = String(v); }, removeItem: (k) => { delete saved[k]; } }, { ownKeys: () => Object.keys(saved), getOwnPropertyDescriptor: (o, k) => ({ value: saved[k], enumerable: true, configurable: true, writable: true }) });
const g = await import('../src/lib/graph.js');
const { mainWith, readMain } = await import('../src/lib/board.js');
const { sampleGraphs } = await import('../src/lib/sample.js');
const { load, save, storedText } = await import('../src/lib/storage.js');
const { openShared, readShared } = await import('../src/lib/shared.js');
const { changeProjects, loadProjects } = await import('../src/lib/projects.js');
const { addProjects, bringOver, makeBackup, browserBackup } = await import('../src/lib/backups.js');
const { withComment } = await import('../src/lib/history.js');
const { teamStore } = await import('../src/lib/team/store.js');
const { openDatabase } = await import('../server/database.js');
const r = await import('../src/lib/team/rows.js');
const { firebaseConnection, asUpdate } = await import('../src/lib/team/firebase.js');

const main = () => readMain(mainWith(sampleGraphs())).board;
const task = (board, name) => { for (const at of g.boardsOf(board)) { const n = at.nodes.find((x) => x.kind === 'work' && x.name === name); if (n) return n; } return undefined; };
const pathTo = (board, name) => { for (const at of g.boardsOf(board)) { const n = at.nodes.find((x) => x.kind === 'work' && x.name === name); if (n) return [g.pathOf(at), n.id]; } return null; };
const edit = (board, name, patch) => { const [path, id] = pathTo(board, name); return g.editInside(board, path, (x) => g.updateNode(x, id, patch)); };
/** Every board with the order, names and flags of what is on it, as the app shows it. */
const names = (board) => g.boardsOf(board).map((at) => [g.titleOf(at), at.auto, at.align, at.nodes.map((n) => [n.id, n.key, n.name, n.comments, n.history, g.flagOf(at, n.id)]), at.wires]);
const by = { id: 'u-1', name: 'Anna' };

test('A board comes back from its rows as it was', () => {
  let board = main();
  board = edit(board, 'Footsteps', withComment(task(board, 'Footsteps'), 'Loud', by));
  const rows = r.toRows(board);
  const back = readMain(r.fromRows(rows)).board;
  assert.deepEqual(r.toRows(back), rows);
  assert.deepEqual(names(back), names(board));
  assert.deepEqual(r.diffRows(rows, r.toRows(board, rows)), []);
  assert.ok([...rows.keys()].every((id) => /^[a-z]+:[\w:~-]{1,200}$/.test(id)));
});

test('Only what changed is sent', () => {
  const board = main();
  const rows = r.toRows(board);
  const next = edit(board, 'Footsteps', { status: 'done' });
  assert.deepEqual(r.diffRows(rows, r.toRows(next, rows)).map((c) => [c.id.split(':')[0], c.set]), [['node', { status: 'done' }]]);
  // A task in between does not move the others.
  assert.deepEqual(r.ordersFor([1, undefined, 2, undefined]), [1, 1.5, 2, 3]);
  assert.deepEqual(r.ordersFor([2, 1, 3]), [2, 2.5, 3]);
});

test('The work of two people is put together', () => {
  const base = main();
  const mine = edit(edit(base, 'Footsteps', { status: 'done' }), 'Voice', { name: 'Voices' });
  const theirs = edit(edit(base, 'Footsteps', { priority: 'high' }), 'Voice', { name: 'Shouts' });
  const both = r.carryOver(base, mine, theirs);
  assert.deepEqual([task(both, 'Footsteps').status, task(both, 'Footsteps').priority], ['done', 'high']);
  assert.ok(task(both, 'Voices') && !task(both, 'Shouts')); // The same field: the last one wins.
  // Undoing turns around only your own change.
  const undone = r.carryOver(mine, base, both);
  assert.deepEqual([task(undone, 'Footsteps').status, task(undone, 'Footsteps').priority], [task(base, 'Footsteps').status, 'high']);
});

test('Removing a task wins from working on it', () => {
  const base = main();
  const [path, id] = pathTo(base, 'Footsteps');
  const without = g.editInside(base, path, (x) => g.removeTask(x, id));
  const busy = edit(base, 'Footsteps', { inside: g.addTask(g.emptyGraph('', 'x'), g.makeTask('Boots')) });
  for (const both of [r.carryOver(base, without, busy), r.carryOver(base, busy, without)]) assert.ok(!task(both, 'Footsteps') && !task(both, 'Boots'));
});

test('Wires that are fine apart and a loop together lose the last one', () => {
  let base = g.addTask(g.addTask(g.emptyGraph('Main board', g.MAIN), { ...g.makeTask('A'), id: 'a' }), { ...g.makeTask('B'), id: 'b' });
  base = readMain(base).board;
  const both = r.carryOver(base, g.addWire(base, 'a', 'b'), g.addWire(base, 'b', 'a'));
  assert.equal(both.wires.filter((w) => ['a b', 'b a'].includes(`${w.from} ${w.to}`)).length, 1);
});

test('Boards that two people made for one task become one, and tasks moved into each other stay', () => {
  const base = readMain(g.addTask(g.addTask(g.emptyGraph('Main board', g.MAIN), { ...g.makeTask('A'), id: 'a' }), { ...g.makeTask('B'), id: 'b' })).board;
  const put = (names, ends) => ({ ...base, nodes: base.nodes.map((n) => (n.id !== 'a' ? n : { ...n, inside: names.reduce((x, name) => g.addTask(x, g.makeTask(name)), { ...g.emptyGraph('', 'a'), nodes: g.emptyGraph().nodes.map((e) => ({ ...e, id: `${e.id}${ends}` })) }) })) });
  const both = readMain(r.carryOver(base, put(['X'], '1'), put(['Y'], '2'))).board;
  assert.deepEqual(both.nodes.find((n) => n.id === 'a').inside.nodes.map((n) => n.kind === 'work' ? n.name : n.kind).sort(), ['X', 'Y', 'done', 'start']);

  const rows = r.toRows(base);
  const [a, b] = ['a', 'b'].map((id) => base.nodes.find((n) => n.id === id));
  for (const [into, n] of [[b, a], [a, b]]) {
    rows.set(`node:${into.key}:${n.id}`, rows.get(`node:board:${n.id}`));
    rows.set(`board:${into.key}`, { id: into.id, auto: true, align: null });
    rows.delete(`node:board:${n.id}`);
  }
  const back = readMain(r.fromRows(rows)).board;
  assert.ok(task(back, 'A') && task(back, 'B'));
});

test('Two changes of a row become one that does the same', () => {
  const start = { a: 1, b: 2 };
  const steps = [{ id: 'x', set: { a: 5 }, unset: ['b'] }, { id: 'x', set: { b: 3 }, unset: ['a'] }, { id: 'x', gone: true }, { id: 'x', set: { c: 1 }, gone: false }, { id: 'x', set: { c: 2, d: 1 } }];
  for (const one of steps) for (const two of steps) {
    const [apart, together] = [new Map([['x', start]]), new Map([['x', start]])];
    r.applyChange(apart, one); r.applyChange(apart, two); r.applyChange(together, r.joinChanges(one, two));
    assert.deepEqual(together, apart);
  }
});

// ---- Several people on one database ----

/** A database in memory that several people are connected to. */
function shared() {
  const database = openDatabase(':memory:');
  const people = new Set();
  const connect = () => {
    const me = { isOnline: true, sent: 0, hear: null, refuses: false };
    const fail = () => { throw Object.assign(new Error('x'), { kind: 'offline' }); };
    Object.assign(me, {
      start: async (onRows) => { if (!me.isOnline) fail(); me.hear = onRows; people.add(me); onRows({ all: true, rows: database.rows() }); },
      send: async (changes) => {
        if (!me.isOnline) fail();
        if (me.refuses) throw Object.assign(new Error('x'), { kind: 'refused' });
        me.sent += changes.length;
        const { rows } = database.change(JSON.parse(JSON.stringify(changes)));
        people.forEach((p) => p.isOnline && p.hear({ rows: JSON.parse(JSON.stringify(rows)) }));
      },
      reload: () => me.hear({ all: true, rows: database.rows() }),
      stop: () => people.delete(me),
    });
    return me;
  };
  return { database, connect };
}
const account = (id, role = 'editor') => ({ id, name: id, role });
const soon = () => new Promise((done) => { setTimeout(done, 30); });
const quick = { delay: 1, retry: 5 };
/** Does something as one of the people. */
const as = async (store, fn) => { await openShared(Object.assign(Object.create(store), { open: async () => {} })); return fn(); };

test('A team works on the same projects', async () => {
  Object.keys(saved).forEach((k) => delete saved[k]);
  const { connect } = shared();
  const [c1, c2] = [connect(), connect()];
  const anna = teamStore(c1, account('anna'), quick);
  await openShared(anna);
  assert.ok(anna.isEmpty() && !load().board.nodes.some((n) => n.kind === 'work'));
  bringOver(browserBackup(), ['main']);
  const id = loadProjects().projects[0].id;
  assert.notEqual(id, 'main');
  const base = { board: load(id).board, text: storedText(id) };
  await soon();

  const ben = teamStore(c2, account('ben'), quick);
  await openShared(ben);
  assert.deepEqual(loadProjects().projects.map((p) => p.name), ['My project']);
  const theirs = load(id);
  assert.deepEqual(names(theirs.board), names(base.board));
  let heard = 0;
  ben.listen(() => { heard += 1; });
  c1.sent = 0;
  // Both change something before they know about each other.
  await as(ben, () => save({ board: edit(theirs.board, 'Footsteps', { status: 'done' }), path: [] }, id, { board: theirs.board, text: storedText(id) }));
  await as(anna, () => save({ board: edit(base.board, 'Voice', { status: 'progress' }), path: ['x'] }, id, base));
  await soon();
  assert.equal(c1.sent, 1); // One field of one task, and not where you are.
  assert.ok(heard > 0);
  for (const store of [anna, ben]) await as(store, () => assert.deepEqual([task(load(id).board, 'Footsteps').status, task(load(id).board, 'Voice').status], ['done', 'progress']));

  // An outdated save only adds what is new in it.
  const mine = edit(base.board, 'Jump', { priority: 'low' });
  const kept = await as(anna, () => save({ board: mine, path: [] }, id, base));
  assert.deepEqual([task(kept.doc.board, 'Jump')?.priority, task(kept.doc.board, 'Footsteps').status], ['low', 'done']);
  anna.close(); ben.close();
  await openShared();
  assert.equal(loadProjects().projects[0].id, 'main'); // This browser's own work is still there.
});

test('Work without a connection is sent later, also after closing the page', async () => {
  Object.keys(saved).forEach((k) => delete saved[k]);
  const { connect, database } = shared();
  const c1 = connect();
  let store = teamStore(c1, account('anna'), quick);
  await openShared(store);
  addProjects([{ id: 'p-1', name: 'One', departments: null }]);
  await soon();
  const nameIs = () => database.rows().find((x) => x.id === 'project:p-1').fields.name;
  c1.isOnline = false;
  changeProjects((all) => ({ ...all, projects: all.projects.map((p) => ({ ...p, name: 'Two' })) }));
  await soon();
  assert.equal(nameIs(), 'One');
  store.close();
  const other = teamStore(connect(), account('ben'), quick);
  await openShared(other);
  assert.equal(nameIs(), 'One'); // Someone else on this computer does not send it.
  other.close();
  store = teamStore(connect(), account('anna'), quick);
  await openShared(store);
  assert.equal(loadProjects().projects[0].name, 'Two');
  await soon();
  assert.equal(nameIs(), 'Two');
  assert.ok(!Object.keys(saved).some((k) => k.startsWith('solmu:waiting')));
  store.close();
  await openShared();
});

test('A viewer changes nothing, and a refused change is taken back', async () => {
  const { connect, database } = shared();
  const c1 = connect();
  const states = [];
  const store = teamStore(c1, account('anna'), { ...quick, onState: (s) => states.push(s) });
  await openShared(store);
  addProjects([{ id: 'p-1', name: 'One', departments: null }]);
  save({ board: main(), path: [] }, 'p-1');
  await soon();
  c1.refuses = true;
  save({ board: edit(load('p-1').board, 'Footsteps', { status: 'cut' }), path: [] }, 'p-1');
  assert.equal(task(load('p-1').board, 'Footsteps').status, 'cut');
  await soon();
  assert.notEqual(task(load('p-1').board, 'Footsteps').status, 'cut');
  assert.equal(states.at(-1).problem, 'refused');
  store.close();

  const viewer = teamStore(connect(), account('vic', 'viewer'), quick);
  await openShared(viewer);
  const count = database.lastRev();
  const { board } = load('p-1');
  assert.equal(save({ board: edit(board, 'Footsteps', { status: 'cut' }), path: [] }, 'p-1'), false);
  assert.ok(save({ board, path: ['example-1-character'] }, 'p-1')); // Looking around is fine.
  await soon();
  assert.equal(database.lastRev(), count);
  viewer.close();
  await openShared();
});

test('Firebase gets paths and text, and gives back the same rows', async () => {
  assert.deepEqual(asUpdate([{ space: 's', id: 'a:1', set: { x: null, y: [] }, gone: false }, { space: 's', id: 'a:2', set: { z: 1 }, unset: ['w'] }, { space: 's', id: 'a:3', gone: true }]), {
    'rows/s/a:1': { f: { x: 'null', y: '[]' } }, 'rows/s/a:2/f/z': '1', 'rows/s/a:2/f/w': null, 'rows/s/a:3': { gone: true },
  });
  // A stand-in for Firebase's own code, with one tree of data.
  const tree = { people: { anna: { name: 'Anna', email: 'a@b.c', role: 'admin' } }, rows: { s: { 'a:1': { f: { x: '1' } } } } };
  const get = (path) => path.split('/').filter(Boolean).reduce((v, k) => v?.[k], tree);
  const snap = (key, value) => ({ key, val: () => value ?? null, exists: () => value != null });
  const heard = [];
  const user = { uid: 'anna', email: 'a@b.c' };
  const fb = {
    initializeApp: () => ({}), getAuth: () => ({ authStateReady: async () => {}, currentUser: user }), getDatabase: () => ({}), ref: (_, path) => path,
    signInWithEmailAndPassword: async () => { throw Object.assign(new Error(), { code: 'auth/invalid-credential' }); },
    get: async (path) => snap(path, get(path)), onValue: (path, fn) => { fn(snap(path, path === '.info/connected' ? true : get(path))); return () => {}; },
    onChildAdded: (path, fn) => { Object.entries(get(path) || {}).forEach(([k, v]) => fn(snap(k, v))); return () => {}; },
    onChildChanged: (path, fn) => { heard.push([path, fn]); return () => {}; },
    update: async (_, all) => { if ('rows/s/no' in all) throw Object.assign(new Error('PERMISSION_DENIED'), { code: 'PERMISSION_DENIED' }); },
  };
  const connection = firebaseConnection({ options: {}, load: async () => fb });
  assert.equal((await connection.account()).role, 'admin');
  await assert.rejects(connection.signIn({}), /belong together/);
  const got = [];
  await connection.start((x) => got.push(x), () => {});
  assert.deepEqual(got[0], { all: true, rows: [{ space: 's', id: 'a:1', fields: { x: 1 } }] });
  heard[0][1](snap('a:1', { gone: true }));
  await soon();
  assert.deepEqual(got.at(-1).rows.at(-1), { space: 's', id: 'a:1', gone: true });
  await assert.rejects(connection.send([{ space: 's', id: 'no', gone: true }]), (e) => e.kind === 'refused');
});
