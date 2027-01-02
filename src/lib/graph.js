import { isPassed, openFor } from './approval-tasks.js';
import { siteOf } from './jira.js';
import { newKey } from './keys.js';
import { GRID, toGrid } from './layout.js';

// All rules about tasks and wires live here, as pure functions without React.
//
// Everything is a task, and a task can hold sub-tasks. A graph is one level of that:
//
// graph = { id, auto, align, nodes: [node], wires: [{ id, from, to }] }
// node  = { id, key, kind, name, description, department, owner, status, jira, estimate, due, priority, x, y, inside }
// kind  = 'work' for a task, or 'start' and 'done' for the two ends that every graph has
// inside = the graph with the sub-tasks of a task, or null
//
// A graph can also have boxes to organise what you see: see boxes.js.
//
// A graph is what a board shows. The outermost one is the main board, where you start (see board.js).
//
// A node of kind 'merge' brings in tasks from other boards: { id, kind, name, sources, x, y }, where sources are
// the keys of those tasks (see keys.js). It has no work of its own: its flag
// and the rest follow from its sources. A wire can also start at one of the sources: "merge/KEY". That end acts as
// a merge node with only that source.
//
// With auto on, nodes are placed by arrange() in layout.js and their own x and y are only used to break ties.
// align is 'top', 'center' or 'bottom', or null to do the same as the graph it is in.
//
// A task's status is what is saved: 'todo' | 'ready' | 'progress' | 'review' | 'blocked' | 'done' | 'cut'.
// Its flag is what is shown: 'todo' shows as 'ready' (named Awaiting) when everything in front of it is done.
// A saved 'ready' means someone marked it Awaiting before that. A task with sub-tasks follows those instead.
//
// A node of kind 'notify' collects changes of what is wired into it, to tell people: { id, kind, name, when, people,
// x, y }. See notices.js. Nothing comes after it. Wires into it also have `seen`, the flag last told about.
//
// Any node can have `charts: [{ view, scope }]`, to show progress on its card.
// A node of kind 'chart' shows how the work before it stands: { id, kind, name, view, scope, x, y }. See progress.js.
// The view and scope are its first chart, and `charts` has any more.
// It passes dependencies on, so it can stand between two tasks: what comes after it waits for what is wired into it.
//
// A node of kind 'combine' does only that: { id, kind, name, x, y }. It turns many wires into one.
// A node of kind 'milestone' does too, and has a date by which everything before it has to be done: { id, kind, name, due, x, y }.
// See schedule.js for due dates.
//
// A node of kind 'approval' does too, and what comes after it also waits for people to approve tasks: see approval.js.
//
// A node of kind 'split' is the other way around: { id, kind, name, x, y }. One wire goes in, and every sub-task of the task
// it comes from can be wired on its own. Such a wire starts at "split/KEY", with the key of the sub-task, and that end acts
// as a merge node with only that sub-task. See partsOf().
//
// A wire end is a path of ids, also called key here: "task" for a task in the graph, or "task/subtask" for one inside it, however deep.

export const newId = () => Math.random().toString(36).slice(2, 10);
export const subKey = (card, sub) => `${card}/${sub}`;
/** The task in the graph itself, and the rest of the key when it points further inside. */
export const splitKey = (key) => {
  const i = key.indexOf('/');
  return i < 0 ? { card: key } : { card: key.slice(0, i), sub: key.slice(i + 1) };
};

/** One source of a merge node, as a merge node of its own. */
const partOf = (node, key) => {
  if (!hasPins(node) || !(node.kind === 'split' ? key && !key.includes('/') : node.sources.includes(key))) return undefined;
  return { ...node, kind: 'merge', isPart: node.kind === 'split', id: subKey(node.id, key), name: '', sources: [key] };
};
/** Nodes that a wire can start at in several places, by the key of a task. */
const hasPins = (node) => node.kind === 'merge' || node.kind === 'split';

// Large boards are asked for their nodes and wires all the time, so those lists get an index. They are never changed in place.
const indexes = new WeakMap();
const indexOf = (list, make) => { if (!indexes.has(list)) indexes.set(list, make(list)); return indexes.get(list); };
const nodesById = (nodes) => indexOf(nodes, () => { const byId = new Map(); nodes.forEach((n) => { if (!byId.has(n.id)) byId.set(n.id, n); }); return byId; });
const NONE = [];
/** The wires of a graph into the end with this key. */
const wiresInto = (graph, key) => indexOf(graph.wires, (wires) => {
  const byEnd = new Map();
  wires.forEach((w) => (byEnd.has(w.to) ? byEnd.get(w.to).push(w) : byEnd.set(w.to, [w])));
  return byEnd;
}).get(key) || NONE;

export function nodeOf(graph, id) {
  const { card, sub } = splitKey(id);
  const node = graph.nodes.length < 9 ? graph.nodes.find((n) => n.id === card) : nodesById(graph.nodes).get(card);
  return sub && node ? partOf(node, sub) : node;
}
export const subTasks = (node) => node.inside?.nodes.filter((n) => n.kind === 'work') || [];
export const hasSubTasks = (node) => subTasks(node).length > 0;
/** The start and done nodes, which every graph has and which always stay. */
export const isEnd = (node) => node.kind === 'start' || node.kind === 'done';
/** The main board is the only one that is not inside a task. */
export const MAIN = 'board';
export const isMain = (graph) => !graph.context && graph.id === MAIN;
/** Whether what comes after a node waits for what is wired into it, as if the node was not there. */
export const passesOn = (node) => ['chart', 'combine', 'split', 'milestone', 'approval'].includes(node.kind);
const work = (graph) => graph.nodes.filter((n) => n.kind === 'work');

