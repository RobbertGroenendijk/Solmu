import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flagName, priorityName } from '../config.js';
import { departmentOf } from '../lib/departments.js';
import { isEnd, cutReason, departmentIdOf, departmentIdsOf, flagOf, hasSubTasks, labelOf, needs, nodeOf, ownerOf, partsOf, sourceOf, sourcesOf, statusOf, subKey, subTasks, boardOf } from '../lib/graph.js';
import { issueKey } from '../lib/jira.js';
import { dueOf } from '../lib/schedule.js';
import { displayName } from '../lib/people.js';
import { formatTime, hoursIn, timeOf } from '../lib/time.js';
import { ORDER } from '../lib/progress.js';
import { isLit } from '../lib/search.js';
import { DepartmentLabel } from './Department.jsx';
import { FlagMark, Icon, PriorityMark } from './Icons.jsx';
import { DueMark, LateNote } from './Due.jsx';
import { PayloadEnds, PayloadRows, carries } from './Payload.jsx';
import { AgentMark } from './Agents.jsx';
import { ApprovalBody, ApprovalDot, countOf } from './Approval.jsx';
import Outlook from './Outlook.jsx';
import { chartsOf, tasksAt } from '../lib/progress.js';
import CombinedList from './Combined.jsx';
import LinkList from './LinkList.jsx';
import { useFold } from './ListLimit.jsx';
import Port from './Port.jsx';
import { MergedList, originOf } from './Merged.jsx';
import { NoticeBell, NotifyBody, TriggerLabels } from './Notify.jsx';
import { Chart, ViewLabel } from './Visualiser.jsx';

function FlagButton({ id, name, flag, onOpenFlag }) {
  return (
    <button className={`flag flag-${flag}`} aria-haspopup="menu" title={`${flagName(flag)}. Click to change.`} aria-label={`${name}: ${flagName(flag)}. Change.`}
      onClick={(e) => onOpenFlag(id, e.currentTarget.getBoundingClientRect())}>
      <FlagMark status={flag} />
    </button>
  );
}

function JiraLink({ task }) {
  return task.jira && (
    <a className="task-jira" href={task.jira} target="_blank" rel="noreferrer" draggable={false} title="Open in Jira">{issueKey(task.jira)}</a>
  );
}

function OpenButton({ id, name, onEnter }) {
  return <button className="task-inside" title="Open board (I)" aria-label={`Open the board of ${name}`} onClick={() => onEnter(id)}><Icon name="enter" /></button>;
}

/** Why something can't move on. */
function Reasons({ graph, id, className = '' }) {
  const reason = cutReason(graph, id);
  const waiting = needs(graph, id);
  return (
    <>
      {reason && <p className={`${className} stopped`}>Blocked: {reason}</p>}
      {nodeOf(graph, id).kind !== 'milestone' && <LateNote graph={graph} id={id} className={className} />}
      {waiting.length > 0 && <p className={`${className} waiting`}>Needs {waiting.join(', ')}</p>}
    </>
  );
}

