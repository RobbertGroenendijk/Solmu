import { useEffect, useState } from 'react';
import { initials, readProfile, renamed } from '../lib/people.js';
import { Icon } from './Icons.jsx';

/** Initials on a node or task. Opens the Slack profile when there is one. */
export function OwnerMark({ owner }) {
  if (!owner) return null;
  const text = initials(owner.name);
  return owner.slack
    ? <a className="owner-mark" href={owner.slack} target="_blank" rel="noreferrer" draggable={false} title={`${owner.name}. Open in Slack.`} aria-label={`${owner.name}, open in Slack`}>{text}</a>
    : <span className="owner-mark" role="img" title={owner.name} aria-label={owner.name}>{text}</span>;
}

export function OwnerField({ id, owner, people, fallback, onChange }) {
  const [name, setName] = useState(owner?.name || '');
  const [link, setLink] = useState('');
  const [wrong, setWrong] = useState(false);
  useEffect(() => { setName(owner?.name || ''); }, [owner?.name]); // Follow undo and redo.

  // Saved when leaving the field, so half a name never picks up somebody's profile.
  const saveName = () => {
    const next = renamed(owner, name, people);
    if (next !== owner) onChange(next);
    setName(next?.name || '');
  };
  const known = people.find((p) => p.slack)?.slack;
  const saveLink = (value) => {
    if (!value.trim()) { setWrong(false); return; }
    const slack = readProfile(value, known);
    setWrong(!slack);
    if (slack) { onChange({ ...owner, slack }); setLink(''); }
  };
  const onEnter = (save) => (e) => { if (e.key === 'Enter') save(); };

  return (
    <div className="owner">
      <div className="owner-row">
        <input id={id} value={name} aria-label="Owner" placeholder={fallback ? `Owner: ${fallback.name}` : 'Owner'} list="people" autoComplete="off"
          onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={onEnter(saveName)} />
        {owner?.slack && (
          <>
            <a href={owner.slack} target="_blank" rel="noreferrer">Slack profile</a>
            <button className="icon-button" aria-label={`Remove the Slack profile of ${owner.name}`} onClick={() => onChange({ ...owner, slack: null })}><Icon name="close" /></button>
          </>
        )}
        {owner && !owner.slack && (
          <input id={`${id}-slack`} value={link} aria-label={`Slack profile of ${owner.name}`} aria-invalid={wrong} placeholder={known ? 'Slack link or ID' : 'Slack link'}
            onChange={(e) => { setLink(e.target.value); setWrong(false); }} onBlur={() => saveLink(link)} onKeyDown={onEnter(() => saveLink(link))}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text');
              if (!link && readProfile(pasted, known)) { e.preventDefault(); saveLink(pasted); }
            }} />
        )}
      </div>
      {wrong && <p className="waiting" role="alert">Use a link to a Slack profile, such as https://team.slack.com/team/U1234567.</p>}
    </div>
  );
}
