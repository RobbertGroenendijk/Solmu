// What is special about Supabase. What every kind of database has to do is in connections.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupText } from '../src/lib/team/supabase-setup.js';
import { supabase as kind, supabaseConnection } from '../src/lib/team/supabase.js';
import { hasPostgres, makeSupabase } from './supabase-double.js';

const skip = !hasPostgres && 'PostgreSQL is not on this computer';
const code = 'first-code-of-the-team-1234';
const boss = { name: 'Boss', email: 'boss@x.fi', password: 'correct horse' };
const until = async (is, what) => { for (let i = 0; i < 300 && !is(); i += 1) await new Promise((done) => { setTimeout(done, 25); }); assert.ok(is(), what); };
const project = (id) => ({ space: `board-${id}`, id: `project:${id}`, set: { name: id }, gone: false });

test('The address and key are read as people paste them, and secret keys are refused', () => {
  const [url, key] = kind.fields;
  assert.equal(url.tidy(' https://abc.supabase.co/rest/v1/ '), 'https://abc.supabase.co');
  assert.equal(url.tidy('https://supabase.com/dashboard/project/abcdefghijklmnopqrst/settings/api-keys'), 'https://abcdefghijklmnopqrst.supabase.co');
  assert.equal(url.check('https://abc.supabase.co'), null);
  for (const bad of ['', 'abc', 'http://abc.supabase.co', 'https://abc.supabase.co/x', 'https://me@abc.co', 'javascript:alert(1)']) assert.ok(url.check(bad), bad);
  const jwt = (role) => `a.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.c`;
  assert.deepEqual([key.check('sb_publishable_a-B_1'), key.check(jwt('anon'))], [null, null]);
  for (const bad of ['sb_secret_abc', jwt('service_role')]) assert.match(key.check(bad), /secret/);
  assert.throws(() => setupText("x'); drop table a; --"));
});

