import { useState } from 'react';
import { approvalOf, listNames, neededOf, isApproved, ruleOf, youIn } from '../lib/approval.js';
import { canApprove, labelOf, newId, nodeOf, pathOf, placeOf, toApprove, titleOf } from '../lib/graph.js';
import { me } from '../lib/me.js';
import { loadProjects } from '../lib/projects.js';
import { isTeam } from '../lib/shared.js';
import { maySee } from '../lib/team/access.js';
import { FlagMark, Icon } from './Icons.jsx';
import { momentOf } from './Talk.jsx';
import { useAccess } from './Team.jsx';

/** Everyone who can approve, and when they did. */
function Approvers({ node, onRemove, noteOf }) {
  if (!node.approvers.length) return null;
  return (
    <ul className="approvers">
      {node.approvers.map((p) => {
        const done = approvalOf(node, p.id);
        const flag = done ? 'done' : 'todo';
        return (
          <li key={p.id}>
            <i className={`dot flag-${flag}`} role="img" aria-label={done ? 'Approved' : 'Not approved yet'}><FlagMark status={flag} /></i>
            <span>{p.name || 'Someone'}</span>
            {done ? <small>{momentOf(done.at)}</small> : noteOf?.(p) && <small>{noteOf(p)}</small>}
            {onRemove && <button className="icon-button" title="Remove" aria-label={`Remove ${p.name}`} onClick={() => onRemove(p)}><Icon name="close" /></button>}
          </li>
        );
      })}
    </ul>
  );
}

/** The button to approve, only for people who may, once there is something to approve. */
function ApproveButton({ graph, id, onApprove }) {
  const node = nodeOf(graph, id);
  const you = youIn(node);
  if (!you || !canApprove(graph, id)) return null;
  return approvalOf(node, you.id)
    ? <button className="button approve-button" onClick={() => onApprove(graph, id)}>Take back my approval</button>
    : <button className="button is-main approve-button" onClick={() => onApprove(graph, id)}><Icon name="check" />Approve</button>;
}

/** On the card. */
export function ApprovalBody({ graph, id, onApprove }) {
  const node = nodeOf(graph, id);
  return (
    <>
      {!node.approvers.length && <p className="node-text">Choose who has to approve this.</p>}
      <Approvers node={node} />
      <ApproveButton graph={graph} id={id} onApprove={onApprove} />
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
export function ApprovalFields({ graph, id, set, onApprove }) {
  const team = useAccess();
  const node = nodeOf(graph, id);
  const { approvers, need } = node;
  const you = youIn(node);
  const isOpen = canApprove(graph, id);
  const some = need !== null;
  const noteOf = (p) => {
    if (!isTeam() || !team.known) return null;
    const person = team.known.people.find((o) => o.id === p.id);
    return !person ? 'Not in the team' : maySee(person, team.known.access.get(loadProjects().open)) ? null : 'Can’t see this project';
  };
  const change = (next) => set({ approvers: next, ...(node.approvals ? { approvals: node.approvals.filter((a) => next.some((p) => p.id === a.id)) } : {}), ...(some ? { need: Math.max(1, Math.min(need, next.length)) } : {}) });
  return (
    <>
      <div className="field"><span>Who approves</span>
        <Approvers node={node} noteOf={noteOf} onRemove={(p) => change(approvers.filter((o) => o.id !== p.id))} />
        <AddApprover node={node} team={team} onAdd={(p) => change([...approvers, p])} />
      </div>
      <div className="field"><span>How many have to approve</span>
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
      <div className="field"><span>Status</span>
        <p className="hint">{isApproved(node) && isOpen ? 'Approved. What comes after it can go on.' : !isOpen ? 'What comes before it has to be done first. Then it can be approved.' : ruleOf(node)}</p>
        {isOpen && !you && !isApproved(node) && approvers.length > 0 && (
          <p className="hint">{isTeam() ? 'Only they can do that, when they are signed in.' : `Only ${listNames(approvers, 'or')} can do that, by the name in Settings. ${me().name.trim() ? `Yours is ${me().name.trim()}.` : 'You have not filled in yours.'}`}</p>
        )}
        <div className="approve-row"><ApproveButton graph={graph} id={id} onApprove={onApprove} /></div>
      </div>
    </>
  );
}

/** In Overview: everything that only waits for people to approve it, with what waits for you first. */
export function WaitingForApproval({ graph, isFirst, onOpen }) {
  const list = toApprove(graph).map((a) => { const you = youIn(a.node); return { ...a, isYours: Boolean(you && !approvalOf(a.node, you.id)) }; }).sort((a, b) => b.isYours - a.isYours);
  if (!list.length) return null;
  return (
    <>
      <h3 className={isFirst ? 'first' : undefined}>Awaiting approval</h3>
      <ul className="ready">
        {list.map(({ graph: at, id, node, isYours }) => (
          <li key={placeOf(at, id)}>
            <button onClick={() => onOpen(pathOf(at), id)}>
              {labelOf(at, id)}{!node.name && ` on “${titleOf(at)}”`}
              <small>{isYours ? 'You can approve this' : node.approvers.length ? `By ${listNames(node.approvers.filter((p) => !approvalOf(node, p.id)), 'or')}` : 'Nobody is chosen to approve it'}</small>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
