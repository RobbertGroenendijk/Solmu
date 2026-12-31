// Everything on screen that is only there when a team shares its projects.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { copyExtras } from '../apps/everything.js';
import { bringOver } from '../lib/backups.js';
import { leafTasks } from '../lib/graph.js';
import { nameOf } from '../lib/projects.js';
import { loadProjects } from '../lib/projects.js';
import { accessFor, maySee } from '../lib/team/access.js';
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
  return (
    <>
      <hr />
      <button onClick={() => onManage('team')}>{team ? 'Team' : 'Share with a team'}</button>
      {team && <button onClick={team.signOut}>Sign out</button>}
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
        <button className="button is-main" disabled={!picked.length} onClick={() => { bringOver(backup, picked).forEach(([from, to]) => copyExtras(from, to)); onDone(); }}>Share {count(picked.length, 'project')}</button>
        {onCancel && <button className="button is-quiet" onClick={onCancel}>Cancel</button>}
        {children}
      </div>
    </>
  );
}

/** Two choices, and a list to pick from: who sees a project, or what someone sees. `fixed` items can't be changed. */
function Picker({ label, options, isLimited, onLimited, items, picked, onPicked }) {
  return (
    <>
      <div className="segments is-two" role="group" aria-label={label}>
        {options.map((name, i) => <button key={name} type="button" aria-pressed={isLimited === Boolean(i)} onClick={() => onLimited(Boolean(i))}>{name}</button>)}
      </div>
      <ul className="bring-list">
        {items.map(({ id, name, fixed }) => {
          const isOn = Boolean(fixed) || picked.includes(id);
          return (
            <li key={id}>
              <button type="button" role="checkbox" aria-checked={isOn} disabled={Boolean(fixed)} className={isOn ? 'is-on' : ''} onClick={() => onPicked(isOn ? picked.filter((p) => p !== id) : [...picked, id])}>
                <Check on={isOn} />{name}{fixed && <small>{fixed}</small>}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Who was chosen for which project, and everyone in the team, for the page to manage projects. Null while it is not there. */
export function useAccess() {
  const team = useTeam();
  const [known, setKnown] = useState(null);
  const refresh = async () => {
    try { const [people, access] = await Promise.all([team.connection.people(), team.connection.access()]); setKnown({ people, access }); } catch { setKnown(null); }
  };
  useEffect(() => { if (team) refresh(); }, [Boolean(team)]);
  return { known, refresh, isAdmin: team?.account.role === 'admin', connection: team?.connection };
}

/** For example: 3 people. */
export const whoSees = (known, id) => {
  if (!known.access.get(id)?.limited) return 'Open to the team';
  return `Limited to ${count(known.people.filter((p) => maySee(p, known.access.get(id))).length, 'person', 'people')}`;
};

/** Chooses who sees a project. */
export function ProjectAccess({ id, known, connection, onDone, onCancel, onMessage }) {
  const before = known.access.get(id);
  const [limited, setLimited] = useState(Boolean(before?.limited));
  const [picked, setPicked] = useState(() => known.people.filter((p) => maySee(p, before)).map((p) => p.id));
  const [isBusy, setBusy] = useState(false);
  const items = known.people.map((p) => ({ id: p.id, name: p.name, fixed: p.role === 'admin' ? 'Manager, sees everything' : !limited && !p.guest ? 'Sees every open project' : null }));
  const save = async () => {
    setBusy(true);
    try { await connection.setProjectAccess(id, accessFor(limited, picked, known.people)); onDone(); } catch (error) { onMessage(error.message); setBusy(false); }
  };
  return (
    <div className="project-ask is-access">
      <Picker label="Who sees this project" options={['Open to the team', 'Only chosen people']} isLimited={limited} onLimited={setLimited} items={items} picked={picked} onPicked={setPicked} />
      <button className="button is-main" disabled={isBusy} onClick={save}>Save</button>
      <button className="button is-quiet" onClick={onCancel}>Cancel</button>
    </div>
  );
}

/** Which projects someone sees. `value` is { guest, projects }. */
function PersonProjects({ value, onChange, access }) {
  const items = loadProjects().projects.map((p) => ({ id: p.id, name: nameOf(p), fixed: !value.guest && !access.get(p.id)?.limited ? 'Open to the team' : null }));
  return (
    <Picker label="Which projects they see" options={['All open projects', 'Only chosen projects']} isLimited={value.guest} onLimited={(guest) => onChange({ ...value, guest })}
      items={items} picked={value.projects} onPicked={(projects) => onChange({ ...value, projects })} />
  );
}
/** What to keep: projects that someone sees anyway are left out. */
const choiceOf = ({ guest, projects }, access) => ({ guest, projects: projects.filter((id) => guest || access.get(id)?.limited) });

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
  const [access, setAccess] = useState(new Map());
  const [choosing, setChoosing] = useState(null); // Whose projects you choose: { id, guest, projects }.
  const [given, setGiven] = useState({ guest: false, projects: [] }); // For an invitation.
  const [asking, setAsking] = useState(null); // The person to remove, until you are sure.
  const [reset, setReset] = useState(null); // { id, link }
  const [role, setRole] = useState('editor');
  const [link, setLink] = useState(null);
  const isAdmin = account.role === 'admin';
  const run = async (fn) => { try { await fn(); } catch (error) { onMessage(error.message); } };
  const refresh = async () => { const [p, a] = await Promise.all([connection.people(), connection.access()]); setPeople(p); setAccess(a); };
  const projectsOf = (p) => loadProjects().projects.filter((o) => maySee(p, access.get(o.id))).map((o) => o.id);
  const total = loadProjects().projects.length;
  useEffect(() => { run(refresh); }, []);
  if (!people) return <p className="hint">One moment…</p>;
  return (
    <>
      <h3>People</h3>
      <p className="hint">{isAdmin ? 'Managers see every project. For the others you choose which.' : 'Who else is in the team.'}</p>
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
            {isAdmin && p.role !== 'admin' && choosing?.id !== p.id && (
              <button className="button is-quiet sees-button" onClick={() => setChoosing({ id: p.id, guest: p.guest, projects: projectsOf(p) })}>
                <svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m3 1.5 4 3.5-4 3.5" /></svg>
                Sees {projectsOf(p).length} of {count(total, 'project')}{p.guest && ', chosen one by one'}
              </button>
            )}
            {choosing?.id === p.id && (
              <div className="project-ask is-access">
                <PersonProjects value={choosing} onChange={setChoosing} access={access} />
                <button className="button is-main" onClick={() => run(async () => { await connection.setPersonAccess(p.id, choiceOf(choosing, access)); setChoosing(null); await refresh(); onMessage(`Changed what ${p.name} sees.`); })}>Save</button>
                <button className="button is-quiet" onClick={() => setChoosing(null)}>Cancel</button>
              </div>
            )}
            {reset?.id === p.id && <div style={{ flexBasis: '100%' }}><p className="hint">Send this link to {p.name} to choose a new password. It works once, for a week.</p><LinkRow link={reset.link} onMessage={onMessage} /></div>}
          </li>
        ))}
      </ul>
      {isAdmin && (
        <section className="invite">
          <h3>Invite someone</h3>
          <p className="hint">{ROLES.find((r) => r.id === role).hint}.</p>
          {role !== 'admin' && <div className="project-ask is-access"><PersonProjects value={given} onChange={(next) => { setGiven(next); setLink(null); }} access={access} /></div>}
          <div className="invite-row">
            <select aria-label="What they may do" value={role} onChange={(e) => { setRole(e.target.value); setLink(null); }}>
              {ROLES.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <button className="button is-main" onClick={() => run(async () => setLink(linkTo('join', await connection.invite({ role, ...(role === 'admin' ? {} : choiceOf(given, access)) }))))}>Make a link</button>
          </div>
          {link && <><LinkRow link={link} onMessage={onMessage} /><p className="hint">Send it to one person. It works once, for a week. To try it yourself, open it in a private window.</p></>}
        </section>
      )}
    </>
  );
}
