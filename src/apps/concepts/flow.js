// How the concepts on a board stand. The nodes are put in a graph like those of the task graph, so that statuses follow the very same
// rules: a node is a task, the marked parts of a picture are its sub-tasks, and a wire means that one comes after the other.
//
// Every board runs from a start to a done node. They keep themselves on either side of all the others, and are only kept with the rest
// (as items with those ids) from when you put them somewhere yourself.
import { tidyApprovals } from '../../lib/approval-tasks.js';
import { MAIN, addWires, partsOf as splitInto, splitKey, wireProblem as graphProblem } from '../../lib/graph.js';
import { toGrid } from '../../lib/layout.js';
import { ENDS, ENDS_SIZE, HUB, cornerOf, insideOf, isBox, isEnd, isHub, isNode, isSet, partsOf, nameOf, widthOf } from './cards.js';
import { changeAt, keyIn, keyOf } from './nest.js';
import { carries, leadsTo, picturesIn } from './sets.js';
import { fitted, makeHub, makeWire, withoutLoose } from './items.js';

const ASIDE = 100; // Between the ends and the other nodes.

/** All items, with the start and done nodes. */
export function withEnds(items) {
  const lacking = ENDS.filter((id) => !items.some((i) => i.id === id));
  if (!lacking.length) return items;
  const rects = items.filter((i) => (isNode(i) && !isEnd(i)) || isBox(i)).map((i) => ({ ...cornerOf(i), w: widthOf(i), h: i.h + 60 }));
  const [l, r] = rects.length ? [Math.min(...rects.map((i) => i.x)), Math.max(...rects.map((i) => i.x + i.w))] : [-200, 200];
  const [t, b] = rects.length ? [Math.min(...rects.map((i) => i.y)), Math.max(...rects.map((i) => i.y + i.h))] : [0, 0];
  const y = toGrid((t + b - ENDS_SIZE.h) / 2);
  const x = { start: toGrid(l - ASIDE - ENDS_SIZE.w), done: toGrid(r + ASIDE) };
  return [...items, ...lacking.map((id) => ({ id, kind: id, x: x[id], y, ...ENDS_SIZE }))];
}
/** What is kept, with those ends that are among ids. For when you move one that kept itself aside. */
export const keepingEnds = (kept, all, ids) => { const more = all.filter((i) => isEnd(i) && ids.has(i.id) && !kept.some((k) => k.id === i.id)); return more.length ? [...kept, ...more] : kept; };

const nodeOf = (known, id) => known.get(id)?.on || id;

/** Where a wire starts in the graph. The pins of a collage and of a collage split node are for something on another board. */
export function startOf(wire, items) {
  const from = items.find((i) => i.id === wire.from);
  if (!wire.fromPin) return keyOf(from);
  return ['collage', 'spread'].includes(from.kind) ? keyIn(items, wire.fromPin) || from.id : `${wire.from}/${wire.fromPin}`;
}
/** What a merge node is called without a name of its own. */
const mergeName = ({ sources }, known) => (sources.length > 1 ? `Merge of ${sources.length} concepts` : (known.has(sources[0]) && nameOf(known.get(sources[0]))) || 'Merge');

/**
 * Items (with the ends) as a graph of tasks. Wires that would close a circle don't count: older boards can have those. What is inside a
 * collage is a graph in its task, along with the items that are for the collage as a whole.
 */
export function flowOf(items, id = MAIN) {
  const known = new Map(items.map((i) => [i.id, i]));
  const { parts } = partsOf(items);
  const remarks = new Map(items.filter((i) => i.kind === 'remark' && i.comments).map((i) => [i.on, i.comments]));
  const taskOf = (i, kind = 'work') => ({ id: i.id, key: i.id, kind, name: nameOf(i), status: i.status || 'todo', department: i.department || null, description: [i.about, i.text, i.url, ...(i.colors || []).map((c) => `${c.name || ''} ${c.color}`)].filter(Boolean).join(' '), comments: i.comments || remarks.get(i.id), forApproval: i.forApproval, approved: i.approved });
  const nodes = items.filter(isNode).map((i) => {
    if (isEnd(i)) return { ...taskOf(i, i.kind), ...(i.kind === 'start' ? { name: 'Concept graph' } : {}) }; // That is what the board goes by.
    if (isHub(i)) return { ...taskOf(i, i.kind), name: i.name || (i.kind === 'merge' ? mergeName(i, known) : ''), approvers: i.approvers, need: i.need, approvals: i.approvals, ...(i.sources ? { sources: i.sources } : {}) };
    if (isSet(i)) return { ...taskOf(i, 'combine'), name: i.name || nameOf(i) };
    if (i.kind === 'request') return { ...taskOf(i), status: i.task ? 'done' : 'todo' }; // Whether there is a task is all that matters here.
    if (!i.inside && !parts.has(i.id)) return taskOf(i);
    const inside = flowOf(withEnds(i.inside || []), i.id);
    return { ...taskOf(i), inside: { ...inside, nodes: [...inside.nodes, ...(parts.get(i.id) || []).map((p) => taskOf(p))] } };
  });
  return addWires({ id, nodes, wires: [] }, items.filter((i) => i.kind === 'wire' && nodeOf(known, i.from) !== nodeOf(known, i.to)).map((w) => ({ id: w.id, from: startOf(w, items), to: keyOf(known.get(w.to)) })).filter((w) => w.from.split('/')[0] !== w.to.split('/')[0]));
}

