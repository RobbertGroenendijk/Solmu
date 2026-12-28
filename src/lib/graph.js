import { readIssue, siteOf } from './jira.js';
import { readOwner } from './people.js';

// All rules about tasks and wires live here, as pure functions without React.
//
// Everything is a task, and a task can hold sub-tasks. A graph is one level of that:
//
// graph = { id, auto, align, nodes: [node], wires: [{ id, from, to }] }
// node  = { id, kind, name, description, department, owner, status, jira, x, y, inside }
// kind  = 'work' for a task, or 'request' and 'done' for the two ends that every graph has
// inside = the graph with the sub-tasks of a task, or null
//
// With auto on, nodes are placed by arrange() and their own x and y are only used to break ties.
// align is 'top', 'center' or 'bottom', or null to do the same as the graph it is in.
//
// A task's status is what is saved: 'todo' | 'ready' | 'progress' | 'blocked' | 'done' | 'cut'.
// Its flag is what is shown: 'todo' shows as 'ready' (named Awaiting) when everything in front of it is done.
// A saved 'ready' means someone marked it Awaiting before that. A task with sub-tasks follows those instead.
//
// A wire end is a key: "task" for a task in the graph, or "task/subtask" for one inside it, however deep.

export const newId = () => Math.random().toString(36).slice(2, 10);
export const subKey = (card, sub) => `${card}/${sub}`;
/** The task in the graph itself, and the rest of the key when it points further inside. */
export const splitKey = (key) => {
  const i = key.indexOf('/');
  return i < 0 ? { card: key } : { card: key.slice(0, i), sub: key.slice(i + 1) };
};

export const nodeOf = (graph, id) => graph.nodes.find((n) => n.id === id);
export const subTasks = (node) => node.inside?.nodes.filter((n) => n.kind === 'work') || [];
export const hasSubTasks = (node) => subTasks(node).length > 0;
const work = (graph) => graph.nodes.filter((n) => n.kind === 'work');

/** The task a key points at, or undefined. */
export function find(graph, key) {
  const { card, sub } = splitKey(key);
  const node = nodeOf(graph, card);
  if (!sub || !node) return node;
  return node.inside ? find({ nodes: subTasks(node) }, sub) : undefined;
}

export const labelOf = (graph, key) => find(graph, key)?.name || 'Untitled';
export const titleOf = (graph) => graph.nodes.find((n) => n.kind === 'request')?.name || 'Untitled request';

// Answers follow each other through the wires and levels. Graphs are never changed in place, so each
// one is worked out once per graph.
const answers = new WeakMap();
function once(graph, question, answer) {
  if (!answers.has(graph)) answers.set(graph, new Map());
  const known = answers.get(graph);
  if (!known.has(question)) known.set(question, answer());
  return known.get(question);
}

const unique = (list) => [...new Set(list)];

// ---- Levels ----
//
// The graph inside a task is saved without knowing where it sits. networkOf() gives it to the rest of the
// app with its surroundings filled in: the request node takes the name, description, owner and department
// of the task, and `context` tells what happens outside. A graph without context is a request itself.

export const networkOf = (graph, id) => once(graph, `inside ${id}`, () => {
  const task = nodeOf(graph, id);
  const stored = task.inside || emptyGraph('', id);
  const { name, description, owner, department } = task;
  return {
    ...stored,
    nodes: stored.nodes.map((n) => (n.kind === 'request' ? { ...n, name, description, owner, department } : n)),
    context: {
      outer: graph,
      id,
      root: graph.context?.root || graph,
      path: [...pathOf(graph), id],
      owner: ownerOf(graph, id),
      department: departmentIdOf(graph, id),
      site: siteOf(graph),
      cut: Boolean(graph.context?.cut || task.status === 'cut'),
      /** Names of cut work before this task. */
      get causes() { return causesBefore(graph, id); },
      /** Names of unfinished work before this task. */
      get waiting() { return unique([...unfinishedBefore(graph, id), ...(graph.context?.waiting || [])]); },
    },
  };
});

/** The task ids that lead from the request to this graph. */
export const pathOf = (graph) => graph.context?.path || [];

/** The graph a key's task is in, and its id there. This makes a sub-task the same as any other task. */
export function locate(graph, key) {
  const { card, sub } = splitKey(key);
  return sub ? locate(networkOf(graph, card), sub) : { graph, id: card };
}
const at = (graph, key, ask) => {
  const place = locate(graph, key);
  return ask(place.graph, place.id);
};

