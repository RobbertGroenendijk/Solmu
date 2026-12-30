// When work can be ready, and whether that is in time.
//
// It looks ahead from today: a task starts as soon as everything before it is ready and its owner is free, and takes its
// estimate, less the time that was spent on it. Overtime makes days longer: it is kept on the main board as
// overtime: { isOn, hours }, in hours a week, and spread over five days.
import { PRIORITIES } from '../config.js';
import { boardOf, boardsOf, editInside, flagOf, flowOf, graphsAlong, hasSubTasks, isEnd, locate, mergedOf, nodeOf, once, ownerOf, passesOn, pathOf, placeOf, priorityOf, rootOf, sourcesOf, updateNode } from './graph.js';
import { today, toDay, workDay } from './dates.js';
import { DAY, spentOn, timeIn } from './time.js';

const SLACK = 1e-6; // Estimates in minutes don't add up to exact hours.
const isOver = (flag) => flag === 'done' || flag === 'cut';

/**
 * What every unfinished task still adds, by its place: { hours, isGuess, owner, rank }. A guess has no estimate, or took all of
 * it already, so how long it still takes is not known and counts as no time at all. owner is who does it, see workerOf().
 */
function loads(graph, isCovered = false, found = new Map()) {
  for (const node of graph.nodes) {
    if (node.kind !== 'work') continue;
    const place = placeOf(graph, node.id);
    const flag = flagOf(graph, node.id);
    if (isOver(flag)) { found.set(place, null); continue; }
    const inside = hasSubTasks(node) ? boardOf(graph, node.id) : null;
    const isSplit = Boolean(inside && timeIn(inside).parts.length); // Its sub-tasks have the estimates.
    const estimate = isCovered || isSplit ? 0 : node.estimate || 0;
    const left = Math.max(0, estimate - (estimate ? spentOn(node) : 0));
    found.set(place, {
      hours: left,
      isGuess: !isCovered && (estimate ? !left : !inside),
      isOverrun: estimate > 0 && !left,
      owner: workerOf(ownerOf(graph, node.id)),
      order: found.size,
      // What someone does first: what is started, and then what is urgent.
      rank: (['progress', 'review'].includes(flag) ? 0 : 10) + PRIORITIES.findIndex((p) => p.id === priorityOf(graph, node.id)),
    });
    if (inside) loads(inside, isCovered || estimate > 0, found);
  }
  return found;
}
/** One name for the same person, whatever its capitals, or null. */
const workerOf = (owner) => (owner ? (owner.name || owner.slack).toLowerCase() : null);

/**
 * The earliest time of every place in the flow, in working hours from now: { at, starts, load }.
 * at is a Map of { hours, isGuess, from }, where from is the place that decided it. starts has when each task with an owner
 * begins, by its place: { hours, after }, where after is the task its owner has to finish first, if that is what it waits for.
 *
 * Someone does one task at a time, unless the main board says sideBySide. Of what can start, they do the one that was started
 * already or is most urgent, and then the one with the most work behind it. This is a good order, but not always the best.
 */