/** A sub-task in the list on a card. `graph` is the graph inside the card's task, `marked` the department to highlight, and `isDim` fades it. */
function SubTaskRow({ graph, task, id, selected, marked, isDim, onOpenFlag, onEnter }) {
  const [open, setOpen] = useState(false);
  const owner = ownerOf(graph, task.id);
  const flag = flagOf(graph, task.id);
  const inside = hasSubTasks(task);
  const isMarked = marked && departmentIdsOf(graph, task.id).includes(marked);
  const name = task.name || 'Untitled task';
  const hours = hoursIn(timeOf(graph, task.id).parts);
  const due = dueOf(graph, task.id);
  // The card has the label for sub-tasks that are of the same department.
  const own = departmentIdsOf(graph, task.id).filter((d) => d !== graph.context.department);
  return (
    <li style={isMarked ? { '--mark': departmentOf(marked).color } : undefined}
      className={`task${isMarked ? ' is-marked' : marked ? ' is-faded' : ''}${selected ? ' is-selected' : ''}${isDim ? ' is-dim' : ''}${needs(graph, task.id).length ? ' is-waiting' : ''}${flag === 'cut' ? ' is-cut' : ''}`}>
      <div className="task-row" data-key={id}>
        <Port id={id} side="in" label={name} carries={carries(graph, task.id, 'in')} />
        <button className="task-name" aria-expanded={open} onClick={() => setOpen(!open)}>
          <svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m3 1.5 4 3.5-4 3.5" /></svg>
          <span>{name}</span>
          <AgentMark graph={graph} id={task.id} />
          <ApprovalDot graph={graph} task={task} />
          <PriorityMark id={task.priority} />
          {due?.isLate && <DueMark due={due} onlyIcon />}
          {own.map((d) => <i key={d} className="department-dot" style={{ background: departmentOf(d).color }} title={departmentOf(d).name} />)}
        </button>
        {inside && <OpenButton id={id} name={name} onEnter={onEnter} />}
        <JiraLink task={task} />
        <FlagButton id={id} name={name} flag={flag} onOpenFlag={onOpenFlag} />
        <Port id={id} side="out" label={name} carries={carries(graph, task.id, 'out')} />
      </div>
      <div className={`fold${open ? ' is-open' : ''}`} inert={!open}>
        <div>
          <p>{task.description || 'No description yet.'}</p>
          {own.length > 0 && <div className="labels">{own.map((d) => <DepartmentLabel key={d} id={d} />)}</div>}
          {owner && <p>Owner: {owner.slack ? <a href={owner.slack} target="_blank" rel="noreferrer" draggable={false}>{displayName(owner)}</a> : owner.name}</p>}
          {hours > 0 && <p className="estimate">Estimate: {formatTime(hours)}</p>}
          {task.priority && <p>Priority: {priorityName(task.priority).toLowerCase()}</p>}
          {due && <p><DueMark due={due} /></p>}
          <Reasons graph={graph} id={task.id} />
          <Chart graph={graph} node={task} />
          <button className="fold-inside" onClick={() => onEnter(id)}><Icon name="enter" />{inside ? 'Open board' : 'Break up into sub-tasks'}</button>
        </div>
      </div>
    </li>
  );
}