/** The graphs from the outside in, along a path of task ids. Stops early when a task is gone. */
export function graphsAlong(graph, path) {
  const graphs = [graph];
  for (const id of path) {
    if (nodeOf(graphs.at(-1), id)?.kind !== 'work') break;
    graphs.push(networkOf(graphs.at(-1), id));
  }
  return graphs;
}

/** Edits the graph at the end of a path of task ids, and passes the change up to the graph that holds it all. */
export function editInside(graph, path, fn) {
  if (!path.length) return fn(graph);
  const [id, ...rest] = path;
  if (nodeOf(graph, id)?.kind !== 'work') return graph;
  const before = networkOf(graph, id);
  const after = editInside(before, rest, fn);
  if (after === before) return graph;
  const { context, ...inside } = after;
  const { name, description, owner, department } = inside.nodes.find((n) => n.kind === 'request');
  const next = updateNode(graph, id, { name, description, owner, department, inside });
  // Wires on this level may lead to a sub-task that is gone now.
  const wires = next.wires.filter((w) => find(next, w.from) && find(next, w.to));
  return wires.length === next.wires.length ? next : { ...next, wires };
}

// A sub-task takes over the owner and department of the task it is in, unless it has its own.
export const ownerOf = (graph, key) => at(graph, key, (g, id) => nodeOf(g, id).owner || g.context?.owner || null);
export const departmentIdOf = (graph, key) => at(graph, key, (g, id) => nodeOf(g, id).department || g.context?.department || null);

// ---- Statuses ----

/** A task in its own graph and in every graph around that, each with the key it has there. */
export function seenFrom(graph, id) {
  const views = [[graph, id]];
  for (let g = graph, key = id; g.context; g = g.context.outer) {
    key = subKey(g.context.id, key);
    views.push([g.context.outer, key]);
  }
  return views;
}

/**
 * What a task directly depends on: the wires to it in its own graph, and the wires further out that lead
 * straight to it. Each has the wire and the path of the graph that wire is in.
 */
export const sourcesOf = (graph, id) => once(graph, `sources ${id}`, () => {
  const read = (g, key) => g.wires.filter((w) => w.to === key).map((wire) => {
    const { card, sub } = splitKey(wire.from);
    const parent = sub ? labelOf(g, wire.from.slice(0, wire.from.lastIndexOf('/'))) : null;
    return { graph: g, key: wire.from, wire, path: pathOf(g), name: labelOf(g, wire.from), parent, isRequest: nodeOf(g, card).kind === 'request' };
  });
  return seenFrom(graph, id).flatMap(([g, key]) => read(g, key));
});

function combine(statuses) {
  if (statuses.includes('blocked')) return 'blocked';
  if (statuses.every((s) => s === 'todo' || s === 'ready')) return 'todo';
  return statuses.every((s) => s === 'done') ? 'done' : 'progress';
}

/** How a whole graph stands. This is the status of its done node, and of the task it is inside. */
const statusOfAll = (graph) => once(graph, 'all', () => {
  const left = work(graph).map((n) => statusOf(graph, n.id)).filter((s) => s !== 'cut');
  if (!left.length) return work(graph).length ? 'cut' : 'todo';
  // A cut task no longer counts, unless the end is wired to it.
  const done = graph.nodes.find((n) => n.kind === 'done');
  return sourcesOf(graph, done.id).some((s) => statusOf(s.graph, s.key) === 'cut') ? 'blocked' : combine(left);
});

/** The status, where work that comes after something cut counts as blocked, however far downstream. */
export const statusOf = (graph, key) => at(graph, key, (g, id) => once(g, `status ${id}`, () => {
  const node = nodeOf(g, id);
  const { context } = g;
  if (context?.cut || node.status === 'cut') return 'cut';
  if (node.kind === 'done') return statusOfAll(g);
  if (node.kind === 'request') {
    // A request exists as soon as it is written, so nothing waits on it. Inside a task it stands for
    // everything that has to happen before that task.
    if (context?.causes.length) return 'blocked';
    return context?.waiting.length ? 'todo' : 'done';
  }
  if (hasSubTasks(node)) return statusOfAll(networkOf(g, id));
  if (node.status === 'done') return 'done';
  return causesBefore(g, id).length ? 'blocked' : node.status;
}));

