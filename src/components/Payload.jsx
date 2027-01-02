import { useEffect, useRef, useState } from 'react';
import { flagName } from '../config.js';
import { downloadBlob } from '../lib/files.js';
import { labelOf, nodeOf, pathOf, placeOf, trailOf } from '../lib/graph.js';
import { me } from '../lib/me.js';
import { LONGEST, MOST_ITEMS, fromInside, incomingOf, isAddress, isPicture, makeItem, nameOfLink, takeOver, withPayload } from '../lib/payload.js';
import { LARGEST, addressOf, keepFile, loadFile } from '../lib/payload-files.js';
import { isTeam } from '../lib/shared.js';
import { FlagMark, Icon } from './Icons.jsx';
import { momentOf, nameOf } from './Talk.jsx';

const ICONS = { text: 'text', link: 'link', file: 'file' };
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const sizeOf = (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} kB` : `${(bytes / 1e6).toFixed(1)} MB`);
const isWeb = /^https?:/;

/** The address of a picture, null when it is not in this browser, and undefined until that is known. */
function useAddress(id) {
  const [address, setAddress] = useState(undefined);
  useEffect(() => { let isHere = true; addressOf(id).then((a) => { if (isHere) setAddress(a); }); return () => { isHere = false; }; }, [id]);
  return address;
}
function Picture({ item, onOpen }) {
  const address = useAddress(item.value);
  if (address === null) return <p className="hint">This picture is not in this browser.</p>;
  return <button type="button" className="payload-picture" title="Show it larger" aria-label={`Show ${item.name} larger`} onClick={() => address && onOpen({ address, name: item.name })}>{address && <img src={address} alt={item.name} draggable={false} />}</button>;
}
function Large({ picture, onClose }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  return (
    <dialog ref={dialog} className="large-picture" aria-label={picture.name} onClose={onClose} onKeyDown={(e) => e.stopPropagation()} onClick={() => dialog.current.close()}>
      <img src={picture.address} alt={picture.name} />
      <button className="icon-button" aria-label="Close"><Icon name="close" /></button>
    </dialog>
  );
}

/** One thing in a payload. `children` are buttons for it. */
export function Item({ item, children, onLarge, onMessage = () => {} }) {
  const [isWhole, setWhole] = useState(false);
  const { kind, name, value } = item;
  const isLong = kind === 'text' && (value.length > 240 || value.split('\n').length > 5);
  const copy = async () => { try { await navigator.clipboard.writeText(value); onMessage('Copied.'); } catch { onMessage('This browser did not allow copying.'); } };
  // Files are only saved and never opened here, because a page in a file could do things as if it were Solmu.
  const save = async () => {
    const blob = await loadFile(value);
    const [, title, type] = name.match(/^(.+)\.([a-z0-9]{1,8})$/i) || [null, name, item.type.split('/')[1].replace('svg+xml', 'svg').replace('octet-stream', 'bin')];
    if (blob) downloadBlob(blob, title, type); else onMessage('This file is not in this browser. It stays with whoever added it.');
  };
  return (
    <li className="payload-item">
      <div className="payload-head">
        <Icon name={ICONS[kind]} />
        {kind === 'link' ? <a href={isWeb.test(value) ? value : undefined} target="_blank" rel="noreferrer" title={value}>{name || value}</a> : <b>{name || (kind === 'text' ? 'Text' : 'File')}</b>}
        {kind === 'file' && <small>{sizeOf(item.size)}</small>}
        {kind === 'text' && <button type="button" className="icon-button" title="Copy" aria-label={`Copy ${name || 'this text'}`} onClick={copy}><Icon name="copy" /></button>}
        {kind === 'file' && <button type="button" className="icon-button" title="Save this file" aria-label={`Save ${name}`} onClick={save}><Icon name="download" /></button>}
        {children}
      </div>
      {kind === 'text' && <p className={`payload-text${isLong && !isWhole ? ' is-cut' : ''}`}>{value}</p>}
      {isLong && <button type="button" className="text-button" onClick={() => setWhole(!isWhole)}>{isWhole ? 'Show less' : 'Show all'}</button>}
      {isPicture(item) && onLarge && <Picture item={item} onOpen={onLarge} />}
      <small className="payload-by">{[item.by && nameOf(item.by), momentOf(item.at), item.from && `from “${item.from.name}”`].filter(Boolean).join(', ')}</small>
    </li>
  );
}

/** What one task made, closed until you break it open. */
function Source({ source, isOpen, onToggle, onOpen, onTake, taken, here, ...rest }) {
  const { name, trail, flag, items } = source;
  return (
    <li className="payload-source">
      <div className="payload-from">
        <button type="button" aria-expanded={isOpen} onClick={onToggle}>
          <svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m3 1.5 4 3.5-4 3.5" /></svg>
          <i className={`dot flag-${flag}`} title={flagName(flag)}><FlagMark status={flag} /></i>
          <span>{name}{trail.join(' / ') !== here && <small>{trail.join(' / ')}</small>}</span>
          <small>{items.length}</small>
        </button>
        <button type="button" className="icon-button" title="Go to this task" aria-label={`Go to ${name}`} onClick={() => onOpen(pathOf(source.graph), source.id)}><Icon name="next" /></button>
      </div>
      {isOpen && flag !== 'done' && <p className="hint">{flagName(flag)}, so this can still change.</p>}
      {isOpen && (
        <ul className="payload-items">
          {items.map((item) => (
            <Item key={item.id} item={item} {...rest}>
              {onTake && <button type="button" className="icon-button" disabled={taken(item)} title={taken(item) ? 'In the payload of this task' : 'Use it in the payload of this task'} aria-label={`Use ${item.name || 'this'} in the payload of this task`} onClick={() => onTake(item, source)}><Icon name={taken(item) ? 'check' : 'plus'} /></button>}
            </Item>
          ))}
        </ul>
      )}
    </li>
  );
}
function Sources({ list, ...rest }) {
  const [opened, setOpened] = useState([]);
  const places = list.map((s) => placeOf(s.graph, s.id));
  const isAll = places.every((p) => opened.includes(p));
  return (
    <>
      <ul className="payload-sources">
        {list.map((source, i) => <Source key={places[i]} source={source} isOpen={opened.includes(places[i])} onToggle={() => setOpened(opened.includes(places[i]) ? opened.filter((p) => p !== places[i]) : [...opened, places[i]])} {...rest} />)}
      </ul>
      {list.length > 1 && <button type="button" className="text-button" onClick={() => setOpened(isAll ? [] : places)}>{isAll ? 'Close all' : 'Open all'}</button>}
    </>
  );
}

/** What comes to a node from everything before it. */
export function Incoming({ graph, id, title = 'Payload that comes in', empty = null, onOpen, onMessage, ...rest }) {
  const [large, setLarge] = useState(null);
  const list = incomingOf(graph, id);
  if (!list.length && !empty) return null;
  return (
    <div className="field"><span>{title}{list.length > 0 && ` (${list.reduce((n, s) => n + s.items.length, 0)})`}</span>
      {list.length ? <Sources list={list} here={trailOf(graph).join(' / ')} onOpen={onOpen} onLarge={setLarge} onMessage={onMessage} {...rest} /> : <p className="hint">{empty}</p>}
      {large && <Large picture={large} onClose={() => setLarge(null)} />}
    </div>
  );
}

/** To write a text or paste a link, or to change one. */
function Editor({ kind, item, onSave, onCancel }) {
  const [name, setName] = useState(item?.name || '');
  const [value, setValue] = useState(item?.value || '');
  const said = kind === 'link' ? value.trim() : value;
  const isGood = kind === 'link' ? isAddress(said) : Boolean(said.trim());
  const save = () => onSave({ name: name.trim() || (kind === 'link' ? nameOfLink(said) : 'Text'), value: said });
  return (
    <div className="payload-editor">
      {kind === 'link' && <input autoFocus type="url" aria-label="Address" placeholder="https://" value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && isGood) save(); }} />}
      <input autoFocus={kind === 'text'} aria-label="Name" placeholder={kind === 'link' ? 'Name, if you like' : 'Name'} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && isGood) save(); }} />
      {kind === 'text' && <textarea rows={5} maxLength={LONGEST} aria-label="Text" placeholder="Text" value={value} onChange={(e) => setValue(e.target.value)} />}
      {kind === 'link' && value.trim() && !isGood && <p className="hint">This looks like https://example.com/file.</p>}
      <div className="request-acts">
        <button type="button" className="button is-main" disabled={!isGood} onClick={save}>{item ? 'Save' : 'Add'}</button>
        <button type="button" className="button is-quiet" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/** In the parameters of a task: what comes in, and what it passes on next to that. */
export function PayloadFields({ graph, id, change, onOpen, onMessage }) {
  const [editing, setEditing] = useState(null); // { kind, id }, without an id for something new.
  const [large, setLarge] = useState(null);
  const file = useRef(null);
  const node = nodeOf(graph, id);
  const items = node.payload || [];
  const inside = fromInside(graph, id);
  const edit = (fn) => change((n) => withPayload(fn(n.payload || []).slice(0, MOST_ITEMS)));
  const add = (...news) => { edit((all) => [...all, ...news]); setEditing(null); };
  const isFull = items.length >= MOST_ITEMS;
  const addFiles = async (e) => {
    const picked = [...e.target.files];
    e.target.value = '';
    const good = picked.filter((f) => f.size <= LARGEST * 1e6);
    try {
      const made = [];
      for (const f of good) made.push(makeItem('file', f.name, await keepFile(new Blob([f], { type: f.type })), me(), { type: f.type || 'application/octet-stream', size: f.size })); // eslint-disable-line no-await-in-loop
      if (made.length) add(...made);
      if (good.length < picked.length) onMessage(`Files can be up to ${LARGEST} MB. Put a larger one online, and add a link.`);
    } catch { onMessage('There is no room left in this browser for that file. Put it online, and add a link.'); }
  };
  return (
    <>
      <Incoming graph={graph} id={id} onOpen={onOpen} onMessage={onMessage} empty="Nothing yet. What the tasks before this one make shows here."
        onTake={isFull ? null : (item, source) => add(takeOver(item, source, me()))} taken={(item) => items.some((i) => i.value === item.value)} />
      <div className="field"><span>Payload of this task{items.length > 0 && ` (${items.length})`}</span>
        {items.length > 0 && (
          <ul className="payload-items">
            {items.map((item) => (editing?.id === item.id ? (
              <li key={item.id}><Editor kind={item.kind} item={item} onCancel={() => setEditing(null)} onSave={(next) => { edit((all) => all.map((i) => (i.id === item.id ? { ...i, ...next, by: { id: me().id, name: me().name }, at: new Date().toISOString() } : i))); setEditing(null); }} /></li>
            ) : (
              <Item key={item.id} item={item} onLarge={setLarge} onMessage={onMessage}>
                {item.kind !== 'file' && <button type="button" className="icon-button" title="Change" aria-label={`Change ${item.name}`} onClick={() => setEditing({ kind: item.kind, id: item.id })}><Icon name="pen" /></button>}
                <button type="button" className="icon-button" title="Remove" aria-label={`Remove ${item.name}`} onClick={() => edit((all) => all.filter((i) => i.id !== item.id))}><Icon name="close" /></button>
              </Item>
            )))}
          </ul>
        )}
        {inside.length > 0 && <><p className="hint">What its sub-tasks made goes along:</p><Sources list={inside} here={[...trailOf(graph), labelOf(graph, id)].join(' / ')} onOpen={onOpen} onLarge={setLarge} onMessage={onMessage} /></>}
        {editing && !editing.id ? <Editor key={editing.kind} kind={editing.kind} onCancel={() => setEditing(null)} onSave={({ name, value }) => add(makeItem(editing.kind, name, value, me()))} /> : !isFull && (
          <div className="payload-add">
            <button type="button" className="button" onClick={() => setEditing({ kind: 'text' })}><Icon name="text" />Text</button>
            <button type="button" className="button" onClick={() => setEditing({ kind: 'link' })}><Icon name="link" />Link</button>
            {!isTeam() && <button type="button" className="button" onClick={() => file.current.click()}><Icon name="file" />File</button>}
            <input ref={file} type="file" multiple hidden onChange={addFiles} />
          </div>
        )}
        <p className="hint">{isFull ? `A task can have ${MOST_ITEMS} of these.` : `Every task after this one can open it, next to what came before.${isTeam() ? ' In a team, add files as a link.' : ''}`}</p>
        {large && <Large picture={large} onClose={() => setLarge(null)} />}
      </div>
    </>
  );
}

/** On a card: the pictures a task made. */
function Thumb({ item }) {
  const address = useAddress(item.value);
  return address ? <img src={address} alt={item.name} title={item.name} draggable={false} /> : null;
}
export function PayloadPictures({ node }) {
  const pictures = (node.payload || []).filter(isPicture);
  return pictures.length ? <div className="payload-strip">{pictures.slice(0, 3).map((item) => <Thumb key={item.id} item={item} />)}</div> : null;
}
/** And how much there is. */
export function PayloadCount({ graph, node }) {
  const n = (node.payload?.length || 0) + fromInside(graph, node.id).reduce((sum, s) => sum + s.items.length, 0);
  return n ? <span className="talk-count" title={`${count(n, 'thing')} in its payload`}><Icon name="payload" />{n}</span> : null;
}
