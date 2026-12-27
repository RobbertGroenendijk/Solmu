import { readIssue, siteOf } from './jira.js';
import { readOwner } from './people.js';

// All rules about nodes, tasks and wires live here, as pure functions without React.
//
// graph = { id, auto, nodes: [node], wires: [{ id, from, to }] }
// With auto on, nodes are placed by arrange() and their own x and y are only used to break ties.
// node  = { id, kind: 'request' | 'work' | 'done', name, description, department, owner, cut, x, y, tasks: [task] }
// task  = { id, name, description, status, jira, owner, network }
// network is a graph of its own inside the task, or null. See "Networks inside tasks" below.
// jira is the address of an issue, or null. For owner see people.js.
//
// A task's status is what is saved: 'todo' | 'ready' | 'progress' | 'blocked' | 'done' | 'cut'.
// Its flag is what is shown: 'todo' shows as 'ready' (named Awaiting) when everything in front of it is done.
// A saved 'ready' means someone marked it Awaiting before that.
//
// A wire end is a key: "nodeId" for a whole node, "nodeId/taskId" for a single task.

export const newId = () => Math.random().toString(36).slice(2, 10);
export const taskKey = (nodeId, taskId) => `${nodeId}/${taskId}`;
export const splitKey = (key) => {
  const [nodeId, taskId] = key.split('/');
  return { nodeId, taskId };
};

export function find(graph, key) {
  const { nodeId, taskId } = splitKey(key);
  const node = graph.nodes.find((n) => n.id === nodeId);
  const task = taskId ? node?.tasks.find((t) => t.id === taskId) : undefined;
  return { node, task, exists: Boolean(taskId ? task : node) };
}

/** Who a node or task belongs to. A task without an owner belongs to the owner of its node. */
export const ownerOf = (graph, key) => {
  const { node, task } = find(graph, key);
  return task?.owner || node.owner || graph.context?.owner || null;
};

export function labelOf(graph, key) {
  const { node, task } = find(graph, key);
  return (task ? task.name : node?.name) || 'Untitled';
}

export const titleOf = (graph) => graph.nodes.find((n) => n.kind === 'request')?.name || 'Untitled request';

function combine(statuses) {
  if (statuses.includes('blocked')) return 'blocked';
  if (statuses.every((s) => s === 'todo' || s === 'ready')) return 'todo';
  return statuses.every((s) => s === 'done') ? 'done' : 'progress';
}

// Statuses follow each other through the wires. Graphs are never changed in place, so every answer
// is worked out once per graph.
const answers = new WeakMap();
function once(graph, question, answer) {
  if (!answers.has(graph)) answers.set(graph, new Map());
  const known = answers.get(graph);
  if (!known.has(question)) known.set(question, answer());
  return known.get(question);
}

/** The status, where work that comes after something cut counts as blocked, however far downstream. */
export const statusOf = (graph, key) => once(graph, `status ${key}`, () => {
  const { node, task } = find(graph, key);
  const outside = graph.context;
  if (outside?.cut) return 'cut';
  const stopped = () => cutBefore(graph, key).length > 0 || outside?.causes.length > 0;
  if (task) {
    if (node.cut || task.status === 'cut') return 'cut';
    if (hasNetwork(task)) return networkStatus(networkOf(graph, key));
    if (task.status === 'done') return 'done';
    return stopped() ? 'blocked' : task.status;
  }
  // A request exists as soon as it is written, so nothing waits on it. Inside a task it stands for
  // everything that has to happen before that task.
  if (node.kind === 'request') {
    if (outside?.causes.length) return 'blocked';
    return outside?.waiting.length ? 'todo' : 'done';
  }
  // The done node follows everything wired into it.
  if (node.kind === 'done') {
    const sources = graph.wires
      .filter((w) => w.to === key && find(graph, w.from).node.kind !== 'request')
      .map((w) => statusOf(graph, w.from));
    return combine(sources.map((s) => (s === 'cut' ? 'blocked' : s)));
  }
  if (node.cut) return 'cut';
  if (!node.tasks.length) return stopped() ? 'blocked' : 'todo';
  // A cut task no longer counts for its node, unless nothing else is left.
  const left = node.tasks.map((t) => statusOf(graph, taskKey(node.id, t.id))).filter((s) => s !== 'cut');
  return left.length ? combine(left) : 'cut';
});

