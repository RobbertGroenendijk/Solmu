import { FLAGS, flagName } from '../config.js';
import { canStart, comesAfterCut, flagOf, hasSubTasks, nodeOf } from '../lib/graph.js';
import { FlagMark } from './Icons.jsx';

/** Every flag as a button, for a task in a graph. A flag that could not show is off, with the reason in its tooltip. parts is what its sub-tasks are called. */
export function FlagChoices({ graph, id, onPick, role, parts = 'sub-tasks' }) {
  const task = nodeOf(graph, id);
  const flag = flagOf(graph, id);
  const outerCut = graph.context?.cut ? 'The task this is part of is cut' : undefined;
  const free = canStart(graph, id);
  const afterCut = comesAfterCut(graph, id);
  const reasonOff = (f) => {
    if (outerCut) return outerCut;
    if (afterCut && ['todo', 'ready', 'progress', 'review'].includes(f)) return 'It depends on something that was cut';
    if (free && f === 'todo') return 'Everything it depends on is done';
    return undefined;
  };
  // The sub-tasks decide, so only cutting is left to choose.
  if (hasSubTasks(task)) {
    const isCut = task.status === 'cut';
    return (
      <>
        <button role={role} disabled className={`is-current is-derived flag-${flag}`}><FlagMark status={flag} />{flagName(flag)}</button>
        <button role={role && 'menuitem'} disabled={Boolean(outerCut)} title={outerCut} onClick={() => onPick(isCut ? 'todo' : 'cut')}>
          {!isCut && <FlagMark status="cut" />}{isCut ? 'Bring back' : 'Cut'}
        </button>
        <p>Follows its {parts}.</p>
      </>
    );
  }
  return FLAGS.map((f) => (
    <button key={f.id} role={role} disabled={Boolean(reasonOff(f.id))} title={reasonOff(f.id)} onClick={() => onPick(f.id)}
      className={flag === f.id ? `is-current flag-${f.id}` : ''}
      {...(role ? { 'aria-checked': flag === f.id } : { 'aria-pressed': flag === f.id })}>
      <FlagMark status={f.id} />{f.name}
    </button>
  ));
}
