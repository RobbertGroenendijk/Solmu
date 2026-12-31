// Choosing the database that a team shares its projects in. It knows nothing about any of them: see lib/team/kinds.js.
import { useEffect, useRef, useState } from 'react';
import { APP_NAME } from '../config.js';
import { builtIn, currentChoice, currentTeam, linkTo } from '../lib/team/index.js';
import { KINDS, describe, isSameChoice, kindOf } from '../lib/team/kinds.js';
import { firstCode, switchTo } from '../lib/team/switch.js';

const GUIDE = 'https://github.com/RobbertGroenendijk/Solmu/blob/main/guide/';
const Out = ({ href, children }) => <a className="button is-quiet" href={href} target="_blank" rel="noreferrer">{children}</a>;

/** Copies a text, and says so on the button. When the browser does not allow it, the text is shown to copy by hand. */
function Copy({ text, children }) {
  const [state, setState] = useState(null); // 'done' or 'shown'
  const field = useRef(null);
  useEffect(() => { if (state === 'shown') field.current.select(); }, [state]);
  const copy = async () => { try { await navigator.clipboard.writeText(text()); setState('done'); setTimeout(() => setState((s) => (s === 'done' ? null : s)), 3000); } catch { setState('shown'); } };
  return (
    <>
      <button type="button" className="button" onClick={copy}>{state === 'done' ? 'Copied' : children}</button>
      {state === 'shown' && <textarea ref={field} readOnly rows="4" aria-label="Copy this" value={text()} onFocus={(e) => e.target.select()} />}
    </>
  );
}