/** Names of the cut work that something depends on, directly or through other work. */
export const cutBefore = (graph, key) => once(graph, `cut ${key}`, () => {
  const { nodeId, taskId } = splitKey(key);
  const found = new Set();
  for (const { from, to } of graph.wires) {
    if (to !== key && !(taskId && to === nodeId)) continue;
    const status = statusOf(graph, from);
    if (status === 'cut') found.add(labelOf(graph, find(graph, from).node.cut ? splitKey(from).nodeId : from));
    if (status === 'cut' || status === 'done') continue;
    const { node, task } = find(graph, from);
    const through = task ? [from] : [from, ...node.tasks.map((t) => taskKey(node.id, t.id))];
    for (const k of through) if (statusOf(graph, k) === 'blocked') causesOf(graph, k).forEach((c) => found.add(c));
  }
  return [...found];
});

/** Cut work before a node or task, or somewhere in the network inside it. */
function causesOf(graph, key) {
  const { task } = find(graph, key);
  if (!task || !hasNetwork(task)) return cutBefore(graph, key);
  const inside = networkOf(graph, key);
  const keys = inside.nodes.flatMap((n) => [n.id, ...n.tasks.map((t) => taskKey(n.id, t.id))]);
  return [...cutBefore(graph, key), ...keys.filter((k) => statusOf(inside, k) === 'blocked').flatMap((k) => causesOf(inside, k))];
}

const unfinishedBefore = (graph, key) =>
  graph.wires.filter((w) => w.to === key && statusOf(graph, w.from) !== 'done').map((w) => w.from);

/** Keys wired directly into `key` that still have to be done. Empty once `key` itself is done or cut. */
export const waitingOn = (graph, key) =>
  (['done', 'cut'].includes(statusOf(graph, key)) ? [] : unfinishedBefore(graph, key).filter((k) => statusOf(graph, k) !== 'cut'));

/** Names of what a node or task still needs. */
export const needs = (graph, key) => (find(graph, key).node.kind === 'request' && statusOf(graph, key) === 'todo'
  ? graph.context.waiting : waitingOn(graph, key).map((k) => labelOf(graph, k)));

/** Names of the cut work that blocks a task or node. Empty when it is blocked by hand, or not at all. */
export const blockedByCut = (graph, key) =>
  (statusOf(graph, key) === 'blocked' ? [...new Set([...causesOf(graph, key), ...(graph.context?.causes || [])])] : []);

/** For example: “Final sheet” was cut. */
export function cutReason(graph, key) {
  const names = blockedByCut(graph, key).map((name) => `“${name}”`);
  if (!names.length) return null;
  return names.length === 1 ? `${names[0]} was cut` : `${names.slice(0, -1).join(', ')} and ${names.at(-1)} were cut`;
}

/** Whether everything in front of a task, in front of its node and in front of the task they are inside, is done. */
export const canStart = (graph, nodeId, taskId) =>
  !graph.context?.waiting.length && !unfinishedBefore(graph, nodeId).length && !unfinishedBefore(graph, taskKey(nodeId, taskId)).length;

/** The flag to show. A node that has not started is ready as soon as one of its tasks is. */
export function flagOf(graph, key) {
  const status = statusOf(graph, key);
  const { node, task } = find(graph, key);
  if (status !== 'todo' || node.kind !== 'work') return status;
  const ready = task
    ? canStart(graph, node.id, task.id) || (hasNetwork(task) && leafTasks(networkOf(graph, key)).some((t) => t.flag === 'ready'))
    : node.tasks.some((t) => flagOf(graph, taskKey(node.id, t.id)) === 'ready');
  return ready ? 'ready' : 'todo';
}

