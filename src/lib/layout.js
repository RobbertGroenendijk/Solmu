// Where cards go: the grid, and auto layout.
import { splitKey } from './graph.js';

export const GRID = 20;
export const toGrid = (v, step = GRID) => Math.round(v / step) * step || 0;

// The room auto layout leaves between cards: down and across.
const SPACE = { compact: [24, 64], normal: [44, 96], wide: [80, 160] };

export const alignOf = (graph) => graph.align || (graph.context ? alignOf(graph.context.outer) : 'center');

export const snapAll = (graph, step = GRID) => ({ ...graph, nodes: graph.nodes.map((n) => ({ ...n, x: toGrid(n.x, step), y: toGrid(n.y, step) })) });

/**
 * Places nodes in columns from left to right. Work that comes after other work goes in a later column,
 * and work that can happen at the same time shares a column, one above the other.
 * align says which side of the columns lines up.
 * sizes = { id: { w, h } }
 * step  = the size of the grid to keep cards on, or 0
 */
export function arrange(graph, sizes = {}, step = 0, space = 'normal') {
  const [GAP, BETWEEN] = SPACE[space];
  const align = alignOf(graph);
  // Cards differ in height, so lining up their bottoms and being on the grid don't go together.
  const onGrid = step && align !== 'bottom';
  const width = (n) => sizes[n.id]?.w || 264;
  const height = (n) => sizes[n.id]?.h || 160;
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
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
    const node = byId.get(id);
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
      y = onGrid ? toGrid(y, step) : Math.round(y);
      placed.set(n.id, { x, y, mid: y + height(n) / 2 });
      y += height(n) + GAP;
    }
    if (column.length) x += Math.max(...column.map(({ n }) => width(n))) + BETWEEN;
    if (onGrid) x = Math.ceil(x / step) * step;
  }
  return { ...graph, nodes: graph.nodes.map((n) => ({ ...n, x: placed.get(n.id).x, y: placed.get(n.id).y })) };
}
