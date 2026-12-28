import { readIssue, siteOf } from './jira.js';
import { CHARTS, FLAGS, SCOPES, TRIGGERS } from '../config.js';
import { keyFor, newKey, readKey } from './keys.js';
import { readOwner, readRecipient } from './people.js';

// All rules about tasks and wires live here, as pure functions without React.
//
// Everything is a task, and a task can hold sub-tasks. A graph is one level of that:
//
// graph = { id, auto, align, nodes: [node], wires: [{ id, from, to }] }
// node  = { id, key, kind, name, description, department, owner, status, jira, x, y, inside }
// kind  = 'work' for a task, or 'request' and 'done' for the two ends that every graph has
// inside = the graph with the sub-tasks of a task, or null
//
// A node of kind 'merge' brings in a task from another network: { id, kind, name, sources, x, y }, where
// sources are the keys of those tasks (see keys.js), or of requests to wait for all of them. A wire can also start at
// one of the sources: "merge/KEY". That end acts as a merge node with only that source. It has no work of its own. Its name,
// flag and the rest are those of its source, so wires from it follow the source.
//
// With auto on, nodes are placed by arrange() and their own x and y are only used to break ties.
// align is 'top', 'center' or 'bottom', or null to do the same as the graph it is in.
//
// A task's status is what is saved: 'todo' | 'ready' | 'progress' | 'blocked' | 'done' | 'cut'.
// Its flag is what is shown: 'todo' shows as 'ready' (named Awaiting) when everything in front of it is done.
// A saved 'ready' means someone marked it Awaiting before that. A task with sub-tasks follows those instead.
//
// A node of kind 'notify' collects changes of what is wired into it, to tell people: { id, kind, name, when, people,
// x, y }. See notices.js. Nothing comes after it. Wires into it also have `seen`, the flag last told about.
//
// Any other node can have `chart: { view, scope }` as well, to show progress on its card.
// A node of kind 'chart' shows how the work before it stands: { id, kind, name, view, scope, x, y }. See progress.js.
// It passes dependencies on, so it can stand between two tasks: what comes after it waits for what is wired into it.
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
const partOf = (merge, key) => (merge.sources.includes(key) ? { ...merge, id: subKey(merge.id, key), name: '', sources: [key] } : undefined);

export function nodeOf(graph, id) {
  const { card, sub } = splitKey(id);
  const node = graph.nodes.find((n) => n.id === card);
  return sub && node ? partOf(node, sub) : node;
}
export const subTasks = (node) => node.inside?.nodes.filter((n) => n.kind === 'work') || [];
export const hasSubTasks = (node) => subTasks(node).length > 0;
/** The request and done nodes, which every graph has and which always stay. */
export const isEnd = (node) => node.kind === 'request' || node.kind === 'done';
const work = (graph) => graph.nodes.filter((n) => n.kind === 'work');

/** The task a key points at, or undefined. */
export function find(graph, key) {
  const { card, sub } = splitKey(key);
  const node = nodeOf(graph, card);
  if (!sub || !node) return node;
  if (node.kind === 'merge') return partOf(node, sub);
  return node.inside ? find({ nodes: node.inside.nodes.filter((n) => !isEnd(n)) }, sub) : undefined;
}

