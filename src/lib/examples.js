// Bringing the example tasks on someone's main board up to date.
import { asTask } from './board.js';
import { addTask, boardsOf, editInside, find, hasLoop, hasSubTasks, nodeOf, pathOf } from './graph.js';
import { sampleGraphs } from './sample.js';

/**
 * A short code for everything someone can fill in for a task, or null once it has a due date or priority: those are never
 * in the examples below, so someone added them. Where cards are does not count.
 */
export function taskPrint(task) {
  let isTouched = false;
  const said = (n) => {
    if (n.due || n.priority || n.spent || n.comments || n.forApproval || n.approved || n.doneBy || n.payload || n.gets) isTouched = true;
    if (n.inside?.boxes) isTouched = true;
    return [n.id, n.kind, n.name, n.description, n.department, n.owner, n.status, n.jira, n.estimate, n.sources, n.charts, n.when, n.people, n.view, n.scope,
      n.inside && [n.inside.nodes.map(said), n.inside.wires.map((w) => [w.from, w.to])]].map((v) => v || null);
  };
  const text = JSON.stringify(said(task));
  let code = 0;
  for (const c of text) code = (Math.imul(code, 31) + c.codePointAt(0)) | 0;
  return isTouched ? null : code;
}

// The examples as they were before due dates and priorities: without and with time estimates, and from saves that are older
// than the main board. In those, the start of a board has another id.
const EARLIER = {
  'example-1-character': [-551004088, 1941685157, 1915507797],
  'example-2-attack': [700345241, 351987718, 1912346354],
  'example-3-nodes': [-697055965, 2102723498, -666642600, 848934319],
};

/** Puts an example in the place of the one with the same id, wherever that is now. Null when it is gone. */
function swap(board, example) {
  const there = boardsOf(board).find((g) => nodeOf(g, example.id)?.kind === 'work');
  if (!there) return null;
  const { x, y, inside } = nodeOf(there, example.id);
  const layout = inside ? { auto: inside.auto, align: inside.align } : {};
  const fresh = { ...example, x, y, inside: { ...example.inside, ...layout } };
  const place = (canStay) => editInside(board, pathOf(there), (g) => {
    const next = { ...g, nodes: g.nodes.map((n) => (n.id === example.id ? fresh : n)) };
    return { ...next, wires: next.wires.filter((w) => find(next, w.from) && find(next, w.to) && canStay(w)) };
  });
  const next = place(() => true);
  // Someone may have wired it in a way that only worked without the wires the example comes with.
  return hasLoop(next) ? place((w) => ![w.from, w.to].some((end) => end.split('/')[0] === example.id)) : next;
}

/** Gives someone the current examples in place of earlier ones that they never changed. */
export function refreshExamples(board) {
  const old = board.nodes.filter((n) => n.kind === 'work' && EARLIER[n.id]?.includes(taskPrint(n)));
  if (!old.length) return board;
  return sampleGraphs().filter((e) => old.some((n) => n.id === e.id)).reduce((b, e) => swap(b, asTask(e)) || b, board);
}

/**
 * Gives tasks of the examples that have no time estimate the one the example has now. For examples from before there were
 * estimates, that someone changed, so they were not replaced.
 */
export function addTimes(board) {
  const fill = (node, example) => {
    if (node.kind !== 'work' || example?.kind !== 'work' || node.estimate) return node;
    if (!hasSubTasks(node)) return example.estimate ? { ...node, estimate: example.estimate } : node;
    if (!example.inside) return node;
    const nodes = node.inside.nodes.map((n) => fill(n, example.inside.nodes.find((e) => e.id === n.id)));
    return nodes.every((n, i) => n === node.inside.nodes[i]) ? node : { ...node, inside: { ...node.inside, nodes } };
  };
  const examples = sampleGraphs().map(asTask);
  return { ...board, nodes: board.nodes.map((n) => fill(n, examples.find((e) => e.id === n.id))) };
}

/** The examples as new, with dates that count from today. Those that were deleted come back on the main board. */
export const resetExamples = (board) => sampleGraphs().map(asTask).reduce((b, e) => swap(b, e) || addTask(b, e), board);
