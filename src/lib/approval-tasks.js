// Which tasks an approval node is about: those before it with "Include in approval process" ticked, back to the approval
// nodes before it. What is further back was approved there.
import { boardOf, locate, mergedOf, nodeOf, once, passesOn, pathOf, placeOf, sourcesOf, splitKey, trailOf, flagOf } from './graph.js';

/** The tasks to look at for an approval node, the earliest first: [{ graph, id, name, trail, flag, path }]. */
export const tasksFor = (graph, id) => once(graph, `for approval ${id}`, () => {
  const found = [];
  const seen = new Set();
  const back = (g, nodeId) => {
    sourcesOf(g, nodeId).forEach((s) => { const place = locate(s.graph, s.key); visit(place.graph, place.id); });
    // Only what is first on a board waits by itself for what comes before the task it is inside. The rest comes after that.
    const isFirst = !g.wires.some((w) => w.to === nodeId && nodeOf(g, splitKey(w.from).card)?.kind !== 'start');
    if (g.context && isFirst) back(g.context.outer, g.context.id);
  };
  /** Everything in the board of a task, from what nothing on it comes after. */
  const within = (g) => {
    const goesOn = new Set(g.wires.filter((w) => !['done', 'notify'].includes(nodeOf(g, splitKey(w.to).card)?.kind)).map((w) => splitKey(w.from).card));
    g.nodes.filter((n) => !goesOn.has(n.id)).forEach((n) => visit(g, n.id));
  };
  const visit = (g, nodeId) => {
    const place = placeOf(g, nodeId);
    if (seen.has(place)) return;
    seen.add(place);
    const node = nodeOf(g, nodeId);
    if (node.kind === 'merge') { mergedOf(g, nodeId).filter((s) => !s.missing).forEach((s) => visit(s.graph, s.id)); return; }
    if (node.kind === 'approval') return;
    if (passesOn(node)) { back(g, nodeId); return; }
    if (node.kind !== 'work') return;
    back(g, nodeId);
    if (node.forApproval) found.push({ graph: g, id: nodeId, name: node.name || 'Untitled task', trail: trailOf(g), flag: flagOf(g, nodeId), path: [...pathOf(g), nodeId] });
    if (node.inside) within(boardOf(g, nodeId));
  };
  back(graph, id);
  return found;
});
