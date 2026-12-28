import { DEPARTMENTS, departmentOf } from '../config.js';
import { nodeOf } from '../lib/graph.js';
import PopMenu from './PopMenu.jsx';

/** The coloured label of a department. With `onOpen` it is a button to change it, also when there is none yet. */
export function DepartmentLabel({ id, task, title, onOpen }) {
  const department = id ? departmentOf(id) : null;
  const look = { className: `label${department ? '' : ' is-empty'}`, style: { background: department?.color } };
  if (!onOpen) return department && <span {...look} title={title}>{department.name}</span>;
  return (
    <button {...look} aria-haspopup="menu" title="Change department" aria-label={`Department of ${task}: ${department?.name || 'none'}. Change.`}
      onClick={(e) => onOpen(e.currentTarget.getBoundingClientRect())}>
      {department?.name || 'Set department'}
    </button>
  );
}

export function DepartmentMenu({ graph, id, onPick, ...place }) {
  const own = nodeOf(graph, id).department;
  const outer = graph.context?.department;
  const items = [{ id: null, name: outer ? `Same as its task (${departmentOf(outer).name})` : 'None' }, ...DEPARTMENTS];
  return (
    <PopMenu {...place} label="Department" className="department-menu">
      {items.map((d) => (
        <button key={d.id || 'none'} role="menuitemradio" aria-checked={own === d.id} className={own === d.id ? 'is-current' : ''} onClick={() => onPick(d.id)}>
          <i style={{ background: d.color }} />{d.name}
        </button>
      ))}
    </PopMenu>
  );
}
