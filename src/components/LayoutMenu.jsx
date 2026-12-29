import { useState } from 'react';
import { Icon } from './Icons.jsx';

const ALIGN = [['top', 'Align top'], ['center', 'Align center'], ['bottom', 'Align bottom']];

/** Everything about where cards go. */
export default function LayoutMenu({ disabled, auto, fixed, align, snap, spread, canSpread, onAuto, onAlign, onSnap, onSnapAll, onSpread, onSettings }) {
  const [open, setOpen] = useState(false);
  const check = (on) => ({ role: 'menuitemcheckbox', 'aria-checked': on, className: on ? 'is-on' : '' });
  return (
    <div className="more layout" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <button className={`button auto-layout${auto ? ' is-on' : ''}`} title="Layout" aria-label="Layout" disabled={disabled} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="arrange" /><span className="wide-only">Layout</span>
      </button>
      {open && (
        <>
          <div className="scrim" onPointerDown={() => setOpen(false)} />
          <div className="menu" role="menu" aria-label="Layout">
            <button {...check(spread)} disabled={!canSpread} title={canSpread ? undefined : 'No task here has sub-tasks'} onClick={onSpread}><Icon name="frames" />Show all boards<kbd>E</kbd></button>
            <hr />
            <button {...check(auto)} disabled={fixed} title={fixed ? 'Always on while all boards are shown' : undefined} onClick={onAuto}><Icon name="arrange" />Auto layout<kbd>L</kbd></button>
            <hr />
            {ALIGN.map(([id, name]) => (
              <button key={id} role="menuitemradio" aria-checked={auto && align === id} className={auto && align === id ? 'is-on' : ''} onClick={() => onAlign(id)}>
                <Icon name={id} />{name}
              </button>
            ))}
            <hr />
            <button {...check(snap)} onClick={onSnap}><Icon name="grid" />Snap to grid<kbd>G</kbd></button>
            <button role="menuitem" disabled={auto} title={auto ? 'Auto layout already places every card' : undefined} onClick={onSnapAll}><Icon name="snap" />Snap all cards now</button>
            <hr />
            <button role="menuitem" onClick={() => { setOpen(false); onSettings(); }}><Icon name="settings" />Grid, spacing and more</button>
          </div>
        </>
      )}
    </div>
  );
}
