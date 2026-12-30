import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { accountsIn } from '../server/accounts.js';
import { makeServer } from '../server/app.js';
import { openDatabase } from '../server/database.js';

const saved = {};
globalThis.localStorage = { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = String(v); }, removeItem: (k) => { delete saved[k]; } };
const { serverConnection } = await import('../src/lib/team/server.js');

const database = openDatabase(':memory:');
const accounts = accountsIn(database);
const server = makeServer({ database, origins: ['https://app.example'], files: fileURLToPath(new URL('../docs', import.meta.url)), log: () => {} });
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const address = `http://127.0.0.1:${server.address().port}`;
test.after(() => { server.closeAllConnections(); return server.stop(); });
const api = (method, path, { token, body, headers } = {}) => fetch(`${address}/api/${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body && JSON.stringify(body) });
const password = 'correct horse';
const join = async (role, email) => (await api('POST', 'join', { body: { code: accounts.invite({ role }), email, name: role, password } })).json();
const until = async (is) => { for (let i = 0; i < 100 && !is(); i += 1) await new Promise((done) => { setTimeout(done, 20); }); assert.ok(is()); };

const [admin, editor, viewer] = await Promise.all([join('admin', 'Admin@x.fi'), join('editor', 'e@x.fi'), join('viewer', 'v@x.fi')]);
const change = { space: 'board-p-1', id: 'project:p-1', set: { name: 'One' }, gone: false };

test('Nothing is answered without signing in', async () => {
  for (const [method, path] of [['GET', 'rows'], ['GET', 'me'], ['GET', 'people'], ['GET', 'events'], ['POST', 'changes'], ['POST', 'invites'], ['DELETE', `people/${viewer.account.id}`]]) {
    for (const token of [undefined, 'nonsense']) assert.equal((await api(method, path, { token, body: method === 'GET' ? undefined : {} })).status, 401, `${method} ${path}`);
  }
  assert.equal((await api('GET', 'nothing', { token: admin.token })).status, 404);
});

test('A link works once, and passwords are checked and not kept', async () => {
  const code = accounts.invite({ role: 'editor' });
  assert.equal((await api('POST', 'join', { body: { code, email: 'n@x.fi', name: 'N', password: 'short' } })).status, 400);
  assert.equal((await api('POST', 'join', { body: { code, email: 'e@x.fi', name: 'N', password } })).status, 409);
  const both = await Promise.all([1, 2].map((n) => api('POST', 'join', { body: { code, email: `n${n}@x.fi`, name: 'N', password } })));
  assert.deepEqual(both.map((a) => a.status).sort(), [200, 403]);
  assert.equal((await api('POST', 'join', { body: { code: 'made-up', email: 'q@x.fi', name: 'N', password } })).status, 403);
  assert.equal((await api('POST', 'sign-in', { body: { email: 'admin@X.fi', password } })).status, 200);
  const kept = JSON.stringify(['people', 'sessions', 'codes'].map((t) => database.ask(`SELECT * FROM ${t}`).all()));
  assert.ok(!kept.includes(password) && !kept.includes(admin.token) && !kept.includes(code));
});

test('Guessing a password stops after ten times', async () => {
  const tries = await Promise.all(Array.from({ length: 14 }, () => api('POST', 'sign-in', { body: { email: 'v@x.fi', password: 'wrong' } })));
  assert.equal(tries.filter((a) => a.status === 403).length, 10);
  assert.equal((await api('POST', 'sign-in', { body: { email: 'v@x.fi', password } })).status, 429);
  assert.equal((await api('POST', 'sign-in', { body: { email: 'e@x.fi', password } })).status, 200);
});

test('Everyone does only what they may', async () => {
  const send = (token, body = { changes: [change] }) => api('POST', 'changes', { token, body });
  assert.equal((await send(viewer.token)).status, 403);
  assert.equal((await send(editor.token)).status, 200);
  for (const { token } of [viewer, editor]) {
    assert.equal((await api('POST', 'invites', { token, body: { role: 'admin' } })).status, 403);
    assert.equal((await api('PATCH', `people/${editor.account.id}`, { token, body: { role: 'admin' } })).status, 403);
    assert.equal((await api('POST', `people/${admin.account.id}/reset`, { token, body: {} })).status, 403);
  }
  assert.equal((await api('PATCH', `people/${admin.account.id}`, { token: admin.token, body: { role: 'viewer' } })).status, 409); // The only one.
  assert.equal((await api('POST', 'invites', { token: admin.token, body: { role: 'boss' } })).status, 400);
  assert.ok(!(await (await api('GET', 'people', { token: viewer.token })).text()).includes('password'));
});

test('Only real changes are accepted, all of them or none', async () => {
  const bad = [{ ...change, space: 'team' }, { ...change, space: 'board-p-2' }, { space: '../x', id: 'a:b' }, { space: 'team', id: 'x' }, { ...change, set: { __proto__x: 1 } }, { ...change, set: { constructor: 1 } }, { ...change, set: [] }, { ...change, gone: 1 }, null];
  for (const wrong of bad) assert.equal((await api('POST', 'changes', { token: editor.token, body: { changes: [{ ...change, space: 'board-p-9', id: 'project:p-9' }, wrong] } })).status, 400);
  assert.ok(!database.rows().some((x) => x.id === 'project:p-9'));
  assert.equal((await api('POST', 'changes', { token: editor.token, headers: { 'Content-Type': 'text/plain' }, body: 'x' })).status, 400);
});

test('A project is only for the people who were chosen, whatever they ask', async () => {
  const guest = await (await api('POST', 'join', { body: { code: accounts.invite({ role: 'editor', guest: true, projects: ['p-open'] }), email: 'g@x.fi', name: 'Guest', password } })).json();
  const ed = await (await api('POST', 'sign-in', { body: { email: 'e@x.fi', password } })).json();
  const row = (id, name = id) => ({ space: `board-${id}`, id: `project:${id}`, set: { name }, gone: false });
  const send = async ({ token }, ...changes) => (await api('POST', 'changes', { token, body: { changes } })).status;
  const sees = async ({ token }) => (await (await api('GET', 'rows', { token })).json()).rows.filter((x) => /p-(open|shut)/.test(x.id)).map((x) => x.id.slice(8));
  assert.equal(await send(admin, row('p-open'), row('p-shut')), 200);
  assert.deepEqual([await sees(ed), await sees(guest)], [['p-open', 'p-shut'], ['p-open']]);
  const limit = (token, body) => api('PUT', 'projects/p-shut/access', { token, body });
  assert.equal((await limit(ed.token, { limited: false, people: [] })).status, 403);
  assert.equal((await limit(admin.token, { limited: 'yes', people: [] })).status, 400);
  assert.equal((await limit(admin.token, { limited: true, people: [viewer.account.id] })).status, 200);
  assert.deepEqual([await sees(admin), await sees(viewer), await sees(ed)], [['p-open', 'p-shut'], ['p-open', 'p-shut'], ['p-open']]);
  // Neither changing nor removing it, nor with something allowed next to it.
  for (const c of [{ ...row('p-shut'), gone: undefined }, { ...row('p-shut'), gone: true }, row('p-shut')]) assert.equal(await send(ed, row('p-open', 'Changed'), c), 403);
  assert.ok(!database.rows().some((x) => x.fields.name === 'Changed'));
  // The names of what you can't see are not told either.
  for (const path of ['access', 'events?since=0']) {
    const stop = new AbortController();
    const answer = await fetch(`${address}/api/${path}`, { headers: { Authorization: `Bearer ${ed.token}` }, signal: stop.signal });
    const { value } = await answer.body.getReader().read();
    assert.ok(!new TextDecoder().decode(value).includes('p-shut'), path);
    stop.abort();
  }
  // A guest sees what they make, and nobody can claim what is there.
  assert.equal(await send(guest, row('p-mine')), 200);
  assert.equal(await send(guest, row('p-mine', 'Again')), 200);
  assert.equal(await send(guest, row('p-1')), 403);
  assert.equal((await api('PUT', `people/${guest.account.id}/access`, { token: admin.token, body: { guest: true, projects: ['p-shut'] } })).status, 200);
  assert.deepEqual(await sees(guest), ['p-shut']);
});

test('Only the chosen people approve, each for themselves', async () => {
  const sign = async (email) => (await (await api('POST', 'sign-in', { body: { email, password } })).json());
  const [ed, boss] = [await sign('e@x.fi'), await sign('admin@x.fi')];
  const space = 'board-p-open';
  const node = (approvers) => ({ space, id: 'node:board:ok', set: { id: 'ok', kind: 'approval', approvers: approvers.map((p) => ({ id: p.account.id, name: 'x' })) }, gone: false });
  const by = ({ account }, more = {}) => ({ space, id: `approval:board:ok:${account.id}`, set: { tABC234: '2001-01-01T00:00:00.000Z' }, gone: false, ...more });
  const send = async ({ token }, ...changes) => (await api('POST', 'changes', { token, body: { changes } })).status;
  assert.equal(await send(ed, node([viewer, boss])), 200);
  // Not for someone else, not without being chosen, and not for a node that is not there.
  assert.deepEqual([await send(ed, by(viewer)), await send(boss, by(viewer)), await send(ed, by(ed)), await send(boss, { ...by(boss), id: `approval:board:other:${boss.account.id}` }), await send(boss, { ...by(boss), id: `approval:board:ok:x:${boss.account.id}` })], [403, 403, 403, 403, 403]);
  // Someone who can only view can approve, and nothing else.
  assert.equal(await send(viewer, by(viewer), node([viewer])), 403);
  assert.equal(await send(viewer, by(viewer)), 200);
  const kept = database.rowOf(space, by(viewer).id);
  assert.ok(Date.parse(kept.tABC234) > Date.parse('2026-01-01')); // The time is that of the server.
  assert.equal(await send(viewer, by(boss, { gone: true })), 403);
  assert.equal(await send(boss, by(boss)), 200);
  assert.equal(await send(viewer, by(viewer, { gone: true })), 200);
  // An editor can take approvals away, when a task is opened again, and add nothing while doing so.
  const patch = (more) => ({ space, id: `approval:board:ok:${boss.account.id}`, ...more });
  assert.equal(await send(boss, patch({ set: { tXYZ234: 'now' } })), 200);
  assert.equal(await send(ed, patch({ set: { tNEW234: 'now' }, unset: ['tABC234'] })), 403);
  assert.equal(await send(viewer, patch({ unset: ['tABC234'] })), 403);
  assert.equal(await send(ed, patch({ unset: ['tABC234'] })), 200);
  assert.deepEqual(Object.keys(database.rowOf(space, patch().id)), ['tXYZ234']);
  assert.equal(await send(ed, by(boss, { gone: true })), 200);
  assert.ok(!database.rows().some((x) => x.id.startsWith('approval:')));
});

test('Someone who loses a project loses it while the app is open', async () => {
  const connect = async (email) => { const c = serverConnection({ address }); c.me = await c.signIn({ email, password }); c.got = []; c.names = () => new Set(c.got.at(-1).rows.map((x) => x.space)); await c.start((x) => c.got.push(x), (isOnline) => { c.isOn = isOnline; }); await until(() => c.isOn); return c; };
  const [one, two] = [await connect('admin@x.fi'), await connect('e@x.fi')];
  await one.setProjectAccess('p-open', { limited: true, people: [] });
  await until(() => two.got.at(-1).all && !two.names().has('board-p-open'));
  await one.send([{ space: 'board-p-open', id: 'project:p-open', set: { name: 'Secret' } }]);
  await one.send([{ space: 'team', id: 'template:t', set: { name: 'T' }, gone: false }]);
  await until(() => two.got.at(-1).rows.some((x) => x.id === 'template:t'));
  assert.ok(!JSON.stringify(two.got.at(-1)).includes('Secret'));
  await one.setProjectAccess('p-open', { limited: true, people: [two.me.id] });
  await until(() => two.got.at(-1).all && two.names().has('board-p-open'));
  assert.deepEqual((await two.access()).get('p-open'), { limited: true, people: [two.me.id] });
  one.stop(); two.stop();
});

test('Other websites and other files stay out', async () => {
  const from = async (origin) => (await api('OPTIONS', 'rows', { headers: { Origin: origin } })).headers.get('access-control-allow-origin');
  assert.deepEqual([await from('https://app.example'), await from('https://bad.example')], ['https://app.example', null]);
  const page = await (await fetch(`${address}/`)).text();
  assert.ok(page.includes('name="solmu-connection" content="server"'));
  for (const path of ['/%2e%2e/package.json', '/..%2fserver%2fapp.js', '/.nojekyll', '/%']) assert.ok((await fetch(address + path)).status >= 400, path);
});

test('The app hears what others change, and that it may do something else now', async () => {
  const connect = async (email) => { const c = serverConnection({ address }); Object.assign(c, { me: await c.signIn({ email, password }), got: [], states: [], accounts: [] }); c.onAccount((a) => c.accounts.push(a)); return c; };
  const [one, two] = [await connect('admin@x.fi'), await connect('e@x.fi')];
  for (const c of [one, two]) await c.start((x) => c.got.push(x), (isOnline) => c.states.push(isOnline));
  assert.equal(one.got[0].all, true);
  await until(() => two.states.at(-1) === true);
  await one.send([{ space: 'board-p-1', id: 'project:p-1', set: { name: 'Naïve ✓' } }]);
  await until(() => two.got.at(-1).rows.some((x) => x.fields?.name === 'Naïve ✓'));
  await one.setRole(two.me.id, 'viewer');
  await until(() => two.accounts.at(-1)?.role === 'viewer');
  await assert.rejects(two.send([change]), (e) => e.kind === 'refused' && /view/.test(e.message));
  // A new password ends every other session.
  const code = await one.resetFor(two.me.id);
  const back = await serverConnection({ address }).join({ code, password: 'another password' });
  assert.equal(back.id, two.me.id);
  await assert.rejects(two.people(), (e) => e.kind === 'signed-out');
  await one.removePerson(two.me.id);
  assert.ok(!(await one.people()).some((p) => p.id === two.me.id));
  one.stop(); two.stop();
  await assert.rejects(serverConnection({ address: 'http://127.0.0.1:9' }).signIn({}), (e) => e.kind === 'offline');
});
