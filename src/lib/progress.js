// What a visualiser shows: how the work before it stands.
import { FLAGS, SCOPES } from '../config.js';
import { departmentOf, departmentRank } from './departments.js';
import { departmentIdOf, flagOf, goThrough, hasSubTasks, isEnd, leafTasks, locate, mergedOf, boardOf, nodeOf, once, passesOn, pathOf, placeOf, sourcesOf } from './graph.js';

/** The tasks someone works on in a task, a merge node's source or a graph's place: [{ graph, id }]. */
function leavesOf(graph, id) {
  const node = nodeOf(graph, id);
  if (node.kind === 'merge') {
    return mergedOf(graph, id).filter((s) => !s.missing).flatMap((s) => leavesOf(s.graph, s.id));
  }
  if (node.kind !== 'work') return [];
  return hasSubTasks(node) ? leavesIn(boardOf(graph, id)) : [{ graph, id }];
}
const leavesIn = (graph) => leafTasks(graph).map(({ path, task }) => locate(graph, [...path, task.id].join('/')));

/** The charts a node shows: [{ view, scope }]. Any node can have them, and a visualiser always has one of its own. */
export const chartsOf = (node) => [...(node.kind === 'chart' ? [{ view: node.view, scope: node.scope }] : []), ...(node.charts || [])];
/** What to change on a node so that it shows these charts. */
export const withCharts = (node, charts) => {
  if (node.kind !== 'chart') return { charts: charts.length ? charts : null };
  const [first, ...more] = charts;
  return { ...first, charts: more.length ? more : null };
};

/** What a chart on this node can count, as far as there is a choice. */
export function scopesOf(node) {
  if (['chart', 'notify', 'combine', 'split', 'milestone', 'approval'].includes(node.kind)) return SCOPES;
  return node.kind === 'work' && hasSubTasks(node) ? [{ id: 'inside', name: 'Its sub-tasks' }, SCOPES[0]] : [];
}
/** What one of its charts counts. Without a choice, a task looks back and other nodes stand for a set of tasks themselves. */
export function scopeOf(node, chart = chartsOf({ ...node, charts: null })[0]) {
  const scopes = scopesOf(node);
  if (!scopes.length) return node.kind === 'work' ? 'before' : 'inside';
  return (scopes.find((s) => s.id === chart?.scope) || scopes[0]).id;
}

/**
 * The tasks a chart with this scope counts, once each: [{ graph, id, name, flag }]. A task with sub-tasks counts as those.
 * It looks back along the wires as far as they go, only at what is wired in, or at what the node itself stands for:
 * its sub-tasks, the source of a merge node, or for the start and done nodes all work in their board.
 */
export const tasksAt = (graph, id, scope = scopeOf(nodeOf(graph, id))) => once(graph, `counted ${scope} ${id}`, () => {
  const node = nodeOf(graph, id);
  const all = scope === 'before';
  const home = pathOf(graph).length;
  const found = new Map();
  const seen = new Set();
  const add = (leaf) => found.set(placeOf(leaf.graph, leaf.id), leaf);
  /** Everything wired into a task, or into a task around it in the visualiser's own board. */
  const back = function* back(g, taskId) {
    for (let at = g, key = taskId; ; key = at.context.id, at = at.context.outer) {
      for (const s of sourcesOf(at, key)) { const place = locate(s.graph, s.key); yield visit(place.graph, place.id); }
      if (!at.context || pathOf(at).length <= home) break;
    }
  };
  const visit = function* visit(g, taskId) {
    const place = placeOf(g, taskId);
    if (seen.has(place)) return;
    seen.add(place);
    // A pin of a split node stands for the sub-task itself.
    if (nodeOf(g, taskId).isPart) { for (const s of mergedOf(g, taskId)) if (!s.missing) yield visit(s.graph, s.id); return; }
    const leaves = leavesOf(g, taskId);
    leaves.forEach(add);
    const node = nodeOf(g, taskId);
    if (passesOn(node)) yield back(g, taskId);
    else if (all && node.kind === 'work') {
      yield back(g, taskId);
      for (const leaf of leaves) yield back(leaf.graph, leaf.id);
    }
  };
  if (scope !== 'inside') goThrough(back(graph, id));
  else (isEnd(node) ? leavesIn(graph) : leavesOf(graph, id)).forEach(add);
  return [...found.values()].map((leaf) => ({ ...leaf, name: nodeOf(leaf.graph, leaf.id).name || 'Untitled task', flag: flagOf(leaf.graph, leaf.id) }));
});

// Done fills up from the left, and what was cut is at the end.
export const ORDER = ['done', 'review', 'progress', 'ready', 'blocked', 'todo', 'cut'].map((id) => FLAGS.find((f) => f.id === id));
const split = (tasks) => ORDER.map(({ id, name }) => ({ id, name, count: tasks.filter((t) => t.flag === id).length }));

/** The numbers behind the charts. What was cut no longer counts for how much is done. */
export function progressOf(tasks) {
  const total = tasks.filter((t) => t.flag !== 'cut').length;
  const done = tasks.filter((t) => t.flag === 'done').length;
  const byDepartment = new Map();
  for (const task of tasks) {
    const id = departmentIdOf(task.graph, task.id);
    if (byDepartment.has(id)) byDepartment.get(id).push(task); else byDepartment.set(id, [task]);
  }
  const place = departmentRank;
  return {
    total,
    done,
    // Rounded down, so it only says 100% when everything is done.
    percent: total ? Math.floor((done / total) * 100) : 0,
    flags: split(tasks),
    departments: [...byDepartment].sort((a, b) => place(a[0]) - place(b[0])).map(([id, own]) => ({
      ...(id ? departmentOf(id) : { id: 'none', name: 'No department', color: null }), tasks: own.length, done: own.filter((t) => t.flag === 'done').length, flags: split(own),
    })),
  };
}