const plan = (graph) => once(rootOf(graph), 'plan', () => {
  const root = rootOf(graph);
  const { next } = flowOf(root);
  const load = loads(root);
  const waits = new Map();
  for (const [from, places] of next) {
    if (!waits.has(from)) waits.set(from, 0);
    places.forEach((to) => waits.set(to, (waits.get(to) || 0) + 1));
  }
  const own = (place, to) => (to === `${place}:out` && load.get(place)) || null;
  const taskAt = (here) => here.slice(0, here.lastIndexOf(':'));
  const behind = root.sideBySide ? new Map() : workBehind(next, waits, (here, to) => own(taskAt(here), to)?.hours || 0);

  const at = new Map([...waits.keys()].map((place) => [place, { hours: 0, isGuess: false, from: null }]));
  const starts = new Map();
  const free = [...waits.keys()].filter((place) => !waits.get(place));
  const queues = new Map(); // What each person can start: { tasks: [{ place, since, load }], soonest }
  const busy = new Map(); // { until, place } by person
  const deliver = (from, to, hours, isGuess) => {
    const then = at.get(to);
    at.set(to, hours > then.hours ? { hours, isGuess: then.isGuess || isGuess, from } : { ...then, isGuess: then.isGuess || isGuess });
    waits.set(to, waits.get(to) - 1);
    if (!waits.get(to)) free.push(to);
  };
  for (;;) {
    while (free.length) {
      const here = free.pop();
      const place = taskAt(here);
      // What is done or cut no longer holds anything up, whatever comes before it.
      if (here.endsWith(':out') && load.get(place) === null) at.set(here, { hours: 0, isGuess: false, from: null });
      const now = at.get(here);
      for (const to of next.get(here) || []) {
        const task = own(place, to);
        if (task?.hours && task.owner && !root.sideBySide) {
          if (!queues.has(task.owner)) queues.set(task.owner, { tasks: [], soonest: Infinity });
          const queue = queues.get(task.owner);
          queue.tasks.push({ place, since: now.hours, load: task });
          queue.soonest = Math.min(queue.soonest, now.hours);
        }
        else deliver(here, to, now.hours + (task?.hours || 0), now.isGuess || Boolean(task?.isGuess));
      }
    }
    // Whoever can start first goes first. Anything that is still to come, can only start later than that.
    let turn = null;
    for (const [owner, queue] of queues) {
      if (!queue.tasks.length) continue;
      const start = Math.max(busy.get(owner)?.until || 0, queue.soonest);
      if (!turn || start < turn.start) turn = { owner, start };
    }
    if (!turn) break;
    const queue = queues.get(turn.owner);
    const isBefore = (a, b) => (a.load.rank - b.load.rank || behind.get(`${b.place}:out`) - behind.get(`${a.place}:out`) || a.since - b.since || a.load.order - b.load.order) < 0;
    const first = queue.tasks.reduce((best, t) => (t.since <= turn.start + SLACK && (!best || isBefore(t, best)) ? t : best), null);
    queue.tasks = queue.tasks.filter((t) => t !== first);
    queue.soonest = queue.tasks.reduce((least, t) => Math.min(least, t.since), Infinity);
    starts.set(first.place, { hours: turn.start, after: turn.start > first.since + SLACK ? busy.get(turn.owner).place : null });
    const until = turn.start + first.load.hours;
    busy.set(turn.owner, { until, place: first.place });
    deliver(`${first.place}:in`, `${first.place}:out`, until, at.get(`${first.place}:in`).isGuess);
  }
  return { at, starts, load };
});
const NOW = { hours: 0, isGuess: false };

/** The most hours of work that still come after each place, one after another. */
function workBehind(next, waits, hoursOf) {
  const left = new Map(waits);
  const order = [...left.keys()].filter((place) => !left.get(place));
  for (let i = 0; i < order.length; i += 1) {
    for (const to of next.get(order[i]) || []) { left.set(to, left.get(to) - 1); if (!left.get(to)) order.push(to); }
  }
  const behind = new Map([...waits.keys()].map((place) => [place, 0]));
  for (const here of order.reverse()) behind.set(here, Math.max(0, ...(next.get(here) || []).map((to) => behind.get(to) + hoursOf(here, to))));
  return behind;
}

/**
 * When a task can start and be ready, in working hours from now: { start, end, isGuess }. isGuess means that something
 * has no estimate, so it will be later. A task with sub-tasks starts with the first of them that is not done.
 */
export const spanOf = (graph, id) => once(graph, `span ${id}`, () => {
  const place = placeOf(graph, id);
  const { at, starts } = plan(graph);
  const { hours: end, isGuess } = at.get(`${place}:out`) || NOW;
  const node = nodeOf(graph, id);
  const inside = node.kind === 'work' && hasSubTasks(node) ? boardOf(graph, id) : null;
  const open = inside && timeIn(inside).parts.length ? inside.nodes.filter((n) => n.kind === 'work' && !isOver(flagOf(inside, n.id))) : [];
  const start = open.length ? Math.min(...open.map((n) => spanOf(inside, n.id).start)) : (starts.get(place) || at.get(`${place}:in`) || NOW).hours;
  return { start: Math.min(start, end), end, isGuess };
});

/** The board and id of a task at a place, as { graph, id }. */
function taskFrom(graph, place) {
  const path = place.split('/').slice(1);
  return { graph: graphsAlong(rootOf(graph), path.slice(0, -1)).at(-1), id: path.at(-1) };
}
/** The task that the owner of this one has to finish before it can start, or null: { graph, id }. */
export function heldUpBy(graph, id) {
  const after = plan(graph).starts.get(placeOf(graph, id))?.after;
  return after ? taskFrom(graph, after) : null;
}

