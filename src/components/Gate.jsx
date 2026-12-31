import { useEffect, useRef, useState } from 'react';
import { APP_NAME } from '../config.js';
import { addProjects, browserBackup } from '../lib/backups.js';
import { reloadDepartments } from '../lib/departments.js';
import { useAccount } from '../lib/me.js';
import { makeProject } from '../lib/projects.js';
import { listenShared, openShared } from '../lib/shared.js';
import { currentChoice, currentTeam, readLink, setTeam } from '../lib/team/index.js';
import { describe } from '../lib/team/kinds.js';
import { forgetTeam, teamStore } from '../lib/team/store.js';
import { forgetFirstCode, isFirstCode, keepAccount, lastAccount, switchTo } from '../lib/team/switch.js';
import { DatabasePage } from './Database.jsx';
import Root from './Root.jsx';
import { BringOver } from './Team.jsx';

/** Signing in, or joining with a link. */
function SignIn({ connection, link, note, onDone, onForgetLink, onDatabase }) {
  const [values, setValues] = useState({ email: '', name: '', password: '' });
  const [wrong, setWrong] = useState(note);
  const [said, setSaid] = useState(null);
  const [isBusy, setBusy] = useState(false);
  const isNew = link?.what === 'join';
  const isFirst = isNew && isFirstCode(link.code);
  const { choice, from } = currentChoice();
  const fields = [
    ...(isNew ? [['name', 'Your name', 'text', 'name']] : []),
    ...(link?.what === 'reset' ? [] : [['email', 'Email address', 'email', 'email']]),
    ['password', link?.what === 'reset' ? 'New password' : 'Password', 'password', link ? 'new-password' : 'current-password'],
  ];
  const run = async (fn) => {
    setBusy(true);
    setWrong(null);
    setSaid(null);
    try { await fn(); } catch (error) { setWrong(error.message); }
    setBusy(false);
  };
  const submit = (e) => {
    e.preventDefault();
    run(async () => onDone(await (link ? connection.join({ code: link.code, ...values }) : connection.signIn(values))));
  };
  const forgot = () => {
    if (!connection.forgot) setSaid('Ask someone who manages the team for a link to choose a new one.');
    else if (!values.email) setWrong('Fill in your email address first.');
    else run(async () => { await connection.forgot(values.email); setSaid('If there is an account with that address, you get an email with a link.'); });
  };
  return (
    <main className="team-page">
      <form onSubmit={submit}>
        <h1>{isFirst ? 'Make your account' : isNew ? `Join the team on ${APP_NAME}` : link ? 'Choose a new password' : `Sign in to ${APP_NAME}`}</h1>
        <p>{isFirst ? 'You are the first, so you manage the team. After this you can invite the others.' : isNew ? 'Make an account to see the projects your team shares.' : link ? 'You are signed out everywhere else.' : 'To see the projects your team shares.'}</p>
        {fields.map(([id, name, type, fill], i) => (
          <label key={id} className="field">
            <span>{name}</span>
            <input type={type} name={id} autoComplete={fill} required autoFocus={i === 0} minLength={link && id === 'password' ? 10 : undefined} value={values[id]} onChange={(e) => setValues({ ...values, [id]: e.target.value })} />
            {link && id === 'password' && <p className="hint">At least 10 characters.</p>}
          </label>
        ))}
        {wrong && <p className="team-wrong" role="alert">{wrong}</p>}
        {said && <p role="status">{said}</p>}
        <div className="team-actions">
          <button className="button is-main" disabled={isBusy}>{isFirst ? 'Make my account' : isNew ? 'Join' : link ? 'Save and sign in' : 'Sign in'}</button>
          {link ? <button type="button" className="button is-quiet" onClick={onForgetLink}>Sign in instead</button>
            : <button type="button" className="button is-quiet" onClick={forgot}>Forgot your password?</button>}
        </div>
      </form>
      {from !== 'page' && <p className="team-database">{describe(choice)}<button type="button" onClick={onDatabase}>Change database</button></p>}
    </main>
  );
}

