import { useEffect, useRef, useState } from 'react';
import { DEPARTMENTS } from '../config.js';

/** The Tab menu: type to filter, Enter to place. */
export default function AddMenu({ x, y, onPick, onClose }) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef(null);
  const items = DEPARTMENTS.filter((d) => d.name.toLowerCase().includes(text.trim().toLowerCase()));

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
      <div className="menu add-menu" style={{ left: x, top: y }} onKeyDown={onKeyDown}>
        <input ref={input} value={text} placeholder="Find a department" aria-label="Find a department"
          onChange={(e) => { setText(e.target.value); setActive(0); }} />
        {items.map((d, i) => (
          <button key={d.id} className={i === active ? 'is-active' : ''} onPointerEnter={() => setActive(i)} onClick={() => onPick(d)}>
            <i style={{ background: d.color }} />{d.name}
          </button>
        ))}
        {!items.length && <p>No department with that name.</p>}
      </div>
    </>
  );
}
