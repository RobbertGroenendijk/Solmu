// Three nodes show the pictures of image nodes that are somewhere else. A collage node shows those on the board inside it. A collage
// combine node (kind 'gather') shows the pictures of what is wired into it as one collage. A collage split node (kind 'spread') takes one
// collage, and shows every picture by itself.
//
// What you see on them is that of the image node: an item or stroke that is added here belongs to the image there. That way a picture
// has the same marks wherever it is shown.
import { hasPictures, isSet, titleOf } from './cards.js';
import { everyOf } from './nest.js';

const lookIn = (items) => { const into = new Map(); for (const w of items) if (w.kind === 'wire') into.set(w.to, [...(into.get(w.to) || []), w]); return { items, known: new Map(items.map((i) => [i.id, i])), into }; };
const inOrderOf = (order, pictures) => { const rank = (p) => { const at = order.indexOf(p.id); return at < 0 ? Infinity : at; }; return pictures.sort((a, b) => rank(a) - rank(b) || a.n - b.n); };
const ofImage = (node, list, n) => ({ id: node.id, owner: node, list, src: node.src, w: node.w, h: node.h, name: node.name ? titleOf(node) : '', n });
/** Those inside a collage by their own numbers, and then those of collages in it. */
function inside({ inside: list, order }) {
  const own = list.filter((i) => i.kind === 'image').map((i, k) => ofImage(i, list, i.n || k + 1));
  const last = Math.max(0, ...own.map((p) => p.n));
  return inOrderOf(order, [...own, ...list.filter((i) => i.kind === 'collage').flatMap(inside).map((p, k) => ({ ...p, n: last + k + 1 }))]);
}
/** The pictures of a node: [{ id, owner, list, src, w, h, name, n }]. id is that of the image node, its owner, and list the board that one is on. n is its number. */
function picturesOf(place, id, seen = []) {
  const node = place.known.get(id);
  if (!node || seen.includes(id)) return [];
  if (node.kind === 'image') return [ofImage(node, place.items, 1)];
  if (node.kind === 'collage') return inside(node);
  if (!isSet(node)) return [];
  const all = (place.into.get(id) || []).flatMap((w) => { const from = picturesOf(place, w.from, [...seen, id]); return w.fromPin ? from.filter((p) => p.id === w.fromPin) : from; });
  if (node.kind === 'spread') return all;
  return inOrderOf(node.order, [...new Map(all.map((p) => [p.id, p])).values()].map((p, i) => ({ ...p, n: i + 1 })));
}
export const picturesIn = (items, id) => picturesOf(lookIn(items), id);
/** The same for all of these nodes, by their id. */
export function setsIn(items) {
  const nodes = items.filter(hasPictures);
  if (!nodes.length) return new Map();
  const place = lookIn(items);
  return new Map(nodes.map((i) => [i.id, picturesOf(place, i.id)]));
}
/** The items of one picture. */
export const partsFor = ({ owner, list }) => list.filter((i) => i.kind === 'part' && i.on === owner.id);

/** Whether a wire from this node, or from one of its pins, brings pictures along. */
export function carries(items, { id, pin }) {
  const { kind } = items.find((i) => i.id === id);
  return pin ? ['collage', 'spread'].includes(kind) && picturesIn(items, id).some((p) => p.id === pin) : ['image', 'collage', 'gather'].includes(kind);
}
/** What the start of a wire is called: { item, name }. The pins of a collage are for something inside it. */
export function startOfWire(items, wire) {
  const at = (id) => items.find((i) => i.id === id);
  const from = at(wire.from);
  if (!wire.fromPin || at(wire.fromPin) || !from || !['collage', 'spread', 'split'].includes(from.kind)) return { item: at(wire.fromPin) || from };
  const all = everyOf(items);
  const item = all.find((i) => i.id === wire.fromPin);
  const image = item?.kind === 'part' && all.find((i) => i.id === item.on);
  return { item: from, of: item, name: item && `${titleOf(item)} (${titleOf(image || from)})` };
}
/** Whether wires already lead from one node to another. */
export function leadsTo(items, from, to) {
  const known = new Map(items.map((i) => [i.id, i]));
  const own = (id) => known.get(id)?.on || id;
  const [seen, todo] = [new Set(), [from]];
  while (todo.length) {
    const at = todo.pop();
    if (at === to) return true;
    if (seen.has(at)) continue;
    seen.add(at);
    items.forEach((i) => { if (i.kind === 'wire' && own(i.from) === at) todo.push(own(i.to)); });
  }
  return false;
}
