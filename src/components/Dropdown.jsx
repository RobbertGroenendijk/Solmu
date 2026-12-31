import { useEffect, useRef, useState } from 'react';

/** A button with a menu under it. `label` is what goes on the button. The arrow keys go through the menu, and choosing closes it. */
export default function Dropdown({ className = '', menuClass = '', buttonClass, label, title, name, children }) {
  const [isOpen, setOpen] = useState(false);
  const button = useRef(null);
  const menu = useRef(null);
  const close = () => { setOpen(false); button.current?.focus({ preventScroll: true }); };
  const items = () => [...menu.current.querySelectorAll('button:not(:disabled)')];
  useEffect(() => { if (isOpen) (menu.current.querySelector('[aria-current]') || items()[0])?.focus({ preventScroll: true }); }, [isOpen]);
  const onKeyDown = (e) => {
    if (!isOpen) return;
    e.stopPropagation(); // The keys of the canvas are off while this is open.
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(); return; }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = items();
    all[(all.indexOf(document.activeElement) + step + all.length) % all.length]?.focus();
  };
  return (
    <div className={className} onKeyDown={onKeyDown}>
      <button ref={button} className={buttonClass} title={title} aria-label={name} aria-haspopup="menu" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>{label}</button>
      {isOpen && (
        <>
          <div className="scrim" onPointerDown={() => setOpen(false)} />
          <div ref={menu} className={`menu ${menuClass}`} onClick={() => setOpen(false)}>{children}</div>
        </>
      )}
    </div>
  );
}