/** Takes away what no longer holds, after a change: approvals of what was opened again, and wires from a split node for what it lost. */
export function tidied(all) {
  const items = withoutLoose(all);
  // Wires from pictures that are not in their collage any more.
  const isGone = (i) => i.kind === 'wire' && i.fromPin && items.some((o) => o.id === i.from && o.kind === 'spread') && !picturesIn(items, i.from).some((p) => p.id === i.fromPin);
  if (items.some(isGone)) return tidied(items.filter((i) => !isGone(i)));
  const [hasSplit, hasApproval] = [items.some((i) => i.kind === 'split'), items.some((i) => i.approvals || i.approved)];
  if (!hasSplit && !hasApproval) return items;
  const flow = flowOf(withEnds(items));
  const isLost = (i) => i.kind === 'wire' && i.fromPin && flow.nodes.some((n) => n.id === i.from && n.kind === 'split' && !splitInto(flow, n.id).some((s) => s.key === i.fromPin));
  // One split node can be wired to another, so look again.
  if (hasSplit && items.some(isLost)) return tidied(items.filter((i) => !isLost(i)));
  if (!hasApproval) return items;
  const { nodes } = tidyApprovals(flow);
  const now = new Map([...nodes, ...nodes.flatMap((n) => n.inside?.nodes.filter((o) => !isEnd(o)) || [])].map((n) => [n.id, n]));
  const isStale = (i) => ['approvals', 'approved'].some((field) => i[field] && i[field] !== now.get(i.id)?.[field]);
  return items.some(isStale) ? items.map((i) => { if (!isStale(i)) return i; const { approvals, approved, ...rest } = i; const n = now.get(i.id); return { ...rest, ...(n?.approvals ? { approvals: n.approvals } : {}), ...(n?.approved ? { approved: n.approved } : {}) }; }) : items;
}

/**
 * Which end of a new wire comes first: [from, to]. Some only have one way to go: nothing comes before the start or a merge node, or
 * after done, list items and the pins of a merge or split node are where wires start, and the pins of a combine node are where they
 * end, like a split node as a whole. Otherwise it is the one you pull from, but what you pull from the left comes before it.
 */
export function inOrder(known, a, b) {
  const kindOf = (end) => known.get(end.id)?.kind;
  const isLast = (end) => kindOf(end) === 'done' || Boolean(end.isIn) || (['split', 'spread'].includes(kindOf(end)) && !end.pin);
  const isFirst = (end) => ['start', 'part', 'merge'].includes(kindOf(end)) || (Boolean(end.pin) && !end.isIn);
  if (kindOf(a) === 'start' || kindOf(b) === 'done') return [a, b];
  if (kindOf(a) === 'done' || kindOf(b) === 'start') return [b, a];
  if (isLast(a) !== isLast(b)) return isLast(a) ? [b, a] : [a, b];
  if (isFirst(a) !== isFirst(b)) return isFirst(a) ? [a, b] : [b, a];
  if (isFirst(a)) return [a, b];
  return a.side === 'left' && b.side !== 'left' ? [b, a] : [a, b];
}

