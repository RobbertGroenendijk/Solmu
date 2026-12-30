// When work can be ready, and whether that is in time.
//
// It looks ahead from today: a task starts as soon as everything before it is ready, and takes its estimate. Nobody is
// assumed to be busy with something else, so this is the earliest that is possible. How far someone is with a task is not
// known, so work in progress still takes its whole estimate. Overtime makes days longer: it is kept on the main board as
// overtime: { isOn, hours }, in hours a week, and spread over five days.
import { boardOf, boardsOf, editInside, flagOf, flowOf, hasSubTasks, isEnd, locate, mergedOf, nodeOf, once, passesOn, pathOf, placeOf, rootOf, sourcesOf, updateNode } from './graph.js';
import { today, toDay, workDay } from './dates.js';
import { DAY, timeIn } from './time.js';

const isOver = (flag) => flag === 'done' || flag === 'cut';

/** What every unfinished task adds, by its place: { hours, isGuess }. A guess has no estimate, so it counts as no time at all. */
function loads(graph, isCovered = false, found = new Map()) {
  for (const node of graph.nodes) {
    if (node.kind !== 'work') continue;
    const place = placeOf(graph, node.id);
    if (isOver(flagOf(graph, node.id))) { found.set(place, null); continue; }
    const inside = hasSubTasks(node) ? boardOf(graph, node.id) : null;
    const isSplit = Boolean(inside && timeIn(inside).parts.length); // Its sub-tasks have the estimates.
    const own = isSplit ? 0 : node.estimate || 0;
    found.set(place, { hours: isCovered ? 0 : own, isGuess: !isCovered && !own && !inside });
    if (inside) loads(inside, isCovered || own > 0, found);
  }
  return found;
}

/** The earliest time of every place in the flow, in working hours from now: Map of { hours, isGuess }. */
const times = (graph) => once(rootOf(graph), 'times', () => {
  const root = rootOf(graph);
  const { next } = flowOf(root);
  const load = loads(root);
  const waits = new Map();
  for (const [from, places] of next) {
    if (!waits.has(from)) waits.set(from, 0);
    places.forEach((to) => waits.set(to, (waits.get(to) || 0) + 1));
  }
  const at = new Map([...waits.keys()].map((place) => [place, { hours: 0, isGuess: false }]));
  const free = [...waits.keys()].filter((place) => !waits.get(place));
  while (free.length) {
    const here = free.pop();
    const [place, side] = [here.slice(0, here.lastIndexOf(':')), here.slice(here.lastIndexOf(':') + 1)];
    // What is done or cut no longer holds anything up, whatever comes before it.
    if (side === 'out' && load.get(place) === null) at.set(here, { hours: 0, isGuess: false });
    const now = at.get(here);
    for (const to of next.get(here) || []) {
      const own = to === `${place}:out` && load.get(place);
      const then = at.get(to);
      at.set(to, { hours: Math.max(then.hours, now.hours + (own ? own.hours : 0)), isGuess: then.isGuess || now.isGuess || Boolean(own && own.isGuess) });
      waits.set(to, waits.get(to) - 1);
      if (!waits.get(to)) free.push(to);
    }
  }
  return at;
});
const NOW = { hours: 0, isGuess: false };

/**
 * When a task can start and be ready, in working hours from now: { start, end, isGuess }. isGuess means that something
 * has no estimate, so it will be later. A task with sub-tasks starts with the first of them that is not done.
 */
export const spanOf = (graph, id) => once(graph, `span ${id}`, () => {
  const place = placeOf(graph, id);
  const { hours: end, isGuess } = times(graph).get(`${place}:out`) || NOW;
  const node = nodeOf(graph, id);
  const inside = node.kind === 'work' && hasSubTasks(node) ? boardOf(graph, id) : null;
  const open = inside && timeIn(inside).parts.length ? inside.nodes.filter((n) => n.kind === 'work' && !isOver(flagOf(inside, n.id))) : [];
  const start = open.length ? Math.min(...open.map((n) => spanOf(inside, n.id).start)) : (times(graph).get(`${place}:in`) || NOW).hours;
  return { start: Math.min(start, end), end, isGuess };
});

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

const SLACK = 1e-6; // Estimates in minutes don't add up to exact hours.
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
