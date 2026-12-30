// Boxes on a board: group boxes, that hold nodes and move them along, and comment boxes. They only organise what you see.
// They are apart from the nodes, so they have no wires, and nothing else in the app has to know about them.
//
// graph.boxes = [{ id, kind, title, text, color, isFilled, x, y, w, h, nodes }], or nothing without any
//   kind    'group' or 'note'
//   nodes   the ids of the nodes in a group box. A node is in one of them at most
//   w, h    of a group box, at least. It always reaches around its nodes, and with auto layout it is just as large as they need
import { newId } from './graph.js';
import { GRID } from './layout.js';

/** All about as light: readable with white text on them, and as an outline on the board. */
export const BOX_COLORS = [['Grey', '#747474'], ['Red', '#c84a41'], ['Orange', '#b55c20'], ['Yellow', '#917015'], ['Green', '#388345'], ['Teal', '#208278'], ['Blue', '#3176c5'], ['Violet', '#8563bf'], ['Pink', '#bb4b92']];
const MIN = { group: [200, 100], note: [140, 60] };
export const smallest = (kind) => ({ w: MIN[kind][0], h: MIN[kind][1] });

export const boxesOf = (graph) => graph.boxes || [];
export const withBoxes = (graph, boxes) => { const { boxes: old, ...rest } = graph; return boxes.length ? { ...rest, boxes } : rest; };
export const makeBox = (kind, x, y, nodes = []) => ({
  id: newId(), kind, title: '', text: '', color: BOX_COLORS[kind === 'group' ? 6 : 3][1], isFilled: kind === 'note', x, y,
  ...(nodes.length ? { w: 0, h: 0 } : kind === 'group' ? { w: 360, h: 260 } : { w: 260, h: 120 }), nodes,
});
export const boxOf = (graph, id) => boxesOf(graph).find((b) => b.id === id);
/** The group box that a node is in. */
export const groupOf = (graph, node) => boxesOf(graph).find((b) => b.nodes.includes(node));
/** The nodes in a group box that are still there. */
export const nodesIn = (graph, box) => { const ids = new Set(box.nodes); return graph.nodes.filter((n) => ids.has(n.id)); };

export const updateBox = (graph, id, patch) => withBoxes(graph, boxesOf(graph).map((b) => (b.id === id ? { ...b, ...patch } : b)));
/** Adds a box. Nodes that go in it leave the one they were in. */
export const addBox = (graph, box) => withBoxes(graph, [...boxesOf(graph).map((b) => without(b, box.nodes)), box]);
export const removeBox = (graph, id) => withBoxes(graph, boxesOf(graph).filter((b) => b.id !== id));
const without = (box, ids) => (box.nodes.some((n) => ids.includes(n)) ? { ...box, nodes: box.nodes.filter((n) => !ids.includes(n)) } : box);
/** Puts nodes in a group box, or in none. */
export const putIn = (graph, ids, boxId) => withBoxes(graph, boxesOf(graph).map((b) => (b.id !== boxId ? without(b, ids) : { ...b, nodes: [...new Set([...b.nodes, ...ids])] })));

/** The room between the edge of a group box and its nodes, on the grid. `head` is the height of its title and text. */
export function roomIn(head = 40, step = 0) {
  const up = (v) => (step ? Math.ceil(v / step) * step : v);
  return { side: up(GRID), top: up(head + 12) };
}

/**
 * Where a box is and how large. `cards` are the nodes in it, as { x, y, w, h }.
 * With `isFit` a group box is just as large as they need.
 */
export function rectOf(box, cards, { head, step, isFit } = {}) {
  const own = { x: box.x, y: box.y, w: box.w, h: box.h };
  if (box.kind !== 'group' || !cards.length) return { ...own, w: own.w || 360, h: own.h || 260 };
  const { side, top } = roomIn(head, step);
  const all = [{ x: Math.min(...cards.map((c) => c.x)) - side, y: Math.min(...cards.map((c) => c.y)) - top }, { x: Math.max(...cards.map((c) => c.x + c.w)) + side, y: Math.max(...cards.map((c) => c.y + c.h)) + side }];
  if (!isFit && box.w) all.push(own, { x: own.x + own.w, y: own.y + own.h });
  const [x, y] = ['x', 'y'].map((axis) => Math.min(...all.map((p) => p[axis])));
  return { x, y, w: Math.max(...all.map((p) => p.x)) - x, h: Math.max(...all.map((p) => p.y)) - y };
}
export const isInside = (rect, { x, y }) => x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;

/** Black or white, whichever reads best on a colour. */
export function inkOn(color) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.19 ? '#1b1b1b' : '#ffffff';
}

const LIMIT = 1e5;
const number = (v) => (Number.isFinite(Number(v)) ? Math.max(-LIMIT, Math.min(LIMIT, Math.round(Number(v)))) : 0);
const text = (v) => (typeof v === 'string' ? v : '');
/** Boxes from storage or a file, on a board with these nodes. `ownId` gives an id that nothing else on the board has. */
export function readBoxes(raw, nodes, ownId) {
  const free = new Set(nodes.map((n) => n.id));
  return (Array.isArray(raw) ? raw : []).filter((b) => b && ['group', 'note'].includes(b.kind)).map((b) => ({
    id: ownId(b.id), kind: b.kind, title: text(b.title), text: text(b.text),
    color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : BOX_COLORS[0][1], isFilled: b.isFilled === true,
    x: number(b.x), y: number(b.y), w: Math.max(0, number(b.w)), h: Math.max(0, number(b.h)),
    nodes: b.kind === 'group' && Array.isArray(b.nodes) ? b.nodes.filter((id) => free.delete(id)) : [],
  }));
}
