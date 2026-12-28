// Notify nodes. They listen to what is wired into them, and collect the changes that someone should hear about.
//
// A wire into a notify node remembers in `seen` which flag people were last told about. A change is waiting to
// be sent when the flag is different now and the node listens for that. So a flag that goes back again before
// anything was sent, by hand or with undo, leaves nothing behind.
import { TRIGGERS, departmentOf, flagName } from '../config.js';
import { cutReason, departmentIdOf, flagOf, linkGraphs, networksOf, nodeOf, placeOf, sourcesOf, titleOf } from './graph.js';

const listeners = (graphs) => linkGraphs(graphs).flatMap(networksOf)
  .flatMap((graph) => graph.nodes.filter((n) => n.kind === 'notify').map(({ id }) => ({ graph, id })));

/** What a notify node listens to: [{ graph, key, wire, name, parent, flag }]. */
const inputsOf = (graph, id) => sourcesOf(graph, id).map((s) => ({ ...s, flag: flagOf(s.graph, s.key) }));

/** Everything is done, apart from what was cut. */
const isComplete = (inputs) => inputs.some((s) => s.flag === 'done') && inputs.every((s) => ['done', 'cut'].includes(s.flag));

const isNews = (when, input, complete) => input.wire.seen !== undefined && input.flag !== input.wire.seen
  && (when.includes('change') || when.includes(input.flag) || (when.includes('all') && complete));

/** The changes waiting to be sent, or null: { changes, complete }. */
export function noticeOf(graph, id) {
  const { when } = nodeOf(graph, id);
  const inputs = inputsOf(graph, id);
  const complete = isComplete(inputs);
  const changes = inputs.filter((s) => isNews(when, s, complete));
  return changes.length ? { changes, complete: complete && when.includes('all') } : null;
}

/** Every notify node with something to send, in all requests: [{ graph, id }]. */
export const waitingNotices = (graphs) => listeners(graphs).filter(({ graph, id }) => noticeOf(graph, id));

const nameOf = (wireGraph, wire) => `${placeOf(wireGraph, '')}${wire.id}`;

/** Sets `seen` on wires. marks = Map from nameOf(wire) to a flag. */
function withSeen(graphs, marks) {
  if (!marks.size) return graphs;
  const mark = (graph, place) => {
    const wires = graph.wires.map((w) => (marks.has(`${place}/${w.id}`) ? { ...w, seen: marks.get(`${place}/${w.id}`) } : w));
    const nodes = graph.nodes.map((n) => {
      const inside = n.inside && mark(n.inside, `${place}/${n.id}`);
      return inside === n.inside ? n : { ...n, inside };
    });
    const same = wires.every((w, i) => w === graph.wires[i]) && nodes.every((n, i) => n === graph.nodes[i]);
    return same ? graph : { ...graph, wires, nodes };
  };
  return graphs.map((g) => mark(g, g.id));
}

/** After every edit: new wires start from how things are now, and changes nobody listens for are let go. */
export function settle(graphs) {
  const marks = new Map();
  for (const { graph, id } of listeners(graphs)) {
    const inputs = inputsOf(graph, id);
    const complete = isComplete(inputs);
    for (const s of inputs) {
      if (s.flag !== s.wire.seen && !isNews(nodeOf(graph, id).when, s, complete)) marks.set(nameOf(s.graph, s.wire), s.flag);
    }
  }
  return withSeen(graphs, marks);
}

/** The requests after what a notify node was waiting to send has been sent. */
export const markSent = (graphs, graph, id) =>
  withSeen(graphs, new Map(noticeOf(graph, id)?.changes.map((s) => [nameOf(s.graph, s.wire), s.flag])));

const said = (flag) => (flag === 'ready' ? 'can start' : `is ${flagName(flag).toLowerCase()}`);

/** The message as it stands now: { subject, text }. */
export function noticeText(graph, id) {
  const notice = noticeOf(graph, id);
  if (!notice) return null;
  const { changes, complete } = notice;
  const request = titleOf(graph.context?.root || graph);
  const news = complete ? 'everything is done' : changes.length === 1 ? `${changes[0].name} ${said(changes[0].flag)}` : `${changes.length} updates`;
  const lines = (complete ? inputsOf(graph, id) : changes).map((s) => {
    const department = departmentIdOf(s.graph, s.key);
    const about = [department && departmentOf(department).name, s.parent && `in ${s.parent}`].filter(Boolean).join(', ');
    const reason = s.flag === 'blocked' && cutReason(s.graph, s.key);
    const before = s.flag === s.wire.seen ? '' : ` It was ${flagName(s.wire.seen).toLowerCase()}.`;
    return `- ${s.name}${about ? ` (${about})` : ''} ${said(s.flag)}${reason ? `, because ${reason}` : ''}.${before}`;
  });
  const subject = `${request}: ${news}`;
  return { subject, text: `${subject}\n\n${lines.join('\n')}` };
}

export const triggerNames = (when) => TRIGGERS.filter((t) => when.includes(t.id)).map((t) => t.name);

/** The triggers after picking one. "On change" covers the others, and one always stays. */
export function toggleTrigger(when, id) {
  if (id === 'change') return ['change'];
  const next = when.includes(id) ? when.filter((t) => t !== id) : [...when.filter((t) => t !== 'change'), id];
  return next.length ? next : when;
}

export const mailLink = (emails, { subject, text }) =>
  `mailto:${emails.map((e) => encodeURIComponent(e).replaceAll('%40', '@')).join(',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replace(/\r?\n/g, '\r\n'))}`;
