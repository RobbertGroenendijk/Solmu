import { useEffect, useMemo, useRef, useState } from 'react';
import { APP_NAME } from '../config.js';
import { COLORS, allDepartments, currentDepartments, departmentOf, learnDepartments, makeDepartment, nameOf as departmentName, setDepartments } from '../lib/departments.js';
import { copyExtras, forgetExtras, putExtras, putTemplates, saveBackup, saveProject } from '../apps/everything.js';
import { putFiles } from '../lib/payload-files.js';
import { browserBackup, isBackup, readBackup } from '../lib/backups.js';
import { loadTemplates, saveTemplates } from '../lib/templates.js';
import { momentOf } from './Talk.jsx';
import { readProjectFile } from '../lib/files.js';
import { LIMITS, USUAL, readAmount } from '../lib/crew.js';
import { boardsOf, leafTasks, newId } from '../lib/graph.js';
import { ORDER } from '../lib/progress.js';
import { peopleIn } from '../lib/people.js';
import { loadProjects, makeProject, nameOf, toggleDepartment } from '../lib/projects.js';
import { canChange, isTeam } from '../lib/shared.js';
import { forget, load, save } from '../lib/storage.js';
import { Icon } from './Icons.jsx';
import { DatabaseNow, DatabaseSetup } from './Database.jsx';
import { BringOver, People, ProjectAccess, useAccess, whoSees } from './Team.jsx';

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** How a project stands: its tasks by status, and how many tasks have each department. */
function statsOf(id) {
  const { board } = load(id);
  const flags = leafTasks(board).map((t) => t.flag);
  const used = new Map();
  boardsOf(board).forEach((g) => g.nodes.forEach((n) => { if (n.department && n.kind === 'work') used.set(n.department, (used.get(n.department) || 0) + 1); }));
  return { people: peopleIn([board]), total: flags.length, done: flags.filter((f) => f === 'done').length, parts: ORDER.map((s) => ({ id: s.id, count: flags.filter((f) => f === s.id).length })), used };
}

