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
const { makeFirebase } = await import('./firebase-double.js');
const { accessFor, maySee } = await import('../src/lib/team/access.js');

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

test('Who sees a project', () => {
  const people = [{ id: 'a', role: 'admin' }, { id: 'e', role: 'editor' }, { id: 'g', role: 'viewer', guest: true }];
  const seen = (access) => people.filter((p) => maySee(p, access)).map((p) => p.id).join('');
  assert.deepEqual([undefined, { limited: true, people: [] }, { limited: true, people: ['e'] }, { limited: false, people: ['g'] }].map(seen), ['ae', 'a', 'ae', 'aeg']);
  assert.deepEqual(accessFor(true, ['a', 'e', 'g'], people), { limited: true, people: ['e', 'g'] });
  assert.deepEqual(accessFor(false, ['a', 'e', 'g'], people), { limited: false, people: ['g'] });
});

test('A project you lose goes away, and being refused in one leaves the others alone', async () => {
  Object.keys(saved).forEach((k) => delete saved[k]);
  const { connect } = shared();
  const c1 = connect();
  const store = teamStore(c1, account('anna'), quick);
  await openShared(store);
  addProjects(['p-1', 'p-2'].map((id) => ({ id, name: id, departments: null })));
  await soon();
  assert.ok(!load('p-1').board.nodes.some((n) => n.kind === 'work'));
  const heard = [];
  store.listen((key) => heard.push(key));
  const { send } = c1;
  c1.send = async (changes) => { if (changes.some((c) => c.space === 'board-p-1')) throw Object.assign(new Error('x'), { kind: 'refused' }); return send(changes); };
  changeProjects((all) => ({ ...all, projects: all.projects.map((p) => ({ ...p, name: 'New' })) }));
  save({ board: main(), path: [] }, 'p-1');
  await soon();
  assert.deepEqual(loadProjects().projects.map((p) => p.name), ['p-1', 'New']);
  c1.hear({ rows: [], lost: ['board-p-1'] });
  assert.deepEqual(loadProjects().projects.map((p) => p.id), ['p-2']);
  assert.ok(heard.includes('solmu:projects'));
  store.close();
  await openShared();
});

test('An approval goes to the others, and nobody makes one for someone else', async () => {
  Object.keys(saved).forEach((k) => delete saved[k]);
  const { connect } = shared();
  const anna = teamStore(connect(), account('anna'), quick);
  await openShared(anna);
  addProjects([{ id: 'p-1', name: 'One', departments: null }]);
  const node = { ...g.makeApproval(), id: 'ok', approvers: [{ id: 'anna', name: 'A' }, { id: 'vic', name: 'V' }], approvals: ['anna', 'vic'].map((id) => ({ id, task: 'ABCDEF', at: '2027-01-04T10:00:00.000Z' })) };
  const base = load('p-1').board;
  save({ board: { ...base, nodes: [...base.nodes, node] }, path: [] }, 'p-1');
  await soon();
  const by = () => load('p-1').board.nodes.find((n) => n.id === 'ok').approvals?.map((a) => a.id);
  assert.deepEqual(by(), ['anna']); // Vic's was not Anna's to give.

  const vic = teamStore(connect(), account('vic', 'viewer'), quick);
  await openShared(vic);
  const { board } = load('p-1');
  const mine = g.updateNode(board, 'ok', { approvals: [...board.nodes.find((n) => n.id === 'ok').approvals, { id: 'vic', task: 'ABCDEF', at: '2027-01-05T10:00:00.000Z' }, { id: 'vic', task: 'GHJKLM', at: '2027-01-05T10:00:00.000Z' }] });
  assert.equal(save({ board: g.updateNode(mine, 'ok', { need: 1 }), path: [] }, 'p-1'), false);
  assert.ok(save({ board: mine, path: [] }, 'p-1'));
  await soon();
  await as(anna, () => assert.deepEqual(by(), ['anna', 'vic', 'vic']));
  // Anna opens one of the tasks again, and tries to add something for Vic.
  await as(anna, () => { const x = load('p-1').board; const n = x.nodes.find((o) => o.id === 'ok'); save({ board: g.updateNode(x, 'ok', { approvals: [...n.approvals.filter((p) => p.task !== 'GHJKLM'), { id: 'vic', task: 'NPQRST', at: '2027-01-05T10:00:00.000Z' }] }), path: [] }, 'p-1'); });
  await soon();
  for (const store of [anna, vic]) await as(store, () => assert.deepEqual(load('p-1').board.nodes.find((n) => n.id === 'ok').approvals.map((p) => `${p.id} ${p.task}`), ['anna ABCDEF', 'vic ABCDEF']));
  anna.close(); vic.close();
  await openShared();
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
});

