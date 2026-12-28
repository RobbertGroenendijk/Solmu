import { useEffect, useRef, useState } from 'react';
import { TRIGGERS } from '../config.js';
import { newId, placeOf, titleOf } from '../lib/graph.js';
import { mailLink, noticeOf, noticeText, toggleTrigger, triggerNames } from '../lib/notices.js';
import { readEmail, readProfile, recipientName } from '../lib/people.js';
import { Icon } from './Icons.jsx';
import PopMenu from './PopMenu.jsx';

const count = (n) => `${n} ${n === 1 ? 'update' : 'updates'}`;

/** What the node listens for, as labels under its title. */
export function TriggerLabels({ when, onOpen }) {
  return (
    <button className="triggers labels" aria-haspopup="menu" title="Change when it notifies" aria-label={`Notifies ${triggerNames(when).join(', ').toLowerCase()}. Change.`}
      onClick={(e) => onOpen(e.currentTarget.getBoundingClientRect())}>
      {triggerNames(when).map((name) => <span key={name} className="label">{name}</span>)}
    </button>
  );
}

/** The bell on the node, with the number of updates that wait to be sent. */
export function NoticeBell({ graph, id }) {
  const waiting = noticeOf(graph, id)?.changes.length || 0;
  const text = waiting ? `${count(waiting)} to send` : 'Nothing to send';
  return <span className={`flag bell${waiting ? ' is-waiting' : ''}`} role="img" title={text} aria-label={text}><Icon name="bell" />{waiting > 0 && <b>{waiting}</b>}</span>;
}

export function NotifyBody({ graph, node, id, onSend }) {
  const waiting = noticeOf(graph, node.id)?.changes.length || 0;
  return (
    <>
      {node.people.length > 0 ? (
        <ul className="recipients">
          {node.people.map((p) => (
            <li key={p.id}><span>{recipientName(p)}</span>{p.slack && <small>Slack</small>}{p.email && <small>Email</small>}{!p.slack && !p.email && <small className="waiting">No address</small>}</li>
          ))}
        </ul>
      ) : <p className="node-text">Nobody to notify yet. Add people in Parameters.</p>}
      {waiting > 0 && <button className="send-notice" onClick={() => onSend(id)}><Icon name="send" />Send {count(waiting)}</button>}
    </>
  );
}

export function TriggerChoices({ when, onToggle, role }) {
  return TRIGGERS.map(({ id, name, hint }) => {
    const on = when.includes(id);
    return (
      <button key={id} role={role || 'checkbox'} aria-checked={on} className={on ? 'is-on' : ''} onClick={() => onToggle(id)}>
        <span className="check" aria-hidden="true">{on && <svg viewBox="0 0 16 16"><path d="m3.5 8.5 3 3 6-7" /></svg>}</span>
        <span>{name}<small>{hint}</small></span>
      </button>
    );
  });
}

export function TriggerMenu({ when, onToggle, ...place }) {
  return <PopMenu {...place} label="Notify" className="trigger-menu"><TriggerChoices when={when} onToggle={onToggle} role="menuitemcheckbox" /></PopMenu>;
}

/** One field of a person. It is saved on leaving it, so half an address is never kept. */
function Field({ label, value, read, wrongText, onSave, ...rest }) {
  const [text, setText] = useState(value || '');
  const [wrong, setWrong] = useState(false);
  useEffect(() => { setText(value || ''); setWrong(false); }, [value]);
  const save = () => {
    const next = read(text);
    if (text.trim() && !next) { setWrong(true); return; }
    setWrong(false);
    setText(next || '');
    if ((next || '') !== (value || '')) onSave(next);
  };
  return (
    <label className="field"><span>{label}</span>
      <input value={text} aria-invalid={wrong} autoComplete="off" {...rest}
        onChange={(e) => { setText(e.target.value); setWrong(false); }} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
      {wrong && <em className="waiting" role="alert">{wrongText}</em>}
    </label>
  );
}