/** Names of the cut work that comes before a task, directly or through other work. */
function causesBefore(graph, id) {
  return once(graph, `causes ${id}`, () => unique([
    ...sourcesOf(graph, id).flatMap((s) => {
      const status = statusOf(s.graph, s.key);
      if (status === 'blocked') return causesOf(s.graph, s.key);
      if (status !== 'cut') return [];
      // When a whole task is cut, that is the one to name.
      const ids = s.key.split('/');
      const outermost = ids.map((_, i) => ids.slice(0, i + 1).join('/')).find((key) => statusOf(s.graph, key) === 'cut');
      return [labelOf(s.graph, outermost)];
    }),
    ...(graph.context?.causes || []),
  ]));
}

/** The same, and the cuts among its own sub-tasks that hold up other sub-tasks. */
function causesOf(graph, key) {
  return at(graph, key, (g, id) => {
    const node = nodeOf(g, id);
    const inside = node.kind === 'done' ? g : hasSubTasks(node) && networkOf(g, id);
    if (!inside) return causesBefore(g, id);
    const blocked = work(inside).filter((n) => statusOf(inside, n.id) === 'blocked').flatMap((n) => causesOf(inside, n.id));
    const end = inside.nodes.find((n) => n.kind === 'done');
    return unique([...causesBefore(g, id), ...blocked, ...causesBefore(inside, end.id)]);
  });
}

/** Names of the cut work that blocks something. Empty when it is blocked by hand, or not at all. */
export const blockedByCut = (graph, key) => (statusOf(graph, key) === 'blocked' ? causesOf(graph, key) : []);

/** For example: “Final sheet” was cut. */
export function cutReason(graph, key) {
  const names = blockedByCut(graph, key).map((name) => `“${name}”`);
  if (!names.length) return null;
  return names.length === 1 ? `${names[0]} was cut` : `${names.slice(0, -1).join(', ')} and ${names.at(-1)} were cut`;
}

/** Whether something cut comes before a task, whatever its own status is. */
export const comesAfterCut = (graph, key) => at(graph, key, (g, id) => causesBefore(g, id).length > 0);

// Leaves out the status of the task itself, which can depend on this through its sub-tasks.
const unfinishedBefore = (graph, id) => unique(sourcesOf(graph, id)
  .filter((s) => !s.isRequest && !['done', 'cut'].includes(statusOf(s.graph, s.key)))
  .map((s) => s.name));

/** Names of the unfinished work that something directly depends on. Empty once it is done or cut itself. */
export const needs = (graph, key) => at(graph, key, (g, id) => {
  if (['done', 'cut'].includes(statusOf(g, id))) return [];
  const { kind } = nodeOf(g, id);
  if (kind === 'request') return g.context?.waiting || [];
  return kind === 'done' ? [] : unfinishedBefore(g, id);
});

/** Whether everything in front of a task, and in front of the tasks it is inside, is done. */
export const canStart = (graph, key) => at(graph, key, (g, id) =>
  !g.context?.waiting.length && !g.context?.causes.length && sourcesOf(g, id).every((s) => statusOf(s.graph, s.key) === 'done'));

/** The flag to show. A task with sub-tasks is awaiting as soon as one of those is. */
export const flagOf = (graph, key) => at(graph, key, (g, id) => {
  const status = statusOf(g, id);
  const node = nodeOf(g, id);
  if (status !== 'todo' || node.kind !== 'work') return status;
  if (!hasSubTasks(node)) return canStart(g, id) ? 'ready' : 'todo';
  const inside = networkOf(g, id);
  return work(inside).some((n) => flagOf(inside, n.id) === 'ready') ? 'ready' : 'todo';
});

/** The tasks people actually work on: a task with sub-tasks is replaced by those. The path starts at `graph`. */
export const leafTasks = (graph, path = []) => work(graph).flatMap((task) => (hasSubTasks(task)
  ? leafTasks(networkOf(graph, task.id), [...path, task.id])
  : [{ path, task, flag: flagOf(graph, task.id) }]));

export const awaitingTasks = (graph) => leafTasks(graph).filter((t) => t.flag === 'ready');

// ---- Wires ----

