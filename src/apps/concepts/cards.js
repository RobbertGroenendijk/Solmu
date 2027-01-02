// The nodes of the concept graph. An image node has a title, a description, its picture, and a list of items: text that
// can have strokes on the picture. A collage node has a board inside with image nodes, and shows those together, see nest.js and collage.js. A text node has a title and a text. An approval node lists what has to be approved before it,
// a task request asks for a task in the task graph (see requests.js), and merge, combine and split nodes do what they do in the task graph.
//
// Where a picture or text is kept, is where it would be in a node without a description. That way the node stays in its place when
// its description gets longer, and no stroke on a picture has to move.
const EDGE = 8; // Pictures used to have some room around them. They are still kept that much to the right of the corner of their node.
export const LIST = 236; // The width of the list next to it.
const HEAD = 44;
export const ENDS = ['start', 'done']; // The ids and kinds of the two ends of a board.
export const ENDS_SIZE = { w: 140, h: HEAD };
const FILE = /\.(png|jpe?g|webp|gif|avif|svg|heic|bmp|mp4|webm|mov|m4v|ogv)$/i;

/** The website of a link, without what every address has. */
export const siteOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** The title of a node, or what something is called in a list. */
export const titleOf = (item) => (item.name || '').replace(FILE, '').trim() || (item.kind === 'link' && siteOf(item.url)) || (isBox(item) && item.title) || { image: 'Image', collage: 'Collage', text: 'Text', palette: 'Palette', link: 'Link', video: 'Video', group: 'Group box', note: 'Comment box', remark: 'Comment', approval: 'Approval', request: 'Task request', gather: 'Collage combine', spread: 'Collage split', merge: 'Merge', combine: 'Combine', split: 'Split', part: 'Untitled item', mark: 'Stroke', start: 'Start', done: 'Done', stroke: 'Line', wire: 'Wire' }[item.kind];
/** The same in a list of others. A text without a title goes by its first line there. */
export const nameOf = (item) => (item.kind === 'text' && !item.name && item.text.trim().split('\n')[0].slice(0, 80)) || titleOf(item);
export const HUBS = ['approval', 'merge', 'combine', 'split']; // Nodes that list other ones, and have nothing of their own but a title.
export const HUB = 264; // How wide those are.
export const isHub = (item) => HUBS.includes(item.kind);
/** Nodes with something of their own on them that is not a picture. They have a status. */
export const CARDS = ['text', 'palette', 'link', 'video'];
export const isCard = (item) => CARDS.includes(item.kind) && !item.on;
/** Group boxes and comment boxes, see lib/boxes.js. They lie below the nodes, and have nothing to do with wires or statuses. */
export const isBox = ({ kind }) => kind === 'group' || kind === 'note';
/** Nodes with a list of items. In that of a video, they can be linked to a moment. */
export const hasList = ({ kind }) => kind === 'image' || kind === 'collage' || kind === 'video';
/** The nodes in sets.js, that show pictures of others. */
export const isSet = ({ kind }) => kind === 'gather' || kind === 'spread';
/** Those that show the pictures of image nodes, see sets.js. */
export const hasPictures = (item) => item.kind === 'collage' || isSet(item);
const isWide = (item) => hasList(item) || isSet(item); // With a list next to its pictures.
const isInset = (item) => isWide(item) && item.kind !== 'video';
export const isEnd = (item) => ENDS.includes(item.kind);
export const isNode = (item) => hasList(item) || isHub(item) || isEnd(item) || isSet(item) || item.kind === 'request' || isCard(item);
/** Nodes that you can set the status of. */
export const isWork = (item) => hasList(item) || isCard(item);
/** The corner of a node, and the other way around: where its picture or text is kept when the node is at a spot. */
export const cornerOf = (item) => (isBox(item) ? { x: item.x, y: item.y } : { x: item.x - (isInset(item) ? EDGE : 0), y: item.y - (isEnd(item) ? 0 : HEAD) });
export const insideOf = (kind, { x, y }) => ({ x: x + (isInset({ kind }) ? EDGE : 0), y: y + HEAD });
export const widthOf = (item) => (isWide(item) ? item.w + LIST : item.w);

/**
 * The items in the list of each picture (which are called parts in here), in the order of their numbers, and the number of each part.
 * An image in a collage has a number, which those of its items begin with: 2.1 is the first of image 2. Those of a video are in the order
 * of their moments, and after that those without one.
 */
export function partsOf(items) {
  const parts = new Map();
  const numbers = new Map();
  const own = new Map(items.filter((i) => i.kind === 'image' && i.n).map((i) => [i.id, i.n]));
  items.forEach((i) => {
    if (i.kind !== 'part') return;
    if (!parts.has(i.on)) parts.set(i.on, []);
    parts.get(i.on).push(i);
  });
  for (const [on, list] of parts) {
    if (list.some((p) => p.time !== undefined)) list.sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity) || 0);
    list.forEach((p, k) => numbers.set(p.id, own.has(on) ? `${own.get(on)}.${k + 1}` : k + 1));
  }
  return { parts, numbers };
}

/** What lights up with a part: it, its picture, its wires, and the nodes at the other end of those. inside is the collage that it is in, for one on another board. */
export function connectedTo(items, id, inside = null) {
  const part = items.find((i) => i.id === id);
  if (!part && !inside) return new Set();
  const known = new Map(items.map((i) => [i.id, i]));
  const lit = new Set([id, part ? part.on : inside]);
  for (const wire of items) {
    if (wire.kind !== 'wire' || ![wire.from, wire.to, wire.fromPin].includes(id)) continue;
    const other = known.get(wire.to === id ? wire.from : wire.to);
    if (!other) continue;
    lit.add(wire.id);
    lit.add(other.id);
    if (other.on) lit.add(other.on);
  }
  return lit;
}
