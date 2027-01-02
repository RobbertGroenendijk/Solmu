import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BY_HAND, MOST_TRIES, NEEDS_YOU, accept, answer, briefOf, giveBack, handIn, isQuiet, linkKeys, queueOf, start, tryAgain, usualPayload } from '../lib/agents.js';
import { formatDate } from '../lib/dates.js';
import { departmentOf } from '../lib/departments.js';
import { doneByOf, hasSubTasks, nodeOf, placeOf } from '../lib/graph.js';
import { LONGEST } from '../lib/payload.js';
import { me } from '../lib/me.js';
import { nameOf as projectName } from '../lib/projects.js';
import { currentTeam, onTeam } from '../lib/team/index.js';
import { DepartmentLabel } from './Department.jsx';
import { Icon, PriorityMark } from './Icons.jsx';
import { PayloadOf } from './Payload.jsx';
import { momentOf } from './Talk.jsx';

const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** On a task that an AI agent does. */
export const AgentMark = ({ graph, id }) => (doneByOf(graph, id) === 'agent' ? <i className="agent-mark" role="img" title="For an AI agent" aria-label="For an AI agent"><Icon name="agent" /></i> : null);

const STANDS = {
  ready: 'Ready for an agent to take.', later: 'In the queue, for later.', working: 'An agent works on it.', asked: 'An agent asked a question.',
  review: 'Waits for you to look at it.', stopped: `Agents tried it ${MOST_TRIES} times. It needs you.`, describe: 'Write a description first. Agents only take tasks that have one.', done: 'Done, and looked at.',
};

/** In the parameters of a task: who does it. */
export function DoneByField({ graph, id, board, set, onQueue }) {
  const node = nodeOf(graph, id);
  const usual = graph.context?.doneBy || 'person';
  const now = doneByOf(graph, id);
  const entry = now === 'agent' && queueOf(board).find((e) => e.node.key === node.key);
  return (
    <div className="field"><span>Done by</span>
      <div className="segments is-two" role="group" aria-label="Done by">
        {[['person', 'A person'], ['agent', 'An AI agent']].map(([who, name]) => <button key={who} type="button" aria-pressed={now === who} onClick={() => set({ doneBy: who === usual ? undefined : who })}>{who === 'agent' && <Icon name="agent" />}{name}</button>)}
      </div>
      {!node.doneBy && graph.context?.doneBy === 'agent' && <p className="hint">Like the task it is in.</p>}
      {now === 'agent' && hasSubTasks(node) && <p className="hint">Its sub-tasks go to agents, unless they say otherwise.</p>}
      {entry && <p className="hint">{STANDS[entry.group]} <button type="button" className="text-button" onClick={onQueue}>Open the queue</button></p>}
    </div>
  );
}

/** In the bar at the top, once there is work for agents. The number is what needs a person. */
export function QueueButton({ board, onOpen }) {
  const queue = queueOf(board);
  const needed = queue.filter((e) => NEEDS_YOU.includes(e.group)).length;
  if (!queue.some((e) => e.group !== 'done')) return null;
  return <button className="button queue-button" title="Agent queue" aria-label={`Agent queue${needed ? `, ${needed} need you` : ''}`} onClick={onOpen}><Icon name="agent" /><span className="wide-only">Agents</span>{needed > 0 && needed}</button>;
}

