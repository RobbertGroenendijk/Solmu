// What the server answers. It checks who is asking and whether they may, because the app in a browser can be changed by
// anyone. See guide/server.md for how to run it.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { AGENT, Refused, accountsIn, asAccount } from './accounts.js';
import { agentsIn } from './agents.js';
import { maySee } from '../src/lib/team/access.js';

const MOST_BYTES = 8 * 1024 * 1024;
const MOST_CHANGES = 1000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const refuse = (status, text) => { throw new Refused(status, text); };

const isPlain = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isField = (name) => /^[a-zA-Z][a-zA-Z0-9]{0,29}$/.test(name) && !(name in {});
/**
 * Checks approvals, and gives them the time it is here: only the person it is about can approve, and only when the node says
 * so. `rowOf` gives the fields of a row that is there. See src/lib/approval.js.
 */
function checkApprovals(changes, me, rowOf) {
  const made = new Map(); // Nodes that are in the same message.
  return changes.map((c) => {
    if (c.id.startsWith('node:') && c.set?.approvers) made.set(`${c.space} ${c.id}`, c.set.approvers);
    if (!c.id.startsWith('approval:') || c.gone) return c;
    const [, board, node, person, ...more] = c.id.split(':');
    const place = `node:${board}:${node}`;
    if (!Object.keys(c.set || {}).length && c.gone === undefined) return { ...c, set: undefined }; // Only takes something away.
    const approvers = made.get(`${c.space} ${place}`) || rowOf(c.space, place)?.approvers;
    if (more.length || person !== me.id || !Array.isArray(approvers) || !approvers.some((p) => p?.id === me.id)) refuse(403, 'Only the people who were chosen can approve this, each for themselves.');
    const at = new Date().toISOString();
    return { ...c, set: Object.fromEntries(Object.keys(c.set || {}).map((task) => [task, at])) };
  });
}

