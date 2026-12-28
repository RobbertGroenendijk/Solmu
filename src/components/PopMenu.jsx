import { useEffect, useRef } from 'react';

/** A menu on the canvas. The arrow keys move through its buttons, and focus goes back to where it was. */
export default function PopMenu({ x, y, label, className, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const opener = document.activeElement;
    (ref.current.querySelector('.is-current:not(:disabled)') || ref.current.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, []);
  const onKeyDown = (e) => {
    e.stopPropagation(); // An open menu has the keyboard, so Delete does not remove the task behind it.
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const all = [...ref.current.querySelectorAll('button:not(:disabled)')];
      if (!all.length) return;
      all[(all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      onClose();
    }
  };
  return (
    <>
      <div className="scrim" onPointerDown={onClose} />
      <div ref={ref} className={`menu ${className}`} role="menu" aria-label={label} style={{ left: x, top: y, maxHeight: `calc(100% - ${y + 8}px)` }} onKeyDown={onKeyDown}>
        {children}
      </div>
    </>
  );
}
