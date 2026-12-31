// The connection to Supabase: its Auth for accounts, and functions in its database for the rest. Those are in
// supabase-setup.js, and they check who may do what. This talks to Supabase directly, without its own library.
//
// Its Realtime only says that something changed. What changed is fetched after that, so nothing goes missing when a message
// does. Without Realtime this looks every few seconds.
import { SETUP, setupText } from './supabase-setup.js';
import { problem } from './problem.js';

const SOON = 90 * 1000; // Get a new token when the old one is this close to its end.
const LOOK = 5000; // Without Realtime.
const LOOK_LIVE = 60000; // With it, to be sure.
const AWAY = 'Supabase can’t be reached. Check your connection and try again.';
const NOT_SET_UP = 'This Supabase project is not set up for Solmu yet. Run the setup in its SQL editor.';

const SAID = {
  invalid_credentials: 'That email address and password don’t belong together.',
  email_address_invalid: 'Fill in a valid email address.',
  validation_failed: 'Fill in a valid email address.',
  user_already_exists: 'There is already an account with that email address. Sign in instead.',
  email_exists: 'There is already an account with that email address. Sign in instead.',
  weak_password: 'Choose a longer password.',
  same_password: 'That is the password you had. Choose another one.',
  over_request_rate_limit: 'Too many tries. Wait a while and try again.',
  over_email_send_rate_limit: 'Supabase sends only a few emails an hour. Wait a while, or turn off Confirm email in Supabase.',
  email_address_not_authorized: 'Supabase only sends email to people in your own Supabase organization. Turn off Confirm email there, or set up your own SMTP server.',
  signup_disabled: 'New accounts are turned off in Supabase. Turn them on under Authentication.',
  email_provider_disabled: 'Signing in with email is turned off in Supabase. Turn it on under Authentication.',
  email_not_confirmed: 'Confirm your email address first, with the link that Supabase sent you. Then come back and fill this in again.',
  otp_expired: 'That link is too old. Ask for a new one.',
};
const isNoFunction = (said) => ['PGRST202', '42883'].includes(said?.code);

