// What is on a concept canvas, and what can be done with it. As with graphs, nothing is changed in place: every edit gives a new list.
//
// item = { id, kind, x, y, w, h, ... }, in the order in which they lie on each other, the last one on top
//   kind 'image'   src (the id of the picture in store.js)
//   kind 'stroke'  points [x, y, x, y, ...] on the canvas, color, width. x, y, w and h are the space it takes
//   kind 'part'    a circled part of a picture. The same as a stroke, but closed: its last point is its first one.
//                  shape is 'ellipse' or 'rect', or nothing when it was drawn by hand. fill is how much of the colour is in it, in %.
//                  pin { side, at } is where its dot is on the edge of the picture, from 0 to 1, or nothing for the nearest place
//   kind 'text'    text, color, fill (the colour behind it, or null), size. Its height follows from the text, and is kept in h
//   kind 'wire'    from (a circled part) and to (an image, text or circled part). It has no place of its own, see wires.js.
//                  color and width are only there when they differ from those of the part
//   name           of an image, text or part: the title of its card, or what it is called in lists
//   on             the id of the image that a stroke, part or text is on. It moves and grows along with it. A part always has one
import { newId } from '../../lib/graph.js';

export const COLORS = [['White', '#ffffff'], ['Black', '#1b1b1b'], ['Red', '#ff5247'], ['Orange', '#ff9d2e'], ['Yellow', '#ffe14d'], ['Green', '#4fd16b'], ['Blue', '#4aa8ff'], ['Violet', '#b58cff']];
export const WIDTHS = [['Thin', 3], ['Medium', 7], ['Thick', 16]];
export const SIZES = [['Small', 16], ['Medium', 26], ['Large', 48]];
export const SHAPES = [['free', 'Freehand'], ['ellipse', 'Ellipse'], ['rect', 'Rectangle']];
/** Black or white letters, whichever can be read best on a colour. */
export const lettersOn = (fill) => { const [r, g, b] = [1, 3, 5].map((k) => parseInt(fill.slice(k, k + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? COLORS[1][1] : COLORS[0][1]; };
export const LEAST = 24; // The smallest size of an image or text.

const round = (v) => Math.round(v * 10) / 10;
/** Around points, with half the width of the line. */
export function boundsOf(points, width = 0) {
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 2) { l = Math.min(l, points[i]); r = Math.max(r, points[i]); t = Math.min(t, points[i + 1]); b = Math.max(b, points[i + 1]); }
  const half = width / 2;
  return { x: round(l - half), y: round(t - half), w: round(r - l + width), h: round(b - t + width) };
}

export const makeImage = (src, name, rect) => ({ id: newId(), kind: 'image', src, name, ...rect });
export const makeText = (rect, look) => ({ id: newId(), kind: 'text', text: '', ...rect, ...look });
export function makeStroke(points, color, width) {
  const thin = thinned(points, width / 8).map(round);
  return { id: newId(), kind: 'stroke', points: thin, color, width: round(width), ...boundsOf(thin, width) };
}

export const makeWire = (from, to) => ({ id: newId(), kind: 'wire', from, to });

/**
 * A circled part, from a line that was drawn on an image. It closes by itself: where the ends cross, what sticks out is cut off.
 * Null when it is too small to be meant as one.
 */
export function makePart(points, image, color, width) {
  const p = points.map((v, i) => (i % 2 ? Math.min(image.y + image.h, Math.max(image.y, v)) : Math.min(image.x + image.w, Math.max(image.x, v))));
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
  const closed = [...thin, thin[0], thin[1]];
  return { id: newId(), kind: 'part', points: closed, color, width: round(width), ...boundsOf(closed, width), on: image.id };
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
/** A highlight with a shape, or null when it is too small. */
export function makeShape(shape, rect, image, color, width) {
  if (Math.max(rect.w, rect.h) < width * 2 || Math.min(rect.w, rect.h) < width / 2) return null;
  const points = outlineOf(shape, rect);
  return { id: newId(), kind: 'part', shape, points, color, width: round(width), ...boundsOf(points, width), on: image.id };
}
/** Gives a highlight another shape, in the same place. */
export const shapedAs = (part, shape) => { const points = outlineOf(shape, boundsOf(part.points)); return { ...part, shape, points, ...boundsOf(points, part.width) }; };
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
function distanceTo(px, py, ax, ay, bx, by) { const [x, y] = nearestOn(px, py, ax, ay, bx, by); return Math.hypot(px - x, py - y); }
function nearestOn(px, py, ax, ay, bx, by) {
  const [dx, dy] = [bx - ax, by - ay];
  const long = dx * dx + dy * dy;
  const t = long ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / long)) : 0;
  return [ax + t * dx, ay + t * dy];
}
/** The spot on a line through points that is nearest to another spot. */
export function nearestTo(points, x, y) {
  let [best, least] = [[points[0], points[1]], Infinity];
  for (let i = 0; i + 3 < points.length; i += 2) {
    const spot = nearestOn(x, y, points[i], points[i + 1], points[i + 2], points[i + 3]);
    const d = Math.hypot(spot[0] - x, spot[1] - y);
    if (d < least) [best, least] = [spot, d];
  }
  return best.map(round);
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

/** The same for a circled part, which has no beginning or end. */
export function loopOf(points, dx = 0, dy = 0) {
  const n = points.length / 2 - 1;
  const at = (i) => [points[(i % n) * 2] - dx, points[(i % n) * 2 + 1] - dy];
  const half = (i) => { const [a, b] = [at(i), at(i + 1)]; return `${round((a[0] + b[0]) / 2)},${round((a[1] + b[1]) / 2)}`; };
  return `M${half(0)}${Array.from({ length: n }, (_, i) => `Q${at(i + 1).map(round)} ${half(i + 1)}`).join('')}Z`;
}
const cornersOf = (points, dx = 0, dy = 0) => `M${Array.from({ length: points.length / 2 - 1 }, (_, i) => `${round(points[i * 2] - dx)} ${round(points[i * 2 + 1] - dy)}`).join('L')}Z`;
export const pathOf = (item, dx, dy) => (item.shape === 'rect' ? cornersOf : item.kind === 'part' ? loopOf : lineOf)(item.points, dx, dy);

/** Whether an eraser of this size touches a stroke, on its way from one spot to the next. */
export function isTouched(stroke, from, to, reach) {
  const near = reach + stroke.width / 2;
  const [l, r] = [Math.min(from.x, to.x) - near, Math.max(from.x, to.x) + near];
  const [t, b] = [Math.min(from.y, to.y) - near, Math.max(from.y, to.y) + near];
  if (r < stroke.x || l > stroke.x + stroke.w || b < stroke.y || t > stroke.y + stroke.h) return false;
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / near));
  const p = stroke.points;
  for (let s = 0; s <= steps; s += 1) {
    const [x, y] = [from.x + ((to.x - from.x) * s) / steps, from.y + ((to.y - from.y) * s) / steps];
    for (let i = 0; i < p.length; i += 2) {
      const j = Math.min(i + 2, p.length - 2);
      if (distanceTo(x, y, p[i], p[i + 1], p[j], p[j + 1]) <= near) return true;
    }
  }
  return false;
}

