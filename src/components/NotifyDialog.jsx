import { useEffect, useRef, useState } from 'react';
import { departmentOf } from '../lib/departments.js';
import { departmentIdOf } from '../lib/graph.js';
import { downstreamOf, messageFor, ownersOf } from '../lib/notify.js';
import { displayName } from '../lib/people.js';
import { Icon } from './Icons.jsx';

/** Shows who is downstream and what to tell them. */
export default function NotifyDialog({ graph, id, onClose, onMessage }) {
  const next = downstreamOf(graph, id);
  const people = [...new Map(next.flatMap(ownersOf).filter((o) => o.slack).map((o) => [o.slack, o])).values()];
  return <MessageDialog title="Notify downstream" to={next.map(({ graph: g, node }) => ({ id: node.id, name: node.name || 'Untitled', color: departmentOf(departmentIdOf(g, node.id)).color }))} text={messageFor(graph, id)} people={people} onClose={onClose} onMessage={onMessage} />;
}

/** A message to copy or share, for whom it is, and people to open in Slack. Sending is left to the user until there is a backend. */
export function MessageDialog({ title, to, text: first, people, onClose, onMessage }) {
  const dialog = useRef(null);
  const field = useRef(null);
  const copyButton = useRef(null);
  const [text, setText] = useState(first);

  useEffect(() => { dialog.current.showModal(); copyButton.current.focus(); }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      onMessage('Message copied.');
      onClose();
    } catch {
      field.current.select(); // Clipboard refused: leave the text selected to copy by hand.
    }
  };
  const share = async () => {
    try {
      await navigator.share({ text });
      onClose();
    } catch { /* Closed without sharing. */ }
  };

  return (
    <dialog ref={dialog} className="dialog notify" aria-labelledby="notify-title" onClose={onClose} onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div>
        <div className="dialog-head">
          <h2 id="notify-title">{title}</h2>
          <button className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><Icon name="close" /></button>
        </div>
        <ul className="notify-to" aria-label="For">
          {to.map(({ id, name, color }) => <li key={id} style={{ background: color }}>{name}</li>)}
        </ul>
        <textarea ref={field} id="notify-text" rows={9} value={text} aria-label="Message" onChange={(e) => setText(e.target.value)} />
        <p className="hint">Solmu can’t send messages yet. Paste this in your team chat.</p>
        {people.length > 0 && (
          <p className="notify-people">Open in Slack: {people.map((o) => <a key={o.slack} href={o.slack} target="_blank" rel="noreferrer">{displayName(o)}</a>)}</p>
        )}
        <div className="notify-actions">
          {navigator.share && <button className="button" onClick={share}>Share</button>}
          <button ref={copyButton} className="button is-main" onClick={copy}>Copy message</button>
        </div>
      </div>
    </dialog>
  );
}
