import { useState } from 'react';
import { boardOf, hasSubTasks } from '../lib/graph.js';
import { formatTime, hoursIn, readTime, timeIn } from '../lib/time.js';

/** How long a task takes. What can be read is saved while typing, and is written out neatly after. */
export default function EstimateField({ graph, task, onChange }) {
  const [text, setText] = useState(null); // Only while typing.
  const [wrong, setWrong] = useState(false);
  const inside = hasSubTasks(task) ? timeIn(boardOf(graph, task.id)) : null;
  const sum = inside ? hoursIn(inside.parts) : 0;

  const type = (value) => {
    setText(value);
    setWrong(false);
    const hours = readTime(value);
    if (hours !== undefined && hours !== task.estimate) onChange(hours);
  };
  const finish = () => {
    if (text === null) return;
    const isRead = readTime(text) !== undefined;
    setWrong(!isRead);
    if (isRead) setText(null);
  };

  return (
    <div className="field">
      <span><label htmlFor="node-estimate">Time estimate</label></span>
      <input id="node-estimate" value={text ?? (task.estimate ? formatTime(task.estimate) : '')} placeholder="Such as 4h, 3d, 1w or 1m" autoComplete="off" aria-invalid={wrong}
        onChange={(e) => type(e.target.value)} onBlur={finish} onKeyDown={(e) => { if (e.key === 'Enter') finish(); }} />
      {wrong && <p className="waiting" role="alert">Use months, weeks, days, hours or minutes, such as 1m, 1w, 2d 4h or 30min.</p>}
      {sum > 0 && <p className="hint">Its sub-tasks add up to {formatTime(sum)}. {task.estimate ? 'That counts instead of the estimate here.' : 'You can leave this empty.'}</p>}
    </div>
  );
}