/** The top of a card or frame. `markable` has the departments that sub-tasks on the card are of, `marked` the highlighted one. */
function Head({ graph, node, id, isFrame, markable = [], marked, onMark, onOpenFlag, onOpenDepartment, onOpenTriggers, onOpenCharts, onEnter }) {
  const isNotify = node.kind === 'notify';
  const isChart = node.kind === 'chart';
  const isCombine = node.kind === 'combine';
  const isSplit = node.kind === 'split';
  const parts = isSplit ? partsOf(graph, node.id) : [];
  const isTask = node.kind === 'work';
  const isMerge = node.kind === 'merge';
  const isMilestone = node.kind === 'milestone';
  const isApproval = node.kind === 'approval';
  const counted = isMilestone ? tasksAt(graph, node.id).filter((t) => t.flag !== 'cut') : [];
  const source = isMerge ? sourceOf(graph, node.id) : null;
  const departmentId = isTask ? departmentIdOf(graph, node.id) : null;
  // In a frame the sub-tasks show their own labels.
  const others = (isTask && !isFrame) || isMerge ? departmentIdsOf(graph, node.id).filter((d) => d !== departmentId) : [];
  const flag = flagOf(graph, node.id);
  const combined = isCombine ? sourcesOf(graph, node.id) : [];
  const name = isMerge || isNotify || isChart || isCombine || isSplit || isMilestone || isApproval ? labelOf(graph, node.id) : node.name || (isTask ? 'Untitled task' : 'Untitled');
  const marking = (d) => (markable.includes(d) ? { task: name, onMark, isMarked: marked === d } : null);
  const labels = others.map((d) => <DepartmentLabel key={d} id={d} {...marking(d)} />);
  return (
    <header className="node-head" data-key={id}>
      {['work', 'done', 'notify', 'chart', 'split', 'milestone', 'approval'].includes(node.kind) && <Port id={id} side="in" label={name} carries={carries(graph, node.id, 'in')} />}
      <div className="node-title">
        <button title={name}><strong><PriorityMark id={node.priority} />{name}{isTask && <AgentMark graph={graph} id={node.id} />}{isTask && <ApprovalDot graph={graph} task={node} />}</strong></button>
        {isTask && (
          <div className="labels">
            {(departmentId || !labels.length) && <DepartmentLabel id={departmentId} task={name} onOpen={(rect) => onOpenDepartment(id, rect)} {...marking(departmentId)} />}
            {labels}
          </div>
        )}
        {isChart && <div className="labels">{chartsOf(node).map(({ view }, i) => <ViewLabel key={i} view={view} onOpen={(rect) => onOpenCharts(id, rect, view, i)} />)}</div>}
        {isNotify && <TriggerLabels when={node.when} onOpen={(rect) => onOpenTriggers(id, rect)} />}
        {isCombine && <p><span>{combined.length ? `${combined.filter((s) => statusOf(s.graph, s.key) === 'done').length} of ${combined.length} done` : 'Nothing wired in yet'}</span></p>}
        {isSplit && <p><span>{parts.length ? `${parts.filter((s) => statusOf(s.graph, s.id) === 'done').length} of ${parts.length} done` : sourcesOf(graph, node.id).length ? 'No sub-tasks to split' : 'Nothing wired in yet'}</span></p>}
        {isApproval && <p><span>{countOf(graph, node.id)}</span></p>}
        {isMilestone && <p><span>{counted.length ? `${counted.filter((t) => t.flag === 'done').length} of ${counted.length} done` : 'Nothing wired in yet'}</span></p>}
        {isMerge && <p>{labels.length > 0 && <span className="labels">{labels}</span>}<span>{originOf(graph, node.id)}</span></p>}
      </div>
      {source && <button className="task-inside" title="Go to its source (I)" aria-label={`Go to the source of ${name}`} onClick={() => onEnter(id)}><Icon name="merge" /></button>}
      {hasSubTasks(node) && <OpenButton id={id} name={name} onEnter={onEnter} />}
      {(isTask || source) && <JiraLink task={source ? source.node : node} />}
      {isTask && <FlagButton id={id} name={name} flag={flag} onOpenFlag={onOpenFlag} />}
      {(node.kind === 'done' || isMerge || isApproval || parts.length > 0 || combined.length > 0 || (isMilestone && sourcesOf(graph, node.id).length > 0)) && (
        <span className={`flag flag-${flag}`} role="img" title={isApproval ? (flag === 'ready' ? 'Awaiting approval' : flag === 'done' ? 'Approved' : flagName(flag)) : isCombine || isSplit || isMilestone ? `${flagName(flag)}, like what is wired in` : isMerge ? `${flagName(flag)}, like what it merges` : flagName(flag)} aria-label={flagName(flag)}><FlagMark status={flag} /></span>
      )}
      {isNotify && <NoticeBell graph={graph} id={node.id} />}
      {node.kind !== 'done' && !isNotify && !isSplit && <Port id={id} side="out" label={name} carries={carries(graph, node.id, 'out')} />}
    </header>
  );
}

const cutClass = (graph, node) => (flagOf(graph, node.id) === 'cut' ? ' is-cut' : '');

/** The board of a task shown in place. The back lies under the wires, the head on top of them. */
export const FrameBack = memo(function FrameBack({ item, selected, isDim, onAddSubTask }) {
  return (
    <div className={`frame${selected ? ' is-selected' : ''}${isDim ? ' is-dim' : ''}`} data-node={item.key} style={{ left: item.x, top: item.y, width: item.w, height: item.h }}>
      <button className="add-task" onClick={() => onAddSubTask(item.key)}>Add sub-task</button>
    </div>
  );
});
export const FrameHead = memo(function FrameHead({ item, isDim, ...actions }) {
  return (
    <article className={`node node-work frame-head${cutClass(item.graph, item.node)}${isDim ? ' is-dim' : ''}`} data-node={item.key} aria-label={item.node.name || 'Untitled task'}
      style={{ left: item.x, top: item.y, width: item.w }}>
      <Head graph={item.graph} node={item.node} id={item.key} isFrame {...actions} />
    </article>
  );
});

