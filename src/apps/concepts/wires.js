// The pins of nodes, and the wires between them. Every node has a pin at the left and one at the right, and every marked part of a picture has one of its own at
// the right of its row. Merge and split nodes have those too, for what they list, and a combine node has one at the left for every wire
// that comes in, and a free one. A wire remembers the pin that it was pulled from or dropped on. Dropped on a node as a whole, it takes the
// pins that are nearest to each other.
//
// sizes, by the id of a node: { w, h, head, rows }: how large it turned out to be, the middle of its title, and of its rows.
// Those go by the id of the part or of what is listed, by 'pic ID' for a pin of a collage or collage split node, or by 'in ID' for the pin of a wire ('in ' for the free one). 'more' is the button
// for rows that are folded away.
import { cornerOf, isNode } from './cards.js';
import { everyOf } from './nest.js';

export const SIDES = ['left', 'right'];
const DIRS = { left: [-1, 0], right: [1, 0] };
export const GREY = '#9c9c9c';
const STANDS = { done: '#62b86f', cut: '#ab6ee8' }; // As in the task graph: what comes from done or cut work.
const LOOSE = '#626262';
export const WIDTH = 2.6;
const round = (v) => Math.round(v * 10) / 10;

/** A pin as in the page: { id, side }, { id, pin } for one in the list of a merge or split node, or { id, pin, isIn } on a combine node. */
export function readPin(text) {
  const [at, side, wire] = text.split('|');
  if (side === 'in') return { id: at, isIn: true, pin: wire || '' };
  const i = at.indexOf('/');
  return i < 0 ? { id: at, side: side || undefined } : { id: at.slice(0, i), pin: at.slice(i + 1) };
}
export const isSamePin = (a, b) => a.id === b.id && a.side === b.side && a.pin === b.pin && Boolean(a.isIn) === Boolean(b.isIn);

/** Every pin of a node, or the one of a part: [{ id, side, pin, isIn, x, y, dir }]. */
export function pinsOf(item, known, sizes) {
  const node = item.kind === 'part' ? known.get(item.on) : item;
  const size = node && sizes[node.id];
  if (!size) return [];
  const { x, y } = cornerOf(node);
  if (item.kind === 'part') return size.rows[item.id] === undefined ? [] : [{ id: item.id, x: x + size.w, y: y + size.rows[item.id], dir: DIRS.right }];
  if (!isNode(item)) return [];
  const spots = { left: [x, y + size.head], right: [x + size.w, y + size.head] };
  const all = SIDES.map((side) => ({ id: item.id, side, x: spots[side][0], y: spots[side][1], dir: DIRS[side] }));
  if (!['merge', 'split', 'combine', 'spread', 'collage'].includes(item.kind)) return all;
  const rows = Object.entries(size.rows).filter(([key]) => key !== 'more' && !(['spread', 'collage'].includes(item.kind) && !key.startsWith('pic '))).map(([key, at]) => [key.replace(/^pic /, ''), at]).map(([key, at]) => (key.startsWith('in ')
    ? { id: item.id, isIn: true, pin: key.slice(3), x, y: y + at, dir: DIRS.left } : { id: item.id, pin: key, x: x + size.w, y: y + at, dir: DIRS.right }));
  return [...all, ...rows];
}

