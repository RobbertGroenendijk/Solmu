// How the concepts on a board stand. The nodes are put in a graph like those of the task graph, so that statuses follow the very same
// rules: a node is a task, the marked parts of a picture are its sub-tasks, and a wire means that one comes after the other.
//
// Every board runs from a start to a done node. They keep themselves on either side of all the others, and are only kept with the rest
// (as items with those ids) from when you put them somewhere yourself.
import { tidyApprovals } from '../../lib/approval-tasks.js';
import { MAIN, addWires, emptyGraph, splitKey, wireProblem as loopProblem } from '../../lib/graph.js';
import { toGrid } from '../../lib/layout.js';
import { ENDS, ENDS_SIZE, cornerOf, isEnd, isNode, partsOf, titleOf, widthOf } from './cards.js';

const ASIDE = 100; // Between the ends and the other nodes.

/** All items, with the start and done nodes. */
export function withEnds(items) {
  const lacking = ENDS.filter((id) => !items.some((i) => i.id === id));
  if (!lacking.length) return items;
  const rects = items.filter((i) => isNode(i) && !isEnd(i)).map((i) => ({ ...cornerOf(i), w: widthOf(i), h: i.h + 60 }));
  const [l, r] = rects.length ? [Math.min(...rects.map((i) => i.x)), Math.max(...rects.map((i) => i.x + i.w))] : [-200, 200];
  const [t, b] = rects.length ? [Math.min(...rects.map((i) => i.y)), Math.max(...rects.map((i) => i.y + i.h))] : [0, 0];
  const y = toGrid((t + b - ENDS_SIZE.h) / 2);
  const x = { start: toGrid(l - ASIDE - ENDS_SIZE.w), done: toGrid(r + ASIDE) };
  return [...items, ...lacking.map((id) => ({ id, kind: id, x: x[id], y, ...ENDS_SIZE }))];
}
/** What is kept, with those ends that are among ids. For when you move one that kept itself aside. */
export const keepingEnds = (kept, all, ids) => { const more = all.filter((i) => isEnd(i) && ids.has(i.id) && !kept.some((k) => k.id === i.id)); return more.length ? [...kept, ...more] : kept; };

const nodeOf = (known, id) => known.get(id)?.on || id;
/** Where an item is in the graph: a node by its id, and a part as a sub-task of its picture. */
export const keyOf = (item) => (item.kind === 'part' ? `${item.on}/${item.id}` : item.on || item.id);

/** Items (with the ends) as a graph of tasks. Wires that would close a circle don't count: older boards can have those. */
export function flowOf(items) {
  const known = new Map(items.map((i) => [i.id, i]));
  const { parts } = partsOf(items);
  const taskOf = (i, kind = 'work') => ({ id: i.id, key: i.id, kind, name: titleOf(i), status: i.status || 'todo', department: i.department || null, forApproval: i.forApproval, approved: i.approved });
  const nodes = items.filter(isNode).map((i) => {
    if (isEnd(i)) return taskOf(i, i.kind);
    if (i.kind === 'approval') return { ...taskOf(i, 'approval'), name: i.name || '', approvers: i.approvers, need: i.need, approvals: i.approvals };
    const inside = parts.has(i.id) && emptyGraph('', i.id);
    return { ...taskOf(i), ...(inside ? { inside: { ...inside, nodes: [...inside.nodes, ...parts.get(i.id).map((p) => taskOf(p))] } } : {}) };
  });
  return addWires({ id: MAIN, nodes, wires: [] }, items.filter((i) => i.kind === 'wire' && nodeOf(known, i.from) !== nodeOf(known, i.to)).map((w) => ({ id: w.id, from: keyOf(known.get(w.from)), to: keyOf(known.get(w.to)) })));
}

/** Takes away approvals of what was opened again, or is gone. For after every change. */
export function tidied(items) {
  if (!items.some((i) => i.approvals || i.approved)) return items;
  const { nodes } = tidyApprovals(flowOf(withEnds(items)));
  const now = new Map([...nodes, ...nodes.flatMap((n) => n.inside?.nodes || [])].map((n) => [n.id, n]));
  const isStale = (i) => ['approvals', 'approved'].some((field) => i[field] && i[field] !== now.get(i.id)?.[field]);
  return items.some(isStale) ? items.map((i) => { if (!isStale(i)) return i; const { approvals, approved, ...rest } = i; const n = now.get(i.id); return { ...rest, ...(n?.approvals ? { approvals: n.approvals } : {}), ...(n?.approved ? { approved: n.approved } : {}) }; }) : items;
}

/**
 * Which end of a new wire comes first: [from, to]. That is the one you pull from, but nothing comes before the start or after done, a
 * part of a picture is always where a wire comes from, and what you pull from the left or top of a node comes before it.
 */
export function inOrder(known, a, b) {
  const [first, last] = [known.get(a.id)?.kind, known.get(b.id)?.kind];
  if (first === 'start' || last === 'done') return [a, b];
  if (first === 'done' || last === 'start') return [b, a];
  if (first === 'part') return [a, b];
  if (last === 'part') return [b, a];
  return ['left', 'top'].includes(a.side) && !['left', 'top'].includes(b.side) ? [b, a] : [a, b];
}

/** Why a wire can't go from one to the other, or null. Items are with the ends. */
export function wireProblem(items, from, to) {
  const known = new Map(items.map((i) => [i.id, i]));
  if (!known.has(from) || !known.has(to)) return 'There is nothing to connect.';
  const [a, b] = [nodeOf(known, from), nodeOf(known, to)];
  if (a === b) return 'That is the same node. Connect it to another one.';
  if (isEnd(known.get(a)) && isEnd(known.get(b))) return 'Put a concept in between.';
  if (a === 'done') return 'Nothing can come after the done node.';
  if (b === 'start') return 'Nothing can come before the start.';
  if (items.some((i) => i.kind === 'wire' && ((i.from === from && i.to === to) || (i.from === to && i.to === from)))) return 'These are connected already.';
  return loopProblem(flowOf(items), keyOf(known.get(from)), keyOf(known.get(to)));
}

/** Turns a wire around, so that the other end comes first. */
export const turned = (wire) => { const { from, to, fromSide, toSide, ...rest } = wire; return { ...rest, from: to, to: from, ...(toSide ? { fromSide: toSide } : {}), ...(fromSide ? { toSide: fromSide } : {}) }; };

/** Nodes that nothing is wired to still come after the start and lead to done: [{ id, from, to }]. An approval only does with something before it. */
export function looseIn({ nodes, wires }) {
  const [after, before] = [new Set(wires.map((w) => splitKey(w.to).card)), new Set(wires.map((w) => splitKey(w.from).card))];
  return nodes.filter((n) => n.kind === 'work' || (n.kind === 'approval' && after.has(n.id))).flatMap(({ id }) => [...(after.has(id) ? [] : [{ id: `${id} in`, from: 'start', to: id }]), ...(before.has(id) ? [] : [{ id: `${id} out`, from: id, to: 'done' }])]);
}