/** Above the sub-tasks: how many there are and how they stand, and an arrow to collapse the list. */
function FoldRow({ id, name, flags, isFolded, found, onFold }) {
  const done = flags.filter((f) => f === 'done').length;
  return (
    <button className="add-task fold-row" aria-expanded={!isFolded} aria-label={`${isFolded ? 'Show' : 'Hide'} the ${flags.length} sub-tasks of ${name}`} data-more={isFolded || undefined} onClick={() => onFold(id, !isFolded)}>
      <svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m3 1.5 4 3.5-4 3.5" /></svg>
      <span>{flags.length} {flags.length === 1 ? 'sub-task' : 'sub-tasks'}</span>
      {isFolded && (found ? <b>{found} found</b> : <span className="fold-done">{done} done</span>)}
      {isFolded && <span className="fold-strip" aria-hidden="true">{ORDER.map((s) => <i key={s.id} className={`flag-${s.id}`} style={{ flexGrow: flags.filter((f) => f === s.id).length }} />)}</span>}
    </button>
  );
}

/** `lit` is what a search found (see litBy), or null. `id` is the key of the card on the canvas, `selected` the key that is selected if it is this card or a row on it. */
function TaskCard({ graph, node, id, x, y, pins, selected, isFolded, lit, onFold, onMeasure, onOpenFlag, onOpenDepartment, onOpenTriggers, onOpenCharts, onSendNotice, onApprove, onGo, onAddSubTask, onEnter }) {
  const ref = useRef(null);

  // Wires need to know where every port is. Measure after each render and while something folds.
  const measure = () => {
    const el = ref.current;
    if (!el) return; // It just closed.
    const middle = (child) => {
      let px = child.offsetWidth / 2;
      let py = child.offsetHeight / 2;
      for (let at = child; at && at !== el; at = at.offsetParent) { px += at.offsetLeft; py += at.offsetTop; }
      return { x: px, y: py };
    };
    const ports = {};
    for (const port of el.querySelectorAll('[data-port]')) ports[port.dataset.port] = middle(port);
    // Wires to sub-tasks that are folded away meet at the button that shows them.
    const more = el.querySelector('[data-more], .more-tasks');
    onMeasure(id, { w: el.offsetWidth, h: el.offsetHeight, ports, more: more && middle(more).y });
  };
  const latest = useRef(measure);
  latest.current = measure;
  useLayoutEffect(() => latest.current());
  useEffect(() => {
    const observer = new ResizeObserver(() => latest.current());
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const isTask = node.kind === 'work';
  const hours = isTask ? hoursIn(timeOf(graph, node.id).parts) : 0;
  const due = dueOf(graph, node.id);
  const isAside = ['chart', 'notify'].includes(node.kind); // Nobody waits to work on these.
  const subs = subTasks(node);
  const chosen = selected && selected !== id ? selected.slice(id.length + 1).split('/')[0] : null;
  const { isLong: long, limit, all, setAll } = useFold(subs.length);
  const chosenIsHidden = long && subs.findIndex((s) => s.id === chosen) >= limit;
  useEffect(() => { if (chosenIsHidden) setAll(true); }, [chosenIsHidden]);
  // Whoever goes to a sub-task wants to see it.
  useEffect(() => { if (chosen && isFolded) onFold(id, false); }, [chosen]);
  const inside = subs.length ? boardOf(graph, node.id) : null;
  const markable = subs.flatMap((s) => departmentIdsOf(inside, s.id));
  const [mark, setMark] = useState(null);
  const marked = markable.includes(mark) ? mark : null;
  const onMark = (d) => {
    setMark(d === marked ? null : d);
    if (d !== marked && isFolded) onFold(id, false);
    if (d !== marked && subs.slice(limit).some((s) => departmentIdsOf(inside, s.id).includes(d))) setAll(true);
  };
  // What a search found never folds away.
  const foundHere = (s) => lit && isLit(lit, subKey(id, s.id));
  const shown = long && !all ? subs.filter((s, i) => i < limit || foundHere(s)) : subs;
  const dimRows = lit && subs.some(foundHere); // When only the task itself was found, its rows stay as they are.

  return (
    <article ref={ref} className={`node node-${node.kind}${selected === id ? ' is-selected' : ''}${cutClass(graph, node)}${isFolded && subs.length ? ' is-folded' : ''}${lit && !isLit(lit, id) ? ' is-dim' : ''}`} data-node={id}
      style={{ left: x, top: y }} aria-label={labelOf(graph, node.id)}>
      <Head graph={graph} node={node} id={id} markable={markable} marked={marked} onMark={onMark} onOpenFlag={onOpenFlag} onOpenDepartment={onOpenDepartment} onOpenTriggers={onOpenTriggers} onOpenCharts={onOpenCharts} onEnter={onEnter} />
      {node.kind === 'milestone' && <p className="node-text milestone-date">{due ? <DueMark due={due} long /> : 'No date yet'}</p>}
      {node.kind === 'milestone' && <Outlook graph={graph} id={node.id} className="node-text" />}
      {node.kind === 'approval' && <ApprovalBody graph={graph} id={node.id} onApprove={onApprove} onGo={onGo} />}
      {node.description && <p className="node-text node-description">{node.description}</p>}
      {isTask && <PayloadRows graph={graph} node={node} />}
      {isEnd(node) && <PayloadEnds graph={graph} node={node} />}
      {!isAside && <Reasons graph={graph} id={node.id} className="node-text" />}
      <Chart graph={graph} node={node} />
      {node.kind === 'merge' && node.sources.length > 1 && <MergedList graph={graph} id={node.id} cardKey={id} onGo={onGo} />}
      {node.kind === 'split' && partsOf(graph, node.id).length > 0 && <MergedList graph={graph} id={node.id} cardKey={id} onGo={onGo} />}
      {node.kind === 'combine' && <CombinedList graph={graph} id={node.id} cardKey={id} pins={pins} onGo={onGo} />}
      {isEnd(node) && <LinkList graph={graph} cardKey={id} side={node.kind === 'start' ? 'in' : 'out'} onGo={onGo} />}
      {node.kind === 'notify' && <NotifyBody graph={graph} node={node} id={id} onSend={onSendNotice} />}
      {subs.length > 0 && <FoldRow id={id} name={labelOf(graph, node.id)} flags={subs.map((s) => flagOf(inside, s.id))} isFolded={isFolded} found={lit?.inside.get(id)} onFold={onFold} />}
      {subs.length > 0 && !isFolded && (
        <ul className="tasks">
          {shown.map((s) => (
            <SubTaskRow key={s.id} graph={inside} task={nodeOf(inside, s.id)} id={subKey(id, s.id)} selected={chosen === s.id} marked={marked} isDim={dimRows && !foundHere(s)}
              onOpenFlag={onOpenFlag} onEnter={onEnter} />
          ))}
        </ul>
      )}
      {long && !isFolded && (all || shown.length < subs.length) && <button className="add-task more-tasks" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${subs.length - shown.length} more`}</button>}
      {isTask && (
        <div className="card-foot">
          <button className="add-task" onClick={() => onAddSubTask(id)}>Add sub-task</button>
          {node.comments?.length > 0 && <span className="talk-count" title={`${node.comments.length} ${node.comments.length === 1 ? 'comment' : 'comments'}`}><Icon name="comment" />{node.comments.length}</span>}
          {due && <DueMark due={due} />}
          {hours > 0 && <span className="estimate" title={subs.length ? 'Estimated time, with its sub-tasks' : 'Estimated time'}>{formatTime(hours)}</span>}
        </div>
      )}
    </article>
  );
}

export default memo(TaskCard);
