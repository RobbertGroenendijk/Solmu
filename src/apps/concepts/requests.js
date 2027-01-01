// Task requests: nodes of the concept graph that ask for a task in the task graph. A request is fulfilled once a task is chosen for
// it. That task is kept by its key, so it can be renamed or moved. When it is deleted, the request is open again.
import { formatDate, readDate, toDay } from '../../lib/dates.js';
import { departmentOf, departmentRank } from '../../lib/departments.js';
import { PRIORITIES, priorityName } from '../../config.js';
import { nameOf } from './cards.js';
import { startOfWire } from './sets.js';

export const isRequest = (item) => item.kind === 'request';
const ID = /^[\w-]{1,60}$/;
const textIn = (raw, field) => (typeof raw[field] === 'string' && raw[field] ? { [field]: raw[field] } : {});

/** What is in a request besides its title and place, from a file or the browser. */
export const readRequest = (raw) => ({
  departments: [...new Set((Array.isArray(raw.departments) ? raw.departments : []).filter((d) => typeof d === 'string' && ID.test(d)))],
  ...textIn(raw, 'about'), ...textIn(raw, 'doneWhen'), ...textIn(raw, 'askedBy'),
  ...(raw.priority !== 'normal' && PRIORITIES.some((p) => p.id === raw.priority) ? { priority: raw.priority } : {}),
  ...(readDate(raw.due) ? { due: raw.due } : {}),
  ...(typeof raw.task === 'string' && ID.test(raw.task) ? { task: raw.task } : {}),
});

/**
 * Items as they stand with the tasks there are now (a map by key, or null when that isn't known yet): a request whose task was
 * deleted has isLost instead of that task.
 */
export const checked = (items, tasks) => {
  const isLost = (i) => isRequest(i) && i.task && tasks && !tasks.has(i.task);
  const look = (all) => {
    const next = all.map((i) => { if (i.inside) { const inside = look(i.inside); return inside === i.inside ? i : { ...i, inside }; } if (!isLost(i)) return i; const { task, ...rest } = i; return { ...rest, isLost: true }; });
    return next.some((i, k) => i !== all[k]) ? next : all;
  };
  return look(items);
};

const rank = (r) => PRIORITIES.findIndex((p) => p.id === (r.priority || 'normal'));
/** The requests that have no task: what is most urgent first, and then what is needed first. */
export const openIn = (items) => items.filter((i) => isRequest(i) && !i.task).sort((a, b) => rank(a) - rank(b) || (a.due || '9').localeCompare(b.due || '9'));
/** The same per department: [{ department, requests }]. One for several departments is in each of them, and department is null for one without any. */
export function openPerDepartment(items) {
  const lists = new Map();
  for (const r of openIn(items)) for (const d of r.departments.length ? r.departments : [null]) lists.set(d, [...(lists.get(d) || []), r]);
  return [...lists].map(([department, requests]) => ({ department, requests })).sort((a, b) => departmentRank(a.department) - departmentRank(b.department));
}

/** The names of the concepts that are wired into a request. */
export function conceptsBefore(items, id) {
  const known = new Map(items.map((i) => [i.id, i]));
  return [...new Set(items.filter((i) => i.kind === 'wire' && i.to === id && i.from !== 'start').map((w) => startOfWire(items, w)).filter(({ item }) => item).map(({ item: i, name }) => name || (i.kind === 'part' && known.has(i.on) ? `${nameOf(i)} (${nameOf(known.get(i.on))})` : nameOf(i))))];
}

/** What a new task gets from a request, for a department. */
export function taskFor(request, items, department = request.departments[0] || null) {
  const before = conceptsBefore(items, request.id);
  const description = [request.about, request.doneWhen && `Done when: ${request.doneWhen}`, before.length && `Concept: ${before.join(', ')}`, request.askedBy && `Asked by ${request.askedBy}`].filter(Boolean).join('\n');
  return { name: request.name || '', description, department, priority: request.priority || null, due: request.due || null };
}

/** A message for the departments, to paste in a chat. */
export const messageOf = (request, items) => [
  `Task request${request.departments.length ? ` for ${request.departments.map((d) => departmentOf(d).name).join(', ')}` : ''}: ${nameOf(request)}`,
  request.about,
  request.doneWhen && `Done when: ${request.doneWhen}`,
  [request.priority && `Priority: ${priorityName(request.priority)}`, request.due && `Needed by ${formatDate(toDay(request.due), 'long')}`, request.askedBy && `Asked by ${request.askedBy}`].filter(Boolean).join('. '),
  conceptsBefore(items, request.id).length > 0 && `Concept: ${conceptsBefore(items, request.id).join(', ')}`,
].filter(Boolean).join('\n');

/** The tasks of a project to choose from: those that are called about the same first, and then in the order of the boards. */
export function matching(tasks, text, like = '') {
  const words = text.trim().toLowerCase().split(/\s+/);
  const said = like.trim().toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const found = [...tasks.values()].filter((t) => { const all = [t.name, ...t.trail, t.key].join(' ').toLowerCase(); return words.every((w) => all.includes(w)); });
  if (text.trim() || !said.length) return found;
  const score = (t) => { const name = t.name.toLowerCase(); return said.filter((w) => name.includes(w)).length; };
  return found.map((t) => [score(t), t]).sort((a, b) => b[0] - a[0]).map(([, t]) => t);
}
