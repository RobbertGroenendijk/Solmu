// The cards that pictures and texts are in, as the tasks of the task graph are. A card is only how something looks: what is kept is
// the place of the picture or text itself, and its card goes around it. A text that is written on a picture has no card.
const FILE = /\.(png|jpe?g|webp|gif|avif|svg|heic|bmp)$/i;

/** The title on a card, or what something is called in a list. */
export const titleOf = (item) => (item.name || '').replace(FILE, '').trim() || { image: 'Picture', text: 'Note', part: 'Highlight', stroke: 'Line', wire: 'Wire' }[item.kind];

/**
 * { cards, numbers }. cards has { x, y, w, h, head, unit, side, badge, parts } for the id of every picture and text: how high its
 * title is, how large its letters are, how wide the list at the left is, and the highlights in that list. numbers has the number of
 * each highlight on its picture. Everything grows along with the picture or the letters.
 */
export function cardsOf(items) {
  const parts = new Map();
  const numbers = new Map();
  items.forEach((i) => {
    if (i.kind !== 'part') return;
    if (!parts.has(i.on)) parts.set(i.on, []);
    parts.get(i.on).push(i);
    numbers.set(i.id, parts.get(i.on).length);
  });
  const cards = new Map();
  for (const i of items) {
    if (i.kind === 'image') {
      const list = parts.get(i.id) || [];
      const unit = Math.sqrt(i.w * i.h) / 360;
      const [head, edge] = [40 * unit, 8 * unit];
      const badge = Math.min(26 * unit, i.h / Math.max(1, list.length + 0.2) / 1.25);
      const side = list.length ? badge + 2 * edge : edge;
      cards.set(i.id, { x: i.x - side, y: i.y - head, w: i.w + side + edge, h: i.h + head + edge, head, unit, side, badge, parts: list.map(({ id, color, name }) => ({ id, color, name: name || '' })) });
    } else if (i.kind === 'text' && !i.on) {
      const head = i.size * 1.7;
      cards.set(i.id, { x: i.x, y: i.y - head, w: i.w, h: i.h + head, head, unit: i.size / 20, side: 0, badge: 0, parts: [] });
    }
  }
  return { cards, numbers };
}

/** What lights up with a highlight: it, its picture, its wires, and what those go to with all that is on it. */
export function connectedTo(items, id) {
  const part = items.find((i) => i.id === id);
  if (!part) return new Set();
  const known = new Map(items.map((i) => [i.id, i]));
  const lit = new Set([id, part.on]);
  const there = new Set(); // The cards at the other end.
  for (const wire of items) {
    if (wire.kind !== 'wire' || (wire.from !== id && wire.to !== id)) continue;
    const other = known.get(wire.from === id ? wire.to : wire.from);
    if (!other) continue;
    lit.add(wire.id);
    lit.add(other.id);
    there.add(other.kind === 'image' ? other.id : other.on || other.id);
  }
  items.forEach((i) => { if (there.has(i.id) || there.has(i.on)) lit.add(i.id); });
  return lit;
}
