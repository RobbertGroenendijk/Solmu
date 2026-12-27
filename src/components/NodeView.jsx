import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { departmentOf, flagName } from '../config.js';
import { issueKey } from '../lib/jira.js';
import { cutReason, flagOf, hasNetwork, labelOf, ownerOf, taskKey, needs, waitingOn } from '../lib/graph.js';
import { OwnerMark } from './Owner.jsx';
import { displayName } from '../lib/people.js';
import { FlagMark, Icon } from './Icons.jsx';

function Port({ id, side, label }) {
  return (
    <span className={`port port-${side}`} data-port={`${id}|${side}`}
      title={side === 'in' ? `What ${label} depends on` : `What depends on ${label}`} />
  );
}

function TaskRow({ graph, node, task, selected, onOpenFlag, onEnter }) {
  const [open, setOpen] = useState(false);
  const key = taskKey(node.id, task.id);
  const waiting = waitingOn(graph, key);
  const reason = cutReason(graph, key);
  const owner = ownerOf(graph, key);
  const inside = hasNetwork(task);
  const flag = flagOf(graph, key);
  const name = task.name || 'Untitled task';
  return (
    <li className={`task${selected ? ' is-selected' : ''}${waiting.length ? ' is-waiting' : ''}${flag === 'cut' ? ' is-cut' : ''}`}>
      <div className="task-row" data-key={key}>
        <Port id={key} side="in" label={name} />
        <button className="task-name" aria-expanded={open} onClick={() => setOpen(!open)}>
          <svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m3 1.5 4 3.5-4 3.5" /></svg>
          <span>{name}</span>
        </button>
        {inside && (
          <button className="task-inside" title="Open the network inside (I)" aria-label={`Open the network inside ${name}`} onClick={() => onEnter(key)}><Icon name="network" /></button>
        )}
        <OwnerMark owner={task.owner} />
        {task.jira && (
          <a className="task-jira" href={task.jira} target="_blank" rel="noreferrer" draggable={false} title="Open in Jira">{issueKey(task.jira)}</a>
        )}
        <button className={`flag flag-${flag}`} aria-haspopup="menu" title={`${flagName(flag)}. Click to change.`}
          aria-label={`${name}: ${flagName(flag)}. Change.`}
          onClick={(e) => onOpenFlag(node.id, task.id, e.currentTarget.getBoundingClientRect())}>
          <FlagMark status={flag} />
        </button>
        <Port id={key} side="out" label={name} />
      </div>
      <div className={`fold${open ? ' is-open' : ''}`} inert={!open}>
        <div>
          <p>{task.description || 'No description yet.'}</p>
          {owner && <p>Owner: {owner.slack ? <a href={owner.slack} target="_blank" rel="noreferrer" draggable={false}>{displayName(owner)}</a> : owner.name}</p>}
          {reason && <p className="stopped">Blocked: {reason}</p>}
          {waiting.length > 0 && <p className="waiting">Needs {waiting.map((k) => labelOf(graph, k)).join(', ')}</p>}
          <button className="fold-inside" onClick={() => onEnter(key)}><Icon name="network" />{inside ? 'Open network' : 'Break up into a network'}</button>
        </div>
      </div>
    </li>
  );
}

function NodeView({ graph, node, x, y, selected, onMeasure, onOpenFlag, onAddTask, onEnter }) {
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
  const status = flagOf(graph, node.id);
  const waiting = needs(graph, node.id);
  const reason = cutReason(graph, node.id);
  const name = node.name || 'Untitled';
  const nodeSelected = selected?.type === 'node' && selected.id === node.id;

  return (
    <article ref={ref} className={`node node-${node.kind}${nodeSelected ? ' is-selected' : ''}${status === 'cut' ? ' is-cut' : ''}`} data-node={node.id}
      style={{ left: x, top: y, '--department': department?.color }} aria-label={name}>
      <header className="node-head" data-key={node.id}>
        {node.kind !== 'request' && <Port id={node.id} side="in" label={name} />}
        <button className="node-title" title={name}>
          <strong>{name}</strong>
          {department && department.name !== name && <span>{department.name}</span>}
        </button>
        <OwnerMark owner={node.owner} />
        {node.kind !== 'request' && (
          <span className={`flag flag-${status}`} role="img" title={flagName(status)} aria-label={flagName(status)}>
            <FlagMark status={status} />
          </span>
        )}
        {node.kind !== 'done' && <Port id={node.id} side="out" label={name} />}
      </header>
      {node.description && <p className="node-text">{node.description}</p>}
      {reason && <p className="node-text stopped">Blocked: {reason}</p>}
      {node.kind !== 'done' && waiting.length > 0 && (
        <p className="node-text waiting">Needs {waiting.join(', ')}</p>
      )}
      {node.tasks.length > 0 && (
        <ul className="tasks">
          {node.tasks.map((task) => (
            <TaskRow key={task.id} graph={graph} node={node} task={task} onOpenFlag={onOpenFlag} onEnter={onEnter}
              selected={nodeSelected && selected.taskId === task.id} />
          ))}
        </ul>
      )}
      {node.kind === 'work' && <button className="add-task" onClick={() => onAddTask(node.id)}>Add task</button>}
    </article>
  );
}

export default memo(NodeView);
