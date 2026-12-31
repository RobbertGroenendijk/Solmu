import { useEffect, useRef, useState } from 'react';
import { flagName } from '../config.js';
import { flagOf } from '../lib/graph.js';
import { Check, FlagMark, Icon } from './Icons.jsx';

const SHOWN = 60; // Enough to scroll through. Typing finds the rest.

/** Picks the tasks that a merge node follows. `sources` comes from mergeSources(). one is what a single one is called, and without keys they go by name only. */
export default function MergeDialog({ title = 'Merge from other boards', one = 'task', withKeys = true, sources, current = [], onPick, onClose }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState(current);
  const toggle = (key) => setPicked((keys) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]));
  useEffect(() => {
    dialog.current.showModal();
    // On a phone, focusing would cover the list with the keyboard.
    if (window.matchMedia('(pointer: fine)').matches) input.current.focus();
    else dialog.current.focus();
  }, []);

  const missing = picked.concat(current).filter((key, i, all) => all.indexOf(key) === i && !sources.some((s) => s.key === key));
  const ask = `Find ${one === 'item' ? 'an' : 'a'} ${one} by name${withKeys ? ' or key' : ''}`;
  const words = text.trim().toLowerCase().split(/\s+/);
  const found = sources.filter((s) => {
    const said = [s.name, ...s.trail, s.key].join(' ').toLowerCase();
    return words.every((w) => said.includes(w));
  });
  const groups = new Map();
  for (const s of found.slice(0, SHOWN)) {
    groups.set(s.graph, [...(groups.get(s.graph) || []), s]);
  }

  return (
    <dialog ref={dialog} className="dialog merge-dialog" tabIndex={-1} aria-labelledby="merge-title" onClose={onClose} onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <form onSubmit={(e) => { e.preventDefault(); 
        // Enter picks the first one found, and then confirms.
        if (text.trim()) { if (found.length) { toggle(found[0].key); setText(''); } } else if (picked.length) onPick(picked);
      }}>
        <div className="dialog-head">
          <h2 id="merge-title">{title}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><Icon name="close" /></button>
        </div>
        <input ref={input} value={text} placeholder={ask} aria-label={ask} onChange={(e) => setText(e.target.value)} />
        <div className="merge-list">
          {[...groups.values()].map((items) => (
            <section key={items[0].key} aria-label={items[0].trail.join(' / ')}>
              <h3>{items[0].trail.join(' / ')}</h3>
              <ul>
                {items.map((s) => {
                  const flag = flagOf(s.graph, s.id);
                  return (
                    <li key={s.key}>
                      <button type="button" role="checkbox" aria-checked={picked.includes(s.key)} className={picked.includes(s.key) ? 'is-on' : ''} onClick={() => toggle(s.key)}>
                        <Check on={picked.includes(s.key)} />
                        <i className={`dot flag-${flag}`} title={flagName(flag)}><FlagMark status={flag} /></i>
                        <span>{s.name}</span>
                        {withKeys && <code>{s.key}</code>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {missing.length > 0 && !text.trim() && (
            <section aria-label="Missing">
              <h3>Missing</h3>
              <ul>
                {missing.map((key) => (
                  <li key={key}><button type="button" role="checkbox" aria-checked={picked.includes(key)} className={picked.includes(key) ? 'is-on' : ''} onClick={() => toggle(key)}><Check on={picked.includes(key)} /><span>Not in this browser</span><code>{key}</code></button></li>
                ))}
              </ul>
            </section>
          )}
          {found.length > SHOWN && <p className="hint">{found.length - SHOWN} more. Type a name to find them.</p>}
          {!found.length && <p className="hint">{sources.length ? `No ${one} with that name${withKeys ? ' or key' : ''} that can come before this.` : `There is no other ${one} that can come before this.`}</p>}
        </div>
        <div className="notify-actions">
          <button type="button" className="button is-main" disabled={!picked.length} onClick={() => onPick(picked)}>{picked.length > 1 ? `Merge ${picked.length} ${one}s` : 'Merge'}</button>
        </div>
      </form>
    </dialog>
  );
}
