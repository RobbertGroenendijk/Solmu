// The main board: one graph that holds everything. The requests are the tasks on it, so they can be wired together,
// and all that works for a task works for a request.
import { BOARD, addBelow, addTask, addWire, emptyGraph, isEnd, makeTask, networkOf, newId, nodeOf, splitKey } from './graph.js';
import { readGraph, withOwnKeys } from './read.js';

/** A request as a task on the main board. `graph` has its name and the rest on its request node. */
export function asTask(graph) {
  const { key, name, description, owner, department, jira, status } = graph.nodes.find((n) => n.kind === 'request');
  return { ...makeTask(), id: graph.id, key, name, description, owner, department, jira, status, inside: graph };
}

/** The other way around, to put a request in a file. */
export function asRequest(board, id) {
  const { context, ...graph } = networkOf(board, id);
  const { jira, status } = nodeOf(board, id);
  return { ...graph, id, nodes: graph.nodes.map((n) => (n.kind === 'request' ? { ...n, jira, status } : n)) };
}

/** A new request, not on the board yet. */
export function newRequest({ name = 'New request', auto = true, align = null } = {}) {
  const task = makeTask(name);
  return { ...task, inside: { ...emptyGraph(name, task.id), auto, align } };
}

export const emptyBoard = () => emptyGraph('Main board', BOARD);

/** A main board with these requests. */
export const boardOf = (graphs) => graphs.reduce((board, graph) => {
  const isTaken = board.nodes.some((n) => n.id === graph.id);
  return addTask(board, asTask(isTaken ? { ...graph, id: newId() } : graph));
}, emptyBoard());

/** Reads a saved main board: { board, unreadable }. Requests that can't be read are left out and counted. */
export function readBoard(raw) {
  const read = (nodes) => readGraph({ ...raw, id: BOARD, nodes });
  try { return { board: read(raw.nodes), unreadable: 0 }; } catch { /* Find out which ones. */ }
  const ends = emptyBoard().nodes;
  const others = (Array.isArray(raw?.nodes) ? raw.nodes : []).filter((n) => !n || !isEnd(n));
  const good = others.filter((n) => {
    try { return Boolean(n && readGraph({ ...emptyBoard(), nodes: [...ends, n] })); } catch { return false; }
  });
  return { board: readGraph({ ...raw, id: BOARD, nodes: [...ends, ...good], wires: Array.isArray(raw?.wires) ? raw.wires : [] }), unreadable: others.length - good.length };
}

/**
 * Adds what is in a file to the board: one request, or everything on another board. Returns { board, added }, with
 * the ids of what is new. Throws when the file is something else.
 */
export function importInto(board, file) {
  const graph = withOwnKeys(file?.board ? readBoard(file.board).board : boardOf([readGraph(file)]), [board]);
  const ids = new Map(graph.nodes.filter((n) => !isEnd(n)).map((n) => [n.id, board.nodes.some((o) => o.id === n.id) ? newId() : n.id]));
  const renamed = (end) => { const { card, sub } = splitKey(end); return sub ? `${ids.get(card)}/${sub}` : ids.get(card); };
  let next = graph.nodes.filter((n) => ids.has(n.id)).reduce((b, n) => addBelow(b, { ...n, id: ids.get(n.id) }), board);
  next = graph.wires.reduce((b, w) => addWire(b, renamed(w.from), renamed(w.to), { seen: w.seen }), next);
  return { board: next, added: [...ids.values()] };
}
