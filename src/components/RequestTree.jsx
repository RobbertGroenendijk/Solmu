import { useEffect, useRef, useState } from 'react';
import { flagName } from '../config.js';
import { flagOf, hasSubTasks, linkGraphs, networkOf, subTasks, titleOf } from '../lib/graph.js';
import { FlagMark, Icon } from './Icons.jsx';

/**
 * The rows that show: every request, and the tasks in whatever is folded out. A request is a task with sub-tasks too,
 * so both are the same here: { place, level, name, flag, graph, id, path, isParent, isOpen, parent }, where path leads
 * to the network a parent has, and graph and id are where a task without sub-tasks is.
 */
function rowsOf(graphs, unfolded) {
  const rows = [];
  const add = (row, network, tasks) => {
    const isOpen = tasks.length > 0 && unfolded.has(row.place);
    rows.push({ ...row, isParent: tasks.length > 0, isOpen });
    if (!isOpen) return;
    const inside = network();
    for (const task of tasks) {
      add({
        place: `${row.place}/${task.id}`, parent: row.place, level: row.level + 1, name: task.name || 'Untitled task', flag: flagOf(inside, task.id),
        graph: inside, id: task.id, request: row.request, path: [...row.path, task.id],
      }, () => networkOf(inside, task.id), hasSubTasks(task) ? subTasks(task) : []);
    }
  };
  for (const graph of graphs) {
    const done = graph.nodes.find((n) => n.kind === 'done').id;
    add({ place: graph.id, parent: null, level: 1, name: titleOf(graph), flag: flagOf(graph, done), request: graph.id, path: [] },
      () => graph, graph.nodes.filter((n) => n.kind === 'work'));
  }
  return rows;
}

function Tree({ graphs, here, unfolded, onFold, onPick, onRemove, onClose }) {
  const ref = useRef(null);
  const rows = rowsOf(linkGraphs(graphs), unfolded);
  const items = () => [...ref.current.querySelectorAll('[role=treeitem]')];
  const focusOn = (place) => items().find((el) => el.dataset.place === place)?.focus();
  useEffect(() => {
    const current = ref.current.querySelector('[aria-selected=true]') || items()[0];
    current?.focus({ preventScroll: true });
    current?.scrollIntoView({ block: 'nearest' });
  }, []);

  // The row that takes the place of a deleted one gets the focus.
  const next = useRef(null);
  const remove = (row) => { next.current = rows.indexOf(row); onRemove(row); };
  useEffect(() => {
    const all = items();
    if (next.current !== null) all[Math.min(next.current, all.length - 1)]?.focus();
    // Undo takes its own button away, and the keyboard with it.
    else if (document.activeElement === document.body) (all.find((el) => el.getAttribute('aria-selected') === 'true') || all[0]).focus();
    next.current = null;
  }, [graphs]);

  const onKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) return; // Undo works here too.
    e.stopPropagation(); // The shortcuts of the canvas are off while this is open.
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
      ArrowLeft: () => { if (row.isOpen) onFold(row.place); else if (row.parent) focusOn(row.parent); },
      Delete: () => remove(row),
      Backspace: () => remove(row),
      Enter: () => onPick(row),
      ' ': () => onPick(row),
    }[e.key];
    if (act) { e.preventDefault(); act(); }
  };

  return (
    <div ref={ref} className="menu request-tree" role="tree" aria-label="Requests and tasks" onKeyDown={onKeyDown}>
      {rows.map((row) => (
        <div key={row.place} role="treeitem" tabIndex={-1} data-place={row.place} aria-level={row.level} aria-expanded={row.isParent ? row.isOpen : undefined}
          aria-selected={row.place === here} aria-label={`${row.name}: ${flagName(row.flag)}`} style={{ '--level': row.level - 1 }} onClick={() => onPick(row)}>
          <span className="fold-toggle" title={row.isParent ? (row.isOpen ? 'Fold in' : 'Fold out') : undefined}
            onClick={row.isParent ? (e) => { e.stopPropagation(); onFold(row.place); focusOn(row.place); } : undefined}>
            {row.isParent && <svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m3 1.5 4 3.5-4 3.5" /></svg>}
          </span>
          <span className={`dot flag-${row.flag}`} title={flagName(row.flag)}><FlagMark status={row.flag} /></span>
          <span className="tree-name">{row.name}</span>
          <button className="tree-remove" tabIndex={-1} title={`Delete ${row.level === 1 ? 'request' : 'task'} (Delete)`} aria-label={`Delete ${row.name}`}
            onClick={(e) => { e.stopPropagation(); remove(row); }}><Icon name="trash" /></button>
        </div>
      ))}
    </div>
  );
}

/** Where you are, and a tree of all requests with their tasks to go somewhere else. `titles` are the open networks. */
export default function RequestTree({ graphs, current, path, titles, onOpen, onGo, onRemove }) {
  const [isOpen, setOpen] = useState(false);
  const [unfolded, setUnfolded] = useState(() => new Set());
  const button = useRef(null);
  const here = [current, ...path].join('/');

  const open = () => {
    // Folded out as far as needed to see where you are.
    setUnfolded((set) => new Set([...set, current, ...path.slice(0, -1).map((_, i) => [current, ...path.slice(0, i + 1)].join('/'))]));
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
    // Anything with tasks in it opens. A task without them shows in the network it is in.
    if (row.isParent || !row.graph) onOpen(row.request, row.path);
    else onGo(row);
  };

  return (
    <div className="requests">
      <button ref={button} className="request-button" aria-haspopup="tree" aria-expanded={isOpen} title={titles.join(' / ')} onClick={() => (isOpen ? close() : open())}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); open(); } }}>
        <span>{titles[0]}</span>
        {titles.length > 1 && <small>/ {titles.at(-1) || 'Untitled'}</small>}
        <svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m1.5 3 3.5 4 3.5-4" /></svg>
      </button>
      {isOpen && (
        <>
          <div className="scrim" onPointerDown={close} />
          <Tree graphs={graphs} here={here} unfolded={unfolded} onFold={fold} onPick={pick} onRemove={onRemove} onClose={close} />
        </>
      )}
    </div>
  );
}
