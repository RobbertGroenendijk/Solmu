// The main board: the one graph that holds everything. A board has tasks on it, and every task has a board of its own.
// So a board on its own, as in a file, is the board of one task, with the name and the rest of that task on its start.
import { MAIN, addBelow, addTask, addWire, emptyGraph, isEnd, makeTask, boardOf, newId, nodeOf, splitKey } from './graph.js';
import { readGraph, withOwnKeys } from './read.js';

/** The task that a board on its own is the board of. */
export function asTask(graph) {
  const { key, name, description, owner, department, jira, status } = graph.nodes.find((n) => n.kind === 'start');
  return { ...makeTask(), id: graph.id, key, name, description, owner, department, jira, status, inside: graph };
}

/** The other way around: a task on a board, to put in a file. */
export function asFile(graph, id) {
  const { context, ...inside } = boardOf(graph, id);
  const { jira, status } = nodeOf(graph, id);
  return { ...inside, id, nodes: inside.nodes.map((n) => (n.kind === 'start' ? { ...n, jira, status } : n)) };
}

/** A task whose own board starts out as the settings say. */
export const withBoard = (task, { auto = true, align = null } = {}) => (auto && !align ? task : { ...task, inside: { ...emptyGraph('', task.id), auto, align } });

export const emptyMain = () => emptyGraph('Main board', MAIN);

/** A main board with a task for each of these boards. */
export const mainWith = (graphs) => graphs.reduce((board, graph) => {
  const isTaken = board.nodes.some((n) => n.id === graph.id);
  return addTask(board, asTask(isTaken ? { ...graph, id: newId() } : graph));
}, emptyMain());

/** Reads a saved main board: { board, unreadable }. Tasks that can't be read are left out and counted. */
export function readMain(raw) {
  const read = (nodes) => readGraph({ ...raw, id: MAIN, nodes });
  try { return { board: read(raw.nodes), unreadable: 0 }; } catch { /* Find out which ones. */ }
  const ends = emptyMain().nodes;
  const others = (Array.isArray(raw?.nodes) ? raw.nodes : []).filter((n) => !n || !isEnd(n));
  const good = others.filter((n) => {
    try { return Boolean(n && readGraph({ ...emptyMain(), nodes: [...ends, n] })); } catch { return false; }
  });
  return { board: readGraph({ ...raw, id: MAIN, nodes: [...ends, ...good], wires: Array.isArray(raw?.wires) ? raw.wires : [] }), unreadable: others.length - good.length };
}

/**
 * Adds what is in a file to a graph: one task, or everything on a main board. Returns { graph, added }, with the ids
 * of what is new. `main` is the main board, for the keys that are taken. Throws when the file is something else.
 */
export function importInto(graph, file, main = graph) {
  const other = withOwnKeys(file?.board ? readMain(file.board).board : mainWith([readGraph(file)]), [main]);
  const ids = new Map(other.nodes.filter((n) => !isEnd(n)).map((n) => [n.id, graph.nodes.some((o) => o.id === n.id) ? newId() : n.id]));
  const renamed = (end) => { const { card, sub } = splitKey(end); return sub ? `${ids.get(card)}/${sub}` : ids.get(card); };
  let next = other.nodes.filter((n) => ids.has(n.id)).reduce((b, n) => addBelow(b, { ...n, id: ids.get(n.id) }), graph);
  next = other.wires.reduce((b, w) => addWire(b, renamed(w.from), renamed(w.to), { seen: w.seen }), next);
  return { graph: next, added: [...ids.values()] };
}