/** The task a key points at, or undefined. */
export function find(graph, key) {
  const { card, sub } = splitKey(key);
  const node = nodeOf(graph, card);
  if (!sub || !node) return node;
  if (hasPins(node)) return partOf(node, sub);
  if (!node.inside) return undefined;
  const next = nodeOf(node.inside, splitKey(sub).card);
  return next && !isEnd(next) ? find(node.inside, sub) : undefined;
}

export function labelOf(graph, key) {
  const node = find(graph, key);
  if (node?.kind !== 'merge' || node.name) return node?.name || ({ notify: 'Notify', chart: 'Progress', combine: 'Combine', split: 'Split', milestone: 'Milestone', approval: 'Approval' }[node?.kind] || 'Untitled');
  return at(graph, key, (g, id) => {
    const merged = mergedOf(g, id);
    return merged.length > 1 ? `Merge of ${merged.length} tasks` : merged[0]?.name || 'Missing task';
  });
}
export const titleOf = (graph) => graph.nodes.find((n) => n.kind === 'start')?.name || 'Untitled task';

// Answers follow each other through the wires and levels. Graphs are never changed in place, so each
// one is worked out once per graph.
const answers = new WeakMap();
export function once(graph, question, answer) {
  if (!answers.has(graph)) answers.set(graph, new Map());
  const known = answers.get(graph);
  if (!known.has(question)) known.set(question, answer());
  return known.get(question);
}
/** Forgets the answers of a main board that is not shown any more, with those of every board in it. It can be asked again. */
export const letGo = (board) => answers.delete(board);

const unique = (list) => [...new Set(list)];

/** Runs a generator that yields other generators for what it wants done first. A row of steps can be as long as it likes then. */
export function goThrough(steps) {
  const stack = [steps];
  while (stack.length) {
    const { value, done } = stack.at(-1).next();
    if (done) stack.pop();
    else stack.push(value);
  }
}

// ---- Levels ----
//
// The graph inside a task is saved without knowing where it sits. boardOf() gives it to the rest of the
// app with its surroundings filled in: the start node takes the name, description, owner and department
// of the task, and `context` tells what happens outside. Only the main board has no context.

export const boardOf = (graph, id) => once(graph, `inside ${id}`, () => {
  const task = nodeOf(graph, id);
  const stored = task.inside || emptyGraph('', id);
  const { key, name, description, owner, department } = task;
  return {
    ...stored,
    nodes: stored.nodes.map((n) => (n.kind === 'start' ? { ...n, key, name, description, owner, department } : n)),
    context: {
      outer: graph,
      id,
      root: graph.context?.root || graph,
      path: [...pathOf(graph), id],
      owner: ownerOf(graph, id),
      department: departmentIdOf(graph, id),
      priority: priorityOf(graph, id),
      doneBy: doneByOf(graph, id),
      get site() { return siteOf(graph); },
      cut: Boolean(graph.context?.cut || task.status === 'cut'),
      /** Names of cut work before this task. */
      get causes() { return causesBefore(graph, id); },
      /** Names of unfinished work before this task. */
      get waiting() { return once(graph, `waiting ${id}`, () => unique([...unfinishedBefore(graph, id), ...(graph.context?.waiting || [])])); },
    },
  };
});

/** The task ids that lead from the main board to this graph. */
export const pathOf = (graph) => graph.context?.path || [];

/** The graph a key's task is in, and its id there. This makes a sub-task the same as any other task. */
export function locate(graph, key) {
  const { card, sub } = splitKey(key);
  return sub && !hasPins(nodeOf(graph, card)) ? locate(boardOf(graph, card), sub) : { graph, id: key };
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
    graphs.push(boardOf(graphs.at(-1), id));
  }
  return graphs;
}

/** Edits the graph at the end of a path of task ids, and passes the change up to the graph that holds it all. */
export function editInside(graph, path, fn) {
  if (!path.length) return fn(graph);
  const [id, ...rest] = path;
  if (nodeOf(graph, id)?.kind !== 'work') return graph;
  const before = boardOf(graph, id);
  const after = editInside(before, rest, fn);
  if (after === before) return graph;
  const { context, ...inside } = after;
  const { name, description, owner, department } = inside.nodes.find((n) => n.kind === 'start');
  const next = updateNode(graph, id, { name, description, owner, department, inside });
  // Wires on this level may lead to a sub-task that is gone now.
  const wires = next.wires.filter((w) => find(next, w.from) && find(next, w.to));
  return wires.length === next.wires.length ? next : { ...next, wires };
}

// A sub-task takes over the owner and department of the task it is in, unless it has its own.
export const ownerOf = (graph, key) => at(graph, key, (g, id) => {
  const node = nodeOf(g, id);
  if (node.kind === 'merge') return shared(follow(node, 'owner', g, (s) => s.node.owner || s.graph.context?.owner || null, null));
  return node.owner || g.context?.owner || null;
});
export const departmentIdOf = (graph, key) => at(graph, key, (g, id) => {
  const node = nodeOf(g, id);
  if (node.kind === 'merge') return shared(follow(node, 'department', g, (s) => departmentIdOf(s.graph, s.id), null));
  return node.department || g.context?.department || null;
});
/** Who does a task: 'agent' for an AI agent, or 'person'. Also taken over from the task it is in. */
export const doneByOf = (graph, id) => nodeOf(graph, id).doneBy || graph.context?.doneBy || 'person';
/** How soon a task has to happen. A sub-task follows the task it is in, unless it says otherwise. */
export const priorityOf = (graph, id) => nodeOf(graph, id).priority || graph.context?.priority || 'normal';