/** The items in the order to draw them: what is on an image comes right after it. Wires are drawn apart. */
export function inOrder(all) {
  const items = all.filter((i) => i.kind !== 'wire');
  const images = new Set(items.filter((i) => i.kind === 'image').map((i) => i.id));
  const on = new Map();
  items.forEach((i) => { if (images.has(i.on) && i.kind !== 'image') on.set(i.on, [...(on.get(i.on) || []), i]); });
  return items.flatMap((i) => (i.kind !== 'image' && images.has(i.on) ? [] : [i, ...(on.get(i.id) || [])]));
}
const isIn = (r, { x, y }) => x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h;
/** The image at a spot, the one on top. */
export const imageAt = (items, spot) => items.findLast((i) => i.kind === 'image' && isIn(i, spot));
const middle = (i) => ({ x: i.x + i.w / 2, y: i.y + i.h / 2 });
const putOn = (item, image) => { const { on, ...rest } = item; return image ? { ...rest, on: image.id } : rest; };

/** Adds something that was drawn or typed, on the image where it started. */
export const addOn = (items, item, spot) => [...items, putOn(item, imageAt(items, spot))];
/** These and everything on them. */
export const withMarks = (items, ids) => new Set(items.filter((i) => ids.has(i.id) || ids.has(i.on)).map((i) => i.id));
/** Without wires that lost what they were connected to. */
const withoutLoose = (items) => {
  const there = new Map(items.map((i) => [i.id, i.kind]));
  const isLoose = (i) => i.kind === 'wire' && (there.get(i.from) !== 'part' || !there.has(i.to) || ['wire', 'stroke'].includes(there.get(i.to)));
  return items.some(isLoose) ? items.filter((i) => !isLoose(i)) : items;
};

