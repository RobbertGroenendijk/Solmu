import { PRIORITIES, flagName, priorityName } from '../config.js';
import Typed from './Typed.jsx';
import * as g from '../lib/graph.js';
import { downstreamOf } from '../lib/notify.js';
import { toApprove, toApproveAlone } from '../lib/approval-tasks.js';
import { PayloadFields, PayloadHere } from './Payload.jsx';
import { DoneByField } from './Agents.jsx';
import { ApprovalField, ApprovalFields, WaitingForApproval } from './Approval.jsx';
import { DepartmentField } from './Department.jsx';
import BoxPanel from './BoxPanel.jsx';
import { boxOf } from '../lib/boxes.js';
import Decided from './Decided.jsx';
import EstimateField, { SpentField } from './EstimateField.jsx';
import { FlagChoices } from './FlagPicker.jsx';
import { Check, FlagMark, Icon, PriorityMark } from './Icons.jsx';
import { DueField } from './Due.jsx';
import { formatDate } from '../lib/dates.js';
import { dueOf, lateIn } from '../lib/schedule.js';
import Dependencies, { Departments } from './Dependencies.jsx';
import Outlook from './Outlook.jsx';
import JiraField from './JiraField.jsx';
import { MergedList } from './Merged.jsx';
import { NotifyFields } from './Notify.jsx';
import { Fulfils } from './Requests.jsx';
import { OwnerField } from './Owner.jsx';
import Talk from './Talk.jsx';
import { Compared, Workload } from './Workload.jsx';
import { Visualisers, VisualiserFields } from './Visualiser.jsx';

function DescriptionField({ node, onChange }) {
  return (
    <label className="field"><span>Description</span>
      <Typed id="description" key={node.id} as="textarea" rows={3} value={node.description} onType={onChange} />
    </label>
  );
}

/** Where a source is, in the graph it is in itself. */
const idAt = (s) => { const at = g.locate(s.graph, s.key); return { graph: at.graph, id: at.id }; };

function DependsOn({ graph, id, editAt, label = 'Depends on' }) {
  const sources = g.sourcesOf(graph, id);
  if (!sources.length) return null;
  const { kind } = g.nodeOf(graph, id);
  // A notify node needs to know which task changed, so its wires stay apart.
  const canCombine = (kind === 'work' || kind === 'done') && graph.wires.filter((w) => w.to === id).length > 1;
  return (
    <div className="field">
      <span>{label}</span>
      <ul className="depends">
        {sources.map((s) => {
          const flag = g.flagOf(s.graph, s.key);
          return (
            <li key={s.wire.id}>
              <i className={`dot flag-${flag}`}><FlagMark status={flag} /></i>
              <span>{s.name}{s.parent && <small> in {s.parent}</small>}<Departments {...idAt(s)} /></span>
              <button className="icon-button" aria-label={`Remove dependency on ${s.name}`} onClick={() => editAt(s.path, (x) => g.removeWire(x, s.wire.id))}>
                <Icon name="close" />
              </button>
            </li>
          );
        })}
      </ul>
      {canCombine && <button className="button" title="Lead these through a combine node" onClick={() => editAt(g.pathOf(graph), (x) => g.combineWires(x, id))}><Icon name="combine" />Combine into one wire</button>}
    </div>
  );
}

/** The key of a task, to find it with in a merge node. */
function KeyField({ value, onMessage }) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); onMessage('Key copied.'); } catch { onMessage(`The key is ${value}.`); }
  };
  return (
    <div className="field"><span>Key</span>
      <p className="key"><code>{value}</code><button className="icon-button" title="Copy key" aria-label="Copy key" onClick={copy}><Icon name="copy" /></button></p>
    </div>
  );
}

/** The boards a task is merged into. */
function MergedInto({ graph, id, onGo }) {
  const merges = g.mergesOf(graph, id, false).filter((m) => m.kind === 'merge');
  if (!merges.length) return null;
  return (
    <div className="field">
      <span>Merged into</span>
      <ul className="ready">
        {merges.map((m) => <li key={g.placeOf(m.graph, m.id)}><button onClick={() => onGo(m)}>{g.trailOf(m.graph).join(' / ')}</button></li>)}
      </ul>
    </div>
  );
}