/**
 * Every department that works on a task: its own first, and then those of the sub-tasks inside it, however deep.
 * Cut sub-tasks don't count. A merge node has the ones of its source.
 */
export const departmentIdsOf = (graph, key) => at(graph, key, (g, id) => once(g, `departments ${id}`, () => {
  const node = nodeOf(g, id);
  if (node.kind === 'merge') return unique(follow(node, 'departments', g, (s) => departmentIdsOf(s.graph, s.id), []).flat());
  const inside = hasSubTasks(node) ? boardOf(g, id) : null;
  const theirs = inside ? work(inside).filter((n) => statusOf(inside, n.id) !== 'cut').flatMap((n) => departmentIdsOf(inside, n.id)) : [];
  return [...new Set([departmentIdOf(g, id), ...theirs].filter(Boolean))];
}));

// ---- Between boards ----

/** The outermost graph a graph is part of: the main board. */
export const rootOf = (graph) => graph.context?.root || graph;
/** A name for a place that no other task on any board has. */
export const placeOf = (graph, id) => [rootOf(graph).id, ...pathOf(graph), id].join('/');

/** A graph and every board inside it. */
export const boardsOf = (graph) => [graph, ...work(graph).filter((n) => n.inside).flatMap((n) => boardsOf(boardOf(graph, n.id)))];
/** Everything a merge node can point at, by key. */
export const tasksByKey = (graph) => once(rootOf(graph), 'places', () => new Map(boardsOf(rootOf(graph)).flatMap((g) => {
  const trail = trailOf(g);
  return work(g).map((node) => [node.key, { key: node.key, graph: g, id: node.id, node, name: node.name || 'Untitled task', trail }]);
})));
/** The names of the boards on the way to a graph, without the main board, unless it is the only one. */
export const trailOf = (graph) => [...(graph.context && !isMain(graph.context.outer) ? trailOf(graph.context.outer) : []), titleOf(graph)];

/**
 * What a merge node points at: [{ key, graph, id, node, name, trail }]. One that is gone has only its key
 * and `missing`.
 */
export const mergedOf = (graph, id) => (nodeOf(graph, id).kind === 'split' ? partsOf(graph, id) : nodeOf(graph, id).sources
  .map((key) => tasksByKey(graph).get(key) || { key, name: 'Missing task', trail: [], missing: true }));

/** The same for a merge node with one source, or null when it has more or its source is gone. */
export const sourceOf = (graph, id) => {
  const merged = mergedOf(graph, id);
  return merged.length === 1 && !merged[0].missing ? merged[0] : null;
};

/** The tasks a wire brings in, looking through nodes that pass them on. */
const broughtIn = (graph, key) => at(graph, key, (g, id) => {
  const node = nodeOf(g, id);
  if (node.kind === 'merge') return mergedOf(g, id).filter((s) => !s.missing);
  if (passesOn(node)) return sourcesOf(g, id).flatMap((s) => broughtIn(s.graph, s.key));
  return node.kind === 'work' ? [{ key: node.key, graph: g, id, node, name: node.name || 'Untitled task', trail: trailOf(g) }] : [];
});
/**
 * What comes out of a split node, in the same form as mergedOf(): the sub-tasks of the task that is wired in. When several
 * tasks come in through a combine or merge node, it is those.
 */
export const partsOf = (graph, id) => once(graph, `parts ${id}`, () => {
  const tasks = [...new Map(sourcesOf(graph, id).flatMap((s) => broughtIn(s.graph, s.key)).map((s) => [s.key, s])).values()];
  if (tasks.length !== 1) return tasks;
  const [task] = tasks;
  if (!hasSubTasks(task.node)) return [];
  const inside = boardOf(task.graph, task.id);
  return work(inside).map((n) => broughtIn(inside, n.id)[0]);
});
/** Whether a wire can start there, as far as split nodes go: a sub-task that is gone has no pin. */
const isPinThere = (graph, key) => at(graph, key, (g, id) => {
  const { card, sub } = splitKey(id);
  return !sub || nodeOf(g, card).kind !== 'split' || partsOf(g, card).some((s) => s.key === sub);
});

// Merge nodes that make a loop are refused, but files from different moments can still add up to one.
const following = new Set();
/** Asks something about every source of a merge node: a list of answers. */
const follow = (node, question, graph, ask, otherwise) => mergedOf(graph, node.id).map((source) => {
  const name = `${question} ${source.key}`;
  if (source.missing || following.has(name)) return otherwise;
  following.add(name);
  try { return ask(source); } finally { following.delete(name); }
});
/** The answer all sources agree on, or null. */
const shared = (answers) => (new Set(answers).size === 1 ? answers[0] : null);

/** Every merge and split node on every board: [{ graph, id, kind, sources }]. */
const allMerges = (graph) => once(rootOf(graph), 'merges', () => boardsOf(rootOf(graph))
  .flatMap((g) => g.nodes.filter(hasPins).map(({ id, kind }) => ({ graph: g, id, kind, sources: mergedOf(g, id).map((s) => s.key) }))));

/**
 * The merge and split nodes that point at a task or at something inside it: [{ graph, id, kind, via }], where via has the keys
 * that do.
 */