// ---- Networks inside tasks ----
//
// The network inside a task is saved without knowing where it sits. networkOf() gives it to the rest of
// the app with its surroundings filled in: the request node takes the name, description and owner of the
// task, and `context` says what happens outside:
// context = { cut, causes, waiting, owner, site }
// causes are the names of cut work before the task, waiting the names of unfinished work before it.

/** Whether a task follows the network inside it. An empty network does not count. */
export const hasNetwork = (task) => Boolean(task?.network?.nodes.some((n) => n.kind === 'work'));

export const networkOf = (graph, key) => once(graph, `inside ${key}`, () => {
  const { node, task } = find(graph, key);
  const outside = graph.context;
  const unfinished = [...unfinishedBefore(graph, key), ...unfinishedBefore(graph, node.id)].filter((k) => statusOf(graph, k) !== 'cut');
  const stored = task.network || emptyGraph('', task.id);
  return {
    ...stored,
    nodes: stored.nodes.map((n) => (n.kind === 'request' ? { ...n, name: task.name, description: task.description, owner: task.owner } : n)),
    context: {
      cut: Boolean(outside?.cut || node.cut || task.status === 'cut'),
      causes: [...new Set([...cutBefore(graph, key), ...(outside?.causes || [])])],
      waiting: [...new Set([...unfinished.map((k) => labelOf(graph, k)), ...(outside?.waiting || [])])],
      owner: ownerOf(graph, key),
      site: siteOf(graph),
    },
  };
});

function networkStatus(graph) {
  const left = graph.nodes.filter((n) => n.kind === 'work').map((n) => statusOf(graph, n.id)).filter((s) => s !== 'cut');
  return left.length ? combine(left) : 'cut';
}

/** Edits the network at a path of task keys, and passes the change up to the graph that holds it all. */
export function editInside(graph, path, fn) {
  if (!path.length) return fn(graph);
  const [key, ...rest] = path;
  const before = networkOf(graph, key);
  const after = editInside(before, rest, fn);
  if (after === before) return graph;
  const { context, ...network } = after;
  const { name, description, owner } = network.nodes.find((n) => n.kind === 'request');
  const { nodeId, taskId } = splitKey(key);
  return updateTask(graph, nodeId, taskId, { name, description, owner, network });
}

/** The graphs from the outside in, along a path of task keys. Stops early when a task is gone. */
export function graphsAlong(graph, path) {
  const graphs = [graph];
  for (const key of path) {
    if (!find(graphs.at(-1), key).task) break;
    graphs.push(networkOf(graphs.at(-1), key));
  }
  return graphs;
}

/** The tasks people actually work on: one that holds a network is replaced by the tasks inside it. */
export const leafTasks = (graph, path = []) =>
  graph.nodes.flatMap((node) => node.tasks.flatMap((task) => {
    const key = taskKey(node.id, task.id);
    const inside = hasNetwork(task) ? leafTasks(networkOf(graph, key), [...path, key]) : [];
    return inside.length ? inside : [{ path, node, task, flag: flagOf(graph, key) }];
  }));

export const readyTasks = (graph) => leafTasks(graph).filter((t) => t.flag === 'ready');

// A node's tasks sit between its input and its output. This lets a task in A feed a task in B
// that feeds another task in A, while real loops are still caught.
function createsLoop(graph, from, to) {
  const next = new Map();
  const link = (a, b) => next.set(a, [...(next.get(a) || []), b]);
  const out = (key) => (splitKey(key).taskId ? key : `${key}:out`);
  const into = (key) => (splitKey(key).taskId ? key : `${key}:in`);
  for (const n of graph.nodes) {
    link(`${n.id}:in`, `${n.id}:out`);
    for (const t of n.tasks) {
      link(`${n.id}:in`, taskKey(n.id, t.id));
      link(taskKey(n.id, t.id), `${n.id}:out`);
    }
  }
  for (const w of graph.wires) link(out(w.from), into(w.to));
  const seen = new Set();
  const stack = [into(to)];
  while (stack.length) {
    const at = stack.pop();
    if (at === out(from)) return true;
    if (seen.has(at)) continue;
    seen.add(at);
    stack.push(...(next.get(at) || []));
  }
  return false;
}

