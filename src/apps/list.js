// The apps of the suite, in the order of the menu at the top left. They share the projects, people and settings, and each keeps
// its own work per project. What each looks like is in views.js.
const LAST = 'solmu:app'; // Which one you used last.

export const APPS = [
  { id: 'tasks', name: 'Task graph', icon: 'arrange', hint: 'What has to be done, and what waits for what' },
  { id: 'concepts', name: 'Concept graph', icon: 'picture', hint: 'Images to draw on, and ideas that branch off' },
];

export function lastApp() {
  try { const id = localStorage.getItem(LAST); return APPS.some((a) => a.id === id) ? id : APPS[0].id; } catch { return APPS[0].id; }
}
export const keepApp = (id) => { try { localStorage.setItem(LAST, id); } catch { /* It starts with the first one next time. */ } };