export function mergesOf(graph, id, withInside = true) {
  const node = nodeOf(graph, id);
  const keys = new Set([node.key]);
  const inside = node.kind === 'work' && node.inside ? boardOf(graph, id) : null;
  if (withInside && inside) boardsOf(inside).forEach((g) => work(g).forEach((n) => keys.add(n.key)));
  return allMerges(graph).map((m) => ({ graph: m.graph, id: m.id, kind: m.kind, via: m.sources.filter((k) => keys.has(k)) })).filter((m) => m.via.length);
}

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
  const read = (g, key) => wiresInto(g, key).map((wire) => {
    const { card, sub } = splitKey(wire.from);
    const isMerge = find(g, wire.from).kind === 'merge';
    const parent = isMerge ? at(g, wire.from, sourceOf)?.trail.at(-1) || null : sub ? labelOf(g, wire.from.slice(0, wire.from.lastIndexOf('/'))) : null;
    return { graph: g, key: wire.from, wire, path: pathOf(g), name: labelOf(g, wire.from), parent, isStart: nodeOf(g, card).kind === 'start' };
  });
  return seenFrom(graph, id).flatMap(([g, key]) => read(g, key));
});

/**
 * The wires from around a board that lead into it or out of it: { in: [link], out: [link] }. A link is one task (or
 * other node) on the outside:
 * { pin, graph, key, self, name, parent, flag, whole, wires: [{ wire, near }] }
 * graph and key are where it is, and self is the key that this board's own task has there. near is the task inside
 * that a wire leads to or from. Whole means there is also a wire to or from the board as a whole. Wires stay in the
 * graph they are in, so both sides always show the same.
 */
export const linksOf = (graph) => once(graph, 'links', () => {
  const links = { in: new Map(), out: new Map() };
  if (graph.context) {
    for (const [g, self] of seenFrom(graph.context.outer, graph.context.id)) {
      const isInside = (key) => key === self || key.startsWith(`${self}/`);
      for (const wire of g.wires) {
        const side = isInside(wire.to) ? 'in' : 'out';
        const [here, key] = side === 'in' ? [wire.to, wire.from] : [wire.from, wire.to];
        const far = find(g, key);
        if (!isInside(here) || isInside(key) || isEnd(far)) continue;
        const pin = `${LINK}${pathOf(g).length}:${key}`;
        if (!links[side].has(pin)) {
          links[side].set(pin, {
            pin, graph: g, key, self, whole: false, wires: [],
            name: labelOf(g, key),
            parent: key.includes('/') ? labelOf(g, key.slice(0, key.lastIndexOf('/'))) : null,
            flag: far.kind === 'notify' ? null : flagOf(g, key),
          });
        }
        const link = links[side].get(pin);
        if (here === self) link.whole = true;
        else link.wires.push({ wire, near: here.slice(self.length + 1) });
      }
    }
  }
  return { in: [...links.in.values()], out: [...links.out.values()] };
});
const LINK = 'link:';
/** The link that has a pin, if it is the pin of one. */
export const linkAt = (graph, pin) => (pin?.startsWith(LINK) ? [...linksOf(graph).in, ...linksOf(graph).out].find((l) => l.pin === pin) : undefined);

/**
 * Where a wire between two ends belongs: { graph, from, to }. An end is { key, pin }. With the pin of a link, the wire
 * goes in the graph around this one. Null when a link is not wired to a task in the board.
 */
export function wireFor(graph, from, to) {
  const [a, b] = [linkAt(graph, from.pin), linkAt(graph, to.pin)];
  if (!a && !b) return { graph, from: from.key, to: to.key };
  const near = a ? to.key : from.key;
  if ((a && b) || isEnd(nodeOf(graph, splitKey(near).card))) return null;
  const { graph: outer, key, self } = a || b;
  return a ? { graph: outer, from: key, to: subKey(self, near) } : { graph: outer, from: subKey(self, near), to: key };
}

function combine(statuses) {
  if (statuses.includes('blocked')) return 'blocked';
  if (statuses.every((s) => s === 'todo' || s === 'ready')) return 'todo';
  if (statuses.every((s) => s === 'done')) return 'done';
  return statuses.every((s) => s === 'done' || s === 'review') ? 'review' : 'progress';
}

/** How a whole graph stands. This is the status of its done node, and of the task it is inside. */
const statusOfAll = (graph) => once(graph, 'all', () => {
  const done = graph.nodes.find((n) => n.kind === 'done');
  // Work from elsewhere only counts when it is wired to the end.
  const merged = sourcesOf(graph, done.id).filter((s) => find(s.graph, s.key).kind === 'merge').map((s) => statusOf(s.graph, s.key));
  const passed = sourcesOf(graph, done.id).filter((s) => passesOn(find(s.graph, s.key))).map((s) => statusOf(s.graph, s.key));
  const left = [...work(graph).map((n) => statusOf(graph, n.id)), ...merged].filter((s) => s !== 'cut');
  if (!left.length && work(graph).length) return 'cut';
  left.push(...passed);
  if (!left.length) return 'todo';
  // A cut task no longer counts, unless the end is wired to it.
  return sourcesOf(graph, done.id).some((s) => statusOf(s.graph, s.key) === 'cut') ? 'blocked' : combine(left);
});

