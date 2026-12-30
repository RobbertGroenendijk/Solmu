import { flagOf, labelOf, ownerOf, pathOf, placeOf } from '../lib/graph.js';
import { displayName } from '../lib/people.js';
import { decidedBy } from '../lib/schedule.js';
import { formatTime } from '../lib/time.js';
import { FlagMark } from './Icons.jsx';

/** The tasks that decide when something is ready. `isShown` is whether the board and timeline light them up. */
export default function Decided({ graph, id, onOpen, isShown, onShow }) {
  const chain = decidedBy(graph, id);
  if (!chain.length) return null;
  return (
    <section className="field decided">
      <span>What decides the date</span>
      <ol>
        {chain.map((c) => {
          const flag = flagOf(c.graph, c.id);
          return (
            <li key={placeOf(c.graph, c.id)}>
              <button title="Go to it" onClick={() => onOpen(pathOf(c.graph), c.id)}>
                <i className={`dot flag-${flag}`}><FlagMark status={flag} /></i>
                <span>{labelOf(c.graph, c.id)}{c.isPerson && <small>Waits for {displayName(ownerOf(c.graph, c.id))}, who is on the one before</small>}</span>
                <b>{formatTime(c.end - c.start)}</b>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="hint">If one of these takes longer, this gets later. To be ready sooner, make one of these shorter.</p>
      <button className="button" aria-pressed={isShown} onClick={onShow}>{isShown ? 'Stop highlighting' : 'Highlight them'}</button>
    </section>
  );
}
