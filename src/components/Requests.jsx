import { useEffect, useRef, useState } from 'react';
import { conceptsBefore, openPerDepartment } from '../apps/concepts/requests.js';
import { titleOf } from '../apps/concepts/cards.js';
import { formatDate, toDay, today } from '../lib/dates.js';
import { departmentOf } from '../lib/departments.js';
import { DepartmentLabel } from './Department.jsx';
import { Icon, PriorityMark } from './Icons.jsx';
import TaskMenu from './TaskMenu.jsx';

/** When it is needed, and who asked. */
export function RequestFacts({ request: { due, askedBy, priority } }) {
  if (!due && !askedBy && !priority) return null;
  const isLate = due && toDay(due) < today();
  return (
    <p className="request-facts">
      {priority && <span className="request-priority"><PriorityMark id={priority} /><span data-draw="text">{{ urgent: 'Urgent', high: 'High priority', low: 'Low priority' }[priority]}</span></span>}
      {due && <span data-draw="text" className={isLate ? 'is-late' : ''}>Needed by {formatDate(toDay(due))}</span>}
      {askedBy && <span data-draw="text">Asked by {askedBy}</span>}
    </p>
  );
}

/** Every request that has no task yet, per department. boardName is where a new task goes. */
export default function RequestsDialog({ items, tasks, boardName, canMake, onMake, onLink, onShow, onClose }) {
  const dialog = useRef(null);
  const [only, setOnly] = useState('all'); // The department to show, or 'none' for those without one.
  const [choosing, setChoosing] = useState(null); // { request, from } while you choose a task
  useEffect(() => { dialog.current.showModal(); dialog.current.focus(); }, []);
  const lists = openPerDepartment(items);
  const isShown = ({ department }) => only === 'all' || (department || 'none') === only;
  const shown = lists.some(isShown) ? lists.filter(isShown) : lists;
  const nameIn = (d) => (d ? departmentOf(d).name : 'No department');
  return (
    <dialog ref={dialog} className="dialog requests-dialog" tabIndex={-1} aria-labelledby="requests-title" onClose={onClose} onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div>
        <div className="dialog-head">
          <h2 id="requests-title">Task requests</h2>
          <button className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><Icon name="close" /></button>
        </div>
        {!lists.length && <p className="hint">No open requests. Add a task request node in the concept graph to ask for a task.</p>}
        {lists.length > 1 && (
          <select aria-label="Department" value={shown === lists ? 'all' : only} onChange={(e) => setOnly(e.target.value)}>
            <option value="all">All departments</option>
            {lists.map(({ department, requests }) => <option key={department || 'none'} value={department || 'none'}>{nameIn(department)} ({requests.length})</option>)}
          </select>
        )}
        {shown.map(({ department, requests }) => (
          <section key={department || 'none'} aria-label={nameIn(department)}>
            <h3>{department ? <DepartmentLabel id={department} /> : 'No department'}<small>{requests.length} open</small></h3>
            <ul className="requests">
              {requests.map((r) => {
                const before = conceptsBefore(items, r.id);
                const others = r.departments.filter((d) => d !== department);
                return (
                  <li key={r.id}>
                    <strong>{titleOf(r)}</strong>
                    <RequestFacts request={r} />
                    {r.isLost && <p className="stopped">The task for this was deleted.</p>}
                    {r.about && <p>{r.about}</p>}
                    {r.doneWhen && <p>Done when: {r.doneWhen}</p>}
                    {before.length > 0 && <p className="hint">Concept: {before.join(', ')}</p>}
                    {others.length > 0 && <p className="hint">Also for {others.map((d) => departmentOf(d).name).join(', ')}</p>}
                    <div className="request-acts">
                      <button className="button is-main" disabled={!canMake} title={canMake ? `Adds a task to “${boardName}”` : 'You can view this, but not change it'} onClick={() => onMake(r, department)}><Icon name="plus" />Make task</button>
                      <button className="button" aria-haspopup="dialog" onClick={(e) => setChoosing({ request: r, from: e.currentTarget.getBoundingClientRect() })}>Choose a task</button>
                      <button className="button is-quiet" onClick={() => onShow(r.id)}>Show in concept graph</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {lists.length > 0 && <p className="hint requests-hint">Make task adds one to the board you have open, “{boardName}”. A request with a task is fulfilled, and leaves this list.</p>}
        {choosing && <TaskMenu from={choosing.from} tasks={tasks} like={choosing.request.name} onClose={() => setChoosing(null)} onPick={(key) => { setChoosing(null); onLink(choosing.request.id, key); }} />}
      </div>
    </dialog>
  );
}

/** In the parameters of a task: the requests that it fulfils. */
export function Fulfils({ requests, onShow, onUnlink }) {
  if (!requests.length) return null;
  return (
    <div className="field"><span>Requested in the concept graph</span>
      <ul className="box-nodes">
        {requests.map((r) => (
          <li key={r.id}>
            <button title="Show in the concept graph" onClick={() => onShow(r.id)}><Icon name="request" />{titleOf(r)}</button>
            <button className="icon-button" title="This task does not fulfil it. The request is open again" aria-label={`Open the request ${titleOf(r)} again`} onClick={() => onUnlink(r.id)}><Icon name="close" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}