/** The status, where work that comes after something cut counts as blocked, however far downstream. */
export const statusOf = (graph, key) => at(graph, key, (g, id) => { prepare(rootOf(g)); return once(g, `status ${id}`, () => {
  const node = nodeOf(g, id);
  const { context } = g;
  if (context?.cut || node.status === 'cut') return 'cut';
  if (node.kind === 'merge') {
    const statuses = follow(node, 'status', g, (s) => statusOf(s.graph, s.id), 'todo');
    if (statuses.length < 2) return statuses[0] || 'todo';
    return statuses.includes('cut') ? 'blocked' : combine(statuses);
  }
  if (node.kind === 'done') return statusOfAll(g);
  if (passesOn(node)) {
    if (causesBefore(g, id).length) return 'blocked';
    const before = sourcesOf(g, id).map((s) => statusOf(s.graph, s.key));
    const status = before.length ? combine(before) : 'done';
    return status === 'done' && node.kind === 'approval' && !isPassed(g, id) ? 'todo' : status;
  }
  if (node.kind === 'start') {
    // Nothing waits on the start of a board by itself. Inside a task it stands for
    // everything that has to happen before that task.
    if (context?.causes.length) return 'blocked';
    return context?.waiting.length ? 'todo' : 'done';
  }
  if (hasSubTasks(node)) return statusOfAll(boardOf(g, id));
  if (node.status === 'done') return 'done';
  return causesBefore(g, id).length ? 'blocked' : node.status;
}); });

// A status asks for the statuses before it, those ask for the ones before them, and so on. In a row of a thousand tasks that
// goes deeper than a browser allows. So in a large project the statuses are worked out in the order of the flow first.
const MANY = 400;
const prepared = new WeakSet();
function prepare(root) {
  if (prepared.has(root)) return;
  prepared.add(root);
  const count = (g) => g.nodes.reduce((sum, n) => sum + 1 + (n.inside ? count(n.inside) : 0), 0);
  if (count(root) < MANY) return;
  const spots = new Map();
  boardsOf(root).forEach((g) => { const around = placeOf(g, ''); g.nodes.forEach((n) => { if (!isEnd(n)) spots.set(`${around}${n.id}:out`, [g, n.id]); }); }); // The ends ask about more than what is wired to them.
  const flow = flowOf(root);
  flow.order ||= inOrder(flow.next);
  for (const place of flow.order) {
    const spot = spots.get(place);
    if (!spot) continue;
    causesBefore(...spot);
    statusOf(...spot);
  }
}

/**
 * Whether a task is cut as a whole, by itself or because all of its sub-tasks are. This doesn't ask for its status: another
 * sub-task of it can wait for the very work that wants to know.
 */
const isAllCut = (node) => node.status === 'cut' || (hasSubTasks(node) && subTasks(node).every(isAllCut) && !node.inside.wires.some((w) => find(node.inside, w.to)?.kind === 'done' && find(node.inside, w.from)?.kind === 'merge'));

/** Names of the cut work that comes before a task, directly or through other work. */
function causesBefore(graph, id) {
  return once(graph, `causes ${id}`, () => unique([
    ...sourcesOf(graph, id).flatMap((s) => {
      const status = statusOf(s.graph, s.key);
      if (status === 'blocked') return causesOf(s.graph, s.key);
      if (status !== 'cut') return [];
      // When a whole task is cut, that is the one to name.
      const ids = s.key.split('/');
      const outermost = ids.map((_, i) => ids.slice(0, i + 1).join('/')).find((key) => isAllCut(find(s.graph, key)));
      return [labelOf(s.graph, outermost || s.key)];
    }),
    ...(graph.context?.causes || []),
  ]));
}

/** The same, and the cuts among its own sub-tasks that hold up other sub-tasks. */
function causesOf(graph, key) {
  return at(graph, key, (g, id) => {
    const node = nodeOf(g, id);
    if (node.kind === 'merge') {
      return unique(follow(node, 'causes', g, (s) => {
        const status = statusOf(s.graph, s.id);
        return status === 'cut' ? [s.name] : status === 'blocked' ? causesOf(s.graph, s.id) : [];
      }, []).flat());
    }
    const inside = node.kind === 'done' ? g : hasSubTasks(node) && boardOf(g, id);
    if (!inside) return causesBefore(g, id);
    const blocked = work(inside).filter((n) => statusOf(inside, n.id) === 'blocked').flatMap((n) => causesOf(inside, n.id));
    const end = inside.nodes.find((n) => n.kind === 'done');
    return unique([...causesBefore(g, id), ...blocked, ...causesBefore(inside, end.id)]);
  });
}

/** Names of the cut work that blocks something. Empty when it is blocked by hand, or not at all. */
const blockedByCut = (graph, key) => (statusOf(graph, key) === 'blocked' ? causesOf(graph, key) : []);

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
  .filter((s) => !s.isStart && !['done', 'cut'].includes(statusOf(s.graph, s.key)))
  .flatMap((s) => {
    const node = find(s.graph, s.key);
    if (passesOn(node)) return [...at(s.graph, s.key, unfinishedBefore), ...(node.kind === 'approval' && !at(s.graph, s.key, isPassed) ? [s.name] : [])];
    if (node.kind !== 'merge') return [s.name];
    return at(s.graph, s.key, (g, mergeId) => mergedOf(g, mergeId).filter((m) => m.missing || !['done', 'cut'].includes(statusOf(m.graph, m.id))).map((m) => m.name));
  }));

/** Names of the unfinished work that something directly depends on. Empty once it is done or cut itself. */
export const needs = (graph, key) => at(graph, key, (g, id) => {
  if (['done', 'cut'].includes(statusOf(g, id))) return [];
  const { kind } = nodeOf(g, id);
  if (kind === 'start') return g.context?.waiting || [];
  return kind === 'work' ? unfinishedBefore(g, id) : [];
});

/** Whether everything in front of a task, and in front of the tasks it is inside, is done. */
export const canStart = (graph, key) => at(graph, key, (g, id) =>
  !g.context?.waiting.length && !g.context?.causes.length && sourcesOf(g, id).every((s) => statusOf(s.graph, s.key) === 'done'));

