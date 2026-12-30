import { flagName } from '../config.js';
import { flagOf, mergedOf, nodeOf } from '../lib/graph.js';
import { FlagMark, Icon } from './Icons.jsx';
import { useFold } from './ListLimit.jsx';
import Port from './Port.jsx';

/** Where the tasks of a merge node are, in a few words. */
export function originOf(graph, id) {
  const merged = mergedOf(graph, id);
  const there = merged.filter((s) => !s.missing);
  if (!there.length) return 'Not in this browser';
  const boards = new Set(there.map((s) => s.trail.join(' / ')));
  return boards.size > 1 ? `From ${boards.size} boards` : `From ${there[0].trail.at(-1)}`;
}

/**
 * The sources of a merge node, to go to or to take out, or what a split node splits into. On a card, which is known by `cardKey`, each has a port of
 * its own, and only the first few show.
 */
export function MergedList({ graph, id, cardKey, onGo, onRemove }) {
  const merged = mergedOf(graph, id);
  const { isLong, limit, all, setAll } = useFold(merged.length);
  // The sub-tasks of one task are all in the same place, so that is not worth repeating.
  const isSame = nodeOf(graph, id).kind === 'split' && new Set(merged.map((s) => s.trail.join(' / '))).size < 2;
  const shown = !cardKey || all || !isLong ? merged : merged.slice(0, limit);
  return (
    <ul className={`merged${isSame ? ' combined' : ''}`}>
      {shown.map((s) => {
        const flag = s.missing ? 'todo' : flagOf(s.graph, s.id);
        return (
          <li key={s.key}>
            <button className="merged-source" disabled={s.missing} title={s.missing ? undefined : `${s.name}: ${flagName(flag).toLowerCase()}. Go there.`} onClick={() => onGo(s)}>
              <i className={`dot flag-${flag}`}><FlagMark status={flag} /></i>
              <span>{s.name}{!isSame && <small>{s.missing ? `Key ${s.key}` : s.trail.join(' / ')}</small>}</span>
            </button>
            {cardKey && <Port id={`${cardKey}/${s.key}`} side="out" label={s.name} />}
            {onRemove && merged.length > 1 && <button className="icon-button" aria-label={`Take out ${s.name}`} onClick={() => onRemove(s.key)}><Icon name="close" /></button>}
          </li>
        );
      })}
      {cardKey && isLong && <li><button className="add-task more-tasks" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${merged.length - limit} more`}</button></li>}
    </ul>
  );
}