/** One message to Supabase: { ok, status, said }. */
async function call({ url, key }, path, { method = 'POST', body, token } = {}) {
  let answer;
  try {
    answer = await fetch(url + path, { method, headers: { apikey: key, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  } catch { throw problem('offline', AWAY); }
  const said = await answer.json().catch(() => null);
  if (answer.status >= 500) throw problem('offline', 'Supabase has a problem. Try again in a moment. A free project is paused when nobody uses it for a while: then start it again in Supabase.');
  return { ok: answer.ok, status: answer.status, said };
}

/** Hears from Supabase's Realtime that something changed. Goes on trying until stop(). */
function listen({ url, key }, { token, onNews, onLive }) {
  let socket = null;
  let beat = null;
  let timer = null;
  let isStopped = false;
  let pause = 2000;
  let ref = 1;
  const topic = 'realtime:solmu';
  const say = (event, payload, where = topic) => { ref += 1; if (socket?.readyState === 1) socket.send(JSON.stringify({ topic: where, event, payload, ref: String(ref), join_ref: where === topic ? '1' : null })); };
  async function open() {
    let access;
    try { access = await token(); } catch { access = null; }
    if (isStopped) return;
    if (!access) { again(); return; }
    const mine = new WebSocket(`${url.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(key)}&vsn=1.0.0`);
    socket = mine;
    let isAnswered = true;
    mine.onopen = () => {
      mine.send(JSON.stringify({ topic, event: 'phx_join', ref: '1', join_ref: '1', payload: { config: { broadcast: { ack: false, self: true }, presence: { enabled: false }, private: true }, access_token: access } }));
      beat = setInterval(() => { if (!isAnswered) { mine.close(); return; } isAnswered = false; say('heartbeat', {}, 'phoenix'); }, 25000);
    };
    mine.onmessage = ({ data }) => {
      let said;
      try { said = JSON.parse(data); } catch { return; }
      if (said.topic === 'phoenix') { isAnswered = true; return; }
      if (said.event === 'broadcast') onNews();
      else if (said.event === 'phx_reply' && said.ref === '1') { if (said.payload?.status === 'ok') { pause = 2000; onLive(true); } else mine.close(); } else if (said.event === 'phx_error' || said.event === 'phx_close') mine.close();
    };
    mine.onclose = () => { if (socket !== mine) return; socket = null; clearInterval(beat); onLive(false); again(); };
  }
  function again() {
    if (isStopped) return;
    clearTimeout(timer);
    timer = setTimeout(open, pause);
    pause = Math.min(pause * 2, 60000);
  }
  open();
  return {
    renew: (access) => say('access_token', { access_token: access }),
    stop() { isStopped = true; clearTimeout(timer); clearInterval(beat); const was = socket; socket = null; was?.close(); },
  };
}

/** `url` and `key` are the address and the publishable key of the project. Neither is secret. */
export function supabaseConnection({ url, key }) {
  const at = { url, key };
  const KEPT = `solmu:supabase:${url}`;
  let kept = null; // { token, renew, until }
  const readKept = () => { try { return JSON.parse(localStorage.getItem(KEPT)); } catch { return kept; } };
  kept = readKept();
  const keep = (said) => {
    kept = said && { token: said.access_token, renew: said.refresh_token, until: Date.now() + said.expires_in * 1000 };
    try { if (kept) localStorage.setItem(KEPT, JSON.stringify(kept)); else localStorage.removeItem(KEPT); } catch { /* You sign in every time. */ }
  };
  let onAccount = () => {};
  let role = null; // To notice that someone changed what you may do.
  let run = null; // What follows the changes: { stop, look, live }.

  const auth = async (path, options) => {
    const { ok, status, said } = await call(at, `/auth/v1/${path}`, options);
    if (ok) return said;
    const code = said?.error_code || said?.error || said?.code;
    throw Object.assign(problem('refused', SAID[code] || (status === 401 && /api key/i.test(JSON.stringify(said)) ? 'Supabase does not know this key.' : said?.msg || said?.message || said?.error_description || 'Supabase did not accept that.')), { code });
  };
  const out = () => { keep(null); onAccount(null); return problem('signed-out', 'You are signed out. Sign in again.'); };
  let renewing = null;
  /** A token to ask with. Other tabs use the same one, so only one of them gets a new one. */
  function token(isOld = false) {
    if (!kept) return Promise.reject(problem('signed-out', 'You are signed out. Sign in again.'));
    if (!isOld && kept.until - SOON > Date.now()) return Promise.resolve(kept.token);
    const old = kept.token;
    const renew = async () => {
      const now = readKept();
      if (now && now.token !== old && now.until - SOON > Date.now()) kept = now;
      else {
        try { keep(await auth('token?grant_type=refresh_token', { body: { refresh_token: (now || kept).renew } })); } catch (error) {
          if (error.kind === 'offline' || error.code === 'over_request_rate_limit') throw problem('offline', AWAY);
          throw out();
        }
      }
      run?.live.renew(kept.token);
      return kept.token;
    };
    renewing ||= (globalThis.navigator?.locks ? navigator.locks.request(KEPT, renew) : renew()).finally(() => { renewing = null; });
    return renewing;
  }

  /** Asks one of the functions in the database. */
  async function ask(name, body = {}, { isOpen = false } = {}) {
    let mine = isOpen ? null : await token();
    const send = () => call(at, `/rest/v1/rpc/${name}`, { body, token: mine });
    let r = await send();
    if (r.status === 401 && !isOpen) { mine = await token(true); r = await send(); }
    if (r.ok) return r.said;
    if (r.said?.hint === 'signed-out') throw out();
    // What waits to be sent has to stay, whatever is wrong with the project itself.
    if (isNoFunction(r.said)) throw problem('offline', NOT_SET_UP);
    if (r.status === 429 || r.status === 401 || ['57014', '40001', '40P01', '55P03'].includes(r.said?.code)) throw problem('offline', 'Supabase is busy. Try again in a moment.');
    throw problem('refused', r.said?.code === 'P0001' ? r.said.message : 'The database did not accept that.');
  }

  const enter = async (me) => {
    if (!me) { keep(null); throw problem('refused', 'You have an account, but you are not in this team. Ask for a link to join.'); }
    role = me.role;
    return me;
  };
  const signInWith = async (email, password) => keep(await auth('token?grant_type=password', { body: { email: email.trim(), password } }));

  // ---- Changes from others ----

  function follow(onRows, onState) {
    let since = null;
    let seen = null;
    let isStopped = false;
    let isLive = false;
    let looking = null;
    let isMore = false;
    let timer = null;
    let pause = 1000;
    async function once() {
      const news = await ask('solmu_news', { since, seen });
      if (isStopped) return;
      if (role && news.me.role !== role) { role = news.me.role; stop(); onAccount(news.me); return; }
      role = news.me.role;
      since = news.rev;
      seen = news.view;
      if (news.all) onRows({ all: true, rows: news.rows }); else if (news.rows.length) onRows({ rows: news.rows });
      pause = 1000;
      onState(true);
    }
    /** Fetches what is new. Being asked while it is busy makes it look once more. */
    function look() {
      if (looking) { isMore = true; return looking; }
      clearTimeout(timer);
      let next = null;
      looking = (async () => {
        try { do { isMore = false; await once(); } while (isMore && !isStopped); } catch (error) { // eslint-disable-line no-await-in-loop
          if (error.kind === 'signed-out') { stop(); throw error; }
          onState(false);
          next = pause;
          pause = Math.min(pause * 2, 30000);
          throw error;
        } finally {
          looking = null;
          if (!isStopped) timer = setTimeout(quietly, next ?? (isLive ? LOOK_LIVE : LOOK));
        }
      })();
      return looking;
    }
    const quietly = () => look().catch(() => {});
    const seeAgain = () => { if (!document.hidden) quietly(); };
    const live = listen(at, { token, onNews: quietly, onLive: (is) => { if (is !== isLive) { isLive = is; quietly(); } } });
    function stop() {
      isStopped = true;
      clearTimeout(timer);
      live.stop();
      globalThis.document?.removeEventListener('visibilitychange', seeAgain);
    }
    globalThis.document?.addEventListener('visibilitychange', seeAgain);
    return { stop, look, live, quietly, reload: () => { since = null; return quietly(); } };
  }

  return {
    kind: 'supabase',
    async account() {
      if (!kept) return null;
      try { return await enter(await ask('solmu_me')); } catch (error) { if (error.kind === 'offline') throw error; return null; }
    },
    onAccount: (callback) => { onAccount = callback; },
    signIn: async ({ email, password }) => { await signInWith(email, password); return enter(await ask('solmu_me')); },
    /** With a link from someone who manages the team. Or with the one in an email, to choose a new password. */
    async join({ code, email, name, password }) {
      if (code.startsWith(RESET)) {
        const user = await auth('user', { method: 'PUT', token: code.slice(RESET.length), body: { password } });
        await signInWith(user.email, password);
        return enter(await ask('solmu_me'));
      }
      // First, so that nobody gets an account for a link that doesn't work.
      const { isCode } = await ask('solmu_hello', { code }, { isOpen: true });
      if (!isCode) throw problem('refused', 'This link was used before or is too old. Ask for a new one.');
      if (!name?.trim()) throw problem('refused', 'Fill in your name.');
      const made = await auth('signup', { body: { email: email.trim(), password } }).catch((error) => { if (['user_already_exists', 'email_exists'].includes(error.code)) return null; throw error; });
      if (made?.access_token) keep(made);
      else {
        // Someone who was in the team before still has an account. Or Supabase sent an email first.
        try { await signInWith(email, password); } catch (error) {
          throw error.code === 'invalid_credentials' ? problem('refused', 'There is already an account with that email address, with another password.') : error;
        }
      }
      return enter(await ask('solmu_join', { code, name }));
    },
    /** Supabase sends an email with a link. */
    forgot: (email) => auth(`recover?redirect_to=${encodeURIComponent(window.location.origin + window.location.pathname)}`, { body: { email: email.trim() } }),
    /** The link in that email: Supabase puts its own things behind the address. */
    readLink(hash) {
      const said = new URLSearchParams(hash.slice(1));
      return said.get('type') === 'recovery' && said.get('access_token') ? { what: 'reset', code: RESET + said.get('access_token') } : null;
    },
    signOut: async () => { if (kept) await call(at, '/auth/v1/logout?scope=local', { token: kept.token }).catch(() => {}); keep(null); },
    rename: (name) => ask('solmu_rename', { name }),

    async start(onRows, onState) { run?.stop(); run = follow(onRows, onState); await run.look(); },
    stop: () => { run?.stop(); run = null; },
    reload: async () => { await run?.reload(); },
    send: async (changes) => { const r = await ask('solmu_change', { changes }); run?.quietly(); return r; },

    people: () => ask('solmu_people'),
    invite: ({ role: as, guest = false, projects = [] }) => ask('solmu_invite', { role: as, guest, projects }),
    access: async () => new Map((await ask('solmu_access')).map(({ id, limited, people }) => [id, { limited, people }])),
    setProjectAccess: (id, { limited, people }) => ask('solmu_set_project', { project: id, is_limited: limited, chosen: people }),
    setPersonAccess: (id, { guest, projects }) => ask('solmu_set_person', { who: id, is_guest: guest, chosen: projects }),
    setRole: (id, as) => ask('solmu_set_role', { who: id, role: as }),
    removePerson: (id) => ask('solmu_remove', { who: id }),
  };
}
const RESET = 'email:';

// ---- How to choose it, in the app ----

/** What a key says about itself, for the older kind. */
const roleIn = (key) => { try { return JSON.parse(atob(key.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))).role; } catch { return null; } };
const page = (url, path) => `https://supabase.com/dashboard/project/${url?.match(/^https:\/\/([a-z0-9]+)\.supabase\.co$/)?.[1] || '_'}/${path}`;

export const supabase = {
  kind: 'supabase',
  name: 'Supabase',
  hint: 'A free service on the web. The quickest way to try sharing',
  guide: 'supabase.md',
  fields: [
    {
      id: 'url', label: 'Project URL', placeholder: 'https://abcdefgh.supabase.co', help: 'In Supabase, press Connect at the top of your project.',
      tidy: (text) => { const id = text.match(/supabase\.com\/dashboard\/project\/([a-z0-9]{10,})/)?.[1]; return id ? `https://${id}.supabase.co` : text.trim().replace(/\/+(rest\/v1\/?)?$/, ''); },
      check: (url) => (/^https:\/\/[^\s/?#@]+$/.test(url) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url) ? null : 'This looks like https://abcdefgh.supabase.co.'),
    },
    {
      id: 'key', label: 'Publishable key', placeholder: 'sb_publishable_...', help: 'It is on the same page. It is not secret.',
      tidy: (text) => text.trim(),
      check: (key) => {
        if (key.startsWith('sb_secret_') || roleIn(key) === 'service_role') return 'This is a secret key, which can do everything. Never put it in an app. Use the publishable key.';
        return /^sb_publishable_[\w-]+$/.test(key) || roleIn(key) === 'anon' ? null : 'This starts with sb_publishable_.';
      },
    },
  ],
  steps: ({ url }, code) => [
    { text: 'Make a project in Supabase.', link: { text: 'Open Supabase', href: 'https://supabase.com/dashboard/projects' } },
    { text: 'Copy the setup, paste it in the SQL editor of that project, and press Run.', copy: { text: 'Copy the setup', value: () => setupText(code) }, link: { text: 'Open the SQL editor', href: page(url, 'sql/new') } },
    { text: 'Under Authentication, Sign In / Providers, Email, turn off Confirm email. Supabase only sends a few test emails, so others could not join.', link: { text: 'Open Authentication', href: page(url, 'auth/providers') } },
  ],
  address: ({ url }) => url.replace(/^https?:\/\//, ''),
  connect: supabaseConnection,
  /** Whether it works: { isReady, hasManager, notes: [{ is: 'good', 'careful' or 'wrong', text }] }. */
  async test({ url, key }, code) {
    const notes = [];
    const wrong = (text) => ({ isReady: false, hasManager: false, notes: [...notes, { is: 'wrong', text }] });
    let settings;
    try { settings = await call({ url, key }, '/auth/v1/settings', { method: 'GET' }); } catch (error) { return wrong(error.message === AWAY ? 'There is no Supabase project at that address, or it can’t be reached now.' : error.message); }
    if (!settings.ok) return wrong(settings.status === 401 || settings.status === 403 ? 'Supabase does not know this key. Copy it again.' : 'There is no Supabase project at that address.');
    notes.push({ is: 'good', text: 'The address and key are right.' });
    const hello = await call({ url, key }, '/rest/v1/rpc/solmu_hello', { body: code ? { code } : {} }).catch(() => ({}));
    if (!hello.ok) return wrong(isNoFunction(hello.said) ? 'The setup was not run in the SQL editor yet.' : 'The database does not answer. If you just ran the setup, try again in a moment.');
    if (hello.said.version < SETUP) return wrong('The setup is from an older version. Copy it and run it again.');
    if (code && !hello.said.hasManager && !hello.said.isCode) return wrong('The setup that was run is not the one from this browser, or it is more than a week old. Copy it and run it again.');
    notes.push({ is: 'good', text: 'The database is set up.' });
    if (settings.said?.external?.email === false) return wrong('Signing in with email is turned off. Turn it on under Authentication.');
    if (settings.said?.disable_signup) notes.push({ is: 'careful', text: 'New accounts are turned off under Authentication, so nobody can join.' });
    else if (settings.said?.mailer_autoconfirm === false) notes.push({ is: 'careful', text: 'Confirm email is still on. Everyone has to open an email before they can join, and Supabase only sends those to people in your own organization.' });
    return { isReady: true, hasManager: hello.said.hasManager, notes };
  },
};