/** Stands in front of the app when a team shares its projects: you sign in, and everything is fetched, before it opens. */
export default function Gate({ connection }) {
  const [at, setAt] = useState({ step: 'loading' }); // 'loading', 'sign-in', 'empty', 'open', 'problem' or 'database'
  const [link, setLink] = useState(() => { const said = readLink(window.location.hash) || connection.readLink?.(window.location.hash); return said?.code ? said : null; });
  const store = useRef(null);
  const forgetLink = () => { setLink(null); window.history.replaceState(null, '', window.location.pathname + window.location.search); };

  /** Closes the app first, because it saves what you did last while it closes. */
  const close = async () => {
    setAt({ step: 'loading' });
    await new Promise((done) => { setTimeout(done, 50); });
  };
  const leave = async (note) => {
    await close();
    store.current?.close();
    store.current = null;
    useAccount(null);
    setTeam(null);
    setAt({ step: 'sign-in', note });
  };
  const signOut = async () => {
    const { waiting } = currentTeam().state;
    if (waiting && !window.confirm('Some of your changes were not sent yet. Sign out and lose them?')) return false;
    await close();
    await store.current.flush();
    await connection.signOut().catch(() => {});
    forgetTeam();
    keepAccount(null);
    await leave();
    return true;
  };
  const disconnect = async () => { if (await signOut()) switchTo(null); };
  const open = async (account) => {
    store.current?.close();
    const team = { account, connection, signOut, disconnect, state: { isOnline: true, waiting: 0, problem: null } };
    const next = teamStore(connection, account, { onState: (state) => { if (store.current === next && currentTeam()) setTeam({ ...currentTeam(), state }); else team.state = state; } });
    store.current = next;
    try {
      await openShared(next);
    } catch (error) {
      next.close();
      if (error.kind === 'signed-out') leave(error.message); else setAt({ step: 'problem', text: error.message });
      return;
    }
    keepAccount(account);
    let timer = null;
    useAccount(account, (name) => { clearTimeout(timer); if (name) timer = setTimeout(() => { keepAccount({ ...account, name }); connection.rename(name).catch(() => {}); }, 800); });
    reloadDepartments();
    setTeam({ ...team, clearProblem: next.clearProblem });
    const emptyPage = () => ({ step: 'empty', backup: next.canChange ? browserBackup() : null });
    setAt(next.isEmpty() ? emptyPage() : { step: 'open' });
    // You can get your first project, or lose your last one, while this is open.
    listenShared(() => setAt((now) => (now.step === 'open' && next.isEmpty() ? emptyPage() : now.step === 'empty' && !next.isEmpty() ? { step: 'open' } : now)));
  };
  const begin = async () => {
    if (link === null && /^#team=/.test(window.location.hash)) forgetLink();
    setAt({ step: 'loading' });
    if (link) { setAt({ step: 'sign-in' }); return; }
    try {
      const account = await connection.account();
      if (account) await open(account); else setAt({ step: 'sign-in' });
    } catch (error) {
      if (error.kind === 'offline' && lastAccount()) await open(lastAccount()); else setAt({ step: 'problem', text: error.message });
    }
  };
  useEffect(() => {
    connection.onAccount(async (account) => { if (account) { await close(); open(account); } else leave('You are signed out. Sign in again.'); });
    begin();
    // A page that closes sends what it can. What does not make it is sent the next time.
    const send = () => store.current?.flush();
    window.addEventListener('pagehide', send);
    return () => window.removeEventListener('pagehide', send);
  }, []);

  if (at.step === 'open') return <Root key={currentTeam()?.account.id} />;
  if (at.step === 'sign-in') return <SignIn key={link?.code || 'sign-in'} connection={connection} link={link} note={at.note} onForgetLink={forgetLink} onDatabase={() => setAt({ step: 'database' })} onDone={(account) => { if (isFirstCode(link?.code)) forgetFirstCode(); forgetLink(); return open(account); }} />;
  if (at.step === 'empty') {
    const start = () => { addProjects([makeProject('New project')]); setAt({ step: 'open' }); };
    return (
      <main className="team-page">
        <h1>There are no projects here yet</h1>
        <p>If your team has some, ask a manager to let you see them.{at.backup && ' Or share your own.'}</p>
        {at.backup
          ? <BringOver backup={at.backup} onDone={() => setAt({ step: 'open' })}><button className="button" onClick={start}>Start with an empty project</button></BringOver>
          : <><div className="team-actions"><button className="button is-main" onClick={begin}>Look again</button><button className="button is-quiet" onClick={signOut}>Sign out</button></div></>}
      </main>
    );
  }
  if (at.step === 'problem') return <main className="team-page" role="alert"><h1>{APP_NAME} can’t open your team</h1><p>{at.text}</p><div className="team-actions"><button className="button is-main" onClick={begin}>Try again</button>{currentChoice().from !== 'page' && <button className="button is-quiet" onClick={() => setAt({ step: 'database' })}>Change database</button>}</div></main>;
  if (at.step === 'database') return <DatabasePage onCancel={begin} />;
  return <main className="team-page" aria-busy="true"><p>One moment…</p></main>;
}
