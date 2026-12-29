import * as g from '../src/lib/graph.js';
import * as read from '../src/lib/read.js';
import { mainWith } from '../src/lib/board.js';

const pairs = (wires) => wires.map(([from, to]) => ({ from, to }));
/** t('a') is a task, t('a', 'done') has a status, t('a', [t('x'), t('y')], [['x', 'y']]) has sub-tasks and wires inside. */
export const t = (id, content = 'todo', wires = []) => (typeof content === 'string'
  ? { id, name: id, status: content }
  : { id, name: id, inside: raw(content, wires) });
export const raw = (tasks, wires = []) => ({ id: 'g', auto: true, nodes: [{ id: 'start', kind: 'start', name: 'R' }, ...tasks, { id: 'done', kind: 'done', name: 'Done' }], wires: pairs(wires) });
export const graph = (tasks, wires) => read.readGraph(raw(tasks, wires));

/** Marks the task at a path like 'a/b/c', however deep. */
export const mark = (top, path, flag) => {
  const ids = path.split('/');
  return g.editInside(top, ids.slice(0, -1), (x) => g.setFlag(x, ids.at(-1), flag));
};
export const levelOf = (top, path) => g.graphsAlong(top, path.split('/').slice(0, -1)).at(-1);
export const flags = (top, ...paths) => paths.map((p) => g.flagOf(levelOf(top, p), p.split('/').at(-1))).join(' ');

/** Puts boards on a main board, and gives them back as they are there. */
export const onMain = (graphs) => {
  const board = mainWith(graphs);
  return graphs.map((x) => g.boardOf(board, x.id));
};
/** A board without its surroundings, as onMain() takes it. */
export const offMain = ({ context, ...graph }) => graph;
