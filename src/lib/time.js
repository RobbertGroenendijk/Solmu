// Time estimates. A task keeps its estimate in hours, or null. People read and write them in working days.
import { boardOf, departmentIdOf, flagOf, hasSubTasks, once } from './graph.js';

export const DAY = 8; // Hours in a working day.
const WEEK = 5 * DAY;
const MONTH = 4 * WEEK;
const MOST = 100000;

const UNITS = [
  [/^(m|mo|months?)$/, MONTH], [/^(w|weeks?)$/, WEEK], [/^(d|days?)$/, DAY], [/^(h|hrs?|hours?)$/, 1], [/^(mins?|minutes?)$/, 1 / 60],
];
const toMinute = (hours) => Math.round(hours * 60) / 60;

/** An estimate as saved: hours, or null when it is not one. */
export const readHours = (value) => (typeof value === 'number' && value > 0 && value <= MOST ? toMinute(value) : null);

/**
 * Reads what someone typed, such as 3d, 1d 4h or 1.5 weeks. A number alone is in days.
 * Returns hours, null for nothing, or undefined when it can't be read.
 */
export function readTime(text) {
  const said = text.trim().toLowerCase().replaceAll(',', '.');
  if (!said || /^0+(\.0+)?$/.test(said)) return null;
  if (/^(\d+\.?\d*|\.\d+)$/.test(said)) return readHours(Number(said) * DAY) ?? undefined;
  const parts = [...said.matchAll(/(\d+\.?\d*|\.\d+)\s*([a-z]+)\s*/g)];
  if (parts.map((p) => p[0]).join('') !== said) return undefined;
  let hours = 0;
  for (const [, amount, unit] of parts) {
    const size = UNITS.find(([name]) => name.test(unit))?.[1];
    if (!size) return undefined;
    hours += Number(amount) * size;
  }
  return readHours(hours) ?? undefined;
}

/** For example 12d 4h, 4h or 30min. An m is a month. */
export function formatTime(hours) {
  const minutes = Math.round(hours * 60);
  const [d, h, m] = [Math.floor(minutes / 60 / DAY), Math.floor(minutes / 60) % DAY, minutes % 60];
  return [d && `${d}d`, h && `${h}h`, m && `${m}min`].filter(Boolean).join(' ') || '0h';
}

/** The same without days, such as 9h 36min. */
export function formatHours(hours) {
  const minutes = Math.round(hours * 60);
  return `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}min` : ''}`;
}

/** The same with weeks of 5 days and months of 4 weeks, as separate parts, the longest first: ['1m', '2w', '3d']. */
export function timeParts(hours) {
  const long = [[MONTH, 'm'], [WEEK, 'w']];
  let left = toMinute(hours);
  const parts = long.flatMap(([size, unit]) => {
    const count = Math.floor(left / size);
    left -= count * size;
    return count ? [`${count}${unit}`] : [];
  });
  return left > 0 || !parts.length ? [...parts, ...formatTime(left).split(' ')] : parts;
}

/**
 * The estimates that count on a board: { parts: [{ hours, department, isDone }], missing }. A task with sub-tasks counts
 * as those. Its own estimate only counts as long as none of them has one. What was cut takes no time.
 * `missing` is how many tasks still have no estimate.
 */
export const timeIn = (graph) => once(graph, 'time', () => {
  const all = graph.nodes.filter((n) => n.kind === 'work').map((n) => timeOf(graph, n.id));
  return { parts: all.flatMap((t) => t.parts), missing: all.reduce((sum, t) => sum + t.missing, 0) };
});

/** The same for one task. */
export const timeOf = (graph, id) => once(graph, `time ${id}`, () => {
  const node = graph.nodes.find((n) => n.id === id);
  const flag = flagOf(graph, id);
  if (flag === 'cut') return { parts: [], missing: 0 };
  const inside = hasSubTasks(node) ? timeIn(boardOf(graph, id)) : null;
  if (inside?.parts.length) return inside;
  if (node.estimate) return { parts: [{ hours: node.estimate, department: departmentIdOf(graph, id), isDone: flag === 'done' }], missing: 0 };
  return inside || { parts: [], missing: 1 };
});

export const hoursIn = (parts) => parts.reduce((sum, p) => sum + p.hours, 0);

/** The time that was spent on a task and everything inside it, in hours. */
export const spentOn = (node) => (node.spent || 0) + (node.inside ? node.inside.nodes.reduce((sum, n) => sum + spentOn(n), 0) : 0);

/**
 * How estimates turned out, for finished tasks on a board and inside it that have both an estimate and time spent:
 * [{ department, count, estimate, spent }]. A task whose sub-tasks have estimates counts as those.
 */
export function comparedIn(graph) {
  const found = new Map();
  const visit = (g) => g.nodes.filter((n) => n.kind === 'work').forEach((n) => {
    const inside = hasSubTasks(n) ? boardOf(g, n.id) : null;
    if (inside && timeIn(inside).parts.length) { visit(inside); return; }
    const spent = spentOn(n);
    if (flagOf(g, n.id) !== 'done' || !n.estimate || !spent) return;
    const id = departmentIdOf(g, n.id);
    const sum = found.get(id) || { department: id, count: 0, estimate: 0, spent: 0 };
    found.set(id, { ...sum, count: sum.count + 1, estimate: sum.estimate + n.estimate, spent: sum.spent + spent });
  });
  visit(graph);
  return [...found.values()];
}