/** Choosing a kind of database, filling in what it needs, and trying it. */
export function DatabaseSetup() {
  const now = currentChoice().choice;
  const [id, setId] = useState(now?.kind || null);
  const [texts, setTexts] = useState(() => Object.fromEntries((kindOf(now)?.fields || []).map((f) => [f.id, f.show ? f.show(now[f.id]) : now[f.id]])));
  const [isBusy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [isAsked, setAsked] = useState(false); // From then on it says what is wrong with the fields.
  const [code] = useState(firstCode);
  const asked = useRef(0);
  const kind = KINDS.find((k) => k.kind === id);
  const values = Object.fromEntries((kind?.fields || []).map((f) => [f.id, f.tidy(texts[f.id] || '')]));
  const wrong = Object.fromEntries((kind?.fields || []).map((f) => [f.id, f.check(values[f.id])]));
  const change = (next) => { asked.current += 1; setTexts(next); setResult(null); setBusy(false); };
  const pick = (next) => { change(next === now?.kind ? texts : {}); setId(next); setAsked(false); };
  const test = async (e) => {
    e.preventDefault();
    setAsked(true);
    if (Object.values(wrong).some(Boolean)) return;
    const mine = ++asked.current;
    setBusy(true);
    setResult(null);
    let next;
    try { next = await kind.test(values, code); } catch { next = { isReady: false, notes: [{ is: 'wrong', text: 'The test did not work. Try again in a moment.' }] }; }
    if (asked.current !== mine) return; // Something else was filled in since.
    setResult(next);
    setBusy(false);
  };
  return (
    <div className="database">
      <ul className="kind-list" role="radiogroup" aria-label="Database">
        {KINDS.map((k) => (
          <li key={k.kind}><button type="button" role="radio" aria-checked={id === k.kind} onClick={() => pick(k.kind)}><b>{k.name}</b><small>{k.hint}</small></button></li>
        ))}
      </ul>
      {kind && (
        <form onSubmit={test} noValidate>
          <h3>Get {kind.name} ready</h3>
          <ol className="step-list">
            {kind.steps(values, code).map((step) => (
              <li key={step.text}>
                <p>{step.text}</p>
                {(step.copy || step.link) && <div className="step-actions">{step.copy && <Copy text={step.copy.value}>{step.copy.text}</Copy>}{step.link && <Out href={step.link.href}>{step.link.text}</Out>}</div>}
              </li>
            ))}
          </ol>
          <p className="hint"><a href={GUIDE + kind.guide} target="_blank" rel="noreferrer">Read the whole guide</a></p>
          <h3>Connect</h3>
          {kind.fields.map((f) => {
            const props = { value: texts[f.id] || '', placeholder: f.placeholder, spellCheck: false, autoCapitalize: 'none', autoComplete: 'off', 'aria-invalid': Boolean(isAsked && wrong[f.id]), onChange: (e) => change({ ...texts, [f.id]: e.target.value }) };
            return (
              <label key={f.id} className="field">
                <span>{f.label}</span>
                {f.isLong ? <textarea rows="7" {...props} /> : <input type="text" {...props} />}
                {isAsked && wrong[f.id] ? <p className="team-wrong" role="alert">{wrong[f.id]}</p> : <p className="hint">{f.help}</p>}
              </label>
            );
          })}
          <div className="team-actions"><button className={`button${result?.isReady ? '' : ' is-main'}`} disabled={isBusy}>{isBusy ? 'Testing…' : 'Test the connection'}</button></div>
          {result && (
            <div role="status">
              <ul className="note-list">{result.notes.map((n) => <li key={n.text} className={`is-${n.is}`}><b>{{ good: 'Good', careful: 'Careful', wrong: 'Not yet' }[n.is]}</b>{n.text}</li>)}</ul>
              {result.isReady && (
                <>
                  <p>{result.hasManager ? 'Sign in with your account, or open the link you got from a manager.' : 'Next you make your own account. You are the first, so you manage the team.'} What is in this browser stays here, and you choose what to share.</p>
                  <div className="team-actions"><button type="button" className="button is-main" onClick={() => switchTo({ kind: kind.kind, ...values }, result.hasManager ? '' : `#join=${code}`)}>{result.hasManager ? 'Connect' : 'Connect and make your account'}</button></div>
                </>
              )}
            </div>
          )}
        </form>
      )}
    </div>
  );
}

/** Where a team that is open keeps everything. Managers can pass it on. */
export function DatabaseNow() {
  const { choice, from } = currentChoice();
  const [isAsking, setAsking] = useState(false);
  const isAdmin = currentTeam()?.account.role === 'admin';
  return (
    <section className="database">
      <h3>Database</h3>
      <p>{from === 'page' ? `The server that this page comes from` : describe(choice)}</p>
      <p className="hint">{{ page: 'Everyone who opens this address uses it.', app: `${APP_NAME} comes with this one, so everyone who opens it uses it.`, browser: 'This was chosen in this browser. Links that you make here take it along.' }[from]}</p>
      <div className="team-actions">
        <Copy text={() => linkTo('team')}>Copy the address for your team</Copy>
        {from !== 'page' && (isAsking
          ? <><button className="button is-danger" onClick={() => currentTeam().disconnect()}>Sign out and disconnect</button><button className="button is-quiet" onClick={() => setAsking(false)}>Keep</button></>
          : <button className="button is-quiet" onClick={() => setAsking(true)}>Disconnect</button>)}
      </div>
      {isAsking && <p className="hint">Only in this browser. Nothing is removed from the database, and your own projects from before come back.</p>}
      {isAdmin && from === 'browser' && (
        <details>
          <summary>Use it for everyone who opens {APP_NAME}</summary>
          <p className="hint">Put this in src/config.js, instead of the line that is there, and publish the app again. Then nobody has to choose a database.</p>
          <pre>{`export const CONNECTION = ${JSON.stringify(choice, null, 2)};`}</pre>
          <Copy text={() => `export const CONNECTION = ${JSON.stringify(choice, null, 2)};`}>Copy</Copy>
        </details>
      )}
    </section>
  );
}

/** The whole page, for when nobody is signed in. */
export function DatabasePage({ onCancel }) {
  const { choice } = currentChoice();
  const own = builtIn();
  return (
    <main className="team-page is-wide">
      <h1>Choose a database</h1>
      <p>Now it is {describe(choice)}.</p>
      <div className="team-actions">
        <button className="button" onClick={() => switchTo(null)}>Use only this browser</button>
        {own && currentChoice().from !== 'app' && <button className="button" onClick={() => switchTo(own)}>Use what {APP_NAME} comes with</button>}
        <button className="button is-quiet" onClick={onCancel}>Back</button>
      </div>
      <DatabaseSetup />
    </main>
  );
}

/** Someone opened a link to a team in another database than the one that is used here. */
export function OfferPage({ link }) {
  const { choice } = currentChoice();
  const clear = () => { window.history.replaceState(null, '', window.location.pathname + window.location.search); window.location.reload(); };
  if (!link.to) return <main className="team-page" role="alert"><h1>This link is not complete</h1><p>Copy the whole link from the message, or ask for a new one.</p><div className="team-actions"><button className="button is-main" onClick={clear}>Open {APP_NAME} without it</button></div></main>;
  return (
    <main className="team-page">
      <h1>{link.what === 'join' ? 'Someone invited you to a team' : 'Open a team in another database'}</h1>
      <p>It keeps its projects in <b>{describe(link.to)}</b>. Your account and what you share go there, so only go on if you trust who sent you this link.</p>
      <p>{choice ? `This browser stops using ${describe(choice)}. Nothing is removed there.` : 'Your own projects stay in this browser, and come back when you disconnect.'}</p>
      <div className="team-actions">
        <button className="button is-main" onClick={() => switchTo(link.to, link.code ? `#${link.what}=${link.code}` : '')}>Go on</button>
        <button className="button is-quiet" onClick={clear}>Not now</button>
      </div>
    </main>
  );
}
/** Whether to ask first. */
export function isOffer(link) {
  const { choice, from } = currentChoice();
  return Boolean(link && 'to' in link) && from !== 'page' && !(link.to && choice && isSameChoice(link.to, choice));
}
