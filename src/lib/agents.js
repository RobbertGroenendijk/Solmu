// Work for AI agents. A task says who does it with `doneBy`, and its sub-tasks follow that. What an agent did with it is in `run`:
//
// run = { state, by: { id, name }, at, beat, tries, note }
//   state  'working', 'asked' (it needs an answer), 'returned' (it handed in a result) or 'waiting' (back in the queue)
//   at     when it started, and `beat` when it was last heard of
//   note   what it is doing, what it asked, or what it made, whichever was last. The result itself is in the payload of the task
//
// The status of a task is what counts, so `run` only says something while it fits that. Nothing here knows how an agent
// gets to a task: the window of the queue uses this, and so does the server (server/agents.js) for agents that sign in.
import { PRIORITIES, flagName, priorityName } from '../config.js';
import { formatDate, toDay } from './dates.js';
import { dependsOn } from './dependencies.js';
import { boardsOf, canStart, departmentIdOf, doneByOf, flagOf, hasSubTasks, labelOf, nodeOf, once, pathOf, priorityOf, setFlag, trailOf, updateNode } from './graph.js';
import { withComment } from './history.js';
import { asLines, isAddress, nameOfLink, payloadAt, putIn, withPayload } from './payload.js';
import { formatTime, hoursIn, timeOf } from './time.js';

/** After this many times it takes a person. */
export const MOST_TRIES = 3;
/** An agent that says nothing for this long has probably stopped, so another one may take its task. */
export const QUIET = 45 * 60 * 1000;
export const MOST_TEXT = 4000;
/** Stands for any agent that you give a task to yourself, without a server. */
export const BY_HAND = { id: 'by-hand', name: 'AI agent' };

// ---- Reading ----

const textOf = (v) => (typeof v === 'string' ? v.slice(0, MOST_TEXT) : '');
const timeIn = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
/** The fields of a task about agents, from a save or file. */
export function readAgents({ doneBy, run }) {
  const at = timeIn(run?.at);
  const isRun = at && ['working', 'asked', 'returned', 'waiting'].includes(run.state) && /^[\w-]{1,90}$/.test(run.by?.id ?? '');
  return {
    ...(['agent', 'person'].includes(doneBy) ? { doneBy } : {}),
    ...(isRun ? { run: {
      state: run.state, by: { id: run.by.id, name: textOf(run.by.name).slice(0, 100) }, at, beat: timeIn(run.beat) || at,
      tries: Number.isInteger(run.tries) && run.tries >= 0 ? Math.min(run.tries, 99) : 1, note: textOf(run.note), ...(run.isAnswered === true ? { isAnswered: true } : {})
    } } : {}),
  };
}

// ---- The queue ----

export const isQuiet = (run, now = Date.now()) => run.by.id !== BY_HAND.id && now - Date.parse(run.beat) > QUIET;

/** Where a task for an agent stands: { group, why }. `why` says what it waits for. */
function standOf(graph, id) {
  const { run, description } = nodeOf(graph, id);
  const flag = flagOf(graph, id);
  if (flag === 'cut') return null;
  if (flag === 'done') return run ? { group: 'done' } : null;
  if (flag === 'review') return { group: 'review' };
  if (flag === 'blocked') return run?.state === 'asked' ? { group: 'asked' } : { group: 'later', why: 'Blocked' };
  if (flag === 'progress') return run?.state === 'working' ? { group: 'working' } : { group: 'later', why: 'In progress by a person' };
  if (!description.trim()) return { group: 'describe' };
  if (flag === 'todo') {
    const before = dependsOn(graph, id).filter((d) => d.flag && d.flag !== 'done').map((d) => d.name);
    return { group: 'later', why: before.length ? `After ${before.slice(0, 2).map((n) => `“${n}”`).join(' and ')}${before.length > 2 ? ` and ${before.length - 2} more` : ''}` : 'Not yet' };
  }
  return run?.tries >= MOST_TRIES ? { group: 'stopped' } : { group: 'ready' };
}

const rank = (e) => PRIORITIES.findIndex((p) => p.id === e.priority);
/** Everything that agents do or will do, what comes first at the top: [{ graph, id, node, name, trail, group, why, department, priority, due }]. */
export const queueOf = (board) => once(board, 'agent queue', () => boardsOf(board).flatMap((graph) => graph.nodes
  .filter((n) => n.kind === 'work' && !hasSubTasks(n) && doneByOf(graph, n.id) === 'agent')
  .map((node) => ({ graph, id: node.id, node, stand: standOf(graph, node.id) })).filter((e) => e.stand)
  .map(({ stand, ...e }) => ({ ...e, ...stand, name: labelOf(graph, e.id), trail: trailOf(graph), department: departmentIdOf(graph, e.id), priority: priorityOf(graph, e.id), due: e.node.due ? toDay(e.node.due) : null })))
  .sort((a, b) => rank(a) - rank(b) || (a.due ?? Infinity) - (b.due ?? Infinity)));

/** What a person has to do something for. */
export const NEEDS_YOU = ['asked', 'review', 'stopped', 'describe'];
/** Whether an agent may start on it. That is also so when the one that had it went quiet. */
export const canTake = (e, now) => e.group === 'ready' || (e.group === 'working' && e.node.run.tries < MOST_TRIES && isQuiet(e.node.run, now));

// ---- What happens to a task ----
//
// Each gives the graph after it. `by` is who does it: { id, name }.

const isoOf = (now) => new Date(now).toISOString();
const withRun = (graph, id, run, flag) => {
  const next = updateNode(graph, id, { run });
  return flag ? setFlag(next, id, flag) : next;
};
const said = (graph, id, text, by, now) => (text.trim() ? updateNode(graph, id, withComment(nodeOf(graph, id), text, by, new Date(now))) : graph);
/** Back in the queue. One that someone had set to awaiting by hand can start early, and stays like that. */
const queued = (graph, id, run) => {
  const open = withRun(graph, id, run, 'todo');
  return canStart(open, id) ? open : setFlag(open, id, 'ready');
};

