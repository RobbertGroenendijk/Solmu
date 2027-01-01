// What is in a concept graph, and what can be done with it. As with task graphs, nothing is changed in place: every edit gives a new
// list.
//
// item = { id, kind, x, y, w, h, ... }, in the order in which they lie on each other, the last one on top
//   kind 'image'   an image node: src (the id of the picture in store.js), name and about (its title and description)
//                  On the board of a collage also n, its number there
//   kind 'collage' a collage node: name, about, inside (the items on its own board, see nest.js), how the pictures of those are arranged
//                  as in collage.js, and order (the ids of the image nodes, those that were moved). w is how wide they are together, and h follows
//   kind 'part'    an item in the list of an image node: on (the id of its image), name, about, color, and fill (how much of the colour
//                  is in its strokes, in %). It can be only text, so it has no place of its own
//   kind 'gather' and 'spread'  collage combine and collage split nodes, see sets.js: name, w, and for the first how its pictures are
//                  arranged and order, as for a collage
//   kind 'mark'    a stroke on a picture: of (the id of the item that it belongs to), on (the id of its image), width, and points
//                  [x, y, x, y, ...] in the same numbers as the picture. shape is 'ellipse' or 'rect', 'line' for one that is open, or
//                  nothing when it was drawn around something. The last point of all but a line is the first one again. x, y, w and h
//                  are around it
//   kind 'approval' an approval node: name, and approvers, need and approvals as in lib/approval.js. The key of a task is the id here
//   kind 'request' a task request: name, about, departments (ids), and what else is in requests.js. task is the key of the task that fulfils it
//   kind 'merge'   follows others without a wire: sources (the ids of nodes and list items)
//   kind 'combine' and 'split'  turn many wires into one, and one into many
//   kind 'text'    a text node: name, text, color, size, and fill (the colour of the node, or null)
//   kind 'start' and 'done', with that as their id: the ends of the board, once you moved them. See flow.js
//   kind 'wire'    from and to (the ids of nodes or parts, or of the ends; to comes after from), fromPin (the id of the one it is for, when
//                  it starts at a row of a merge or split node, or at something inside a collage), with fromSide and toSide when it is on a pin that was chosen. color and
//                  width are only there when they differ from the usual ones. It has no place of its own, see wires.js
// Nodes and the items in lists have a status like tasks do. Nothing means to do. An image node with a list follows that, so by itself it can only
// be cut. They can also have a department, forApproval and approved, as tasks do.
// From before there were nodes, these can still be there: kind 'stroke', a line that was drawn on a picture or next to it, and texts
// with on, that were written on a picture. A collage had pictures of its own, and its items and their strokes had pic, the one they were for. Items had one stroke in them then, with its points and width. Reading takes those apart.
import { FLAGS } from '../../config.js';
import { readApproval, readApproved } from '../../lib/approval.js';
import { newId } from '../../lib/graph.js';
import { ENDS, ENDS_SIZE, HUB, HUBS, cornerOf, hasList, insideOf, isEnd, isNode, isSet, widthOf } from './cards.js';
import { everyOf, flat, nested } from './nest.js';
import { picturesIn as picturesOf } from './sets.js';
import { readRequest } from './requests.js';
import { SHAPES as OUTLINES, LARGEST_GAP, LAYOUTS, MOST, SIZES, alignsFor, arrange } from './collage.js';

