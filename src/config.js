export const APP_NAME = 'Solmu';

// Departments a task can be assigned to, with the colour of their label. Add, rename or recolour them here.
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

// To do turns into awaiting by itself, once everything a task depends on is done.
// The id of awaiting is 'ready', so that saved boards and exported files keep working.
export const FLAGS = [
  { id: 'todo', name: 'To do' },
  { id: 'ready', name: 'Awaiting' },
  { id: 'progress', name: 'In progress' },
  { id: 'review', name: 'In review' }, // Finished, and waiting for someone's approval. What comes after it still waits.
  { id: 'blocked', name: 'Blocked' },
  { id: 'done', name: 'Done' },
  { id: 'cut', name: 'Cut' }, // No longer part of the work. Everything downstream becomes blocked.
];

// From what comes first to what can wait. A sub-task takes over the priority of the task it is in.
export const PRIORITIES = [
  { id: 'urgent', name: 'Urgent' },
  { id: 'high', name: 'High' },
  { id: 'normal', name: 'Normal' },
  { id: 'low', name: 'Low' },
];
export const priorityName = (id) => PRIORITIES.find((p) => p.id === id).name;

export const flagName = (id) => FLAGS.find((s) => s.id === id).name;

// What a notify node can listen for. The ids other than 'change' and 'all' are those of the flags.
export const TRIGGERS = [
  { id: 'change', name: 'On change', hint: 'Any change of status' },
  { id: 'ready', name: 'On awaiting', hint: 'A task can start' },
  { id: 'progress', name: 'On start', hint: 'A task is in progress' },
  { id: 'review', name: 'On review', hint: 'A task is ready to be approved' },
  { id: 'blocked', name: 'On block', hint: 'A task is blocked' },
  { id: 'done', name: 'On complete', hint: 'A task is done' },
  { id: 'all', name: 'On all complete', hint: 'Everything wired in is done' },
  { id: 'cut', name: 'On cut', hint: 'A task is cut' },
];

// How a visualiser can show progress.
export const CHARTS = [
  { id: 'ring', name: 'Ring', hint: 'Part done, split by status' },
  { id: 'bar', name: 'Bar', hint: 'One bar, split by status' },
  { id: 'status', name: 'Status bars', hint: 'A bar for each status' },
  { id: 'departments', name: 'Department bars', hint: 'A bar for each department' },
  { id: 'tiles', name: 'Tiles', hint: 'A square for each task' },
  { id: 'number', name: 'Number', hint: 'Only how much is done' },
];
// Which tasks it counts.
export const SCOPES = [
  { id: 'before', name: 'Everything before it' },
  { id: 'wired', name: 'Only wired in' },
];
