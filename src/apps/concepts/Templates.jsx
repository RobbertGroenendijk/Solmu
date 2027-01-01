import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icons.jsx';
import { isBox, isNode, isEnd } from './cards.js';
import { READY, changeTemplates, loadTemplates } from './templates.js';

const countOf = (items) => { const n = items.filter((i) => isNode(i) && !isEnd(i)).length; return `${n} ${n === 1 ? 'node' : 'nodes'}${items.some(isBox) ? ' and boxes' : ''}`; };

/** Boards to start from: those that come with Solmu, and your own, which you rename and delete here too. */
export default function Templates({ onPick, onClose }) {
  const dialog = useRef(null);
  const [own, setOwn] = useState(null);
  const [asking, setAsking] = useState(null);
  useEffect(() => { dialog.current.showModal(); dialog.current.focus(); loadTemplates().then(setOwn).catch(() => setOwn([])); }, []);
  const change = (fn) => { setOwn(fn); changeTemplates(fn).catch(() => {}); };
  return (
    <dialog ref={dialog} className="dialog template-dialog" tabIndex={-1} aria-labelledby="template-title" onClose={onClose} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div>
        <div className="dialog-head"><h2 id="template-title">Templates</h2><button className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><Icon name="close" /></button></div>
        <ul className="templates">
          {READY.map((t) => <li key={t.id}><div><strong>{t.name}</strong><small>{t.about}</small></div><button className="button is-main" aria-label={`Add ${t.name}`} onClick={() => onPick(t.name, t.make())}>Add</button></li>)}
        </ul>
        <h3>Your own</h3>
        {own && !own.length && <p className="hint">None yet. Select nodes or a group box, and press <b>Save as template</b> in Parameters.</p>}
        <ul className="templates">
          {(own || []).map((t) => (
            <li key={t.id}>
              <div><input aria-label="Name of the template" defaultValue={t.name} onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== t.name) change((all) => all.map((o) => (o.id === t.id ? { ...o, name } : o))); }} /><small>{countOf(t.inside)}</small></div>
              {asking === t.id ? (
                <><button className="button is-danger" onClick={() => { change((all) => all.filter((o) => o.id !== t.id)); setAsking(null); }}>Delete</button><button className="button is-quiet" onClick={() => setAsking(null)}>Keep</button></>
              ) : (
                <><button className="button is-main" aria-label={`Add ${t.name}`} onClick={() => onPick(t.name, t.inside)}>Add</button><button className="icon-button" title="Delete" aria-label={`Delete the template ${t.name}`} onClick={() => setAsking(t.id)}><Icon name="trash" /></button></>
              )}
            </li>
          ))}
        </ul>
        <p className="hint">All projects share your own templates. They keep the pictures, but not statuses, approvals and comments.</p>
      </div>
    </dialog>
  );
}