/** Returns a message when the wire is not allowed, or null when it is fine. */
export function wireProblem(graph, from, to) {
  const a = find(graph, from);
  const b = find(graph, to);
  if (!a.exists || !b.exists) return 'That node no longer exists.';
  if (a.node.kind === 'done') return 'Nothing can come after the done node.';
  if (b.node.kind === 'request') return 'Nothing can come before the request.';
  if (graph.wires.some((w) => w.from === from && w.to === to)) return 'These are already connected.';
  if (createsLoop(graph, from, to)) {
    return `That would make a loop: “${labelOf(graph, from)}” already depends on “${labelOf(graph, to)}”.`;
  }
  return null;
}

// ---- Edits. Each returns a new graph. ----

export const addWire = (graph, from, to) =>
  wireProblem(graph, from, to) ? graph : { ...graph, wires: [...graph.wires, { id: newId(), from, to }] };

export const removeWire = (graph, id) => ({ ...graph, wires: graph.wires.filter((w) => w.id !== id) });

export const updateNode = (graph, id, patch) => ({
  ...graph,
  nodes: graph.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
});

export const makeNode = (department, name, x, y) => ({
  id: newId(), kind: 'work', name, description: '', department, owner: null, cut: false, x, y, tasks: [],
});

export const addNode = (graph, node) => ({ ...graph, nodes: [...graph.nodes, node] });

export function removeNode(graph, id) {
  if (find(graph, id).node?.kind !== 'work') return graph;
  return {
    ...graph,
    nodes: graph.nodes.filter((n) => n.id !== id),
    wires: graph.wires.filter((w) => splitKey(w.from).nodeId !== id && splitKey(w.to).nodeId !== id),
  };
}

const withTasks = (graph, nodeId, fn) => updateNode(graph, nodeId, { tasks: fn(find(graph, nodeId).node.tasks) });

export const makeTask = (name = '') => ({ id: newId(), name, description: '', status: 'todo', jira: null, owner: null, network: null });
export const addTask = (graph, nodeId, task) => withTasks(graph, nodeId, (ts) => [...ts, task]);
export const updateTask = (graph, nodeId, taskId, patch) =>
  withTasks(graph, nodeId, (ts) => ts.map((t) => (t.id === taskId ? { ...t, ...patch } : t)));

/** Marks a task. Ready is only saved when it overrules unfinished work; otherwise it follows from the wires. */
export const setFlag = (graph, nodeId, taskId, flag) =>
  updateTask(graph, nodeId, taskId, { status: flag === 'ready' && canStart(graph, nodeId, taskId) ? 'todo' : flag });

export function removeTask(graph, nodeId, taskId) {
  const key = taskKey(nodeId, taskId);
  const next = withTasks(graph, nodeId, (ts) => ts.filter((t) => t.id !== taskId));
  return { ...next, wires: next.wires.filter((w) => w.from !== key && w.to !== key) };
}

export const moveTask = (graph, nodeId, taskId, step) =>
  withTasks(graph, nodeId, (ts) => {
    const i = ts.findIndex((t) => t.id === taskId);
    const j = i + step;
    if (j < 0 || j >= ts.length) return ts;
    const copy = [...ts];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    return copy;
  });

export function emptyGraph(name = 'New request', id = newId()) {
  const base = { description: '', department: null, owner: null, tasks: [], y: 0 };
  return {
    id,
    auto: true,
    nodes: [
      { ...base, id: 'request', kind: 'request', name, x: 0 },
      { ...base, id: 'done', kind: 'done', name: 'Done', x: 800 },
    ],
    wires: [],
  };
}

