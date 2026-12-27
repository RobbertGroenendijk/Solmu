import { useEffect, useState } from 'react';
import { displayName, initials, readProfile, renamed, reprofiled } from '../lib/people.js';
import { Icon } from './Icons.jsx';

/** Initials on a node or task. Opens the Slack profile when there is one. */
export function OwnerMark({ owner }) {
  if (!owner) return null;
  const text = initials(owner.name);
  return owner.slack
    ? <a className="owner-mark" href={owner.slack} target="_blank" rel="noreferrer" draggable={false} title={`${displayName(owner)}. Open in Slack.`} aria-label={`${displayName(owner)}, open in Slack`}>{text}</a>
    : <span className="owner-mark" role="img" title={owner.name} aria-label={owner.name}>{text}</span>;
}

/** Name and Slack link, always both shown. Stacked with labels for a node, side by side for a task. */
export function OwnerField({ id, owner, people, fallback, stacked, onChange }) {
  const [name, setName] = useState(owner?.name || '');
  const [link, setLink] = useState(owner?.slack || '');
  const [wrong, setWrong] = useState(false);
  // Follow undo, redo and a profile that is filled in from an earlier use of the name.
  useEffect(() => { setName(owner?.name || ''); }, [owner?.name]);
  useEffect(() => { setLink(owner?.slack || ''); setWrong(false); }, [owner?.slack]);

  // Saved when leaving the field, so half a name never picks up somebody's profile.
  const saveName = () => {
    const next = renamed(owner, name, people);
    if (next !== owner) onChange(next);
    setName(next?.name || '');
  };
  const known = people.find((p) => p.slack)?.slack;
  const saveLink = (value) => {
    if (value === (owner?.slack || '')) { setWrong(false); return; }
    const slack = readProfile(value, known);
    if (!slack && value.trim()) { setWrong(true); return; }
    setWrong(false);
    setLink(slack || '');
    if (slack !== (owner?.slack || null)) onChange(reprofiled(owner, slack, people));
  };
  const onEnter = (save) => (e) => { if (e.key === 'Enter') save(); };

  return (
    <div className={`owner${stacked ? ' is-stacked' : ''}`}>
      <div>
        {stacked && <label htmlFor={id}>Owner</label>}
        <input id={id} value={name} aria-label="Owner" placeholder={stacked ? '' : `Owner${fallback?.name ? `: ${fallback.name}` : ''}`} list="people" autoComplete="off"
          onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={onEnter(saveName)} />
      </div>
      <div>
        {stacked && <label htmlFor={`${id}-slack`}>Slack link</label>}
        <div className="owner-slack">
          <input id={`${id}-slack`} value={link} aria-label="Slack link" aria-invalid={wrong} title={link || undefined}
            placeholder={stacked ? 'https://team.slack.com/team/U1234567' : 'Slack link'}
            onChange={(e) => { setLink(e.target.value); setWrong(false); }} onBlur={() => saveLink(link)} onKeyDown={onEnter(() => saveLink(link))} />
          {owner?.slack && (
            <a className="icon-button" href={owner.slack} target="_blank" rel="noreferrer" aria-label="Open Slack profile" title="Open Slack profile"><Icon name="open" /></a>
          )}
        </div>
        {wrong && <p className="waiting" role="alert">Use a link to a Slack profile, such as https://team.slack.com/team/U1234567.</p>}
      </div>
    </div>
  );
}