export const COLORS = [['White', '#ffffff'], ['Black', '#1b1b1b'], ['Red', '#ff5247'], ['Orange', '#ff9d2e'], ['Yellow', '#ffe14d'], ['Green', '#4fd16b'], ['Blue', '#4aa8ff'], ['Violet', '#b58cff']];
const FRESH = ['Red', 'Blue', 'Yellow', 'Green', 'Violet', 'Orange'].map((name) => COLORS.find(([n]) => n === name)[1]); // Those that stand out from each other come first.
/** The colour for the next item of a picture: one that it doesn't have yet, or else the one it has the least. In a collage that goes for all of its pictures together. */
export function nextColor(items, image, isInCollage = false) {
  const used = items.filter((i) => i.kind === 'part' && (isInCollage || i.on === image)).map((i) => i.color);
  const times = FRESH.map((color) => used.filter((u) => u === color).length);
  return FRESH[times.indexOf(Math.min(...times))];
}
export const WIDTHS = [['Thin', 2], ['Medium', 4], ['Thick', 9]];
export const SHAPES = [['free', 'Freehand'], ['ellipse', 'Ellipse'], ['rect', 'Rectangle'], ['line', 'Line']];
/** Black or white letters, whichever can be read best on a colour. */
export const lettersOn = (fill) => { const [r, g, b] = [1, 3, 5].map((k) => parseInt(fill.slice(k, k + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? COLORS[1][1] : COLORS[0][1]; };
export const LEAST = 14; // The smallest size of a stroke.

const round = (v) => Math.round(v * 10) / 10;
/** Around points, with half the width of the line. */
export function boundsOf(points, width = 0) {
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 2) { l = Math.min(l, points[i]); r = Math.max(r, points[i]); t = Math.min(t, points[i + 1]); b = Math.max(b, points[i + 1]); }
  const half = width / 2;
  return { x: round(l - half), y: round(t - half), w: round(r - l + width), h: round(b - t + width) };
}

export const makeImage = (src, name, rect) => ({ id: newId(), kind: 'image', src, name, ...rect });
export const makeHub = (kind, spot, sources = []) => ({ id: newId(), kind, ...spot, w: HUB, h: 90, ...(kind === 'approval' ? { approvers: [], need: null } : {}), ...(kind === 'merge' ? { sources } : {}) });
export const makeRequest = (spot, askedBy = '') => ({ id: newId(), kind: 'request', ...spot, w: 300, h: 110, departments: [], ...(askedBy ? { askedBy } : {}) });
export const makeSet = (kind, spot) => ({ id: newId(), kind, ...spot, ...(kind === 'gather' ? { w: 560, h: 200, ...LOOK, order: [] } : { w: 300, h: 200 }) });
/** An item for the list of an image node. */
export const makePart = (image, color) => ({ id: newId(), kind: 'part', on: image.id, color });
/** Image nodes in rows that leave room for their lists, the first one with its corner at a spot. */
export function laidOut(images, { x = 0, y = 0 } = {}, land = Math.round) {
  const columns = Math.ceil(Math.sqrt(images.length));
  return images.map((image, k) => ({ ...image, ...insideOf('image', { x: land(x + (k % columns) * 700), y: land(y + Math.floor(k / columns) * 560) }) }));
}
/** New image nodes on a board, below what is there. */
export function withImages(items, images) {
  const nodes = items.filter((i) => isNode(i) && !isEnd(i));
  const spot = nodes.length ? { x: Math.min(...nodes.map((i) => cornerOf(i).x)), y: Math.max(...nodes.map((i) => i.y + i.h)) + 100 } : {};
  return [...items, ...laidOut(images, spot)];
}
const LOOK = { layout: 'optimal', size: 'height', shape: 'wide', per: 0, gap: 8, align: 'top' };
export const makeCollage = (images, w = 560) => fitted({ id: newId(), kind: 'collage', name: '', x: 0, y: 0, w, h: 0, ...LOOK, order: [], inside: laidOut(images) });
/**
 * A collage after something in it changed: every image has a number, and the height follows the pictures. What is inside takes over its
 * status, unless it was cut.
 */
export function fitted(collage) {
  const seen = new Set();
  const isNew = (i) => i.kind === 'image' && (!i.n || seen.has(i.n) || !seen.add(i.n));
  const news = new Set(collage.inside.filter(isNew));
  let last = Math.max(0, ...seen);
  const { status, ...rest } = collage;
  const isOpen = (i) => ['image', 'collage', 'text'].includes(i.kind) && !i.on;
  const passes = status && status !== 'cut' && collage.inside.some(isOpen);
  let inside = news.size ? collage.inside.map((i) => { if (!news.has(i)) return i; last += 1; return { ...i, n: last }; }) : collage.inside;
  if (passes) inside = settled(inside.map((i) => (isOpen(i) && !i.status ? { ...i, status } : i)));
  const made = { ...(passes ? rest : collage), inside };
  return { ...made, h: arrange({ ...made, pictures: picturesOf([made], made.id) }).h };
}
/** Changes how a collage or collage combine node looks. */
export const looked = (items, id, patch) => items.map((i) => (i.id !== id ? i : i.inside ? fitted({ ...i, ...patch }) : { ...i, ...patch }));
export const makeText = (rect, look) => ({ id: newId(), kind: 'text', text: '', ...rect, ...look });
/** Each end is a pin, see wires.js, or { id } for a node as a whole. */
export const makeWire = (from, to) => ({ id: newId(), kind: 'wire', from: from.id, to: to.id, ...(from.pin ? { fromPin: from.pin } : {}), ...(from.side ? { fromSide: from.side } : {}), ...(to.side ? { toSide: to.side } : {}) });

const onImage = (points, image) => points.map((v, i) => (i % 2 ? Math.min(image.y + image.h, Math.max(image.y, v)) : Math.min(image.x + image.w, Math.max(image.x, v))));
const markWith = (points, part, image, width, shape) => ({ id: newId(), kind: 'mark', of: part.id, ...(shape ? { shape } : {}), points, width: round(width), ...boundsOf(points, width), on: image.id });
/** The same without closing it, such as a line along something. */
export function makeLine(points, part, image, width) {
  const thin = thinned(onImage(points, image), width / 8).map(round);
  const size = boundsOf(thin);
  return Math.max(size.w, size.h) < width ? null : markWith(thin, part, image, width, 'line');
}
/**
 * A stroke around something, from a line that was drawn on an image. It closes by itself: where the ends cross, what sticks out is cut
 * off. Null when it is too small to be meant as one.
 */
export function makeLoop(points, part, image, width) {
  const p = onImage(points, image);
  const n = p.length / 2;
  const size = boundsOf(p);
  if (n < 3 || Math.max(size.w, size.h) < width * 2) return null;
  const far = [0]; // How far along the line each point is.
  for (let i = 1; i < n; i += 1) far.push(far[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]));
  const long = far[n - 1];
  let [first, last, least] = [0, n - 1, Infinity];
  const step = Math.max(1, Math.floor(n / 200));
  for (let i = 0; i < n && far[i] <= long * 0.35; i += step) {
    for (let j = n - 1; j > i && far[j] >= long * 0.65; j -= step) {
      const cost = Math.hypot(p[i * 2] - p[j * 2], p[i * 2 + 1] - p[j * 2 + 1]) + (far[i] + long - far[j]) * 0.15;
      if (cost < least) [first, last, least] = [i, j, cost];
    }
  }
  const thin = thinned(p.slice(first * 2, last * 2 + 2), width / 8).map(round);
  if (thin.length < 6) return null;
  return markWith([...thin, thin[0], thin[1]], part, image, width);
}

/** The outline of a shape in a rectangle, closed. */
export function outlineOf(shape, { x, y, w, h }) {
  const points = shape === 'rect' ? [x, y, x + w, y, x + w, y + h, x, y + h]
    : Array.from({ length: 48 }, (_, i) => [x + w / 2 + (Math.cos((i * Math.PI) / 24) * w) / 2, y + h / 2 + (Math.sin((i * Math.PI) / 24) * h) / 2]).flat();
  return [...points, points[0], points[1]].map(round);
}
/** The rectangle between two corners, as far as it is on an image. With isEven it is as wide as it is high. */
export function rectBetween(a, b, image, isEven = false) {
  let [dx, dy] = [b.x - a.x, b.y - a.y];
  if (isEven) { const d = Math.max(Math.abs(dx), Math.abs(dy)); [dx, dy] = [Math.sign(dx || 1) * d, Math.sign(dy || 1) * d]; }
  const [l, r] = [a.x, a.x + dx].sort((p, q) => p - q).map((v) => Math.min(image.x + image.w, Math.max(image.x, v)));
  const [t, u] = [a.y, a.y + dy].sort((p, q) => p - q).map((v) => Math.min(image.y + image.h, Math.max(image.y, v)));
  return { x: l, y: t, w: r - l, h: u - t };
}
/** A stroke with a shape, or null when it is too small. */
export function makeShape(shape, rect, part, image, width) {
  if (Math.max(rect.w, rect.h) < width * 2 || Math.min(rect.w, rect.h) < width / 2) return null;
  return markWith(outlineOf(shape, rect), part, image, width, shape);
}
/** Gives a stroke another shape, in the same place. */
export const shapedAs = (mark, shape) => { const points = outlineOf(shape, boundsOf(mark.points)); return { ...mark, shape, points, ...boundsOf(points, mark.width) }; };
/** Makes the line of something thicker or thinner. What it covers follows. */
export const withWidth = (item, width) => ({ ...item, width: round(width), ...boundsOf(item.points, width) });

/** Leaves out points that a line hardly bends for. */
export function thinned(points, slack) {
  const n = points.length / 2;
  if (n < 3) return points;
  const keep = new Uint8Array(n);
  keep[0] = 1; keep[n - 1] = 1;
  const todo = [[0, n - 1]];
  while (todo.length) {
    const [a, b] = todo.pop();
    let [far, at] = [slack, -1];
    for (let i = a + 1; i < b; i += 1) {
      const d = distanceTo(points[i * 2], points[i * 2 + 1], points[a * 2], points[a * 2 + 1], points[b * 2], points[b * 2 + 1]);
      if (d > far) { far = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return points.filter((_, i) => keep[i >> 1]);
}
/** From a point to a piece of a line. */
function distanceTo(px, py, ax, ay, bx, by) {
  const [dx, dy] = [bx - ax, by - ay];
  const long = dx * dx + dy * dy;
  const t = long ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / long)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
/** The line through points, as the text of an SVG path. It bends halfway between them, so it looks drawn. */
export function lineOf(points, dx = 0, dy = 0) {
  const at = (i) => [round(points[i * 2] - dx), round(points[i * 2 + 1] - dy)];
  const n = points.length / 2;
  if (!n) return '';
  if (n === 1) return `M${at(0)}l0.01 0`;
  let d = `M${at(0)}`;
  for (let i = 1; i < n - 1; i += 1) { const [a, b] = [at(i), at(i + 1)]; d += `Q${a} ${round((a[0] + b[0]) / 2)},${round((a[1] + b[1]) / 2)}`; }
  return `${d}L${at(n - 1)}`;
}

/** The same for a stroke around something, which has no beginning or end. */
export function loopOf(points, dx = 0, dy = 0) {
  const n = points.length / 2 - 1;
  const at = (i) => [points[(i % n) * 2] - dx, points[(i % n) * 2 + 1] - dy];
  const half = (i) => { const [a, b] = [at(i), at(i + 1)]; return `${round((a[0] + b[0]) / 2)},${round((a[1] + b[1]) / 2)}`; };
  return `M${half(0)}${Array.from({ length: n }, (_, i) => `Q${at(i + 1).map(round)} ${half(i + 1)}`).join('')}Z`;
}
const cornersOf = (points, dx = 0, dy = 0) => `M${Array.from({ length: points.length / 2 - 1 }, (_, i) => `${round(points[i * 2] - dx)} ${round(points[i * 2 + 1] - dy)}`).join('L')}Z`;
export const pathOf = (item, dx, dy) => (item.shape === 'rect' ? cornersOf : item.kind === 'mark' && item.shape !== 'line' ? loopOf : lineOf)(item.points, dx, dy);

const isIn = (r, { x, y }) => x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h;
/** The image at a spot, the one on top. */
export const imageAt = (items, spot) => items.findLast((i) => i.kind === 'image' && isIn(i, spot));
const middle = (i) => ({ x: i.x + i.w / 2, y: i.y + i.h / 2 });
const putOn = (item, image) => { const { on, ...rest } = item; return image ? { ...rest, on: image.id } : rest; };

/** These and everything on them. */
export const withMarks = (items, ids) => new Set(items.filter((i) => ids.has(i.id) || ids.has(i.on) || ids.has(i.of)).map((i) => i.id));
/** Without wires and strokes that lost what they belong to, and without what a merge node followed. */
export const withoutLoose = (all) => {
  const there = new Map(all.map((i) => [i.id, i.kind]));
  const insides = new Map(all.filter((i) => i.inside).map((i) => [i.id, new Map(everyOf(i.inside).map((o) => [o.id, o.kind]))]));
  const kindAt = (id) => there.get(id) || [...insides.values()].find((inside) => inside.has(id))?.get(id);
  const isTask = (id) => ['image', 'collage', 'text', 'part', 'request'].includes(kindAt(id));
  const items = all.some((i) => i.sources && !i.sources.every(isTask)) ? all.map((i) => (i.sources ? { ...i, sources: i.sources.filter(isTask) } : i)) : all;
  const sources = new Map(items.filter((i) => i.sources).map((i) => [i.id, i.sources]));
  // Only a merge or split node has pins in its list, or a collage for what is inside, and a split node has no other way out.
  const isPin = (i) => (['split', 'spread'].includes(there.get(i.from)) ? Boolean(i.fromPin) : !i.fromPin || ['image', 'part'].includes(insides.get(i.from)?.get(i.fromPin)) || Boolean(sources.get(i.from)?.includes(i.fromPin)));
  const canWire = (id) => ENDS.includes(id) || ['image', 'collage', 'text', 'part', 'request', 'gather', 'spread', ...HUBS].includes(there.get(id));
  const isLoose = (i) => (i.kind === 'wire' && !(canWire(i.from) && canWire(i.to) && isPin(i))) || (i.kind === 'mark' && there.get(i.of) !== 'part');
  return items.some(isLoose) ? items.filter((i) => !isLoose(i)) : items;
};

const shifted = (i, dx, dy) => (i.kind === 'wire' || i.kind === 'part' ? i : { ...i, x: round(i.x + dx), y: round(i.y + dy), ...(i.points ? { points: i.points.map((v, k) => round(v + (k % 2 ? dy : dx))) } : {}) });
/** How far something can go to stay on an image. */
const within = (from, size, start, long, by) => Math.min(Math.max(by, Math.min(0, start - from)), Math.max(0, start + long - from - size));
/** Moves one of `all`. A stroke that goes without its picture stays on it. */
function moveOne(items, all, i, dx, dy) {
  const image = i.kind === 'mark' && !all.has(i.on) && items.find((o) => o.id === i.on);
  return image ? shifted(i, within(i.x, i.w, image.x, image.w, dx), within(i.y, i.h, image.y, image.h, dy)) : shifted(i, dx, dy);
}
/** Moves items, with what is on them. Something that is moved off its image, or onto another one, belongs there from then on. A text with a card of its own stays one. */
export function moved(items, ids, dx, dy) {
  const all = withMarks(items, ids);
  const next = items.map((i) => (all.has(i.id) ? moveOne(items, all, i, dx, dy) : i));
  return next.map((i) => ((i.kind === 'stroke' || (i.kind === 'text' && i.on)) && ids.has(i.id) && !ids.has(i.on) ? putOn(i, imageAt(next, middle(i))) : i));
}
/** Makes an image larger or smaller with all that is on it, a text wider, or a stroke as large as w and h. */
export function resized(items, id, w, h = null) {
  const item = items.find((i) => i.id === id);
  if (!item || !(w >= 1)) return items;
  if (item.kind === 'collage') return looked(items, id, { w: round(w) });
  if (item.kind === 'text' || isSet(item)) return items.map((i) => (i === item ? { ...i, w: round(w) } : i));
  if (item.kind === 'mark') {
    const image = items.find((i) => i.id === item.on);
    const was = boundsOf(item.points);
    const [nw, nh] = [Math.min(Math.max(1, w - item.width), image.x + image.w - was.x), Math.min(Math.max(1, (h ?? item.h) - item.width), image.y + image.h - was.y)];
    const points = item.points.map((v, k) => round(k % 2 ? was.y + ((v - was.y) * nh) / (was.h || 1) : was.x + ((v - was.x) * nw) / (was.w || 1)));
    return items.map((i) => (i === item ? { ...i, points, ...boundsOf(points, item.width) } : i));
  }
  const f = w / item.w;
  const scale = (v, from) => round(from + (v - from) * f);
  return items.map((i) => {
    if ((i !== item && i.on !== id) || i.kind === 'part') return i;
    const next = { ...i, x: scale(i.x, item.x), y: scale(i.y, item.y), w: round(i.w * f), h: round(i.h * f) };
    if (i.kind === 'text') next.size = round(i.size * f);
    if (i.points) { next.width = Math.max(0.1, round(i.width * f)); next.points = i.points.map((v, k) => scale(v, k % 2 ? item.y : item.x)); }
    return next;
  });
}
export function removed(items, ids) {
  const all = withMarks(items, ids);
  const left = withoutLoose(items.filter((i) => !all.has(i.id)));
  // An image node that loses its last parts keeps the status it got from them, when they agree.
  return left.map((i) => {
    const parts = hasList(i) && !i.status ? items.filter((p) => p.kind === 'part' && p.on === i.id) : [];
    return parts.length && parts[0].status && parts.every((p) => all.has(p.id) && p.status === parts[0].status) ? { ...i, status: parts[0].status } : i;
  });
}
/** The other way around: the first parts of an image node take over its status. */
export const settled = (items) => items.map((i) => {
  if (!hasList(i) && i.kind !== 'part') return i;
  const image = hasList(i) ? i : items.find((o) => o.id === i.on);
  if (!image?.status || image.status === 'cut') return i;
  const parts = items.filter((p) => p.kind === 'part' && p.on === image.id);
  if (!parts.length) return i;
  if (i === image) { const { status, ...rest } = i; return rest; }
  return parts.some((p) => p.status) ? i : { ...i, status: image.status };
});
export const patched = (items, ids, patch) => items.map((i) => (ids.has(i.id) ? { ...i, ...patch } : i));
export const toFront = (items, ids) => [...items.filter((i) => !ids.has(i.id)), ...items.filter((i) => ids.has(i.id))];
export const toBack = (items, ids) => [...items.filter((i) => ids.has(i.id)), ...items.filter((i) => !ids.has(i.id))];

/** Copies of items with what is on them, a bit lower: { items, ids } with those of the copies. */
export function copied(items, ids, by = 24) {
  const all = withMarks(items, ids);
  // A wire is copied when both of its ends are.
  items.forEach((i) => { if (i.kind === 'wire') { if (all.has(i.from) && all.has(i.to)) all.add(i.id); else all.delete(i.id); } });
  const names = new Map([...all, ...everyOf(items.filter((i) => all.has(i.id))).map((i) => i.id)].map((id) => [id, newId()]));
  const nameOf = (id) => names.get(id) || id;
  // Approvals and tasks were given to the one that is copied.
  const copyOf = (i) => ({
    ...i, id: isEnd(i) ? i.id : nameOf(i.id), ...(i.on ? { on: nameOf(i.on) } : {}), ...(i.approved || i.approvals ? { approved: undefined, approvals: undefined } : {}), ...(i.task ? { task: undefined } : {}), ...(i.of ? { of: nameOf(i.of) } : {}),
    ...(i.kind === 'wire' ? { from: nameOf(i.from), to: nameOf(i.to), ...(i.fromPin ? { fromPin: nameOf(i.fromPin) } : {}) } : {}), ...(i.order ? { order: i.order.map(nameOf) } : {}), ...(i.sources ? { sources: i.sources.map(nameOf) } : {}), ...(i.inside ? { inside: i.inside.map(copyOf) } : {}),
  });
  const copies = items.filter((i) => all.has(i.id)).map((i) => copyOf(moveOne(items, all, i, by, by)));
  return { items: [...items, ...copies], ids: new Set([...ids].map((id) => names.get(id)).filter(Boolean)) };
}

/**
 * What you changed since `base`, put on top of what is there now. For two tabs that work on the same canvas, and for undo, which
 * only turns around your own change.
 */
export const merged = (base, mine, theirs) => (theirs === base ? mine : nested(mergedFlat(flat(base), flat(mine), flat(theirs))));
function mergedFlat(base, mine, theirs) {
  const was = new Map(base.map((i) => [i.id, i]));
  const now = new Map(mine.map((i) => [i.id, i]));
  const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
  const there = new Set(theirs.map((i) => i.id));
  const kept = theirs.filter((i) => !(was.has(i.id) && !now.has(i.id))).map((i) => (now.has(i.id) && !same(now.get(i.id), was.get(i.id)) ? now.get(i.id) : i));
  // What is new goes where it was in yours: after the one that comes before it.
  mine.forEach((i, k) => {
    if (there.has(i.id) || was.has(i.id) && same(i, was.get(i.id))) return;
    const before = mine.slice(0, k).findLast((o) => kept.includes(o) || kept.some((x) => x.id === o.id));
    kept.splice(before ? kept.findIndex((x) => x.id === before.id) + 1 : 0, 0, i);
  });
  // Another order, such as something that was brought to the front.
  const order = (list) => list.map((i) => i.id).join();
  const isMoved = base.length === mine.length && order(base) !== order(mine);
  if (!isMoved) return kept;
  const at = new Map(mine.map((i, k) => [i.id, k]));
  return kept.map((i, k) => [i, at.get(i.id) ?? k]).sort((a, b) => a[1] - b[1]).map(([i]) => i);
}

const isNumber = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7;
const SIDES = ['left', 'right']; // There were pins at the top and bottom too. Wires on those now take the side that fits best.
const ID = /^[\w-]{1,60}$/;
const colorOr = (v, other) => (/^#[0-9a-f]{6}$/i.test(v) ? v : other);
const arePoints = (points, least) => Array.isArray(points) && points.length >= least && points.length % 2 === 0 && points.every(isNumber);
/** What everything with a status can have. */
const careIn = (i) => ({
  ...(i.status !== 'todo' && FLAGS.some((f) => f.id === i.status) ? { status: i.status } : {}),
  ...(typeof i.department === 'string' && ID.test(i.department) ? { department: i.department } : {}),
  ...(i.forApproval === true ? { forApproval: true } : {}),
  ...readApproved(i),
});
const PIN = /^[\w-]{1,130}$/; // Of something in another node.
const DEEPEST = 20; // How many collages can be in each other.
const readOrder = (i) => (Array.isArray(i.order) ? i.order : []).filter((k) => typeof k === 'string' && PIN.test(k));
/** How a collage is arranged. Before there was a choice, pictures in a row were equally high, and those below each other equally wide. */
function readLook(i) {
  const oneOf = (list, v, other) => (list.some(([id]) => id === v) ? v : other);
  const layout = oneOf(LAYOUTS, i.layout, 'rows');
  return { layout, size: oneOf(SIZES, i.size, layout === 'stack' ? 'width' : 'height'), shape: oneOf(OUTLINES, i.shape, 'wide'), per: Number.isInteger(i.per) ? Math.min(MOST, Math.max(0, i.per)) : 0, gap: isNumber(i.gap) ? Math.min(LARGEST_GAP, Math.max(0, i.gap)) : 8, align: oneOf(alignsFor(layout), i.align, 'top') };
}
/** Turns collages with pictures of their own into ones with a board inside. What was for one of the pictures goes to its image node. */
function unfolded(items) {
  return items.filter((i) => i.pictures).reduce((all, { pictures, ...collage }) => {
    const { id, x, y, size } = collage;
    const rects = new Map(arrange({ ...collage, pictures }).rects.map((r) => [r.id, r]));
    const largest = Math.max(1, ...pictures.flatMap((p) => [p.w, p.h]));
    const images = laidOut(pictures.map((p) => { const f = Math.min(1, 380 / (size === 'scale' ? largest : Math.max(p.w, p.h))); return { id: `${id}-${p.id}`.slice(0, 60), kind: 'image', src: p.src, name: p.name || '', x: 0, y: 0, w: round(p.w * f), h: round(p.h * f), n: p.n }; }));
    const imageOf = new Map(pictures.map((p, k) => [p.id, images[k]]));
    const marks = all.filter((i) => i.kind === 'mark' && i.on === id);
    const names = new Map(); // What an item is called for each picture, as 'ID PICTURE'.
    const parts = all.filter((i) => i.kind === 'part' && i.on === id).flatMap(({ pic, ...part }) => {
      // An item with strokes on more pictures becomes one for each.
      const on = pic ? [pic] : [...new Set(marks.filter((m) => m.of === part.id).map((m) => m.pic))];
      return on.map((p, k) => { const own = k ? `${part.id}-${k + 1}` : part.id; names.set(`${part.id} ${p}`, own); return { ...part, id: own, on: imageOf.get(p).id }; });
    });
    const strokes = marks.map(({ pic, ...m }) => {
      const [image, r] = [imageOf.get(pic), rects.get(pic)];
      const points = m.points.map((v, k) => round(k % 2 ? image.y + ((v - y - r.y) * image.h) / r.h : image.x + ((v - x - r.x) * image.w) / r.w));
      const width = Math.max(0.5, round((m.width * image.w) / r.w));
      return { ...m, of: names.get(`${m.of} ${pic}`) || m.of, on: image.id, points, width, ...boundsOf(points, width) };
    });
    const isIn = new Set(parts.map((i) => i.id));
    const made = fitted({ ...collage, order: images.map((i) => i.id), inside: settled([...images, ...parts, ...strokes]) });
    return all.filter((i) => !isIn.has(i.id) && !marks.includes(i)).map((i) => {
      if (i.id === id) return made;
      if (i.kind !== 'wire') return i;
      return { ...i, ...(isIn.has(i.from) ? { from: id, fromPin: i.from } : {}), ...(isIn.has(i.to) ? { to: id } : {}) };
    });
  }, items);
}
/** Items from a file or the browser. A file can come from anywhere, so nothing in it is trusted. */
export function readItems(raw, ids = new Set(), deep = 0) {
  const ends = new Set(); // Every board has its own.
  const read = (Array.isArray(raw) ? raw : []).flatMap((i) => {
    if (!i || typeof i.id !== 'string' || !ID.test(i.id) || ids.has(i.id) || ends.has(i.id) || ENDS.includes(i.id) !== ENDS.includes(i.kind)) return null;
    if (i.kind === 'wire') { if (!ID.test(i.from) || !ID.test(i.to)) return null; ids.add(i.id); return { id: i.id, kind: 'wire', from: String(i.from), to: String(i.to), ...(typeof i.fromPin === 'string' && PIN.test(i.fromPin) ? { fromPin: i.fromPin } : {}), ...(SIDES.includes(i.fromSide) ? { fromSide: i.fromSide } : {}), ...(SIDES.includes(i.toSide) ? { toSide: i.toSide } : {}), ...(colorOr(i.color, null) ? { color: i.color } : {}), ...(isNumber(i.width) && i.width > 0 ? { width: i.width } : {}) }; }
    if (ENDS.includes(i.kind)) { if (i.id !== i.kind || !isNumber(i.x) || !isNumber(i.y)) return null; ends.add(i.id); return { id: i.id, kind: i.kind, x: i.x, y: i.y, ...ENDS_SIZE }; }
    if (i.kind === 'part') {
      if (typeof i.on !== 'string' || (i.points !== undefined && !arePoints(i.points, 8))) return null;
      ids.add(i.id);
      const part = { id: i.id, kind: 'part', on: i.on, color: colorOr(i.color, COLORS[2][1]), ...(i.fill > 0 && i.fill <= 100 ? { fill: Number(i.fill) } : {}), ...(typeof i.name === 'string' && i.name ? { name: i.name } : {}), ...(typeof i.about === 'string' && i.about ? { about: i.about } : {}), ...(typeof i.pic === 'string' && ID.test(i.pic) ? { pic: i.pic } : {}), ...careIn(i) };
      if (!i.points || ids.has(`${i.id}-1`)) return part;
      ids.add(`${i.id}-1`);
      const width = isNumber(i.width) && i.width > 0 ? i.width : WIDTHS[0][1];
      return [part, { id: `${i.id}-1`, kind: 'mark', of: i.id, on: i.on, ...(['ellipse', 'rect'].includes(i.shape) ? { shape: i.shape } : {}), points: i.points, width, ...boundsOf(i.points, width) }];
    }
    if (![i.x, i.y, i.w, i.h].every(isNumber) || i.w < 0 || i.h < 0) return null;
    const base = { id: i.id, kind: i.kind, x: i.x, y: i.y, w: i.w, h: i.h, ...(typeof i.on === 'string' && !hasList(i) ? { on: i.on } : {}), ...(typeof i.name === 'string' && i.name && !['stroke', 'mark'].includes(i.kind) ? { name: i.name } : {}), ...(typeof i.about === 'string' && i.about && hasList(i) ? { about: i.about } : {}), ...(hasList(i) || i.kind === 'text' ? careIn(i) : {}) };
    ids.add(i.id);
    if (i.kind === 'image' && typeof i.src === 'string' && /^[\w-]{1,60}$/.test(i.src)) return { ...base, src: i.src, name: i.name || '', ...(Number.isInteger(i.n) && i.n > 0 ? { n: i.n } : {}) };
    if (i.kind === 'collage' && !Array.isArray(i.pictures)) {
      if (deep >= DEEPEST) return null;
      return fitted({ ...base, name: i.name || '', ...(Number.isInteger(i.n) && i.n > 0 ? { n: i.n } : {}), w: Math.max(20, i.w), ...readLook(i), order: readOrder(i), inside: readItems(i.inside, ids, deep + 1) });
    }
    if (i.kind === 'collage') {
      const seen = new Set();
      const pictures = i.pictures.filter((p) => p && [p.id, p.src].every((v) => typeof v === 'string' && ID.test(v)) && [p.w, p.h].every((v) => isNumber(v) && v > 0) && !seen.has(p.id) && seen.add(p.id)).map(({ id, src, w, h, name, n }, k) => ({ id, src, w, h, ...(typeof name === 'string' && name ? { name } : {}), n: Number.isInteger(n) && n > 0 ? n : k + 1 }));
      const made = { ...base, name: i.name || '', w: Math.max(20, i.w), pictures, ...readLook(i) };
      return { ...made, h: arrange(made).h };
    }
    if (i.kind === 'request') return { ...base, ...readRequest(i) };
    if (i.kind === 'approval') return { ...base, ...readApproval(i, (id) => ID.test(id)) };
    if (i.kind === 'merge') return { ...base, sources: [...new Set((Array.isArray(i.sources) ? i.sources : []).filter((id) => typeof id === 'string' && ID.test(id)))] };
    if (i.kind === 'gather') { return { ...base, w: Math.max(20, i.w), ...readLook(i), order: readOrder(i) }; }
    if (i.kind === 'combine' || i.kind === 'split' || i.kind === 'spread') return base;
    if (i.kind === 'text' && typeof i.text === 'string') return { ...base, text: i.text, color: colorOr(i.color, COLORS[0][1]), fill: i.fill ? colorOr(i.fill, null) : null, size: isNumber(i.size) && i.size > 0 ? i.size : 16 };
    if (i.kind === 'stroke' && arePoints(i.points, 2)) return { ...base, points: i.points, color: colorOr(i.color, COLORS[0][1]), width: isNumber(i.width) && i.width > 0 ? i.width : WIDTHS[1][1] };
    if (i.kind === 'mark' && typeof i.of === 'string' && arePoints(i.points, i.shape === 'line' ? 4 : 8)) return { ...base, of: i.of, points: i.points, width: isNumber(i.width) && i.width > 0 ? i.width : WIDTHS[1][1], ...(['ellipse', 'rect', 'line'].includes(i.shape) ? { shape: i.shape } : {}), ...(typeof i.pic === 'string' && ID.test(i.pic) ? { pic: i.pic } : {}) };
    return null;
  }).filter(Boolean);
  const images = new Set(read.filter(hasList).map((i) => i.id));
  const pictures = new Map(read.filter((i) => i.pictures).map((i) => [i.id, new Set(i.pictures.map((p) => p.id))])); // A stroke on a collage is on one of its pictures.
  return settled(withoutLoose(unfolded(read.filter((i) => !['part', 'mark'].includes(i.kind) || images.has(i.on)).filter((i) => i.kind !== 'mark' || !pictures.has(i.on) || pictures.get(i.on).has(i.pic)).map((i) => { if (i.kind !== 'part' || !i.pic || pictures.get(i.on)?.has(i.pic)) return i; const { pic, ...rest } = i; return rest; }).map((i) => (i.on && !images.has(i.on) ? putOn(i, null) : i)))));
}
export const picturesIn = (items) => [...new Set(everyOf(items).filter((i) => i.kind === 'image').map((i) => i.src))];
/** The same items with other pictures: names has the new id of each. */
export const withPictures = (items, names) => items.map((i) => (i.inside ? { ...i, inside: withPictures(i.inside, names) } : names.has(i.src) ? { ...i, src: names.get(i.src) } : i));
