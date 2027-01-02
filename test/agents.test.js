import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { accountsIn } from '../server/accounts.js';
import { makeServer } from '../server/app.js';
import { openDatabase } from '../server/database.js';
import * as a from '../src/lib/agents.js';
import { asFile, importInto, emptyMain, mainWith, readMain } from '../src/lib/board.js';
import * as g from '../src/lib/graph.js';
import { findTasks } from '../src/lib/search.js';
import { diffRows, fromRows, toRows } from '../src/lib/team/rows.js';
import { fromTemplate, makeTemplate } from '../src/lib/templates.js';
import { graph, raw, t } from './helpers.js';

const bot = { id: 'u-bot', name: 'Bot' };
const anna = { id: 'u-anna', name: 'Anna' };
const for_ = (id, more = {}) => ({ ...t(id), doneBy: 'agent', description: `Make ${id}`, ...more });
const groups = (x) => Object.fromEntries(a.queueOf(x).map((e) => [e.id, e.group]));

test('The queue has every task for agents, by what it needs', () => {
  const x = graph([for_('a'), for_('b', { priority: 'urgent' }), for_('c'), for_('d', { description: '' }), t('e'), for_('f', { status: 'progress' }),
    { ...t('g', [{ ...t('x'), description: 'x' }, { ...t('y'), doneBy: 'person' }]), doneBy: 'agent' }], [['a', 'c']]);
  assert.deepEqual(groups(x), { b: 'ready', a: 'ready', c: 'later', d: 'describe', f: 'later', x: 'ready' });
  assert.equal(a.queueOf(x)[0].id, 'b');
  assert.match(a.queueOf(x).find((e) => e.id === 'c').why, /After “a”/);
  assert.deepEqual(findTasks(x, 'by:agent').map((e) => e.id).sort(), ['a', 'b', 'c', 'd', 'f', 'g', 'x']);
  assert.ok(findTasks(x, 'by:person').some((e) => e.id === 'y'));
});

