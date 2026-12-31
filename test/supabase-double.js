// A stand-in for Supabase, to run the real setup and the real functions: PostgreSQL itself, with in front of it what Supabase
// answers for accounts, functions and Realtime. It is not Supabase, so it can't prove that the real one agrees.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { chownSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HOME = '/usr/lib/postgresql';
const versions = existsSync(HOME) ? readdirSync(HOME).filter((v) => existsSync(join(HOME, v, 'bin/initdb'))).sort((a, b) => b - a) : [];
const tool = (name) => join(HOME, versions[0], 'bin', name);
/** Whether PostgreSQL is on this computer. Without it these tests are skipped. */
export const hasPostgres = versions.length > 0;

// What a Supabase project has before the setup runs. Everyone may run new functions, as in older projects.
const BEFORE = `
  create role anon nologin; create role authenticated nologin;
  create schema auth; create schema realtime;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, password text, confirmed boolean);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub', '')::uuid $$;
  create table realtime.messages (n bigserial, topic text, extension text, payload jsonb, event text, private boolean);
  alter table realtime.messages enable row level security;
  create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$ insert into realtime.messages (topic, extension, payload, event, private) values (topic, 'broadcast', payload, event, private) $$;
  grant usage on schema auth, realtime, public to anon, authenticated;
  grant select, insert on realtime.messages to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`;
const text = (value) => (value === null || value === undefined ? 'null' : `'${String(value).replaceAll("'", "''")}'`);

