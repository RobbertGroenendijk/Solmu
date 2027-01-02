// The connection to Solmu's own server, which is in the folder server/.
import { problem } from './problem.js';

const SESSION = 'solmu:session';

/** `address` is where the server is, or '' when it also serves the app. */
export function serverConnection({ address = '' } = {}) {
  const TOKEN = address ? `${SESSION}:${address}` : SESSION; // Never for another server.
  let token = null;
  try { token = localStorage.getItem(TOKEN); } catch { /* You sign in every time. */ }
  const setToken = (next) => {
    token = next;
    try { if (next) localStorage.setItem(TOKEN, next); else localStorage.removeItem(TOKEN); } catch { /* Same. */ }
  };
  let onAccount = () => {};
  let role = null; // To notice that someone changed what you may do.

  async function ask(method, path, body, options = {}) {
    let answer;
    try {
      answer = await fetch(`${address}/api/${path}`, {
        method, ...options, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body),
      });
    } catch { throw problem('offline', 'The server can’t be reached. Check your connection and try again.'); }
    if (answer.ok) return options.isStream ? answer : answer.json();
    const said = await answer.json().catch(() => ({}));
    if (answer.status === 401 && token && path !== 'sign-in') { setToken(null); onAccount(null); throw problem('signed-out', 'You are signed out. Sign in again.'); }
    if (answer.status >= 500 || answer.status === 429 && path === 'changes') throw problem('offline', 'The server has a problem. Try again in a moment.');
    throw problem('refused', said.error || 'The server did not accept that.');
  }

  // ---- Changes from others ----

  let stream = null; // To stop it.
  let rev = 0; // The last change that came in.
  let view = ''; // Stands for which projects you see.
  let hear = null;
  const load = async () => {
    const got = await ask('GET', 'rows');
    rev = got.rev;
    view = got.view;
    hear({ all: true, rows: got.rows });
  };
  async function follow(onState, first) {
    const stop = new AbortController();
    stream = stop;
    let isFirst = first;
    let pause = 1000;
    let pauses = 0;
    while (!stop.signal.aborted) {
      try {
        const answer = await ask('GET', `events?since=${rev}&view=${view}`, undefined, { signal: stop.signal, isStream: true });
        if (!isFirst && pauses) {
          const { account } = await ask('GET', 'me');
          if (role && account.role !== role) { onAccount(account); return; }
        }
        pauses += 1;
        onState(true);
        pause = 1000;
        const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader();
        let text = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          text += value;
          const parts = text.split('\n\n');
          text = parts.pop();
          for (const part of parts) {
            if (!part.startsWith('data: ')) continue; // Only to keep the line open.
            const said = JSON.parse(part.slice(6));
            if (said.reload || isFirst) { isFirst = false; await load(); if (said.reload) continue; }
            if (said.rev <= rev) continue; // It was in there already.
            rev = said.rev;
            hear({ rows: said.rows });
          }
        }
      } catch (error) {
        if (stop.signal.aborted || error.kind === 'signed-out') return;
      }
      if (stop.signal.aborted) return;
      onState(false);
      await new Promise((done) => { setTimeout(done, pause); });
      pause = Math.min(pause * 2, 30000);
    }
  }

  return {
    kind: 'server',
    address: address || globalThis.location?.origin,
    /** Who is signed in, or null. */
    account: async () => (token ? ask('GET', 'me').then((r) => { role = r.account.role; return r.account; }).catch((e) => { if (e.kind === 'offline') throw e; return null; }) : null),
    /** Calls back with null when you were signed out, or with your account when someone changed what you may do. */
    onAccount: (callback) => { onAccount = callback; },
    signIn: async ({ email, password }) => { const r = await ask('POST', 'sign-in', { email, password }); setToken(r.token); role = r.account.role; return r.account; },
    /** With a link from someone who manages the team: a new account, or a new password for the one you have. */
    join: async ({ code, email, name, password }) => { const r = await ask('POST', 'join', { code, email, name, password }); setToken(r.token); role = r.account.role; return r.account; },
    signOut: async () => { await ask('POST', 'sign-out').catch(() => {}); setToken(null); },
    rename: (name) => ask('PATCH', 'me', { name }),

    async start(onRows, onState) {
      hear = onRows;
      // Without a connection it goes on trying, and gets everything as soon as there is one.
      try { await load(); } catch (error) { if (error.kind === 'offline') follow(onState, true); throw error; }
      follow(onState, false);
    },
    stop: () => stream?.abort(),
    reload: () => load().catch(() => {}),
    send: (changes) => ask('POST', 'changes', { changes }),

    people: () => ask('GET', 'people').then((r) => r.people),
    /** A code for a link that lets one person make an account. A guest starts with the chosen projects. */
    invite: ({ role, guest = false, projects = [] }) => ask('POST', 'invites', { role, guest, projects }).then((r) => r.code),
    /** Who was chosen for which project you see: a Map of its id to { limited, people }, see access.js. */
    access: () => ask('GET', 'access').then((r) => new Map(r.access.map(({ id, limited, people }) => [id, { limited, people }]))),
    setProjectAccess: (id, access) => ask('PUT', `projects/${id}/access`, access),
    /** Chooses the projects of one person. */
    setPersonAccess: (id, { guest, projects }) => ask('PUT', `people/${id}/access`, { guest, projects }),
    /** A code for a link to choose a new password. */
    resetFor: (id) => ask('POST', `people/${id}/reset`).then((r) => r.code),
    setRole: (id, role) => ask('PATCH', `people/${id}`, { role }),
    removePerson: (id) => ask('DELETE', `people/${id}`),

    // A connection without these has no agents that add themselves, and the window of the queue says so.
    agents: () => ask('GET', 'agents').then((r) => r.agents),
    /** A code that agents join these projects with. It replaces the one there was. */
    agentCode: (projects) => ask('POST', 'agent-code', { projects }).then((r) => r.code),
    stopAgentCode: () => ask('DELETE', 'agent-code'),
    pauseAgent: (id, isPaused) => ask('PATCH', `agents/${id}`, { isPaused }),
    removeAgent: (id) => ask('DELETE', `agents/${id}`),
  };
}