test('Firebase lets everyone see and do only what they may', async () => {
  const firebase = makeFirebase();
  firebase.addUser('admin@x.fi', 'pw', 'boss');
  firebase.set('people/boss', { name: 'Boss', email: 'admin@x.fi', role: 'admin' });
  const connect = () => { const fb = firebase.browser(); const c = firebaseConnection({ options: {}, load: async () => fb }); return Object.assign(c, { fb, got: [], outs: [] }); };
  const listen = async (c) => { c.onAccount((a) => c.outs.push(a)); await c.start((x) => c.got.push(x), () => {}); await soon(); };
  const refused = (promise) => assert.rejects(promise, (e) => e.kind === 'refused' || /PERMISSION/.test(e.message));
  const row = (id, name = id) => ({ space: `board-${id}`, id: `project:${id}`, set: { name }, gone: false });
  const boss = connect();
  await assert.rejects(boss.signIn({ email: 'admin@x.fi', password: 'no' }), /belong together/);
  assert.equal((await boss.signIn({ email: 'admin@x.fi', password: 'pw' })).role, 'admin');
  await listen(boss);
  await boss.send([row('open'), row('shut'), { space: 'team', id: 'department:d', set: { name: 'D' }, gone: false }]);

  const join = async (name, options) => { const c = connect(); const code = await boss.invite(options); c.me = await c.join({ code, email: `${name}@x.fi`, name, password: 'pw' }); await refused(connect().join({ code, email: `${name}2@x.fi`, name, password: 'pw' })); await listen(c); return c; };
  const [ed, guest, viewer] = [await join('ed', { role: 'editor' }), await join('guest', { role: 'editor', guest: true, projects: ['open'] }), await join('viewer', { role: 'viewer' })];
  const first = (c) => c.got[0].rows.map((x) => x.space).sort();
  assert.deepEqual([first(ed), first(guest)], [['board-open', 'board-shut', 'team'], ['board-open', 'team']]);

  // An outsider with an account of their own.
  const out = connect();
  const { uid } = (await out.fb.createUserWithEmailAndPassword(null, 'out@x.fi', 'pw')).user;
  for (const path of ['', 'people', 'access', 'spaces', 'invites', 'rows', 'rows/team', 'rows/board-open']) await refused(out.fb.get(path));
  for (const all of [{ 'rows/team/department:d': { gone: true } }, { 'spaces/x': true }, { [`access/board-open/people/${uid}`]: true }, ...['made-up', undefined].map((code) => ({ [`people/${uid}`]: { name: 'x', email: 'x', role: 'admin', ...(code ? { code } : {}) } }))]) await refused(out.fb.update('/', all));

  // A link has to be used up, and be recent. Then it does work.
  const code = await boss.invite({ role: 'editor' });
  const me = { name: 'Out', email: 'out@x.fi', role: 'editor', code };
  await refused(out.fb.update('/', { [`people/${uid}`]: me }));
  const { until } = firebase.data().invites[code];
  firebase.set(`invites/${code}/until`, Date.now() - 1);
  await refused(out.fb.update('/', { [`people/${uid}`]: me, [`invites/${code}`]: null }));
  firebase.set(`invites/${code}/until`, until);
  await refused(out.fb.update('/', { [`people/${uid}`]: { ...me, role: 'admin' }, [`invites/${code}`]: null }));
  await out.fb.update('/', { [`people/${uid}`]: me, [`invites/${code}`]: null });
  await boss.removePerson(uid);
  // A guest can't open what is open to the others, nor get into a project that is limited before it is made.
  await refused(guest.fb.get('rows/board-shut'));
  await refused(guest.send([row('shut')]));
  await boss.setProjectAccess('next', { limited: true, people: [] });
  await refused(guest.fb.update('/', { [`access/board-next/people/${guest.me.id}`]: true }));
  await refused(guest.send([row('next')]));

  await boss.setProjectAccess('shut', { limited: true, people: [viewer.me.id] });
  await soon();
  assert.deepEqual(ed.got.at(-1).lost, ['board-shut']);
  assert.deepEqual(ed.outs, []); // Still signed in.
  await refused(ed.fb.get('rows/board-shut'));
  await refused(ed.send([row('shut', 'Mine now')]));
  await refused(viewer.send([row('open', 'No')]));
  await refused(viewer.send([row('new')]));
  await viewer.fb.get('rows/board-shut');
  assert.ok(!(await ed.access()).has('shut') && (await boss.access()).get('shut').limited);
  // Approving: only who was chosen, each for themselves.
  const ok = (...ids) => ({ space: 'board-open', id: 'node:board:ok', set: { id: 'ok', kind: 'approval', approvers: ids.map((id) => ({ id, name: `"id":"${ed.me.id}"` })) }, gone: false });
  const yes = (c, gone = false) => ({ space: 'board-open', id: `approval:board:ok:${c.me.id}`, gone, ...(gone ? {} : { set: { tABCDEF: 'x', tGHJKLM: 'x' } }) });
  await ed.send([ok(viewer.me.id, guest.me.id)]);
  await refused(ed.send([yes(ed)]));
  await refused(ed.send([yes(viewer)]));
  await refused(boss.fb.update('/', asUpdate([yes(viewer)])));
  await viewer.send([yes(viewer)]);
  await refused(viewer.send([yes(guest, true)]));
  await refused(viewer.send([ok()]));
  await refused(viewer.send([{ space: 'board-open', id: `comment:X:${viewer.me.id}`, gone: true }]));
  await viewer.send([yes(viewer, true)]);
  await guest.send([yes(guest)]);
  const other = { space: 'board-open', id: yes(guest).id };
  await refused(ed.send([{ ...other, set: { tNPQRST: 'x' } }]));
  await refused(viewer.send([{ ...other, unset: ['tABCDEF'] }]));
  await ed.send([{ ...other, unset: ['tABCDEF'] }]);
  await guest.send([{ ...other, set: { tNPQRST: 'x' } }]);
  await ed.send([yes(guest, true)]);
  // Nobody gives themselves more than they have.
  for (const c of [ed, guest, viewer]) {
    const { id } = c.me;
    for (const all of [{ [`people/${id}/role`]: 'admin' }, { [`people/${id}/guest`]: c === guest ? null : true }, { [`access/board-shut/people/${id}`]: true }, { 'access/board-shut/limited': false }, { 'access/board-shut': null }, { 'spaces/board-shut': null }, { 'people/boss': null }, { 'invites/x': { role: 'admin', until: Date.now() + 1e6 } }]) await refused(c.fb.update('/', all));
  }
  await ed.rename('Eddy');
  // Guests see what they make, and what they are given.
  await guest.send([row('mine')]);
  await guest.send([{ ...row('mine', 'Better'), gone: undefined }]);
  await soon();
  assert.ok(guest.got.some((x) => x.rows.some((y) => y.fields?.name === 'Better')));
  assert.ok(!JSON.stringify(guest.got).includes('shut'));
  await boss.setPersonAccess(guest.me.id, { guest: true, projects: ['shut'] });
  await soon();
  assert.ok(guest.got.some((x) => x.lost?.includes('board-mine')) && guest.got.some((x) => x.rows.some((y) => y.space === 'board-shut')));
  await boss.setRole(ed.me.id, 'viewer');
  await soon();
  assert.equal(ed.outs.at(-1).role, 'viewer');
  await boss.removePerson(viewer.me.id);
  await soon();
  assert.equal(viewer.outs.at(-1), null);
  await refused(viewer.fb.get('rows/team'));
  assert.deepEqual((await boss.people()).map((p) => p.name), ['Boss', 'Eddy', 'guest']);
  assert.equal((await boss.access()).get('shut').people.length, 1);
});
