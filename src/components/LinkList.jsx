import { flagName } from '../config.js';
import { linksOf, locate, splitKey } from '../lib/graph.js';
import { FlagMark, Icon } from './Icons.jsx';
import { useFold } from './ListLimit.jsx';
import Port from './Port.jsx';

/**
 * What comes into a network from outside, on its request node, or what waits for it, on its done node. Each has a pin
 * of its own, where the wires to and from the tasks in the network meet.
 */
export default function LinkList({ graph, cardKey, side, onGo }) {
  const isIn = side === 'in';
  const links = linksOf(graph)[side];
  const { isLong, limit, all, setAll } = useFold(links.length);
  if (!links.length) return null;
  const go = (link) => {
    const place = locate(link.graph, link.key);
    onGo({ graph: place.graph, id: splitKey(place.id).card });
  };
  return (
    <div className="links">
      <h4>{isIn ? 'Comes in' : 'Goes out to'}</h4>
      <ul className={`merged combined links-${side}`}>
        {(isLong && !all ? links.slice(0, limit) : links).map((link) => {
          const about = [link.parent && `In ${link.parent}`, link.whole && (isIn ? 'Before everything here' : 'After everything here')].filter(Boolean).join('. ');
          const port = <Port id={cardKey} side={isIn ? 'out' : 'in'} pin={link.pin} label={link.name} />;
          return (
            <li key={link.pin}>
              {!isIn && port}
              <button className="merged-source" title={`${link.name}${link.flag ? `: ${flagName(link.flag).toLowerCase()}` : ''}. Go there.`} onClick={() => go(link)}>
                <span>{link.name}{about && <small>{about}</small>}</span>
                {link.flag ? <i className={`dot flag-${link.flag}`}><FlagMark status={link.flag} /></i> : <Icon name="notify" />}
              </button>
              {isIn && port}
            </li>
          );
        })}
        {isLong && <li><button className="add-task more-tasks" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${links.length - limit} more`}</button></li>}
      </ul>
    </div>
  );
}
