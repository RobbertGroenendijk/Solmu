// Reads boards from the browser's storage and from files, in any form they ever had. Nothing in them is trusted.
import { readApproval } from './approval.js';
import { readBoxes } from './boxes.js';
import { CHARTS, FLAGS, PRIORITIES, SCOPES, TRIGGERS } from '../config.js';
import { addWire, hasLoop, linkEnds, newId, sharedTask, splitKey } from './graph.js';
import { readDate } from './dates.js';
import { readOvertime } from './schedule.js';
import { readHours } from './time.js';
import { readIssue } from './jira.js';
import { keyFor, newKey, readKey } from './keys.js';
import { readTalk } from './history.js';
import { readOwner, readRecipient } from './people.js';

/**
 * Boards used to have nodes that held tasks. Nodes became tasks, and what they held became sub-tasks.
 * raw is a graph in the old form.
 */
function fromNodesWithTasks(raw) {
  const own = (node) => (w) => sharedTask(String(w?.from), String(w?.to)) === String(node.id);
  const taskFrom = ({ network, ...task }) => ({ ...task, kind: 'work', inside: network ? fromNodesWithTasks(network) : null });
  return {
    ...raw,
    nodes: raw.nodes.map(({ tasks, cut, ...node }) => ({
      ...node,
      status: cut ? 'cut' : 'todo',
      inside: tasks?.length ? {
        id: node.id,
        auto: true,
        nodes: [{ id: 'request', kind: 'start' }, ...tasks.map(taskFrom), { id: 'done', kind: 'done', name: 'Done' }],
        wires: raw.wires.filter(Boolean).filter(own(node)).map((w) => ({ from: splitKey(w.from).sub, to: splitKey(w.to).sub })),
      } : null,
    })),
    wires: raw.wires.filter(Boolean).filter((w) => !raw.nodes.some((n) => own(n)(w))),
  };
}

function readTriggers(when) {
  const known = TRIGGERS.map((t) => t.id).filter((id) => Array.isArray(when) && when.includes(id));
  return known.length ? known : ['change'];
}

// A node had one chart before.
function readCharts({ charts, chart, kind }) {
  const list = (Array.isArray(charts) ? charts : kind === 'chart' ? [] : [chart]).filter((c) => c && typeof c === 'object').map((c) => ({
    view: (CHARTS.find((x) => x.id === c.view) || CHARTS[0]).id, scope: ['before', 'wired'].includes(c.scope) ? c.scope : 'inside',
  }));
  return list.length ? { charts: list } : {};
}

const KINDS = ['start', 'done', 'merge', 'notify', 'chart', 'combine', 'split', 'milestone', 'approval']; // Anything else is a task.

// The start of a board was once a request.
const kindOf = ({ kind }) => (kind === 'request' ? 'start' : KINDS.includes(kind) ? kind : 'work');