// Loops can run through several levels, so the whole request is checked. A task's sub-tasks sit between its
// input and its output. This lets a sub-task of A feed a sub-task of B that feeds another one in A.
function createsLoop(graph, from, to) {
  const path = pathOf(graph);
  const next = new Map();
  const link = (a, b) => (next.has(a) ? next.get(a).push(b) : next.set(a, [b]));
  const name = (prefix, key) => [...prefix, ...key.split('/')].join('/');
  const walk = (level, prefix) => {
    // The graph being edited can be newer than the one its root remembers.
    const current = prefix.join('/') === path.join('/') ? graph : level;
    for (const n of work(current)) {
      const me = name(prefix, n.id);
      link(`${me}:in`, `${me}:out`);
      for (const s of subTasks(n)) {
        link(`${me}:in`, `${me}/${s.id}:in`);
        link(`${me}/${s.id}:out`, `${me}:out`);
      }
      if (n.inside) walk(n.inside, [...prefix, n.id]);
    }
    for (const w of current.wires) link(`${name(prefix, w.from)}:out`, `${name(prefix, w.to)}:in`);
  };
  walk(graph.context?.root || graph, []);
  const goal = `${name(path, from)}:out`;
  const seen = new Set();
  const stack = [`${name(path, to)}:in`];
  while (stack.length) {
    const here = stack.pop();
    if (here === goal) return true;
    if (seen.has(here)) continue;
    seen.add(here);
    stack.push(...(next.get(here) || []));
  }
  return false;
}

/** The task both ends are inside of. Such a wire belongs inside that task. */
export function sharedTask(from, to) {
  const a = splitKey(from);
  const b = splitKey(to);
  return a.sub && b.sub && a.card === b.card ? a.card : null;
}

/** Returns a message when the wire is not allowed, or null when it is fine. */
export function wireProblem(graph, from, to) {
  if (!find(graph, from) || !find(graph, to)) return 'That task no longer exists.';
  const shared = sharedTask(from, to);
  if (shared) return wireProblem(networkOf(graph, shared), splitKey(from).sub, splitKey(to).sub);
  if (find(graph, from).kind === 'done') return 'Nothing can come after the done node.';
  if (find(graph, to).kind === 'request') return 'Nothing can come before the request.';
  if (graph.wires.some((w) => w.from === from && w.to === to)) return 'These are already connected.';
  if (from === to || createsLoop(graph, from, to)) {
    return `That would make a loop: “${labelOf(graph, from)}” already depends on “${labelOf(graph, to)}”.`;
  }
  return null;
}

// ---- Edits. Each returns a new graph. ----

export function addWire(graph, from, to) {
  if (wireProblem(graph, from, to)) return graph;
  const shared = sharedTask(from, to);
  if (shared) return editInside(graph, [shared], (g) => addWire(g, splitKey(from).sub, splitKey(to).sub));
  return { ...graph, wires: [...graph.wires, { id: newId(), from, to }] };
}

export const removeWire = (graph, id) => ({ ...graph, wires: graph.wires.filter((w) => w.id !== id) });

export const updateNode = (graph, id, patch) => ({
  ...graph,
  nodes: graph.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
});

export const makeTask = (name = '', department = null, x = 0, y = 0) => ({
  id: newId(), kind: 'work', name, description: '', department, owner: null, status: 'todo', jira: null, x, y, inside: null,
});

export const addTask = (graph, task) => ({ ...graph, nodes: [...graph.nodes, task] });
/** Adds a task without a spot of its own: below the others, so it never lands on top of one. */
export const addBelow = (graph, task) => addTask(graph, {
  ...task, x: toGrid(Math.min(...graph.nodes.map((n) => n.x))), y: toGrid(Math.max(...graph.nodes.map((n) => n.y)) + 10 * GRID),
});
export const addSubTask = (graph, id, task) => editInside(graph, [id], (g) => addBelow(g, task));

/** Wires a task that was just added so that it comes after the one added before it. */
export function afterPrevious(graph, id) {
  const previous = graph.nodes.filter((n) => n.kind === 'work' && n.id !== id).at(-1);
  return previous ? addWire(graph, previous.id, id) : graph;
}

export function removeTask(graph, id) {
  if (nodeOf(graph, id)?.kind !== 'work') return graph;
  return {
    ...graph,
    nodes: graph.nodes.filter((n) => n.id !== id),
    wires: graph.wires.filter((w) => splitKey(w.from).card !== id && splitKey(w.to).card !== id),
  };
}

/** Marks a task. Ready is only saved when it overrules unfinished work; otherwise it follows from the wires. */
export const setFlag = (graph, id, flag) =>
  updateNode(graph, id, { status: flag === 'ready' && canStart(graph, id) ? 'todo' : flag });

/** Moves a task up or down in the list on the task it is in. */
export function moveTask(graph, id, step) {
  const order = work(graph);
  const i = order.findIndex((n) => n.id === id);
  const j = i + step;
  if (j < 0 || j >= order.length) return graph;
  [order[i], order[j]] = [order[j], order[i]];
  return { ...graph, nodes: [...graph.nodes.filter((n) => n.kind !== 'work'), ...order] };
}