/** A merge node has nothing of its own but its source. */
function MergeFields({ graph, id, path, editAt, onGo, onChangeSource, onRemove, onOpen }) {
  const node = g.nodeOf(graph, id);
  const merged = g.mergedOf(graph, id);
  const source = g.sourceOf(graph, id);
  const flag = g.flagOf(graph, id);
  const reason = g.cutReason(graph, id);
  return (
    <>
      <label className="field"><span>Name</span>
        <Typed key={id} id="node-name" placeholder={g.labelOf(g.updateNode(graph, id, { name: '' }), id)} value={node.name}
          onType={(name) => editAt(path, (x) => g.updateNode(x, id, { name }), `${path.join('/')}/${id}:name`)} />
      </label>
      <div className="field"><span>{merged.length > 1 ? 'Merges' : 'Source'}</span>
        <MergedList graph={graph} id={id} onGo={onGo} onRemove={(key) => editAt(path, (x) => g.setSources(x, id, node.sources.filter((k) => k !== key)))} />
        {merged.some((s) => s.missing) && <p className="stopped">A missing task was deleted, or it is on a board that is not in this browser.</p>}
        <button className="button" onClick={() => onChangeSource(graph, id)}><Icon name="plus" />Add or change tasks</button>
      </div>
      <div className="field"><span>Status</span><p className="merge-status"><i className={`dot flag-${flag}`}><FlagMark status={flag} /></i>{flagName(flag)}</p></div>
      {reason && <p className="stopped cut-reason">Blocked because {reason}.</p>}
      {source?.node.description && <div className="field"><span>Description of the source</span><p>{source.node.description}</p></div>}
      <p className="hint">{merged.length > 1 ? 'It is done when all of these are.' : 'A merge node follows its source.'} Change the {merged.length > 1 ? 'tasks' : 'task'} there.</p>
      <PayloadHere graph={graph} id={id} onOpen={onOpen} />
      <DescriptionField node={g.nodeOf(graph, id)} onChange={(description) => editAt(path, (x) => g.updateNode(x, id, { description }), `${path.join('/')}/${id}:description`)} />
      <Visualisers node={g.nodeOf(graph, id)} onChange={(patch) => editAt(path, (x) => g.updateNode(x, id, patch))} />
      <div className="pane-actions">
        <button className="button is-quiet" onClick={() => onRemove(path, id)}>Delete merge node</button>
      </div>
    </>
  );
}

/** A notify node: when it speaks up, and to whom. */
function NotifyPanel({ graph, id, path, contacts, editAt, onRemove, onSendNotice }) {
  const node = g.nodeOf(graph, id);
  const update = (fn, group) => editAt(path, (x) => g.updateNode(x, id, fn(g.nodeOf(x, id))), group);
  return (
    <>
      <label className="field"><span>Name</span>
        <Typed key={id} id="node-name" placeholder="Notify" value={node.name} onType={(name) => update(() => ({ name }), `${path.join('/')}/${id}:name`)} />
      </label>
      <DescriptionField node={node} onChange={(description) => update(() => ({ description }), `${path.join('/')}/${id}:description`)} />
      <NotifyFields graph={graph} id={id} node={node} contacts={contacts} update={update} onSend={() => onSendNotice(graph, id)}>
        <Visualisers node={node} onChange={(patch) => update(() => patch)} />
        <h3>Wired in</h3>
        {g.sourcesOf(graph, id).length ? <DependsOn graph={graph} id={id} editAt={editAt} label="Listens to" /> : <p className="hint">Pull wires from tasks into this node to listen to them.</p>}
      </NotifyFields>
      <div className="pane-actions"><button className="button is-quiet" onClick={() => onRemove(path, id)}>Delete notify node</button></div>
    </>
  );
}

/** A visualiser: which chart, and what it counts. */
function VisualiserPanel({ graph, id, path, editAt, onRemove, onGo }) {
  const node = g.nodeOf(graph, id);
  const set = (patch, group) => editAt(path, (x) => g.updateNode(x, id, patch), group);
  return (
    <>
      <label className="field"><span>Name</span>
        <Typed key={id} id="node-name" placeholder="Progress" value={node.name} onType={(name) => set({ name }, `${path.join('/')}/${id}:name`)} />
      </label>
      <DescriptionField node={node} onChange={(description) => set({ description }, `${path.join('/')}/${id}:description`)} />
      <VisualiserFields graph={graph} node={node} set={set} onGo={onGo} />
      <div className="pane-actions"><button className="button is-quiet" onClick={() => onRemove(path, id)}>Delete visualiser</button></div>
    </>
  );
}