/** The flag to show. A task with sub-tasks is awaiting as soon as one of those is. */
export const flagOf = (graph, key) => at(graph, key, (g, id) => {
  const status = statusOf(g, id);
  const node = nodeOf(g, id);
  if (node.kind === 'merge') {
    const flags = follow(node, 'flag', g, (s) => flagOf(s.graph, s.id), 'todo');
    if (flags.length < 2) return flags[0] || 'todo';
    return status === 'todo' && flags.includes('ready') ? 'ready' : status;
  }
  if (node.kind === 'approval') return !['done', 'blocked', 'cut'].includes(status) && openFor(g, id).length ? 'ready' : status;
  if (status !== 'todo' || node.kind !== 'work') return status;
  if (!hasSubTasks(node)) return canStart(g, id) ? 'ready' : 'todo';
  const inside = boardOf(g, id);
  return work(inside).some((n) => flagOf(inside, n.id) === 'ready') ? 'ready' : 'todo';
});

/** The tasks people actually work on: a task with sub-tasks is replaced by those. The path starts at `graph`. */
export const leafTasks = (graph, path = []) => work(graph).flatMap((task) => (hasSubTasks(task)
  ? leafTasks(boardOf(graph, task.id), [...path, task.id])
  : [{ path, task, flag: flagOf(graph, task.id) }]));

export const awaitingTasks = (graph) => leafTasks(graph).filter((t) => t.flag === 'ready');

// ---- Wires ----

// Loops can run through several levels, and through merge nodes into other boards, so everything is checked.
// A task's sub-tasks sit between its input and its output. This lets a sub-task of A feed a sub-task of B that
// feeds another one in A.
export const flowOf = (graph) => once(graph, 'flow', () => {
  if (graph.context) return makeFlow(graph);
  // Most edits don't change what comes after what.
  if (!lastFlow || !hasSame(lastFlow.root, graph, FLOWS)) lastFlow = { flow: makeFlow(graph) };
  lastFlow.root = graph;
  return lastFlow.flow;
});
let lastFlow = null; // That of the main board that was looked at last: { root, flow }.
const FLOWS = (n, m) => n.id === m.id && n.key === m.key && n.kind === m.kind && (n.sources === m.sources || String(n.sources) === String(m.sources));

/**
 * Whether two versions of a board have the same nodes and wires, as far as `isSame` looks at a node. What did not change is the
 * same object in both, so this is quick.
 */
export function hasSame(a, b, isSame) {
  if (a === b) return true;
  if (a.id !== b.id || a.nodes.length !== b.nodes.length || a.wires.length !== b.wires.length) return false;
  if (a.wires !== b.wires && !a.wires.every((w, i) => w.from === b.wires[i].from && w.to === b.wires[i].to)) return false;
  return a.nodes === b.nodes || a.nodes.every((n, i) => {
    const m = b.nodes[i];
    return n === m || (isSame(n, m) && (n.inside && m.inside ? hasSame(n.inside, m.inside, isSame) : !n.inside === !m.inside));
  });
}

function makeFlow(graph) {
  const edited = placeOf(graph, '');
  const next = new Map();
  const outputs = new Map(); // By the key of a task.
  const merges = [];
  const splits = new Set();
  const pulled = new Set(); // Where wires start.
  const link = (a, b) => (next.has(a) ? next.get(a).push(b) : next.set(a, [b]));
  const walk = (level, prefix) => {
    // The graph being edited can be newer than the one its root remembers.
    const current = `${prefix}/` === edited ? graph : level;
    for (const n of current.nodes) {
      const me = `${prefix}/${n.id}`;
      link(`${me}:in`, `${me}:out`);
      if (n.kind === 'merge') n.sources.forEach((source) => merges.push([source, `${me}:in`], [source, `${me}/${source}:out`]));
      if (n.kind === 'split') splits.add(me);
      if (n.kind !== 'work') continue;
      outputs.set(n.key, `${me}:out`);
      for (const s of subTasks(n)) {
        link(`${me}:in`, `${me}/${s.id}:in`);
        link(`${me}/${s.id}:out`, `${me}:out`);
      }
      if (n.inside) {
        link(`${me}/${n.inside.nodes.find((x) => x.kind === 'done').id}:out`, `${me}:out`);
        walk(n.inside, me);
      }
    }
    for (const w of current.wires) { link(`${prefix}/${w.from}:out`, `${prefix}/${w.to}:in`); pulled.add(`${prefix}/${w.from}`); }
  };
  walk(rootOf(graph), rootOf(graph).id);
  // A pin of a split node only waits for its own sub-task.
  for (const from of pulled) {
    const i = from.lastIndexOf('/');
    if (splits.has(from.slice(0, i))) merges.push([from.slice(i + 1), `${from}:out`]);
  }
  for (const [source, input] of merges) if (outputs.has(source)) link(outputs.get(source), input);
  return { next, outputs };
}

/** Everything that has to wait for a place in the flow, with that place itself. */
function reach(next, start) {
  const seen = new Set();
  const stack = [start];
  while (stack.length) {
    const here = stack.pop();
    if (seen.has(here)) continue;
    seen.add(here);
    stack.push(...(next.get(here) || []));
  }
  return seen;
}

function createsLoop(graph, from, to) {
  const { next, outputs } = flowOf(graph);
  // A pin of a split node is only in the flow once there is a wire, so look at the task itself.
  const start = find(graph, from).isPart ? outputs.get(find(graph, from).sources[0]) : `${placeOf(graph, from)}:out`;
  return reach(next, `${placeOf(graph, to)}:in`).has(start);
}

