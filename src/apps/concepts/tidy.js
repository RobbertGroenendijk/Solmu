// Puts the nodes of a board in order. What is wired goes in columns from left to right, as in the task graph. What has no wire goes
// below that in rows, so that a board with loose pictures doesn't become one long column. What is in a group box stays together.
import { roomIn } from '../../lib/boxes.js';
import { arrange, toGrid } from '../../lib/layout.js';
import { cornerOf, isBox, isEnd, isNode, widthOf } from './cards.js';
import { moved } from './items.js';

const GAPS = { compact: 32, normal: 56, wide: 96 };

/** Places cards ({ id, kind, x, y, w, h }) with their corner at 0: { spots, w, h }. wires are [from, to]. */
function place(cards, wires, step, space) {
  const ids = new Set(cards.map((c) => c.id));
  const own = wires.filter(([a, b]) => a !== b && ids.has(a) && ids.has(b));
  const isWired = new Set(own.flat());
  const gap = step ? Math.ceil(GAPS[space] / step) * step : GAPS[space];
  const up = (v) => (step ? Math.ceil(v / step) * step : Math.ceil(v));
  const spots = new Map();
  const size = (list) => ({ w: Math.max(0, ...list.map((c) => spots.get(c.id).x + c.w)), h: Math.max(0, ...list.map((c) => spots.get(c.id).y + c.h)) });
  const wired = cards.filter((c) => isWired.has(c.id));
  if (wired.length) {
    const { nodes } = arrange({ nodes: wired, wires: own.map(([from, to]) => ({ from, to })), align: 'center' }, Object.fromEntries(wired.map((c) => [c.id, c])), step, space);
    const [l, t] = ['x', 'y'].map((side) => Math.min(...nodes.map((n) => n[side])));
    nodes.forEach((n) => spots.set(n.id, { x: n.x - l, y: n.y - t }));
  }
  // In the order that they are in now: by row, and from left to right.
  const tall = 200;
  const loose = cards.filter((c) => !isWired.has(c.id)).sort((a, b) => (Math.abs(a.y - b.y) < tall ? a.x - b.x || a.y - b.y : a.y - b.y));
  const { w, h } = size(wired);
  const widest = Math.max(w, 1.6 * Math.sqrt(loose.reduce((sum, c) => sum + (c.w + gap) * (c.h + gap), 0)), ...loose.map((c) => c.w));
  let [x, y, high] = [0, wired.length ? up(h + gap) : 0, 0];
  for (const c of loose) {
    if (x && x + c.w > widest) { x = 0; y = up(y + high + gap); high = 0; }
    spots.set(c.id, { x, y });
    x = up(x + c.w + gap);
    high = Math.max(high, c.h);
  }
  return { spots, ...size(cards) };
}

/**
 * The items of a board in order. sizes has how large each node is drawn, { id: { w, h } }, and heads how high the title of each group box
 * is. wires are [from, to], with the ids of nodes. The start and done nodes go beside the others by themselves again.
 */
export function inOrder(items, { sizes = {}, heads = {}, wires = [], step = 0, space = 'normal' } = {}) {
  const cardOf = (i) => ({ id: i.id, kind: i.kind, ...cornerOf(i), w: widthOf(i), h: i.h + 44, ...(isBox(i) ? { w: i.w, h: i.h } : {}), ...sizes[i.id] });
  const known = new Map(items.filter((i) => (isNode(i) && !isEnd(i)) || isBox(i)).map((i) => [i.id, cardOf(i)]));
  if (!known.size) return items;
  const home = new Map();
  const inside = new Map();
  const cards = new Map(known);
  for (const box of items.filter((i) => i.kind === 'group')) {
    const own = box.nodes.filter((id) => cards.has(id)).map((id) => known.get(id));
    if (!own.length) continue;
    const made = place(own, wires, step, space);
    const room = roomIn(heads[box.id], step);
    own.forEach((c) => { home.set(c.id, box.id); cards.delete(c.id); });
    inside.set(box.id, { ...made, room });
    cards.set(box.id, { ...known.get(box.id), kind: 'box', w: made.w + 2 * room.side, h: made.h + room.top + room.side });
  }
  const at = (id) => home.get(id) || id;
  const all = [...cards.values()];
  const { spots } = place(all, wires.map(([a, b]) => [at(a), at(b)]), step, space);
  const [l, t] = ['x', 'y'].map((side) => { const v = Math.min(...[...known.values()].map((c) => c[side])); return step ? toGrid(v, step) : Math.round(v); });
  const goal = new Map();
  for (const { id } of all) {
    const spot = { x: spots.get(id).x + l, y: spots.get(id).y + t };
    goal.set(id, spot);
    const own = inside.get(id);
    own?.spots.forEach((s, n) => goal.set(n, { x: spot.x + own.room.side + s.x, y: spot.y + own.room.top + s.y }));
  }
  const put = items.filter((i) => !isEnd(i)).map((i) => (isBox(i) && goal.has(i.id) ? { ...i, ...goal.get(i.id), ...(inside.has(i.id) ? { w: cards.get(i.id).w, h: cards.get(i.id).h } : {}) } : i));
  return [...goal].reduce((list, [id, spot]) => { const c = known.get(id); return isBox(c) ? list : moved(list, new Set([id]), spot.x - c.x, spot.y - c.y); }, put);
}
