import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { flagName } from '../config.js';
import { canLink, dependsOn, keyFrom, neededBy } from '../lib/dependencies.js';
import { addWire, combineWires, departmentIdsOf, flagOf, pathOf, removeWire } from '../lib/graph.js';
import { DepartmentLabel } from './Department.jsx';
import { FlagMark, Icon } from './Icons.jsx';

const SHOWN = 40; // Enough to scroll through. Typing finds the rest.

const Dot = ({ flag }) => (flag ? <i className={`dot flag-${flag}`} title={flagName(flag)}><FlagMark status={flag} /></i> : <i className="dot"><Icon name="notify" /></i>);

/** The status of a task in words, with a label for each department that works on it. */
export function Facts({ graph, id, flag }) {
  const ids = departmentIdsOf(graph, id);
  if (!flag && !ids.length) return null;
  return <span className="labels facts">{flag && <span className={`label flag-${flag}`}>{flagName(flag)}</span>}{ids.map((d) => <DepartmentLabel key={d} id={d} />)}</span>;
}

/** Finds a task to wire to. It stays open, so you can add several. */
function Picker({ graph, id, side, onPick, onClose }) {
  const [text, setText] = useState('');
  const box = useRef(null);
  const input = useRef(null);
  // On a phone, focusing would cover the list with the keyboard.
  const focus = () => { if (window.matchMedia('(pointer: fine)').matches) input.current.focus({ preventScroll: true }); };
  useEffect(() => {
    focus();
    box.current.scrollIntoView({ block: 'nearest' });
  }, []);
  const tasks = useMemo(() => canLink(graph, id, side), [graph, id, side]);
  const words = useDeferredValue(text).trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = tasks.filter((t) => { const said = [t.name, ...t.trail, t.key].join(' ').toLowerCase(); return words.every((w) => said.includes(w)); });
  const pick = (task) => { onPick(task); setText(''); focus(); };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
    if (e.key === 'Enter' && e.target === input.current) { e.preventDefault(); if (words.length && found.length) pick(found[0]); }
  };
  return (
    <div ref={box} className="picker" onKeyDown={onKeyDown}>
      <div className="picker-head">
        <input ref={input} value={text} placeholder={side === 'in' ? 'Find what it depends on' : 'Find what needs it'} aria-label={side === 'in' ? 'Find a task that comes before this one' : 'Find a task that comes after this one'} onChange={(e) => setText(e.target.value)} />
        <button className="button" onClick={onClose}>Done</button>
      </div>
      <ul>
        {found.slice(0, SHOWN).map((t) => (
          <li key={t.at}><button onClick={() => pick(t)}><Dot flag={flagOf(t.graph, t.id)} /><span>{t.name}{!t.isHere && <small>{t.trail.join(' / ')}</small>}<Facts graph={t.graph} id={t.id} flag={flagOf(t.graph, t.id)} /></span></button></li>
        ))}
      </ul>
      {found.length > SHOWN && <p className="hint">{found.length - SHOWN} more. Type a name to find them.</p>}
      {!found.length && <p className="hint">{words.length ? 'No task with that name can be added.' : 'There is no other task to add.'} Tasks that would have to wait for themselves are left out.</p>}
    </div>
  );
}

function List({ title, empty, entries, side, graph, id, editAt, onOpen, children }) {
  const [isAdding, setAdding] = useState(false);
  const add = (task) => {
    const [from, to] = side === 'in' ? [task.at, keyFrom(graph, id)] : [keyFrom(graph, id), task.at];
    editAt([], (main) => addWire(main, from, to));
  };
  return (
    <section className="dependencies">
      <h3>{title}</h3>
      {!entries.length && <p className="hint">{empty}</p>}
      <ul>
        {entries.map((d) => (
          <li key={d.place}>
            <button className="dependency" title="Go to it" onClick={() => onOpen(pathOf(d.graph), d.id)}><Dot flag={d.flag} /><span>{d.name}{d.about && <small>{d.about}</small>}<Facts graph={d.graph} id={d.id} flag={d.flag} /></span></button>
            {d.wire && <button className="icon-button" title="Remove this dependency" aria-label={`Remove the dependency ${side === 'in' ? 'on' : 'of'} ${d.name}`} onClick={() => editAt(d.path, (x) => removeWire(x, d.wire.id))}><Icon name="close" /></button>}
          </li>
        ))}
      </ul>
      {isAdding ? <Picker graph={graph} id={id} side={side} onPick={add} onClose={() => setAdding(false)} />
        : <div className="dependency-tools"><button className="button" onClick={() => setAdding(true)}><Icon name="plus" />Add a task</button>{children}</div>}
    </section>
  );
}

/** What a task or milestone waits for, and what waits for it. Both can be changed here. */
export default function Dependencies({ graph, id, before = 'Depends on', ...rest }) {
  const direct = graph.wires.filter((w) => w.to === id).length;
  return (
    <>
      <List title={before} empty="Nothing. It can start right away." entries={dependsOn(graph, id)} side="in" graph={graph} id={id} {...rest}>
        {direct > 1 && <button className="button is-quiet" title="Lead these through a combine node" onClick={() => rest.editAt(pathOf(graph), (x) => combineWires(x, id))}><Icon name="combine" />Combine wires</button>}
      </List>
      <List title="Needed by" empty="Nothing waits for this." entries={neededBy(graph, id)} side="out" graph={graph} id={id} {...rest} />
    </>
  );
}