export function emptyGraph(name = 'New request', id = newId()) {
  const end = { ...makeTask(), id: 'done', kind: 'done', name: 'Done', x: 800 };
  return { id, auto: true, align: null, nodes: [{ ...makeTask(name), id: 'request', kind: 'request' }, end], wires: [] };
}

// ---- Layout ----

export const GRID = 20;
export const toGrid = (v) => Math.round(v / GRID) * GRID || 0;

export const alignOf = (graph) => graph.align || (graph.context ? alignOf(graph.context.outer) : 'center');

export const snapAll = (graph) => ({ ...graph, nodes: graph.nodes.map((n) => ({ ...n, x: toGrid(n.x), y: toGrid(n.y) })) });

/**
 * Places nodes in columns from left to right. Work that comes after other work goes in a later column,
 * and work that can happen at the same time shares a column, one above the other.
 * align says which side of the columns lines up.
 * sizes = { id: { w, h } }
 */
export function arrange(graph, sizes = {}, snap = false) {
  const GAP = 44;
  const BETWEEN = 96;
  const align = alignOf(graph);
  // Cards differ in height, so lining up their bottoms and being on the grid don't go together.
  const onGrid = snap && align !== 'bottom';
  const width = (n) => sizes[n.id]?.w || 264;
  const height = (n) => sizes[n.id]?.h || 160;
  const before = new Map(graph.nodes.map((n) => [n.id, new Set()]));
  for (const w of graph.wires) {
    const a = splitKey(w.from).card;
    const b = splitKey(w.to).card;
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
  let x = 0;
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
    let y = { top: 0, center: -total / 2, bottom: -total }[align];
    for (const { n } of column) {
      y = onGrid ? toGrid(y) : Math.round(y);
      placed.set(n.id, { x, y, mid: y + height(n) / 2 });
      y += height(n) + GAP;
    }
    if (column.length) x += Math.max(...column.map(({ n }) => width(n))) + BETWEEN;
  }
  return { ...graph, nodes: graph.nodes.map((n) => ({ ...n, x: placed.get(n.id).x, y: placed.get(n.id).y })) };
}

/**
 * Requests used to have nodes that held tasks. Nodes became tasks, and what they held became sub-tasks.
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
        nodes: [{ id: 'request', kind: 'request' }, ...tasks.map(taskFrom), { id: 'done', kind: 'done', name: 'Done' }],
        wires: raw.wires.filter(own(node)).map((w) => ({ from: splitKey(w.from).sub, to: splitKey(w.to).sub })),
      } : null,
    })),
    wires: raw.wires.filter((w) => !raw.nodes.some((n) => own(n)(w))),
  };
}

/** Cleans a graph from a file or older save. Throws when it is not a graph at all. */
export function readGraph(input) {
  if (!input || !Array.isArray(input.nodes) || !Array.isArray(input.wires)) throw new Error('Not a request file');
  const raw = input.nodes.some((n) => Array.isArray(n.tasks)) ? fromNodesWithTasks(input) : input;
  const text = (v) => (typeof v === 'string' ? v : '');
  const readId = (v) => (/^[\w-]+$/.test(v) ? String(v) : newId());
  const nodes = raw.nodes.map((n) => ({
    id: readId(n.id),
    kind: ['request', 'done'].includes(n.kind) ? n.kind : 'work',
    name: text(n.name),
    description: text(n.description),
    department: text(n.department) || null,
    owner: readOwner(n.owner),
    // Anything else, such as 'awaiting' from an earlier version, has not started.
    status: ['ready', 'progress', 'blocked', 'done', 'cut'].includes(n.status) ? n.status : 'todo',
    jira: readIssue(n.jira),
    x: Number(n.x) || 0,
    y: Number(n.y) || 0,
    inside: n.inside ? readGraph(n.inside) : null,
  }));
  for (const kind of ['request', 'done']) {
    if (nodes.filter((n) => n.kind === kind).length !== 1) throw new Error(`Needs exactly one ${kind} node`);
  }
  let graph = { id: readId(raw.id), auto: raw.auto === true, align: ['top', 'center', 'bottom'].includes(raw.align) ? raw.align : null, nodes, wires: [] };
  for (const w of raw.wires) graph = addWire(graph, text(w.from), text(w.to));
  return graph;
}
