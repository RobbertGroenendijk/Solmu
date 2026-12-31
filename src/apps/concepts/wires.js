// The pins of nodes, and the wires between them. Every node has four pins, and every marked part of a picture has one of its own at
// the right of its row. A wire remembers the pin that it was pulled from or dropped on. Dropped on a node as a whole, it takes the
// pins that are nearest to each other.
//
// sizes, by the id of a node: { w, h, head, rows }: how large it turned out to be, the middle of its title, and of the row of each part.
import { cornerOf, isNode } from './cards.js';

export const SIDES = ['top', 'right', 'bottom', 'left'];
const DIRS = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
export const GREY = '#9c9c9c';
export const WIDTH = 2.6;
const round = (v) => Math.round(v * 10) / 10;

/** Every pin of a node, or the one of a part: [{ id, side, x, y, dir }]. */
export function pinsOf(item, known, sizes) {
  const node = item.kind === 'part' ? known.get(item.on) : item;
  const size = node && sizes[node.id];
  if (!size) return [];
  const { x, y } = cornerOf(node);
  if (item.kind === 'part') return size.rows[item.id] === undefined ? [] : [{ id: item.id, x: x + size.w, y: y + size.rows[item.id], dir: DIRS.right }];
  if (!isNode(item)) return [];
  const spots = { top: [x + size.w / 2, y], right: [x + size.w, y + size.head], bottom: [x + size.w / 2, y + size.h], left: [x, y + size.head] };
  return SIDES.map((side) => ({ id: item.id, side, x: spots[side][0], y: spots[side][1], dir: DIRS[side] }));
}

/** The line of a wire, as the text of an SVG path. It leaves both ends straight. An end without a direction is still being pulled. */
export function curveOf(a, b) {
  const pull = Math.max(Math.hypot(b.x - a.x, b.y - a.y) * 0.4, 1);
  const [dx, dy] = b.dir || [-a.dir[0], -a.dir[1]];
  return `M${round(a.x)} ${round(a.y)}C${round(a.x + a.dir[0] * pull)} ${round(a.y + a.dir[1] * pull)} ${round(b.x + dx * pull)} ${round(b.y + dy * pull)} ${round(b.x)} ${round(b.y)}`;
}
/** Two pins that are far apart, or that look away from each other, cost more. */
function costOf(a, b) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const far = Math.hypot(dx, dy);
  const away = (a.dir[0] * dx + a.dir[1] * dy < 0) + (b.dir[0] * dx + b.dir[1] * dy > 0);
  return far * (1 + away);
}

/** How a wire looks: its own colour, or that of the part it is from. */
export const lookOf = (wire, known) => ({ color: wire.color || (known.get(wire.from)?.kind === 'part' && known.get(wire.from).color) || (known.get(wire.to)?.kind === 'part' && known.get(wire.to).color) || GREY, width: wire.width || WIDTH });

/** Every wire that can be drawn: [{ id, d, a, b, color, width }]. */
export function wiresOf(items, sizes) {
  const known = new Map(items.map((i) => [i.id, i]));
  const ends = (id, side) => { const item = known.get(id); const pins = item ? pinsOf(item, known, sizes) : []; return side ? pins.filter((p) => p.side === side) : pins; };
  return items.filter((i) => i.kind === 'wire').map((wire) => {
    let best = null;
    for (const a of ends(wire.from, wire.fromSide)) for (const b of ends(wire.to, wire.toSide)) { const cost = costOf(a, b); if (!best || cost < best.cost) best = { a, b, cost }; }
    return best ? { id: wire.id, d: curveOf(best.a, best.b), a: best.a, b: best.b, ...lookOf(wire, known) } : null;
  }).filter(Boolean);
}

/** Why these two can't be connected, or null. */
export function wireProblem(items, from, to) {
  const [a, b] = [from, to].map((id) => items.find((i) => i.id === id));
  if (!a || !b) return 'There is nothing to connect.';
  if ((a.on || a.id) === (b.on || b.id)) return 'That is the same node. Connect it to another one.';
  if (items.some((i) => i.kind === 'wire' && ((i.from === from && i.to === to) || (i.from === to && i.to === from)))) return 'These are connected already.';
  return null;
}
