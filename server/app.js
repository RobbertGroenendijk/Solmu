// What the server answers. It checks who is asking and whether they may, because the app in a browser can be changed by
// anyone. See guide/server.md for how to run it.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { Refused, accountsIn, asAccount } from './accounts.js';

const MOST_BYTES = 8 * 1024 * 1024;
const MOST_CHANGES = 1000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const refuse = (status, text) => { throw new Refused(status, text); };

const isPlain = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isField = (name) => /^[a-zA-Z]{1,30}$/.test(name) && !(name in {});
/** Only what a change is made of, or it is refused. What the fields say is up to the app, which trusts nothing it reads. */
function readChange(raw) {
  const isGood = isPlain(raw) && /^[\w-]{1,100}$/.test(raw.space) && /^[a-z]+:[\w:~-]{1,200}$/.test(raw.id)
    && [undefined, true, false].includes(raw.gone)
    && (raw.set === undefined || (isPlain(raw.set) && Object.keys(raw.set).every(isField)))
    && (raw.unset === undefined || (Array.isArray(raw.unset) && raw.unset.every((f) => typeof f === 'string' && isField(f))));
  if (!isGood) refuse(400, 'That is not a change.');
  return { space: raw.space, id: raw.id, set: raw.set, unset: raw.unset, gone: raw.gone };
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    request.on('data', (part) => {
      size += part.length;
      if (size > MOST_BYTES) { reject(new Refused(413, 'That is too much at once.')); request.destroy(); } else parts.push(part);
    });
    request.on('error', reject);
    request.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(parts).toString() || '{}');
        if (!isPlain(body)) throw new Error();
        resolve(body);
      } catch { reject(new Refused(400, 'That can’t be read.')); }
    });
  });
}

/**
 * database: from openDatabase(). origins: other addresses that serve the app, such as https://name.github.io.
 * files: the folder with the built app, or null to only answer /api.
 */
