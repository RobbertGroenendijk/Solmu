import { DEPARTMENTS, departmentOf } from '../config.js';
import * as g from '../lib/graph.js';
import { downstreamOf } from '../lib/notify.js';
import { FlagChoices } from './FlagPicker.jsx';
import { FlagMark, Icon } from './Icons.jsx';
import JiraField from './JiraField.jsx';
import { OwnerField } from './Owner.jsx';

function DependsOn({ graph, id, editAt }) {
  const sources = g.sourcesOf(graph, id);
  if (!sources.length) return null;
  return (
    <div className="field">
      <span>Depends on</span>
      <ul className="depends">
        {sources.map((s) => {
          const flag = g.flagOf(s.graph, s.key);
          return (
            <li key={s.wire.id}>
              <i className={`dot flag-${flag}`}><FlagMark status={flag} /></i>
              <span>{s.name}{s.parent && <small> in {s.parent}</small>}</span>
              <button className="icon-button" aria-label={`Remove dependency on ${s.name}`} onClick={() => editAt(s.path, (x) => g.removeWire(x, s.wire.id))}>
                <Icon name="close" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SubTasks({ graph, id, path, editAt, onAdd, onOpen, onRemove }) {
  const inside = g.networkOf(graph, id);
  const here = [...path, id];
  const tasks = g.subTasks(g.nodeOf(graph, id));
  const edit = (fn, group) => editAt(here, fn, group);
  return (
    <>
      <h3>Sub-tasks</h3>
      <ul className="sub-list">
        {tasks.map((t, i) => {
          const flag = g.flagOf(inside, t.id);
          const name = t.name || 'Untitled task';
          return (
            <li key={t.id}>
              <i className={`dot flag-${flag}`}><FlagMark status={flag} /></i>
              <input id={`sub-${t.id}`} value={t.name} placeholder="Name" aria-label="Sub-task name"
                onChange={(e) => edit((x) => g.updateNode(x, t.id, { name: e.target.value }), `${t.id}:name`)}
                onKeyDown={(e) => { if (e.key === 'Enter') onAdd(here); }} />
              <button className="icon-button" aria-label={`Move ${name} up`} disabled={i === 0} onClick={() => edit((x) => g.moveTask(x, t.id, -1))}><Icon name="up" /></button>
              <button className="icon-button" aria-label={`Move ${name} down`} disabled={i === tasks.length - 1} onClick={() => edit((x) => g.moveTask(x, t.id, 1))}><Icon name="down" /></button>
              <button className="icon-button" aria-label={`Delete ${name}`} onClick={() => onRemove(here, t.id)}><Icon name="trash" /></button>
              <button className="icon-button" title="Details" aria-label={`Details of ${name}`} onClick={() => onOpen(here, t.id)}><Icon name="next" /></button>
            </li>
          );
        })}
      </ul>
      <button className="button" onClick={() => onAdd(here)}><Icon name="plus" />Add sub-task</button>
    </>
  );
}

function Overview({ graph, path, onOpen }) {
  const tasks = g.awaitingTasks(graph);
  if (graph.nodes.length === 2) {
    return <p className="hint">Add a task for each part of the work. Then pull wires between the round ports to show what depends on what.</p>;
  }
  return (
    <>
      <h3 className="first">Awaiting</h3>
      {!tasks.length && <p className="hint">Nothing right now. Tasks show up here when everything they depend on is done.</p>}
      <ul className="ready">
        {tasks.map(({ path: inside, task }) => (
          <li key={[...inside, task.id].join(' ')}>
            <button onClick={() => onOpen([...path, ...inside], task.id)}>
              {task.name || 'Untitled task'}
              {inside.length > 0 && <small>{g.graphsAlong(graph, inside).slice(1).map(g.titleOf).join(' / ')}</small>}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Everything about one task. It is the same for a task on the canvas and for a sub-task in its list. */
function TaskFields({ graph, id, path, isSub, people, editAt, onAdd, onOpen, onRemove, onEnter, onNotify }) {
  const task = g.nodeOf(graph, id);
  const { kind } = task;
  const edit = (fn, group) => editAt(path, fn, group);
  const set = (patch, field) => edit((x) => g.updateNode(x, id, patch), field && `${path.join('/')}/${id}:${field}`);
  const reason = g.cutReason(graph, id);
  const next = downstreamOf(graph, id).length > 0;
  const inherited = graph.context?.department;
  const known = DEPARTMENTS.some((d) => d.id === task.department);
  return (
    <>
      {isSub && <button className="part-of" onClick={() => onOpen(path.slice(0, -1), path.at(-1))}><Icon name="up" />{g.titleOf(graph)}</button>}
      <label className="field"><span>Name</span>
        <input id="node-name" value={task.name} onChange={(e) => set({ name: e.target.value }, 'name')} />
      </label>
      {kind === 'work' && (
        <div className="field"><span>Status</span>
          <div className="segments" role="group" aria-label="Status">
            <FlagChoices graph={graph} id={id} onPick={(flag) => edit((x) => g.setFlag(x, id, flag))} />
          </div>
        </div>
      )}
      {reason && kind !== 'request' && <p className="stopped cut-reason">Blocked because {reason}. Bring that back, or remove the dependency.</p>}
      {kind === 'work' && (
        <label className="field"><span>Department</span>
          <select value={task.department || ''} onChange={(e) => set({ department: e.target.value || null })}>
            <option value="">{inherited ? `Same as its task (${departmentOf(inherited).name})` : 'None'}</option>
            {task.department && !known && <option value={task.department}>Other</option>}
            {DEPARTMENTS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
      )}
      {kind !== 'done' && <OwnerField id="node-owner" owner={task.owner} fallback={graph.context?.owner} people={people} onChange={(owner) => set({ owner })} />}
      <label className="field"><span>Description</span>
        <textarea rows={3} value={task.description} onChange={(e) => set({ description: e.target.value }, 'description')} />
      </label>
      {kind === 'work' && (
        <div className="field"><span>Jira issue</span>
          <JiraField graph={graph} task={task} onChange={(jira) => set({ jira })} />
        </div>
      )}
      <DependsOn graph={graph} id={id} editAt={editAt} />
      {kind !== 'done' && (
        <button className="button notify-button" disabled={!next} title={next ? undefined : 'Nobody depends on this yet'} onClick={() => onNotify(path, id)}>
          <Icon name="send" />Notify downstream
        </button>
      )}
      {kind === 'work' && (
        <>
          <SubTasks graph={graph} id={id} path={path} editAt={editAt} onAdd={onAdd} onOpen={onOpen} onRemove={onRemove} />
          <div className="pane-actions">
            <button className="button is-quiet" onClick={() => onEnter([...path, id])}><Icon name="network" />Open as network</button>
            <button className="button is-quiet" onClick={() => onRemove(path, id)}>Delete task</button>
          </div>
        </>
      )}
    </>
  );
}

export default function Parameters({ graph, selected, onClose, ...rest }) {
  const isTask = selected?.type === 'node' && g.find(graph, selected.sub ? g.subKey(selected.id, selected.sub) : selected.id);
  const place = isTask && g.locate(graph, selected.sub ? g.subKey(selected.id, selected.sub) : selected.id);
  const path = place ? g.pathOf(place.graph) : g.pathOf(graph);
  return (
    <aside className="parameters" aria-label="Parameters">
      <div className="pane-head">
        <h2>{place ? 'Parameters' : 'Overview'}</h2>
        <button className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </div>
      <datalist id="people">{rest.people.map((p) => <option key={p.name} value={p.name} />)}</datalist>
      <div className="pane-body" key={place ? [...path, place.id].join(' ') : 'overview'}>
        {place
          ? <TaskFields graph={place.graph} id={place.id} path={path} isSub={Boolean(selected.sub)} {...rest} />
          : <Overview graph={graph} path={path} onOpen={rest.onOpen} />}
      </div>
    </aside>
  );
}
