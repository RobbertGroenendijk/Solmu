import { useEffect, useRef, useState } from 'react';
import { flagName } from '../config.js';
import { flagOf } from '../lib/graph.js';
import { FlagMark, Icon } from './Icons.jsx';

const SHOWN = 60; // Enough to scroll through. Typing finds the rest.

/** Picks the board that a task moves to. `boards` comes from boardsFor(). */
export default function MoveDialog({ name, boards, onPick, onClose }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const [text, setText] = useState('');
  useEffect(() => {
    dialog.current.showModal();
    // On a phone, focusing would cover the list with the keyboard.
    if (window.matchMedia('(pointer: fine)').matches) input.current.focus();
    else dialog.current.focus();
  }, []);

  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // Every task has a board, but most are empty. Those only show when you look for them.
  const found = words.length ? boards.filter((b) => words.every((w) => [b.name, ...b.trail].join(' ').toLowerCase().includes(w))) : boards.filter((b) => b.isUsed);

  return (
    <dialog ref={dialog} className="dialog merge-dialog" tabIndex={-1} aria-labelledby="move-title" onClose={onClose} onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <form onSubmit={(e) => { e.preventDefault(); if (words.length && found.length) onPick(found[0].path); }}>
        <div className="dialog-head">
          <h2 id="move-title">Move “{name}” to</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><Icon name="close" /></button>
        </div>
        <input ref={input} value={text} placeholder="Find a board or task" aria-label="Find a board or task" onChange={(e) => setText(e.target.value)} />
        <div className="merge-list">
          <ul>
            {found.slice(0, SHOWN).map((b) => {
              const outer = b.graph.context;
              const flag = outer && flagOf(outer.outer, outer.id);
              return (
                <li key={b.path.join('/')}>
                  <button type="button" onClick={() => onPick(b.path)}>
                    {flag ? <i className={`dot flag-${flag}`} title={flagName(flag)}><FlagMark status={flag} /></i> : <i className="dot"><Icon name="board" /></i>}
                    <span>{b.name}{b.trail.length > 0 && <small>{b.trail.join(' / ')}</small>}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {found.length > SHOWN && <p className="hint">{found.length - SHOWN} more. Type a name to find them.</p>}
          {!found.length && <p className="hint">{words.length ? 'No board or task with that name.' : 'There is no other board with tasks yet.'}</p>}
          {!words.length && <p className="hint">To move it into a task without sub-tasks, type the name of that task.</p>}
        </div>
      </form>
    </dialog>
  );
}
