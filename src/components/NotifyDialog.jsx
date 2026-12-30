import { useEffect, useRef, useState } from 'react';
import { departmentOf } from '../lib/departments.js';
import { departmentIdOf } from '../lib/graph.js';
import { downstreamOf, messageFor, ownersOf } from '../lib/notify.js';
import { displayName } from '../lib/people.js';
import { Icon } from './Icons.jsx';

/** Shows who is downstream and what to tell them. Sending is left to the user until there is a backend. */
export default function NotifyDialog({ graph, id, onClose, onMessage }) {
  const dialog = useRef(null);
  const field = useRef(null);
  const copyButton = useRef(null);
  const [text, setText] = useState(() => messageFor(graph, id));

  const next = downstreamOf(graph, id);
  const profiles = [...new Map(next.flatMap(ownersOf).filter((o) => o.slack).map((o) => [o.slack, o])).values()];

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
          <h2 id="notify-title">Notify downstream</h2>
          <button className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><Icon name="close" /></button>
        </div>
        <ul className="notify-to" aria-label="For">
          {next.map(({ graph: g, node }) => (
            <li key={node.id} style={{ background: departmentOf(departmentIdOf(g, node.id)).color }}>{node.name || 'Untitled'}</li>
          ))}
        </ul>
        <textarea ref={field} id="notify-text" rows={9} value={text} aria-label="Message" onChange={(e) => setText(e.target.value)} />
        <p className="hint">Solmu can’t send messages yet. Paste this in your team chat.</p>
        {profiles.length > 0 && (
          <p className="notify-people">Open in Slack: {profiles.map((o) => <a key={o.slack} href={o.slack} target="_blank" rel="noreferrer">{displayName(o)}</a>)}</p>
        )}
        <div className="notify-actions">
          {navigator.share && <button className="button" onClick={share}>Share</button>}
          <button ref={copyButton} className="button is-main" onClick={copy}>Copy message</button>
        </div>
      </div>
    </dialog>
  );
}
