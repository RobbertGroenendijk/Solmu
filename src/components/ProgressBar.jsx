import { STATUSES } from '../config.js';
import { FlagMark } from './Icons.jsx';

const ORDER = [...STATUSES].reverse(); // Done fills up from the left.

/** All tasks of the open request, split by status. */
export default function ProgressBar({ graph }) {
  const tasks = graph.nodes.flatMap((n) => n.tasks);
  const parts = ORDER.map((s) => ({ ...s, count: tasks.filter((t) => t.status === s.id).length }));
  return (
    <section className="progress" aria-label="Progress">
      <strong>{tasks.length ? `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}` : 'No tasks yet'}</strong>
      <div className="progress-track" aria-hidden="true">
        {parts.map((p) => <i key={p.id} className={`flag-${p.id}`} style={{ flexGrow: p.count }} />)}
      </div>
      <ul>
        {parts.map((p) => (
          <li key={p.id}><i className={`dot flag-${p.id}`}><FlagMark status={p.id} /></i>{p.count} {p.name.toLowerCase()}</li>
        ))}
      </ul>
    </section>
  );
}
