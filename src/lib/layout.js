// Where cards go: the grid, and auto layout.
import { boxesOf, roomIn } from './boxes.js';
import { goThrough, splitKey } from './graph.js';

export const GRID = 20;
export const toGrid = (v, step = GRID) => Math.round(v / step) * step || 0;

// The room auto layout leaves between cards: down and across.
const SPACE = { compact: [24, 64], normal: [44, 96], wide: [80, 160] };

export const alignOf = (graph) => graph.align || (graph.context ? alignOf(graph.context.outer) : 'center');

export const snapAll = (graph, step = GRID) => {
  const snap = (item) => ({ ...item, x: toGrid(item.x, step), y: toGrid(item.y, step) });
  return { ...graph, nodes: graph.nodes.map(snap), ...(graph.boxes ? { boxes: graph.boxes.map(snap) } : {}) };
};

/**
 * Places nodes in columns from left to right. Work that comes after other work goes in a later column,
 * and work that can happen at the same time shares a column, one above the other.
 * align says which side of the columns lines up.
 * sizes = { id: { w, h } }
 * step  = the size of the grid to keep cards on, or 0
 * heads = the height of the title of each group box, by its id
 *
 * What is in a group box is placed by itself first. The box then goes among the others as if it were one card, so nothing
 * else ends up inside it.
 */
export function arrange(graph, sizes = {}, step = 0, space = 'normal', heads = {}) {
  const groups = boxesOf(graph).map((box) => ({ box, nodes: graph.nodes.filter((n) => box.nodes.includes(n.id)) })).filter((g) => g.nodes.length);
  if (!groups.length) return columns(graph, sizes, step, space);
  const home = new Map();
  const large = { ...sizes };
  const cards = groups.map(({ box, nodes }) => {
    const id = `box ${box.id}`;
    const ids = new Set(nodes.map((n) => n.id));
    ids.forEach((n) => home.set(n, id));
    const placed = columns({ ...graph, nodes, wires: graph.wires.filter((w) => ids.has(splitKey(w.from).card) && ids.has(splitKey(w.to).card)) }, sizes, step, space).nodes;
    const [left, top] = ['x', 'y'].map((side) => Math.min(...placed.map((n) => n[side])));
    const room = roomIn(heads[box.id], step);
    const size = (n) => ({ w: 264, h: 160, ...sizes[n.id] });
    large[id] = { w: Math.max(...placed.map((n) => n.x - left + size(n).w)) + 2 * room.side, h: Math.max(...placed.map((n) => n.y - top + size(n).h)) + room.top + room.side };
    const kind = nodes.find((n) => ['start', 'done'].includes(n.kind))?.kind || 'box';
    return { id, kind, x: 0, y: nodes.reduce((sum, n) => sum + n.y, 0) / nodes.length, placed: placed.map((n) => ({ ...n, x: n.x - left + room.side, y: n.y - top + room.top })) };
  });
  const end = (key) => home.get(splitKey(key).card) || key;
  const around = columns({ ...graph, nodes: [...graph.nodes.filter((n) => !home.has(n.id)), ...cards], wires: graph.wires.map((w) => ({ ...w, from: end(w.from), to: end(w.to) })) }, large, step, space);
  const spots = new Map(around.nodes.flatMap((n) => (n.placed ? n.placed.map((o) => [o.id, { x: n.x + o.x, y: n.y + o.y }]) : [[n.id, { x: n.x, y: n.y }]])));
  return { ...graph, nodes: graph.nodes.map((n) => ({ ...n, ...spots.get(n.id) })) };
}

function columns(graph, sizes, step, space) {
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
  const visit = function* visit(id) {
    if (depth.has(id) || visiting.has(id)) return; // Two nodes can feed each other through their tasks.
    visiting.add(id);
    const node = byId.get(id);
    let d = node.kind === 'start' || node.kind === 'merge' ? 0 : 1;
    for (const p of before.get(id)) { yield visit(p); d = Math.max(d, (depth.get(p) ?? 0) + 1); }
    visiting.delete(id);
    depth.set(id, d);
  };
  graph.nodes.forEach((n) => goThrough(visit(n.id)));
  // A merge node stands right before the first work that needs it.
  for (const { id } of graph.nodes.filter((n) => n.kind === 'merge')) {
    const next = graph.nodes.filter((n) => before.get(n.id).has(id) && n.kind !== 'done').map((n) => depth.get(n.id));
    depth.set(id, next.length ? Math.max(0, Math.min(...next) - 1) : 0);
  }
  const last = Math.max(1, ...graph.nodes.filter((n) => !['done', 'notify'].includes(n.kind)).map((n) => depth.get(n.id) + 1));
  graph.nodes.filter((n) => n.kind === 'done').forEach((n) => depth.set(n.id, last));

  const inColumn = new Map();
  graph.nodes.forEach((n) => { const d = depth.get(n.id); if (inColumn.has(d)) inColumn.get(d).push(n); else inColumn.set(d, [n]); });
  const placed = new Map();
  let x = 0;
  for (let d = 0; d <= last; d += 1) {
    const middle = (n) => {
      const ys = [...before.get(n.id)].filter((p) => placed.has(p)).map((p) => placed.get(p).mid);
      return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : n.y;
    };
    const column = (inColumn.get(d) || [])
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
