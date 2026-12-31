import { flagName } from '../config.js';
import { flagOf, locate, sourcesOf, splitKey } from '../lib/graph.js';
import { FlagMark } from './Icons.jsx';
import { useFold } from './ListLimit.jsx';
import Port from './Port.jsx';

/**
 * What is wired into a combine node, each with a pin of its own, and an empty pin for the next one.
 * one is what a single one is called. `pins` has the ids of the wires in the order to list them, separated by spaces.
 */
export default function CombinedList({ graph, id, cardKey, pins = '', one = 'task', onGo }) {
  const order = pins.split(' ');
  const rank = (s) => (order.includes(s.wire.id) ? order.indexOf(s.wire.id) : order.length); // Wires from further out come last.
  const sources = [...sourcesOf(graph, id)].sort((a, b) => rank(a) - rank(b));
  const { isLong, limit, all, setAll } = useFold(sources.length);
  const go = (s) => {
    const place = locate(s.graph, s.key);
    onGo({ graph: place.graph, id: splitKey(place.id).card });
  };
  return (
    <ul className="merged combined">
      {(isLong && !all ? sources.slice(0, limit) : sources).map((s) => {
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
      {isLong && <li><button className="add-task more-tasks" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${sources.length - limit} more`}</button></li>}
      <li className="is-free"><Port id={cardKey} side="in" /><span>{sources.length ? 'Wire in another' : `Wire in a ${one}`}</span></li>
    </ul>
  );
}