/** A split node: the task that is wired in, and what it splits into. */
function SplitPanel({ graph, id, path, editAt, onGo, onRemove }) {
  const node = g.nodeOf(graph, id);
  const set = (patch, field) => editAt(path, (x) => g.updateNode(x, id, patch), field && `${path.join('/')}/${id}:${field}`);
  const isUsed = g.sourcesOf(graph, id).length > 0;
  const parts = g.partsOf(graph, id);
  return (
    <>
      <label className="field"><span>Name</span>
        <Typed key={id} id="node-name" placeholder="Split" value={node.name} onType={(name) => set({ name }, 'name')} />
      </label>
      <DependsOn graph={graph} id={id} editAt={editAt} label="Splits" />
      {parts.length > 0 && <div className="field"><span>Into</span><MergedList graph={graph} id={id} onGo={onGo} /></div>}
      <p className="hint">{parts.length ? 'Pull a wire from one of these on the card. What comes after it only waits for that one.' : isUsed ? 'This task has no sub-tasks yet. They show here once you add them.' : 'Pull one wire from a task with sub-tasks into this node. Each sub-task then gets a wire of its own.'}</p>
      <DescriptionField node={node} onChange={(description) => set({ description }, 'description')} />
      <Visualisers node={node} onChange={(patch) => set(patch)} />
      <div className="pane-actions"><button className="button is-quiet" onClick={() => onRemove(path, id)}>Delete split node</button></div>
    </>
  );
}

/** A combine node: only what is wired in. */
function CombinePanel({ graph, id, path, editAt, onRemove, onOpen }) {
  const node = g.nodeOf(graph, id);
  const set = (patch, field) => editAt(path, (x) => g.updateNode(x, id, patch), field && `${path.join('/')}/${id}:${field}`);
  const flag = g.flagOf(graph, id);
  const reason = g.cutReason(graph, id);
  const isUsed = g.sourcesOf(graph, id).length > 0;
  return (
    <>
      <label className="field"><span>Name</span>
        <Typed key={id} id="node-name" placeholder="Combine" value={node.name} onType={(name) => set({ name }, 'name')} />
      </label>
      {isUsed && <div className="field"><span>Status</span><p className="merge-status"><i className={`dot flag-${flag}`}><FlagMark status={flag} /></i>{flagName(flag)}</p></div>}
      {reason && <p className="stopped cut-reason">Blocked because {reason}.</p>}
      <DependsOn graph={graph} id={id} editAt={editAt} label="Combines" />
      <p className="hint">{isUsed ? 'What comes after this node waits for all of these.' : 'Pull wires from tasks into this node. What comes after it waits for all of them.'}</p>
      <PayloadHere graph={graph} id={id} onOpen={onOpen} />
      <DescriptionField node={node} onChange={(description) => set({ description }, 'description')} />
      <Visualisers node={node} onChange={(patch) => set(patch)} />
      <div className="pane-actions"><button className="button is-quiet" onClick={() => onRemove(path, id)}>Delete combine node</button></div>
    </>
  );
}

