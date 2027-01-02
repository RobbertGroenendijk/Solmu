// Everything in one file, and when it is time to make one. As long as the work is only in this browser, clearing its data
// deletes it all.
import { readMain } from './board.js';
import { DEPARTMENTS_KEY, allDepartments, learnDepartments, reloadDepartments, setDepartments } from './departments.js';
import { changeProjects, loadProjects, makeProject } from './projects.js';
import { inBrowser, readShared } from './shared.js';
import { load, save } from './storage.js';
import { loadTemplates, readTemplates, saveTemplates } from './templates.js';

const KEY = 'solmu:backups';
const DAY = 24 * 60 * 60 * 1000;

/** Every project with its boards, the departments and the templates. `open` is { id, board } of boards that are not saved yet. */
export function makeBackup(open = null, now = new Date()) {
  const { projects } = loadProjects();
  return {
    kind: 'solmu-backup',
    at: now.toISOString(),
    projects: projects.map((p) => ({ id: p.id, name: p.name, uses: p.departments, board: p.id === open?.id ? open.board : load(p.id).board })),
    departments: allDepartments(),
    templates: loadTemplates(),
  };
}
export const isBackup = (file) => file?.kind === 'solmu-backup' && Array.isArray(file.projects);

/** What is in a backup file: { at, projects: [{ id, name, uses, board }], departments, templates }. Throws when it is something else. */
export function readBackup(file) {
  if (!isBackup(file)) throw new Error('Not a backup');
  const projects = file.projects.filter((p) => /^[\w-]+$/.test(p?.id ?? '')).map((p) => ({
    id: String(p.id), name: typeof p.name === 'string' ? p.name : '', uses: Array.isArray(p.uses) ? p.uses.map(String) : null, board: readMain(p.board).board,
    ...(p.concepts ? { concepts: p.concepts } : {}), // Read by the app it is from.
  }));
  if (!projects.length) throw new Error('Nothing in it');
  return { at: Number.isNaN(Date.parse(file.at)) ? null : file.at, projects, departments: file.departments, templates: readTemplates(file.templates), ...(file.files ? { files: file.files } : {}), ...(file.conceptTemplates ? { conceptTemplates: file.conceptTemplates } : {}) };
}

/** The same as a backup, of what is kept in this browser while a team is open. */
export function browserBackup() {
  const backup = inBrowser(() => { reloadDepartments(); return makeBackup(); });
  reloadDepartments();
  return backup;
}
/** Puts projects from a backup in with what a team shares. They get ids of their own, because every browser has a first project. */
export function bringOver(backup, ids) {
  if (readShared(DEPARTMENTS_KEY)) learnDepartments(backup.departments); else setDepartments(backup.departments);
  const templates = loadTemplates();
  const news = backup.templates.filter((t) => !templates.some((o) => o.id === t.id));
  if (news.length) saveTemplates([...templates, ...news]);
  const list = backup.projects.filter((p) => ids.includes(p.id)).map((p) => ({ ...makeProject(p.name, p.uses), board: p.board }));
  addProjects(list.map(({ board, ...p }) => p));
  list.forEach((p) => save({ board: p.board, path: [] }, p.id));
  return backup.projects.filter((p) => ids.includes(p.id)).map((p, i) => [p.id, list[i].id]); // From which project to which.
}
/** A team starts without projects, so the list does not begin with the usual first one. */
export const addProjects = (list) => changeProjects((all) => {
  const there = readShared('solmu:projects') ? all.projects : [];
  return { open: there.length ? all.open : list[0]?.id, projects: [...there, ...list] };
});

/** { last, since, later }: when the last backup was made, when the first change after it was, and until when not to ask. */
export function backupState() {
  const time = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
  try {
    const raw = JSON.parse(localStorage.getItem(KEY)) || {};
    return { last: time(raw.last), since: time(raw.since), later: time(raw.later) };
  } catch { return { last: null, since: null, later: null }; }
}
function keep(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* It asks again next time. */ }
}
export function noteChange(now = new Date()) {
  const state = backupState();
  if (!state.since) keep({ ...state, since: now.toISOString() });
}
export const noteBackup = (now = new Date()) => keep({ last: now.toISOString(), since: null, later: null });
export const askLater = (now = new Date()) => keep({ ...backupState(), later: new Date(now.getTime() + DAY).toISOString() });

/** Whether to ask for a backup: when there has been a change that long ago. `every` is in days, or 0 for never. */
export function isBackupDue({ since, later }, every, now = new Date()) {
  return Boolean(every && since && now - Date.parse(since) >= every * DAY && !(later && Date.parse(later) > now));
}
export const backupName = (now = new Date()) => `solmu-backup-${now.toISOString().slice(0, 10)}`;
