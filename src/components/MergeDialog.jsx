import { useEffect, useRef, useState } from 'react';
import { flagName } from '../config.js';
import { flagOf, titleOf } from '../lib/graph.js';
import { FlagMark, Icon } from './Icons.jsx';

const SHOWN = 60; // Enough to scroll through. Typing finds the rest.

/** Picks the task or request that a merge node follows. `sources` comes from mergeSources(). */
export default function MergeDialog({ sources, current, onPick, onClose }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const [text, setText] = useState('');
  useEffect(() => {
    dialog.current.showModal();
    // On a phone, focusing would cover the list with the keyboard.
    if (window.matchMedia('(pointer: fine)').matches) input.current.focus();
    else dialog.current.focus();
  }, []);

  const words = text.trim().toLowerCase().split(/\s+/);
  const found = sources.filter((s) => {
    const said = [s.name, ...s.trail, s.key].join(' ').toLowerCase();
    return words.every((w) => said.includes(w));
  });
  const groups = new Map();
  for (const s of found.slice(0, SHOWN)) {
    const top = s.graph.context?.root || s.graph;
    groups.set(top, [...(groups.get(top) || []), s]);
  }

  return (
    <dialog ref={dialog} className="dialog merge-dialog" tabIndex={-1} aria-labelledby="merge-title" onClose={onClose} onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim() && found.length) onPick(found[0].key); }}>
        <div className="dialog-head">
          <h2 id="merge-title">Merge from another network</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><Icon name="close" /></button>
        </div>
        <input ref={input} value={text} placeholder="Find a task by name or key" aria-label="Find a task by name or key" onChange={(e) => setText(e.target.value)} />
        <div className="merge-list">
          {[...groups].map(([top, items]) => (
            <section key={top.id} aria-label={titleOf(top)}>
              <h3>{titleOf(top)}</h3>
              <ul>
                {items.map((s) => {
                  const flag = flagOf(s.graph, s.id);
                  return (
                    <li key={s.key}>
                      <button type="button" aria-current={s.key === current || undefined} onClick={() => onPick(s.key)}>
                        <i className={`dot flag-${flag}`} title={flagName(flag)}><FlagMark status={flag} /></i>
                        <span>{s.whole ? 'Whole request' : s.name}{s.trail.length > 1 && <small>{s.trail.slice(1).join(' / ')}</small>}</span>
                        <code>{s.key}</code>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {found.length > SHOWN && <p className="hint">{found.length - SHOWN} more. Type a name to find them.</p>}
          {!found.length && <p className="hint">{sources.length ? 'No task with that name or key that can come before this.' : 'There is nothing in another network that can come before this.'}</p>}
        </div>
      </form>
    </dialog>
  );
}