/** Cleans a graph from a file or older save. Throws when it is not a graph at all. */
export function readGraph(input, place = null) {
  if (!input || !Array.isArray(input.nodes) || !Array.isArray(input.wires)) throw new Error('Not a board');
  const raw = input.nodes.some((n) => Array.isArray(n.tasks)) ? fromNodesWithTasks(input) : input;
  const text = (v) => (typeof v === 'string' ? v : '');
  const readId = (v) => (/^[\w-]+$/.test(v ?? '') ? String(v) : newId());
  const graphId = readId(raw.id);
  const here = place || graphId;
  const read = (n, id) => ({
    id,
    key: KINDS.includes(n.kind) && n.kind !== 'start' ? null : readKey(n.key) || keyFor(n.kind === 'start' ? here : `${here}/${id}`),
    kind: n.kind,
    name: text(n.name),
    description: text(n.description),
    department: text(n.department) || null,
    owner: readOwner(n.owner),
    // Anything else, such as 'awaiting' from an earlier version, has not started.
    status: ['ready', 'progress', 'review', 'blocked', 'done', 'cut'].includes(n.status) ? n.status : 'todo',
    jira: readIssue(n.jira),
    estimate: readHours(n.estimate),
    due: readDate(n.due),
    priority: PRIORITIES.find((p) => p.id === n.priority)?.id || null,
    ...(readHours(n.spent) ? { spent: readHours(n.spent) } : {}),
    ...(n.forApproval === true && !KINDS.includes(n.kind) ? { forApproval: true } : {}),
    ...readTalk(n),
    x: Number(n.x) || 0,
    y: Number(n.y) || 0,
    inside: n.inside && !KINDS.includes(n.kind) ? readGraph(n.inside, `${here}/${id}`) : null,
    // It had a single source before.
    ...(n.kind === 'merge' ? { sources: [...new Set((Array.isArray(n.sources) ? n.sources : [n.source]).map(readKey).filter(Boolean))] } : {}),
    ...readCharts(n),
    ...(n.kind === 'chart' ? {
      view: (CHARTS.find((c) => c.id === n.view) || CHARTS[0]).id,
      scope: (SCOPES.find((s) => s.id === n.scope) || SCOPES[0]).id,
    } : {}),
    ...(n.kind === 'approval' ? readApproval(n) : {}),
    ...(n.kind === 'notify' ? {
      when: readTriggers(n.when),
      people: (Array.isArray(n.people) ? n.people : []).map((p) => ({ id: readId(p?.id), ...readRecipient(p) })),
    } : {}),
  });
  // An id names one node, so a second node with the same id gets another.
  const used = new Set();
  const ownId = (v) => {
    const id = used.has(readId(v)) ? newId() : readId(v);
    used.add(id);
    return id;
  };
  const nodes = raw.nodes.map((n) => read({ ...n, kind: kindOf(n) }, ownId(n.id)));
  for (const kind of ['start', 'done']) {
    if (nodes.filter((n) => n.kind === kind).length !== 1) throw new Error(`Needs exactly one ${kind} node`);
  }
  const boxes = readBoxes(raw.boxes, nodes, ownId);
  const overtime = readOvertime(raw.overtime); // Only on the main board.
  const empty = { id: graphId, ...(overtime ? { overtime } : {}), ...(raw.sideBySide === true ? { sideBySide: true } : {}), auto: raw.auto === true, align: ['top', 'center', 'bottom'].includes(raw.align) ? raw.align : null, nodes, wires: [], ...(boxes.length ? { boxes } : {}) };
  const wires = raw.wires.filter(Boolean).map((w) => ({ id: ownId(w.id), from: text(w.from), to: text(w.to), seen: FLAGS.find((f) => f.id === w.seen)?.id }));
  // Checking every wire for loops takes long on a large board, so first see whether they are fine together.
  const all = { ...empty, wires: wires.map(({ seen, ...w }) => (seen ? { ...w, seen } : w)) };
  const pairs = new Set(wires.map((w) => `${w.from} ${w.to}`));
  if (pairs.size === wires.length && wires.every((w) => linkEnds(empty, w.from, w.to)) && !hasLoop(all)) return all;
  return wires.reduce((graph, { from, to, ...rest }) => addWire(graph, from, to, { ...rest, isPartial: true }), empty);
}

/**
 * Gives new keys to the tasks in a graph whose key is already taken, such as when a file is imported twice.
 * Merge nodes in the graph that pointed at those follow along.
 */
export function withOwnKeys(graph, others) {
  const each = (g, fn) => g.nodes.forEach((n) => { fn(n); if (n.inside) each(n.inside, fn); });
  const taken = new Set();
  others.forEach((g) => each(g, (n) => taken.add(n.key)));
  const changed = new Map();
  each(graph, (n) => { if (n.key && taken.has(n.key) && !changed.has(n.key)) changed.set(n.key, newKey()); });
  if (!changed.size) return graph;
  const renewPath = (path) => path.split('/').map((part) => changed.get(part) || part).join('/');
  const renew = (g) => ({
    ...g,
    wires: g.wires.map((w) => ({ ...w, from: renewPath(w.from) })), // A wire can start at one source of a merge node.
    nodes: g.nodes.map((n) => ({
      ...n,
      key: changed.get(n.key) || n.key,
      ...(n.sources ? { sources: n.sources.map((key) => changed.get(key) || key) } : {}),
      ...(n.approvals ? { approvals: n.approvals.map((a) => ({ ...a, task: changed.get(a.task) || a.task })) } : {}),
      inside: n.inside && renew(n.inside),
    })),
  });
  return renew(graph);
}
