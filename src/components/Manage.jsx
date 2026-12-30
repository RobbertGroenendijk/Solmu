import { useEffect, useMemo, useRef, useState } from 'react';
import { APP_NAME } from '../config.js';
import { COLORS, allDepartments, currentDepartments, departmentOf, learnDepartments, makeDepartment, nameOf as departmentName, setDepartments } from '../lib/departments.js';
import { download, projectFile, readProjectFile } from '../lib/files.js';
import { boardsOf, leafTasks } from '../lib/graph.js';
import { ORDER } from '../lib/progress.js';
import { makeProject, nameOf, toggleDepartment } from '../lib/projects.js';
import { forget, load, save } from '../lib/storage.js';
import { Icon } from './Icons.jsx';

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** How a project stands: its tasks by status, and how many tasks have each department. */
function statsOf(id) {
  const { board } = load(id);
  const flags = leafTasks(board).map((t) => t.flag);
  const used = new Map();
  boardsOf(board).forEach((g) => g.nodes.forEach((n) => { if (n.department && n.kind === 'work') used.set(n.department, (used.get(n.department) || 0) + 1); }));
  return { total: flags.length, done: flags.filter((f) => f === 'done').length, parts: ORDER.map((s) => ({ id: s.id, count: flags.filter((f) => f === s.id).length })), used };
}

function Project({ project, stats, isOpen, isOnly, onOpen, onChange, onDuplicate, onDelete }) {
  const [choosing, setChoosing] = useState(false);
  const [asking, setAsking] = useState(false);
  const current = currentDepartments();
  const ids = current.map((d) => d.id);
  const uses = current.filter((d) => !project.departments || project.departments.includes(d.id));
  // Tasks keep their department when the project stops using it.
  const leftOver = current.filter((d) => !uses.includes(d) && stats.used.has(d.id));
  return (
    <li className={`project${isOpen ? ' is-open' : ''}`}>
      <div className="project-row">
        <input id={`name-${project.id}`} aria-label="Name of the project" placeholder="Untitled project" value={project.name} onChange={(e) => onChange({ ...project, name: e.target.value })} />
        <button className="button is-main" onClick={onOpen}>{isOpen ? 'Go to boards' : 'Open'}</button>
      </div>
      <div className="project-progress">
        <span className="progress-track" aria-hidden="true">{stats.parts.map((p) => <i key={p.id} className={`flag-${p.id}`} style={{ flexGrow: p.count }} />)}</span>
        <span>{stats.total ? `${stats.done} of ${count(stats.total, 'task')} done` : 'No tasks yet'}</span>
      </div>
      <div className="project-row project-actions">
        <button className="button is-quiet" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
          <svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m3 1.5 4 3.5-4 3.5" /></svg>
          {project.departments ? `${uses.length} of ${count(current.length, 'department')}` : 'All departments'}
        </button>
        <span className="project-tools">
          <button className="button is-quiet" onClick={onDuplicate}>Duplicate</button>
          <button className="button is-quiet" onClick={() => download(projectFile(project, load(project.id).board), nameOf(project))}>Export</button>
          <button className="button is-quiet" disabled={isOnly} title={isOnly ? 'There is always one project' : undefined} onClick={() => setAsking(true)}>Delete</button>
        </span>
      </div>
      {asking && (
        <div className="project-ask" role="alert">
          <p>Delete “{nameOf(project)}” {stats.total ? `with its ${count(stats.total, 'task')}` : ''}? You can’t undo this. Export it first if you want to keep a copy.</p>
          <button className="button is-danger" autoFocus onClick={onDelete}>Delete project</button>
          <button className="button is-quiet" onClick={() => setAsking(false)}>Keep it</button>
        </div>
      )}
      {choosing && (
        <div className="project-departments">
          <p className="hint">Departments you can give to tasks in this project.</p>
          <div role="group" aria-label={`Departments of ${nameOf(project)}`}>
            {current.map((d) => {
              const isOn = uses.includes(d);
              return (
                <button key={d.id} className={`label${isOn ? '' : ' is-empty'}`} style={isOn ? { background: d.color } : undefined} aria-pressed={isOn} onClick={() => onChange(toggleDepartment(project, d.id, ids))}>{d.name}</button>
              );
            })}
          </div>
          {leftOver.length > 0 && <p className="hint">Tasks that already have {leftOver.map((d) => `${d.name} (${stats.used.get(d.id)})`).join(', ')} keep it.</p>}
          <p className="hint">{project.departments ? 'Departments you add later are off in this project.' : 'Departments you add later are included by themselves.'}</p>
        </div>
      )}
    </li>
  );
}