/** Only what a change is made of, or it is refused. What the fields say is up to the app, which trusts nothing it reads. */
function readChange(raw) {
  const isGood = isPlain(raw) && (raw.space === 'team' ? /^(department|template):[\w-]{1,200}$/ : /^(project|board|node|wire|box|comment|history|approval):[\w:~-]{1,200}$/).test(raw.id)
    && (raw.space === 'team' || /^board-[\w-]{1,90}$/.test(raw.space)) && (!raw.id.startsWith('project:') || raw.space === `board-${raw.id.slice(8)}`)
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
  const agents = agentsIn({ database, accounts });
  const open = new Set(); // Everyone who listens: { response, person, view }.
  const sendTo = (listener, message) => listener.response.write(`data: ${JSON.stringify(message)}\n\n`);
  const projectOf = (space) => space.slice('board-'.length);
  /** Which spaces someone sees, as a function. */
  const sightOf = (person, access = accounts.allAccess()) => (space) => space === 'team' || maySee(person, access.get(projectOf(space)));
  /** Tells everyone who sees other projects now to get everything again. */
  const look = () => {
    const access = accounts.allAccess();
    for (const l of open) {
      const person = accounts.person(l.person);
      const view = person && accounts.viewOf(person, access);
      if (person && view !== l.view) { l.view = view; sendTo(l, { reload: true }); }
    }
  };
  /** Tells everyone who sees it what changed. */
  const tell = ({ rev, rows }) => {
    const now = accounts.allAccess();
    for (const l of rows.length ? open : []) {
      const person = accounts.person(l.person);
      const theirs = person ? rows.filter((r) => sightOf(person, now)(r.space)) : [];
      if (theirs.length) sendTo(l, { rev, rows: theirs });
    }
  };
  /** What an agent does to a task: changes it, and answers the agent. */
  const act = (what) => ({ needs: AGENT, run: ({ me, body }) => { const { done, said } = agents[what](me, body); if (done) tell(done); return said; } });
  const drop = (id) => open.forEach((l) => { if (l.person === id) l.response.end(); });
  const beat = setInterval(() => open.forEach((l) => l.response.write(': still here\n\n')), 25000);
  beat.unref();

  const answers = {
    'POST sign-in': { isOpen: true, run: async ({ body }) => accounts.signIn(body) },
    'POST join': { isOpen: true, run: async ({ body }) => { const r = await accounts.join(body); drop(r.account.id); return r; } },
    'POST sign-out': { run: ({ token }) => { accounts.signOut(token); return {}; } },
    'GET me': { run: ({ me }) => ({ account: asAccount(me) }) },
    'PATCH me': { run: ({ me, body }) => ({ account: accounts.rename(me.id, body.name) }) },
    'GET rows': { run: ({ me }) => { const sees = sightOf(me); return { rev: database.lastRev(), view: accounts.viewOf(me), rows: database.rows().filter((r) => sees(r.space)) }; } },
    'POST changes': {
      run: ({ me, body }) => {
        if (!Array.isArray(body.changes) || body.changes.length > MOST_CHANGES) refuse(400, 'That is not a list of changes.');
        const changes = checkApprovals(body.changes.map(readChange), me, database.rowOf);
        // Someone who can only view, can still be asked to approve something.
        if (me.role === 'viewer' && !changes.every((c) => c.id.startsWith('approval:') && c.id.endsWith(`:${me.id}`))) refuse(403, 'You can view this, but not change it.');
        const sees = sightOf(me);
        const hidden = [...new Set(changes.map((c) => c.space))].filter((space) => !sees(space));
        // A guest sees the projects they make themselves.
        const access = accounts.allAccess();
        if (hidden.some((space) => database.isKnown(space) || access.has(projectOf(space)))) refuse(403, 'You don’t have access to that project.');
        hidden.forEach((space) => accounts.choose(projectOf(space), me.id));
        if (hidden.length) look();
        const done = database.change(changes);
        tell(done);
        return { rev: done.rev };
      },
    },
    'GET people': { run: () => ({ people: accounts.people() }) },
    'POST invites': { needs: 'admin', run: ({ body }) => ({ code: accounts.invite(body) }) },
    'GET access': { run: ({ me }) => ({ access: [...accounts.allAccess()].filter(([, a]) => maySee(me, a)).map(([id, a]) => ({ id, ...a })) }) },
    'PUT projects/*/access': { needs: 'admin', run: ({ id, body }) => { accounts.setProjectAccess(id, body); look(); return {}; } },
    'PUT people/*/access': { needs: 'admin', run: ({ id, body }) => { accounts.setPersonAccess(id, body); look(); return {}; } },
    'POST people/*/reset': { needs: 'admin', run: ({ id }) => ({ code: accounts.resetFor(id) }) },
    'GET agents': { run: ({ me }) => ({ agents: agents.list(me) }) },
    'POST agent-code': { needs: 'admin', run: ({ body }) => ({ code: accounts.inviteAgents(body.projects) }) },
    'DELETE agent-code': { needs: 'admin', run: () => { accounts.stopAgents(); return {}; } },
    'PATCH agents/*': { needs: 'admin', run: ({ id, body }) => { agents.pause(id, body.isPaused); return {}; } },
    'DELETE agents/*': { needs: 'admin', run: ({ id }) => { agents.remove(id); return {}; } },
    // For the agents themselves. They get nothing else.
    'POST agents': { isOpen: true, run: ({ body }) => agents.join(body) },
    'GET agent/queue': { needs: AGENT, run: ({ me }) => agents.queue(me) },
    'GET agent/task': { needs: AGENT, run: ({ me }) => agents.current(me) },
    'POST agent/take': act('take'),
    'POST agent/payload': act('payload'),
    'POST agent/report': act('report'),
    'POST agent/ask': act('ask'),
    'POST agent/hand-in': act('handIn'),
    'POST agent/give-back': act('giveBack'),
    // Their app connects again after this, and finds out what they may do now.
    'PATCH people/*': { needs: 'admin', run: ({ id, body }) => { accounts.setRole(id, body.role); drop(id); return {}; } },
    'DELETE people/*': { needs: 'admin', run: ({ id }) => { accounts.remove(id); drop(id); return {}; } },
  };
  const may = (role, needs) => (role === AGENT || needs === AGENT ? role === needs : !needs || role === 'admin' || role === needs);

  function listen(request, response, me, since, view) {
    response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    const listener = { response, person: me.id, view: accounts.viewOf(me) };
    const sees = sightOf(me);
    const last = database.lastRev();
    // Someone who knows more than there is, saw a database that was put back since. Or they see other projects now.
    if (since > last || (view && view !== listener.view)) sendTo(listener, { reload: true });
    else sendTo(listener, { rev: last, rows: database.rows(since).filter((r) => sees(r.space)) });
    open.add(listener);
    response.on('close', () => open.delete(listener));
  }

  async function answerApi(request, response, url) {
    const path = url.pathname.slice('/api/'.length);
    const token = request.headers.authorization?.replace(/^Bearer /, '');
    const [, id] = path.match(/^(?:people|projects|agents)\/([\w-]{1,90})/) || [];
    const answer = path === 'events' ? { run: null } : answers[`${request.method} ${path.replace(/^(people|projects|agents)\/[\w-]{1,90}/, '$1/*')}`];
    if (!answer) refuse(404, 'There is nothing here.');
    const me = answer.isOpen ? null : accounts.whose(token) || refuse(401, 'Sign in first.');
    if (path === 'events' && me.role !== AGENT) { listen(request, response, me, Number(url.searchParams.get('since')) || 0, url.searchParams.get('view')); return; }
    if (!answer.isOpen && !may(me.role, answer.needs)) refuse(403, me.role === AGENT ? 'An agent can’t do that.' : answer.needs === AGENT ? 'Only an agent can do that.' : answer.needs === 'admin' ? 'Only someone who manages the team can do that.' : 'You can view this, but not change it.');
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
          response.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' });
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
