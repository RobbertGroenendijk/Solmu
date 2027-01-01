import { useEffect, useMemo, useRef, useState } from 'react';
import { flagName } from '../config.js';
import { flagOf } from '../lib/graph.js';
import { findTasks, readSearch } from '../lib/search.js';
import { FlagMark, Icon } from './Icons.jsx';
import SearchHelp from './SearchHelp.jsx';

const SHOWN = 40; // Enough to scroll through. Typing more finds the rest.

/**
 * The search bar on a board. It finds tasks on every board, and `onPick` goes to one. `inputRef` is to focus it.
 * What was typed is kept outside, because the board shows it too. one is what it finds: a task or a concept.
 */
export default function Search({ board, graph, text, onText: setText, inputRef, onPick, one = 'task' }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [help, setHelp] = useState(false);
  const box = useRef(null);
  const list = useRef(null);
  const found = useMemo(() => (open ? findTasks(board, text, graph) : []), [open, board, text, graph]);
  const shown = found.slice(0, SHOWN);
  const current = Math.min(at, shown.length - 1);
  const isShown = open && !help && text.trim() !== '';
  const { problem } = isShown ? readSearch(text) : {};
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [current]);
  useEffect(() => {
    if (!help) return undefined;
    const onPress = (e) => { if (!box.current.contains(e.target)) setHelp(false); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setHelp(false); } };
    document.addEventListener('pointerdown', onPress, true);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('pointerdown', onPress, true); document.removeEventListener('keydown', onKey, true); };
  }, [help]);

  const type = (value) => { setText(value); setAt(0); setHelp(false); };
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
    <div ref={box} className={`search${open || text || help ? ' is-open' : ''}`} role="search">
      <Icon name="search" />
      <input ref={inputRef} value={text} placeholder={`Search ${one}s`} title={`Search ${one}s (/)`} aria-label={`Search ${one}s`} autoComplete="off" autoCapitalize="none" spellCheck={false}
        role="combobox" aria-expanded={isShown} aria-controls="search-results" aria-activedescendant={isShown && shown.length ? `search-${current}` : undefined}
        onChange={(e) => type(e.target.value)} onFocus={() => { setOpen(true); setHelp(false); }} onBlur={() => setOpen(false)} onKeyDown={onKeyDown} />
      {text && <button className="icon-button" aria-label="Clear" onMouseDown={(e) => e.preventDefault()} onClick={() => { type(''); inputRef.current.focus(); }}><Icon name="close" /></button>}
      <button className="icon-button search-info" title="How to search" aria-label="How to search" aria-expanded={help} onMouseDown={(e) => e.preventDefault()}
        onClick={() => { setHelp(!help); if (!help) inputRef.current.blur(); }}><Icon name="info" /></button>
      {help && <SearchHelp one={one} onTry={(example) => { type(example); inputRef.current.focus(); }} />}
      {isShown && (
        // Pressing in the list keeps the focus in the field, so the list stays until something is picked.
        <div className="search-results" onMouseDown={(e) => e.preventDefault()}>
          <ul ref={list} id="search-results" role="listbox" aria-label={`${one === 'task' ? 'Tasks' : 'Concepts'} found`}>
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
          {problem && <p className="waiting">{problem}</p>}
          {!found.length && !problem && <p>No {one}s found.</p>}
          {found.length > SHOWN && <p>{found.length - SHOWN} more. Keep typing to narrow it down.</p>}
        </div>
      )}
    </div>
  );
}
