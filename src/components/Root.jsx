import { useEffect, useRef, useState } from 'react';
import App from '../App.jsx';
import { reloadDepartments, useOnly } from '../lib/departments.js';
import { changeProjects, loadProjects } from '../lib/projects.js';
import Manage from './Manage.jsx';

/** Shows the boards of the open project, or the page to manage projects and departments. */
export default function Root() {
  const [all, setAll] = useState(loadProjects);
  const [page, setPage] = useState(null); // 'projects', 'departments', or null for the boards
  // Another tab can change the lists. The project that is open here stays open.
  useEffect(() => {
    const listen = (e) => {
      if (e.key === 'solmu:departments') { reloadDepartments(); setAll((a) => ({ ...a })); }
      if (e.key === 'solmu:projects') setAll((a) => { const next = loadProjects(); return { ...next, open: next.projects.some((p) => p.id === a.open) ? a.open : next.open }; });
    };
    window.addEventListener('storage', listen);
    return () => window.removeEventListener('storage', listen);
  }, []);

  // Right away, because boards are only saved for a project that is in the list.
  const now = useRef(all);
  now.current = all;
  const change = (fn) => {
    now.current = changeProjects((stored) => fn({ ...stored, open: now.current.open }));
    setAll(now.current);
  };
  const open = (id) => { change((a) => ({ ...a, open: id })); setPage(null); };
  const project = all.projects.find((p) => p.id === all.open) || all.projects[0];
  useOnly(project.departments);

  if (page) return <Manage page={page} onPage={setPage} all={all} onChange={change} onOpen={open} onClose={() => setPage(null)} />;
  return <App key={project.id} project={project} projects={all.projects} onOpenProject={open} onManage={setPage} />;
}
