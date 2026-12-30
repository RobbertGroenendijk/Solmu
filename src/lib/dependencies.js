// What a task waits for and what waits for it, as lists to read and change. The rules themselves are in graph.js.
import { boardsOf, flagOf, flowOf, isEnd, labelOf, locate, mergedOf, mergesOf, nodeOf, passesOn, pathOf, splitKey, placeOf, rootOf, seenFrom, sourcesOf, titleOf, trailOf } from './graph.js';

/** Nodes nobody works on, so what counts is what is behind them. A milestone and an approval do count. */
const isBetween = (node) => (passesOn(node) && !['milestone', 'approval'].includes(node.kind)) || node.kind === 'merge';

/** The wires that start at a node as a whole, in its own graph and further out: like sourcesOf(), the other way around. */
const targetsOf = (graph, id, isFrom = (from, key) => from === key) => seenFrom(graph, id).flatMap(([g, key]) => g.wires
  .filter((w) => isFrom(w.from, key)).map((wire) => ({ graph: g, key: wire.to, wire, path: pathOf(g) })));

/** Turns wires into entries, once for each node. `add` puts one in the list, unless it is there already. */
function collect(graph, id) {
  const list = [];
  const seen = new Set([placeOf(graph, id)]);
  const add = (there, key, { wire, path, why } = {}) => {
    const at = locate(there, key);
    const node = nodeOf(at.graph, at.id);
    const place = placeOf(at.graph, at.id);
    // The ends of a board are not work, so they only show on the board itself.
    if (!node || isEnd(node) || seen.has(place)) return null;
    seen.add(place);
    const where = pathOf(at.graph).join('/') === pathOf(graph).join('/') ? null : `in ${titleOf(at.graph)}`;
    const { card, sub } = splitKey(at.id);
    const through = sub ? `through “${labelOf(at.graph, card)}”` : null; // One task on a merge or split node.
    list.push({
      place, graph: at.graph, id: card, kind: node.kind, name: labelOf(there, key), wire: wire || null, path: path || null,
      about: [where, why, through].filter(Boolean).join(', '), flag: node.kind === 'notify' ? null : flagOf(at.graph, at.id),
    });
    return { ...at, node };
  };
  return { list, add };
}

/**
 * What a task depends on: [{ place, graph, id, kind, name, about, flag, wire, path }]. wire and path say which wire to
 * remove from which board. Without them it is indirect: through another node, or because a task around it waits.
 */
export function dependsOn(graph, id) {
  const { list, add } = collect(graph, id);
  const behind = (g, nodeId, why) => {
    const node = nodeOf(g, nodeId);
    if (node.kind === 'merge') {
      // One with a single source already goes by the name of that source.
      const merged = mergedOf(g, nodeId).filter((m) => !m.missing);
      if (merged.length > 1) merged.forEach((m) => add(m.graph, m.id, { why }));
      return;
    }
    sourcesOf(g, nodeId).forEach((s) => next(add(s.graph, s.key, { why })));
  };
  const next = (found) => { if (found && isBetween(found.node)) behind(found.graph, found.id, `through “${labelOf(found.graph, found.id)}”`); };
  sourcesOf(graph, id).forEach((s) => next(add(s.graph, s.key, s)));
  for (let { context } = graph; context; context = context.outer.context) {
    const why = `for all of “${labelOf(context.outer, context.id)}”`;
    sourcesOf(context.outer, context.id).forEach((s) => next(add(s.graph, s.key, { why })));
  }
  return list;
}

/** What depends on a task, in the same form. */
export function neededBy(graph, id) {
  const { list, add } = collect(graph, id);
  const next = (found) => {
    if (!found || !isBetween(found.node)) return;
    const why = `through “${labelOf(found.graph, found.id)}”`;
    targetsOf(found.graph, found.id, found.node.kind === 'split' ? (from, at) => from.startsWith(`${at}/`) : undefined).forEach((t) => next(add(t.graph, t.key, { why })));
  };
  const merged = (g, nodeId) => {
    const { key } = nodeOf(g, nodeId);
    mergesOf(g, nodeId, false).forEach((m) => targetsOf(m.graph, m.id, (from, at) => from === at || from === `${at}/${key}`)
      .forEach((t) => next(add(t.graph, t.key, { why: `through a ${m.kind} node` }))));
  };
  targetsOf(graph, id).forEach((t) => next(add(t.graph, t.key, t)));
  merged(graph, id);
  for (let { context } = graph; context; context = context.outer.context) {
    const why = `waits for all of “${labelOf(context.outer, context.id)}”`;
    targetsOf(context.outer, context.id).forEach((t) => next(add(t.graph, t.key, { why })));
  }
  return list;
}

/** Everything that can be reached from a place in the flow. */
function reach(next, start) {
  const seen = new Set();
  const stack = [start];
  while (stack.length) {
    const here = stack.pop();
    if (seen.has(here)) continue;
    seen.add(here);
    stack.push(...(next.get(here) || []));
  }
  return seen;
}

const keyFrom = (graph, id) => [...pathOf(graph), id].join('/');

/**
 * The tasks, milestones and approvals in the project that a task can be wired to: [{ graph, id, name, trail, key }]. `side` is 'in'
 * for what can come before it, and 'out' for what can come after it. Those on the same board are first. Leaves out what
 * is wired already, and what would make a task wait for itself.
 */
export function canLink(graph, id, side) {
  const root = rootOf(graph);
  const { next } = flowOf(root);
  let flow = next;
  if (side === 'out') {
    flow = new Map();
    next.forEach((places, from) => places.forEach((to) => (flow.has(to) ? flow.get(to).push(from) : flow.set(to, [from]))));
  }
  const me = placeOf(graph, id);
  const closed = reach(flow, side === 'in' ? `${me}:in` : `${me}:out`);
  const mine = keyFrom(graph, id);
  const boards = boardsOf(root);
  const here = pathOf(graph).join('/');
  const isHere = (g) => pathOf(g).join('/') === here;
  return [...boards.filter(isHere), ...boards.filter((g) => !isHere(g))].flatMap((g) => g.nodes
    .filter((n) => ['work', 'milestone', 'approval'].includes(n.kind) && !closed.has(`${placeOf(g, n.id)}:${side === 'in' ? 'out' : 'in'}`))
    .map((n) => ({ graph: g, id: n.id, name: labelOf(g, n.id), trail: trailOf(g), key: n.key, isHere: isHere(g), at: keyFrom(g, n.id) })))
    .filter((t) => !isWired(root, side === 'in' ? [t.at, mine] : [mine, t.at]));
}
/** Whether a wire is there already, on the innermost board that has both ends. */
function isWired(root, [from, to]) {
  const [a, b] = [from.split('/'), to.split('/')];
  let depth = 0;
  while (depth < a.length - 1 && depth < b.length - 1 && a[depth] === b[depth]) depth += 1;
  let board = root;
  for (const step of a.slice(0, depth)) board = nodeOf(board, step).inside;
  const [x, y] = [a.slice(depth).join('/'), b.slice(depth).join('/')];
  return board.wires.some((w) => w.from === x && w.to === y);
}



export { keyFrom };