function Projects({ all, stats, onRefresh, onChange, onOpen, onMessage }) {
  const file = useRef(null);
  const focusName = (id) => setTimeout(() => { const el = document.getElementById(`name-${id}`); el?.focus(); el?.select(); }, 30);
  const add = (project, board) => {
    onChange((a) => ({ ...a, projects: [...a.projects, project] }));
    if (board && !save({ board, path: [] }, project.id)) {
      forget(project.id);
      onChange((a) => ({ ...a, projects: a.projects.filter((p) => p.id !== project.id) }));
      onMessage('There is no room left in this browser for another project. Export one and delete it here.');
      return;
    }
    onRefresh();
    focusName(project.id);
  };
  const importFile = async (e) => {
    const picked = e.target.files[0];
    e.target.value = '';
    if (!picked) return;
    try {
      const { name, board, departments, uses } = readProjectFile(JSON.parse(await picked.text()));
      learnDepartments(departments);
      add(makeProject(name, uses), board);
    } catch {
      onMessage(`“${picked.name}” is not a project from ${APP_NAME}. To add a single task, open a project and import it there.`);
    }
  };
  const remove = (id) => {
    onChange((a) => {
      const projects = a.projects.filter((p) => p.id !== id);
      return { projects, open: a.open === id ? projects[0].id : a.open };
    });
    forget(id);
    onRefresh();
  };
  return (
    <>
      <p className="hint">Every project has its own main board. Tasks and wires stay inside their project.</p>
      <ul className="projects">
        {all.projects.map((p) => stats.has(p.id) && (
          <Project key={p.id} project={p} stats={stats.get(p.id)} isOpen={p.id === all.open} isOnly={all.projects.length === 1} onOpen={() => onOpen(p.id)}
            onChange={(next) => onChange((a) => ({ ...a, projects: a.projects.map((o) => (o.id === p.id ? next : o)) }))}
            onDuplicate={() => add(makeProject(`${nameOf(p)} copy`, p.departments), load(p.id).board)} onDelete={() => remove(p.id)} />
        ))}
      </ul>
      <div className="manage-add">
        <button className="button is-main" onClick={() => add(makeProject('New project'))}><Icon name="plus" />New project</button>
        <button className="button" onClick={() => file.current.click()}>Import a project</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={importFile} />
      </div>
    </>
  );
}

