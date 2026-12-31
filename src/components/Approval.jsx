import { useState } from 'react';
import { approvalOf, approveNow, approvedBy, isApproved, listNames, neededOf, ruleOf, youIn } from '../lib/approval.js';
import { approvalState, canApprove, tasksFor, toApprove, toApproveAlone } from '../lib/approval-tasks.js';
import { flagName } from '../config.js';
import { flagOf, labelOf, newId, nodeOf, pathOf, placeOf, titleOf, trailOf } from '../lib/graph.js';
import { me } from '../lib/me.js';
import { loadProjects } from '../lib/projects.js';
import { isTeam } from '../lib/shared.js';
import { maySee } from '../lib/team/access.js';
import { Check, Icon } from './Icons.jsx';
import { useFold } from './ListLimit.jsx';
import { momentOf, nameOf } from './Talk.jsx';
import { useAccess } from './Team.jsx';

/** For example: 1 of 3 approved. */
export const countOf = (graph, id) => {
  const tasks = tasksFor(graph, id);
  return tasks.length ? `${tasks.filter((t) => isApproved(nodeOf(graph, id), t.key)).length} of ${tasks.length} approved` : 'Nothing to approve yet';
};

/** On a task that has to be approved: orange until it is, and then green. */
export const Dot = ({ isApproved: is }) => { const said = is ? 'Approved' : 'Not approved yet'; return <i className={`approval-dot${is ? ' is-approved' : ''}`} role="img" title={said} aria-label={said} />; };
export function ApprovalDot({ graph, task }) {
  const state = task.kind === 'work' && (task.forApproval || task.approved) ? approvalState(graph, task.id) : null;
  return state && <Dot isApproved={state.isApproved} />;
}

/** In the parameters of a task: whether it has to be approved, and by whom it was. what is a word for such a task. */
export function ApprovalField({ graph, id, set, what = 'task' }) {
  const task = nodeOf(graph, id);
  const state = approvalState(graph, id);
  const isOn = Boolean(state?.approved);
  const may = canApprove({ flag: flagOf(graph, id) });
  return (
    <div className="field">
      <button type="button" role="checkbox" aria-checked={Boolean(task.forApproval)} className={`tick${task.forApproval ? ' is-on' : ''}`} onClick={() => set({ forApproval: task.forApproval ? undefined : true })}><Check on={Boolean(task.forApproval)} />Include in approval process</button>
      {state?.on.length > 0 ? state.on.map(({ graph: at, id: nodeId, node, by }) => (
        <p key={placeOf(at, nodeId)} className="hint approval-note">
          <i className={`approval-dot${isApproved(node, task.key) ? ' is-approved' : ''}`} aria-hidden="true" />
          <span>{isApproved(node, task.key) ? 'Approved' : 'Not approved yet'} on “{labelOf(at, nodeId)}”{by.length > 0 && `, by ${listNames(by, 'and')}`}</span>
        </p>
      )) : (
        <>
          <button type="button" role="checkbox" aria-checked={isOn} disabled={!may} className={`tick approve-here${isOn ? ' is-on' : ''}`} onClick={() => set(isOn ? { approved: undefined } : approveNow())}><Check on={isOn} />Approved</button>
          <p className="hint">{isOn ? `By ${nameOf(state.approved).replace(/^You$/, 'you')}, ${momentOf(state.approved.at)}.` : !may ? `You can approve this ${what} once it is in review or done.` : task.forApproval ? 'There is no approval node after it, so you can approve it right here.' : 'Works without an approval node.'}</p>
        </>
      )}
    </div>
  );
}

