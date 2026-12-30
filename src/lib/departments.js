// The departments a task can be given: one list for all projects, kept in this browser. A project can use a part of it.
import { DEPARTMENTS } from '../config.js';
import { readCrew } from './crew.js';
import { newId } from './graph.js';
import { readShared, writeShared } from './shared.js';

export const DEPARTMENTS_KEY = 'solmu:departments';
const KEY = DEPARTMENTS_KEY;
// As far apart as possible, also for people who see red and green alike, and light enough for dark text.
export const COLORS = ['#a76aea', '#ae7d52', '#f66280', '#76acff', '#ef7dde', '#0fcf4b', '#abe621', '#0cdfbb', '#95defe', '#fe9d00', '#f3f3f3', '#fffb79', '#f234bc', '#949b02', '#ffbcd9', '#91ffb3'];
// The colours there were before, in the same order. They were too much alike, so saved departments get the new ones.
const EARLIER = ['#b9a7dc', '#cbb99e', '#dd9f90', '#8fb6dc', '#d9a1c3', '#a5b8a0', '#a4a3e4', '#7fc2bf', '#9fcbe3', '#d3a878', '#bdbdbd', '#e0c56e', '#9ccf9a', '#e59aa8', '#b8cf73', '#c2a6e8'];
const renewed = (color) => COLORS[EARLIER.indexOf(color.toLowerCase())] || color;

/** A department as saved: { id, name, color, isRemoved } and who works there (see crew.js), or null when it is something else. */
function read(raw) {
  if (!raw || typeof raw.id !== 'string' || !/^[\w-]+$/.test(raw.id) || typeof raw.name !== 'string') return null;
  const color = /^#[0-9a-f]{6}$/i.test(raw.color) ? renewed(raw.color) : COLORS[10];
  return { id: raw.id, name: raw.name, color, ...readCrew(raw), ...(raw.isRemoved === true ? { isRemoved: true } : {}) };
}
function readList() {
  try {
    const list = JSON.parse(readShared(KEY));
    if (Array.isArray(list)) return list.map(read).filter((d, i, all) => d && all.findIndex((o) => o?.id === d.id) === i);
  } catch { /* Storage is unavailable, or has something else. */ }
  return DEPARTMENTS;
}

let list = readList();
let version = 0; // Goes up when the list changes, for what is worked out with it.
let used = null; // The ids that the open project uses, or null for all.

/** Every department, also those that were removed while tasks still had them. */
export const allDepartments = () => list;
export const departmentsVersion = () => version;
/** Those to choose from in the open project. */
export const departments = () => currentDepartments().filter((d) => !used || used.includes(d.id));
/** Those that exist, whatever the project. */
export const currentDepartments = () => list.filter((d) => !d.isRemoved).map((d) => ({ ...d, name: nameOf(d) }));

export const nameOf = (d) => d.name.trim() || 'Untitled department';
export function departmentOf(id) {
  const found = list.find((d) => d.id === id);
  return found ? { ...found, name: nameOf(found) } : { id, name: 'Other', color: '#a8a8a8' };
}
/** Where a department comes in a list. Unknown ones come after the others, and tasks without one are last. */
export const departmentRank = (id) => (id ? list.findIndex((d) => d.id === id) + 1 || 998 : 999);

export function setDepartments(next) {
  list = next;
  version += 1;
  try { writeShared(KEY, JSON.stringify(list)); } catch { /* Forgotten after this visit. */ }
}
export const reloadDepartments = () => { list = readList(); version += 1; };
/** Says which departments the open project uses. */
export const useOnly = (ids) => { used = ids; };

export function makeDepartment() {
  const taken = list.map((d) => d.color);
  return { id: `d-${newId()}`, name: '', color: COLORS.find((c) => !taken.includes(c)) || COLORS[list.length % COLORS.length] };
}

/** What a file needs to show its departments elsewhere: those that its tasks have. */
export function departmentsFor(graph) {
  const ids = new Set();
  const visit = (g) => g.nodes.forEach((n) => { if (n.department) ids.add(n.department); if (n.inside) visit(n.inside); });
  visit(graph);
  return list.filter((d) => ids.has(d.id)).map(({ id, name, color }) => ({ id, name, color }));
}
/** Adds the departments from a file that are not here yet. */
export function learnDepartments(raw) {
  const news = (Array.isArray(raw) ? raw : []).map(read).filter((d) => d && !list.some((o) => o.id === d.id)).map(({ isRemoved, ...d }) => d);
  if (news.length) setDepartments([...list, ...news]);
}
