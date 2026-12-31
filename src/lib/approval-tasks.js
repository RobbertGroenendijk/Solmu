// Which tasks an approval node is about: those before it with "Include in approval process" ticked, back to the approval
// nodes before it. What is further back was approved there.
import { approvedBy, isApproved, onlyApprovals } from './approval.js';
import { boardOf, boardsOf, editInside, goThrough, locate, mergedOf, nodeOf, once, passesOn, pathOf, placeOf, sourcesOf, rootOf, splitKey, trailOf, flagOf, updateNode } from './graph.js';

/** The tasks to look at for an approval node, the earliest first: [{ graph, id, key, name, trail, flag, path }]. What was cut is left out. */
export const tasksFor = (graph, id) => once(graph, `for approval ${id}`, () => {
  const found = [];
  const seen = new Set();
  const back = function* back(g, nodeId) {
    for (const s of sourcesOf(g, nodeId)) { const place = locate(s.graph, s.key); yield visit(place.graph, place.id); }
    // Only what is first on a board waits by itself for what comes before the task it is inside. The rest comes after that.
    const isFirst = !g.wires.some((w) => w.to === nodeId && nodeOf(g, splitKey(w.from).card)?.kind !== 'start');
    if (g.context && isFirst) yield back(g.context.outer, g.context.id);
  };
  /**
   * What the board of a task has to finish: work that nothing comes after, and what is wired to its end. A merge node that leads
   * nowhere holds nothing up, so what it points at can come after this approval.
   */
  const within = function* within(g) {
    const kindAt = (key) => nodeOf(g, splitKey(key).card)?.kind;
    // Work can go on to a node that leads nowhere itself, such as a milestone at the side.
    const leads = new Set(g.nodes.filter((n) => ['work', 'approval'].includes(n.kind)).map((n) => n.id));
    for (let size = -1; size !== leads.size;) {
      size = leads.size;
      for (const w of g.wires) if (kindAt(w.to) === 'done' || leads.has(splitKey(w.to).card)) leads.add(splitKey(w.from).card);
    }
    const goesOn = new Set(g.wires.filter((w) => kindAt(w.to) !== 'done' && leads.has(splitKey(w.to).card)).map((w) => splitKey(w.from).card));
    const isWired = new Set(g.wires.filter((w) => kindAt(w.to) === 'done').map((w) => splitKey(w.from).card));
    for (const n of g.nodes) if (!goesOn.has(n.id) && (n.kind === 'work' || isWired.has(n.id))) yield visit(g, n.id);
  };
  const visit = function* visit(g, nodeId) {
    const place = placeOf(g, nodeId);
    if (seen.has(place)) return;
    seen.add(place);
    const node = nodeOf(g, nodeId);
    if (node.kind === 'merge') { for (const s of mergedOf(g, nodeId)) if (!s.missing) yield visit(s.graph, s.id); return; }
    if (node.kind === 'approval') return;
    if (passesOn(node)) { yield back(g, nodeId); return; }
    if (node.kind !== 'work') return;
    yield back(g, nodeId);
    if (node.forApproval && flagOf(g, nodeId) !== 'cut') found.push({ graph: g, id: nodeId, key: node.key, name: node.name || 'Untitled task', trail: trailOf(g), flag: flagOf(g, nodeId), path: [...pathOf(g), nodeId] });
    if (node.inside) yield within(boardOf(g, nodeId));
  };
  goThrough(back(graph, id));
  return found;
});

/** People approve finished work. Until then there is nothing to look at. */
export const canApprove = (task) => ['review', 'done'].includes(task.flag);
/** Whether every task on an approval node is approved. Without any, nobody looked at anything, so it is not. */
export const isPassed = (graph, id) => { const tasks = tasksFor(graph, id); return tasks.length > 0 && tasks.every((t) => isApproved(nodeOf(graph, id), t.key)); };
/** The tasks on an approval node that only wait for people. */
export const openFor = (graph, id) => tasksFor(graph, id).filter((t) => canApprove(t) && !isApproved(nodeOf(graph, id), t.key));

const approvalNodes = (graph) => once(rootOf(graph), 'approval nodes', () => boardsOf(rootOf(graph)).flatMap((g) => g.nodes.filter((n) => n.kind === 'approval').map((n) => ({ graph: g, id: n.id, node: n }))));
/** The approval nodes on a board and inside it where someone can approve something: [{ graph, id, node, tasks }]. */
export const toApprove = (graph) => boardsOf(graph).flatMap((g) => g.nodes.filter((n) => n.kind === 'approval')
  .map((node) => ({ graph: g, id: node.id, node, tasks: openFor(g, node.id) }))).filter((a) => a.tasks.length);

/** How the approval of a task stands: { isApproved, on: [{ graph, id, node, by }] }, or null when no approval node lists it. */
export const approvalFor = (graph, key) => once(rootOf(graph), `approval of ${key}`, () => {
  const on = approvalNodes(graph).filter((a) => tasksFor(a.graph, a.id).some((t) => t.key === key)).map((a) => ({ ...a, by: approvedBy(a.node, key) }));
  return on.length ? { isApproved: on.every((a) => isApproved(a.node, key)), on } : null;
});

/**
 * The same for a task with its own approval taken along: { isApproved, on, approved }. On an approval node, only that counts. Null when
 * nobody has to approve it, or did.
 */
export function approvalState(graph, id) {
  const { key, forApproval, approved } = nodeOf(graph, id);
  const listed = forApproval ? approvalFor(graph, key) : null;
  if (listed) return listed;
  const flag = flagOf(graph, id);
  if (approved && canApprove({ flag })) return { isApproved: true, on: [], approved };
  return forApproval && flag !== 'cut' ? { isApproved: false, on: [] } : null;
}
/** Finished tasks on a board and inside it that have to be approved, but that no approval node lists: [{ graph, id, node }]. */
export const toApproveAlone = (graph) => boardsOf(graph).flatMap((g) => g.nodes.filter((n) => n.kind === 'work' && n.forApproval && canApprove({ flag: flagOf(g, n.id) }) && approvalState(g, n.id)?.on.length === 0 && !approvalState(g, n.id).isApproved).map((node) => ({ graph: g, id: node.id, node })));

/** An approval goes away when its task is opened again, or is not up for approval any more. */
export function tidyApprovals(main) {
  const opened = boardsOf(main).flatMap((g) => g.nodes.filter((n) => n.kind === 'work' && n.approved && !canApprove({ flag: flagOf(g, n.id) })).map((n) => [pathOf(g), n.id]));
  const board = opened.reduce((b, [path, id]) => editInside(b, path, (x) => updateNode(x, id, { approved: undefined })), main);
  return approvalNodes(board).filter(({ node }) => node.approvals).reduce((b, { graph, id, node }) => {
    const keys = new Set(tasksFor(graph, id).filter(canApprove).map((t) => t.key));
    const stays = (a) => keys.has(a.task) && node.approvers.some((p) => p.id === a.id);
    return node.approvals.every(stays) ? b : editInside(b, pathOf(graph), (x) => updateNode(x, id, onlyApprovals(node, stays)));
  }, board);
}
