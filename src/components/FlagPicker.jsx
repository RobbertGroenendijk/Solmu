import { useEffect, useRef } from 'react';
import { FLAGS } from '../config.js';
import { canStart, flagOf, taskKey } from '../lib/graph.js';
import { FlagMark } from './Icons.jsx';

/** The five flags as buttons. To do is off when everything before the task is done, because then it is awaiting. */
export function FlagChoices({ graph, nodeId, taskId, onPick, role }) {
  const flag = flagOf(graph, taskKey(nodeId, taskId));
  const free = canStart(graph, nodeId, taskId);
  return FLAGS.map((f) => (
    <button key={f.id} role={role} disabled={f.id === 'todo' && free} onClick={() => onPick(f.id)}
      title={f.id === 'todo' && free ? 'Everything it depends on is done' : undefined}
      className={`choice-${f.id}${flag === f.id ? ` is-current flag-${f.id}` : ''}`}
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
    ref.current.querySelector('.is-current')?.focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, []);
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const all = [...ref.current.querySelectorAll('button:not(:disabled)')];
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
