// The main board: the one graph that holds everything. A board has tasks on it, and every task has a board of its own.
// So a board on its own, as in a file, is the board of one task, with the name and the rest of that task on its start.
import { MAIN, addBelow, addTask, addWires, emptyGraph, isEnd, makeTask, boardOf, newId, nodeOf, splitKey } from './graph.js';
import { boxesOf, withBoxes } from './boxes.js';
import { GRID, toGrid } from './layout.js';
import { keyFor } from './keys.js';
import { readGraph, withOwnKeys } from './read.js';

// What only a task has and a board does not. In a file they are on the start node.
const OWN = ['jira', 'status', 'estimate', 'due', 'priority', 'spent', 'comments', 'history', 'forApproval', 'approved', 'doneBy', 'run', 'payload', 'gets'];
const own = (node) => Object.fromEntries(OWN.filter((field) => node[field] !== undefined).map((field) => [field, node[field]]));

/** The task that a board on its own is the board of. */
export function asTask(graph) {
  const start = graph.nodes.find((n) => n.kind === 'start');
  const { key, name, description, owner, department } = start;
  // They stay on the task only, or they would come back when the board is changed.
  const inside = { ...graph, nodes: graph.nodes.map((n) => { if (n !== start) return n; const { spent, comments, history, forApproval, approved, doneBy, run, payload, gets, ...rest } = n; return rest; }) };
  return { ...makeTask(), id: graph.id, key, name, description, owner, department, ...own(start), inside };
}

/** The other way around: a task on a board, to put in a file. */
export function asFile(graph, id) {
  const { context, ...inside } = boardOf(graph, id);
  return { ...inside, id, nodes: inside.nodes.map((n) => (n.kind === 'start' ? { ...n, ...own(nodeOf(graph, id)) } : n)) };
}

/** A task whose own board starts out as the settings say. */
export const withBoard = (task, { auto = true, align = null } = {}) => (auto && !align ? task : { ...task, inside: { ...emptyGraph('', task.id), auto, align } });

export const emptyMain = () => emptyGraph('Main board', MAIN);

/** A main board with a task for each of these boards. */
export const mainWith = (graphs) => graphs.reduce((board, graph) => {
  const isTaken = board.nodes.some((n) => n.id === graph.id);
  return addTask(board, asTask(isTaken ? { ...graph, id: newId() } : graph));
}, emptyMain());

/**
 * The start and done nodes of the main board did not show at first, so in older saves they are still where they were
 * made, behind the tasks. This puts them on either side.
 */
function withEndsAside(board) {
  const [start, done] = ['start', 'done'].map((kind) => board.nodes.find((n) => n.kind === kind));
  const others = board.nodes.filter((n) => !isEnd(n));
  if (board.auto || !others.length || start.x || start.y || done.y || Math.abs(done.x - 800) > GRID) return board;
  const xs = others.map((n) => n.x);
  const ys = others.map((n) => n.y);
  const y = toGrid((Math.min(...ys) + Math.max(...ys)) / 2);
  const spots = { start: { x: toGrid(Math.min(...xs) - 360), y }, done: { x: toGrid(Math.max(...xs) + 360), y } };
  return { ...board, nodes: board.nodes.map((n) => ({ ...n, ...spots[n.kind] })) };
}

/**
 * Keys are random, so among ten thousand tasks two can end up with the same one. Merge nodes and approvals would mix those up,
 * so the second gets a key that follows from its place. Everyone in a team gets the same one that way.
 */
function withSingleKeys(board) {
  const taken = new Set();
  const visit = (graph, place) => {
    const nodes = graph.nodes.map((n) => {
      if (n.kind !== 'work') return n;
      const here = `${place}/${n.id}`;
      let { key } = n;
      for (let i = 2; taken.has(key); i += 1) key = keyFor(`${here} ${i}`);
      taken.add(key);
      const inside = n.inside && visit(n.inside, here);
      return key === n.key && inside === n.inside ? n : { ...n, key, inside };
    });
    return nodes.every((n, i) => n === graph.nodes[i]) ? graph : { ...graph, nodes };
  };
  return visit(board, board.id);
}

/** Reads a saved main board: { board, unreadable }. Tasks that can't be read are left out and counted. */
export function readMain(raw) {
  const read = (nodes) => withEndsAside(withSingleKeys(readGraph({ ...raw, id: MAIN, nodes })));
  try { return { board: read(raw.nodes), unreadable: 0 }; } catch { /* Find out which ones. */ }
  const all = Array.isArray(raw?.nodes) ? raw.nodes : [];
  const kindOf = (n) => (n?.kind === 'request' ? 'start' : n?.kind); // What it was called before.
  // The ends keep their ids, because wires lead to them.
  const ends = emptyMain().nodes.map((end) => ({ ...end, id: all.find((n) => kindOf(n) === end.kind)?.id || end.id }));
  const others = all.filter((n) => !['start', 'done'].includes(kindOf(n)));
  const good = others.filter((n) => {
    try { return Boolean(n && readGraph({ ...emptyMain(), nodes: [...ends, n] })); } catch { return false; }
  });
  return { board: withEndsAside(withSingleKeys(readGraph({ ...raw, id: MAIN, nodes: [...ends, ...good], wires: Array.isArray(raw?.wires) ? raw.wires : [] }))), unreadable: others.length - good.length };
}

/**
 * Adds what is in a file to a graph: one task, or everything on a main board. Returns { graph, added }, with the ids
 * of what is new. `main` is the main board, for the keys that are taken. Throws when the file is something else.
 */
export function importInto(graph, file, main = graph) {
  const other = withOwnKeys(file?.board ? readMain(file.board).board : mainWith([readGraph(file)]), [main]);
  const ids = new Map(other.nodes.filter((n) => !isEnd(n)).map((n) => [n.id, graph.nodes.some((o) => o.id === n.id) ? newId() : n.id]));
  // What was wired to the start or the end over there, goes to the start or the end here.
  other.nodes.filter(isEnd).forEach((n) => ids.set(n.id, graph.nodes.find((o) => o.kind === n.kind).id));
  const renamed = (end) => { const { card, sub } = splitKey(end); return sub ? `${ids.get(card)}/${sub}` : ids.get(card); };
  let next = other.nodes.filter((n) => !isEnd(n)).reduce((b, n) => addBelow(b, { ...n, id: ids.get(n.id) }), graph);
  next = addWires(next, other.wires.map((w) => ({ from: renamed(w.from), to: renamed(w.to), seen: w.seen })));
  // The boxes come along: comment boxes below what was here, and group boxes around their nodes.
  const below = Math.max(...graph.nodes.map((n) => n.y)) + 400;
  const notes = boxesOf(other).filter((b) => b.kind === 'note' || !b.nodes.length);
  const [left, top] = ['x', 'y'].map((side) => Math.min(...notes.map((b) => b[side])));
  const boxes = boxesOf(other).map((b) => ({ ...b, id: newId(), nodes: b.nodes.map((id) => ids.get(id)), ...(notes.includes(b) ? { x: b.x - left, y: b.y - top + below } : { w: 0, h: 0 }) }));
  next = withBoxes(next, [...boxesOf(next), ...boxes]);
  return { graph: next, added: other.nodes.filter((n) => !isEnd(n)).map((n) => ids.get(n.id)) };
}
