import { Icon } from './Icons.jsx';
import PopMenu from './PopMenu.jsx';

/** The kinds of node you can add. Nothing can go into a merge node, so a wire can't end at a new one. */
const TYPES = [
  { id: 'task', name: 'Task', hint: 'A piece of work' },
  { id: 'merge', name: 'Merge node', hint: 'Follows a task in another network' },
];

export default function AddMenu({ canMerge, onPick, ...place }) {
  return (
    <PopMenu {...place} label="Add a node" className="add-menu">
      {TYPES.map(({ id, name, hint }) => {
        const off = id === 'merge' && !canMerge;
        return (
          <button key={id} role="menuitem" disabled={off} onClick={() => onPick(id)}>
            <Icon name={id} /><span>{name}<small>{off ? 'Nothing can come before it' : hint}</small></span>
          </button>
        );
      })}
    </PopMenu>
  );
}
