import { useEffect, useId, useRef, useState } from 'react';
import { flagName } from '../config.js';
import { downloadBlob } from '../lib/files.js';
import { nodeOf, pathOf, trailOf } from '../lib/graph.js';
import { LONGEST, MOST_KEYS, carries, countKeys, gotten, isAddress, isPicture, makeKey, makePayload, payloadAt, structOf, withGets, withPayload } from '../lib/payload.js';
import { addressOf, loadFile } from '../lib/payload-files.js';
import { Icon } from './Icons.jsx';
import Typed from './Typed.jsx';

const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** A file from before payloads had keys. It is only saved and never opened, because a page in it could act as if it were Solmu. */
function OldFile({ name, value, type }) {
  const [address, setAddress] = useState(undefined);
  const isShown = isPicture({ type, value });
  useEffect(() => { if (isShown) addressOf(value.id).then(setAddress); }, [value.id]);
  const save = async () => {
    const blob = await loadFile(value.id);
    const [, title, ending] = name.match(/^(.+)\.([a-z0-9]{1,8})$/i) || [null, name, 'bin'];
    if (blob) downloadBlob(blob, title, ending);
  };
  if (address === null) return <span className="hint">This file is not in this browser.</span>;
  return <button type="button" className="payload-file" title="Save this file" onClick={save}>{address ? <img src={address} alt={name} /> : <><Icon name="download" />Save file</>}</button>;
}

/** A value as it can be looked at. */
function Value({ name, type, value }) {
  const [isWhole, setWhole] = useState(false);
  if (type === 'file') return <OldFile name={name} type={type} value={value} />;
  if (!value) return <span className="hint">Empty</span>;
  if (isAddress(value.trim())) return <a href={value.trim()} target="_blank" rel="noreferrer">{value}</a>;
  const isLong = value.length > 240 || value.split('\n').length > 5;
  return <><span className={`payload-text${isLong && !isWhole ? ' is-cut' : ''}`}>{value}</span>{isLong && <button type="button" className="text-button" onClick={() => setWhole(!isWhole)}>{isWhole ? 'Show less' : 'Show all'}</button>}</>;
}

const From = ({ source, here, onOpen }) => {
  const trail = source.trail.join(' / ');
  const said = `From ${source.name}${source.flag === 'done' ? '' : `, ${flagName(source.flag).toLowerCase()}`}`;
  return onOpen ? <button type="button" className="payload-from" title={`Go to ${source.name}${trail === here ? '' : ` in ${trail}`}`} onClick={() => onOpen(pathOf(source.graph), source.id)}>{said}</button> : <small className="payload-from">{said}</small>;
};