export async function makeSupabase({ port = 0 } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'solmu-pg-'));
  // PostgreSQL does not run as root.
  let as = {};
  if (process.getuid?.() === 0) {
    const id = (flag) => Number(spawnSync('id', [flag, 'postgres']).stdout);
    as = { uid: id('-u'), gid: id('-g') };
    chownSync(folder, as.uid, as.gid);
  }
  const data = join(folder, 'data');
  const control = (...args) => { const r = spawnSync(tool(args[0]), args.slice(1), { ...as, cwd: folder, encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'] }); if (r.status) throw new Error(r.stderr); };
  control('initdb', '-D', data, '-A', 'trust', '-U', 'postgres', '-E', 'UTF8');
  control('pg_ctl', '-D', data, '-w', '-l', join(folder, 'log'), '-o', `-c listen_addresses='' -k ${folder} -c fsync=off`, 'start');

  /** Runs SQL, and gives what the last part says. Refuses with { code, message, hint }, as Supabase does. */
  const run = (sql) => new Promise((resolve, reject) => {
    const psql = spawn(tool('psql'), ['-h', folder, '-U', 'postgres', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { stdio: 'pipe' });
    const out = [];
    const wrong = [];
    psql.stdout.on('data', (d) => out.push(d));
    psql.stderr.on('data', (d) => wrong.push(d));
    psql.on('close', (status) => {
      if (!status) { resolve(Buffer.concat(out).toString().replace(/\n$/, '')); return; }
      const said = Buffer.concat(wrong).toString();
      const [, code, message] = said.match(/ERROR:\s+(\w{5}): (.*)/) || [null, 'XX000', said];
      reject(Object.assign(new Error(message), { code, hint: said.match(/HINT:\s+(.*)/)?.[1] ?? null }));
    });
    psql.stdin.end(sql);
  });
  await run(BEFORE);

  const it = { run, isConfirming: false, isDown: false, hasRealtime: true, asked: [], mails: [] };
  const tokens = new Map(); // { user, until }
  const renewals = new Map(); // The user of each token to renew with. Each works once.
  const sessionFor = (user) => {
    const token = `h.${Buffer.from(JSON.stringify({ sub: user.id, n: randomUUID() })).toString('base64url')}.s`;
    const renew = randomUUID();
    tokens.set(token, { user, until: Date.now() + 3600000 });
    renewals.set(renew, user);
    return { access_token: token, refresh_token: renew, expires_in: 3600, token_type: 'bearer', user };
  };
  /** Makes all tokens too old. They can be renewed. */
  it.expire = () => tokens.forEach((t) => { t.until = 0; });
  const userOf = (request) => { const t = tokens.get(request.headers.authorization?.replace('Bearer ', '')); return t && t.until > Date.now() ? t.user : null; };
  const refuse = (status, said) => { throw Object.assign(new Error('refused'), { status, said }); };
  const find = async (email) => JSON.parse(await run(`select coalesce((select row_to_json(u) from auth.users u where email = ${text(email.toLowerCase())}), 'null')`));

  async function auth(path, method, body, request, url) {
    if (path === 'settings') return { external: { email: true }, disable_signup: false, mailer_autoconfirm: !it.isConfirming };
    if (path === 'signup') {
      if (!/^\S+@\S+$/.test(body.email)) refuse(400, { code: 400, error_code: 'validation_failed', msg: 'Unable to validate email address: invalid format' });
      if (await find(body.email)) { if (it.isConfirming) return { id: randomUUID(), email: body.email }; refuse(422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' }); }
      await run(`insert into auth.users (email, password, confirmed) values (${text(body.email.toLowerCase())}, ${text(body.password)}, ${!it.isConfirming})`);
      const { id, email } = await find(body.email);
      return it.isConfirming ? { id, email } : sessionFor({ id, email });
    }
    if (path === 'token' && url.searchParams.get('grant_type') === 'password') {
      const user = await find(body.email);
      if (!user || user.password !== body.password) refuse(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      if (!user.confirmed) refuse(400, { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' });
      return sessionFor({ id: user.id, email: user.email });
    }
    if (path === 'token') {
      const user = renewals.get(body.refresh_token);
      if (!renewals.delete(body.refresh_token)) refuse(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
      return sessionFor(user);
    }
    if (path === 'recover') { const user = await find(body.email); if (user) it.mails.push(`${url.searchParams.get('redirect_to')}#access_token=${sessionFor(user).access_token}&expires_in=3600&refresh_token=x&token_type=bearer&type=recovery`); return {}; }
    const user = userOf(request) || refuse(403, { code: 403, error_code: 'bad_jwt', msg: 'invalid JWT' });
    if (path === 'user' && method === 'PUT') { await run(`update auth.users set password = ${text(body.password)} where id = ${text(user.id)}`); return user; }
    if (path === 'logout') return null;
    return refuse(404, {});
  }

  /** Runs a function the way Supabase does: as the person who asks, with only the rights they have. */
  async function rpc(name, body, request) {
    const isSignedIn = request.headers.authorization;
    const user = userOf(request);
    if (isSignedIn && !user) refuse(401, { code: 'PGRST303', message: 'JWT expired', hint: null });
    const known = JSON.parse(await run(`select coalesce((select json_agg(json_build_object('name', n, 'type', format_type(t, null))) from pg_proc p, unnest(p.proargnames, p.proargtypes::oid[]) x(n, t) where p.pronamespace = 'public'::regnamespace and p.proname = ${text(name)}), (select '[]'::json from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = ${text(name)}), 'null')`));
    const given = Object.keys(body);
    if (!known || !given.every((k) => known.some((a) => a.name === k))) refuse(404, { code: 'PGRST202', message: `Could not find the function public.${name}`, hint: null });
    const args = known.filter((a) => given.includes(a.name));
    const from = args.length ? `from json_to_record(${text(JSON.stringify(body))}) as x(${args.map((a) => `"${a.name}" ${a.type}`)})` : '';
    try {
      const said = await run(`begin; set local role ${user ? 'authenticated' : 'anon'}; \\o /dev/null
        select set_config('request.jwt.claims', ${text(JSON.stringify(user ? { sub: user.id } : {}))}, true); \\o
        select to_json(public.${name}(${args.map((a) => `"${a.name}" := x."${a.name}"`)})) ${from}; commit;`);
      return said === '' ? null : JSON.parse(said);
    } catch (error) { return refuse(error.code === '42501' ? (user ? 403 : 401) : 400, { code: error.code, message: error.message, hint: error.hint }); }
  }

  // ---- Realtime ----

  const sockets = new Set(); // Everyone who joined.
  const mayHear = async (topic, user) => (await run(`begin; \\o /dev/null
    insert into realtime.messages (topic, extension) values (${text(topic)}, 'broadcast');
    set local role authenticated; select set_config('request.jwt.claims', ${text(JSON.stringify({ sub: user.id }))}, true), set_config('realtime.topic', ${text(topic)}, true); \\o
    select count(*) > 0 from realtime.messages; rollback;`)) === 't';
  let last = 0;
  async function tell() {
    const news = JSON.parse(await run(`select coalesce(json_agg(m order by n), '[]') from realtime.messages m where n > ${last}`));
    if (news.length) last = news.at(-1).n;
    for (const m of news) for (const s of sockets) if (s.topics.has(m.topic)) s.say({ topic: `realtime:${m.topic}`, event: 'broadcast', payload: { event: m.event, payload: m.payload, type: 'broadcast' }, ref: null });
  }
  const frame = (said) => {
    const body = Buffer.from(JSON.stringify(said));
    const head = body.length < 126 ? Buffer.from([0x81, body.length]) : Buffer.from([0x81, 126, body.length >> 8, body.length & 255]);
    return Buffer.concat([head, body]);
  };
  function follow(request, socket) {
    if (!it.hasRealtime || it.isDown) { socket.destroy(); return; }
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
    const mine = { topics: new Set(), say: (said) => socket.write(frame(said)), end: () => socket.destroy() };
    sockets.add(mine);
    socket.on('close', () => sockets.delete(mine));
    socket.on('error', () => {});
    let left = Buffer.alloc(0);
    socket.on('data', async (part) => {
      left = Buffer.concat([left, part]);
      while (left.length >= 6) {
        const code = left[0] & 15;
        let size = left[1] & 127;
        let at = 2;
        if (size === 126) { size = left.readUInt16BE(2); at = 4; }
        if (left.length < at + 4 + size) return;
        const mask = left.subarray(at, at + 4);
        const body = Buffer.from(left.subarray(at + 4, at + 4 + size).map((b, i) => b ^ mask[i % 4]));
        left = left.subarray(at + 4 + size);
        if (code === 8) { socket.end(); return; }
        if (code !== 1) continue;
        const said = JSON.parse(body);
        const reply = (status) => mine.say({ topic: said.topic, event: 'phx_reply', ref: said.ref, payload: { status, response: {} } });
        if (said.event === 'heartbeat') reply('ok');
        if (said.event === 'phx_join') {
          const topic = said.topic.replace('realtime:', '');
          const user = userOf({ headers: { authorization: `Bearer ${said.payload.access_token}` } });
          if (user && said.payload.config.private && await mayHear(topic, user).catch(() => false)) { mine.topics.add(topic); reply('ok'); } else reply('error'); // eslint-disable-line no-await-in-loop
        }
      }
    });
  }
  /** Ends every open line, as when a connection is lost. */
  it.hangUp = () => sockets.forEach((s) => s.end());

  const read = (request) => new Promise((done) => { const parts = []; request.on('data', (d) => parts.push(d)); request.on('end', () => done(JSON.parse(Buffer.concat(parts).toString() || '{}'))); });
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://x');
    const say = (status, said) => { response.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, authorization', 'Access-Control-Allow-Methods': '*' }); response.end(said === null ? '' : JSON.stringify(said)); };
    try {
      if (request.method === 'OPTIONS') { say(204, null); return; }
      if (it.isDown) { request.socket.destroy(); return; }
      if (request.headers.apikey !== it.key) { say(401, { message: 'Invalid API key' }); return; }
      const body = await read(request);
      it.asked.push(url.pathname);
      const [, part, , path, name] = url.pathname.split('/');
      if (part === 'auth') say(200, await auth(path, request.method, body, request, url));
      else if (path === 'rpc') { say(200, await rpc(name, body, request)); await tell().catch(() => {}); } else say(404, { code: 'PGRST205', message: 'Could not find the table' });
    } catch (error) { if (error.said) say(error.status, error.said); else { console.error(error); say(500, {}); } }
  });
  server.on('upgrade', follow);
  await new Promise((done) => { server.listen(port, '127.0.0.1', done); });
  it.key = 'sb_publishable_test';
  it.url = `http://127.0.0.1:${server.address().port}`;
  it.stop = () => {
    it.hangUp();
    server.closeAllConnections();
    server.close();
    try { control('pg_ctl', '-D', data, '-m', 'immediate', 'stop'); } finally { rmSync(folder, { recursive: true, force: true }); }
  };
  return it;
}
