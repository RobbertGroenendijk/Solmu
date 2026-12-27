import { useEffect, useRef } from 'react';
import { FLAGS, flagName } from '../config.js';
import { canStart, comesAfterCut, flagOf, hasSubTasks, nodeOf } from '../lib/graph.js';
import { FlagMark } from './Icons.jsx';

/** Every flag as a button, for a task in a graph. A flag that could not show is off, with the reason in its tooltip. */
export function FlagChoices({ graph, id, onPick, role }) {
  const task = nodeOf(graph, id);
  const flag = flagOf(graph, id);
  const outerCut = graph.context?.cut ? 'The task this is part of is cut' : undefined;
  const free = canStart(graph, id);
  const afterCut = comesAfterCut(graph, id);
  const reasonOff = (f) => {
    if (outerCut) return outerCut;
    if (afterCut && ['todo', 'ready', 'progress'].includes(f)) return 'It depends on something that was cut';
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
        <p>Follows its sub-tasks.</p>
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

/** The menu that opens from a flag on a node. */
export function FlagMenu({ x, y, onClose, ...choices }) {
  const ref = useRef(null);
  useEffect(() => {
    const opener = document.activeElement;
    (ref.current.querySelector('.is-current:not(:disabled)') || ref.current.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, []);
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const all = [...ref.current.querySelectorAll('button:not(:disabled)')];
      if (!all.length) return;
      all[(all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };
  return (
    <>
      <div className="scrim" onPointerDown={onClose} />
      <div ref={ref} className="menu flag-menu" role="menu" aria-label="Mark task as" style={{ left: x, top: y }} onKeyDown={onKeyDown}>
        <FlagChoices role="menuitemradio" {...choices} />
      </div>
    </>
  );
}