function Project({ project, stats, isOpen, isOnly, team, onOpen, onChange, onDuplicate, onDelete, onMessage }) {
  const [sharing, setSharing] = useState(false);
  const isLimited = team.known?.access.get(project.id)?.limited;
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
        {team.known && (team.isAdmin
          ? <button className="button is-quiet" aria-expanded={sharing} onClick={() => setSharing(!sharing)}><svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m3 1.5 4 3.5-4 3.5" /></svg>{whoSees(team.known, project.id)}</button>
          : isLimited && <span className="hint">{whoSees(team.known, project.id)}</span>)}
        <span className="project-tools">
          {/* A copy is open to the team until a manager limits it, so only they copy a limited project. */}
          {(!isLimited || team.isAdmin) && <button className="button is-quiet" onClick={onDuplicate}>Duplicate</button>}
          <button className="button is-quiet" onClick={async () => { const lacks = await saveProject(project, load(project.id).board); if (lacks) onMessage(lacks); }}>Export</button>
          <button className="button is-quiet" disabled={isOnly} title={isOnly ? 'There is always one project' : undefined} onClick={() => setAsking(true)}>Delete</button>
        </span>
      </div>
      {sharing && team.known && <ProjectAccess id={project.id} known={team.known} connection={team.connection} onMessage={onMessage} onCancel={() => setSharing(false)} onDone={async () => { await team.refresh(); setSharing(false); }} />}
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
  const team = useAccess();
  /** Who sees the copy is settled before there is anything in it. */
  const duplicate = async (p) => {
    const copy = makeProject(`${nameOf(p)} copy`, p.departments);
    const access = team.known?.access.get(p.id);
    try { if (access?.limited) await team.connection.setProjectAccess(copy.id, access); } catch (error) { onMessage(error.message); return; }
    if (add(copy, load(p.id).board)) copyExtras(p.id, copy.id);
    if (access?.limited) team.refresh();
  };
  const [bringing, setBringing] = useState(null);
  const [restoring, setRestoring] = useState(null); // A backup that was opened, until you choose what to do with it.
  /** Puts back what is in a backup. Projects that are not in it stay. As copies, everything in it is added next to what is here. */
  const restore = (asCopies) => {
    learnDepartments(restoring.departments);
    const templates = loadTemplates();
    saveTemplates([...templates, ...restoring.templates.filter((t) => !templates.some((o) => o.id === t.id))]);
    const list = restoring.projects.map((p) => (asCopies ? { ...p, id: makeProject('').id, name: `${nameOf(p)} (backup)` } : p));
    onChange((a) => ({
      ...a,
      projects: [...a.projects.map((o) => { const p = list.find((x) => x.id === o.id); return p ? { id: p.id, name: p.name, departments: p.uses } : o; }),
        ...list.filter((p) => !a.projects.some((o) => o.id === p.id)).map((p) => ({ id: p.id, name: p.name, departments: p.uses }))],
    }));
    const failed = list.filter((p) => !save({ board: p.board, path: [] }, p.id));
    putTemplates(restoring).catch(() => {});
    putFiles(restoring.files).catch(() => {});
    list.forEach((p) => putExtras(p.id, p).catch(() => onMessage('There was no room in this browser for the concept graphs.')));
    setRestoring(null);
    onRefresh();
    onMessage(failed.length ? `There was no room in this browser for ${failed.map((p) => `“${nameOf(p)}”`).join(', ')}.` : `Restored ${count(list.length, 'project')}.`);
  };
  const backUp = async () => { const lacks = await saveBackup(); if (lacks) onMessage(lacks); };
  const focusName = (id) => setTimeout(() => { const el = document.getElementById(`name-${id}`); el?.focus(); el?.select(); }, 30);
  const add = (project, board) => {
    onChange((a) => ({ ...a, projects: [...a.projects, project] }));
    if (board && !save({ board, path: [] }, project.id)) {
      forget(project.id);
      onChange((a) => ({ ...a, projects: a.projects.filter((p) => p.id !== project.id) }));
      onMessage('There is no room left in this browser for another project. Export one and delete it here.');
      return false;
    }
    onRefresh();
    focusName(project.id);
    return true;
  };
  const importFile = async (e) => {
    const picked = e.target.files[0];
    e.target.value = '';
    if (!picked) return;
    try {
      const said = JSON.parse(await picked.text());
      if (isBackup(said)) { setRestoring(readBackup(said)); return; }
      const { name, board, departments, uses } = readProjectFile(said);
      learnDepartments(departments);
      const made = makeProject(name, uses);
      await putFiles(said.files).catch(() => {});
      if (add(made, board)) await putExtras(made.id, said);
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
    forgetExtras(id);
    onRefresh();
  };
  return (
    <>
      <p className="hint">Every project has its own main board. Tasks and wires stay inside their project.</p>
      <ul className="projects">
        {all.projects.map((p) => stats.has(p.id) && (
          <Project key={p.id} project={p} stats={stats.get(p.id)} isOpen={p.id === all.open} isOnly={all.projects.length === 1} team={team} onMessage={onMessage} onOpen={() => onOpen(p.id)}
            onChange={(next) => onChange((a) => ({ ...a, projects: a.projects.map((o) => (o.id === p.id ? next : o)) }))}
            onDuplicate={() => duplicate(p)} onDelete={() => remove(p.id)} />
        ))}
      </ul>
      <div className="manage-add">
        <button className="button is-main" onClick={() => add(makeProject('New project'))}><Icon name="plus" />New project</button>
        <button className="button" onClick={() => file.current.click()}>Import a project or backup</button>
        <button className="button" onClick={backUp}>Back up everything</button>
        {isTeam() && <button className="button" onClick={() => setBringing(browserBackup())}>Bring projects from this browser</button>}
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={importFile} />
      </div>
      {bringing && (
        <div className="project-ask is-tall">
          <BringOver backup={bringing} onDone={() => { setBringing(null); onChange((a) => ({ ...loadProjects(), open: a.open })); onRefresh(); }} onCancel={() => setBringing(null)} />
        </div>
      )}
      {restoring && (
        <div className="project-ask" role="alert">
          <p>This backup{restoring.at ? ` from ${momentOf(restoring.at)}` : ''} has {restoring.projects.map((p) => `“${nameOf(p)}”`).join(', ')}. {restoring.projects.some((p) => all.projects.some((o) => o.id === p.id)) ? 'Restoring replaces the projects that are here too, and you can’t undo that.' : 'None of them are here now.'}</p>
          <button className="button is-main" onClick={() => restore(false)}>Restore</button>
          {restoring.projects.some((p) => all.projects.some((o) => o.id === p.id)) && <button className="button" onClick={() => restore(true)}>Add as copies</button>}
          <button className="button is-quiet" onClick={() => setRestoring(null)}>Cancel</button>
        </div>
      )}
    </>
  );
}

const AMOUNTS = { size: ['People', 'people'], hours: ['Hours a week', 'hours a week'], overtime: ['Overtime a week', 'hours of overtime a week'] };

/** A number of people or hours. What can't be read is left alone until it can. `usual` is what counts while it is empty. */
function Amount({ field, whose, value, usual, onChange }) {
  const [text, setText] = useState(null); // Only while typing.
  const [least, most] = LIMITS[field];
  const type = (said) => {
    setText(said);
    const read = readAmount(field, said);
    if (read !== undefined || !said.trim()) onChange({ [field]: read });
  };
  const isWrong = Boolean(text?.trim()) && readAmount(field, text) === undefined;
  return (
    <input className="amount" inputMode={field === 'size' ? 'numeric' : 'decimal'} autoComplete="off" value={text ?? value ?? ''} placeholder={String(usual)} aria-label={`${whose}: ${AMOUNTS[field][1]}`} aria-invalid={isWrong} title={`From ${least} to ${most}`}
      onChange={(e) => type(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => setText(null)} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} />
  );
}

/** How many people a department has and how long they work, and those who work something else. */
function Crew({ department, onPatch }) {
  const [isOpen, setOpen] = useState(false);
  const { people = [] } = department;
  const whose = departmentName(department);
  const usual = (field) => department[field] ?? USUAL[field];
  const setPeople = (next) => onPatch({ people: next.length ? next : undefined });
  const patchPerson = (id, values) => setPeople(people.map((p) => (p.id === id ? { ...p, ...values } : p)));
  const add = () => {
    const made = { id: `p-${newId()}`, name: '' };
    setPeople([...people, made]);
    setTimeout(() => document.getElementById(`person-${made.id}`)?.focus(), 30);
  };
  return (
    <div className="crew">
      <div className="crew-row">
        {Object.entries(AMOUNTS).map(([field, [name]]) => (
          <label key={field}><span>{name}</span><Amount field={field} whose={whose} value={department[field]} usual={USUAL[field] ?? 'Any'} onChange={onPatch} /></label>
        ))}
        <button className="button is-quiet" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>
          <svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m3 1.5 4 3.5-4 3.5" /></svg>Per person{people.length > 0 && ` (${people.length})`}
        </button>
      </div>
      {isOpen && (
        <div className="crew-people">
          {people.length > 0 && (
            <ul>
              <li className="crew-head" aria-hidden="true"><span>Name</span><span>Hours</span><span>Overtime</span></li>
              {people.map((p) => (
                <li key={p.id}>
                  <input id={`person-${p.id}`} list="all-people" autoComplete="off" aria-label="Name of the person" placeholder="Name" value={p.name} onChange={(e) => patchPerson(p.id, { name: e.target.value })} />
                  {['hours', 'overtime'].map((field) => <Amount key={field} field={field} whose={p.name || 'New person'} value={p[field]} usual={usual(field)} onChange={(values) => patchPerson(p.id, values)} />)}
                  <button className="icon-button" title="Remove" aria-label={`Remove ${p.name || 'this person'} from ${whose}`} onClick={() => setPeople(people.filter((o) => o.id !== p.id))}><Icon name="close" /></button>
                </li>
              ))}
            </ul>
          )}
          <p className="hint">For people with other hours than the rest of {whose}. Use the name they have as owner of tasks. What you leave empty is the same as the department.</p>
          <button className="button" onClick={add}><Icon name="plus" />Add a person</button>
        </div>
      )}
    </div>
  );
}

function Departments({ all, stats, onMessage }) {
  const [, redraw] = useState(0);
  const list = allDepartments(); // Someone else can change it too.
  const [colouring, setColouring] = useState(null);
  const change = (next) => { setDepartments(next); redraw((n) => n + 1); };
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
      <p className="hint">Set how many people work there and for how long, and dates follow. Without a number of people, tasks that have no owner can all happen at the same time. Overtime only counts when it is on in the timeline.</p>
      <datalist id="all-people">{[...new Set([...stats.values()].flatMap((s) => s.people.map((p) => p.name)))].sort((a, b) => a.localeCompare(b)).map((name) => <option key={name} value={name} />)}</datalist>
      <ul className="department-list is-crewed">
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
            <Crew department={d} onPatch={(values) => patch(d.id, values)} />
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

const PAGES = [['projects', 'Projects'], ['departments', 'Departments'], ['team', 'Team']];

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
        <nav className="segments is-three" aria-label="Manage">
          {PAGES.map(([id, name]) => <button key={id} aria-pressed={page === id} onClick={() => onPage(id)}>{name}</button>)}
        </nav>
      </header>
      <main>
        <div className="manage-page">
          <h2>{PAGES.find(([id]) => id === page)[1]}</h2>
          {page === 'team' ? (isTeam() ? <><People onMessage={say} /><DatabaseNow /></> : (
            <>
              <p className="hint">Everything is in this browser only. With a database you work on the same projects with others. After connecting, you invite people here and choose what they may do.</p>
              <DatabaseSetup />
            </>
          )) : (
            <div inert={!canChange()}>
              {page === 'projects'
                ? <Projects all={all} stats={stats} onRefresh={() => setChanges((n) => n + 1)} onChange={onChange} onOpen={onOpen} onMessage={say} />
                : <Departments all={all} stats={stats} onMessage={say} />}
            </div>
          )}
          {page !== 'team' && <p className="hint">{!isTeam() ? 'Changes are saved right away, in this browser only.' : canChange() ? 'Changes are saved right away, for everyone who sees the project.' : 'You can view this, but not change it.'}</p>}
        </div>
      </main>
      {message && <div className="message" role="status">{message.text}{message.undo && <button onClick={() => { message.undo(); setMessage(null); }}>Undo</button>}</div>}
    </div>
  );
}
