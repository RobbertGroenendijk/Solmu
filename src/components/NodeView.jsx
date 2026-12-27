import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { STATUSES, departmentOf, statusName } from '../config.js';
import { labelOf, statusOf, taskKey, waitingOn } from '../lib/graph.js';
import { FlagMark } from './Icons.jsx';

function Port({ id, side, label }) {
  return (
    <span className={`port port-${side}`} data-port={`${id}|${side}`}
      title={side === 'in' ? `What ${label} depends on` : `What depends on ${label}`} />
  );
}

function TaskRow({ graph, node, task, selected, onStatus }) {
  const [open, setOpen] = useState(false);
  const key = taskKey(node.id, task.id);
  const waiting = waitingOn(graph, key);
  const name = task.name || 'Untitled task';
  const next = STATUSES[(STATUSES.findIndex((s) => s.id === task.status) + 1) % STATUSES.length];
  return (
    <li className={`task${selected ? ' is-selected' : ''}${waiting.length ? ' is-waiting' : ''}`}>
      <div className="task-row" data-key={key}>
        <Port id={key} side="in" label={name} />
        <button className="task-name" aria-expanded={open} onClick={() => setOpen(!open)}>
          <svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m3 1.5 4 3.5-4 3.5" /></svg>
          <span>{name}</span>
        </button>
        <button className={`flag flag-${task.status}`} onClick={() => onStatus(node.id, task.id, next.id)}
          title={`${statusName(task.status)}. Click for ${next.name.toLowerCase()}.`}
          aria-label={`${name}: ${statusName(task.status)}. Change to ${next.name.toLowerCase()}.`}>
          <FlagMark status={task.status} />
        </button>
        <Port id={key} side="out" label={name} />
      </div>
      <div className={`fold${open ? ' is-open' : ''}`} inert={!open}>
        <div>
          <p>{task.description || 'No description yet.'}</p>
          {waiting.length > 0 && <p className="waiting">Waiting on {waiting.map((k) => labelOf(graph, k)).join(', ')}</p>}
        </div>
      </div>
    </li>
  );
}

function NodeView({ graph, node, x, y, selected, onMeasure, onStatus, onAddTask }) {
  const ref = useRef(null);

  // Wires need to know where every port is. Measure after each render and while a task folds.
  const measure = () => {
    const el = ref.current;
    const ports = {};
    for (const port of el.querySelectorAll('[data-port]')) {
      let px = port.offsetWidth / 2;
      let py = port.offsetHeight / 2;
      for (let at = port; at && at !== el; at = at.offsetParent) { px += at.offsetLeft; py += at.offsetTop; }
      ports[port.dataset.port] = { x: px, y: py };
    }
    onMeasure(node.id, { w: el.offsetWidth, h: el.offsetHeight, ports });
  };
  const latest = useRef(measure);
  latest.current = measure;
  useLayoutEffect(() => latest.current());
  useEffect(() => {
    const observer = new ResizeObserver(() => latest.current());
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const department = node.kind === 'work' ? departmentOf(node.department) : null;
  const status = statusOf(graph, node.id);
  const waiting = waitingOn(graph, node.id);
  const name = node.name || 'Untitled';
  const nodeSelected = selected?.type === 'node' && selected.id === node.id;

  return (
    <article ref={ref} className={`node node-${node.kind}${nodeSelected ? ' is-selected' : ''}`} data-node={node.id}
      style={{ left: x, top: y, '--department': department?.color }} aria-label={name}>
      <header className="node-head" data-key={node.id}>
        {node.kind !== 'request' && <Port id={node.id} side="in" label={name} />}
        <button className="node-title" title={name}>
          <strong>{name}</strong>
          {department && department.name !== name && <span>{department.name}</span>}
        </button>
        {node.kind !== 'request' && (
          <span className={`flag flag-${status}`} role="img" title={statusName(status)} aria-label={statusName(status)}>
            <FlagMark status={status} />
          </span>
        )}
        {node.kind !== 'done' && <Port id={node.id} side="out" label={name} />}
      </header>
      {node.description && <p className="node-text">{node.description}</p>}
      {node.kind === 'work' && waiting.length > 0 && (
        <p className="node-text waiting">Waiting on {waiting.map((k) => labelOf(graph, k)).join(', ')}</p>
      )}
      {node.tasks.length > 0 && (
        <ul className="tasks">
          {node.tasks.map((task) => (
            <TaskRow key={task.id} graph={graph} node={node} task={task} onStatus={onStatus}
              selected={nodeSelected && selected.taskId === task.id} />
          ))}
        </ul>
      )}
      {node.kind === 'work' && <button className="add-task" onClick={() => onAddTask(node.id)}>Add task</button>}
    </article>
  );
}

export default memo(NodeView);
