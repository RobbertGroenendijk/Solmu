import { formatDate } from '../lib/dates.js';
import { pathOf, placeOf } from '../lib/graph.js';
import { outlookOf, withoutEstimate } from '../lib/outlook.js';
import { DAY, formatTime } from '../lib/time.js';
import { FlagMark, Icon } from './Icons.jsx';

const STATES = {
  fine: { name: 'On time', flag: 'done' },
  tight: { name: 'Tight', flag: 'progress' },
  short: { name: 'Running short', flag: 'blocked' },
};
const time = (hours) => formatTime(Math.round(hours * 2) / 2); // To half an hour, for days that are longer with overtime.

/**
 * Whether a milestone will be made, from the estimates of the work before it, and how many of those are missing. With
 * `onOpen` it lists the tasks without one, to go to.
 */
export default function Outlook({ graph, id, className = '', onOpen }) {
  const o = outlookOf(graph, id);
  if (!o || o.state === 'done') return null;
  const some = o.unknown > 0 && (
    <>
      <p className={`${className} outlook-missing`}><Icon name="late" />{o.unknown} of {Math.max(o.open, o.unknown)} open {o.open === 1 ? 'task' : 'tasks'} {o.unknown === 1 ? 'has' : 'have'} no time estimate</p>
      {onOpen && (
        <ul className="counted outlook-tasks">
          {withoutEstimate(graph, id).map((t) => (
            <li key={placeOf(t.graph, t.id)}><button title="Go to it" onClick={() => onOpen(pathOf(t.graph), t.id)}><i className={`dot flag-${t.flag}`}><FlagMark status={t.flag} /></i>{t.name}</button></li>
          ))}
        </ul>
      )}
    </>
  );
  const isOpen = o.unknown + o.over > 0;
  if (o.state === 'unknown') return <>{some}<p className={`${className} outlook-note`}>Can’t tell yet if it will be on time.</p></>;
  const ready = `Ready ${formatDate(o.ready)}${o.unknown + o.over ? ' or later' : ''}`;
  if (o.state === 'undated') return <>{some}<p className={`${className} outlook-note`}>Needs {time(o.takes)} of work. {ready}{isOpen ? '' : ' at the earliest'}.</p></>;
  const { name, flag } = STATES[o.state];
  const left = `${o.has / DAY} working ${o.has === DAY ? 'day' : 'days'}`;
  const most = Math.max(o.takes, o.has);
  const spare = o.spare < 0 ? `${time(-o.spare)} short` : o.spare > 0 ? `${time(o.spare)} to spare` : 'Nothing to spare';
  return (
    <>
    <div className={`${className} outlook`}>
      <p><span className={`label flag-${flag}`}>{name}{isOpen && o.state !== 'short' ? ' so far' : ''}</span><b>{spare}</b></p>
      <div className="outlook-bar" role="img" aria-label={`Needs ${time(o.takes)} of ${left}`}>
        <i className={`flag-${flag}`} style={{ width: `${(o.takes / most) * 100}%` }} />
        {o.spare < 0 && <s style={{ left: `${(o.has / most) * 100}%` }} />}
      </div>
      <p className="outlook-note">Needs {time(o.takes)} of work, with {o.has ? `${left} left` : 'no working days left'}. {ready}.{o.over > 0 && ` ${o.over} ${o.over === 1 ? 'task' : 'tasks'} took the whole estimate and ${o.over === 1 ? 'is' : 'are'} not done.`}</p>
    </div>
    {some}
    </>
  );
}
