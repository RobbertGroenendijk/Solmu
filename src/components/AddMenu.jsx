import { useEffect, useRef, useState } from 'react';
import { DEPARTMENTS } from '../config.js';
import { Icon } from './Icons.jsx';

/** Picked like a department, but adds a merge node. */
export const MERGE = { id: 'merge-node', name: 'Merge node' };

/** The Tab menu: type to filter, Enter to place. */
export default function AddMenu({ x, y, canMerge, onPick, onClose }) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef(null);
  const items = [...DEPARTMENTS, ...(canMerge ? [MERGE] : [])].filter((d) => d.name.toLowerCase().includes(text.trim().toLowerCase()));

  useEffect(() => {
    // On a phone, focusing would cover the list with the keyboard.
    if (window.matchMedia('(pointer: fine)').matches) input.current.focus();
  }, []);

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((active + step + items.length) % Math.max(1, items.length));
    } else if (e.key === 'Enter' && items[active]) {
      e.preventDefault();
      onPick(items[active]);
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  return (
    <>
      <div className="scrim" onPointerDown={onClose} />
      <div className="menu add-menu" style={{ left: x, top: y, maxHeight: `calc(100% - ${y + 8}px)` }} onKeyDown={onKeyDown}>
        <input ref={input} value={text} placeholder="Find" aria-label="Find a department or node"
          onChange={(e) => { setText(e.target.value); setActive(0); }} />
        {items.map((d, i) => (
          <button key={d.id} className={`${i === active ? 'is-active' : ''}${d === MERGE ? ' is-merge' : ''}`} title={d === MERGE ? 'Follow a task in another network' : undefined} onPointerEnter={() => setActive(i)} onClick={() => onPick(d)}>
            {d === MERGE ? <Icon name="merge" /> : <i style={{ background: d.color }} />}{d.name}
          </button>
        ))}
        {!items.length && <p>Nothing with that name.</p>}
      </div>
    </>
  );
}