/** A milestone: its date, and what has to be done by then. */
function MilestonePanel({ graph, id, path, editAt, isTraced, onTrace, onRemove, onOpen }) {
  const node = g.nodeOf(graph, id);
  const set = (patch, field) => editAt(path, (x) => g.updateNode(x, id, patch), field && `${path.join('/')}/${id}:${field}`);
  const flag = g.flagOf(graph, id);
  const reason = g.cutReason(graph, id);
  const isUsed = g.sourcesOf(graph, id).length > 0;
  return (
    <>
      <label className="field"><span>Name</span>
        <Typed key={id} id="node-name" placeholder="Milestone" value={node.name} onType={(name) => set({ name }, 'name')} />
      </label>
      <DueField key={node.due} graph={graph} id={id} label="Date" hasOutlook onChange={(due) => set({ due })} />
      <Outlook graph={graph} id={id} className="field" onOpen={onOpen} />
      <Decided graph={graph} id={id} onOpen={onOpen} isShown={isTraced} onShow={onTrace} />
      {isUsed && <div className="field"><span>Status</span><p className="merge-status"><i className={`dot flag-${flag}`}><FlagMark status={flag} /></i>{flagName(flag)}</p></div>}
      {reason && <p className="stopped cut-reason">Blocked because {reason}.</p>}
      {!isUsed && <p className="hint">Pull wires into it from the tasks that have to be done by this date, or add them below. What comes before those counts too.</p>}
      <PayloadHere graph={graph} id={id} onOpen={onOpen} />
      <DescriptionField node={node} onChange={(description) => set({ description }, 'description')} />
      <Visualisers node={node} onChange={(patch) => set(patch)} />
      <Dependencies graph={graph} id={id} before="Has to be done by then" editAt={editAt} onOpen={onOpen} />
      <Talk key={`talk ${path.join('/')}/${id}`} node={node} onChange={(patch) => set(patch)} />
      <div className="pane-actions"><button className="button is-quiet" onClick={() => onRemove(path, id)}>Delete milestone</button></div>
    </>
  );
}

/** An approval node: who has to approve, and who did. */
function ApprovalPanel({ graph, id, path, people, editAt, onApprove, onRemove, onOpen, onGo, onMessage }) {
  const node = g.nodeOf(graph, id);
  const set = (patch, field) => editAt(path, (x) => g.updateNode(x, id, patch), field && `${path.join('/')}/${id}:${field}`);
  const reason = g.cutReason(graph, id);
  return (
    <>
      <label className="field"><span>Name</span>
        <Typed key={id} id="node-name" placeholder="Approval" value={node.name} onType={(name) => set({ name }, 'name')} />
      </label>
      <ApprovalFields graph={graph} id={id} people={people} set={set} onApprove={onApprove} onGo={onGo} />
      {reason && <p className="stopped cut-reason">Blocked because {reason}.</p>}
      <PayloadHere graph={graph} id={id} onOpen={onOpen} />
      <DescriptionField node={node} onChange={(description) => set({ description }, 'description')} />
      <Visualisers node={node} onChange={(patch) => set(patch)} />
      <Dependencies graph={graph} id={id} before="Has to be done first" editAt={editAt} onOpen={onOpen} />
      <Talk key={`talk ${path.join('/')}/${id}`} node={node} onChange={(patch) => set(patch)} />
      <div className="pane-actions"><button className="button is-quiet" onClick={() => onRemove(path, id)}>Delete approval node</button></div>
    </>
  );
}

