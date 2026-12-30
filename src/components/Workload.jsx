import { departmentOf } from '../lib/departments.js';
import { formatDate, today } from '../lib/dates.js';
import { displayName } from '../lib/people.js';
import { dayLength, readyDay, workloadOf } from '../lib/schedule.js';
import { comparedIn, formatTime } from '../lib/time.js';

/** How much work each person has left. */
export function Workload({ graph }) {
  const people = workloadOf(graph);
  if (!people.some((p) => p.owner)) return null;
  const most = Math.max(...people.map((p) => p.hours), 1);
  return (
    <>
      <h3>Work per person</h3>
      <ul className="workload">
        {people.map((p) => (
          <li key={p.owner ? displayName(p.owner).toLowerCase() : ''}>
            <p><span>{p.owner ? displayName(p.owner) : 'Nobody yet'}</span><b>{formatTime(p.hours)}</b></p>
            <div><i style={{ width: `${(p.hours / most) * 100}%` }} className={p.owner ? '' : 'is-nobody'} /></div>
            <small>{p.count} {p.count === 1 ? 'task' : 'tasks'}{p.owner && p.hours > 0 && `, done ${formatDate(readyDay(p.end, today(), dayLength(graph)))}${p.unknown ? ' or later' : ''}`}{p.unknown > 0 && `, ${p.unknown} without a known length`}</small>
          </li>
        ))}
      </ul>
    </>
  );
}

/** How estimates of finished work turned out, per department. */
export function Compared({ graph }) {
  const list = comparedIn(graph);
  if (!list.length) return null;
  return (
    <>
      <h3>Estimates and time spent</h3>
      <ul className="compared">
        {list.map(({ department, count, estimate, spent }) => {
          const { name, color } = department ? departmentOf(department) : { name: 'No department', color: '#a8a8a8' };
          const off = Math.round((spent / estimate - 1) * 100);
          return (
            <li key={department || ''}>
              <i className="department-dot" style={{ background: color }} />
              <span>{name}<small>{formatTime(spent)} spent, {formatTime(estimate)} estimated, {count} {count === 1 ? 'task' : 'tasks'}</small></span>
              <b className={off > 10 ? 'waiting' : ''}>{off > 0 ? `+${off}%` : off < 0 ? `−${-off}%` : 'Equal'}</b>
            </li>
          );
        })}
      </ul>
    </>
  );
}
