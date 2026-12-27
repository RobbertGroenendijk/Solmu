export const APP_NAME = 'Solmu';

// Departments offered in the add-node menu. Add, rename or recolour them here.
// Keep the ids stable: saved nodes refer to them.
export const DEPARTMENTS = [
  { id: 'design', name: 'Game design', color: '#b9a7dc' },
  { id: 'narrative', name: 'Narrative', color: '#cbb99e' },
  { id: 'concept', name: 'Concept art', color: '#dd9f90' },
  { id: 'art3d', name: '3D art', color: '#8fb6dc' },
  { id: 'animation', name: 'Animation', color: '#d9a1c3' },
  { id: 'level', name: 'Level design', color: '#a5b8a0' },
  { id: 'vfx', name: 'VFX', color: '#a4a3e4' },
  { id: 'code', name: 'Code', color: '#7fc2bf' },
  { id: 'ui', name: 'UI', color: '#9fcbe3' },
  { id: 'audio', name: 'Audio', color: '#d3a878' },
  { id: 'qa', name: 'QA', color: '#bdbdbd' },
];

export const departmentOf = (id) =>
  DEPARTMENTS.find((d) => d.id === id) || { id, name: 'Other', color: '#a8a8a8' };

// What people can set on a task.
export const STATUSES = [
  { id: 'todo', name: 'To do' },
  { id: 'progress', name: 'In progress' },
  { id: 'done', name: 'Done' },
];

// What a flag can show. Ready is worked out from the wires, so it is never set by hand.
export const FLAGS = [STATUSES[0], { id: 'ready', name: 'Ready' }, STATUSES[1], STATUSES[2]];

export const flagName = (id) => FLAGS.find((s) => s.id === id).name;
