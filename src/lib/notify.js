import { departmentOf, flagName } from '../config.js';
import { find, flagOf, labelOf, ownerOf, splitKey, titleOf, waitingOn } from './graph.js';

/** The nodes that depend directly on a node or on one of its tasks, with the wires that lead there. */
export function downstreamOf(graph, nodeId) {
  const found = new Map();
  for (const wire of graph.wires) {
    const target = splitKey(wire.to).nodeId;
    if (splitKey(wire.from).nodeId !== nodeId || target === nodeId) continue;
    const { node } = find(graph, target);
    if (node.kind === 'done') continue; // Nobody works on the done node.
    if (!found.has(target)) found.set(target, { node, wires: [] });
    found.get(target).wires.push(wire);
  }
  return [...found.values()];
}

/** The owners of what a node's wires lead to, once each. */
export function ownersOf(graph, { wires }) {
  const owners = wires.map((w) => ownerOf(graph, w.to)).filter(Boolean);
  return [...new Map(owners.map((o) => [(o.name || o.slack).toLowerCase(), o])).values()];
}

const withDepartment = (node) => {
  const name = node.name || 'Untitled';
  const department = node.kind === 'work' ? departmentOf(node.department).name : null;
  return department && department !== name ? `${name} (${department})` : name;
};

const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

function lineFor(graph, { from, to }) {
  const flag = flagOf(graph, to);
  const name = labelOf(graph, to);
  let effect = `${name} is ${flagName(flag).toLowerCase()}.`;
  if (flag === 'ready') effect = `${name} can start now.`;
  if (flag === 'todo') {
    const waits = waitingOn(graph, to);
    if (waits.length) effect = `${name} still needs ${list(waits.map((k) => labelOf(graph, k)))}.`;
  }
  // A request has no progress to report.
  if (find(graph, from).node.kind === 'request') return `- ${effect}`;
  return `- ${labelOf(graph, from)} is ${flagName(flagOf(graph, from)).toLowerCase()}. ${effect}`;
}

/** The text for everyone directly downstream of a node, as things stand now. */
export function messageFor(graph, nodeId) {
  const { node } = find(graph, nodeId);
  const heading = node.kind === 'request' ? `New request: ${titleOf(graph)}` : `${titleOf(graph)}: update from ${withDepartment(node)}`;
  const parts = downstreamOf(graph, nodeId).map((d) => {
    // Work that is finished on both ends is old news, unless there is nothing else to say.
    const open = d.wires.filter((w) => flagOf(graph, w.from) !== 'done' || flagOf(graph, w.to) !== 'done');
    const wires = open.length ? open : d.wires;
    const owners = ownersOf(graph, { wires }).filter((o) => o.name);
    return [
      withDepartment(d.node),
      ...(owners.length ? [`For ${list(owners.map((o) => o.name))}`] : []),
      ...wires.map((w) => lineFor(graph, w)),
    ].join('\n');
  });
  return [heading, ...parts].join('\n\n');
}