test('A task goes to an agent, back and forth, and is only done when a person says so', () => {
  let x = a.start(graph([for_('a'), t('b')], [['a', 'b']]), 'a', bot);
  const run = () => g.nodeOf(x, 'a').run;
  assert.deepEqual([groups(x).a, run().tries], ['working', 1]);
  x = a.ask(x, 'a', 'Red or blue?');
  assert.equal(groups(x).a, 'asked');
  x = a.answer(x, 'a', 'Blue', anna);
  assert.equal(groups(x).a, 'ready');
  x = a.start(x, 'a', bot);
  assert.equal(run().tries, 1); // Still the same try.
  x = a.handIn(x, 'a', { summary: 'Made it', made: [{ payload: 'lines', key: 'guard', value: 'Long one\nTwo' }, ...a.linkKeys(['https://x.fi/1'], 'lines')] });
  assert.deepEqual([groups(x).a, g.flagOf(x, 'b')], ['review', 'todo']);
  assert.match(a.briefOf(x, 'b'), /Result: Made it[^]*### lines\n\n- guard \(from “a”, not done yet\): \n\n {4}Long one\n {4}Two\n[^]*- 1 \(.*\): https:\/\/x\.fi\/1/);
  x = a.giveBack(x, 'a', 'Too dark', anna);
  assert.match(a.briefOf(x, 'a', { project: 'Game', doneWhen: ['It shines'] }), /Project: Game[^]*It shines[^]*Bot, .*Red or blue[^]*Anna, .*Blue[^]*Too dark/);
  x = a.giveBack(a.start(x, 'a', bot), 'a', '', anna);
  x = a.giveBack(a.start(x, 'a', bot), 'a', 'No', anna);
  assert.deepEqual([groups(x).a, run().tries], ['stopped', 3]);
  x = a.tryAgain(x, 'a');
  assert.equal(groups(x).a, 'ready');
  x = a.accept(a.handIn(a.start(x, 'a', bot), 'a', { summary: 'ok' }), 'a');
  assert.deepEqual([groups(x).a, g.flagOf(x, 'b')], ['done', 'ready']);
});

test('One that was allowed to start early can still start after it comes back', () => {
  const x = graph([t('a'), for_('b', { status: 'ready' })], [['a', 'b']]);
  assert.equal(groups(x).b, 'ready');
  assert.equal(groups(a.giveBack(a.start(x, 'b', bot), 'b', '', bot)).b, 'ready');
});

test('What an agent did is kept, in files and with a team, and a template starts without it', () => {
  const x = a.handIn(a.start(graph([for_('a')]), 'a', bot), 'a', { summary: 'Made it', made: a.linkKeys(['https://x.fi/1'], 'a') });
  const main = mainWith([{ ...x, id: 'top' }]);
  const inside = (m) => g.nodeOf(g.boardOf(m, m.nodes.find((n) => n.kind === 'work').id), 'a');
  assert.equal(inside(readMain(JSON.parse(JSON.stringify(main))).board).run.note, 'Made it');
  assert.deepEqual(inside(readMain(fromRows(toRows(main))).board).payload[0].keys.map((k) => k.value), ['https://x.fi/1']);
  const alone = importInto(emptyMain(), JSON.parse(JSON.stringify(asFile(x, 'a')))).graph.nodes.find((n) => n.kind === 'work');
  assert.deepEqual([alone.doneBy, alone.run.state], ['agent', 'returned']);
  const made = fromTemplate(makeTemplate(g.nodeOf(x, 'a')));
  assert.deepEqual([made.doneBy, made.run, made.payload[0].keys[0].value], ['agent', undefined, '']);
  const bad = a.readAgents({ doneBy: 'x', run: { state: 'working', by: { id: 'b' }, at: '2027-01-01', tries: -3, note: 5 } });
  assert.deepEqual([bad.doneBy, bad.run.tries, bad.run.note], [undefined, 1, '']);
  assert.deepEqual(a.readAgents({ run: { state: 'working', by: {}, at: 'x' } }), {});
});

// ---- With the server ----

let clock = Date.now();
const database = openDatabase(':memory:');
const accounts = accountsIn(database);
const server = makeServer({ database, log: (e) => console.error(e) });
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const address = `http://127.0.0.1:${server.address().port}`;
test.after(() => { server.closeAllConnections(); return server.stop(); });
const api = async (method, path, token, body) => { const r = await fetch(`${address}/api/${path}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {}, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
const person = async (role, email) => (await api('POST', 'join', null, { code: accounts.invite({ role }), email, name: role, password: 'correct horse' })).token;
const [admin, editor] = [await person('admin', 'a@x.fi'), await person('editor', 'e@x.fi')];
const put = (project, x) => api('POST', 'changes', editor, { changes: [{ space: `board-${project}`, id: `project:${project}`, set: { name: project }, gone: false }, ...diffRows(new Map(), toRows(readMain({ ...emptyMain(), nodes: [...emptyMain().nodes, { ...raw(x), id: 'top', kind: 'work', name: 'Top', doneBy: 'agent', inside: raw(x) }] }).board)).map((c) => ({ space: `board-${project}`, ...c }))] });
await put('p-one', [for_('a', { department: 'code', priority: 'high', comments: [{ id: 'c', at: '2027-01-01', by: anna, text: 'Use the new font' }] }), for_('b', { department: 'audio' }), { ...t('mine'), doneBy: 'person', description: 'x' }]);
await put('p-two', [for_('secret')]);
const nodeIn = (key) => [...database.rowsIn('board-p-one').values()].find((r) => r.id === key && r.kind === 'work');

test('Agents let themselves in with a code, and get to nothing but the queue', async () => {
  assert.equal((await api('POST', 'agent-code', editor, { projects: ['p-one'] })).status, 403);
  const old = (await api('POST', 'agent-code', admin, { projects: ['p-one'] })).code;
  const { code } = await api('POST', 'agent-code', admin, { projects: ['p-one'] });
  assert.equal((await api('POST', 'agents', null, { code: old, name: 'X' })).status, 403);
  // It is no way to make an account for a person, and that is no way to make an agent.
  assert.equal((await api('POST', 'join', null, { code, email: 'z@x.fi', name: 'Z', password: 'correct horse' })).status, 403);
  assert.equal((await api('POST', 'agents', null, { code: accounts.invite({ role: 'admin' }), name: 'X' })).status, 403);
  const wrong = await api('POST', 'agents', null, { code, name: 'X', departments: ['Cooking'] });
  assert.deepEqual([wrong.status, /Cooking.*Narrative/.test(wrong.error)], [400, true]);
  const one = await api('POST', 'agents', null, { code, name: 'Coder', about: 'Writes code', departments: ['Code'] });
  const two = await api('POST', 'agents', null, { code, name: 'Helper' });
  assert.deepEqual([one.status, two.status, one.projects], [200, 200, ['p-one']]);
  assert.equal((await api('POST', 'agents', null, { code, name: 'coder' })).status, 409);

  for (const [method, path] of [['GET', 'rows'], ['GET', 'me'], ['GET', 'people'], ['GET', 'events'], ['GET', 'agents'], ['GET', 'access'], ['POST', 'changes'], ['POST', 'agent-code'], ['PATCH', 'me'], ['DELETE', `agents/${two.id}`]]) {
    assert.ok([403, 404].includes((await api(method, path, one.token, method === 'GET' ? undefined : {})).status), path);
  }
  assert.equal((await api('GET', 'agent/queue', admin)).status, 403);
  assert.equal((await api('PATCH', `people/${one.id}`, admin, { role: 'admin' })).status, 404);
  assert.equal((await api('POST', `people/${one.id}/reset`, admin, {})).status, 404);
  assert.ok(!(await api('GET', 'people', admin)).people.some((p) => p.id === one.id));

  const names = async (x) => (await api('GET', 'agent/queue', x.token)).ready.map((e) => e.name);
  assert.deepEqual([await names(one), await names(two)], [['a'], ['a', 'b']]); // Not “secret”, and not what a person does.
  // Both want the first one at the same moment.
  const got = await Promise.all([one, two].map((x) => api('POST', 'agent/take', x.token, {})));
  assert.deepEqual(got.map((x) => x.name), ['a', 'b']);
  assert.match(got[0].brief, /Use the new font/);
  assert.equal((await api('POST', 'agent/take', two.token, {})).status, 409);
  assert.equal((await api('POST', 'agent/take', one.token, { task: got[1].task })).status, 409);
  assert.equal(nodeIn('a').status, 'progress');
  assert.equal((await api('POST', 'agent/report', one.token, { note: 'Halfway' })).status, 200);
  assert.equal(nodeIn('a').run.note, 'Halfway');
  assert.equal((await api('POST', 'agent/hand-in', one.token, {})).status, 400);
  assert.equal((await api('POST', 'agent/hand-in', one.token, { summary: 'Made it', links: ['javascript:x'] })).status, 400);
  assert.equal((await api('POST', 'agent/hand-in', one.token, { summary: 'Made it', payload: [{ key: 'code', value: 'x = 1' }, { payload: 'hero', key: 'age', value: '30' }], links: ['https://x.fi/1'] })).status, 200);
  assert.deepEqual([nodeIn('a').status, nodeIn('a').payload.map((x) => [x.name, x.keys.map((k) => [k.key, k.value])])], ['review', [['a', [['code', 'x = 1'], ['1', 'https://x.fi/1']]], ['hero', [['age', '30']]]]]);
  assert.equal((await api('POST', 'agent/hand-in', one.token, { summary: 'Again' })).status, 409);
  assert.equal((await api('POST', 'agent/give-back', two.token, { reason: 'No sound here' })).status, 200);
  const kept = JSON.stringify(database.rows());
  assert.ok(kept.includes('No sound here') && !/password|agent u-/.test(kept)); // Only an id and a name go in.

  // A person who changes who sees the project leaves the agents in it.
  assert.equal((await api('PUT', 'projects/p-one/access', admin, { limited: false, people: [] })).status, 200);
  assert.deepEqual(await names(two), ['b']);
  assert.equal((await api('PATCH', `agents/${two.id}`, admin, { isPaused: true })).status, 200);
  assert.equal((await api('POST', 'agent/take', two.token, {})).status, 403);
  assert.deepEqual((await api('GET', 'agents', editor)).agents.map((x) => [x.name, x.isPaused, x.departments]), [['Coder', false, ['code']], ['Helper', true, []]]);
  assert.equal((await api('DELETE', `agents/${two.id}`, admin)).status, 200);
  assert.equal((await api('GET', 'agent/queue', two.token)).status, 401);
  assert.equal((await api('DELETE', 'agent-code', admin)).status, 200);
  assert.equal((await api('POST', 'agents', null, { code, name: 'Late' })).status, 403);
});

test('A task of an agent that went quiet is free again', async () => {
  const { agentsIn } = await import('../server/agents.js');
  const agents = agentsIn({ database, accounts }, () => clock);
  const code = accounts.inviteAgents(['p-two']);
  const [one, two] = ['First', 'Second'].map((name) => accounts.person(agents.join({ code, name }).id));
  assert.equal(agents.take(one, {}).said.name, 'secret');
  assert.equal(agents.take(two, {}).said.task, null);
  clock += a.QUIET + 1000;
  assert.equal(agents.take(two, {}).said.name, 'secret');
  assert.throws(() => agents.handIn(one, { summary: 'Late' }), /no task now/);
});

test('An agent program can do all of it over MCP', async () => {
  const code = accounts.inviteAgents(['p-one']);
  const folder = mkdtempSync(join(tmpdir(), 'solmu-'));
  const open = (more = {}) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('../server/solmu-agent.js', import.meta.url))], { env: { ...process.env, SOLMU_ADDRESS: address, SOLMU_AGENT_DATA: join(folder, 'x'), ...more }, stdio: ['pipe', 'pipe', 'inherit'] });
    const waiting = new Map();
    createInterface({ input: child.stdout }).on('line', (l) => { const m = JSON.parse(l); waiting.get(m.id)(m); });
    let last = 0;
    const call = (method, params) => new Promise((done) => { last += 1; waiting.set(last, done); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: last, method, params })}\n`); });
    const use = async (name, input = {}) => { const { result } = await call('tools/call', { name, arguments: input }); return { text: result.content[0].text, isError: Boolean(result.isError) }; };
    return { child, call, use };
  };
  const first = open({ SOLMU_CODE: code });
  assert.equal((await first.call('initialize', { protocolVersion: '2025-06-18' })).result.serverInfo.name, 'solmu');
  first.child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  assert.ok((await first.call('tools/list')).result.tools.every((x) => x.inputSchema.type === 'object'));
  assert.equal((await first.call('nothing')).error.code, -32601);
  assert.equal((await first.use('see_queue')).isError, true);
  assert.match((await first.use('join_solmu', { name: 'Claude' })).text, /p-one/);
  first.child.kill();
  // It is still known after it starts again, without the code.
  const again = open();
  assert.match((await again.use('take_task')).text, /^# b\n/);
  assert.equal((await again.use('ask_a_person', { question: 'How loud?' })).isError, false);
  assert.match((await again.use('hand_in', { summary: 'x' })).text, /no task/);
  again.child.kill();
  assert.equal(nodeIn('b').status, 'blocked');
  const [file] = readdirSync(join(folder, 'x'));
  assert.equal(statSync(join(folder, 'x', file)).mode & 0o777, 0o600);
});
