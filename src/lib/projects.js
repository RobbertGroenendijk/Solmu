// Projects: each has a main board of its own. The boards are kept apart, so a large project does not slow down another.
// The first project has the place where everything was kept before there were projects.
import { newId } from './graph.js';
import { readShared, writeShared } from './shared.js';

export const PROJECTS_KEY = 'solmu:projects';
const KEY = PROJECTS_KEY;
export const FIRST = 'main';

/** Where the boards of a project are kept. */
export const boardKey = (id) => (id === FIRST ? 'solmu:v3' : `solmu:v3:${id}`);
export const nameOf = (project) => project.name.trim() || 'Untitled project';

const usual = () => ({ open: FIRST, projects: [{ id: FIRST, name: 'My project', departments: null }] });

/** { open, projects: [{ id, name, departments }] }. `departments` has the ids a project uses, or is null for all of them. */
export function loadProjects() {
  try {
    const raw = JSON.parse(readShared(KEY));
    const projects = raw.projects.filter((p, i, all) => /^[\w-]+$/.test(p?.id ?? '') && all.findIndex((o) => o?.id === p.id) === i).map((p) => ({
      id: String(p.id), name: typeof p.name === 'string' ? p.name : '', departments: Array.isArray(p.departments) ? p.departments.map(String) : null,
    }));
    if (projects.length) return { projects, open: projects.some((p) => p.id === raw.open) ? raw.open : projects[0].id };
  } catch { /* There is only the first one. */ }
  return usual();
}

/** Returns false when the browser refused to store it. */
export function saveProjects(all) {
  try { writeShared(KEY, JSON.stringify(all)); return true; } catch { return false; }
}

/** Changes the list as it is now, because another tab may have changed it too. */
export function changeProjects(fn) {
  const next = fn(loadProjects());
  saveProjects(next);
  return next;
}

export const makeProject = (name, departments = null) => ({ id: `p-${newId()}`, name, departments });

/** Turns a department on or off for a project. `current` are the ids that exist. With all of them on, later ones join by themselves. */
export function toggleDepartment(project, id, current) {
  const now = project.departments || current;
  const next = now.includes(id) ? now.filter((d) => d !== id) : [...now, id];
  return { ...project, departments: current.every((d) => next.includes(d)) ? null : next };
}
