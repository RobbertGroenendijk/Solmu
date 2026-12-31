// Two nodes that work on whole pictures. A collage combine node (kind 'gather') shows the pictures of what is wired into it as one
// collage. A collage split node (kind 'spread') takes one collage, and shows every picture by itself with a pin of its own.
//
// They have no pictures, items or strokes themselves. What you see on them is that of the node a picture is from, its owner: an item or
// stroke that is added here belongs to the picture there. That way a picture has the same marks wherever it is shown.
import { hasList, titleOf } from './cards.js';

/** What a wire from this node, or from one of its pins, brings along. */
export const carries = (item, pin) => hasList(item) || item.kind === 'gather' || (item.kind === 'spread' && Boolean(pin));

const lookIn = (items) => { const into = new Map(); for (const w of items) if (w.kind === 'wire') into.set(w.to, [...(into.get(w.to) || []), w]); return { known: new Map(items.map((i) => [i.id, i])), into }; };
/** The pictures of a node: [{ id, owner, pic, src, w, h, name, n }]. id tells them apart, and pic is the picture in the collage that owns it. n is its number. */
function picturesOf(place, id, seen = []) {
  const node = place.known.get(id);
  if (!node || seen.includes(id)) return [];
  if (node.kind === 'image') return [{ id: node.id, owner: node.id, pic: null, src: node.src, w: node.w, h: node.h, name: titleOf(node), n: 1 }];
  if (node.kind === 'collage') return node.pictures.map((p) => ({ id: `${node.id}-${p.id}`, owner: node.id, pic: p.id, src: p.src, w: p.w, h: p.h, name: p.name || '', n: p.n }));
  if (!['gather', 'spread'].includes(node.kind)) return [];
  const all = (place.into.get(id) || []).flatMap((w) => { const from = picturesOf(place, w.from, [...seen, id]); return place.known.get(w.from)?.kind === 'spread' ? from.filter((p) => p.id === w.fromPin) : from; });
  if (node.kind === 'spread') return all;
  const once = [...new Map(all.map((p) => [p.id, p])).values()].map((p, i) => ({ ...p, n: i + 1 }));
  const rank = (p) => { const at = node.order.indexOf(p.id); return at < 0 ? Infinity : at; };
  return once.sort((a, b) => rank(a) - rank(b) || a.n - b.n);
}
export const picturesIn = (items, id) => picturesOf(lookIn(items), id);
/** The same for all of these nodes, by their id. */
export function setsIn(items) {
  const nodes = items.filter((i) => i.kind === 'gather' || i.kind === 'spread');
  if (!nodes.length) return new Map();
  const place = lookIn(items);
  return new Map(nodes.map((i) => [i.id, picturesOf(place, i.id)]));
}
/** The items of one picture: those that are for it, and those that have a stroke on it. */
export function partsFor(items, { owner, pic }) {
  const drawn = pic && new Set(items.filter((i) => i.kind === 'mark' && i.on === owner && i.pic === pic).map((i) => i.of));
  return items.filter((i) => i.kind === 'part' && i.on === owner && (!pic || i.pic === pic || (!i.pic && drawn.has(i.id))));
}
/** Where a wire from the pin of a picture starts: at the items of that picture, or else at the node it is from. Both are keys in the graph. */
export function startsAt(known, spread, pin) {
  const items = [...known.values()];
  const picture = picturesIn(items, spread).find((p) => p.id === pin);
  if (!picture) return [spread];
  const parts = partsFor(items, picture);
  return parts.length ? parts.map((p) => `${p.on}/${p.id}`) : [picture.owner];
}
/** What the start of a wire is called: { item, name }. */
export function startOfWire(known, wire) {
  const item = known.get(wire.fromPin) || known.get(wire.from);
  if (item?.kind !== 'spread') return { item };
  const picture = picturesIn([...known.values()], item.id).find((p) => p.id === wire.fromPin);
  return { item, name: picture && `${picture.name || 'Image'} (${picture.n})` };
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
