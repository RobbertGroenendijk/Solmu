import { useEffect, useMemo, useRef, useState } from 'react';
import { flagName } from '../config.js';
import { flagOf } from '../lib/graph.js';
import { findTasks } from '../lib/search.js';
import { FlagMark, Icon } from './Icons.jsx';

const SHOWN = 40; // Enough to scroll through. Typing more finds the rest.

/** The search bar on a board. It finds tasks on every board, and `onPick` goes to one. `inputRef` is to focus it. */
export default function Search({ board, graph, inputRef, onPick }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const list = useRef(null);
  const found = useMemo(() => (open ? findTasks(board, text, graph) : []), [open, board, text, graph]);
  const shown = found.slice(0, SHOWN);
  const current = Math.min(at, shown.length - 1);
  const isShown = open && text.trim() !== '';
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [current]);

  const close = () => { setText(''); setAt(0); inputRef.current.blur(); };
  const pick = (task) => { close(); onPick(task); };
  const onKeyDown = (e) => {
    e.stopPropagation(); // While typing here, no shortcuts.
    if (e.key === 'Escape') close();
    if (e.key === 'Enter' && shown[current]) pick(shown[current]);
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && shown.length) {
      e.preventDefault();
      setAt((current + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length);
    }
  };

  return (
    <div className={`search${open || text ? ' is-open' : ''}`} role="search">
      <Icon name="search" />
      <input ref={inputRef} value={text} placeholder="Search tasks" title="Search tasks (/)" aria-label="Search tasks" autoComplete="off" spellCheck={false}
        role="combobox" aria-expanded={isShown} aria-controls="search-results" aria-activedescendant={isShown && shown.length ? `search-${current}` : undefined}
        onChange={(e) => { setText(e.target.value); setAt(0); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown} />
      {text && <button className="icon-button" aria-label="Clear" onMouseDown={(e) => e.preventDefault()} onClick={() => { setText(''); inputRef.current.focus(); }}><Icon name="close" /></button>}
      {isShown && (
        // Pressing in the list keeps the focus in the field, so the list stays until something is picked.
        <div className="search-results" onMouseDown={(e) => e.preventDefault()}>
          <ul ref={list} id="search-results" role="listbox" aria-label="Tasks found">
            {shown.map((task, i) => {
              const flag = flagOf(task.graph, task.id);
              return (
                <li key={`${task.trail.join('/')} ${task.id} ${i}`} id={`search-${i}`} role="option" aria-selected={i === current} onPointerMove={() => setAt(i)} onClick={() => pick(task)}>
                  <i className={`dot flag-${flag}`} title={flagName(flag)}><FlagMark status={flag} /></i>
                  <span>{task.name}<small>{task.trail.join(' / ')}</small></span>
                  {task.department && <i className="department-dot" style={{ background: task.department.color }} title={task.department.name} />}
                </li>
              );
            })}
          </ul>
          {!found.length && <p>No tasks found. Try a name, department, owner or key.</p>}
          {found.length > SHOWN && <p>{found.length - SHOWN} more. Keep typing to narrow it down.</p>}
        </div>
      )}
    </div>
  );
}