/** The tasks on an approval node, each with a tickbox to approve it. On a card only the first few show. */
function TasksToApprove({ graph, id, onGo, onApprove, isCard }) {
  const node = nodeOf(graph, id);
  const tasks = tasksFor(graph, id);
  const you = youIn(node);
  const need = neededOf(node);
  const { isLong, limit, all, setAll } = useFold(tasks.length);
  const isCut = isCard && isLong;
  // On the card, tasks from the same board as the node don't have to say so.
  const here = trailOf(graph).join(' / ');
  if (!tasks.length) return <p className={isCard ? 'node-text' : 'hint'}>Tick <b>Include in approval process</b> on the tasks before this node that people have to approve.</p>;
  return (
    <ul className="merged to-approve">
      {(isCut && !all ? tasks.slice(0, limit) : tasks).map((t) => {
        const trail = t.trail.join(' / ');
        const by = approvedBy(node, t.key);
        const isDone = isApproved(node, t.key);
        const isYours = Boolean(you && approvalOf(node, you.id, t.key));
        const mayTick = Boolean(you) && (isYours || (canApprove(t) && !isDone));
        const why = isDone || isYours ? `Approved by ${listNames(by, 'and')}.` : !canApprove(t) ? `${flagName(t.flag)}. It can be approved once it is in review or done.` : you ? 'Approve this task' : ruleOf(node); // Nobody can do it for someone else.
        const more = [trail !== here && trail, !isCard && by.map((p) => `${p.name}, ${momentOf(approvalOf(node, p.id, t.key).at)}`).join('. ')].filter(Boolean);
        return (
          <li key={t.path.join('/')}>
            <button className="merged-source" title={`Go to ${t.name}`} onClick={() => onGo(t)}><span>{t.name}{more.map((x) => <small key={x}>{x}</small>)}</span></button>
            {need > 1 && !isDone && <small className="approve-count">{by.length}/{need}</small>}
            <button className={`approve-box${isDone ? ' is-on is-approved' : isYours ? ' is-on' : ''}`} role="checkbox" aria-checked={isDone || isYours} aria-label={`Approve ${t.name}`} title={isYours ? `${why} Click to take yours back.` : why} aria-disabled={!mayTick} onClick={() => onApprove(graph, id, t.key, mayTick ? null : why)}>
              <Check on={isDone || isYours} />
            </button>
          </li>
        );
      })}
      {isCut && <li><button className="add-task more-tasks" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${tasks.length - limit} more`}</button></li>}
    </ul>
  );
}

/** On the card. */
export function ApprovalBody({ graph, id, onApprove, onGo }) {
  return (
    <>
      <TasksToApprove graph={graph} id={id} onGo={onGo} onApprove={onApprove} isCard />
      <p className="node-text approve-rule">{ruleOf(nodeOf(graph, id))}</p>
    </>
  );
}

/** Adds someone: an account in the team, or without a team just a name. */
function AddApprover({ node, team, onAdd }) {
  const [name, setName] = useState('');
  if (isTeam()) {
    const access = team.known?.access.get(loadProjects().open);
    const others = (team.known?.people || []).filter((p) => maySee(p, access) && !node.approvers.some((a) => a.id === p.id));
    if (!team.known) return <p className="hint">The people in your team show here when there is a connection.</p>;
    if (!others.length) return <p className="hint">Everyone who sees this project is in the list.</p>;
    return (
      <div className="approver-add">
        <select aria-label="Add someone who approves" value="" onChange={(e) => { const p = others.find((o) => o.id === e.target.value); onAdd({ id: p.id, name: p.name }); }}>
          <option value="" disabled>Add someone</option>
          {others.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === me().id ? ' (you)' : ''}</option>)}
        </select>
      </div>
    );
  }
  const add = () => {
    const said = name.trim();
    if (!said || node.approvers.some((p) => p.name.toLowerCase() === said.toLowerCase())) return;
    onAdd({ id: said.toLowerCase() === me().name.trim().toLowerCase() ? me().id : `a-${newId()}`, name: said });
    setName('');
  };
  return (
    <div className="approver-add">
      <input aria-label="Name of someone who approves" placeholder="Name" list="people" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
      <button className="button" disabled={!name.trim()} onClick={add}><Icon name="plus" />Add</button>
    </div>
  );
}

/** In the side panel: who approves, how many of them have to, and how it stands. */
export function ApprovalFields({ graph, id, set, onApprove, onGo }) {
  const team = useAccess();
  const node = nodeOf(graph, id);
  const { approvers, need } = node;
  const you = youIn(node);
  const tasks = tasksFor(graph, id);
  const some = need !== null;
  const noteOf = (p) => {
    if (!isTeam() || !team.known) return null;
    const person = team.known.people.find((o) => o.id === p.id);
    return !person ? 'Not in the team' : maySee(person, team.known.access.get(loadProjects().open)) ? null : 'Can’t see this project';
  };
  const change = (next) => set({ approvers: next, ...(some ? { need: Math.max(1, Math.min(need, next.length)) } : {}) });
  return (
    <>
      <div className="field"><span>Tasks to approve</span>
        <TasksToApprove graph={graph} id={id} onGo={onGo} onApprove={onApprove} />
        {tasks.some((t) => !canApprove(t)) && <p className="hint">A task can be approved once it is in review or done.</p>}
        {!you && tasks.length > 0 && approvers.length > 0 && (
          <p className="hint">{isTeam() ? `Only ${listNames(approvers, 'or')} can tick them, signed in to their own account.` : `Only ${listNames(approvers, 'or')} can tick them, by the name in Settings. ${me().name.trim() ? `Yours is ${me().name.trim()}.` : 'You have not filled in yours.'}`}</p>
        )}
      </div>
      <div className="field"><span>Who approves</span>
        {approvers.length > 0 && (
          <ul className="approvers">
            {approvers.map((p) => (
              <li key={p.id}>
                <span>{p.name || 'Someone'}</span>
                {noteOf(p) && <small>{noteOf(p)}</small>}
                <button className="icon-button" title="Remove" aria-label={`Remove ${p.name}`} onClick={() => change(approvers.filter((o) => o.id !== p.id))}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
        )}
        <AddApprover node={node} team={team} onAdd={(p) => change([...approvers, p])} />
      </div>
      <div className="field"><span>How many have to approve each task</span>
        <div className="segments is-two" role="group" aria-label="How many have to approve">
          <button aria-pressed={!some} onClick={() => set({ need: null })}>All of them</button>
          <button aria-pressed={some} onClick={() => { if (!some) set({ need: 1 }); }}>Some of them</button>
        </div>
        {some && (
          <p className="need-count">At least
            <select aria-label="At least this many" value={Math.max(1, neededOf(node))} onChange={(e) => set({ need: Number(e.target.value) })}>
              {Array.from({ length: Math.max(1, approvers.length) }, (_, i) => <option key={i}>{i + 1}</option>)}
            </select>
            {approvers.length > 1 && `of ${approvers.length}`}
          </p>
        )}
      </div>
    </>
  );
}

/** In Overview: every approval node where someone can approve something, with what waits for you first. */
export function WaitingForApproval({ graph, isFirst, onOpen }) {
  const list = toApprove(graph).map((a) => { const you = youIn(a.node); return { ...a, yours: you ? a.tasks.filter((t) => !approvalOf(a.node, you.id, t.key)).length : 0 }; }).sort((a, b) => b.yours - a.yours);
  const alone = toApproveAlone(graph);
  if (!list.length && !alone.length) return null;
  const count = (n) => `${n} ${n === 1 ? 'task' : 'tasks'}`;
  return (
    <>
      <h3 className={isFirst ? 'first' : undefined}>Awaiting approval</h3>
      <ul className="ready">
        {list.map(({ graph: at, id, node, tasks, yours }) => (
          <li key={placeOf(at, id)}>
            <button onClick={() => onOpen(pathOf(at), id)}>
              {labelOf(at, id)}{!node.name && ` on “${titleOf(at)}”`}
              <small>{yours ? `You can approve ${count(yours)}` : node.approvers.length ? `${count(tasks.length)}, by ${listNames(node.approvers, 'or')}` : 'Nobody is chosen to approve it'}</small>
            </button>
          </li>
        ))}
        {alone.map(({ graph: at, id, node }) => (
          <li key={placeOf(at, id)}><button onClick={() => onOpen(pathOf(at), id)}>{node.name || 'Untitled task'}<small>Not on an approval node. Approve it in its parameters</small></button></li>
        ))}
      </ul>
    </>
  );
}
