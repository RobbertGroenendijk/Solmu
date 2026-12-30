// Moves a task to another board, with everything inside it.
import { addBelow, addWire, boardOf, departmentIdOf, editInside, find, graphsAlong, hasLoop, isEnd, labelOf, newId, nodeOf, ownerOf, pathOf, removeTask, seenFrom, titleOf, trailOf } from './graph.js';

const startsWith = (path, start) => start.every((id, i) => path[i] === id);

/**
 * The boards a task can go to: [{ graph, path, name, trail, isUsed }], the main board first. isUsed is whether there
 * are tasks on it already. `at` is the path of the board that the task is on now.
 */
export function boardsFor(main, at, id) {
  const boards = [];
  const add = (graph) => {
    const path = pathOf(graph);
    if (startsWith(path, [...at, id])) return;
    if (path.join('/') !== at.join('/')) boards.push({ graph, path, name: titleOf(graph), trail: path.length > 1 ? trailOf(graph).slice(0, -1) : [], isUsed: !path.length || graph.nodes.some((n) => n.kind === 'work') });
    graph.nodes.filter((n) => n.kind === 'work').forEach((n) => add(boardOf(graph, n.id)));
  };
  add(main);
  return boards;
}

/**
 * Moves a task from the board at one path to the board at another: { board, path, lost }, or { problem } when it can't
 * go there. path leads to the task in its new place. lost is how many wires make no sense there.
 */
export function moveTo(main, at, id, to) {
  const from = graphsAlong(main, at).at(-1);
  const task = nodeOf(from, id);
  const target = graphsAlong(main, to).at(-1);
  if (task?.kind !== 'work' || pathOf(target).length !== to.length || startsWith(to, [...at, id])) return { problem: 'It can’t be moved there.' };

  // Every wire that leads to the task or into it, with both ends as seen from the main board.
  const old = [...at, id];
  const wires = seenFrom(from, id).flatMap(([graph, key]) => graph.wires
    .filter((w) => [w.from, w.to].some((end) => end === key || end.startsWith(`${key}/`)))
    // The start and the end of a board only mean something on that board.
    .filter((w) => [w.from, w.to].every((end) => !isEnd(find(graph, end))))
    .map((w) => ({ ...w, from: [...pathOf(graph), ...w.from.split('/')], to: [...pathOf(graph), ...w.to.split('/')] })));

  const path = [...to, target.nodes.some((n) => n.id === id) ? newId() : id];
  // What it took over from the task around it stays, unless it takes over the same there.
  const kept = (own, before, after) => own || (before !== after ? before : null);
  const moved = {
    ...task,
    id: path.at(-1),
    department: kept(task.department, departmentIdOf(from, id), target.context?.department || null),
    owner: kept(task.owner, ownerOf(from, id), target.context?.owner || null),
  };
  const placed = editInside(editInside(main, at, (g) => removeTask(g, id)), to, (g) => addBelow(g, moved));
  if (hasLoop(placed)) return { problem: `“${labelOf(from, id)}” can’t go there, because it would have to wait for itself.` };

  const inNewPlace = (end) => (startsWith(end, old) ? [...path, ...end.slice(old.length)] : end).join('/');
  let lost = 0;
  const board = wires.reduce((g, w) => {
    const next = addWire(g, inNewPlace(w.from), inNewPlace(w.to), { seen: w.seen, id: w.id, isPartial: true });
    if (next === g) lost += 1;
    return next;
  }, placed);
  return { board, path, lost };
}
