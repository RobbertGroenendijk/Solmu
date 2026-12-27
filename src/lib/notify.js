import { departmentOf, flagName } from '../config.js';
import { departmentIdOf, flagOf, labelOf, needs, nodeOf, ownerOf, splitKey, titleOf } from './graph.js';

/**
 * The tasks that depend directly on a task or on one of its sub-tasks, with the wires that lead there.
 * The last work inside a task also counts for whatever comes after that task.
 * Each result has the graph it is in, since that can be a level up.
 */
export function downstreamOf(graph, id) {
  const found = new Map();
  const collect = (g, isFrom) => {
    for (const wire of g.wires) {
      const target = splitKey(wire.to).card;
      if (!isFrom(wire.from) || splitKey(wire.from).card === target) continue;
      const node = nodeOf(g, target);
      if (node.kind === 'done') continue; // Nobody works on the done node.
      if (!found.has(target)) found.set(target, { graph: g, node, wires: [] });
      found.get(target).wires.push(wire);
    }
  };
  collect(graph, (from) => splitKey(from).card === id);
  const { context } = graph;
  if (!context) return [...found.values()];
  collect(context.outer, (from) => from === `${context.id}/${id}`);
  const next = graph.wires.filter((w) => splitKey(w.from).card === id);
  const isLast = nodeOf(graph, id).kind === 'work' && (!next.length || next.some((w) => nodeOf(graph, splitKey(w.to).card).kind === 'done'));
  const beyond = isLast ? downstreamOf(context.outer, context.id) : [];
  return [...found.values(), ...beyond.filter((d) => !found.has(d.node.id))];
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

function lineFor(graph, { from, to }) {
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
  return `- ${labelOf(graph, from)} is ${flagName(flagOf(graph, from)).toLowerCase()}. ${effect}`;
}

/** The text for everyone directly downstream of a task, as things stand now. */
export function messageFor(graph, id) {
  const node = nodeOf(graph, id);
  const request = titleOf(graph.context?.root || graph);
  const heading = node.kind === 'request' && !graph.context ? `New request: ${request}` : `${request}: update from ${withDepartment(graph, node)}`;
  const parts = downstreamOf(graph, id).map((d) => {
    // Work that is finished on both ends is old news, unless there is nothing else to say.
    const open = d.wires.filter((w) => flagOf(d.graph, w.from) !== 'done' || flagOf(d.graph, w.to) !== 'done');
    const wires = open.length ? open : d.wires;
    const owners = ownersOf({ graph: d.graph, wires }).filter((o) => o.name);
    return [
      withDepartment(d.graph, d.node),
      ...(owners.length ? [`For ${list(owners.map((o) => o.name))}`] : []),
      ...wires.map((w) => lineFor(d.graph, w)),
    ].join('\n');
  });
  return [heading, ...parts].join('\n\n');
}