function SubTasks({ graph, id, path, editAt, onAdd, onOpen, onRemove }) {
  const inside = g.boardOf(graph, id);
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
              <Typed id={`sub-${t.id}`} value={t.name} placeholder="Name" aria-label="Sub-task name"
                onType={(said) => edit((x) => g.updateNode(x, t.id, { name: said }), `${t.id}:name`)}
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

function Overview({ graph, path, withTime, onOpen }) {
  const rank = (p) => PRIORITIES.findIndex((x) => x.id === p);
  const tasks = g.awaitingTasks(graph).map((t) => ({ ...t, priority: g.priorityOf(g.graphsAlong(graph, t.path).at(-1), t.task.id) })).sort((a, b) => rank(a.priority) - rank(b.priority));
  const late = lateIn(graph);
  if (graph.nodes.length === 2) {
    return <p className="hint">Add a task for each part of the work. Then pull wires between the round ports to show what depends on what. Every task has a board of its own, to break it up further.</p>;
  }
  return (
    <>
      {late.length > 0 && (
        <>
          <h3 className="first">Running late</h3>
          <ul className="ready is-late">
            {late.map(({ graph: there, id, due }) => (
              <li key={g.placeOf(there, id)}>
                <button onClick={() => onOpen(g.pathOf(there), id)}>
                  {g.labelOf(there, id)}
                  <small>Due {formatDate(due.day)}, ready {formatDate(due.ready)}{due.isGuess ? ' or later' : ''}</small>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <WaitingForApproval graph={graph} isFirst={!late.length} onOpen={onOpen} />
      <h3 className={late.length || toApprove(graph).length || toApproveAlone(graph).length ? undefined : 'first'}>Awaiting</h3>
      {!tasks.length && <p className="hint">Nothing right now. Tasks show up here when everything they depend on is done.</p>}
      <ul className="ready">
        {tasks.map(({ path: inside, task, priority }) => (
          <li key={[...inside, task.id].join(' ')}>
            <button onClick={() => onOpen([...path, ...inside], task.id)}>
              <PriorityMark id={priority} />{task.name || 'Untitled task'}
              {inside.length > 0 && <small>{g.graphsAlong(graph, inside).slice(1).map(g.titleOf).join(' / ')}</small>}
            </button>
          </li>
        ))}
      </ul>
      {withTime && <Workload graph={graph} />}
      {withTime && <Compared graph={graph} />}
    </>
  );
}

/** Everything about one task. It is the same for a task on the canvas and for a sub-task in its list. */
function TaskFields({ graph, id, path, withTime, isTraced, onTrace, onTemplate, isSub, people, editAt, onAdd, onOpen, onRemove, onEnter, onNotify, onMove, onGo, onMessage, requests = [], onShowRequest, onUnlinkRequest, board, onQueue }) {
  const task = g.nodeOf(graph, id);
  const { kind } = task;
  const edit = (fn, group) => editAt(path, fn, group);
  const set = (patch, field) => edit((x) => g.updateNode(x, id, patch), field && `${path.join('/')}/${id}:${field}`);
  const reason = g.cutReason(graph, id);
  const next = downstreamOf(graph, id).length > 0;
  const isTask = kind === 'work' || (kind === 'start' && !g.isMain(graph)); // The start of a board stands for the task it is in.
  return (
    <>
      {isSub && <button className="part-of" onClick={() => onOpen(path.slice(0, -1), path.at(-1))}><Icon name="up" />{g.titleOf(graph)}</button>}
      <label className="field"><span>Name</span>
        <Typed key={id} id="node-name" placeholder={kind === 'work' ? 'Untitled task' : undefined} value={task.name} onType={(name) => set({ name }, 'name')} />
      </label>
      {kind === 'work' && (
        <div className="field"><span>Status</span>
          <div className="segments" role="group" aria-label="Status">
            <FlagChoices graph={graph} id={id} onPick={(flag) => edit((x) => g.setFlag(x, id, flag))} />
          </div>
        </div>
      )}
      {reason && kind !== 'start' && <p className="stopped cut-reason">Blocked because {reason}. Bring that back, or remove the dependency.</p>}
      {kind === 'work' && <DepartmentField graph={graph} id={id} onChange={(department) => set({ department })} />}
      {kind === 'work' && (
        <label className="field"><span>Priority</span>
          <select value={task.priority || ''} onChange={(e) => set({ priority: e.target.value || null })}>
            <option value="">{graph.context?.priority && graph.context.priority !== 'normal' ? `Same as its task (${priorityName(graph.context.priority)})` : 'Normal'}</option>
            {PRIORITIES.filter((p) => p.id !== 'normal' || (graph.context?.priority || 'normal') !== 'normal' || task.priority === 'normal').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      {kind === 'work' && <DueField key={`due ${path.join('/')}/${id} ${task.due}`} graph={graph} id={id} onChange={(due) => set({ due })} />}
      {isTask && <OwnerField id="node-owner" owner={task.owner} fallback={graph.context?.owner} people={people} onChange={(owner) => set({ owner })} />}
      {kind === 'work' && <DoneByField graph={graph} id={id} board={board} set={set} onQueue={onQueue} />}
      {kind === 'work' && <ApprovalField graph={graph} id={id} set={set} />}
      <DescriptionField node={task} onChange={(description) => set({ description }, 'description')} />
      {kind === 'work' && <PayloadFields graph={graph} id={id} change={(fn, group) => edit((x) => g.updateNode(x, id, fn(g.nodeOf(x, id))), group && `${path.join('/')}/${id}:${group}`)} onOpen={onOpen} />}
      {['start', 'done'].includes(kind) && <PayloadHere graph={graph} id={id} onOpen={onOpen} label={kind === 'start' ? 'Payload in' : 'Payload out'} empty={kind === 'done' ? 'Empty. Tasks on this board can add to it.' : g.isMain(graph) ? 'Empty, because everything begins here. Tasks add to it on the way.' : 'Empty. Nothing before this task adds to it.'} />}
      {kind === 'work' && withTime && <EstimateField key={`${path.join('/')}/${id}`} graph={graph} task={task} onChange={(estimate) => set({ estimate }, 'estimate')} />}
      {kind === 'work' && withTime && <SpentField key={`spent ${path.join('/')}/${id}`} graph={graph} task={task} onChange={(spent) => set({ spent }, 'spent')} />}
      {kind === 'work' && withTime && dueOf(graph, id)?.isLate && <Decided graph={graph} id={id} onOpen={onOpen} isShown={isTraced} onShow={onTrace} />}
      {kind === 'work' && (
        <div className="field"><span>Jira issue</span>
          <JiraField graph={graph} task={task} onChange={(jira) => set({ jira })} />
        </div>
      )}
      {isTask && <KeyField value={task.key} onMessage={onMessage} />}
      <Visualisers node={task} onChange={(patch) => set(patch)} />
      {kind === 'done' && <DependsOn graph={graph} id={id} editAt={editAt} />}
      {kind === 'work' && <Fulfils requests={requests.filter((r) => r.kind === 'request' && r.task === task.key)} onShow={onShowRequest} onUnlink={onUnlinkRequest} />}
      {isTask && <MergedInto graph={graph} id={id} onGo={onGo} />}
      {kind === 'work' && <SubTasks graph={graph} id={id} path={path} editAt={editAt} onAdd={onAdd} onOpen={onOpen} onRemove={onRemove} />}
      {kind === 'work' && <Dependencies graph={graph} id={id} editAt={editAt} onOpen={onOpen} />}
      {kind === 'start' && graph.context && <Dependencies graph={graph.context.outer} id={graph.context.id} editAt={editAt} onOpen={onOpen} />}
      {kind === 'work' && <Talk key={`talk ${path.join('/')}/${id}`} node={task} onChange={set} />}
      {kind !== 'done' && (
        <button className="button notify-button" disabled={!next} title={next ? undefined : 'Nobody depends on this yet'} onClick={() => onNotify(path, id)}>
          <Icon name="send" />Notify downstream
        </button>
      )}
      {kind === 'work' && (
        <>
          <div className="pane-actions">
            <button className="button is-quiet" onClick={() => onEnter([...path, id])}><Icon name="enter" />Open board</button>
            <button className="button is-quiet" onClick={() => onMove(path, id)}>Move to…</button>
            <button className="button is-quiet" onClick={() => onRemove(path, id)}>Delete</button>
          </div>
          <button className="button is-quiet" onClick={() => onTemplate(path, id)}><Icon name="template" />Save as template</button>
        </>
      )}
    </>
  );
}

export default function Parameters({ graph, selected, onClose, ...rest }) {
  const place = selected?.type === 'node' && g.find(graph, selected.key) && g.locate(graph, selected.key);
  const box = selected?.type === 'box' && boxOf(graph, selected.id);
  const path = place ? g.pathOf(place.graph) : g.pathOf(graph);
  const Fields = { merge: MergeFields, notify: NotifyPanel, chart: VisualiserPanel, combine: CombinePanel, split: SplitPanel, milestone: MilestonePanel, approval: ApprovalPanel }[place && g.nodeOf(place.graph, place.id).kind];
  return (
    <aside className="parameters" aria-label="Parameters">
      <div className="pane-head">
        <h2>{place || box ? 'Parameters' : 'Overview'}</h2>
        <button className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </div>
      <datalist id="people">{rest.people.map((p) => <option key={p.name} value={p.name} />)}</datalist>
      <div className="pane-body" key={place ? [...path, place.id].join(' ') : box ? box.id : 'overview'}>
        {box ? <BoxPanel graph={graph} box={box} path={path} editAt={rest.editAt} onRemove={rest.onRemoveBox} onOpen={rest.onOpen} /> : Fields ? <Fields graph={place.graph} id={place.id} path={path} {...rest} /> : place
          ? <TaskFields graph={place.graph} id={place.id} path={path} isSub={selected.key.includes('/')} {...rest} />
          : <Overview graph={graph} path={path} withTime={rest.withTime} onOpen={rest.onOpen} />}
      </div>
    </aside>
  );
}
