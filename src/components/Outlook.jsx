import { formatDate } from '../lib/dates.js';
import { outlookOf } from '../lib/outlook.js';
import { DAY, formatTime } from '../lib/time.js';

const STATES = {
  fine: { name: 'On time', flag: 'done' },
  tight: { name: 'Tight', flag: 'progress' },
  short: { name: 'Running short', flag: 'blocked' },
};
const time = (hours) => formatTime(Math.round(hours * 2) / 2); // To half an hour, for days that are longer with overtime.

/** Whether a milestone will be made, from the estimates of the work before it. */
export default function Outlook({ graph, id, className = '' }) {
  const o = outlookOf(graph, id);
  if (!o || o.state === 'done') return null;
  const some = o.unknown > 0 && `${o.unknown} ${o.unknown === 1 ? 'task has' : 'tasks have'} no estimate`;
  if (o.state === 'unknown') return <p className={`${className} outlook-note`}>Can’t tell if it will be on time: {some}.</p>;
  const ready = `Ready ${formatDate(o.ready)}${o.unknown ? ' or later' : ''}`;
  if (o.state === 'undated') return <p className={`${className} outlook-note`}>Needs {time(o.takes)} of work. {ready}{o.unknown ? '' : ' at the earliest'}.{some && ` ${some}.`}</p>;
  const { name, flag } = STATES[o.state];
  const left = `${o.has / DAY} working ${o.has === DAY ? 'day' : 'days'}`;
  const most = Math.max(o.takes, o.has);
  const spare = o.spare < 0 ? `${time(-o.spare)} short` : o.spare > 0 ? `${time(o.spare)} to spare` : 'Nothing to spare';
  return (
    <div className={`${className} outlook`}>
      <p><span className={`label flag-${flag}`}>{name}{o.unknown > 0 && o.state !== 'short' ? ' so far' : ''}</span><b>{spare}</b></p>
      <div className="outlook-bar" role="img" aria-label={`Needs ${time(o.takes)} of ${left}`}>
        <i className={`flag-${flag}`} style={{ width: `${(o.takes / most) * 100}%` }} />
        {o.spare < 0 && <s style={{ left: `${(o.has / most) * 100}%` }} />}
      </div>
      <p className="outlook-note">Needs {time(o.takes)} of work, with {o.has ? `${left} left` : 'no working days left'}. {ready}.{some && ` ${some}.`}</p>
    </div>
  );
}