/**
 * What a merge node in a graph can point at, with what is far away before what is near. Leaves out what a plain wire can do,
 * the tasks the graph itself is in, and what would make a loop: `id` is the merge node when there is one
 * already, and `before` is the task a new one will be wired to. With `nearby`, what is on the same board counts too.
 */
export function mergeSources(graph, { id, before, nearby } = {}) {
  const { next, outputs } = flowOf(graph);
  const later = id || before ? reach(next, id ? `${placeOf(graph, id)}:out` : `${placeOf(graph, before)}:in`) : new Set();
  const here = placeOf(graph, '');
  const all = [...tasksByKey(graph).values()].filter((s) => {
    if ((!nearby && placeOf(s.graph, '') === here) || here.startsWith(`${placeOf(s.graph, s.id)}/`)) return false;
    return !later.has(outputs.get(s.key));
  });
  const isNear = (s) => pathOf(s.graph)[0] === pathOf(graph)[0]; // Inside the same task on the main board.
  return [...all.filter((s) => !isNear(s)), ...all.filter(isNear)];
}

/** The task both ends are inside of. Such a wire belongs inside that task. */
export function sharedTask(from, to) {
  const a = splitKey(from);
  const b = splitKey(to);
  return a.sub && b.sub && a.card === b.card ? a.card : null;
}

/** What is wrong with the two ends of a wire, apart from loops. */
function endsProblem(graph, from, to) {
  if (find(graph, from).kind === 'done') return 'Nothing can come after the done node.';
  if (find(graph, from).kind === 'notify') return 'A notify node only listens, so nothing can come after it.';
  if (find(graph, from).kind === 'split') return 'Pull the wire from one of the tasks on the split node.';
  if (find(graph, to).kind === 'split' && find(graph, from).kind === 'start') return 'The start has no sub-tasks to split.';
  if (find(graph, to).kind === 'start') return 'Nothing can come before the start.';
  if (find(graph, to).kind === 'merge') return 'A merge node only follows its source, so nothing can come before it.';
  if (find(graph, to).kind === 'notify' && find(graph, from).kind === 'start') return 'The start has no status that changes. Wire a task to the notify node.';
  if (graph.wires.some((w) => w.from === from && w.to === to)) return 'These are already connected.';
  return null;
}

/** What is wrong with a wire to or from a split node, looking at what is wired into it now. */
function splitProblem(graph, from, to) {
  if (!isPinThere(graph, from)) return 'That task is not on the split node any more.';
  return at(graph, to, (g, id) => (nodeOf(g, id).kind === 'split' && sourcesOf(g, id).length ? 'A split node takes one wire. Remove the other one first, or lead them through a combine node.' : null));
}

/**
 * Returns a message when the wire is not allowed, or null when it is fine. isPartial is for adding many wires one by one:
 * those of a split node can come in any order then, and tidySplits() has the last word.
 */
export function wireProblem(graph, from, to, isPartial = false) {
  if (!find(graph, from) || !find(graph, to)) return 'That task no longer exists.';
  const shared = sharedTask(from, to);
  if (shared) return wireProblem(boardOf(graph, shared), splitKey(from).sub, splitKey(to).sub, isPartial);
  const problem = endsProblem(graph, from, to) || (!isPartial && splitProblem(graph, from, to));
  if (problem) return problem;
  if (from === to || createsLoop(graph, from, to)) {
    return `That would make a loop: “${labelOf(graph, from)}” already depends on “${labelOf(graph, to)}”.`;
  }
  return null;
}

/** Whether a wire can be added as far as its ends go. Loops are left to hasLoop(), for many wires at once. */
export const linkEnds = (graph, from, to) => find(graph, from) && find(graph, to) && from !== to && !sharedTask(from, to) && !endsProblem(graph, from, to);

/** Every place in a flow, each one after all it waits for. Those that wait for themselves are left out. */
function inOrder(next) {
  const waits = new Map([...next.keys()].map((place) => [place, 0]));
  next.forEach((list) => list.forEach((place) => waits.set(place, (waits.get(place) || 0) + 1)));
  const order = [...waits].filter(([, count]) => !count).map(([place]) => place);
  order.total = waits.size;
  for (let i = 0; i < order.length; i += 1) {
    for (const place of next.get(order[i]) || []) {
      waits.set(place, waits.get(place) - 1);
      if (!waits.get(place)) order.push(place);
    }
  }
  return order;
}
/** Whether anything in a graph has to wait for itself. */
export function hasLoop(graph) {
  const order = inOrder(flowOf(graph).next);
  return order.length < order.total;
}

/**
 * Adds many wires at once: [{ id, from, to, seen }]. Looking for a loop takes as long for all of them as it does for one, so it
 * is only done one by one when there is something wrong. Wires that are not allowed are left out.
 */
export function addWires(graph, wires) {
  const pair = (w) => `${w.from} ${w.to}`;
  const seen = new Set(graph.wires.map(pair));
  const bare = { ...graph, wires: [] };
  const good = wires.filter((w) => !seen.has(pair(w)) && seen.add(pair(w)));
  const isPlain = good.every((w) => !sharedTask(w.from, w.to));
  const linked = isPlain ? good.filter((w) => linkEnds(bare, w.from, w.to)) : [];
  const all = { ...graph, wires: [...graph.wires, ...linked.map(({ id = newId(), from, to, seen: told }) => ({ id, from, to, ...(told ? { seen: told } : {}) }))] };
  if (isPlain && !hasLoop(all)) return all;
  return good.reduce((g, { from, to, ...rest }) => addWire(g, from, to, { ...rest, isPartial: true }), graph);
}

