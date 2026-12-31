import { useEffect, useRef, useState } from 'react';
import { me, setMyName } from '../lib/me.js';
import { GROUPS, defaults, isSwitch } from '../lib/settings.js';
import { Icon } from './Icons.jsx';
import WirePreview from './WirePreview.jsx';

function Setting({ setting, value, onChange }) {
  const { id, name, options, asList } = setting;
  const hint = options.find((o) => o.id === value).hint || setting.hint;
  if (isSwitch(setting)) {
    return (
      <section className="setting">
        <button className="switch" role="switch" aria-checked={value === 'on'} onClick={() => onChange(id, value === 'on' ? 'off' : 'on')}>
          <span>{name}</span><i aria-hidden="true" />
        </button>
        {hint && <p className="hint">{hint}</p>}
      </section>
    );
  }
  return (
    <section className="setting">
      <h4 id={`setting-${id}`}>{name}</h4>
      {asList ? (
        <select aria-labelledby={`setting-${id}`} value={value} onChange={(e) => onChange(id, e.target.value)}>
          {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      ) : (
        <div className="segments" role="group" aria-labelledby={`setting-${id}`} style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
          {options.map((o) => (
            <button key={o.id} aria-pressed={value === o.id} onClick={() => onChange(id, o.id)}>{o.name}</button>
          ))}
        </div>
      )}
      {hint && <p className="hint">{hint}</p>}
    </section>
  );
}

/** Your name, for comments and history. */
function You() {
  const [name, setName] = useState(me().name);
  return (
    <section className="setting-group" aria-label="You">
      <h3>You</h3>
      <section className="setting">
        <h4><label htmlFor="my-name">Your name</label></h4>
        <input id="my-name" value={name} autoComplete="name" onChange={(e) => { setName(e.target.value); setMyName(e.target.value.trim()); }} />
        <p className="hint">Shows with your comments and changes.</p>
      </section>
    </section>
  );
}

/** `only` are the ids of the settings that this app uses, or nothing for all of them. */
export default function SettingsDialog({ settings, only = null, onChange, onReset, onClose }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  const usual = defaults();
  const isUsual = Object.keys(usual).every((id) => (only && !only.includes(id)) || settings[id] === usual[id]);
  return (
    <dialog ref={dialog} className="dialog settings-dialog" aria-labelledby="settings-title" onClose={onClose} onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div>
        <div className="dialog-head">
          <h2 id="settings-title">Settings</h2>
          <button className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><Icon name="close" /></button>
        </div>
        {!only && <You />}
        {GROUPS.map((group) => ({ ...group, settings: group.settings.filter((s) => !only || only.includes(s.id)) })).filter((group) => group.settings.length).map((group) => (
          <section key={group.name} className="setting-group" aria-label={group.name}>
            <h3>{group.name}</h3>
            {group.name === 'Wires' && <WirePreview settings={settings} />}
            {group.settings.map((s) => <Setting key={s.id} setting={s} value={settings[s.id]} onChange={onChange} />)}
          </section>
        ))}
        <p className="hint">Changes apply right away, and are kept in this browser only.</p>
        <button className="button" disabled={isUsual} onClick={onReset}>Reset to defaults</button>
      </div>
    </dialog>
  );
}
