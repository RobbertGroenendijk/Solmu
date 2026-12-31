// What each app in list.js shows. Every one of them gets the open project, all projects, and how to go somewhere else:
// { app, onApp, project, projects, onOpenProject, onManage, goal }. Going to
// another app can be for something in it: onApp(id, goal) gives it that goal, such as { id } of a node.
import ConceptApp from './concepts/ConceptApp.jsx';
import TaskApp from './tasks/TaskApp.jsx';

export const VIEWS = { tasks: TaskApp, concepts: ConceptApp };
