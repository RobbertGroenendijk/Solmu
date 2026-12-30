// Boxes on a board: group boxes, that hold nodes and move them along, and comment boxes. They only organise what you see.
// They are apart from the nodes, so they have no wires, and nothing else in the app has to know about them.
//
// graph.boxes = [{ id, kind, title, text, color, opacity, line, size, align, x, y, w, h, nodes }], or nothing without any
//   kind    'group' or 'note'
//   text    of a comment box. A group box only has a title, above its outline
//   opacity of the background, from 0 (none) to 100 (solid)
//   line    the thickness of the outline, and size that of the letters, in pixels
//   align   where the title of a group box goes: 'left', 'center' or 'right'
//   nodes   the ids of the nodes in a group box. A node is in one of them at most
//   w, h    of a group box, at least, with its title. It always reaches around its nodes, and with auto layout it is just as large as they need
import { newId } from './graph.js';
import { GRID } from './layout.js';

/** All about as light: readable with white text on them, and as an outline on the board. */
export const BOX_COLORS = [['Grey', '#747474'], ['Red', '#c84a41'], ['Orange', '#b55c20'], ['Yellow', '#917015'], ['Green', '#388345'], ['Teal', '#208278'], ['Blue', '#3176c5'], ['Violet', '#8563bf'], ['Pink', '#bb4b92']];
/** What a new box looks like, and one that doesn't say. */
const LOOK = { group: { opacity: 0, line: 2, size: 18, align: 'left' }, note: { opacity: 100, line: 2, size: 18, align: 'left' } };
/** The least and most that each can be. */
export const RANGE = { opacity: [0, 100], line: [0, 16], size: [10, 96] };
export const ALIGNS = ['left', 'center', 'right'];
const MIN = { group: [200, 100], note: [140, 60] };
export const smallest = (kind) => ({ w: MIN[kind][0], h: MIN[kind][1] });

export const boxesOf = (graph) => graph.boxes || [];
export const withBoxes = (graph, boxes) => { const { boxes: old, ...rest } = graph; return boxes.length ? { ...rest, boxes } : rest; };
export const makeBox = (kind, x, y, nodes = []) => ({
  id: newId(), kind, title: '', text: '', color: BOX_COLORS[kind === 'group' ? 6 : 3][1], ...LOOK[kind], x, y,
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

/** The room between the edge of a group box and its nodes, on the grid. `head` is the height of its title, which is above the outline. */
export function roomIn(head = 40, step = 0) {
  const up = (v) => (step ? Math.ceil(v / step) * step : v);
  const side = up(GRID);
  return { side, top: up(head + side) };
}

/**
 * Where a box is and how large. `cards` are the nodes in it, as { x, y, w, h }.
 * With `isFit` a group box is just as large as they need.
 */
export function rectOf(box, cards, { head, step, isFit } = {}) {
  const own = { x: box.x, y: box.y, w: box.w, h: box.h };
  if (box.kind !== 'group' || !cards.length) return { ...own, w: own.w || 360, h: Math.max(own.h || 260, box.kind === 'group' && head ? head + 40 : 0) };
  const { side, top } = roomIn(head, step);
  const all = [{ x: Math.min(...cards.map((c) => c.x)) - side, y: Math.min(...cards.map((c) => c.y)) - top }, { x: Math.max(...cards.map((c) => c.x + c.w)) + side, y: Math.max(...cards.map((c) => c.y + c.h)) + side }];
  if (!isFit && box.w) all.push(own, { x: own.x + own.w, y: own.y + own.h });
  const [x, y] = ['x', 'y'].map((axis) => Math.min(...all.map((p) => p[axis])));
  return { x, y, w: Math.max(...all.map((p) => p.x)) - x, h: Math.max(...all.map((p) => p.y)) - y };
}
export const isInside = (rect, { x, y }) => x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;

const BOARD = 0x2c; // The grey of the board.
/** Black or white, whichever reads best on a colour that lets the board through as far as its opacity says. */
export function inkOn(color, opacity = 100) {
  const [r, g, b] = [1, 3, 5].map((i) => (BOARD + ((parseInt(color.slice(i, i + 2), 16) - BOARD) * opacity) / 100) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.19 ? '#1b1b1b' : '#ffffff';
}

const LIMIT = 1e5;
const number = (v) => (Number.isFinite(Number(v)) ? Math.max(-LIMIT, Math.min(LIMIT, Math.round(Number(v)))) : 0);
/** How a box looks. Boxes used to be either filled or not. */
function readLook(b) {
  const usual = { ...LOOK[b.kind], ...(b.kind === 'note' && b.isFilled === false ? { opacity: 0 } : {}) };
  const within = (key) => { const [min, max] = RANGE[key]; return typeof b[key] === 'number' && b[key] >= min && b[key] <= max ? Math.round(b[key]) : usual[key]; };
  return { opacity: within('opacity'), line: within('line'), size: within('size'), align: ALIGNS.includes(b.align) ? b.align : usual.align };
}
const text = (v) => (typeof v === 'string' ? v : '');
/** Boxes from storage or a file, on a board with these nodes. `ownId` gives an id that nothing else on the board has. */
export function readBoxes(raw, nodes, ownId) {
  const free = new Set(nodes.map((n) => n.id));
  return (Array.isArray(raw) ? raw : []).filter((b) => b && ['group', 'note'].includes(b.kind)).map((b) => ({
    id: ownId(b.id), kind: b.kind, title: text(b.title), text: b.kind === 'note' ? text(b.text) : '',
    color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : BOX_COLORS[0][1], ...readLook(b),
    x: number(b.x), y: number(b.y), w: Math.max(0, number(b.w)), h: Math.max(0, number(b.h)),
    nodes: b.kind === 'group' && Array.isArray(b.nodes) ? b.nodes.filter((id) => free.delete(id)) : [],
  }));
}
