import { departmentOf, departments } from '../lib/departments.js';
import { nodeOf } from '../lib/graph.js';
import PopMenu from './PopMenu.jsx';

/**
 * The coloured label of a department. With `onOpen` it is a button to change it, also when there is none yet. With
 * `onMark` it is a button that marks the sub-tasks of that department, and `isMarked` says whether it does.
 */
export function DepartmentLabel({ id, task, title, onOpen, onMark, isMarked }) {
  const department = id ? departmentOf(id) : null;
  const look = { className: `label${department ? '' : ' is-empty'}`, style: { background: department?.color } };
  if (onMark) {
    return (
      <button {...look} aria-pressed={isMarked} title={isMarked ? 'Stop highlighting' : `Highlight the sub-tasks of ${department.name}`} aria-label={`Highlight ${department.name} in ${task}`}
        onClick={() => onMark(id)}>
        {department.name}
      </button>
    );
  }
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
  const items = [{ id: null, name: outer ? `Same as its task (${departmentOf(outer).name})` : 'None' }, ...departments(), ...(own && !departments().some((d) => d.id === own) ? [departmentOf(own)] : [])];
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

/** The same as a field in the parameters. Something inside a task has that of the task, unless it says otherwise. */
export function DepartmentField({ graph, id, what = 'task', onChange }) {
  const own = nodeOf(graph, id).department;
  const outer = graph.context?.department;
  return (
    <label className="field"><span>Department</span>
      <select value={own || ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">{outer ? `Same as its ${what} (${departmentOf(outer).name})` : 'None'}</option>
        {own && !departments().some((d) => d.id === own) && <option value={own}>{departmentOf(own).name}</option>}
        {departments().map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
    </label>
  );
}
