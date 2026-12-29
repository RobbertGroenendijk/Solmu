import { Icon } from './Icons.jsx';
import PopMenu from './PopMenu.jsx';

/** The kinds of node you can add. `off` is why a kind can't go on the wire that is being pulled. */
const TYPES = [
  { id: 'task', name: 'Task node', hint: 'A piece of work' },
  { id: 'merge', name: 'Merge node', hint: 'Follows tasks in other networks', off: { out: 'Nothing can come before it' } },
  { id: 'combine', name: 'Combine node', hint: 'Turns many wires into one' },
  { id: 'chart', name: 'Visualiser node', hint: 'Shows progress at this point' },
  { id: 'notify', name: 'Notify node', hint: 'Tells people about changes', off: { in: 'Nothing can come after it' } },
];

const REQUEST = { name: 'Request node', hint: 'Work with a board of its own' }; // What a task is on the main board.

export default function AddMenu({ side, onBoard, onPick, ...place }) {
  return (
    <PopMenu {...place} label="Add a node" className="add-menu">
      {TYPES.map((type) => (onBoard && type.id === 'task' ? { ...type, ...REQUEST } : type)).map(({ id, name, hint, off: reasons }) => {
        const off = reasons?.[side];
        return (
          <button key={id} role="menuitem" disabled={Boolean(off)} onClick={() => onPick(id)}>
            <Icon name={id} /><span>{name}<small>{off || hint}</small></span>
          </button>
        );
      })}
    </PopMenu>
  );
}
