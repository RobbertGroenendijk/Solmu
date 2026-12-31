// Files to keep work in, or to take it to another browser.
import { readMain } from './board.js';
import { departmentsFor } from './departments.js';

/** Lets the browser save something as a file. */
export const download = (content, name) => downloadBlob(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }), name, 'json');
export function downloadBlob(blob, name, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'task'}.${type}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

/** Everything in a project. `uses` are the departments it is limited to. */
export const projectFile = (project, board) => ({ name: project.name, board, departments: departmentsFor(board), uses: project.departments });

/** A project from such a file: { name, board, departments, uses }. Throws when it is something else, such as one task. */
export function readProjectFile(file) {
  if (!Array.isArray(file?.board?.nodes)) throw new Error('Not a project');
  const { board } = readMain(file.board);
  return {
    name: typeof file.name === 'string' ? file.name : 'Imported project',
    board,
    departments: file.departments,
    uses: Array.isArray(file.uses) ? file.uses.map(String) : null,
  };
}