const shifted = (i, dx, dy) => (i.kind === 'wire' ? i : { ...i, x: round(i.x + dx), y: round(i.y + dy), ...(i.points ? { points: i.points.map((v, k) => round(v + (k % 2 ? dy : dx))) } : {}) });
/** How far something can go to stay on an image. */
const within = (from, size, start, long, by) => Math.min(Math.max(by, Math.min(0, start - from)), Math.max(0, start + long - from - size));
/** Moves one of `all`. A circled part that goes without its picture stays on it. */
function moveOne(items, all, i, dx, dy) {
  const image = i.kind === 'part' && !all.has(i.on) && items.find((o) => o.id === i.on);
  return image ? shifted(i, within(i.x, i.w, image.x, image.w, dx), within(i.y, i.h, image.y, image.h, dy)) : shifted(i, dx, dy);
}
/** Moves items, with what is on them. Something that is moved off its image, or onto another one, belongs there from then on. A text with a card of its own stays one. */
export function moved(items, ids, dx, dy) {
  const all = withMarks(items, ids);
  const next = items.map((i) => (all.has(i.id) ? moveOne(items, all, i, dx, dy) : i));
  return next.map((i) => ((i.kind === 'stroke' || (i.kind === 'text' && i.on)) && ids.has(i.id) && !ids.has(i.on) ? putOn(i, imageAt(next, middle(i))) : i));
}
/** Makes an image larger or smaller with all that is on it, a text wider, or a highlight as large as w and h. */
export function resized(items, id, w, h = null) {
  const item = items.find((i) => i.id === id);
  if (!item || !(w >= 1)) return items;
  if (item.kind === 'text') return items.map((i) => (i === item ? { ...i, w: round(w) } : i));
  if (item.kind === 'part') {
    const image = items.find((i) => i.id === item.on);
    const was = boundsOf(item.points);
    const [nw, nh] = [Math.min(Math.max(1, w - item.width), image.x + image.w - was.x), Math.min(Math.max(1, (h ?? item.h) - item.width), image.y + image.h - was.y)];
    const points = item.points.map((v, k) => round(k % 2 ? was.y + ((v - was.y) * nh) / (was.h || 1) : was.x + ((v - was.x) * nw) / (was.w || 1)));
    return items.map((i) => (i === item ? { ...i, points, ...boundsOf(points, item.width) } : i));
  }
  const f = w / item.w;
  const scale = (v, from) => round(from + (v - from) * f);
  return items.map((i) => {
    if (i !== item && i.on !== id) return i;
    const next = { ...i, x: scale(i.x, item.x), y: scale(i.y, item.y), w: round(i.w * f), h: round(i.h * f) };
    if (i.kind === 'text') next.size = round(i.size * f);
    if (i.points) { next.width = Math.max(0.1, round(i.width * f)); next.points = i.points.map((v, k) => scale(v, k % 2 ? item.y : item.x)); }
    return next;
  });
}
export const removed = (items, ids) => { const all = withMarks(items, ids); return withoutLoose(items.filter((i) => !all.has(i.id))); };
export const patched = (items, ids, patch) => items.map((i) => (ids.has(i.id) ? { ...i, ...patch } : i));
export const toFront = (items, ids) => [...items.filter((i) => !ids.has(i.id)), ...items.filter((i) => ids.has(i.id))];
export const toBack = (items, ids) => [...items.filter((i) => ids.has(i.id)), ...items.filter((i) => !ids.has(i.id))];

