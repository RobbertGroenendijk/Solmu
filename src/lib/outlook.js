// Whether a milestone will be made: the time its work takes against the time there is.
import { flagOf, once, placeOf, rootOf, sourcesOf } from './graph.js';
import { today, workDaysTo } from './dates.js';
import { tasksAt } from './progress.js';
import { dayLength, dueOf, isOverrun, readyOf, spanOf, withoutTime } from './schedule.js';
import { DAY } from './time.js';

const SLACK = 1e-6; // Estimates in minutes don't add up to exact hours.
const missing = (graph) => once(rootOf(graph), 'missing times', () => new Set(withoutTime(rootOf(graph)).map((t) => placeOf(t.graph, t.id))));

/** The tasks before a milestone that still have to happen and have no estimate: [{ graph, id, name, flag }]. */
export const withoutEstimate = (graph, id) => tasksAt(graph, id, 'before').filter((t) => missing(graph).has(placeOf(t.graph, t.id)));

/**
 * How a milestone stands, or null when nothing is wired into it: { state, takes, has, spare, day, ready, unknown, over, open }.
 * state is 'done', 'undated', 'unknown' (no estimates at all), 'short', 'tight' (less than a day to spare) or 'fine'.
 * takes, has and spare are in hours of an ordinary working day of 8 hours, so with overtime a day holds more work. takes is
 * the longest row of tasks that wait for each other, or for a person who does both. over is the number of tasks that took
 * their whole estimate and are not done. unknown is the number of tasks without an estimate,
 * out of the open ones: those that are not done or cut.
 */
export function outlookOf(graph, id, from = today()) {
  if (!sourcesOf(graph, id).length) return null;
  if (['done', 'cut'].includes(flagOf(graph, id))) return { state: 'done' };
  const { isGuess, end } = spanOf(graph, id);
  const takes = end * (DAY / dayLength(graph));
  const open = tasksAt(graph, id, 'before').filter((t) => !['done', 'cut'].includes(t.flag)).length;
  const over = tasksAt(graph, id, 'before').filter((t) => isOverrun(t.graph, t.id)).length;
  const unknown = Math.max(isGuess && !over ? 1 : 0, withoutEstimate(graph, id).length);
  const ready = readyOf(graph, id, from).day;
  const due = dueOf(graph, id, from);
  if (!due) return { state: takes || !unknown ? 'undated' : 'unknown', takes, ready, unknown, over, open };
  const has = workDaysTo(from, due.day) * DAY;
  const spare = has - takes;
  const state = spare < -SLACK || due.isOverdue ? 'short' : !takes && unknown ? 'unknown' : spare < DAY - SLACK ? 'tight' : 'fine';
  return { state, takes, has, spare: Math.abs(spare) < SLACK ? 0 : spare, day: due.day, ready, unknown, over, open };
}
