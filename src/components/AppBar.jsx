// The bar at the top, which is the same in every app: which app you are in, the project, and the ... menu.
import { useEffect, useRef, useState } from 'react';
import { APPS } from '../apps/list.js';
import { APP_NAME } from '../config.js';
import { formatDate } from '../lib/dates.js';
import { askLater, backupState, isBackupDue } from '../lib/backups.js';
import { nameOf } from '../lib/projects.js';
import { isTeam } from '../lib/shared.js';
import Dropdown from './Dropdown.jsx';
import { Icon } from './Icons.jsx';
import { TeamMenu } from './Team.jsx';

/** Which app this is, and the others to go to. They all show the same project. */
export function SuiteMenu({ app, onApp }) {
  const here = APPS.find((a) => a.id === app);
  return (
    <Dropdown className="suite" buttonClass="suite-button" menuClass="add-menu suite-menu" title="Switch to another app" name={`${here.name}. Switch to another app`}
      label={<><Icon name={here.icon} /><h1>{APP_NAME}</h1><span className="wide-only">{here.name}</span><svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m1.5 3 3.5 4 3.5-4" /></svg></>}>
      {APPS.map((a) => (
        <button key={a.id} aria-current={a.id === app || undefined} onClick={() => { if (a.id !== app) onApp(a.id); }}>
          <Icon name={a.icon} /><span>{a.name}<small>{a.hint}</small></span>{a.id === app && <Icon name="check" />}
        </button>
      ))}
    </Dropdown>
  );
}

/** The ... menu. What is about this app goes in it, and what every app has comes after that. */
export function MoreMenu({ onManage, onSettings, children }) {
  return (
    <Dropdown className="more" buttonClass="icon-button" name="More" label={<Icon name="more" />}>
      {children}
      <hr />
      <button onClick={() => onManage('projects')}>Manage projects</button>
      <button onClick={() => onManage('departments')}>Manage departments</button>
      <button onClick={onSettings}>Settings</button>
      <TeamMenu onManage={onManage} />
    </Dropdown>
  );
}

/** The projects to switch between. The arrow keys go from one to the next. */
export function ProjectList({ project, projects, onOpen, onManage, onClose }) {
  const onKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) return;
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
    const all = [...e.currentTarget.querySelectorAll('button')];
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); all[Math.max(0, Math.min(all.length - 1, all.indexOf(document.activeElement) + step))].focus(); }
  };
  return (
    <section className="project-list" aria-label="Projects" onKeyDown={onKeyDown}>
      <div className="project-head"><h3>Projects</h3><button onClick={() => onManage('projects')}>Manage</button></div>
      <ul>
        {projects.map((p) => (
          <li key={p.id}>
            <button aria-current={p.id === project.id || undefined} onClick={() => (p.id === project.id ? onClose() : onOpen(p.id))}>
              <Icon name="project" /><span className="tree-name">{nameOf(p)}</span>{p.id === project.id && <Icon name="check" />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The button with the open project, for an app that has nothing else to choose there. */
export function ProjectMenu({ project, projects, onOpen, onManage }) {
  const [isOpen, setOpen] = useState(false);
  const button = useRef(null);
  const menu = useRef(null);
  useEffect(() => { if (isOpen) menu.current.querySelector('[aria-current]')?.focus(); }, [isOpen]);
  const close = () => { setOpen(false); button.current.focus(); };
  return (
    <div className="places">
      <button ref={button} className="place-button" aria-haspopup="true" aria-expanded={isOpen} title={nameOf(project)} onClick={() => setOpen(!isOpen)}>
        <span>{nameOf(project)}</span>
        <svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m1.5 3 3.5 4 3.5-4" /></svg>
      </button>
      {isOpen && (
        <>
          <div className="scrim" onPointerDown={close} />
          <div ref={menu} className="menu board-tree is-projects"><ProjectList project={project} projects={projects} onOpen={onOpen} onManage={onManage} onClose={close} /></div>
        </>
      )}
    </div>
  );
}

/** Asks for a backup when there was none for a while. `work` is what changes when you do something. */
export function BackupReminder({ every, work, isHidden, onBackUp }) {
  const [backup, setBackup] = useState(backupState);
  useEffect(() => { const timer = setTimeout(() => setBackup(backupState()), 1000); return () => clearTimeout(timer); }, [work]); // After it is saved.
  if (isHidden || isTeam() || !isBackupDue(backup, Number(every))) return null;
  return (
    <div className="message is-backup" role="status">
      {backup.last ? `Your last backup is from ${formatDate(Math.floor(Date.parse(backup.last) / 864e5))}.` : 'You have no backup yet.'} Your work is only in this browser.
      <button onClick={async () => { await onBackUp(); setBackup(backupState()); }}>Back up now</button>
      <button onClick={() => { askLater(); setBackup(backupState()); }}>Later</button>
    </div>
  );
}

/** A short text at the bottom that goes away by itself: [message, setMessage], where a message is { text, ... }. */
export function useMessage(first = null) {
  const [message, setMessage] = useState(first);
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(timer);
  }, [message]);
  return [message, setMessage];
}
