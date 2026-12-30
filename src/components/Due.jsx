import { useState } from 'react';
import { formatDate, readDate } from '../lib/dates.js';
import { dueOf, hasOvertime, heldUpBy, readyOf } from '../lib/schedule.js';
import { departmentIdOf, labelOf, nodeOf, ownerOf } from '../lib/graph.js';
import { departmentOf } from '../lib/departments.js';
import { displayName } from '../lib/people.js';
import { Icon } from './Icons.jsx';

const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;
const readyText = ({ day, isGuess }) => `${formatDate(day)}${isGuess ? ' or later' : ' at the earliest'}`;

/** A due date in a line of its own colour when it won't be made. */
export function DueMark({ due, long, onlyIcon }) {
  const text = `Due ${formatDate(due.day, 'long')}${due.isLate ? `. ${days(due.late)} late` : ''}`;
  if (onlyIcon) return <span className="due is-late" role="img" title={text} aria-label={text}><Icon name="late" /></span>;
  return <span className={`due${due.isLate ? ' is-late' : ''}`} title={text}>{due.isLate && <Icon name="late" />}{long ? formatDate(due.day, 'long') : `Due ${formatDate(due.day)}`}</span>;
}

/** Why a due date won't be made, or nothing. */
export function LateNote({ graph, id, className = '' }) {
  const due = dueOf(graph, id);
  if (!due?.isLate) return null;
  return <p className={`${className} late-note`}>{due.isOverdue ? 'Overdue' : `${days(due.late)} late`}: ready {readyText({ day: due.ready, isGuess: due.isGuess })}</p>;
}

/** The due date of a task or milestone. A milestone says below it whether it will be made (see Outlook.jsx). A date that is only partly typed is left alone until it is complete. */
export function DueField({ graph, id, label = 'Due date', hasOutlook, onChange }) {
  const { due } = nodeOf(graph, id);
  const [text, setText] = useState(due || '');
  const ready = readyOf(graph, id);
  const held = nodeOf(graph, id).kind === 'work' && ready ? heldUpBy(graph, id) : null;
  const type = (value) => {
    setText(value);
    if (readDate(value) && value !== due) onChange(value);
  };
  return (
    <div className="field">
      <span><label htmlFor="node-due">{label}</label></span>
      <div className="due-field">
        <input id="node-due" type="date" min="2000-01-01" max="2999-12-31" value={text} onChange={(e) => type(e.target.value)} />
        {due && <button className="icon-button" title="Remove the date" aria-label="Remove the date" onClick={() => onChange(null)}><Icon name="close" /></button>}
      </div>
      {hasOutlook ? null : dueOf(graph, id)?.isLate ? <LateNote graph={graph} id={id} /> : ready && <p className="hint">Can be ready {readyText(ready)}{hasOvertime(graph) ? ', with overtime' : ''}.</p>}
      {held && <p className="hint">It starts after “{labelOf(held.graph, held.id)}”, because {ownerOf(graph, id) ? `${displayName(ownerOf(graph, id))} does that first` : `everyone in ${departmentOf(departmentIdOf(graph, id)).name} is busy until then`}.</p>}
    </div>
  );
}
