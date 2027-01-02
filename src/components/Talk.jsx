import { useState } from 'react';
import { flagName, priorityName } from '../config.js';
import { formatDate, toDay } from '../lib/dates.js';
import { departmentOf } from '../lib/departments.js';
import { withComment, withoutComment } from '../lib/history.js';
import { me, setMyName } from '../lib/me.js';
import { formatTime } from '../lib/time.js';
import { Icon } from './Icons.jsx';

/** For example: 14 Jan, 09:30. */
export const momentOf = (at) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
/** Your own entries follow when you change your name. */
export const nameOf = (by) => (by?.id === me().id ? me().name || 'You' : by?.name || 'Someone');

const FIELDS = {
  name: ['Name', (v) => `“${v}”`],
  department: ['Department', (v) => departmentOf(v).name],
  owner: ['Owner', (v) => v],
  status: ['Status', flagName],
  priority: ['Priority', priorityName],
  due: ['Due date', (v) => formatDate(toDay(v), 'long')],
  estimate: ['Time estimate', formatTime],
  spent: ['Time spent', formatTime],
  jira: ['Jira issue', (v) => v],
  payload: ['Payload', (v) => v],
  doneBy: ['Done by', (v) => (v === 'agent' ? 'an AI agent' : 'a person')],
};
const say = (as, value) => { try { return as(value); } catch { return value; } };

function told({ what, from, to }) {
  if (what === 'created') return 'Added this';
  if (what === 'moved') return `Moved it to “${to}”`;
  if (what === 'needs') return to ? `Now depends on “${to}”` : `No longer depends on “${from}”`;
  if (what === 'description') return 'Changed the description';
  if (what === 'approvers') return to ? `Changed who approves: ${to}` : 'Removed everyone who approves';
  if (what === 'forApproval') return to ? 'Included it in the approval process' : 'Left it out of the approval process';
  if (what === 'approved') return to ? 'Approved this' : 'No longer approved';
  if (what === 'approvals') return to ? `Approved now: ${to}` : `No longer approved: ${from}`;
  const [name, as] = FIELDS[what];
  if (to === null) return `${name}: removed ${say(as, from)}`;
  return `${name}: ${from === null ? '' : `${say(as, from)} to `}${say(as, to)}`;
}

/** What people said about a task, and what changed on it. */
export default function Talk({ node, onChange }) {
  const [text, setText] = useState('');
  const [name, setName] = useState(me().name);
  const [asksName] = useState(!me().name);
  const comments = node.comments || [];
  const history = node.history || [];
  const add = () => {
    if (!text.trim()) return;
    if (asksName) setMyName(name.trim());
    onChange(withComment(node, text, me()));
    setText('');
  };
  return (
    <section className="talk">
      <h3>Comments{comments.length > 0 && ` (${comments.length})`}</h3>
      {comments.length > 0 && (
        <ul>
          {comments.map((c) => (
            <li key={c.id}>
              <p><b>{nameOf(c.by)}</b> <small>{momentOf(c.at)}</small></p>
              {c.by?.id === me().id && <button className="icon-button" title="Delete this comment" aria-label="Delete this comment" onClick={() => onChange(withoutComment(node, c.id))}><Icon name="close" /></button>}
              <p className="said">{c.text}</p>
            </li>
          ))}
        </ul>
      )}
      <textarea rows={2} aria-label="New comment" placeholder="Write a comment" value={text} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } }} />
      {text && (
        <div className="talk-send">
          {asksName && <input aria-label="Your name" placeholder="Your name" value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} />}
          <button className="button" disabled={!text.trim()} title="Ctrl+Enter" onClick={add}>Add comment</button>
        </div>
      )}
      {history.length > 0 && (
        <details>
          <summary>History</summary>
          <ul className="history">
            {[...history].reverse().map((h) => <li key={h.id}><span>{told(h)}</span><small>{nameOf(h.by)}, {momentOf(h.at)}</small></li>)}
          </ul>
        </details>
      )}
    </section>
  );
}
