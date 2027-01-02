// Files with the work of all apps in them. An app that keeps something of its own per project adds it here, so that a backup has
// it, and so that it goes along when a project is copied or deleted.
import { backupName, makeBackup, noteBackup } from '../lib/backups.js';
import { download, projectFile } from '../lib/files.js';
import { nameOf } from '../lib/projects.js';
import { filesOf } from '../lib/payload-files.js';
import { canvasFile, copyCanvas, forgetCanvas, putCanvas, roomForVideos } from './concepts/store.js';
import { SHELF } from './concepts/templates.js';

/** What the other apps have of a project, for in a file. */
const extrasOf = async (id, room) => { const concepts = await canvasFile(id, room); return concepts ? { concepts } : {}; };

const TOO_MUCH = 'There was no room in the file for all videos and payload files. Keep the originals of those yourself.';
/** Saves everything as one file. `open` is the main board that is not stored yet, as { id, board }. Gives what is not in it, as a sentence, or nothing. */
export async function saveBackup(open = null) {
  const backup = makeBackup(open);
  const room = roomForVideos();
  let isWhole = true;
  for (const p of backup.projects) { try { Object.assign(p, await extrasOf(p.id, room)); } catch { isWhole = false; } } // eslint-disable-line no-await-in-loop
  try { const files = await filesOf(backup.projects.flatMap((p) => p.board.nodes), room); if (files) backup.files = files; } catch { isWhole = false; }
  try { const shelf = await canvasFile(SHELF, room); if (shelf) backup.conceptTemplates = shelf; } catch { isWhole = false; }
  download(backup, backupName());
  noteBackup();
  return !isWhole ? 'The concept graphs or payload files could not be read, so they are not all in this backup.' : room.isLacking ? TOO_MUCH : '';
}
export async function saveProject(project, board) {
  const room = roomForVideos();
  const extras = await extrasOf(project.id, room).catch(() => null);
  const files = await filesOf(board.nodes, room).catch(() => null);
  download({ ...projectFile(project, board), ...extras, ...(files ? { files } : {}) }, nameOf(project));
  return !extras ? 'The concept graph could not be read, so it is not in this file.' : room.isLacking ? TOO_MUCH : '';
}
/** Puts your own templates from a backup in with those that are there. */
export const putTemplates = async (backup) => { if (backup?.conceptTemplates) await putCanvas(SHELF, backup.conceptTemplates, (items, there) => [...there.filter((t) => !items.some((i) => i.id === t.id)), ...items]); };
/** Puts what the other apps had in such a file into a project. */
export async function putExtras(id, file) { if (file?.concepts) await putCanvas(id, file.concepts); }
export const copyExtras = (from, to) => copyCanvas(from, to).catch(() => {});
export const forgetExtras = (id) => forgetCanvas(id).catch(() => {});
