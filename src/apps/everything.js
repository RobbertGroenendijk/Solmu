// Files with the work of all apps in them. An app that keeps something of its own per project adds it here, so that a backup has
// it, and so that it goes along when a project is copied or deleted.
import { backupName, makeBackup, noteBackup } from '../lib/backups.js';
import { download, projectFile } from '../lib/files.js';
import { nameOf } from '../lib/projects.js';
import { canvasFile, copyCanvas, forgetCanvas, putCanvas } from './concepts/store.js';

/** What the other apps have of a project, for in a file. */
const extrasOf = async (id) => { const concepts = await canvasFile(id); return concepts ? { concepts } : {}; };

/** Saves everything as one file. `open` is the main board that is not stored yet, as { id, board }. Gives whether all of it could be read. */
export async function saveBackup(open = null) {
  const backup = makeBackup(open);
  let isWhole = true;
  for (const p of backup.projects) { try { Object.assign(p, await extrasOf(p.id)); } catch { isWhole = false; } } // eslint-disable-line no-await-in-loop
  download(backup, backupName());
  noteBackup();
  return isWhole;
}
export async function saveProject(project, board) {
  const extras = await extrasOf(project.id).catch(() => null);
  download({ ...projectFile(project, board), ...extras }, nameOf(project));
  return Boolean(extras);
}
/** Puts what the other apps had in such a file into a project. */
export async function putExtras(id, file) { if (file?.concepts) await putCanvas(id, file.concepts); }
export const copyExtras = (from, to) => copyCanvas(from, to).catch(() => {});
export const forgetExtras = (id) => forgetCanvas(id).catch(() => {});
