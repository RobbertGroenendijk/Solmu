import { useEffect, useRef, useState } from 'react';
import { keepApp, lastApp } from '../apps/list.js';
import { VIEWS } from '../apps/views.js';
import { DEPARTMENTS_KEY, reloadDepartments, useOnly } from '../lib/departments.js';
import { PROJECTS_KEY, changeProjects, loadProjects } from '../lib/projects.js';
import { listenShared } from '../lib/shared.js';
import Manage from './Manage.jsx';

/** Shows the open project in one of the apps, or the page to manage projects and departments. */
export default function Root() {
  const [all, setAll] = useState(loadProjects);
  const [page, setPage] = useState(null); // 'projects', 'departments', 'team', or null for the boards
  const [app, setApp] = useState(lastApp);
  const [fromTimeline, setFromTimeline] = useState(false); // So that you come back to it.
  const [goal, setGoal] = useState(null); // What to show in the app you go to, when you come there for something.
  // Another tab can change the lists. The project that is open here stays open.
  useEffect(() => {
    return listenShared((key) => {
      if (key === DEPARTMENTS_KEY) { reloadDepartments(); setAll((a) => ({ ...a })); }
      if (key === PROJECTS_KEY) setAll((a) => { const next = loadProjects(); return { ...next, open: next.projects.some((p) => p.id === a.open) ? a.open : next.open }; });
    });
  }, []);

  // Right away, because boards are only saved for a project that is in the list.
  const now = useRef(all);
  now.current = all;
  const change = (fn) => {
    now.current = changeProjects((stored) => fn({ ...stored, open: now.current.open }));
    setAll(now.current);
  };
  const open = (id) => { setGoal(null); change((a) => ({ ...a, open: id })); setFromTimeline(false); setPage(null); };
  const manage = (which, isOnTimeline = false) => { setGoal(null); setFromTimeline(isOnTimeline); setPage(which); };
  const project = all.projects.find((p) => p.id === all.open) || all.projects[0];
  useOnly(project.departments);

  if (page) return <Manage page={page} onPage={setPage} all={all} onChange={change} onOpen={open} onClose={() => setPage(null)} />;
  const View = VIEWS[app];
  return <View key={`${app} ${project.id}`} app={app} goal={goal} onApp={(id, to = null) => { setGoal(to); keepApp(id); setApp(id); setFromTimeline(false); }} project={project} projects={all.projects} onOpenProject={open} onManage={manage} startOnTimeline={fromTimeline} />;
}
