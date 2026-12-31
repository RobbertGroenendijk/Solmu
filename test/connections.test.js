// What the app expects from any database, whichever kind it is. A new kind is ready when this passes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS } from '../src/lib/team/kinds.js';
import { TEAMS, boss } from './connections.js';
import { hasPostgres } from './supabase-double.js';

const refused = (promise, text) => assert.rejects(promise, (e) => e.kind === 'refused' && (!text || text.test(e.message)));
const until = async (is, what) => { for (let i = 0; i < 200 && !is(); i += 1) await new Promise((done) => { setTimeout(done, 25); }); assert.ok(is(), what); };
const project = (id, name = id) => ({ space: `board-${id}`, id: `project:${id}`, set: { name, list: [{ b: 1, a: null }] }, gone: false });

test('Every kind goes through these tests', () => {
  assert.deepEqual(KINDS.map((k) => k.kind).filter((k) => !TEAMS[k]), hasPostgres ? [] : ['supabase']);
});

for (const [name, makeTeam] of Object.entries(TEAMS)) {
  test(`${name}: a team works together`, async (t) => {
    const team = await makeTeam();
    const all = [];
    t.after(async () => { all.forEach((c) => c.stop()); await team.stop(); });
    /** Opens the app for someone who is signed in: keeps what they have, by space and id. */
    const open = async (connection, me) => {
      const it = { connection, me, has: new Map(), online: null, outs: [], raw: [] };
      connection.onAccount((a) => it.outs.push(a));
      all.push(connection);
      await connection.start(({ all: isAll, rows, lost = [] }) => {
        if (isAll) it.has.clear();
        lost.forEach((space) => [...it.has.keys()].filter((k) => k.startsWith(`${space} `)).forEach((k) => it.has.delete(k)));
        rows.forEach((r) => { it.raw.push(r); if (r.gone) it.has.delete(`${r.space} ${r.id}`); else it.has.set(`${r.space} ${r.id}`, r.fields); });
      }, (is) => { it.online = is; });
      return it;
    };
    const fieldsOf = (who, id) => who.has.get(`board-${id} project:${id}`);
    const send = (who, ...changes) => who.connection.send(changes);

    // Nobody is in before they join.
    const first = team.connect();
    assert.equal(await first.account(), null);
    await refused(first.signIn({ email: 'nobody@x.fi', password: 'wrong password' }), /belong together/);
    const manager = await open(first, await team.first(first));
    assert.deepEqual([manager.me.name, manager.me.email, manager.me.role, manager.me.guest], [boss.name, boss.email, 'admin', false]);
    await send(manager, project('open'), project('shut'), { space: 'team', id: 'department:d', set: { name: 'D' }, gone: false });
    await until(() => manager.has.size === 3, 'your own changes come back');

    // A link works once, and gives what it was made for.
    const join = async (who, options) => {
      const connection = team.connect();
      const code = await first.invite(options);
      assert.match(code, /^[\w-]{20,}$/);
      const me = await connection.join({ code, email: `${who}@x.fi`, name: who, password: 'correct horse' });
      await refused(team.connect().join({ code, email: `${who}2@x.fi`, name: who, password: 'correct horse' }), /used before|too old/);
      assert.deepEqual([me.role, me.guest], [options.role, options.guest === true]);
      return open(connection, me);
    };
    const ed = await join('ed', { role: 'editor' });
    const guest = await join('gus', { role: 'editor', guest: true, projects: ['open'] });
    const vic = await join('vic', { role: 'viewer' });
    assert.deepEqual([ed, guest, vic].map((w) => w.has.size), [3, 2, 3]);
    assert.deepEqual((await vic.connection.people()).map((p) => p.name), ['Boss', 'ed', 'gus', 'vic']);

    // Changes: fields, taking one away, rows that are not there, and removing.
    await send(ed, { ...project('open'), gone: undefined, set: { name: 'Better', extra: { z: 1, a: [] } } });
    await until(() => [manager, ed, guest, vic].every((w) => fieldsOf(w, 'open')?.name === 'Better'));
    assert.equal(JSON.stringify(fieldsOf(vic, 'open').list), '[{"b":1,"a":null}]'); // In the same order.
    assert.equal(JSON.stringify(fieldsOf(vic, 'open').extra), '{"z":1,"a":[]}');
    await send(ed, { space: 'board-open', id: 'project:open', unset: ['extra'] }, { space: 'board-open', id: 'node:board:x', set: { name: 'x' }, gone: false }, { space: 'board-open', id: 'node:board:y', set: { name: 'y' }, gone: false });
    await until(() => [guest, vic].every((w) => w.has.has('board-open node:board:y') && !('extra' in fieldsOf(w, 'open'))));
    await send(manager, { space: 'board-open', id: 'node:board:y', gone: true });
    await until(() => [ed, guest, vic].every((w) => !w.has.has('board-open node:board:y')));

    // Viewers change nothing, but can approve what they were asked to.
    const mine = (who, gone = false) => ({ space: 'board-open', id: `approval:board:ok:${who.me.id}`, gone, ...(gone ? {} : { set: { tABCDEF: 'x' } }) });
    await refused(send(vic, project('open', 'No')));
    await refused(send(vic, project('new')));
    await send(ed, { space: 'board-open', id: 'node:board:ok', set: { kind: 'approval', approvers: [{ id: vic.me.id, name: 'vic' }] }, gone: false });
    await refused(send(ed, mine(ed)));
    await refused(send(ed, mine(vic)));
    await send(vic, mine(vic));
    await until(() => ed.has.get(`board-open ${mine(vic).id}`)?.tABCDEF);
    await refused(send(ed, { ...mine(vic), gone: undefined, set: { tGHJKLM: 'x' } }));
    await send(ed, { ...mine(vic), gone: undefined, set: undefined, unset: ['tABCDEF'] });

    // All of it, or nothing.
    await refused(send(guest, project('mine'), project('shut', 'Mine now')));
    await new Promise((done) => { setTimeout(done, 100); });
    assert.ok(!fieldsOf(manager, 'mine') && fieldsOf(manager, 'shut').name === 'shut');

    // Who sees what.
    await first.setProjectAccess('shut', { limited: true, people: [vic.me.id] });
    await until(() => !fieldsOf(ed, 'shut'), 'losing a project');
    assert.ok(fieldsOf(vic, 'shut') && fieldsOf(manager, 'shut'));
    await refused(send(ed, { space: 'board-shut', id: 'project:shut', set: { name: 'Mine now' } }));
    assert.ok(!(await ed.connection.access()).has('shut'));
    assert.deepEqual((await first.access()).get('shut'), { limited: true, people: [vic.me.id] });
    await send(guest, project('mine'));
    await until(() => fieldsOf(guest, 'mine') && fieldsOf(manager, 'mine'), 'guests see what they make');
    assert.ok(!JSON.stringify(guest.raw).includes('board-shut'));
    await first.setPersonAccess(guest.me.id, { guest: true, projects: ['shut'] });
    await until(() => fieldsOf(guest, 'shut') && !fieldsOf(guest, 'mine') && !fieldsOf(guest, 'open'));
    assert.deepEqual([manager, ed, guest, vic].map((w) => w.outs.length), [0, 0, 0, 0]);

    // Only managers decide about people.
    for (const who of [ed, guest, vic]) {
      const c = who.connection;
      await refused(c.invite({ role: 'admin' }));
      await refused(c.setProjectAccess('open', { limited: true, people: [who.me.id] }));
      await refused(c.setPersonAccess(who.me.id, { guest: false, projects: ['shut'] }));
      await refused(c.setRole(who.me.id, 'admin'));
      await refused(c.removePerson(manager.me.id));
    }
    await ed.connection.rename('Eddy');
    assert.ok((await first.people()).some((p) => p.name === 'Eddy'));
    await first.setRole(ed.me.id, 'viewer');
    await until(() => ed.outs.at(-1)?.role === 'viewer', 'hearing about another role');
    await refused(send(ed, project('open', 'No')));
    await first.removePerson(vic.me.id);
    await until(() => vic.outs.at(-1) === null, 'being removed');
    await assert.rejects(vic.connection.people());
    assert.deepEqual((await first.people()).map((p) => p.name), ['Boss', 'Eddy', 'gus']);

    // Signing out, and coming back.
    ed.connection.stop();
    await ed.connection.signOut();
    assert.equal(await ed.connection.account(), null);
    assert.equal((await team.connect().signIn({ email: 'ed@x.fi', password: 'correct horse' })).name, 'Eddy');
    assert.ok(manager.online && (first.forgot || first.resetFor));
  });
}