/** A field to write something in, with a button that sends it. */
function Say({ label, placeholder, action, onSend, onCancel }) {
  const [text, setText] = useState('');
  return (
    <div className="agent-say">
      <textarea autoFocus rows={3} aria-label={label} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="request-acts">
        <button className="button is-main" disabled={!text.trim()} onClick={() => onSend(text)}>{action}</button>
        <button className="button is-quiet" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/** What came out of a task, in the window of the queue. */
const Made = PayloadOf;
/** What you pasted, as a payload: the links in it, and the text when there is more than that. */
const handInText = (x, id, pasted) => {
  const links = [...new Set(pasted.match(/https?:\/\/[^\s<>"]+/g) || [])].map((l) => l.replace(/[.,;:)\]]+$/, ''));
  const payload = usualPayload(nodeOf(x, id));
  const isOnlyLink = links.length === 1 && pasted.trim() === links[0];
  const note = pasted.trim().length > 200 ? `${pasted.trim().slice(0, 200)}…` : pasted.trim();
  return handIn(x, id, { summary: note, made: [...(isOnlyLink ? [] : [{ payload, key: 'result', value: pasted.trim().slice(0, LONGEST) }]), ...linkKeys(links, payload)] });
};

function Entry({ entry, now, canEdit, onAct, onCopy, onGo, onDescribe }) {
  const { node: { run, description }, group, why, name, trail, priority, due } = entry;
  const [saying, setSaying] = useState(null); // 'answer', 'back' or 'result' while you write.
  const isByHand = run?.by.id === BY_HAND.id;
  const quiet = group === 'working' && isQuiet(run, now);
  const say = (fn) => (text) => { setSaying(null); onAct(entry, (x, id) => fn(x, id, text)); };
  const button = (text, onClick, kind = '', title) => <button className={`button ${kind}`} disabled={!canEdit} title={title} onClick={onClick}>{text}</button>;
  return (
    <li>
      <strong><button className="entry-name" title="Go to this task" onClick={() => onGo(entry)}>{name}</button></strong>
      <p className="request-facts">
        {priority !== 'normal' && <span className="request-priority"><PriorityMark id={priority} />{{ urgent: 'Urgent', high: 'High priority', low: 'Low priority' }[priority]}</span>}
        {entry.department && <DepartmentLabel id={entry.department} />}
        {trail.length > 0 && <span className="hint">{trail.join(' / ')}</span>}
        {due !== null && group !== 'done' && <span>Needed by {formatDate(due)}</span>}
      </p>
      {group === 'asked' && <><p className="hint">{run.by.name} asks:</p><p>{run.note}</p></>}
      {['review', 'done'].includes(group) && <>{run?.state === 'returned' ? <><p className="hint">{run.by.name}, {momentOf(run.beat)}:</p>{run.by.id !== BY_HAND.id && <p>{run.note}</p>}</> : <p className="hint">{group === 'review' ? 'A person put it in review.' : 'Done by a person.'}</p>}<Made node={entry.node} /></>}
      {group === 'stopped' && <p>Agents tried this {times(run.tries)}. Make the description clearer, or do it yourself.{run.note && ` The last that was said: ${run.note}`}</p>}
      {group === 'describe' && <p className="hint">Agents only take tasks that have a description.</p>}
      {group === 'ready' && <p className="agent-brief">{description}</p>}
      {group === 'ready' && run?.tries > 0 && <p className="hint">Tried {times(run.tries)}. {run.note && `Last said: ${run.note}`}</p>}
      {group === 'working' && <p>{isByHand ? 'You gave it to an agent' : run.by.name}, since {momentOf(run.at)}{run.note && `: ${run.note}`}</p>}
      {quiet && <p className="stopped">Nothing heard since {momentOf(run.beat)}. Another agent may take it now.</p>}
      {why && <p className="hint">{why}</p>}
      {saying === 'answer' && <Say label="Your answer" placeholder="Your answer. The next agent reads it in the brief" action="Answer" onSend={say((x, id, t) => answer(x, id, t, me()))} onCancel={() => setSaying(null)} />}
      {saying === 'back' && <Say label="What should be different" placeholder="What should be different" action="Send back" onSend={say((x, id, t) => giveBack(x, id, t, me()))} onCancel={() => setSaying(null)} />}
      {saying === 'result' && <Say label="What the agent made" placeholder="Paste what the agent made, or a link to it" action="Hand in" onSend={say(handInText)} onCancel={() => setSaying(null)} />}
      {!saying && (
        <div className="request-acts">
          {group === 'asked' && button('Answer', () => setSaying('answer'), 'is-main')}
          {group === 'review' && button('Accept', () => onAct(entry, accept), 'is-main', 'The task is done, and what comes after it can start')}
          {group === 'review' && run && button('Send back', () => setSaying('back'))}
          {group === 'ready' && button('Copy brief and start', () => { onCopy(entry); onAct(entry, (x, id) => start(x, id, BY_HAND)); }, '', 'For an agent that is not connected: paste the brief there')}
          {group === 'working' && isByHand && button('Hand in result', () => setSaying('result'), 'is-main')}
          {group === 'working' && isByHand && <button className="button" onClick={() => onCopy(entry)}>Copy brief</button>}
          {group === 'working' && button('Take back', () => onAct(entry, (x, id) => giveBack(x, id, '', me())), isByHand ? 'is-quiet' : '')}
          {group === 'stopped' && button('Let agents try again', () => onAct(entry, tryAgain), 'is-main')}
          {['stopped', 'asked'].includes(group) && button('Do it yourself', () => onAct(entry, (x, id) => ({ ...x, nodes: x.nodes.map((n) => (n.id === id ? { ...n, doneBy: 'person' } : n)) })), 'is-quiet')}
          {group === 'describe' && button('Describe it', () => onDescribe(entry), 'is-main')}
        </div>
      )}
    </li>
  );
}

/** The agents that added themselves, and how to let more in. Only for a team on Solmu's own server. */
function Connected({ project, now, onSay }) {
  const team = useSyncExternalStore(onTeam, currentTeam);
  const [agents, setAgents] = useState(null);
  const [code, setCode] = useState(null);
  const [asking, setAsking] = useState(null); // The agent to remove, until you are sure.
  const hasAgents = Boolean(team?.connection.agents);
  const run = async (fn) => { try { await fn(); } catch (error) { onSay(error.message); } };
  const refresh = async () => setAgents(await team.connection.agents());
  useEffect(() => {
    if (!hasAgents) return undefined;
    run(refresh);
    const timer = setInterval(() => refresh().catch(() => {}), 15000);
    return () => clearInterval(timer);
  }, [hasAgents]);
  if (!hasAgents) {
    return (
      <section aria-label="Agents">
        <h3>Agents</h3>
        <p className="hint agents-note">{team ? 'Agents can’t add themselves with this database yet. That needs Solmu’s own server.' : 'Agents can add themselves once your projects are on Solmu’s own server, because they can’t reach what is in this browser.'} Until then, use Copy brief and start, and paste it into any AI tool. <a href="https://github.com/RobbertGroenendijk/Solmu/blob/main/guide/agents.md" target="_blank" rel="noreferrer">How that works</a></p>
      </section>
    );
  }
  const isAdmin = team.account.role === 'admin';
  const setup = code && JSON.stringify({ mcpServers: { solmu: { command: 'node', args: ['solmu-agent.js'], env: { SOLMU_ADDRESS: team.connection.address, SOLMU_CODE: code } } } }, null, 2);
  const here = (agents || []).filter((a) => a.projects.includes(project.id));
  return (
    <section aria-label="Agents">
      <h3>Agents<small>{here.length ? `${here.length} in this project` : ''}</small></h3>
      {agents && !here.length && <p className="hint agents-note">No agents yet. {isAdmin ? 'Make a code, and they add themselves with it.' : 'Someone who manages the team can let them in.'}</p>}
      <ul className="people-list">
        {here.map((a) => (
          <li key={a.id}>
            <div>{a.name}{a.isPaused && ' (paused)'}<small>{[a.about, a.departments.length ? `Only ${a.departments.map((d) => departmentOf(d).name).join(', ')}` : 'Every department', `${now - Date.parse(a.seen) < 120000 ? 'Here now' : `Last here ${momentOf(a.seen)}`}`].filter(Boolean).join('. ')}</small></div>
            {isAdmin && (asking === a.id ? (
              <>
                <button className="button is-danger" onClick={() => run(async () => { setAsking(null); await team.connection.removeAgent(a.id); await refresh(); })}>Remove</button>
                <button className="button is-quiet" onClick={() => setAsking(null)}>Keep</button>
              </>
            ) : (
              <>
                <button className="button" title={a.isPaused ? 'It can take tasks again' : 'It can finish what it has, and takes nothing new'} onClick={() => run(async () => { await team.connection.pauseAgent(a.id, !a.isPaused); await refresh(); })}>{a.isPaused ? 'Go on' : 'Pause'}</button>
                <button className="icon-button" title="Remove this agent" aria-label={`Remove ${a.name}`} onClick={() => setAsking(a.id)}><Icon name="trash" /></button>
              </>
            ))}
          </li>
        ))}
      </ul>
      {isAdmin && (
        <div className="request-acts">
          <button className="button" onClick={() => run(async () => setCode(await team.connection.agentCode([project.id])))}>{code ? 'Make a new code' : 'Let agents in'}</button>
          {code && <button className="button is-quiet" onClick={() => run(async () => { await team.connection.stopAgentCode(); setCode(null); onSay('No more agents can join with that code. The ones that are in stay.'); })}>Stop this code</button>}
        </div>
      )}
      {code && (
        <div className="agent-say">
          <p className="hint">Give this to the program that runs your agents, and put in where the file solmu-agent.js is. It comes from the server folder. Any agent that has the code can join “{projectName(project)}” with it, for a week. Keep it private. A new code replaces this one.</p>
          <textarea readOnly rows={12} aria-label="Settings for an agent" value={setup} onFocus={(e) => e.target.select()} />
        </div>
      )}
    </section>
  );
}

const GROUPS = [
  ['Needs you', (e) => NEEDS_YOU.includes(e.group)], ['Working on it now', (e) => e.group === 'working'], ['Ready to take', (e) => e.group === 'ready'],
  ['Later', (e) => e.group === 'later', true], ['Finished', (e) => e.group === 'done', true],
];

/** Everything that AI agents do or will do in this project. onAct changes a task, with a function for its board and id. */
export default function AgentQueue({ board, project, canEdit, doneWhen, onAct, onGo, onDescribe, onClose }) {
  const dialog = useRef(null);
  const [said, setSaid] = useState('');
  const [brief, setBrief] = useState(null); // To copy by hand, when the browser does not do it.
  const [now, setNow] = useState(Date.now);
  useEffect(() => { dialog.current.showModal(); dialog.current.focus(); const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  const queue = queueOf(board);
  const copy = async ({ graph, id }) => {
    const text = briefOf(graph, id, { project: projectName(project), nameOf: (d) => departmentOf(d).name, doneWhen: doneWhen(nodeOf(graph, id).key) });
    setBrief(null);
    try { await navigator.clipboard.writeText(text); setSaid('Brief copied. Paste it into your AI tool, and hand in the result here.'); } catch { setBrief(text); setSaid('This browser did not allow copying. Copy the brief from here.'); }
  };
  return (
    <dialog ref={dialog} className="dialog requests-dialog agents-dialog" tabIndex={-1} aria-labelledby="agents-title" onClose={onClose} onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div>
        <div className="dialog-head">
          <h2 id="agents-title">Agent queue</h2>
          <button className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><Icon name="close" /></button>
        </div>
        <p className="agents-said" role="status">{said}</p>
        {brief && <textarea className="agents-by-hand" readOnly rows={8} aria-label="Brief" value={brief} onFocus={(e) => e.target.select()} />}
        {!queue.length && <p className="hint agents-note">Nothing for agents yet. Select a task and set <b>Done by</b> to <b>An AI agent</b> in Parameters. Its sub-tasks follow.</p>}
        {GROUPS.map(([title, isIn, isFolded]) => {
          const list = queue.filter(isIn);
          if (!list.length) return null;
          const entries = <ul className="requests">{list.map((e) => <Entry key={placeOf(e.graph, e.id)} entry={e} now={now} canEdit={canEdit} onAct={(...args) => { setSaid(''); onAct(...args); }} onCopy={copy} onGo={(x) => { dialog.current.close(); onGo(x); }} onDescribe={(x) => { dialog.current.close(); onDescribe(x); }} />)}</ul>;
          return isFolded ? <details key={title}><summary>{title}<small>{list.length}</small></summary>{entries}</details>
            : <section key={title} aria-label={title}><h3>{title}<small>{list.length}</small></h3>{entries}</section>;
        })}
        <Connected project={project} now={now} onSay={setSaid} />
      </div>
    </dialog>
  );
}
