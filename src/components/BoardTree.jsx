import { useEffect, useRef, useState } from 'react';
import { flagName } from '../config.js';
import { flagOf, hasSubTasks, boardOf, subTasks, titleOf } from '../lib/graph.js';
import { nameOf } from '../lib/projects.js';
import { FlagMark, Icon } from './Icons.jsx';

/**
 * The rows that show: the main board, every task on it, and the tasks on whatever board is folded out:
 * { place, level, name, flag, graph, id, path, isParent, isOpen, parent }. path leads to the task itself, and graph
 * and id are where it is. The main board has an empty path.
 */
function rowsOf(board, unfolded) {
  const rows = [{ place: '', level: 1, name: titleOf(board), path: [], parent: null }];
  const add = (graph, at, level) => subTasks({ inside: graph }).forEach((task) => {
    const path = [...at, task.id];
    const place = path.join('/');
    const isParent = hasSubTasks(task);
    const isOpen = isParent && unfolded.has(place);
    const name = task.name || 'Untitled task';
    rows.push({ place, level, name, flag: flagOf(graph, task.id), graph, id: task.id, path, isParent, isOpen, parent: at.length ? at.join('/') : null });
    if (isOpen) add(boardOf(graph, task.id), path, level + 1);
  });
  add(board, [], 1);
  return rows;
}

function Tree({ board, here, unfolded, onFold, onPick, onRemove, onClose }) {
  const ref = useRef(null);
  const rows = rowsOf(board, unfolded);
  const items = () => [...ref.current.querySelectorAll('[role=treeitem]')];
  const focusOn = (place) => items().find((el) => el.dataset.place === place)?.focus();
  useEffect(() => {
    const current = ref.current.querySelector('[aria-selected=true]') || items()[0];
    current?.focus({ preventScroll: true });
    current?.scrollIntoView({ block: 'nearest' });
  }, []);

  // The row that takes the place of a deleted one gets the focus.
  const next = useRef(null);
  const remove = (row) => { if (!row.path.length) return; next.current = rows.indexOf(row); onRemove(row); };
  useEffect(() => {
    const all = items();
    if (next.current !== null) all[Math.min(next.current, all.length - 1)]?.focus();
    // Undo takes its own button away, and the keyboard with it.
    else if (document.activeElement === document.body) (all.find((el) => el.getAttribute('aria-selected') === 'true') || all[0]).focus();
    next.current = null;
  }, [board]);

  const onKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) return; // Undo works here too.
    e.stopPropagation(); // The shortcuts of the canvas are off while this is open.
    if (e.key === 'Tab' && e.shiftKey) return; // To the projects above it.
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); onClose(); return; }
    const all = items();
    const i = all.indexOf(document.activeElement);
    const row = rows[i];
    if (!row || e.ctrlKey || e.metaKey || e.altKey) return;
    const letter = e.key.length === 1 && e.key !== ' ' && e.key.toLowerCase();
    if (letter) {
      const found = [...rows.keys()].map((_, k) => (i + 1 + k) % rows.length).find((k) => rows[k].name.toLowerCase().startsWith(letter));
      if (found !== undefined) all[found].focus();
      return;
    }
    const act = {
      ArrowDown: () => all[Math.min(i + 1, all.length - 1)].focus(),
      ArrowUp: () => all[Math.max(i - 1, 0)].focus(),
      Home: () => all[0].focus(),
      End: () => all.at(-1).focus(),
      ArrowRight: () => { if (row.isOpen) all[i + 1].focus(); else if (row.isParent) onFold(row.place); },
      ArrowLeft: () => { if (row.isOpen) onFold(row.place); else if (row.parent !== null) focusOn(row.parent); },
      Delete: () => remove(row),
      Backspace: () => remove(row),
      Enter: () => onPick(row),
      ' ': () => onPick(row),
    }[e.key];
    if (act) { e.preventDefault(); act(); }
  };

  return (
    <div ref={ref} role="tree" aria-label="Boards and tasks" onKeyDown={onKeyDown}>
      {rows.map((row) => (
        <div key={row.place} role="treeitem" tabIndex={-1} data-place={row.place} aria-level={row.level} aria-expanded={row.isParent ? row.isOpen : undefined}
          aria-selected={row.place === here} aria-label={row.flag ? `${row.name}: ${flagName(row.flag)}` : row.name} style={{ '--level': row.level - 1 }} onClick={() => onPick(row)}>
          <span className="fold-toggle" title={row.isParent ? (row.isOpen ? 'Fold in' : 'Fold out') : undefined}
            onClick={row.isParent ? (e) => { e.stopPropagation(); onFold(row.place); focusOn(row.place); } : undefined}>
            {row.isParent && <svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m3 1.5 4 3.5-4 3.5" /></svg>}
          </span>
          {row.flag ? <span className={`dot flag-${row.flag}`} title={flagName(row.flag)}><FlagMark status={row.flag} /></span> : <span className="dot"><Icon name="board" /></span>}
          <span className="tree-name">{row.name}</span>
          {row.path.length > 0 && <button className="tree-remove" tabIndex={-1} title="Delete task (Delete)" aria-label={`Delete ${row.name}`}
            onClick={(e) => { e.stopPropagation(); remove(row); }}><Icon name="trash" /></button>}
        </div>
      ))}
    </div>
  );
}

/** The projects to switch between. The arrow keys go from one to the next. */
function Projects({ project, projects, onOpen, onManage, onClose }) {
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

/** Where you are, and a tree of all tasks and the other projects to go somewhere else. `titles` are the open boards. */
export default function BoardTree({ board, path, titles, project, projects, onOpenProject, onManage, onOpen, onGo, onRemove }) {
  const [isOpen, setOpen] = useState(false);
  const [unfolded, setUnfolded] = useState(() => new Set());
  const button = useRef(null);
  const here = path.join('/');

  const open = () => {
    // Folded out as far as needed to see where you are.
    setUnfolded((set) => new Set([...set, ...path.slice(0, Math.max(1, path.length - 1)).map((_, i) => path.slice(0, i + 1).join('/'))]));
    setOpen(true);
  };
  const close = () => { setOpen(false); button.current.focus(); };
  const fold = (place) => setUnfolded((set) => {
    const next = new Set(set);
    if (!next.delete(place)) next.add(place);
    return next;
  });
  const pick = (row) => {
    close();
    // A task with sub-tasks opens. One without shows on the board it is on.
    if (row.isParent || !row.path.length) onOpen(row.path);
    else onGo(row);
  };

  return (
    <div className="places">
      <button ref={button} className="place-button" aria-haspopup="true" aria-expanded={isOpen} title={[nameOf(project), ...titles].join(' / ')} onClick={() => (isOpen ? close() : open())}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); open(); } }}>
        <span>{path.length ? titles[1] || 'Untitled task' : nameOf(project)}</span>
        {!path.length && <small>/ {titles[0]}</small>}
        {titles.length > 2 && <small>/ {titles.at(-1) || 'Untitled'}</small>}
        <svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m1.5 3 3.5 4 3.5-4" /></svg>
      </button>
      {isOpen && (
        <>
          <div className="scrim" onPointerDown={close} />
          <div className="menu board-tree">
            <Projects project={project} projects={projects} onOpen={onOpenProject} onManage={onManage} onClose={close} />
            <Tree board={board} here={here} unfolded={unfolded} onFold={fold} onPick={pick} onRemove={onRemove} onClose={close} />
          </div>
        </>
      )}
    </div>
  );
}