/** Why a wire can't go from one to the other, or null. They are pins, or ids. Items are with the ends. */
export function wireProblem(items, first, last) {
  const [{ id: from, pin }, { id: to }] = [first, last].map((end) => (typeof end === 'string' ? { id: end } : end));
  const known = new Map(items.map((i) => [i.id, i]));
  if (!known.has(from) || !known.has(to)) return 'There is nothing to connect.';
  const [a, b] = [nodeOf(known, from), nodeOf(known, to)];
  if (a === b) return 'That is the same node. Connect it to another one.';
  if (isEnd(known.get(a)) && isEnd(known.get(b))) return 'Put a concept in between.';
  if (known.get(from).kind === 'split' && !pin) return known.get(to).kind === 'split' ? 'Pull the wire from one of the pins in the list.' : 'Pull the wire from one of the pins in the list of the split node.';
  if (known.get(from).kind === 'spread' && !pin) return 'Pull the wire from the pin of one of the images.';
  if (isSet(known.get(to)) && !carries(items, { id: from, pin })) return 'Only images and collages can go in here.';
  if (known.get(to).kind === 'spread' && (pin || !['collage', 'gather'].includes(known.get(from).kind))) return 'Wire a collage into this node.';
  if (items.some((i) => i.kind === 'wire' && ((i.from === from && i.to === to && i.fromPin === pin) || (i.from === to && i.to === from)))) return 'These are connected already.';
  if (known.get(to).kind === 'spread' && items.some((i) => i.kind === 'wire' && i.to === to)) return 'It has a collage already. Remove that wire first.';
  if (items.some(isSet) && leadsTo(items, b, a)) return 'That would make a loop.';
  const flow = flowOf(items);
  const start = startOf({ from, fromPin: pin }, items);
  return start.split('/')[0] === b ? 'That is the same node. Connect it to another one.' : graphProblem(flow, start, keyOf(known.get(to)));
}

/** Leads all wires into a node through a new combine node. */
export function combined(items, id) {
  const into = items.filter((i) => i.kind === 'wire' && i.to === id);
  const { x, y } = cornerOf(items.find((i) => i.id === id));
  const hub = makeHub('combine', insideOf('combine', { x: x - HUB - ASIDE, y }));
  return { id: hub.id, items: [...items.map((i) => { if (!into.includes(i)) return i; const { toSide, ...wire } = i; return { ...wire, to: hub.id }; }), hub, makeWire({ id: hub.id }, { id })] };
}

/** Connects what was on either side of combine and split nodes, for when those are deleted. */
export function bridged(items, ids) {
  const between = items.filter((i) => ids.has(i.id) && ['combine', 'split', 'gather', 'spread'].includes(i.kind));
  return between.reduce((all, hub) => {
    const [into, out] = [all.filter((i) => i.kind === 'wire' && i.to === hub.id), all.filter((i) => i.kind === 'wire' && i.from === hub.id)];
    const known = new Map(all.map((i) => [i.id, i]));
    const news = out.flatMap((o) => {
      const end = { id: o.to, ...(o.toSide ? { side: o.toSide } : {}) };
      // Straight from what the pin was for. That can be inside a collage.
      const [source] = into;
      if (hub.kind === 'split' && known.has(o.fromPin)) return [[{ id: o.fromPin }, end]];
      if (o.fromPin && source) return [[{ id: source.from, ...(known.get(source.from)?.inside ? { pin: o.fromPin } : {}) }, end]];
      return into.map((i) => [{ id: i.from, ...(i.fromPin ? { pin: i.fromPin } : i.fromSide ? { side: i.fromSide } : {}) }, end]);
    }).filter(([a, b]) => known.has(a.id) && !ids.has(a.id) && !ids.has(b.id));
    const bare = all.filter((i) => i !== hub && !into.includes(i) && !out.includes(i));
    return news.reduce((list, [a, b]) => (wireProblem(withEnds(list), a, b) ? list : [...list, makeWire(a, b)]), bare);
  }, items);
}

/** Turns a wire around, so that the other end comes first. */
export const turned = (wire) => { const { from, to, fromSide, toSide, ...rest } = wire; return { ...rest, from: to, to: from, ...(toSide ? { fromSide: toSide } : {}), ...(fromSide ? { toSide: fromSide } : {}) }; };

/** Nodes that nothing is wired to still come after the start and lead to done: [{ id, from, to }]. An approval, combine or split node only does with something before it. */
export function looseIn({ nodes, wires }) {
  const [after, before] = [new Set(wires.map((w) => splitKey(w.to).card)), new Set(wires.map((w) => splitKey(w.from).card))];
  return nodes.filter((n) => n.kind === 'work' || (['approval', 'combine', 'split'].includes(n.kind) && after.has(n.id))).flatMap(({ id }) => [...(after.has(id) ? [] : [{ id: `${id} in`, from: 'start', to: id }]), ...(before.has(id) ? [] : [{ id: `${id} out`, from: id, to: 'done' }])]);
}

/** Changes the board at the end of a path, and takes away what no longer holds there and on the boards around it. */
export const edited = (items, path, fn) => changeAt(items, path, fn, { fit: fitted, tidy: tidied });
