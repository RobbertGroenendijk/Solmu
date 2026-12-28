import { useEffect, useRef } from 'react';
import { SETTINGS } from '../lib/settings.js';
import { Icon } from './Icons.jsx';

export default function SettingsDialog({ settings, onChange, onClose }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="settings-title" onClose={onClose} onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div>
        <div className="dialog-head">
          <h2 id="settings-title">Settings</h2>
          <button className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><Icon name="close" /></button>
        </div>
        {SETTINGS.map(({ id, name, options }) => {
          const { hint } = options.find((o) => o.id === settings[id]);
          return (
            <section key={id} className="setting">
              <h3 id={`setting-${id}`}>{name}</h3>
              <div className="segments" role="group" aria-labelledby={`setting-${id}`} style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
                {options.map((o) => (
                  <button key={o.id} aria-pressed={settings[id] === o.id} onClick={() => onChange(id, o.id)}>{o.name}</button>
                ))}
              </div>
              {hint && <p className="hint">{hint}</p>}
            </section>
          );
        })}
        <p className="hint">Settings are kept in this browser. They don’t change work that is already there.</p>
      </div>
    </dialog>
  );
}
