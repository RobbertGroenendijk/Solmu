import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flagName } from '../config.js';
import { flagOf } from '../lib/graph.js';
import { matching } from '../apps/concepts/requests.js';
import { FlagMark, Icon } from './Icons.jsx';

const SHOWN = 40; // Enough to scroll through. Typing finds the rest.

export const TaskDot = ({ task }) => { const flag = flagOf(task.graph, task.id); return <i className={`dot flag-${flag}`} title={flagName(flag)}><FlagMark status={flag} /></i>; };

/** The button that says which task it is, and opens the menu below. */
export const TaskButton = ({ task, isKnown, onOpen }) => (
  <button type="button" className={`task-choice${isKnown ? ' is-chosen' : ''}`} aria-haspopup="dialog" title={isKnown ? 'Choose another task' : 'Choose the task that fulfils this request'} onClick={(e) => onOpen(e.currentTarget.getBoundingClientRect())}>
    {task ? <TaskDot task={task} /> : <Icon name={isKnown ? 'check' : 'task'} />}
    <span data-draw="text">{task ? task.name : isKnown ? 'Fulfilled' : 'Choose the task'}</span><Icon name="down" />
  </button>
);

/**
 * A menu with the tasks of a project to choose one from, with a field to find it. `from` is the rectangle of the button that opened it.
 * like is a name to put similar ones first for, and current the key of the task that is chosen now.
 */
export default function TaskMenu({ from, tasks, like, current, onPick, onClose }) {
  const ref = useRef(null);
  const input = useRef(null);
  const [text, setText] = useState('');
  const [at, setAt] = useState({ left: 8, top: 8 });
  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = ref.current;
    const under = from.bottom + 4;
    setAt({ left: Math.max(8, Math.min(from.left, window.innerWidth - w - 8)), top: under + h <= window.innerHeight - 8 ? under : Math.max(8, from.top - h - 4 > 8 ? from.top - h - 4 : window.innerHeight - h - 8) });
  }, []);
  useEffect(() => {
    const opener = document.activeElement;
    // On a phone, focusing the field would cover the list with the keyboard.
    (window.matchMedia('(pointer: fine)').matches ? input.current : ref.current).focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, []);
  const found = matching(tasks, text, like);
  const onKeyDown = (e) => {
    e.stopPropagation(); // The keys of the canvas are off while this is open.
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    if (e.key === 'Enter' && e.target === input.current && text.trim() && found.length) { e.preventDefault(); onPick(found[0].key); }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [input.current, ...ref.current.querySelectorAll('button')];
    all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus();
  };
  return (
    <>
      <div className="scrim is-over" onPointerDown={(e) => e.stopPropagation()} onClick={onClose} />
      <div ref={ref} className="menu task-menu" role="dialog" aria-label="Choose a task" tabIndex={-1} style={at} onKeyDown={onKeyDown}>
        <input ref={input} value={text} placeholder="Find a task by name or key" aria-label="Find a task by name or key" onChange={(e) => setText(e.target.value)} />
        <div className="task-options">
          {current && <button type="button" onClick={() => onPick(null)}><Icon name="close" /><span>No task. The request is open again</span></button>}
          {found.slice(0, SHOWN).map((t) => (
            <button key={t.key} type="button" aria-current={t.key === current || undefined} onClick={() => onPick(t.key)}>
              <TaskDot task={t} /><span>{t.name}<small>{t.trail.join(' / ')}</small></span>{t.key === current && <Icon name="check" />}
            </button>
          ))}
          {found.length > SHOWN && <p>{found.length - SHOWN} more. Type a name to find them.</p>}
          {!found.length && <p>{tasks.size ? 'No task with that name or key.' : 'The task graph of this project has no tasks yet.'}</p>}
        </div>
      </div>
    </>
  );
}