// ---- How to choose it, in the app ----

const here = () => window.location.origin;
const isAddress = (address) => /^https?:\/\/[^\s/?#@]+$/.test(address);
export const server = {
  kind: 'server',
  name: 'Your own server',
  hint: 'Node.js and one file. Everything stays on a computer of yours',
  guide: 'server.md',
  fields: [{
    id: 'address', label: 'Address of the server', placeholder: 'https://solmu.example.com', help: 'Start it with SOLMU_ORIGINS set to the address of this page.',
    tidy: (text) => text.trim().replace(/\/+$/, ''),
    check: (address) => (!isAddress(address) ? 'This looks like https://solmu.example.com.' : null),
  }],
  steps: () => [
    { text: 'Start the server on a computer that your team can reach.' },
    { text: `Let this page use it, with SOLMU_ORIGINS=${here()}` },
    { text: 'Make a link for the first manager with node server/manage.js, and open it.' },
  ],
  address: ({ address = '' }) => address.replace(/^https?:\/\//, ''),
  connect: serverConnection,
  async test({ address }) {
    const wrong = (text) => ({ isReady: false, hasManager: false, notes: [{ is: 'wrong', text }] });
    if (window.location.protocol === 'https:' && address.startsWith('http:') && !/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(address)) return wrong('This page is on https, so the server has to be on https as well.');
    // Nobody is signed in, so a server that works says 401.
    const status = await fetch(`${address}/api/me`).then((r) => r.status).catch(() => 0);
    if (status !== 401) return wrong(status ? 'There is something else at that address.' : `The server can’t be reached, or it does not allow this page. Start it with SOLMU_ORIGINS=${here()}`);
    return { isReady: true, hasManager: true, notes: [{ is: 'good', text: 'The server answers.' }] };
  },
};