/**
 * Places nodes in columns from left to right. Work that comes after other work goes in a later column,
 * and work that can happen at the same time shares a column, one above the other.
 *  sizes = { nodeId: { h } }
 */
export function arrange(graph, sizes = {}) {
  const COLUMN = 345;
  const GAP = 44;
  const height = (n) => sizes[n.id]?.h || 160;
  const before = new Map(graph.nodes.map((n) => [n.id, new Set()]));
  for (const w of graph.wires) {
    const a = splitKey(w.from).nodeId;
    const b = splitKey(w.to).nodeId;
    if (a !== b) before.get(b).add(a);
  }
  const depth = new Map();
  const visiting = new Set();
  const depthOf = (id) => {
    if (depth.has(id)) return depth.get(id);
    if (visiting.has(id)) return 0; // Two nodes can feed each other through their tasks.
    visiting.add(id);
    const node = graph.nodes.find((n) => n.id === id);
    let d = node.kind === 'request' ? 0 : 1;
    for (const p of before.get(id)) d = Math.max(d, depthOf(p) + 1);
    visiting.delete(id);
    depth.set(id, d);
    return d;
  };
  graph.nodes.forEach((n) => depthOf(n.id));
  const last = Math.max(1, ...graph.nodes.filter((n) => n.kind !== 'done').map((n) => depth.get(n.id) + 1));
  graph.nodes.filter((n) => n.kind === 'done').forEach((n) => depth.set(n.id, last));

  const placed = new Map();
  for (let d = 0; d <= last; d += 1) {
    const middle = (n) => {
      const ys = [...before.get(n.id)].filter((p) => placed.has(p)).map((p) => placed.get(p).mid);
      return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : n.y;
    };
    const column = graph.nodes
      .filter((n) => depth.get(n.id) === d)
      .map((n) => ({ n, m: middle(n) }))
      .sort((a, b) => a.m - b.m || a.n.y - b.n.y);
    const total = column.reduce((sum, { n }) => sum + height(n) + GAP, -GAP);
    let y = -total / 2;
    for (const { n } of column) {
      placed.set(n.id, { x: d * COLUMN, y: Math.round(y), mid: y + height(n) / 2 });
      y += height(n) + GAP;
    }
  }
  return { ...graph, nodes: graph.nodes.map((n) => ({ ...n, x: placed.get(n.id).x, y: placed.get(n.id).y })) };
}

/** Cleans a graph from a file or older save. Throws when it is not a graph at all. */
export function readGraph(raw) {
  if (!raw || !Array.isArray(raw.nodes) || !Array.isArray(raw.wires)) throw new Error('Not a request file');
  const text = (v) => (typeof v === 'string' ? v : '');
  const id = (v) => (/^[\w-]+$/.test(v) ? String(v) : newId());
  const nodes = raw.nodes.map((n) => ({
    id: id(n.id),
    kind: ['request', 'done'].includes(n.kind) ? n.kind : 'work',
    name: text(n.name),
    description: text(n.description),
    department: n.department ?? null,
    owner: readOwner(n.owner),
    cut: n.cut === true,
    x: Number(n.x) || 0,
    y: Number(n.y) || 0,
    tasks: (Array.isArray(n.tasks) ? n.tasks : []).map((t) => ({
      id: id(t.id),
      name: text(t.name),
      description: text(t.description),
      // Anything else, such as 'awaiting' from an earlier version, has not started.
      status: ['ready', 'progress', 'blocked', 'done', 'cut'].includes(t.status) ? t.status : 'todo',
      jira: readIssue(t.jira),
      owner: readOwner(t.owner),
      network: t.network ? readGraph(t.network) : null,
    })),
  }));
  for (const kind of ['request', 'done']) {
    if (nodes.filter((n) => n.kind === kind).length !== 1) throw new Error(`Needs exactly one ${kind} node`);
  }
  let graph = { id: id(raw.id), auto: raw.auto === true, nodes, wires: [] };
  for (const w of raw.wires) graph = addWire(graph, text(w.from), text(w.to));
  return graph;
}
