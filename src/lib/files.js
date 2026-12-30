// Files to keep work in, or to take it to another browser.
import { readMain } from './board.js';
import { departmentsFor } from './departments.js';

/** Lets the browser save something as a file. */
export function download(content, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }));
  link.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'task'}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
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
