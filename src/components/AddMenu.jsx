import { Icon } from './Icons.jsx';
import PopMenu from './PopMenu.jsx';

/** The kinds of node you can add. `off` is why a kind can't go on the wire that is being pulled. */
const TYPES = [
  { id: 'task', name: 'Task node', hint: 'A piece of work, with a board of its own' },
  { id: 'merge', name: 'Merge node', hint: 'Follows tasks on other boards', off: { out: 'Nothing can come before it' } },
  { id: 'combine', name: 'Combine node', hint: 'Turns many wires into one' },
  { id: 'split', name: 'Split node', hint: 'Gives each sub-task of a task its own wire', off: { in: 'Wire a task into it first' } },
  { id: 'milestone', name: 'Milestone node', hint: 'A date that everything before it has to make' },
  { id: 'approval', name: 'Approval node', hint: 'Waits until the right people approve' },
  { id: 'chart', name: 'Visualiser node', hint: 'Shows progress at this point' },
  { id: 'notify', name: 'Notify node', hint: 'Tells people about changes', off: { in: 'Nothing can come after it' } },
  { id: 'group', name: 'Group box', hint: 'Holds nodes together, so they move along', off: { in: 'Boxes have no wires', out: 'Boxes have no wires' } },
  { id: 'note', name: 'Comment box', hint: 'A title and text, anywhere on the board', off: { in: 'Boxes have no wires', out: 'Boxes have no wires' } },
  { id: 'template', name: 'From a template', hint: 'A task you saved, with everything in it' },
];

export default function AddMenu({ side, onPick, ...place }) {
  return (
    <PopMenu {...place} label="Add a node" className="add-menu">
      {TYPES.map(({ id, name, hint, off: reasons }) => {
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