/** Copies of items with what is on them, a bit lower: { items, ids } with those of the copies. */
export function copied(items, ids, by = 24) {
  const all = withMarks(items, ids);
  // A wire is copied when both of its ends are.
  items.forEach((i) => { if (i.kind === 'wire') { if (all.has(i.from) && all.has(i.to)) all.add(i.id); else all.delete(i.id); } });
  const names = new Map([...all].map((id) => [id, newId()]));
  const copies = items.filter((i) => all.has(i.id)).map((i) => ({ ...moveOne(items, all, i, by, by), id: names.get(i.id), ...(i.on ? { on: names.get(i.on) || i.on } : {}), ...(i.kind === 'wire' ? { from: names.get(i.from), to: names.get(i.to) } : {}) }));
  return { items: [...items, ...copies], ids: new Set([...ids].map((id) => names.get(id)).filter(Boolean)) };
}

/**
 * What you changed since `base`, put on top of what is there now. For two tabs that work on the same canvas, and for undo, which
 * only turns around your own change.
 */
export function merged(base, mine, theirs) {
  if (theirs === base) return mine;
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
const ID = /^[\w-]{1,60}$/;
const colorOr = (v, other) => (/^#[0-9a-f]{6}$/i.test(v) ? v : other);
/** Items from a file or the browser. A file can come from anywhere, so nothing in it is trusted. */
export function readItems(raw) {
  const ids = new Set();
  const read = (Array.isArray(raw) ? raw : []).map((i) => {
    if (!i || typeof i.id !== 'string' || !ID.test(i.id) || ids.has(i.id)) return null;
    if (i.kind === 'wire') { if (!ID.test(i.from) || !ID.test(i.to)) return null; ids.add(i.id); return { id: i.id, kind: 'wire', from: String(i.from), to: String(i.to), ...(colorOr(i.color, null) ? { color: i.color } : {}), ...(isNumber(i.width) && i.width > 0 ? { width: i.width } : {}) }; }
    if (![i.x, i.y, i.w, i.h].every(isNumber) || i.w < 0 || i.h < 0) return null;
    const base = { id: i.id, kind: i.kind, x: i.x, y: i.y, w: i.w, h: i.h, ...(typeof i.on === 'string' && i.kind !== 'image' ? { on: i.on } : {}), ...(typeof i.name === 'string' && i.name && i.kind !== 'stroke' ? { name: i.name } : {}) };
    ids.add(i.id);
    if (i.kind === 'image' && typeof i.src === 'string' && /^[\w-]{1,60}$/.test(i.src)) return { ...base, src: i.src, name: i.name || '' };
    if (i.kind === 'text' && typeof i.text === 'string') return { ...base, text: i.text, color: colorOr(i.color, COLORS[0][1]), fill: i.fill ? colorOr(i.fill, null) : null, size: isNumber(i.size) && i.size > 0 ? i.size : SIZES[1][1] };
    if (i.kind === 'stroke' && Array.isArray(i.points) && i.points.length >= 2 && i.points.length % 2 === 0 && i.points.every(isNumber)) return { ...base, points: i.points, color: colorOr(i.color, COLORS[0][1]), width: isNumber(i.width) && i.width > 0 ? i.width : WIDTHS[1][1] };
    if (i.kind === 'part' && Array.isArray(i.points) && i.points.length >= 8 && i.points.length % 2 === 0 && i.points.every(isNumber)) return { ...base, points: i.points, color: colorOr(i.color, COLORS[2][1]), width: isNumber(i.width) && i.width > 0 ? i.width : WIDTHS[0][1],
      ...(['ellipse', 'rect'].includes(i.shape) ? { shape: i.shape } : {}), ...(i.fill > 0 && i.fill <= 100 ? { fill: Number(i.fill) } : {}), ...(['left', 'right', 'top', 'bottom'].includes(i.pin?.side) && i.pin.at >= 0 && i.pin.at <= 1 ? { pin: { side: i.pin.side, at: Number(i.pin.at) } } : {}) };
    return null;
  }).filter(Boolean);
  const images = new Set(read.filter((i) => i.kind === 'image').map((i) => i.id));
  return withoutLoose(read.filter((i) => i.kind !== 'part' || images.has(i.on)).map((i) => (i.on && !images.has(i.on) ? putOn(i, null) : i)));
}
export const picturesIn = (items) => [...new Set(items.filter((i) => i.kind === 'image').map((i) => i.src))];