export function labelOf(graph, key) {
  const node = find(graph, key);
  if (node?.kind !== 'merge' || node.name) return node?.name || ({ notify: 'Notify', chart: 'Progress' }[node?.kind] || 'Untitled');
  return at(graph, key, (g, id) => {
    const merged = mergedOf(g, id);
    return merged.length > 1 ? `Merge of ${merged.length} tasks` : merged[0]?.name || 'Missing task';
  });
}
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
  const { key, name, description, owner, department } = task;
  return {
    ...stored,
    nodes: stored.nodes.map((n) => (n.kind === 'request' ? { ...n, key, name, description, owner, department } : n)),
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
  return sub && nodeOf(graph, card).kind !== 'merge' ? locate(networkOf(graph, card), sub) : { graph, id: key };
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

/**
 * Every department that works on a task: its own first, and then those of the sub-tasks inside it, however deep.
 * Cut sub-tasks don't count. A merge node has the ones of its source.
 */
export const departmentIdsOf = (graph, key) => at(graph, key, (g, id) => once(g, `departments ${id}`, () => {
  const node = nodeOf(g, id);
  if (node.kind === 'merge') return unique(follow(node, 'departments', g, (s) => (s.whole ? [] : departmentIdsOf(s.graph, s.id)), []).flat());
  const inside = hasSubTasks(node) ? networkOf(g, id) : null;
  const theirs = inside ? work(inside).filter((n) => statusOf(inside, n.id) !== 'cut').flatMap((n) => departmentIdsOf(inside, n.id)) : [];
  return [...new Set([departmentIdOf(g, id), ...theirs].filter(Boolean))];
}));

// ---- Between requests ----
//
// linkGraphs() lets requests see each other, for merge nodes. Each gets a `world` with all of them.
// It is taken off again by unlink() before a graph is saved.

const linked = new WeakMap();
export function linkGraphs(graphs) {
  if (!linked.has(graphs)) {
    const world = { graphs: [] };
    world.graphs = graphs.map((g) => ({ ...g, world }));
    linked.set(graphs, world.graphs);
  }
  return linked.get(graphs);
}
export const unlink = ({ world, ...graph }) => graph;

const rootOf = (graph) => graph.context?.root || graph;
const allGraphs = (graph) => rootOf(graph).world?.graphs || [rootOf(graph)];
/** A name for a place that no other task in any request has. */
export const placeOf = (graph, id) => [rootOf(graph).id, ...pathOf(graph), id].join('/');

/** A graph and every network inside it. */
export const networksOf = (graph) => levels(graph);
const levels = (graph) => [graph, ...work(graph).filter((n) => n.inside).flatMap((n) => levels(networkOf(graph, n.id)))];
/** Everything a merge node can point at. The done node stands for the whole request, since it follows all of it. */
const places = (graph) => {
  const root = rootOf(graph);
  const owner = root.world || root;
  return once(owner, 'places', () => new Map(allGraphs(graph).flatMap((top) => {
    const [request, done] = ['request', 'done'].map((kind) => top.nodes.find((n) => n.kind === kind));
    return [
      [request.key, { key: request.key, graph: top, id: done.id, node: request, name: titleOf(top), trail: [], whole: true }],
      ...levels(top).flatMap((g) => work(g).map((node) => [
        node.key, { key: node.key, graph: g, id: node.id, node, name: node.name || 'Untitled task', trail: trailOf(g), whole: false },
      ])),
    ];
  })));
};
/** The names from the request to the task a graph is in. */
const trailOf = (graph) => [...(graph.context ? trailOf(graph.context.outer) : []), titleOf(graph)];

/**
 * What a merge node points at: [{ key, graph, id, node, name, trail, whole }]. One that is gone has only its key
 * and `missing`.
 */
export const mergedOf = (graph, id) => nodeOf(graph, id).sources
  .map((key) => places(graph).get(key) || { key, name: 'Missing task', trail: [], missing: true });

/** The same for a merge node with one source, or null when it has more or its source is gone. */
export const sourceOf = (graph, id) => {
  const merged = mergedOf(graph, id);
  return merged.length === 1 && !merged[0].missing ? merged[0] : null;
};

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

/** The merge nodes that point at a task or at something inside it: [{ graph, id, via }], where via has the
 * keys that do. */
export function mergesOf(graph, id, withInside = true) {
  const node = nodeOf(graph, id);
  const keys = new Set([node.key]);
  if (withInside && node.kind === 'work' && node.inside) levels(networkOf(graph, id)).forEach((g) => work(g).forEach((n) => keys.add(n.key)));
  if (withInside && node.kind === 'request' && !graph.context) levels(graph).forEach((g) => work(g).forEach((n) => keys.add(n.key)));
  return allGraphs(graph).flatMap(levels).flatMap((g) => g.nodes.filter((n) => n.kind === 'merge').map((n) => ({ graph: g, id: n.id, via: n.sources.filter((k) => keys.has(k)) })))
    .filter((m) => m.via.length);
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
  const read = (g, key) => g.wires.filter((w) => w.to === key).map((wire) => {
    const { card, sub } = splitKey(wire.from);
    const isMerge = find(g, wire.from).kind === 'merge';
    const parent = isMerge ? at(g, wire.from, sourceOf)?.trail.at(-1) || null : sub ? labelOf(g, wire.from.slice(0, wire.from.lastIndexOf('/'))) : null;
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
  const done = graph.nodes.find((n) => n.kind === 'done');
  // Work from elsewhere only counts when it is wired to the end.
  const merged = sourcesOf(graph, done.id).filter((s) => find(s.graph, s.key).kind === 'merge').map((s) => statusOf(s.graph, s.key));
  const charts = sourcesOf(graph, done.id).filter((s) => find(s.graph, s.key).kind === 'chart').map((s) => statusOf(s.graph, s.key));
  const left = [...work(graph).map((n) => statusOf(graph, n.id)), ...merged].filter((s) => s !== 'cut');
  if (!left.length && work(graph).length) return 'cut';
  left.push(...charts);
  if (!left.length) return 'todo';
  // A cut task no longer counts, unless the end is wired to it.
  return sourcesOf(graph, done.id).some((s) => statusOf(s.graph, s.key) === 'cut') ? 'blocked' : combine(left);
});

/** The status, where work that comes after something cut counts as blocked, however far downstream. */
export const statusOf = (graph, key) => at(graph, key, (g, id) => once(g, `status ${id}`, () => {
  const node = nodeOf(g, id);
  const { context } = g;
  if (context?.cut || node.status === 'cut') return 'cut';
  if (node.kind === 'merge') {
    const statuses = follow(node, 'status', g, (s) => statusOf(s.graph, s.id), 'todo');
    if (statuses.length < 2) return statuses[0] || 'todo';
    return statuses.includes('cut') ? 'blocked' : combine(statuses);
  }
  if (node.kind === 'done') return statusOfAll(g);
  if (node.kind === 'chart') {
    if (causesBefore(g, id).length) return 'blocked';
    const before = sourcesOf(g, id).map((s) => statusOf(s.graph, s.key));
    return before.length ? combine(before) : 'done';
  }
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
    if (node.kind === 'merge') {
      return unique(follow(node, 'causes', g, (s) => {
        const status = statusOf(s.graph, s.id);
        return status === 'cut' ? [s.name] : status === 'blocked' ? causesOf(s.graph, s.id) : [];
      }, []).flat());
    }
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
  .flatMap((s) => {
    const { kind } = find(s.graph, s.key);
    if (kind === 'chart') return at(s.graph, s.key, unfinishedBefore);
    if (kind !== 'merge') return [s.name];
    return at(s.graph, s.key, (g, mergeId) => mergedOf(g, mergeId).filter((m) => m.missing || !['done', 'cut'].includes(statusOf(m.graph, m.id))).map((m) => m.name));
  }));

/** Names of the unfinished work that something directly depends on. Empty once it is done or cut itself. */
export const needs = (graph, key) => at(graph, key, (g, id) => {
  if (['done', 'cut'].includes(statusOf(g, id))) return [];
  const { kind } = nodeOf(g, id);
  if (kind === 'request') return g.context?.waiting || [];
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

// Loops can run through several levels, and through merge nodes into other requests, so everything is checked.
// A task's sub-tasks sit between its input and its output. This lets a sub-task of A feed a sub-task of B that
// feeds another one in A.
const flowOf = (graph) => once(graph, 'flow', () => {
  const edited = placeOf(graph, '');
  const next = new Map();
  const outputs = new Map(); // By the key of a task or request.
  const merges = [];
  const link = (a, b) => (next.has(a) ? next.get(a).push(b) : next.set(a, [b]));
  const walk = (level, prefix) => {
    // The graph being edited can be newer than the one its root remembers.
    const current = `${prefix}/` === edited ? graph : level;
    for (const n of current.nodes) {
      const me = `${prefix}/${n.id}`;
      link(`${me}:in`, `${me}:out`);
      if (n.kind === 'merge') n.sources.forEach((source) => merges.push([source, `${me}:in`], [source, `${me}/${source}:out`]));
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
    for (const w of current.wires) link(`${prefix}/${w.from}:out`, `${prefix}/${w.to}:in`);
  };
  for (const top of allGraphs(graph)) {
    const current = top.id === rootOf(graph).id ? rootOf(graph) : top;
    walk(current, current.id);
    const done = `${current.id}/${current.nodes.find((n) => n.kind === 'done').id}:out`;
    outputs.set(current.nodes.find((n) => n.kind === 'request').key, done);
    for (const n of work(current)) link(`${current.id}/${n.id}:out`, done);
  }
  for (const [source, input] of merges) if (outputs.has(source)) link(outputs.get(source), input);
  return { next, outputs };
});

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

const createsLoop = (graph, from, to) => reach(flowOf(graph).next, `${placeOf(graph, to)}:in`).has(`${placeOf(graph, from)}:out`);

/**
 * What a merge node in a graph can point at, with other requests before the graph's own. Leaves out what a plain wire can do,
 * the tasks the graph itself is in, and what would make a loop: `id` is the merge node when there is one
 * already, and `before` is the task a new one will be wired to.
 */
export function mergeSources(graph, { id, before } = {}) {
  const { next, outputs } = flowOf(graph);
  const later = id || before ? reach(next, id ? `${placeOf(graph, id)}:out` : `${placeOf(graph, before)}:in`) : new Set();
  const here = placeOf(graph, '');
  const all = [...places(graph).values()].filter((s) => {
    const its = placeOf(s.graph, '');
    if (its === here && !s.whole) return false;
    if (here.startsWith(s.whole ? its : `${placeOf(s.graph, s.id)}/`)) return false;
    return !later.has(outputs.get(s.key));
  });
  const isOwn = (s) => rootOf(s.graph).id === rootOf(graph).id;
  return [...all.filter((s) => !isOwn(s)), ...all.filter(isOwn)];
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
  if (find(graph, from).kind === 'notify') return 'A notify node only listens, so nothing can come after it.';
  if (find(graph, to).kind === 'request') return 'Nothing can come before the request.';
  if (find(graph, to).kind === 'merge') return 'A merge node only follows its source, so nothing can come before it.';
  if (find(graph, to).kind === 'notify' && find(graph, from).kind === 'request') return 'The request has no status that changes. Wire a task to the notify node.';
  if (graph.wires.some((w) => w.from === from && w.to === to)) return 'These are already connected.';
  if (from === to || createsLoop(graph, from, to)) {
    return `That would make a loop: “${labelOf(graph, from)}” already depends on “${labelOf(graph, to)}”.`;
  }
  return null;
}

// ---- Edits. Each returns a new graph. ----

export function addWire(graph, from, to, seen) {
  if (wireProblem(graph, from, to)) return graph;
  const shared = sharedTask(from, to);
  if (shared) return editInside(graph, [shared], (g) => addWire(g, splitKey(from).sub, splitKey(to).sub, seen));
  return { ...graph, wires: [...graph.wires, { id: newId(), from, to, ...(seen ? { seen } : {}) }] };
}

export const removeWire = (graph, id) => ({ ...graph, wires: graph.wires.filter((w) => w.id !== id) });

export const updateNode = (graph, id, patch) => ({
  ...graph,
  nodes: graph.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
});

export const makeTask = (name = '', department = null, x = 0, y = 0) => ({
  id: newId(), key: newKey(), kind: 'work', name, description: '', department, owner: null, status: 'todo', jira: null, x, y, inside: null,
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

export const makeChart = () => ({ ...makeTask(), key: null, kind: 'chart', view: 'ring', scope: 'before' });

/** Puts a node in the middle of a wire. */
export function insertOnWire(graph, wireId, node) {
  const wire = graph.wires.find((w) => w.id === wireId);
  if (!wire) return graph;
  return addWire(addWire(addTask(removeWire(graph, wireId), node), wire.from, node.id), node.id, wire.to);
}

export const makeNotify = () => ({ ...makeTask(), key: null, kind: 'notify', when: ['change'], people: [] });

export function removeTask(graph, id) {
  const node = nodeOf(graph, id);
  if (!node || isEnd(node)) return graph;
  const next = {
    ...graph,
    nodes: graph.nodes.filter((n) => n.id !== id),
    wires: graph.wires.filter((w) => splitKey(w.from).card !== id && splitKey(w.to).card !== id),
  };
  if (node.kind !== 'chart') return next;
  // What stood on both sides of a visualiser stays connected.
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
    let d = node.kind === 'request' || node.kind === 'merge' ? 0 : 1;
    for (const p of before.get(id)) d = Math.max(d, depthOf(p) + 1);
    visiting.delete(id);
    depth.set(id, d);
    return d;
  };
  graph.nodes.forEach((n) => depthOf(n.id));
  // A merge node stands right before the first work that needs it.
  for (const { id } of graph.nodes.filter((n) => n.kind === 'merge')) {
    const next = graph.nodes.filter((n) => before.get(n.id).has(id) && n.kind !== 'done').map((n) => depth.get(n.id));
    depth.set(id, next.length ? Math.max(0, Math.min(...next) - 1) : 0);
  }
  const last = Math.max(1, ...graph.nodes.filter((n) => !['done', 'notify'].includes(n.kind)).map((n) => depth.get(n.id) + 1));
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
export function readGraph(input, place = null) {
  if (!input || !Array.isArray(input.nodes) || !Array.isArray(input.wires)) throw new Error('Not a request file');
  const raw = input.nodes.some((n) => Array.isArray(n.tasks)) ? fromNodesWithTasks(input) : input;
  const text = (v) => (typeof v === 'string' ? v : '');
  const readId = (v) => (/^[\w-]+$/.test(v) ? String(v) : newId());
  const graphId = readId(raw.id);
  const here = place || graphId;
  const read = (n, id) => ({
    id,
    key: ['merge', 'done', 'notify', 'chart'].includes(n.kind) ? null : readKey(n.key) || keyFor(n.kind === 'request' ? here : `${here}/${id}`),
    kind: ['request', 'done', 'merge', 'notify', 'chart'].includes(n.kind) ? n.kind : 'work',
    name: text(n.name),
    description: text(n.description),
    department: text(n.department) || null,
    owner: readOwner(n.owner),
    // Anything else, such as 'awaiting' from an earlier version, has not started.
    status: ['ready', 'progress', 'blocked', 'done', 'cut'].includes(n.status) ? n.status : 'todo',
    jira: readIssue(n.jira),
    x: Number(n.x) || 0,
    y: Number(n.y) || 0,
    inside: n.inside && !['request', 'done', 'merge', 'notify', 'chart'].includes(n.kind) ? readGraph(n.inside, `${here}/${id}`) : null,
    // It had a single source before.
    ...(n.kind === 'merge' ? { sources: unique((Array.isArray(n.sources) ? n.sources : [n.source]).map(readKey).filter(Boolean)) } : {}),
    ...(n.chart && n.kind !== 'chart' ? {
      chart: { view: (CHARTS.find((c) => c.id === n.chart.view) || CHARTS[0]).id, scope: ['before', 'wired'].includes(n.chart.scope) ? n.chart.scope : 'inside' },
    } : {}),
    ...(n.kind === 'chart' ? {
      view: (CHARTS.find((c) => c.id === n.view) || CHARTS[0]).id,
      scope: (SCOPES.find((s) => s.id === n.scope) || SCOPES[0]).id,
    } : {}),
    ...(n.kind === 'notify' ? {
      when: [TRIGGERS.map((t) => t.id).filter((t) => Array.isArray(n.when) && n.when.includes(t))].map((w) => (w.length ? w : ['change']))[0],
      people: (Array.isArray(n.people) ? n.people : []).map((p) => ({ id: readId(p?.id), ...readRecipient(p) })),
    } : {}),
  });
  const nodes = raw.nodes.map((n) => read(n, readId(n.id)));
  for (const kind of ['request', 'done']) {
    if (nodes.filter((n) => n.kind === kind).length !== 1) throw new Error(`Needs exactly one ${kind} node`);
  }
  let graph = { id: graphId, auto: raw.auto === true, align: ['top', 'center', 'bottom'].includes(raw.align) ? raw.align : null, nodes, wires: [] };
  for (const w of raw.wires) graph = addWire(graph, text(w.from), text(w.to), FLAGS.find((f) => f.id === w.seen)?.id);
  return graph;
}

/**
 * Gives new keys to the tasks in a graph whose key is already taken, such as when a request is imported twice.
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
      inside: n.inside && renew(n.inside),
    })),
  });
  return renew(graph);
}
