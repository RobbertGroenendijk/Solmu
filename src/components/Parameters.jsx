import { useEffect, useRef } from 'react';
import { DEPARTMENTS } from '../config.js';
import * as g from '../lib/graph.js';
import { downstreamOf } from '../lib/notify.js';
import { FlagChoices } from './FlagPicker.jsx';
import JiraField from './JiraField.jsx';
import { OwnerField } from './Owner.jsx';
import { FlagMark, Icon } from './Icons.jsx';

function DependsOn({ graph, id, edit }) {
  const wires = graph.wires.filter((w) => w.to === id);
  if (!wires.length) return null;
  return (
    <div className="field">
      <span>Depends on</span>
      <ul className="depends">
        {wires.map((w) => {
          const { node, task } = g.find(graph, w.from);
          const status = g.flagOf(graph, w.from);
          const label = g.labelOf(graph, w.from);
          return (
            <li key={w.id}>
              <i className={`dot flag-${status}`}><FlagMark status={status} /></i>
              <span>{label}{task && <small> in {node.name || 'Untitled'}</small>}</span>
              <button className="icon-button" aria-label={`Remove dependency on ${label}`} onClick={() => edit((x) => g.removeWire(x, w.id))}>
                <Icon name="close" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Says what was cut upstream, and how to get going again. */
function CutReason({ graph, id }) {
  const reason = g.cutReason(graph, id);
  if (!reason) return null;
  return <p className="stopped cut-reason">Blocked because {reason}. Bring that back, or remove the dependency.</p>;
}

function TaskFields({ graph, node, task, index, focused, edit, people, onRemove, onEnter }) {
  const ref = useRef(null);
  const set = (patch, group) => edit((x) => g.updateTask(x, node.id, task.id, patch), group && `${task.id}:${group}`);
  useEffect(() => { if (focused) ref.current.scrollIntoView({ block: 'nearest' }); }, [focused]);
  return (
    <li ref={ref} className={`task-fields${focused ? ' is-focused' : ''}`}>
      <div className="task-top">
        <input id={`task-${task.id}`} value={task.name} placeholder="Task name" aria-label="Task name"
          onChange={(e) => set({ name: e.target.value }, 'name')} />
        <button className="icon-button" aria-label="Move task up" disabled={index === 0} onClick={() => edit((x) => g.moveTask(x, node.id, task.id, -1))}><Icon name="up" /></button>
        <button className="icon-button" aria-label="Move task down" disabled={index === node.tasks.length - 1} onClick={() => edit((x) => g.moveTask(x, node.id, task.id, 1))}><Icon name="down" /></button>
        <button className="icon-button" aria-label="Delete task" onClick={() => onRemove(node.id, task.id)}><Icon name="trash" /></button>
      </div>
      <textarea rows={2} value={task.description} placeholder="Task description" aria-label="Task description"
        onChange={(e) => set({ description: e.target.value }, 'description')} />
      <div className="segments" role="group" aria-label="Status">
        <FlagChoices graph={graph} nodeId={node.id} taskId={task.id} onPick={(flag) => edit((x) => g.setFlag(x, node.id, task.id, flag))} />
      </div>
      <CutReason graph={graph} id={g.taskKey(node.id, task.id)} />
      <OwnerField id={`owner-${task.id}`} owner={task.owner} fallback={node.owner || graph.context?.owner} people={people} onChange={(owner) => set({ owner })} />
      <JiraField graph={graph} task={task} onChange={(jira) => set({ jira })} />
      <button className="button inside-button" onClick={() => onEnter(g.taskKey(node.id, task.id))}><Icon name="network" />{g.hasNetwork(task) ? 'Open network' : 'Break up into a network'}</button>
      <DependsOn graph={graph} id={g.taskKey(node.id, task.id)} edit={edit} />
    </li>
  );
}

function Overview({ graph, onOpenNode }) {
  const ready = g.readyTasks(graph);
  if (graph.nodes.length === 2) {
    return <p className="hint">Add a node for each department that works on this {graph.context ? 'task' : 'request'}. Then pull wires between the round ports to show what depends on what.</p>;
  }
  return (
    <>
      <h3 className="first">Awaiting</h3>
      {!ready.length && <p className="hint">Nothing right now. Tasks show up here when everything they depend on is done.</p>}
      <ul className="ready">
        {ready.map(({ path, node, task }) => (
          <li key={[...path, task.id].join(' ')}><button onClick={() => onOpenNode(node.id, task.id, path)}>{task.name || 'Untitled task'}<small>{[...g.graphsAlong(graph, path).slice(1).map(g.titleOf), node.name].join(' / ')}</small></button></li>
        ))}
      </ul>
    </>
  );
}

export default function Parameters({ graph, people, selected, edit, onAddTask, onRemoveNode, onRemoveTask, onEnter, onNotify, onOpenNode, onClose }) {
  const node = selected?.type === 'node' && graph.nodes.find((n) => n.id === selected.id);
  const set = (patch, group) => edit((x) => g.updateNode(x, node.id, patch), group && `${node.id}:${group}`);
  return (
    <aside className="parameters" aria-label="Parameters">
      <div className="pane-head">
        <h2>{node ? 'Parameters' : 'Overview'}</h2>
        <button className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </div>
      <datalist id="people">{people.map((p) => <option key={p.name} value={p.name} />)}</datalist>
      <div className="pane-body">
        {!node && <Overview graph={graph} onOpenNode={onOpenNode} />}
        {node && (
          <div key={node.id}>
            <label className="field"><span>Name</span>
              <input id="node-name" value={node.name} onChange={(e) => set({ name: e.target.value }, 'name')} />
            </label>
            {node.kind === 'work' && (
              <label className="field"><span>Department</span>
                <select value={node.department || ''} onChange={(e) => set({ department: e.target.value })}>
                  {!DEPARTMENTS.some((d) => d.id === node.department) && <option value={node.department || ''}>Other</option>}
                  {DEPARTMENTS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
            )}
            {node.kind !== 'done' && (
              <OwnerField id="node-owner" stacked owner={node.owner} people={people} onChange={(owner) => set({ owner })} />
            )}
            <label className="field"><span>Description</span>
              <textarea rows={3} value={node.description} onChange={(e) => set({ description: e.target.value }, 'description')} />
            </label>
            {node.kind !== 'request' && <CutReason graph={graph} id={node.id} />}
            <DependsOn graph={graph} id={node.id} edit={edit} />
            {node.kind !== 'done' && (
              <button className="button notify-button" disabled={!downstreamOf(graph, node.id).length} onClick={() => onNotify(node.id)}
                title={downstreamOf(graph, node.id).length ? undefined : 'Nobody depends on this node yet'}>
                <Icon name="send" />Notify downstream
              </button>
            )}
            {node.kind === 'work' && (
              <>
                <h3>Tasks</h3>
                <ul className="task-list">
                  {node.tasks.map((t, i) => (
                    <TaskFields key={t.id} graph={graph} node={node} task={t} index={i} focused={selected.taskId === t.id} edit={edit} people={people} onRemove={onRemoveTask} onEnter={onEnter} />
                  ))}
                </ul>
                <div className="pane-actions">
                  <button className="button" onClick={() => onAddTask(node.id)}><Icon name="plus" />Add task</button>
                  <button className="button is-quiet" aria-pressed={node.cut} onClick={() => set({ cut: !node.cut })}>{node.cut ? 'Bring back' : 'Cut node'}</button>
                  <button className="button is-quiet" onClick={() => onRemoveNode(node.id)}>Delete node</button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
