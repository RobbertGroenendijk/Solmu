import { departmentOf, flagName } from '../config.js';
import { departmentIdOf, flagOf, labelOf, mergedOf, mergesOf, needs, nodeOf, ownerOf, placeOf, seenFrom, splitKey, titleOf } from './graph.js';

/** The wires behind a visualiser, as if they started where a wire into it does: [[graph, wire]]. */
const passedOn = (graph, { from, to }) => seenFrom(graph, to).flatMap(([g, key]) => {
  const start = `${key.slice(0, key.length - to.length)}${from}`;
  return g.wires.filter((w) => w.from === key).map((w) => [g, { ...w, from: start }]);
});

/** The nodes right after a node in its own graph, looking past visualisers and notify nodes. */
const nextTo = (graph, id) => graph.wires.filter((w) => splitKey(w.from).card === id).map((w) => nodeOf(graph, splitKey(w.to).card))
  .flatMap((n) => (n.kind === 'chart' ? nextTo(graph, n.id) : n.kind === 'notify' ? [] : [n]));

/**
 * The tasks that depend directly on a task or on one of its sub-tasks, with the wires that lead there.
 * The last work inside a task also counts for whatever comes after that task.
 * Merge nodes carry this into other networks. Each result has the graph it is in, since that can be another one.
 */
export function downstreamOf(graph, id) {
  const found = new Map();
  const reach = (g, wire) => {
    const target = splitKey(wire.to).card;
    if (splitKey(wire.from).card === target) return;
    const node = nodeOf(g, target);
    // A visualiser passes on what is wired into it.
    if (node.kind === 'chart') { passedOn(g, wire).forEach(([h, w]) => reach(h, w)); return; }
    if (node.kind === 'done' || node.kind === 'notify') return; // Nobody works on these.
    const place = placeOf(g, target);
    if (!found.has(place)) found.set(place, { graph: g, node, wires: [] });
    found.get(place).wires.push(wire);
  };
  const collect = (g, isFrom) => g.wires.filter((w) => isFrom(w.from)).forEach((w) => reach(g, w));
  for (const [g, key] of seenFrom(graph, id)) collect(g, (from) => from === key || from.startsWith(`${key}/`));
  // The message is about the source, not about everything that is merged with it.
  const across = (merges) => merges.forEach((m) => mergedOf(m.graph, m.id).filter((s) => m.via.includes(s.key)).forEach((via) => {
    seenFrom(m.graph, m.id).forEach(([g, key]) => g.wires.filter((w) => w.from === key || w.from === `${key}/${via.key}`).forEach((w) => reach(g, { ...w, via })));
  }));
  across(mergesOf(graph, id));
  const { context } = graph;
  const next = nextTo(graph, id);
  const isLast = nodeOf(graph, id).kind === 'work' && (!next.length || next.some((n) => n.kind === 'done'));
  if (!context) {
    // The last work also counts for whatever waits for the whole request.
    if (isLast) across(mergesOf(graph, graph.nodes.find((n) => n.kind === 'request').id, false));
    return [...found.values()];
  }
  const beyond = isLast ? downstreamOf(context.outer, context.id) : [];
  return [...found.values(), ...beyond.filter((d) => !found.has(placeOf(d.graph, d.node.id)))];
}

/** The owners of what a task's wires lead to, once each. */
export function ownersOf({ graph, wires }) {
  const owners = wires.map((w) => ownerOf(graph, w.to)).filter(Boolean);
  return [...new Map(owners.map((o) => [(o.name || o.slack).toLowerCase(), o])).values()];
}

const withDepartment = (graph, node) => {
  const name = node.name || 'Untitled';
  const id = node.kind === 'work' && departmentIdOf(graph, node.id);
  const department = id && departmentOf(id).name;
  return department && department !== name ? `${name} (${department})` : name;
};

const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

const flagFrom = (graph, { from, via }) => (via ? flagOf(via.graph, via.id) : flagOf(graph, from));

function lineFor(graph, wire) {
  const { from, to, via } = wire;
  const flag = flagOf(graph, to);
  const name = labelOf(graph, to);
  let effect = `${name} is ${flagName(flag).toLowerCase()}.`;
  if (flag === 'ready') effect = `${name} can start now.`;
  if (flag === 'todo') {
    const waits = needs(graph, to);
    if (waits.length) effect = `${name} still needs ${list(waits)}.`;
  }
  // A request has no progress to report.
  if (nodeOf(graph, splitKey(from).card).kind === 'request') return `- ${effect}`;
  return `- ${via ? via.name : labelOf(graph, from)} is ${flagName(flagFrom(graph, wire)).toLowerCase()}. ${effect}`;
}

/** The text for everyone directly downstream of a task, as things stand now. */
export function messageFor(graph, id) {
  const node = nodeOf(graph, id);
  const request = titleOf(graph.context?.root || graph);
  const heading = node.kind === 'request' && !graph.context ? `New request: ${request}` : `${request}: update from ${withDepartment(graph, node)}`;
  const parts = downstreamOf(graph, id).map((d) => {
    const other = titleOf(d.graph.context?.root || d.graph);
    // Work that is finished on both ends is old news, unless there is nothing else to say.
    const open = d.wires.filter((w) => flagFrom(d.graph, w) !== 'done' || flagOf(d.graph, w.to) !== 'done');
    const wires = open.length ? open : d.wires;
    const owners = ownersOf({ graph: d.graph, wires }).filter((o) => o.name);
    return [
      `${withDepartment(d.graph, d.node)}${(d.graph.context?.root || d.graph).id === (graph.context?.root || graph).id ? '' : `, in ${other}`}`,
      ...(owners.length ? [`For ${list(owners.map((o) => o.name))}`] : []),
      ...wires.map((w) => lineFor(d.graph, w)),
    ].join('\n');
  });
  return [heading, ...parts].join('\n\n');
}
