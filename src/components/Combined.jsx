import { useState } from 'react';
import { flagName } from '../config.js';
import { flagOf, locate, sourcesOf, splitKey } from '../lib/graph.js';
import { FlagMark } from './Icons.jsx';
import Port from './Port.jsx';

const SHOWN = 8;

/**
 * What is wired into a combine node, each with a pin of its own, and an empty pin for the next one.
 * `pins` has the ids of the wires in the order to list them, separated by spaces.
 */
export default function CombinedList({ graph, id, cardKey, pins = '', onGo }) {
  const [all, setAll] = useState(false);
  const order = pins.split(' ');
  const rank = (s) => (order.includes(s.wire.id) ? order.indexOf(s.wire.id) : order.length); // Wires from further out come last.
  const sources = [...sourcesOf(graph, id)].sort((a, b) => rank(a) - rank(b));
  const long = sources.length > SHOWN + 1;
  const go = (s) => {
    const place = locate(s.graph, s.key);
    onGo({ graph: place.graph, id: splitKey(place.id).card });
  };
  return (
    <ul className="merged combined">
      {(long && !all ? sources.slice(0, SHOWN) : sources).map((s) => {
        const flag = flagOf(s.graph, s.key);
        return (
          <li key={s.wire.id}>
            <Port id={cardKey} side="in" pin={s.wire.id} label={s.name} />
            <button className="merged-source" title={`${s.name}: ${flagName(flag).toLowerCase()}. Go there.`} aria-label={`${s.name}: ${flagName(flag)}`} onClick={() => go(s)}>
              <span>{s.name}{s.parent && <small>{s.parent}</small>}</span>
              <i className={`dot flag-${flag}`}><FlagMark status={flag} /></i>
            </button>
          </li>
        );
      })}
      {long && <li><button className="add-task more-tasks" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${sources.length - SHOWN} more`}</button></li>}
      <li className="is-free"><Port id={cardKey} side="in" /><span>{sources.length ? 'Wire in another' : 'Wire in a task'}</span></li>
    </ul>
  );
}
