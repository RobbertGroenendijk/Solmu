import { DEPARTMENTS, departmentOf } from '../config.js';
import { formatTime, hoursIn, timeIn } from '../lib/time.js';

const NONE = { id: 'none', name: 'No department', color: '#a8a8a8' };

/** The estimated time of the work in the open graph, split by department. */
export default function TimeBar({ graph }) {
  const { parts, missing } = timeIn(graph);
  const total = hoursIn(parts);
  const left = hoursIn(parts.filter((p) => !p.isDone));
  const ids = [...new Set(parts.map((p) => p.department))];
  const place = (id) => (id ? DEPARTMENTS.findIndex((d) => d.id === id) + 1 || 98 : 99);
  const split = ids.sort((a, b) => place(a) - place(b)).map((id) => {
    const own = parts.filter((p) => p.department === id);
    const open = hoursIn(own.filter((p) => !p.isDone));
    return { ...(id ? departmentOf(id) : NONE), hours: hoursIn(own), says: open ? `${formatTime(open)} left` : 'all done' };
  });
  return (
    <section className={`progress time-bar${total ? '' : ' is-empty'}`} aria-label="Estimated time">
      <strong>{total ? formatTime(total) : 'No time yet'}</strong>
      <div className="progress-track" aria-hidden="true">
        {split.map((d) => <i key={d.id} style={{ flexGrow: d.hours, background: d.color }} title={`${d.name}: ${formatTime(d.hours)}, ${d.says}`} />)}
      </div>
      <ul>
        {total > 0 && <li>{left ? `${formatTime(left)} left` : 'All done'}</li>}
        {split.map((d) => <li key={d.id} title={`${d.name}: ${d.says}`}><i className="department-dot" style={{ background: d.color }} />{d.name} {formatTime(d.hours)}</li>)}
        {missing > 0 && <li className="is-missing">{total ? `${missing} without an estimate` : 'Select a task to add an estimate'}</li>}
      </ul>
    </section>
  );
}
