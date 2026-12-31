// What each app in list.js shows. Every one of them gets the open project, all projects, and how to go somewhere else:
// { app, onApp, project, projects, onOpenProject, onManage }.
import ConceptApp from './concepts/ConceptApp.jsx';
import TaskApp from './tasks/TaskApp.jsx';

export const VIEWS = { tasks: TaskApp, concepts: ConceptApp };