/** The line of a wire, as the text of an SVG path. It leaves both ends straight. An end without a direction is still being pulled. */
export function curveOf(a, b) {
  const [p, q] = bendsOf(a, b);
  return `M${round(a.x)} ${round(a.y)}C${round(p.x)} ${round(p.y)} ${round(q.x)} ${round(q.y)} ${round(b.x)} ${round(b.y)}`;
}
function bendsOf(a, b) {
  const pull = Math.max(Math.hypot(b.x - a.x, b.y - a.y) * 0.4, 1);
  const [dx, dy] = b.dir || [-a.dir[0], -a.dir[1]];
  return [{ x: a.x + a.dir[0] * pull, y: a.y + a.dir[1] * pull }, { x: b.x + dx * pull, y: b.y + dy * pull }];
}
/** An arrow halfway the line, that points at what comes after. Nodes can be wired at either side, so the pins alone don't tell. */
function arrowOf(a, b, width) {
  if (Math.hypot(b.x - a.x, b.y - a.y) < 44) return '';
  const [p, q] = bendsOf(a, b);
  const [x, y] = [(a.x + 3 * p.x + 3 * q.x + b.x) / 8, (a.y + 3 * p.y + 3 * q.y + b.y) / 8];
  let [dx, dy] = [b.x + q.x - p.x - a.x, b.y + q.y - p.y - a.y];
  const long = Math.hypot(dx, dy) || 1;
  [dx, dy] = [dx / long, dy / long];
  const size = 7 + width * 2;
  const at = (along, side) => `${round(x + dx * along - dy * side)} ${round(y + dy * along + dx * side)}`;
  return `M${at(size / 2, 0)}L${at(-size / 2, size * 0.48)}L${at(-size / 2, -size * 0.48)}Z`;
}
/** Two pins that are far apart, or that look away from each other, cost more. */
function costOf(a, b) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const far = Math.hypot(dx, dy);
  const away = (a.dir[0] * dx + a.dir[1] * dy < 0) + (b.dir[0] * dx + b.dir[1] * dy > 0);
  return far * (1 + away);
}

/** How a wire looks: its own colour, or that of the part it is from, or else how that node stands. */
export const lookOf = (wire, known, flag) => ({ color: wire.color || (known.get(wire.from)?.kind === 'part' && known.get(wire.from).color) || (wire.fromPin && known.get(wire.fromPin)?.kind === 'part' && known.get(wire.fromPin).color) || (known.get(wire.to)?.kind === 'part' && known.get(wire.to).color) || STANDS[flag] || GREY, width: wire.width || WIDTH });

/**
 * Every wire that can be drawn: [{ id, d, arrow, a, b, color, width }]. flags has how each node and part stands, and each pin of a merge or split node by 'node/pin', and loose are the lines to the
 * ends for nodes that nothing is wired to.
 */
export function wiresOf(items, sizes, { flags = new Map(), loose = [] } = {}) {
  const known = new Map([...everyOf(items).filter((i) => i.kind === 'part'), ...items].map((i) => [i.id, i])); // A wire from an item in a collage has its colour.
  /** The pins that an end of a wire can be on. A row that is folded away meets the button for it. */
  const ends = (id, side, row) => {
    const item = known.get(id);
    const pins = item ? pinsOf(item, known, sizes) : [];
    if (row === undefined) return pins.filter((p) => p.pin === undefined && (!side || p.side === side));
    const isIn = row.startsWith('in ');
    const own = pins.filter((p) => p.pin !== undefined && (p.isIn ? `in ${p.pin}` : p.pin) === row);
    const edge = pins.filter((p) => p.side === (isIn ? 'left' : 'right'));
    return own.length ? own : edge.map((p) => ({ ...p, y: cornerOf(item).y + (sizes[id].rows.more ?? sizes[id].head) }));
  };
  const between = (wire) => {
    let best = null;
    for (const a of ends(wire.from, wire.fromSide, wire.fromPin)) for (const b of ends(wire.to, wire.toSide, wire.kind && known.get(wire.to)?.kind === 'combine' ? `in ${wire.id}` : undefined)) { const cost = costOf(a, b); if (!best || cost < best.cost) best = { a, b, cost }; }
    return best;
  };
  const drawn = loose.map((line) => { const best = between(line); return best && { id: line.id, isLoose: true, d: curveOf(best.a, best.b), arrow: '', a: best.a, b: best.b, color: LOOSE, width: 2 }; });
  for (const wire of items) {
    if (wire.kind !== 'wire') continue;
    const best = between(wire);
    const look = lookOf(wire, known, flags.get(wire.fromPin ? `${wire.from}/${wire.fromPin}` : wire.from));
    if (best) drawn.push({ id: wire.id, d: curveOf(best.a, best.b), arrow: arrowOf(best.a, best.b, look.width), a: best.a, b: best.b, ...look });
  }
  return drawn.filter(Boolean);
}
