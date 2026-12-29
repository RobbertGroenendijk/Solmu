import * as g from '../src/lib/graph.js';
import * as read from '../src/lib/read.js';
import { boardOf } from '../src/lib/board.js';

const pairs = (wires) => wires.map(([from, to]) => ({ from, to }));
/** t('a') is a task, t('a', 'done') has a status, t('a', [t('x'), t('y')], [['x', 'y']]) has sub-tasks and wires inside. */
export const t = (id, content = 'todo', wires = []) => (typeof content === 'string'
  ? { id, name: id, status: content }
  : { id, name: id, inside: raw(content, wires) });
export const raw = (tasks, wires = []) => ({ id: 'g', auto: true, nodes: [{ id: 'request', kind: 'request', name: 'R' }, ...tasks, { id: 'done', kind: 'done', name: 'Done' }], wires: pairs(wires) });
export const graph = (tasks, wires) => read.readGraph(raw(tasks, wires));

/** Marks the task at a path like 'a/b/c', however deep. */
export const mark = (top, path, flag) => {
  const ids = path.split('/');
  return g.editInside(top, ids.slice(0, -1), (x) => g.setFlag(x, ids.at(-1), flag));
};
export const levelOf = (top, path) => g.graphsAlong(top, path.split('/').slice(0, -1)).at(-1);
export const flags = (top, ...paths) => paths.map((p) => g.flagOf(levelOf(top, p), p.split('/').at(-1))).join(' ');

/** Puts requests on a main board, and gives them back as they are there. */
export const onBoard = (graphs) => {
  const board = boardOf(graphs);
  return graphs.map((x) => g.networkOf(board, x.id));
};
/** A request without its surroundings, as onBoard() takes it. */
export const offBoard = ({ context, ...graph }) => graph;