/** One payload, opened: its keys and their values. */
export function Struct({ payload: { name, keys }, here, onOpen, onClose }) {
  return (
    <section className="struct" aria-label={`Payload ${name}`}>
      <header><Icon name="payload" /><b>{name}</b>{onClose && <button type="button" className="icon-button" title="Stop getting this" aria-label={`Stop getting ${name}`} onClick={onClose}><Icon name="close" /></button>}</header>
      {!keys && <p className="stopped">Nothing with this name comes in now.</p>}
      {keys && (
        <dl>
          {keys.map((k) => (
            <div key={k.key}>
              <dt>{k.key}</dt>
              <dd>
                <Value name={k.key} type={k.type} value={k.value} />
                {k.source.graph && <From source={k.source} here={here} onOpen={onOpen} />}
                {k.others?.length > 0 && (
                  <details><summary>{count(k.others.length, 'earlier value')}</summary>
                    {k.others.map((o, i) => <div key={i}><Value name={k.key} type={o.type} value={o.value} /><From source={o.source} here={here} onOpen={onOpen} /></div>)}
                  </details>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** Everything that comes to a node, for nodes that only look at it. */
export function PayloadHere({ graph, id, onOpen, label = 'Payload that comes in', empty = null }) {
  const all = payloadAt(graph, id);
  if (!all.length && !empty) return null;
  return (
    <div className="field"><span>{label}</span>
      {all.map((p) => <Struct key={p.name} payload={p} here={trailOf(graph).join(' / ')} onOpen={onOpen} />)}
      {!all.length && <p className="hint">{empty}</p>}
    </div>
  );
}

/** Chooses payloads from what comes in, by their name. */
function PayloadGet({ graph, id, change, onOpen }) {
  const coming = payloadAt(graph, id);
  const got = gotten(graph, id);
  const left = coming.filter((p) => !got.some((o) => o.name === p.name));
  const set = (fn) => change((n) => withGets(fn(n.gets || [])));
  return (
    <div className="field"><span>Payload get</span>
      {got.map((p) => <Struct key={p.name} payload={p} here={trailOf(graph).join(' / ')} onOpen={onOpen} onClose={() => set((all) => all.filter((n) => n !== p.name))} />)}
      {left.length > 0 && (
        <select aria-label="Payload get" value="" onChange={(e) => { const name = e.target.value; set((all) => [...all, name]); }}>
          <option value="" disabled>{got.length ? 'Get another payload…' : 'Get a payload…'}</option>
          {left.map((p) => <option key={p.name} value={p.name}>{p.name} ({count(p.keys.length, 'key')})</option>)}
        </select>
      )}
      {!coming.length && <p className="hint">No payload comes in yet. Tasks before this one can add to it.</p>}
    </div>
  );
}

const focusSoon = (find) => setTimeout(() => find()?.focus(), 30);

/** What this task adds: one or more payloads, each with its keys. */
function PayloadAdd({ graph, id, change }) {
  const list = useId();
  const box = useRef(null);
  const own = nodeOf(graph, id).payload || [];
  const coming = payloadAt(graph, id);
  const isFull = countKeys(own) >= MOST_KEYS;
  const edit = (fn, group) => change((n) => withPayload(fn(n.payload || [])), group);
  const editOne = (at, fn, group) => edit((all) => all.map((p) => (p.id === at ? fn(p) : p)), group);
  const addPayload = () => { edit((all) => [...all, makePayload()]); focusSoon(() => [...box.current.querySelectorAll('[data-name]')].at(-1)); };
  const addKey = (at) => { editOne(at, (p) => ({ ...p, keys: [...p.keys, makeKey()] })); focusSoon(() => [...box.current.querySelectorAll(`[data-of="${at}"]`)].at(-1)); };
  return (
    <div className="field" ref={box}><span>Add to the payload</span>
      <datalist id={list}>{coming.map((p) => <option key={p.name} value={p.name} />)}</datalist>
      {own.map((p) => {
        const there = coming.find((c) => c.name === p.name.trim());
        return (
          <section key={p.id} className="struct is-own" aria-label={`Adds to ${p.name || 'a payload'}`}>
            <header>
              <Icon name="payload" />
              <Typed data-name maxLength={60} list={list} autoComplete="off" aria-label="Name of the payload" placeholder="Name of the payload" value={p.name} onType={(name) => editOne(p.id, (x) => ({ ...x, name }), `payload ${p.id}`)} />
              <button type="button" className="icon-button" title="Remove" aria-label={`Remove ${p.name || 'this payload'}`} onClick={() => edit((all) => all.filter((x) => x.id !== p.id))}><Icon name="close" /></button>
            </header>
            {p.name.trim() && <p className="hint">{there ? `Comes in with ${there.keys.map((k) => k.key).slice(0, 4).join(', ')}${there.keys.length > 4 ? ' and more' : ''}. This adds to it.` : 'Starts here.'}</p>}
            {p.keys.map((k) => {
              const set = (patch, field) => editOne(p.id, (x) => ({ ...x, keys: x.keys.map((o) => (o.id === k.id ? { ...o, ...patch } : o)) }), `payload ${k.id} ${field}`);
              const before = k.key.trim() && there?.keys.find((o) => o.key === k.key.trim());
              const isTwice = k.key.trim() && p.keys.find((o) => o.key.trim() === k.key.trim()) !== k;
              return (
                <div key={k.id} className="key-row">
                  <Typed data-of={p.id} maxLength={60} autoComplete="off" aria-label="Key" placeholder="Key" value={k.key} onType={(key) => set({ key }, 'key')} />
                  {k.type === 'file' ? <OldFile name={k.key} type={k.type} value={k.value} />
                    : <Typed as="textarea" rows={Math.min(8, Math.max(1, k.value.split('\n').length, Math.ceil(k.value.length / 26)))} maxLength={LONGEST} aria-label={`Value of ${k.key || 'this key'}`} placeholder="Value" value={k.value} onType={(value) => set({ value }, 'value')} />}
                  <button type="button" className="icon-button" title="Remove this key" aria-label={`Remove ${k.key || 'this key'}`} onClick={() => editOne(p.id, (x) => ({ ...x, keys: x.keys.filter((o) => o.id !== k.id) }))}><Icon name="close" /></button>
                  {isTwice && <p className="stopped">This key is here twice. Only the last one counts.</p>}
                  {before && <p className="hint">Has a value from “{before.source.name}” already. For the tasks after this one yours counts, and they can still open the earlier one.</p>}
                </div>
              );
            })}
            <button type="button" className="text-button" disabled={isFull} onClick={() => addKey(p.id)}>Add a key</button>
          </section>
        );
      })}
      <button type="button" className="button" disabled={isFull} onClick={addPayload}><Icon name="plus" />{own.length ? 'Another payload' : 'Add a payload'}</button>
      {isFull && <p className="hint">A task can add {MOST_KEYS} keys.</p>}
    </div>
  );
}

/** In the parameters of a task. `change` takes a function from the task to what changes on it, and a name for edits that are one undo step. */
export const PayloadFields = (props) => <><PayloadGet {...props} /><PayloadAdd {...props} /></>;

// ---- On a card ----

const SHOWN = 4;
const short = ({ type, value }) => (type === 'file' ? 'File' : value.trim().split('\n')[0] || 'Empty');
function Rows({ title, name, keys }) {
  const some = keys?.filter((k) => k.key.trim()) || [];
  return (
    <div className="payload-rows">
      <h4><Icon name="payload" /><span>{title} <b>{name}</b></span></h4>
      {!keys && <p className="stopped">Does not come in</p>}
      {some.length > 0 && <dl>{some.slice(0, SHOWN).map((k, i) => <div key={i}><dt>{k.key}</dt><dd title={k.type === 'string' ? k.value.slice(0, 300) : undefined}>{short(k)}</dd></div>)}</dl>}
      {some.length > SHOWN && <small>{some.length - SHOWN} more</small>}
    </div>
  );
}
/** What a task gets and what it adds. */
export function PayloadRows({ graph, node }) {
  const own = (node.payload || []).filter((p) => p.name.trim());
  if (!own.length && !node.gets) return null;
  return <>{gotten(graph, node.id).map((p) => <Rows key={`get ${p.name}`} title="Get" {...p} />)}{own.map((p) => <Rows key={p.id} title="Add to" name={p.name} keys={p.keys} />)}</>;
}
/** On the start and the end of a board: every payload that is in the map there. */
export function PayloadEnds({ graph, node }) {
  const all = payloadAt(graph, node.id);
  const isStart = node.kind === 'start';
  return (
    <div className={`payload-rows is-${node.kind}${all.length ? ' is-filled' : ''}`}>
      {isStart && <i className="payload-stub" aria-hidden="true" />}
      <h4><Icon name="payload" /><span>Payload {isStart ? 'in' : 'out'}{!all.length && ': empty'}</span></h4>
      {all.length > 0 && <dl>{all.slice(0, 8).map((p) => <div key={p.name}><dt>{p.name}</dt><dd title={p.keys.map((k) => k.key).join(', ')}>{p.keys.map((k) => k.key).join(', ')}</dd></div>)}</dl>}
      {all.length > 8 && <small>{all.length - 8} more</small>}
    </div>
  );
}
/** What one task added, as it is in its own list. */
export const PayloadOf = ({ node }) => structOf(node.payload ? [{ payload: node.payload }] : []).map((p) => <Struct key={p.name} payload={p} />);
export { carries };