/** Who a notify node tells and when, for the panel. `update` gets a function from the node to a patch. */
export function NotifyFields({ graph, id, node, contacts, update, onSend, children }) {
  const waiting = noticeOf(graph, id)?.changes.length || 0;
  const known = contacts.find((p) => p.slack)?.slack;
  const set = (person, patch) => update((n) => ({ people: n.people.map((p) => (p.id === person.id ? { ...p, ...patch } : p)) }));
  const rename = (person, name) => {
    // Someone who is known already comes with their addresses.
    const contact = name && contacts.find((c) => c.name.toLowerCase() === name.toLowerCase());
    set(person, { name: contact?.name || name || '', slack: person.slack || contact?.slack || null, email: person.email || contact?.email || null });
  };
  return (
    <>
      <button className="button notify-button is-first" disabled={!waiting} onClick={onSend}><Icon name="send" />{waiting ? `Send ${count(waiting)}` : 'Nothing to send'}</button>
      <div className="field"><span>Notify</span>
        <div className="trigger-list" role="group" aria-label="Notify"><TriggerChoices when={node.when} onToggle={(t) => update((n) => ({ when: toggleTrigger(n.when, t) }))} /></div>
      </div>
      <h3>People</h3>
      {node.people.map((p) => (
        <fieldset key={p.id} className="person" aria-label={recipientName(p)}>
          <Field label="Name" value={p.name} read={(v) => v.trim()} list="contacts" onSave={(name) => rename(p, name)} />
          <Field label="Slack link" value={p.slack} read={(v) => readProfile(v, known)} placeholder="https://team.slack.com/team/U1234567"
            wrongText="Use a link to a Slack profile, such as https://team.slack.com/team/U1234567." onSave={(slack) => set(p, { slack })} />
          <Field label="Email" value={p.email} read={readEmail} inputMode="email" placeholder="name@studio.com" wrongText="Use one email address." onSave={(email) => set(p, { email })} />
          <button className="icon-button" title="Remove" aria-label={`Remove ${recipientName(p)}`} onClick={() => update((n) => ({ people: n.people.filter((x) => x.id !== p.id) }))}><Icon name="trash" /></button>
        </fieldset>
      ))}
      <datalist id="contacts">{contacts.map((p) => <option key={p.name} value={p.name} />)}</datalist>
      <button className="button" onClick={() => update((n) => ({ people: [...n.people, { id: newId(), name: '', slack: null, email: null }] }))}><Icon name="plus" />Add person</button>
      {children}
    </>
  );
}

const trail = (graph) => (graph.context ? `${trail(graph.context.outer)} / ` : '') + titleOf(graph);

function Notice({ graph, id, node, onSent, onMessage }) {
  const notice = noticeText(graph, id);
  const [text, setText] = useState(notice.text);
  const field = useRef(null);
  const copy = async (said) => {
    try { await navigator.clipboard.writeText(text); onMessage(said); } catch { field.current.select(); }
  };
  const mail = (people) => mailLink(people.map((p) => p.email), { subject: notice.subject, text });
  const byMail = node.people.filter((p) => p.email);
  return (
    <section className="notice">
      <h3>{node.name || 'Notify'}<small>{trail(graph)}</small></h3>
      <textarea ref={field} rows={6} value={text} aria-label="Message" onChange={(e) => setText(e.target.value)} />
      {node.people.length === 0 && <p className="hint">Nobody is on this node yet. Add people in Parameters, or copy the message.</p>}
      <ul className="recipients">
        {node.people.map((p) => (
          <li key={p.id}>
            <span>{recipientName(p)}</span>
            {p.slack && <a className="button" href={p.slack} target="_blank" rel="noreferrer" title="Copies the message and opens Slack" onClick={() => copy('Message copied. Paste it in Slack.')}>Slack</a>}
            {p.email && <a className="button" href={mail([p])} target="_blank" rel="noreferrer">Email</a>}
            {!p.slack && !p.email && <small className="waiting">No address</small>}
          </li>
        ))}
      </ul>
      <div className="notify-actions">
        {byMail.length > 1 && <a className="button" href={mail(byMail)} target="_blank" rel="noreferrer">Email all</a>}
        <button className="button" onClick={() => copy('Message copied.')}>Copy</button>
        <button className="button is-main" onClick={onSent}>Mark as sent</button>
      </div>
    </section>
  );
}

/** Sends what notify nodes have collected. `notices` = [{ graph, id }]. The last step is up to the user until there is a backend. */
export function NoticeDialog({ notices, onSent, onClose, onMessage }) {
  const dialog = useRef(null);
  const [said, setSaid] = useState('');
  useEffect(() => { dialog.current.showModal(); dialog.current.focus(); }, []);
  // The page's own messages are behind the dialog.
  const say = (text) => { setSaid(text); onMessage(text); };
  return (
    <dialog ref={dialog} className="dialog" tabIndex={-1} aria-labelledby="notice-title" onClose={onClose} onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div>
        <div className="dialog-head">
          <h2 id="notice-title">Updates to send</h2>
          <button className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><Icon name="close" /></button>
        </div>
        <p className="hint" role="status">{said || 'Solmu opens your mail app with the message, or copies it and opens Slack. You press send there.'}</p>
        {notices.map(({ graph, id }) => (
          <Notice key={`${placeOf(graph, id)} ${noticeText(graph, id).text}`} graph={graph} id={id} node={graph.nodes.find((n) => n.id === id)} onSent={() => onSent(graph, id)} onMessage={say} />
        ))}
      </div>
    </dialog>
  );
}