export function makeServer({ database, origins = [], files = null, log = console.error }) {
  const accounts = accountsIn(database);
  const open = new Set(); // Everyone who listens: { response, person }.
  const sendTo = (listener, message) => listener.response.write(`data: ${JSON.stringify(message)}\n\n`);
  const drop = (id) => open.forEach((l) => { if (l.person === id) l.response.end(); });
  const beat = setInterval(() => open.forEach((l) => l.response.write(': still here\n\n')), 25000);
  beat.unref();

  const answers = {
    'POST sign-in': { isOpen: true, run: async ({ body }) => accounts.signIn(body) },
    'POST join': { isOpen: true, run: async ({ body }) => { const r = await accounts.join(body); drop(r.account.id); return r; } },
    'POST sign-out': { run: ({ token }) => { accounts.signOut(token); return {}; } },
    'GET me': { run: ({ me }) => ({ account: asAccount(me) }) },
    'PATCH me': { run: ({ me, body }) => ({ account: accounts.rename(me.id, body.name) }) },
    'GET rows': { run: () => ({ rev: database.lastRev(), rows: database.rows() }) },
    'POST changes': {
      needs: 'editor',
      run: ({ body }) => {
        if (!Array.isArray(body.changes) || body.changes.length > MOST_CHANGES) refuse(400, 'That is not a list of changes.');
        const { rev, rows } = database.change(body.changes.map(readChange));
        if (rows.length) open.forEach((l) => sendTo(l, { rev, rows }));
        return { rev };
      },
    },
    'GET people': { run: () => ({ people: accounts.people() }) },
    'POST invites': { needs: 'admin', run: ({ body }) => ({ code: accounts.invite(body.role) }) },
    'POST people/*/reset': { needs: 'admin', run: ({ id }) => ({ code: accounts.resetFor(id) }) },
    // Their app connects again after this, and finds out what they may do now.
    'PATCH people/*': { needs: 'admin', run: ({ id, body }) => { accounts.setRole(id, body.role); drop(id); return {}; } },
    'DELETE people/*': { needs: 'admin', run: ({ id }) => { accounts.remove(id); drop(id); return {}; } },
  };
  const may = (role, needs) => !needs || role === 'admin' || role === needs;

  function listen(request, response, me, since) {
    response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    const listener = { response, person: me.id };
    const last = database.lastRev();
    // Someone who knows more than there is, saw a database that was put back since.
    if (since > last) sendTo(listener, { reload: true });
    else sendTo(listener, { rev: last, rows: database.rows(since) });
    open.add(listener);
    response.on('close', () => open.delete(listener));
  }

  async function answerApi(request, response, url) {
    const path = url.pathname.slice('/api/'.length);
    const token = request.headers.authorization?.replace(/^Bearer /, '');
    const [, id] = path.match(/^people\/([\w-]+)/) || [];
    const answer = path === 'events' ? { run: null } : answers[`${request.method} ${path.replace(/^people\/[\w-]+/, 'people/*')}`];
    if (!answer) refuse(404, 'There is nothing here.');
    const me = answer.isOpen ? null : accounts.whose(token) || refuse(401, 'Sign in first.');
    if (path === 'events') { listen(request, response, me, Number(url.searchParams.get('since')) || 0); return; }
    if (!may(me?.role, answer.needs)) refuse(403, answer.needs === 'admin' ? 'Only someone who manages the team can do that.' : 'You can view this, but not change it.');
    const said = Buffer.from(JSON.stringify(await answer.run({ me, id, token, body: request.method === 'GET' ? {} : await readBody(request) })));
    const isSmall = said.length < 2000 || !/\bgzip\b/.test(request.headers['accept-encoding']);
    response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(isSmall ? {} : { 'Content-Encoding': 'gzip' }) });
    response.end(isSmall ? said : gzipSync(said));
  }

  function answerFile(request, response, url) {
    if (!files || !['GET', 'HEAD'].includes(request.method)) refuse(404, 'There is nothing here.');
    let path;
    try { path = normalize(join(files, decodeURIComponent(url.pathname))); } catch { refuse(400, 'That is not an address.'); }
    if (path === normalize(files) || path === normalize(files) + sep) path = join(files, 'index.html');
    if (!path.startsWith(normalize(files) + sep) || !TYPES[extname(path)] || !statSync(path, { throwIfNoEntry: false })?.isFile()) refuse(404, 'There is nothing here.');
    response.writeHead(200, { 'Content-Type': TYPES[extname(path)], 'Cache-Control': 'no-cache' });
    if (request.method === 'HEAD') { response.end(); return; }
    // This tells the app that there is a server here, so the same build works with and without one.
    if (path.endsWith('index.html')) response.end(readFileSync(path, 'utf8').replace('</head>', '<meta name="solmu-connection" content="server"></head>'));
    else createReadStream(path).pipe(response);
  }

  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://solmu');
      response.setHeader('X-Content-Type-Options', 'nosniff');
      response.setHeader('X-Frame-Options', 'DENY');
      response.setHeader('Referrer-Policy', 'no-referrer');
      if (origins.includes(request.headers.origin)) {
        response.setHeader('Access-Control-Allow-Origin', request.headers.origin);
        response.setHeader('Vary', 'Origin');
        if (request.method === 'OPTIONS') {
          response.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' });
          response.end();
          return;
        }
      }
      if (url.pathname.startsWith('/api/')) await answerApi(request, response, url);
      else answerFile(request, response, url);
    } catch (error) {
      if (!(error instanceof Refused)) log(error);
      if (response.headersSent) { response.end(); return; }
      response.writeHead(error.status || 500, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: error.status ? error.message : 'The server has a problem.' }));
    }
  });
  server.on('close', () => clearInterval(beat));
  /** Also ends the open lines of everyone who listens. */
  server.stop = () => new Promise((done) => { open.forEach((l) => l.response.end()); server.close(done); server.closeIdleConnections(); });
  return server;
}
