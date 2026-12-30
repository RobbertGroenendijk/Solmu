import { useState } from 'react';
import { boardOf, flagOf, hasSubTasks } from '../lib/graph.js';
import { DAY, formatTime, hoursIn, readTime, spentOn, timeIn, timeOf } from '../lib/time.js';

/** A field for a length of time. What can be read is saved while typing, and is written out neatly after. */
function TimeField({ id, label, value, onChange, children }) {
  const [text, setText] = useState(null); // Only while typing.
  const [wrong, setWrong] = useState(false);
  const type = (said) => {
    setText(said);
    setWrong(false);
    const hours = readTime(said);
    if (hours !== undefined && hours !== value) onChange(hours);
  };
  const finish = () => {
    if (text === null) return;
    const isRead = readTime(text) !== undefined;
    setWrong(!isRead);
    if (isRead) setText(null);
  };

  return (
    <div className="field">
      <span><label htmlFor={id}>{label}</label></span>
      <input id={id} value={text ?? (value ? formatTime(value) : '')} placeholder="Such as 4h, 3d, 1w or 1m" autoComplete="off" aria-invalid={wrong}
        onChange={(e) => type(e.target.value)} onBlur={finish} onKeyDown={(e) => { if (e.key === 'Enter') finish(); }} />
      {wrong && <p className="waiting" role="alert">Use months, weeks, days, hours or minutes, such as 1m, 1w, 2d 4h or 30min.</p>}
      {children}
    </div>
  );
}

/** How long a task takes. */
export default function EstimateField({ graph, task, onChange }) {
  const inside = hasSubTasks(task) ? timeIn(boardOf(graph, task.id)) : null;
  const sum = inside ? hoursIn(inside.parts) : 0;
  return (
    <TimeField id="node-estimate" label="Time estimate" value={task.estimate} onChange={onChange}>
      {sum > 0 && <p className="hint">Its sub-tasks add up to {formatTime(sum)}. {task.estimate ? 'That counts instead of the estimate here.' : 'You can leave this empty.'}</p>}
    </TimeField>
  );
}

const STEPS = [[1, '1h'], [DAY / 2, '4h'], [DAY, '1d']];

/** How long it really took, or took so far. */
export function SpentField({ graph, task, onChange }) {
  const spent = spentOn(task);
  const inside = spent - (task.spent || 0);
  const estimate = hoursIn(timeOf(graph, task.id).parts);
  const isDone = flagOf(graph, task.id) === 'done';
  const over = spent - estimate;
  return (
    <TimeField id="node-spent" label="Time spent" value={task.spent || null} onChange={onChange}>
      <div className="time-steps" role="group" aria-label="Add time">
        {STEPS.map(([hours, name]) => <button key={name} className="button" aria-label={`Add ${name}`} onClick={() => onChange((task.spent || 0) + hours)}>+ {name}</button>)}
      </div>
      {inside > 0 && <p className="hint">With its sub-tasks: {formatTime(spent)}.</p>}
      {spent > 0 && estimate > 0 && (
        <p className={over > 0 ? 'waiting' : 'hint'}>
          {over > 0 ? `${formatTime(over)} more than estimated.` : isDone ? (over < 0 ? `${formatTime(-over)} less than estimated.` : 'Just as estimated.') : over < 0 ? `${formatTime(-over)} left of the estimate.` : 'All of the estimate is used.'}
        </p>
      )}
    </TimeField>
  );
}
