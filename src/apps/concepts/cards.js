// The nodes of the concept graph. An image node has a title, a description, its picture, and a list of items: text that
// can have strokes on the picture. A collage node is the same with several pictures, see collage.js. A text node has a title and a text. An approval node lists what has to be approved before it,
// a task request asks for a task in the task graph (see requests.js), and merge, combine and split nodes do what they do in the task graph.
//
// Where a picture or text is kept, is where it would be in a node without a description. That way the node stays in its place when
// its description gets longer, and no stroke on a picture has to move.
export const EDGE = 8; // Around a picture.
export const LIST = 236; // The width of the list next to it.
const HEAD = 44;
export const ENDS = ['start', 'done']; // The ids and kinds of the two ends of a board.
export const ENDS_SIZE = { w: 140, h: HEAD };
const FILE = /\.(png|jpe?g|webp|gif|avif|svg|heic|bmp)$/i;

/** The title of a node, or what something is called in a list. */
export const titleOf = (item) => (item.name || '').replace(FILE, '').trim() || { image: 'Image', collage: 'Collage', text: 'Text', approval: 'Approval', request: 'Task request', gather: 'Collage combine', spread: 'Collage split', merge: 'Merge', combine: 'Combine', split: 'Split', part: 'Untitled item', mark: 'Stroke', start: 'Start', done: 'Done', stroke: 'Line', wire: 'Wire' }[item.kind];
/** The same in a list of others. A text without a title goes by its first line there. */
export const nameOf = (item) => (item.kind === 'text' && !item.name && item.text.trim().split('\n')[0].slice(0, 80)) || titleOf(item);
export const HUBS = ['approval', 'merge', 'combine', 'split']; // Nodes that list other ones, and have nothing of their own but a title.
export const HUB = 264; // How wide those are.
export const isHub = (item) => HUBS.includes(item.kind);
/** Nodes with one or more pictures, and a list. */
export const hasList = ({ kind }) => kind === 'image' || kind === 'collage';
/** The nodes in sets.js, that show pictures of others. */
export const isSet = ({ kind }) => kind === 'gather' || kind === 'spread';
const isWide = (item) => hasList(item) || isSet(item); // With a list next to its pictures.
export const isEnd = (item) => ENDS.includes(item.kind);
export const isNode = (item) => hasList(item) || isHub(item) || isEnd(item) || isSet(item) || item.kind === 'request' || (item.kind === 'text' && !item.on);
/** The corner of a node, and the other way around: where its picture or text is kept when the node is at a spot. */
export const cornerOf = (item) => ({ x: item.x - (isWide(item) ? EDGE : 0), y: item.y - (isEnd(item) ? 0 : HEAD) });
export const insideOf = (kind, { x, y }) => ({ x: x + (isWide({ kind }) ? EDGE : 0), y: y + HEAD });
export const widthOf = (item) => (isWide(item) ? item.w + 2 * EDGE + LIST : item.w);

/**
 * The items in the list of each picture (which are called parts in here), in the order of their numbers, and the number of each part.
 * In a collage, those for one of its pictures come after the others, and have its number too: 2.1 is the first of picture 2.
 */
export function partsOf(items) {
  const parts = new Map();
  const numbers = new Map();
  items.forEach((i) => {
    if (i.kind !== 'part') return;
    if (!parts.has(i.on)) parts.set(i.on, []);
    numbers.set(i.id, parts.get(i.on).push(i));
  });
  for (const { id, kind, pictures } of items) {
    if (kind !== 'collage' || !parts.get(id)?.some((p) => p.pic)) continue;
    const own = parts.get(id);
    const groups = [own.filter((p) => !p.pic), ...[...pictures].sort((a, b) => a.n - b.n).map(({ id: pic, n }) => own.filter((p) => p.pic === pic).map((p, i) => { numbers.set(p.id, `${n}.${i + 1}`); return p; }))];
    groups[0].forEach((p, i) => numbers.set(p.id, i + 1));
    parts.set(id, groups.flat());
  }
  return { parts, numbers };
}

/** What lights up with a part: it, its picture, its wires, and the nodes at the other end of those. */
export function connectedTo(items, id) {
  const part = items.find((i) => i.id === id);
  if (!part) return new Set();
  const known = new Map(items.map((i) => [i.id, i]));
  const lit = new Set([id, part.on]);
  for (const wire of items) {
    if (wire.kind !== 'wire' || (wire.from !== id && wire.to !== id)) continue;
    const other = known.get(wire.from === id ? wire.to : wire.from);
    if (!other) continue;
    lit.add(wire.id);
    lit.add(other.id);
    if (other.on) lit.add(other.on);
  }
  return lit;
}
