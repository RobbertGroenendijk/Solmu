// A collage node is a board of its own: what is on it is in its `inside`, a list just like that of the board it is on. That board has
// its own start and done nodes, and can have collages again. A path is the ids of the collages that lead to a board, from the outside in.
import { isEnd } from './cards.js';

/** Everything on a board and on those inside it, without the ends of the boards inside. */
export const everyOf = (items) => items.flatMap((i) => (i.inside ? [i, ...everyOf(i.inside).filter((o) => !isEnd(o))] : [i]));
/** The board at the end of a path, or null when it is not there. */
export const listAt = (items, [id, ...rest]) => { if (id === undefined) return items; const inside = items.find((i) => i.id === id)?.inside; return inside ? listAt(inside, rest) : null; };
/** The path to the board that has something on it, or null. */
export function pathTo(items, id) {
  if (items.some((i) => i.id === id)) return [];
  for (const i of items) { const path = i.inside && pathTo(i.inside.filter((o) => !isEnd(o)), id); if (path) return [i.id, ...path]; }
  return null;
}
/** Changes the board at the end of a path. after is done to every collage on the way, and then to the board that it is on. */
export function changeAt(items, [id, ...rest], fn, { fit = (i) => i, tidy = (all) => all } = {}) {
  if (id === undefined) return tidy(fn(items));
  const there = items.find((i) => i.id === id);
  if (!there?.inside) return items;
  const inside = changeAt(there.inside, rest, fn, { fit, tidy });
  return inside === there.inside ? items : tidy(items.map((i) => (i === there ? fit({ ...i, inside }) : i)));
}

/** Where an item is in the graph: a node by its id, and a part as a sub-task of its picture. */
export const keyOf = (item) => (item.kind === 'part' ? `${item.on}/${item.id}` : item.on || item.id);
/** The same for something that can be on a board inside this one. */
export function keyIn(items, id) {
  const path = pathTo(items, id);
  return path && [...path, keyOf(listAt(items, path).find((i) => i.id === id))].join('/');
}

// All boards as one list, in which every item says which collage it is in. Two versions can be put together that way.
const MARK = '@';
export const flat = (items, at = null) => items.flatMap((i) => {
  const { inside, ...rest } = i;
  const own = at ? { ...rest, id: isEnd(i) ? `${at}${MARK}${i.id}` : i.id, in: at } : inside ? rest : i;
  return inside ? [own, ...flat(inside, i.id)] : [own];
});
export function nested(all) {
  const boards = new Map();
  all.forEach((i) => boards.set(i.in, [...(boards.get(i.in) || []), i]));
  const at = (id) => (boards.get(id) || []).map((i) => { const { in: of, ...rest } = i; const own = of ? { ...rest, id: isEnd(i) ? i.id.split(MARK)[1] : i.id } : i; return i.kind === 'collage' ? { ...own, inside: at(i.id) } : own; });
  return at(undefined);
}