/**
 * The row of tasks that decides when something is ready, the first one first: [{ graph, id, start, end, isPerson }]. If one of
 * them takes longer, so does everything. isPerson means that it waits for its owner, who is busy with the one before it.
 */
export const decidedBy = (graph, id) => once(graph, `decided ${id}`, () => {
  const { at, starts, load } = plan(graph);
  const chain = [];
  const seen = new Set();
  let here = `${placeOf(graph, id)}:out`;
  while (here && !seen.has(here)) {
    seen.add(here);
    const place = here.slice(0, here.lastIndexOf(':'));
    const { from, hours } = at.get(here) || {};
    const own = here.endsWith(':out') && from === `${place}:in` && load.get(place)?.hours;
    const after = own ? starts.get(place)?.after : null;
    if (own) chain.unshift({ ...taskFrom(graph, place), start: hours - own, end: hours, isPerson: Boolean(after) });
    here = after ? `${after}:out` : from;
  }
  return chain;
});

/**
 * The work that is left on a board and inside it for each person, the busiest first:
 * [{ owner, count, hours, unknown, end }]. end is when all of it can be ready, in working hours from now. Without an owner,
 * owner is null and that one is last.
 */
export const workloadOf = (graph) => once(graph, 'workload', () => {
  const { at, load } = plan(graph);
  const people = new Map();
  boardsOf(graph).forEach((g) => g.nodes.forEach((n) => {
    const place = placeOf(g, n.id);
    const task = load.get(place);
    if (!task || !(task.hours || task.isGuess)) return;
    if (!people.has(task.owner)) people.set(task.owner, { owner: ownerOf(g, n.id), count: 0, hours: 0, unknown: 0, end: 0 });
    const person = people.get(task.owner);
    person.count += 1;
    person.hours += task.hours;
    if (task.isGuess) person.unknown += 1;
    person.end = Math.max(person.end, at.get(`${place}:out`).hours);
  }));
  return [...people.values()].sort((a, b) => !a.owner - !b.owner || b.hours - a.hours);
});

/** Whether a task took all of its estimate and is still not done. */
export const isOverrun = (graph, id) => Boolean(plan(graph).load.get(placeOf(graph, id))?.isOverrun);

export const MOST_OVERTIME = 80;
/** Overtime as saved, or null when there never was any. */
export function readOvertime(value) {
  const hours = Number(value?.hours);
  return hours >= 0 && hours <= MOST_OVERTIME && value.hours !== null ? { isOn: value.isOn === true, hours } : null;
}
/** How many hours are worked in a day, with overtime. */
export function dayLength(graph) {
  const { overtime } = rootOf(graph);
  return DAY + (overtime?.isOn ? overtime.hours / 5 : 0);
}

/** Where a moment is on the calendar, as a day with a part of it: { start, end } for work that starts or ends then. */
export function onCalendar(hours, from = today(), length = DAY) {
  const days = hours / length;
  const first = Math.floor(days + SLACK);
  const last = Math.max(0, Math.ceil(days - SLACK) - 1);
  return { start: workDay(from, first) + Math.max(0, days - first), end: workDay(from, last) + Math.min(1, days - last) };
}
/** The day on which work that takes until then is ready. */
export const readyDay = (hours, from = today(), length = DAY) => workDay(from, Math.max(0, Math.ceil(hours / length - SLACK) - 1));

/** Whether there is anything to be in time for: a milestone without wires has nothing before it. */
const isWaitingFor = (graph, id) => !isOver(flagOf(graph, id)) && (nodeOf(graph, id).kind === 'work' || sourcesOf(graph, id).length > 0);

/** The day a task or milestone can be ready, or null when it already is: { day, isGuess }. */
export function readyOf(graph, id, from = today()) {
  if (!isWaitingFor(graph, id)) return null;
  const { end, isGuess } = spanOf(graph, id);
  return { day: readyDay(end, from, dayLength(graph)), isGuess };
}

/**
 * How a due date stands, or null without one: { day, ready, isGuess, isOpen, isOverdue, isLate, late }. `late` is the number of
 * days it will be too late. Work that is done is never late.
 */
export function dueOf(graph, id, from = today()) {
  const { due } = nodeOf(graph, id);
  if (!due) return null;
  const day = toDay(due);
  const ready = readyOf(graph, id, from);
  const late = ready ? Math.max(0, ready.day - day) : 0;
  return { day, ready: ready?.day ?? null, isGuess: Boolean(ready?.isGuess), isOpen: Boolean(ready), isOverdue: Boolean(ready) && day < from, isLate: late > 0, late };
}