function Departments({ all, stats, onMessage }) {
  const [list, setList] = useState(allDepartments);
  const [colouring, setColouring] = useState(null);
  const change = (next) => { setDepartments(next); setList(next); };
  const patch = (id, values) => change(allDepartments().map((d) => (d.id === id ? { ...d, ...values } : d)));
  const usage = (id) => [...stats.values()].reduce((sum, s) => sum + (s.used.get(id) || 0), 0);
  const projectsOff = (id) => all.projects.filter((p) => p.departments && !p.departments.includes(id)).length;
  const add = () => {
    const made = makeDepartment();
    change([...allDepartments(), made]);
    setTimeout(() => document.getElementById(`department-${made.id}`)?.focus(), 30);
  };
  const remove = (d) => {
    const before = allDepartments();
    const tasks = usage(d.id);
    change(tasks ? before.map((o) => (o.id === d.id ? { ...o, isRemoved: true } : o)) : before.filter((o) => o.id !== d.id));
    onMessage(`Removed “${departmentName(d)}”.${tasks ? ` ${count(tasks, 'task still has', 'tasks still have')} it.` : ''}`, () => change(before));
  };
  const removed = list.filter((d) => d.isRemoved && usage(d.id));
  return (
    <>
      <p className="hint">All projects share this list. In Projects you choose which of them a project uses.</p>
      <ul className="department-list">
        {list.filter((d) => !d.isRemoved).map((d) => (
          <li key={d.id}>
            <div className="department-row">
              <button className="swatch" style={{ background: d.color }} aria-expanded={colouring === d.id} title="Change the colour" aria-label={`Colour of ${departmentName(d)}`} onClick={() => setColouring(colouring === d.id ? null : d.id)} />
              <input id={`department-${d.id}`} aria-label="Name of the department" placeholder="Untitled department" value={d.name} onChange={(e) => patch(d.id, { name: e.target.value })} />
              <span className="hint">{usage(d.id) ? count(usage(d.id), 'task') : 'Not used'}{projectsOff(d.id) > 0 && `, off in ${count(projectsOff(d.id), 'project')}`}</span>
              <button className="icon-button" title="Remove" aria-label={`Remove ${departmentName(d)}`} onClick={() => remove(d)}><Icon name="trash" /></button>
            </div>
            {colouring === d.id && (
              <div className="swatches" role="group" aria-label={`Colour of ${departmentName(d)}`}>
                {COLORS.map((c, i) => <button key={c} className="swatch" style={{ background: c }} aria-label={`Colour ${i + 1}`} aria-pressed={c === d.color} onClick={() => { patch(d.id, { color: c }); setColouring(null); }} />)}
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="manage-add"><button className="button is-main" onClick={add}><Icon name="plus" />Add department</button></div>
      {removed.length > 0 && (
        <section className="removed">
          <h3>Removed, but still on tasks</h3>
          <ul className="department-list">
            {removed.map((d) => (
              <li key={d.id} className="department-row">
                <span className="label" style={{ background: d.color }}>{departmentOf(d.id).name}</span>
                <span className="hint">{count(usage(d.id), 'task')}</span>
                <button className="button" onClick={() => patch(d.id, { isRemoved: undefined })}>Bring back</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const PAGES = [['projects', 'Projects'], ['departments', 'Departments']];

/** The page to manage projects and departments. The boards are closed while it is open, so what it changes shows everywhere. */
export default function Manage({ page, onPage, all, onChange, onOpen, onClose }) {
  const [changes, setChanges] = useState(0);
  const stats = useMemo(() => new Map(all.projects.map((p) => [p.id, statsOf(p.id)])), [all.projects.map((p) => p.id).join(), changes]);
  const [message, setMessage] = useState(null); // { text, undo }
  useEffect(() => setMessage(null), [page]);
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(null), 8000);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { if (e.target.matches('input')) e.target.blur(); else onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const say = (text, undo) => setMessage({ text, undo });
  const open = all.projects.find((p) => p.id === all.open) || all.projects[0];
  return (
    <div className="manage">
      <header className="bar">
        <button className="button" onClick={onClose}><Icon name="up" /><span className="wide-only">Back to {nameOf(open)}</span><span className="narrow-only">Back</span></button>
        <nav className="segments is-two" aria-label="Manage">
          {PAGES.map(([id, name]) => <button key={id} aria-pressed={page === id} onClick={() => onPage(id)}>{name}</button>)}
        </nav>
      </header>
      <main>
        <div className="manage-page">
          <h2>{PAGES.find(([id]) => id === page)[1]}</h2>
          {page === 'projects'
            ? <Projects all={all} stats={stats} onRefresh={() => setChanges((n) => n + 1)} onChange={onChange} onOpen={onOpen} onMessage={say} />
            : <Departments all={all} stats={stats} onMessage={say} />}
          <p className="hint">Changes are saved right away, in this browser only.</p>
        </div>
      </main>
      {message && <div className="message" role="status">{message.text}{message.undo && <button onClick={() => { message.undo(); setMessage(null); }}>Undo</button>}</div>}
    </div>
  );
}