test('A project that is set up', { skip }, async (t) => {
  const supabase = await makeSupabase();
  t.after(supabase.stop);
  const { run } = supabase;
  const connect = () => supabaseConnection(supabase);
  const ask = async (name, body = {}, token = null) => { const r = await fetch(`${supabase.url}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: supabase.key, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, said: await r.json().catch(() => null) }; };
  const signIn = async ({ email, password }) => (await (await fetch(`${supabase.url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: supabase.key }, body: JSON.stringify({ email, password }) })).json()).access_token;
  const listen = async (c) => { const it = { c, rows: [], online: null, outs: [] }; c.onAccount((a) => it.outs.push(a)); await c.start((x) => it.rows.push(...x.rows), (is) => { it.online = is; }); return it; };
  const first = connect();

  await t.test('says what is missing', async () => {
    const say = async (options) => { const r = await kind.test({ ...supabase, ...options }); return [r.isReady, r.hasManager, r.notes.at(-1).text]; };
    assert.match((await say({ url: 'http://127.0.0.1:1' }))[2], /no Supabase project/);
    assert.match((await say({ key: 'sb_publishable_other' }))[2], /does not know this key/);
    assert.match((await say({}))[2], /not run/);
    await assert.rejects(first.join({ code, ...boss }), (e) => e.kind === 'offline' && /not set up/.test(e.message));
    assert.match(await run(setupText(code)), /^(?:.*\n)*Done/);
    assert.deepEqual((await say({})).slice(0, 2), [true, false]);
    assert.match((await kind.test(supabase, 'the-code-of-another-browser')).notes.at(-1).text, /not the one from this browser/);
    assert.equal((await kind.test(supabase, code)).isReady, true);
    supabase.isConfirming = true;
    assert.match((await say({}))[2], /Confirm email is still on/);
    supabase.isConfirming = false;
  });

  await t.test('running the setup again keeps everything', async () => {
    await first.join({ code, ...boss });
    await first.send([project('one')]);
    assert.match(await run(setupText('another-code-another-code')), /Up to date/);
    assert.equal((await ask('solmu_hello', { code: 'another-code-another-code' })).said.isCode, false);
    assert.equal((await kind.test(supabase)).hasManager, true);
    assert.equal((await listen(first)).rows.length, 1);
    first.stop();
  });

  await t.test('strangers and people who are not in the team get nothing', async () => {
    // Every function by its rights.
    assert.equal(await run("select string_agg(proname, ' ') from pg_proc where proname like 'solmu%' and has_function_privilege('anon', oid, 'execute')"), 'solmu_hello');
    assert.equal(await run("select count(*) from pg_proc where pronamespace = 'solmu'::regnamespace and (has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute'))"), '0');
    assert.equal(await run("select has_schema_privilege('authenticated', 'solmu', 'usage') or has_schema_privilege('anon', 'solmu', 'usage')"), 'f');
    assert.equal(await run("select count(*) from pg_class where relnamespace = 'solmu'::regnamespace and relkind = 'r' and (not relrowsecurity or has_table_privilege('authenticated', oid, 'select, insert, update, delete') or has_table_privilege('anon', oid, 'select, insert, update, delete'))"), '0');
    for (const table of ['people', 'rows', 'invites']) await assert.rejects(run(`set role authenticated; select * from solmu.${table}`), (e) => e.code === '42501');

    // Anyone can make an account at Supabase.
    await fetch(`${supabase.url}/auth/v1/signup`, { method: 'POST', headers: { apikey: supabase.key }, body: JSON.stringify({ email: 'out@x.fi', password: 'whatever it is' }) });
    const token = await signIn({ email: 'out@x.fi', password: 'whatever it is' });
    assert.equal((await ask('solmu_me', {}, token)).said, null);
    for (const [name, body] of [['solmu_news', {}], ['solmu_people', {}], ['solmu_access', {}], ['solmu_change', { changes: [project('two')] }], ['solmu_invite', { role: 'admin' }], ['solmu_join', { code: 'made-up', name: 'x' }], ['solmu_rename', { name: 'x' }]]) {
      const r = await ask(name, body, token);
      assert.equal(r.status, 400, name);
      assert.match(r.said.message, /not in this team|used before/);
    }
    await assert.rejects(connect().signIn({ email: 'out@x.fi', password: 'whatever it is' }), /not in this team/);
    const link = JSON.stringify(await run('select * from solmu.invites'));
    assert.ok(!link.includes(code));
  });

  await t.test('only real changes are accepted', async () => {
    const token = await signIn(boss);
    const one = project('one');
    const bad = [{ ...one, space: 'team' }, { ...one, space: 'board-two' }, { space: '../x', id: 'a:b' }, { space: 'team', id: 'x' }, { ...one, set: { __proto__x: 1 } }, { ...one, set: { constructor: 1 } }, { ...one, set: [] }, { ...one, gone: 1 }, { ...one, unset: [1] }, { ...one, unset: 'x' }, null, 'x', [], { ...one, id: `${one.id}\n` }, {}, { ...one, space: 5 }];
    for (const wrong of bad) assert.equal((await ask('solmu_change', { changes: [project('nine'), wrong] }, token)).status, 400, JSON.stringify(wrong));
    for (const changes of [null, {}, 'x']) assert.equal((await ask('solmu_change', { changes }, token)).status, 400);
    assert.equal(await run("select count(*) from solmu.rows where id = 'project:nine'"), '0');
    await assert.rejects(first.setRole((await first.people())[0].id, 'viewer'), /has to manage the team/);
    await assert.rejects(first.removePerson((await first.people())[0].id), /has to manage the team/);
    // Many at the same time come after each other, and none goes missing.
    await Promise.all(Array.from({ length: 12 }, (_, i) => first.send([project(`many-${i}`)])));
    assert.equal(await run("select count(distinct rev) from solmu.rows where id like 'project:many-%'"), '12');
  });

  await t.test('goes on after a lost connection, an old token, and without Realtime', async () => {
    const c = connect();
    await c.join({ code: await first.invite({ role: 'editor' }), email: 'ed@x.fi', name: 'Ed', password: 'correct horse' });
    const ed = await listen(c);
    const saw = (id) => () => ed.rows.some((r) => r.id === `project:${id}`);
    // Quickly, because Realtime says so.
    await new Promise((done) => { setTimeout(done, 400); });
    let since = Date.now();
    await first.send([project('live')]);
    await until(saw('live'));
    assert.ok(Date.now() - since < 2500);
    supabase.expire();
    await first.send([project('old-token')]);
    await until(saw('old-token'));
    supabase.isDown = true;
    supabase.hangUp();
    await assert.rejects(c.send([project('away')]), (e) => e.kind === 'offline');
    await until(() => ed.online === false);
    supabase.isDown = false;
    supabase.hasRealtime = false;
    await until(() => ed.online === true);
    since = Date.now();
    await first.send([project('looked-for')]);
    await until(saw('looked-for'), 'without Realtime');
    supabase.hasRealtime = true;
    c.stop();
    assert.deepEqual(ed.outs, []);
  });

  await t.test('a new password, and an email that has to be confirmed first', async () => {
    globalThis.window = { location: { origin: 'https://app.example', pathname: '/' } };
    const c = connect();
    await c.forgot('ed@x.fi');
    const mail = new URL(supabase.mails.at(-1));
    assert.equal(mail.origin + mail.pathname, 'https://app.example/');
    const link = c.readLink(mail.hash);
    assert.equal(link.what, 'reset');
    assert.equal((await c.join({ code: link.code, password: 'another horse' })).name, 'Ed');
    await assert.rejects(connect().signIn({ email: 'ed@x.fi', password: 'correct horse' }));
    assert.equal(c.readLink('#join=abc'), null);

    // Someone who left can come back with the account they had, with their own password.
    await first.removePerson((await first.people()).find((p) => p.name === 'Ed').id);
    const back = { email: 'ed@x.fi', name: 'Ed again' };
    const invite = await first.invite({ role: 'viewer' });
    await assert.rejects(connect().join({ code: invite, ...back, password: 'not the one' }), /another password/);
    assert.equal((await connect().join({ code: invite, ...back, password: 'another horse' })).role, 'viewer');

    supabase.isConfirming = true;
    const next = { code: await first.invite({ role: 'editor' }), email: 'new@x.fi', name: 'New', password: 'correct horse' };
    await assert.rejects(connect().join(next), /Confirm your email/);
    await run("update auth.users set confirmed = true where email = 'new@x.fi'");
    assert.equal((await connect().join(next)).name, 'New');
    supabase.isConfirming = false;
  });

  await t.test('a big team fetches everything', async () => {
    const many = Array.from({ length: 5000 }, (_, i) => ({ space: 'board-big', id: `node:board:${i}`, set: { name: `Task ${i}`, note: 'x'.repeat(200) }, gone: false }));
    await first.send([project('big')]);
    for (let i = 0; i < many.length; i += 500) await first.send(many.slice(i, i + 500)); // eslint-disable-line no-await-in-loop
    const it = await listen(first);
    assert.equal(it.rows.filter((r) => r.space === 'board-big').length, 5001);
    first.stop();
  });
});
