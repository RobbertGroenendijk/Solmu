// Everything on screen that is only there when a team shares its projects.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { bringOver } from '../lib/backups.js';
import { leafTasks } from '../lib/graph.js';
import { nameOf } from '../lib/projects.js';
import { ROLES, currentTeam, linkTo, onTeam } from '../lib/team/index.js';
import { Check, Icon } from './Icons.jsx';

const useTeam = () => useSyncExternalStore(onTeam, currentTeam);
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** In the bar at the top, when there is something to know: no connection, or that you can only look. */
export function TeamState() {
  const team = useTeam();
  if (!team) return null;
  const { state, account } = team;
  if (state.problem) return <p className="team-state" role="alert">Your last change was not accepted, so it was taken back.<button onClick={team.clearProblem}>OK</button></p>;
  if (!state.isOnline) return <p className="team-state" role="status">No connection.{state.waiting > 0 && ' Your changes are sent when it is back.'}</p>;
  return account.role === 'viewer' ? <p className="team-state is-quiet">View only</p> : null;
}

/** The part of the ... menu about the team. */
export function TeamMenu({ onManage }) {
  const team = useTeam();
  if (!team) return null;
  return (
    <>
      <hr />
      <button onClick={() => onManage('people')}>People</button>
      <button onClick={team.signOut}>Sign out</button>
    </>
  );
}

/** Picks projects that are in this browser to put in with the team. */
export function BringOver({ backup, onDone, onCancel, children }) {
  const [picked, setPicked] = useState(() => backup.projects.map((p) => p.id));
  const toggle = (id) => setPicked(picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id]);
  return (
    <>
      <p>Choose which projects in this browser everyone in the team gets. They stay in this browser as well.</p>
      <ul className="bring-list">
        {backup.projects.map((p) => (
          <li key={p.id}>
            <button type="button" role="checkbox" aria-checked={picked.includes(p.id)} className={picked.includes(p.id) ? 'is-on' : ''} onClick={() => toggle(p.id)}>
              <Check on={picked.includes(p.id)} />{nameOf(p)}<small>{count(leafTasks(p.board).length, 'task')}</small>
            </button>
          </li>
        ))}
      </ul>
      <div className="team-actions">
        <button className="button is-main" disabled={!picked.length} onClick={() => { bringOver(backup, picked); onDone(); }}>Share {count(picked.length, 'project')}</button>
        {onCancel && <button className="button is-quiet" onClick={onCancel}>Cancel</button>}
        {children}
      </div>
    </>
  );
}

/** A link to send to one person. */
function LinkRow({ link, onMessage }) {
  const field = useRef(null);
  useEffect(() => field.current.select(), [link]);
  const copy = async () => { try { await navigator.clipboard.writeText(link); onMessage('Link copied.'); } catch { field.current.select(); } };
  return (
    <div className="link-row">
      <input ref={field} readOnly aria-label="Link" value={link} onFocus={(e) => e.target.select()} />
      <button className="button" onClick={copy}>Copy</button>
    </div>
  );
}

/** Who is in the team and what they may do. */
export function People({ onMessage }) {
  const { connection, account } = useTeam();
  const [people, setPeople] = useState(null);
  const [asking, setAsking] = useState(null); // The person to remove, until you are sure.
  const [reset, setReset] = useState(null); // { id, link }
  const [role, setRole] = useState('editor');
  const [link, setLink] = useState(null);
  const isAdmin = account.role === 'admin';
  const run = async (fn) => { try { await fn(); } catch (error) { onMessage(error.message); } };
  const refresh = async () => setPeople(await connection.people());
  useEffect(() => { run(refresh); }, []);
  if (!people) return <p className="hint">One moment…</p>;
  return (
    <>
      <p className="hint">Everyone in the team sees all shared projects.</p>
      <ul className="people-list">
        {people.map((p) => (
          <li key={p.id}>
            <div>{p.name}{p.id === account.id && ' (you)'}<small>{p.email}</small></div>
            {isAdmin && p.id !== account.id ? (
              <select aria-label={`What ${p.name} may do`} value={p.role} onChange={(e) => run(async () => { await connection.setRole(p.id, e.target.value); await refresh(); })}>
                {ROLES.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            ) : <span className="hint">{ROLES.find((r) => r.id === p.role)?.name}</span>}
            {isAdmin && p.id !== account.id && (asking === p.id ? (
              <>
                <button className="button is-danger" onClick={() => run(async () => { setAsking(null); await connection.removePerson(p.id); await refresh(); onMessage(`Removed ${p.name}. Their tasks and comments stay.`); })}>Remove</button>
                <button className="button is-quiet" onClick={() => setAsking(null)}>Keep</button>
              </>
            ) : (
              <>
                {connection.resetFor && <button className="button" onClick={() => run(async () => { const code = await connection.resetFor(p.id); setReset({ id: p.id, link: linkTo('reset', code) }); })}>New password</button>}
                <button className="icon-button" title="Remove from the team" aria-label={`Remove ${p.name} from the team`} onClick={() => setAsking(p.id)}><Icon name="trash" /></button>
              </>
            ))}
            {reset?.id === p.id && <div style={{ flexBasis: '100%' }}><p className="hint">Send this link to {p.name} to choose a new password. It works once, for a week.</p><LinkRow link={reset.link} onMessage={onMessage} /></div>}
          </li>
        ))}
      </ul>
      {isAdmin && (
        <section className="invite">
          <h3>Invite someone</h3>
          <p className="hint">{ROLES.find((r) => r.id === role).hint}.</p>
          <div className="invite-row">
            <select aria-label="What they may do" value={role} onChange={(e) => { setRole(e.target.value); setLink(null); }}>
              {ROLES.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <button className="button is-main" onClick={() => run(async () => setLink(linkTo('join', await connection.invite(role))))}>Make a link</button>
          </div>
          {link && <><LinkRow link={link} onMessage={onMessage} /><p className="hint">Send it to one person. It works once, for a week.</p></>}
        </section>
      )}
    </>
  );
}