// ---- Edits. Each returns a new graph. ----

export function addWire(graph, from, to, { seen, id = newId(), isPartial } = {}) {
  if (wireProblem(graph, from, to, isPartial)) return graph;
  const shared = sharedTask(from, to);
  if (shared) return editInside(graph, [shared], (g) => addWire(g, splitKey(from).sub, splitKey(to).sub, { seen, id, isPartial }));
  // A wire that moves here from a copy of this board can have an id that is taken.
  const own = graph.wires.some((w) => w.id === id) ? newId() : id;
  return { ...graph, wires: [...graph.wires, { id: own, from, to, ...(seen ? { seen } : {}) }] };
}

export const removeWire = (graph, id) => ({ ...graph, wires: graph.wires.filter((w) => w.id !== id) });

/** After every edit: takes away wires from a split node that start at a task it no longer splits into. */
export function tidySplits(board) {
  const boards = boardsOf(board);
  if (!boards.some((g) => g.nodes.some((n) => n.kind === 'split'))) return board;
  const stale = boards.map((g) => ({ path: pathOf(g), wires: g.wires.filter((w) => !isPinThere(g, w.from)) })).filter((x) => x.wires.length);
  if (!stale.length) return board;
  // One split node can be wired to another, so look again.
  return tidySplits(stale.reduce((b, { path, wires }) => wires.reduce((x, w) => editInside(x, path, (g) => removeWire(g, w.id)), b), board));
}

export const updateNode = (graph, id, patch) => ({
  ...graph,
  nodes: graph.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
});

export const makeTask = (name = '', department = null, x = 0, y = 0) => ({
  id: newId(), key: newKey(), kind: 'work', name, description: '', department, owner: null, status: 'todo', jira: null, estimate: null, due: null, priority: null, x, y, inside: null,
});

/** Changes what a merge node brings in. Wires from a source that is taken out go with it. */
export function setSources(graph, id, sources) {
  const next = updateNode(graph, id, { sources });
  return { ...next, wires: next.wires.filter((w) => find(next, w.from)) };
}

export const makeMerge = (sources, x = 0, y = 0) => ({ ...makeTask('', null, x, y), key: null, kind: 'merge', sources });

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

export const makeChart = (view = 'ring') => ({ ...makeTask(), key: null, kind: 'chart', view, scope: 'before' });

export const makeMilestone = () => ({ ...makeTask(), key: null, kind: 'milestone' });

export const makeApproval = () => ({ ...makeTask(), key: null, kind: 'approval', approvers: [], need: null });

export const makeCombine = () => ({ ...makeTask(), key: null, kind: 'combine' });

export const makeSplit = () => ({ ...makeTask(), key: null, kind: 'split' });

/** Leads all wires into a task through a node that passes them on, so only one is left. */
export function combineWires(graph, to, node = makeCombine()) {
  const wires = graph.wires.filter((w) => w.to === to);
  const target = nodeOf(graph, splitKey(to).card);
  const from = wires.map((w) => nodeOf(graph, splitKey(w.from).card).x);
  const x = Math.round(target.x + (Math.max(...from) - target.x) / 2);
  const loose = { ...graph, wires: graph.wires.filter((w) => w.to !== to) };
  const joined = wires.reduce((g, w) => addWire(g, w.from, node.id), addTask(loose, { ...node, x, y: target.y }));
  return addWire(joined, node.id, to);
}

/** Puts a node in the middle of a wire. */
export function insertOnWire(graph, wireId, node) {
  const wire = graph.wires.find((w) => w.id === wireId);
  if (!wire) return graph;
  return addWire(addWire(addTask(removeWire(graph, wireId), node), wire.from, node.id), node.id, wire.to);
}

export const makeNotify = (trigger = 'change') => ({ ...makeTask(), key: null, kind: 'notify', when: [trigger], people: [] });

export function removeTask(graph, id) {
  const node = nodeOf(graph, id);
  if (!node || isEnd(node)) return graph;
  const next = {
    ...graph,
    nodes: graph.nodes.filter((n) => n.id !== id),
    wires: graph.wires.filter((w) => splitKey(w.from).card !== id && splitKey(w.to).card !== id),
  };
  if (!passesOn(node)) return next;
  if (node.kind === 'split') {
    // What waited for one sub-task, waits for that directly.
    const here = pathOf(graph);
    const direct = new Map(partsOf(graph, id).filter((s) => here.every((step, i) => pathOf(s.graph)[i] === step))
      .map((s) => [subKey(id, s.key), [...pathOf(s.graph).slice(here.length), s.id].join('/')]));
    const before = graph.wires.find((w) => w.to === id)?.from;
    return graph.wires.filter((w) => splitKey(w.from).card === id).reduce((g, w) => {
      const from = direct.get(w.from) || before;
      return from ? addWire(g, from, w.to, { seen: w.seen }) : g;
    }, next);
  }
  // What stood on both sides of it stays connected.
  return graph.wires.filter((w) => w.to === id).reduce((g, a) => graph.wires.filter((w) => w.from === id).reduce((h, b) => addWire(h, a.from, b.to), g), next);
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

export function emptyGraph(name = '', id = newId()) {
  const end = { ...makeTask(), key: null, id: 'done', kind: 'done', name: 'Done', x: 800 };
  return { id, auto: true, align: null, nodes: [{ ...makeTask(name), id: 'start', kind: 'start' }, end], wires: [] };
}