export function start(graph, id, by, now = Date.now()) {
  const was = nodeOf(graph, id).run;
  // Going on after an answer belongs to the same try.
  const tries = (was?.tries || 0) + (was?.state === 'waiting' && was.isAnswered ? 0 : 1);
  return withRun(graph, id, { state: 'working', by, at: isoOf(now), beat: isoOf(now), tries: Math.max(1, tries), note: '' }, 'progress');
}
export const report = (graph, id, note, now = Date.now()) => withRun(graph, id, { ...nodeOf(graph, id).run, beat: isoOf(now), ...(note.trim() ? { note: note.trim() } : {}) });
export function ask(graph, id, question, now = Date.now()) {
  const { run } = nodeOf(graph, id);
  return said(withRun(graph, id, { ...run, state: 'asked', beat: isoOf(now), note: question.trim() }, 'blocked'), id, question, run.by, now);
}
/** The payload that a task adds to when nobody says which: the first it has, or one with its own name. */
export const usualPayload = (node) => node.payload?.find((p) => p.name.trim())?.name.trim() || node.name.trim().slice(0, 60) || 'Payload';
/** Addresses as keys of a payload. */
export const linkKeys = (links, payload) => links.filter(isAddress).map((value) => ({ payload, key: nameOfLink(value).slice(0, 60), value }));
/** `made` are values for the payload that the task adds to: [{ payload, key, value }]. */
export function handIn(graph, id, { summary, made = [] }, now = Date.now()) {
  const { run, payload } = nodeOf(graph, id);
  const next = withRun(graph, id, { ...run, state: 'returned', beat: isoOf(now), note: summary.trim() }, 'review');
  return said(made.length ? updateNode(next, id, withPayload(putIn(payload, made))) : next, id, summary, run.by, now);
}
/** Puts it back, because whoever has it can't do it or a person takes it back. */
export function giveBack(graph, id, reason, by, now = Date.now()) {
  const { run } = nodeOf(graph, id);
  const { isAnswered, ...rest } = run;
  return said(queued(graph, id, { ...rest, state: 'waiting', beat: isoOf(now), note: reason.trim() }), id, reason, by, now);
}
export const answer = (graph, id, text, by, now = Date.now()) => {
  const next = giveBack(graph, id, text, by, now);
  return updateNode(next, id, { run: { ...nodeOf(next, id).run, isAnswered: true } });
};
export const accept = (graph, id) => setFlag(graph, id, 'done');
/** Lets agents try again after they had their turns. */
export const tryAgain = (graph, id) => queued(graph, id, { ...nodeOf(graph, id).run, state: 'waiting', tries: 0 });

// ---- What an agent gets to read ----

const shown = (at) => formatDate(toDay(at.slice(0, 10)));
/** A task as a text that says everything an agent needs, in Markdown. */
export function briefOf(graph, id, { project = '', nameOf = (d) => d, doneWhen = [], most = Infinity, more } = {}) {
  const node = nodeOf(graph, id);
  const [department, priority, due] = [departmentIdOf(graph, id), priorityOf(graph, id), node.due && toDay(node.due)];
  const hours = hoursIn(timeOf(graph, id).parts);
  const facts = [
    ['Project', project], ['Part of', pathOf(graph).length ? trailOf(graph).join(' / ') : ''], ['Department', department && nameOf(department)],
    ['Priority', priority !== 'normal' && priorityName(priority)], ['Needed by', due && formatDate(due, 'long')], ['Time estimate', hours > 0 && formatTime(hours)], ['Jira issue', node.jira], ['Key', node.key],
  ].filter(([, value]) => value).map(([name, value]) => `- ${name}: ${value}`);
  const around = [];
  for (let { context } = graph; context; context = context.outer.context) { const { name, description } = nodeOf(context.outer, context.id); if (description) around.unshift(`- ${name}: ${description}`); }
  const before = dependsOn(graph, id).map((d) => {
    const { description, run } = nodeOf(d.graph, d.id);
    return [`- ${d.name}${d.flag ? ` (${flagName(d.flag).toLowerCase()})` : ''}${description ? `: ${description}` : ''}`, ...(run?.state === 'returned' && run.note ? [`  Result: ${run.note}`] : [])].join('\n');
  });
  const coming = payloadAt(graph, id);
  const talk = (node.comments || []).map((c) => `- ${c.by?.name || 'Someone'}, ${shown(c.at)}: ${c.text}`);
  const part = (title, lines) => (lines.length ? `\n## ${title}\n\n${lines.join('\n')}\n` : '');
  return `# ${node.name || 'Untitled task'}\n\n${facts.join('\n')}\n${part('What to make', node.description ? [node.description] : [])}${part('It is done when', doneWhen)}${part('What it is part of', around)}${part('What came before it', before)}${part('The payload that comes in', coming.length ? [`What the tasks before it made, as names with keys and values.${node.gets ? ` This task is about: ${node.gets.join(', ')}.` : ''}`, ...asLines(coming, { most, more })] : [])}${part('What to add to the payload', node.payload ? node.payload.filter((p) => p.name.trim()).map((p) => `- ${p.name}: ${p.keys.map((k) => k.key).filter(Boolean).join(', ') || 'choose the keys yourself'}`) : [])}${part('What was said about it', talk)}${part('When you are done', ['Give a short summary, and put what you made in the payload, as keys with a value. A value is a text, or the address of a file. The tasks after this one get that. A person looks at it before it counts as done. If something important is not clear, ask instead of guessing.'])}`;
}