/** Every task and milestone on a board, and inside it, that won't be in time, the first due date first: [{ graph, id, node, due }]. */
export const lateIn = (graph, from = today()) => boardsOf(graph).flatMap((g) => g.nodes
  .filter((n) => n.due && ['work', 'milestone'].includes(n.kind)).map((node) => ({ graph: g, id: node.id, node, due: dueOf(g, node.id, from) })))
  .filter((x) => x.due.isLate).sort((a, b) => a.due.day - b.due.day);

/** Tasks on a board and inside it that still have to happen and have no time estimate, not even from a task around them. */
export const withoutTime = (graph) => graph.nodes.filter((n) => n.kind === 'work' && !isOver(flagOf(graph, n.id)) && !n.estimate)
  .flatMap((n) => (hasSubTasks(n) ? withoutTime(boardOf(graph, n.id)) : [{ graph, id: n.id }]));

/** Gives all of those the same estimate, in hours. */
export const fillTimes = (graph, hours) => withoutTime(graph).reduce((g, { graph: at, id }) => (
  editInside(g, pathOf(at).slice(pathOf(graph).length), (x) => updateNode(x, id, { estimate: hours }))), graph);

// ---- The timeline ----

/**
 * What the timeline lists: { rows, done, cut }, with what can start first at the top. A row is
 * { key, graph, node, flag, depth, start, end, isGuess, canOpen, isOpen }. isOpen(node, depth) says which tasks show their
 * sub-tasks. Finished work has no place in it, so that is only counted.
 */
export function rowsOf(graph, isOpen, depth = 0, prefix = '') {
  const list = { rows: [], done: 0, cut: 0 };
  const own = graph.nodes.filter((n) => n.kind === 'work' || n.kind === 'milestone').flatMap((node) => {
    const flag = flagOf(graph, node.id);
    if (node.kind === 'work' && isOver(flag)) { list[flag] += 1; return []; }
    return [{ node, flag, ...spanOf(graph, node.id) }];
  }).sort((a, b) => a.start - b.start || a.end - b.end);
  for (const row of own) {
    const { node } = row;
    const key = prefix + node.id;
    const canOpen = node.kind === 'work' && hasSubTasks(node);
    const opened = canOpen && isOpen(node, depth);
    list.rows.push({ ...row, key, graph, depth, canOpen, isOpen: opened });
    if (!opened) continue;
    const inside = rowsOf(boardOf(graph, node.id), isOpen, depth + 1, `${key}/`);
    list.rows.push(...inside.rows);
    list.done += inside.done;
    list.cut += inside.cut;
  }
  return list;
}

/** The tasks and milestones that something waits for, looking through nodes nobody works on: their places. */
function placesBefore(graph, id, seen = new Set()) {
  return sourcesOf(graph, id).flatMap((s) => {
    const at = locate(s.graph, s.key);
    const node = nodeOf(at.graph, at.id);
    const place = placeOf(at.graph, at.id);
    if (isEnd(node) || seen.has(place)) return [];
    seen.add(place);
    if (node.kind === 'merge') return mergedOf(at.graph, at.id).filter((m) => !m.missing).map((m) => placeOf(m.graph, m.id));
    return passesOn(node) && node.kind !== 'milestone' ? placesBefore(at.graph, at.id, seen) : [place];
  });
}

/** Which rows wait for which: [[from, to]], as places in the list. A task that is folded away counts as the row it is in. */
export function linksBetween(rows) {
  const index = new Map(rows.map((r, i) => [placeOf(r.graph, r.node.id), i]));
  const rowFor = (place) => {
    for (let at = place; at.includes('/'); at = at.slice(0, at.lastIndexOf('/'))) if (index.has(at)) return index.get(at);
    return undefined;
  };
  const found = new Set();
  // What sub-tasks wait for, belongs to the row they are folded away in.
  const before = (r) => [
    ...placesBefore(r.graph, r.node.id),
    ...(r.canOpen && !r.isOpen ? boardsOf(boardOf(r.graph, r.node.id)).flatMap((g) => g.nodes.filter((n) => n.kind === 'work').flatMap((n) => placesBefore(g, n.id))) : []),
  ];
  rows.forEach((r, to) => before(r).forEach((place) => {
    const from = rowFor(place);
    if (from !== undefined && from !== to) found.add(`${from} ${to}`);
  }));
  return [...found].map((pair) => pair.split(' ').map(Number));
}
