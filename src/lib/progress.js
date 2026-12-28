// What a visualiser shows: how the work before it stands.
import { DEPARTMENTS, FLAGS, departmentOf } from '../config.js';
import { departmentIdOf, flagOf, hasSubTasks, leafTasks, locate, networkOf, nodeOf, pathOf, placeOf, sourceOf, sourcesOf } from './graph.js';

/** The tasks someone works on in a task, a merge node's source or a graph's place: [{ graph, id }]. */
function leavesOf(graph, id) {
  const node = nodeOf(graph, id);
  if (node.kind === 'merge') {
    const source = sourceOf(graph, id);
    if (!source) return [];
    return source.whole ? leavesIn(source.graph) : leavesOf(source.graph, source.id);
  }
  if (node.kind !== 'work') return [];
  return hasSubTasks(node) ? leavesIn(networkOf(graph, id)) : [{ graph, id }];
}
const leavesIn = (graph) => leafTasks(graph).map(({ path, task }) => locate(graph, [...path, task.id].join('/')));

/**
 * The tasks a visualiser counts, once each: [{ graph, id, name, flag }]. A task with sub-tasks counts as those.
 * It looks back along the wires as far as they go, or only at what is wired in. A merge node counts as its source.
 */
export function tasksAt(graph, id) {
  const all = nodeOf(graph, id).scope !== 'wired';
  const home = pathOf(graph).length;
  const found = new Map();
  const seen = new Set();
  const add = (leaf) => found.set(placeOf(leaf.graph, leaf.id), leaf);
  /** Everything wired into a task, or into a task around it in the visualiser's own network. */
  const back = (g, taskId) => {
    for (let at = g, key = taskId; ; key = at.context.id, at = at.context.outer) {
      sourcesOf(at, key).forEach((s) => { const place = locate(s.graph, s.key); visit(place.graph, place.id); });
      if (!at.context || pathOf(at).length <= home) break;
    }
  };
  const visit = (g, taskId) => {
    const place = placeOf(g, taskId);
    if (seen.has(place)) return;
    seen.add(place);
    const leaves = leavesOf(g, taskId);
    leaves.forEach(add);
    const { kind } = nodeOf(g, taskId);
    if (kind === 'chart') back(g, taskId);
    else if (all && kind === 'work') {
      back(g, taskId);
      leaves.forEach((leaf) => back(leaf.graph, leaf.id));
    }
  };
  back(graph, id);
  return [...found.values()].map((leaf) => ({ ...leaf, name: nodeOf(leaf.graph, leaf.id).name || 'Untitled task', flag: flagOf(leaf.graph, leaf.id) }));
}

// Done fills up from the left, and what was cut is at the end.
export const ORDER = ['done', 'progress', 'ready', 'blocked', 'todo', 'cut'].map((id) => FLAGS.find((f) => f.id === id));
const split = (tasks) => ORDER.map(({ id, name }) => ({ id, name, count: tasks.filter((t) => t.flag === id).length }));

/** The numbers behind the charts. What was cut no longer counts for how much is done. */
export function progressOf(tasks) {
  const total = tasks.filter((t) => t.flag !== 'cut').length;
  const done = tasks.filter((t) => t.flag === 'done').length;
  const byDepartment = new Map();
  for (const task of tasks) {
    const id = departmentIdOf(task.graph, task.id);
    byDepartment.set(id, [...(byDepartment.get(id) || []), task]);
  }
  const place = (id) => (id ? DEPARTMENTS.findIndex((d) => d.id === id) + 1 || 98 : 99);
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
