import { FLAGS } from '../config.js';
import { leafTasks } from '../lib/graph.js';
import { FlagMark } from './Icons.jsx';

// Done fills up from the left.
const ORDER = ['done', 'progress', 'ready', 'blocked', 'todo', 'cut'].map((id) => FLAGS.find((f) => f.id === id));

/** All tasks of the open network, including those inside other tasks, split by flag. */
export default function ProgressBar({ graph }) {
  const tasks = leafTasks(graph).map((t) => t.flag);
  const parts = ORDER.map((s) => ({ ...s, count: tasks.filter((flag) => flag === s.id).length }));
  return (
    <section className="progress" aria-label="Progress">
      <strong>{tasks.length ? `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}` : 'No tasks yet'}</strong>
      <div className="progress-track" aria-hidden="true">
        {parts.map((p) => <i key={p.id} className={`flag-${p.id}`} style={{ flexGrow: p.count }} />)}
      </div>
      <ul>
        {parts.filter((p) => p.count).map((p) => (
          <li key={p.id}><i className={`dot flag-${p.id}`}><FlagMark status={p.id} /></i>{p.count} {p.name.toLowerCase()}</li>
        ))}
      </ul>
    </section>
  );
}
