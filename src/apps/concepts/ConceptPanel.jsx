import { useEffect, useState } from 'react';
import { Choice, ColorField, Slider } from '../../components/Fields.jsx';
import { Check, FlagMark, Icon } from '../../components/Icons.jsx';
import BoxPanel from '../../components/BoxPanel.jsx';
import Talk, { momentOf, nameOf as personOf } from '../../components/Talk.jsx';
import { ApprovalField, ApprovalFields } from '../../components/Approval.jsx';
import { DepartmentField } from '../../components/Department.jsx';
import { FlagChoices } from '../../components/FlagPicker.jsx';
import { MergedList } from '../../components/Merged.jsx';
import Typed from '../../components/Typed.jsx';
import { TaskButton } from '../../components/TaskMenu.jsx';
import { PRIORITIES, flagName } from '../../config.js';
import { departmentOf, departments } from '../../lib/departments.js';
import { readDate } from '../../lib/dates.js';
import { cutReason, flagOf, labelOf as nameIn, locate, partsOf as splitInto, sourcesOf } from '../../lib/graph.js';
import { picturesIn, startOfWire } from './sets.js';
import { HUBS, hasList, isBox, isCard, isEnd, isNode, isSet, isHub, isWork as canStand, nameOf, partsOf, titleOf } from './cards.js';
import { HINTS, LARGEST_GAP, LAYOUTS, MOST, SHAPES as OUTLINES, SIZES, alignsFor, hasAlign, hasOrder, hasPer, hasSize, inOrder, perOf } from './collage.js';
import { startOf, turned, wireProblem } from './flow.js';
import { COLORS, MOST_COLORS, SHAPES, addressIn, isClosed, lettersOn, playerOf, readTime, sayTime, versionsOf } from './items.js';
import { everyOf, keyOf } from './nest.js';
import { addressOf } from './store.js';
import { lookOf } from './wires.js';

const NAMES = { image: 'Image node', collage: 'Collage node', approval: 'Approval node', merge: 'Merge node', combine: 'Combine node', split: 'Split node', part: 'Item', mark: 'Stroke', stroke: 'Line', text: 'Text node', palette: 'Palette node', link: 'Link node', video: 'Video node', group: 'Group box', note: 'Comment box', remark: 'Comment on a picture', request: 'Task request node', gather: 'Collage combine node', spread: 'Collage split node', start: 'Start', done: 'Done', wire: 'Wire' };
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const Badge = ({ n, color }) => <i className="number-badge" style={{ background: color, color: lettersOn(color) }}>{n}</i>;

const Standing = ({ flag }) => <i className={`dot flag-${flag}`} title={flagName(flag)}><FlagMark status={flag} /></i>;

/** What a node or part is wired to: what it comes after, or what comes after it. outer is the board around this one, for wires from what is in a collage. */
function Connected({ item, items, flow, outer, numbers, isBefore, onGo, onRemove, onCombine }) {
  const known = new Map(items.map((i) => [i.id, i]));
  // Of a picture, also what its parts go to.
  const isOwn = (id) => id === item.id || known.get(id)?.on === item.id;
  const pinned = !isBefore && outer ? outer.items.filter((i) => i.kind === 'wire' && i.from === outer.id && i.fromPin && isOwn(i.fromPin)) : [];
  const wires = [...items.filter((i) => i.kind === 'wire' && isOwn(isBefore ? i.to : i.from)), ...pinned];
  const labelOf = (o) => (o.kind === 'merge' ? nameIn(flow, o.id) : nameOf(o));
  return (
    <div className="field"><span>{isBefore ? 'Comes after' : 'Leads to'}</span>
      {wires.length === 0 ? <p className="hint">{isBefore ? (isHub(item) ? 'Nothing yet. Wire something into it.' : 'Nothing. It can start right away.') : `Nothing yet. Pull a wire from ${item.kind === 'part' ? 'the pin behind this item in the list' : 'a pin of this node'}.`}</p> : (
        <ul className="box-nodes">
          {wires.map((w) => {
            const { item: other, name } = isBefore ? startOfWire(items, w) : { item: (pinned.includes(w) ? outer.items : items).find((i) => i.id === w.to) };
            const around = pinned.includes(w) ? outer.flow : flow;
            return other && (
              <li key={w.id}>
                <button onClick={() => onGo(other.id)}>{other.kind !== 'start' && <Standing flag={flagOf(around, isBefore && w.fromPin && ['collage', 'spread'].includes(other.kind) ? startOf(w, items) : keyOf(other))} />}{other.kind === 'part' && <Badge n={numbers.get(other.id)} color={other.color} />}{name || (pinned.includes(w) ? nameOf(other) : labelOf(other))}</button>
                <button className="icon-button" title="Remove the wire" aria-label={`Remove the wire to ${labelOf(other)}`} onClick={() => onRemove(w.id)}><Icon name="close" /></button>
              </li>
            );
          })}
        </ul>
      )}
      {onCombine && wires.length > 1 && <button className="button" title="Lead these through a combine node" onClick={() => onCombine(item.id)}><Icon name="combine" />Combine into one wire</button>}
    </div>
  );
}

const Title = ({ item, set, placeholder }) => <label className="field"><span>Title</span><Typed key={item.id} id="concept-name" value={item.name || ''} placeholder={placeholder} onType={(name) => set({ name }, 'name')} /></label>;
const About = ({ item, set }) => <label className="field"><span>Description</span><Typed key={item.id} as="textarea" rows="3" value={item.about || ''} onType={(about) => set({ about }, 'about')} /></label>;

function ImageFields({ item, parts, numbers, flow, set, focused, onFocus, onAddItem, onSize, onArrange, onAddPictures, onOpen, onTakeOut, onVersions, onPaletteOf, onRemark }) {
  return (
    <>
      <Title item={item} set={set} placeholder={titleOf({ kind: item.kind })} />
      <About item={item} set={set} />
      {item.kind === 'collage' && <button className="button open-board" onClick={() => onOpen(item.id)}><Icon name="enter" />Open board</button>}
      <div className="field"><span>{item.kind === 'collage' ? 'For the whole collage' : 'List'}</span>
        {parts.length > 0 && <ul className="box-nodes">{parts.map((p) => <li key={p.id}><button aria-pressed={focused === p.id} onClick={() => onFocus(p.id)}><Standing flag={flagOf(flow, keyOf(p))} /><Badge n={numbers.get(p.id)} color={p.color} />{titleOf(p)}</button></li>)}</ul>}
        <button className="button" onClick={() => onAddItem(item.id)}><Icon name="plus" />Add item</button>
        {item.kind === 'video' && <p className="hint">A new item is linked to the moment that the video is at.</p>}
      </div>
      {item.kind === 'image' && <VersionFields key={item.id} item={item} {...onVersions} />}
      {item.kind === 'image' && <div className="concept-acts is-first"><button className="button" title="Comment on a spot (M)" onClick={onRemark}><Icon name="comment" />Comment on a spot</button><button className="button" onClick={() => onPaletteOf(item.id)}><Icon name="palette" />Make a palette</button></div>}
      {item.kind === 'collage' && <CollageFields item={{ ...item, pictures: picturesIn([item], item.id) }} {...{ onArrange, onAddPictures, onTakeOut }} />}
      <Slider id={item.id} name={`Width of the ${{ collage: 'collage', video: 'video' }[item.kind] || 'picture'}`} unit=" px" min={item.kind === 'collage' ? 200 : 120} max={item.kind === 'collage' ? 2000 : 1200} value={Math.round(item.w)} onChange={(w) => onSize(item.id, w)} />
    </>
  );
}

function Thumb({ src }) {
  const [address, setAddress] = useState(null);
  useEffect(() => { let isGone = false; addressOf(src).then((a) => { if (!isGone) setAddress(a); }); return () => { isGone = true; }; }, [src]);
  return <span className="thumb">{address && <img src={address} alt="" />}</span>;
}
/** The versions of a picture. What is marked stays the same for all of them. */
function VersionFields({ item, onAdd, onShow, onRemove, onRename, onCompare }) {
  const all = versionsOf(item);
  const isMore = all.length > 1;
  return (
    <div className="field"><span>Versions</span>
      {isMore && (
        <ol className="thumbs versions">
          {all.map((v, i) => (
            <li key={v.src} className={v.src === item.src ? 'is-shown' : ''}>
              <button type="button" aria-pressed={v.src === item.src} title="Show this version" aria-label={`Show version ${i + 1}`} onClick={() => onShow(item.id, v.src)}><b className="thumb-number">{i + 1}</b><Thumb src={v.src} /></button>
              <Typed key={v.src} value={v.name} placeholder={`Version ${i + 1}`} aria-label={`Name of version ${i + 1}`} onType={(name) => onRename(item.id, v.src, name)} />
              <button className="icon-button" title="Remove this version" aria-label={`Remove version ${i + 1}`} onClick={() => onRemove(item.id, v.src)}><Icon name="close" /></button>
            </li>
          ))}
        </ol>
      )}
      <div className="concept-acts"><button className="button" onClick={() => onAdd(item.id)}><Icon name="versions" />Add a version</button>{isMore && <button className="button" onClick={() => { const at = all.findIndex((v) => v.src === item.src); onCompare(all.map((v, i) => ({ src: v.src, name: v.name || `Version ${i + 1}` })), [all[at ? at - 1 : 1].src, item.src]); }}><Icon name="compare" />Compare</button>}</div>
      {!isMore && <p className="hint">Keep a new take on this picture in the same node, with the same list and wires.</p>}
    </div>
  );
}

function PaletteFields({ item, items, set, isPicking, onPick, onMainColors }) {
  const { colors } = item;
  const put = (next, group) => set({ colors: next }, group);
  const change = (k, patch, group) => put(colors.map((c, i) => (i === k ? { ...c, ...patch } : c)), group && `${group} ${k}`);
  const isFull = colors.length >= MOST_COLORS;
  const hasImages = picturesIn(items.map((i) => (i.id === item.id ? { ...i, kind: 'gather', order: [] } : i)), item.id).length > 0;
  return (
    <>
      <Title item={item} set={set} placeholder="Palette" />
      <About item={item} set={set} />
      <div className="field"><span>Colours</span>
        {colors.length > 0 && (
          <ul className="palette-list">
            {colors.map((c, k) => (
              <li key={k}>
                <Typed key={`${item.id} ${k} ${colors.length}`} type="color" aria-label={`Colour ${k + 1}`} value={c.color} onType={(color) => change(k, { color }, 'color')} />
                <Typed key={`${item.id} ${k} ${colors.length} name`} value={c.name || ''} placeholder={c.color} aria-label={`Name of colour ${k + 1}`} onType={(name) => change(k, { name }, 'name')} />
                <button className="icon-button" title="Earlier" aria-label={`Move colour ${k + 1} earlier`} disabled={!k} onClick={() => put(colors.map((o, i) => (i === k - 1 ? c : i === k ? colors[k - 1] : o)))}><Icon name="up" /></button>
                <button className="icon-button" title="Remove" aria-label={`Remove colour ${k + 1}`} onClick={() => put(colors.filter((_, i) => i !== k))}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="concept-acts">
          <button className="button" disabled={isFull} onClick={() => put([...colors, { color: colors.at(-1)?.color || '#4aa8ff' }])}><Icon name="plus" />Add a colour</button>
          <button className="button" disabled={isFull} aria-pressed={isPicking} onClick={() => onPick(item.id)}><Icon name="dropper" />Pick from a picture</button>
          <button className="button" disabled={!hasImages || isFull} title={hasImages ? undefined : 'Wire an image or collage into this node first'} onClick={() => onMainColors(item.id)}><Icon name="palette" />Main colours of what is wired in</button>
        </div>
      </div>
    </>
  );
}

function LinkFields({ item, set }) {
  const [text, setText] = useState(item.url);
  const address = addressIn(text);
  return (
    <>
      <label className="field"><span>Address</span><input id="concept-url" inputMode="url" value={text} placeholder="https://" spellCheck={false} autoCapitalize="none" onChange={(e) => { setText(e.target.value); set({ url: addressIn(e.target.value) }, 'url'); }} />
        {text.trim() && !address && <small className="hint">This is not the address of a website.</small>}
      </label>
      <Title item={item} set={set} placeholder={titleOf({ kind: 'link', url: item.url })} />
      <About item={item} set={set} />
      {playerOf(item.url) && <p className="hint">It can play on the node. That website only hears of you once you press Play here.</p>}
    </>
  );
}

function RemarkFields({ item, image, set, onGo }) {
  return (
    <>
      {image && <div className="field"><span>On</span><ul className="box-nodes"><li><button onClick={() => onGo(image.id)}>{titleOf(image)}</button></li></ul></div>}
      <button type="button" role="checkbox" aria-checked={Boolean(item.isResolved)} className={`tick${item.isResolved ? ' is-on' : ''}`} onClick={() => set({ isResolved: item.isResolved ? undefined : true })}><Check on={Boolean(item.isResolved)} />Resolved</button>
    </>
  );
}

/** The comments on this board and in its collages that are not resolved, the newest first. */
function Latest({ items, onGo }) {
  const all = everyOf(items).filter((i) => i.comments && !i.isResolved).map((i) => ({ item: i, last: i.comments.at(-1) })).sort((a, b) => Date.parse(b.last.at) - Date.parse(a.last.at)).slice(0, 8);
  if (!all.length) return null;
  return (
    <div className="field"><span>Latest comments</span>
      <ul className="ready latest">{all.map(({ item, last }) => <li key={item.id}><button onClick={() => onGo(item.id)}><b>{personOf(last.by)}</b> <small>{momentOf(last.at)}</small><span>{last.text}</span></button></li>)}</ul>
    </div>
  );
}

/** The pictures of a collage in their order, and how they are arranged. isWired is for a collage combine node, where they come in by wire. */
function CollageFields({ item, isWired, onArrange, onAddPictures, onTakeOut }) {
  const { pictures, layout, size, shape, per, gap, align } = item;
  const set = (patch, group) => onArrange(item.id, patch, group);
  const swap = (i, j) => { const next = [...pictures]; [next[i], next[j]] = [next[j], next[i]]; set({ pictures: next }); };
  return (
    <>
      <Choice name="Arrangement" columns={3} options={LAYOUTS} value={layout} onChange={(id) => set({ layout: id })} />
      <p className="hint collage-hint">{HINTS[layout]}</p>
      {hasSize(layout) && <Choice name="Make equal" columns={3} options={SIZES} value={size} onChange={(id) => set({ size: id })} />}
      {layout === 'optimal' && <Choice name="Shape of the collage" options={OUTLINES} value={shape} onChange={(id) => set({ shape: id })} />}
      {hasPer(layout) && (
        <label className="field"><span>{layout === 'rows' ? 'Next to each other, about' : 'Next to each other'}</span>
          <select value={per} onChange={(e) => set({ per: Number(e.target.value) })}>
            <option value={0}>Automatic ({perOf({ pictures, layout, per: 0 })})</option>
            {Array.from({ length: MOST }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
      )}
      {hasAlign(layout, size) && <Choice name="Align" options={alignsFor(layout)} value={align} onChange={(id) => set({ align: id })} />}
      <Slider id={item.id} name={layout === 'pile' ? 'How far they stick out' : 'Space between'} unit=" px" min={0} max={LARGEST_GAP} value={gap} onChange={(v) => set({ gap: v }, 'gap')} />
      {hasOrder(layout) && pictures.length > 1 && (
        <div className="field"><span>Order</span>
          <div className="segments" role="group" aria-label="Order">{[['addition', 'By addition'], ['name', 'By name'], ['random', 'Randomly']].map(([by, name]) => <button key={by} type="button" onClick={() => set({ pictures: inOrder(pictures, by) })}>{name}</button>)}</div>
          <p className="hint order-hint">Choose the same one again to turn it around.</p>
        </div>
      )}
      <div className="field"><span>Pictures</span>
        {pictures.length > 0 && (
          <ol className="thumbs">
            {pictures.map((p, i) => (
              <li key={p.id}><b className="thumb-number">{p.n}</b><Thumb src={p.src} /><span className="thumb-name" title={p.name}>{p.name}</span>
                <button className="icon-button" title="Earlier" aria-label={`Move picture ${i + 1} earlier`} disabled={!i} onClick={() => swap(i, i - 1)}><Icon name="up" /></button>
                <button className="icon-button is-later" title="Later" aria-label={`Move picture ${i + 1} later`} disabled={i === pictures.length - 1} onClick={() => swap(i, i + 1)}><Icon name="up" /></button>
                {!isWired && <button className="icon-button" title="Delete this image node, with what is marked on it" aria-label={`Take out picture ${i + 1}`} onClick={() => onTakeOut(p.id)}><Icon name="close" /></button>}
              </li>
            ))}
          </ol>
        )}
        {!isWired && <button className="button" onClick={() => onAddPictures(item.id)}><Icon name="plus" />Add pictures</button>}
      </div>
    </>
  );
}

/** A collage combine or split node. */
function SetFields({ item, items, set, onSize, onArrange }) {
  const isGather = item.kind === 'gather';
  const pictures = picturesIn(items, item.id);
  return (
    <>
      <Title item={item} set={set} placeholder={titleOf({ kind: item.kind })} />
      <p className="hint">{isGather ? (pictures.length ? 'Shows the images that are wired in. What you mark here is kept with each image, so you also see it on the node that the image is from.' : 'Wire images, collages or images from the list of a collage into this node.')
        : pictures.length ? 'Every image has a list and a pin of its own. What you mark here is kept with the image, so you also see it in the collage. What comes after a pin only waits for that image.' : 'Wire a collage into this node.'}</p>
      {isGather && pictures.length > 0 && <CollageFields item={{ ...item, pictures }} isWired onArrange={onArrange} />}
      <Slider id={item.id} name={isGather ? 'Width of the collage' : 'Width of the images'} unit=" px" min={isGather ? 200 : 120} max={isGather ? 2000 : 1200} value={Math.round(item.w)} onChange={(w) => onSize(item.id, w)} />
    </>
  );
}

/** The moment of an item in a video. */
function MomentField({ item, set, momentIn }) {
  const shown = item.time === undefined ? '' : sayTime(item.time);
  const [text, setText] = useState(shown);
  useEffect(() => { setText(shown); }, [shown]);
  const isOdd = text.trim() && readTime(text) === null;
  const store = () => { const time = readTime(text); if (!text.trim()) set({ time: undefined }); else if (time !== null && time !== item.time) set({ time }); else if (time !== null) setText(shown); };
  return (
    <div className="field"><span>Moment in the video</span>
      <input aria-label="Moment in the video" value={text} placeholder="None, such as 0:12" inputMode="decimal" onChange={(e) => setText(e.target.value)} onBlur={store} onKeyDown={(e) => { if (e.key === 'Enter') store(); }} />
      {isOdd && <small className="hint">Type minutes and seconds, such as 1:05.</small>}
      <div className="concept-acts"><button className="button" onClick={() => set({ time: momentIn(item.on) })}><Icon name="clock" />Use the moment it is at now</button></div>
    </div>
  );
}

function PartFields({ item, isOnVideo, momentIn, isForAll, marks, set, isFocused, onFocus, onDrawFor }) {
  return (
    <>
      <Title item={item} set={set} placeholder="What this is about" />
      <About item={item} set={set} />
      <button className="button show-connected" aria-pressed={isFocused} onClick={() => onFocus(item.id)}>{isFocused ? 'Show everything again' : 'Show what it is connected to'}</button>
      {isOnVideo ? <MomentField key={item.id} {...{ item, set, momentIn }} /> : <div className="field"><span>On the picture</span>
        <p className="hint">{isForAll ? 'This item is for the whole collage, so it is only text. To draw, press the number of an image, which adds an item for that one.' : marks.length ? `${count(marks.length, 'stroke')}. Click one on the picture to change only that one.` : 'Nothing yet. This item is only text.'}</p>
        {!isForAll && <button className="button" onClick={() => onDrawFor(item.id)}><Icon name="pen" />{marks.length ? 'Draw more' : 'Draw on the picture'}</button>}
      </div>}
      <ColorField id={item.id} colors={COLORS} value={item.color} onChange={(color, isSliding) => set({ color }, isSliding && 'color')} />
      {marks.length > 0 && <Slider id={item.id} name="Line width" unit=" px" min={1} max={30} value={marks[0].width} onChange={(width) => set({ width }, 'width')} />}
      {marks.some(isClosed) && <Slider id={item.id} name="Fill" unit="%" min={0} max={100} value={item.fill || 0} onChange={(fill) => set({ fill }, 'fill')} />}
    </>
  );
}

function MarkFields({ item, part, n, set, onGo, onShape, onWords }) {
  return (
    <>
      {part && <div className="field"><span>Belongs to</span><ul className="box-nodes"><li><button onClick={() => onGo(part.id)}><Badge n={n} color={part.color} />{titleOf(part)}</button></li></ul></div>}
      {item.shape === 'text' && <><label className="field"><span>Text</span><Typed key={item.id} as="textarea" rows="2" value={item.text} onType={(text) => { if (text.trim()) onWords({ text }); }} /></label><Slider id={item.id} name="Font size" unit=" px" min={8} max={120} value={item.size} onChange={(size) => onWords({ size })} /></>}
      {isClosed(item) && <Choice name="Shape" options={SHAPES.filter(([id]) => isClosed({ shape: id })).map(([id, name]) => [id, name, id === 'free' && Boolean(item.shape)])} value={item.shape || 'free'} onChange={onShape} />}
      {item.shape !== 'text' && <Slider id={item.id} name="Line width" unit=" px" min={1} max={30} value={item.width} onChange={(width) => set({ width }, 'width')} />}
    </>
  );
}

/** Merge, combine and split nodes. They only have a title of their own. */
function HubFields({ item, flow, set, onGo, onMerge }) {
  const isMerge = item.kind === 'merge';
  const list = item.kind === 'split' ? splitInto(flow, item.id) : isMerge ? item.sources : sourcesOf(flow, item.id);
  const go = (s) => onGo(s.id);
  return (
    <>
      <Title item={item} set={set} placeholder={isMerge ? nameIn(flow, item.id) : titleOf({ kind: item.kind })} />
      {list.length > 0 && <div className="field"><span>Status</span><p className="merge-status"><Standing flag={flagOf(flow, item.id)} />{flagName(flagOf(flow, item.id))}</p></div>}
      {isMerge && (
        <div className="field"><span>{list.length > 1 ? 'Merges' : 'Follows'}</span>
          {list.length > 0 && <MergedList graph={flow} id={item.id} onGo={go} onRemove={(id) => set({ sources: item.sources.filter((k) => k !== id) })} />}
          <button className="button" onClick={() => onMerge(item.id)}><Icon name="plus" />Add or change concepts</button>
        </div>
      )}
      {item.kind === 'split' && list.length > 0 && <div className="field"><span>Splits into</span><MergedList graph={flow} id={item.id} onGo={go} /></div>}
      <p className="hint">{isMerge ? (list.length > 1 ? 'It is done when all of these are. Each has a pin of its own, for what only waits for that one.' : 'It has the status of what it follows.')
        : item.kind === 'combine' ? 'What comes after this node waits for everything that is wired in.'
          : list.length ? 'Pull a wire from a pin in the list on the node. What comes after it only waits for that one.' : 'Pull one wire from an image node with a list into this node. Each item then gets a pin of its own.'}</p>
    </>
  );
}

/** A date that is only partly typed is left alone until it is complete. */
function NeededBy({ due, onChange }) {
  const [text, setText] = useState(due || '');
  return (
    <div className="field"><span><label htmlFor="needed-by">Needed by</label></span>
      <div className="due-field">
        <input id="needed-by" type="date" min="2000-01-01" max="2999-12-31" value={text} onChange={(e) => { setText(e.target.value); if (readDate(e.target.value)) onChange(e.target.value); }} />
        {due && <button className="icon-button" title="Remove the date" aria-label="Remove the date" onClick={() => onChange(undefined)}><Icon name="close" /></button>}
      </div>
    </div>
  );
}
function RequestFields({ item, set, tasks, onChooseTask, onOpenTask, onTell }) {
  const task = item.task && tasks?.get(item.task);
  // Also those that are not used in this project any more, as long as they are on it.
  const all = [...departments(), ...item.departments.filter((d) => !departments().some((o) => o.id === d)).map(departmentOf)];
  const toggle = (id) => set({ departments: item.departments.includes(id) ? item.departments.filter((d) => d !== id) : [...item.departments, id] });
  return (
    <>
      <Title item={item} set={set} placeholder="What the task should be called" />
      <About item={item} set={set} />
      <div className="field"><span>Fulfilled by</span>
        <TaskButton task={task} isKnown={Boolean(item.task)} onOpen={(rect) => onChooseTask(item.id, rect)} />
        {item.isLost && <p className="stopped">The task that was chosen here was deleted.</p>}
        {task ? <button className="button" onClick={() => onOpenTask(task)}><Icon name="open" />Open in task graph</button> : <p className="hint">It is open until a task is chosen, here or under Task requests in the task graph.</p>}
      </div>
      <div className="field"><span>Departments to notify</span>
        <div className="department-picks" role="group" aria-label="Departments to notify">
          {all.map((d) => { const isOn = item.departments.includes(d.id); return <button key={d.id} type="button" className={`label${isOn ? '' : ' is-empty'}`} style={isOn ? { background: d.color } : undefined} aria-pressed={isOn} onClick={() => toggle(d.id)}>{d.name}</button>; })}
        </div>
        <button className="button" disabled={!item.departments.length} onClick={() => onTell(item.id)}><Icon name="send" />Write a message</button>
      </div>
      <label className="field"><span>Priority</span>
        <select value={item.priority || 'normal'} onChange={(e) => set({ priority: e.target.value === 'normal' ? undefined : e.target.value })}>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </label>
      <NeededBy key={`${item.id} ${item.due}`} due={item.due} onChange={(due) => set({ due })} />
      <label className="field"><span>Done when</span><Typed key={`${item.id} done`} as="textarea" rows="2" value={item.doneWhen || ''} placeholder="What has to be delivered" onType={(doneWhen) => set({ doneWhen }, 'doneWhen')} /></label>
      <label className="field"><span>Asked by</span><Typed key={`${item.id} by`} value={item.askedBy || ''} onType={(askedBy) => set({ askedBy }, 'askedBy')} /></label>
    </>
  );
}

function TextFields({ item, set }) {
  // Letters go black or white, so that they can be read.
  const paint = (color, isSliding) => set({ fill: color, color: lettersOn(color) }, isSliding && 'color');
  return (
    <>
      {!item.on && <Title item={item} set={set} placeholder="Text" />}
      <label className="field"><span>Text</span><Typed key={item.id} as="textarea" rows="5" value={item.text} onType={(text) => set({ text }, 'text')} /></label>
      <Slider id={item.id} name="Font size" unit=" px" min={10} max={80} value={item.size} onChange={(size) => set({ size }, 'size')} />
      <ColorField id={item.id} name="Colour of the node" colors={COLORS} value={item.fill || ''} onChange={paint} />
      <button className="button" disabled={!item.fill} onClick={() => set({ fill: null, color: COLORS[0][1] })}>No colour</button>
    </>
  );
}

function WireFields({ item, items, flow, set, onTurn }) {
  const known = new Map([...everyOf(items).filter((i) => i.kind === 'part'), ...items].map((i) => [i.id, i]));
  const { item: from, name } = startOfWire(items, item);
  const to = known.get(item.to);
  const { color, width } = lookOf(item, known, flagOf(flow, startOf(item, items)));
  const problem = wireProblem(items.filter((i) => i !== item), item.to, item.from);
  return (
    <>
      <p>“{nameOf(to)}” comes after “{name || nameOf(from)}”.</p>
      <button className="button turn-wire" disabled={Boolean(problem) || Boolean(item.fromPin) || from.kind === 'part'} title={from.kind === 'part' || item.fromPin ? 'A wire always comes from a list item, never to it' : problem || undefined} onClick={() => onTurn(turned(item))}>Turn around</button>
      <ColorField id={item.id} colors={COLORS} value={color} onChange={(c, isSliding) => set({ color: c }, isSliding && 'color')} />
      <Slider id={item.id} name="Line width" unit=" px" min={1} max={20} value={width} onChange={(w) => set({ width: w }, 'width')} />
      <button className="button" disabled={!item.color && !item.width} onClick={() => set({ color: undefined, width: undefined })}>As usual</button>
    </>
  );
}

/** The panel at the side: what is selected, or how to draw while you do that. */
export default function ConceptPanel({ momentIn, tool, picker, onTool, onPickColors, onMainColors, onVersions, onPaletteOf, onCompareNodes, onSaveTemplate, onEditBoxes, onWords, onComment, outer, onOpen, onTakeOut, tasks, onChooseTask, onOpenTask, onTell, items, flow, chosen, isMarking, forItem, pen, onPen, onStop, focused, onFocus, onAddItem, onDrawFor, onArrange, onAddPictures, set, onShape, onSize, onGo, onRemoveWire, onTurn, onFlag, onApprove, onMerge, onCombine, onAct, onClose }) {
  const { parts, numbers } = partsOf(items);
  const item = !isMarking && chosen.length === 1 ? chosen[0] : null;
  const title = tool ? (tool === 'pick' ? 'Pick a colour' : 'Comment on a spot') : isMarking ? `Draw for item ${numbers.get(forItem.id)}` : item ? `${NAMES[item.kind]}${item.kind === 'part' ? ` ${numbers.get(item.id)}` : ''}` : chosen.length ? `${chosen.length} selected` : 'Overview';
  const isWork = item && (item.kind === 'part' || canStand(item));
  const box = item && isBox(item) ? item : null;
  const images = chosen.filter((i) => i.kind === 'image');
  const place = isWork && locate(flow, keyOf(item));
  const reason = item && (!item.on || item.kind === 'part') && ['image', 'collage', 'text', 'palette', 'link', 'video', 'request', 'gather', 'spread', 'done', 'part'].concat(HUBS).includes(item.kind) ? cutReason(flow, keyOf(item)) : null;
  const total = (kind) => items.filter((i) => i.kind === kind).length;
  const colored = chosen.filter((i) => ['stroke', 'part', 'wire'].includes(i.kind));
  return (
    <aside className="parameters" aria-label="Parameters">
      <div className="pane-head"><h2>{title}</h2><button className="icon-button" title="Close (P)" aria-label="Close parameters" onClick={onClose}><Icon name="close" /></button></div>
      <div className="pane-body">
        {tool && <><p className="hint">{tool === 'pick' ? 'Press a spot on any picture. Its colour goes into the palette. You can take more than one.' : 'Press a spot on any picture, and type what you want to say about it.'}</p><button className="button" onClick={() => onTool(null)}>{tool === 'pick' ? 'Done' : 'Cancel'}</button></>}
        {isMarking && (
          <>
            <p className="hint">{pen.shape === 'arrow' ? 'Drag from where the arrow starts to what it points at.' : pen.shape === 'text' ? 'Press a spot on the picture and type. Shift+Enter goes to the next line.' : pen.shape === 'free' ? 'Draw around something on the picture. The line closes by itself.' : pen.shape === 'line' ? 'Draw a line on the picture. It stays open.' : 'Drag over something on the picture. Hold Shift for a square or circle.'}</p>
            <Choice name="Shape" columns={2} options={SHAPES} value={pen.shape} onChange={(shape) => onPen({ shape })} />
            <Slider name={pen.shape === 'text' ? 'Size of the letters' : 'Line width'} unit={pen.shape === 'text' ? '' : ' px'} min={1} max={30} value={pen.width} onChange={(width) => onPen({ width })} />
            <button className="button" onClick={onStop}>Done</button>
          </>
        )}
        {!isMarking && !tool && !chosen.length && (
          <>
            <p>{[['image', 'image'], ['collage', 'collage'], ['part', 'list item'], ['text', 'text'], ['palette', 'palette'], ['link', 'link'], ['video', 'video'], ['request', 'task request'], ['wire', 'wire']].filter(([kind]) => total(kind)).map(([kind, name]) => count(total(kind), name)).join(', ') || 'Nothing here yet'}.</p>
            <p className="hint">Click a node, a list item or a wire to change it. Pull wires from the pins to show how things relate.</p>
            <Latest items={items} onGo={onGo} />
          </>
        )}
        {isWork && (
          <div className="field"><span>Status</span>
            <div className="segments" role="group" aria-label="Status"><FlagChoices parts="items" {...place} onPick={(flag) => onFlag(item.id, flag)} /></div>
          </div>
        )}
        {isWork && <DepartmentField {...place} what="image" onChange={(department) => set({ department: department || undefined })} />}
        {reason && <p className="stopped cut-reason">Blocked because {reason}. Bring that back, or remove the wire.</p>}
        {item?.kind === 'start' && <p className="hint">Everything begins here. A faint line shows what has nothing else before it.</p>}
        {item?.kind === 'done' && <><div className="field"><span>Status</span><p className="merge-status"><Standing flag={flagOf(flow, 'done')} />{flagName(flagOf(flow, 'done'))}</p></div><p className="hint">Shows how all concepts together stand.</p></>}
        {item && hasList(item) && <ImageFields numbers={numbers} item={item} parts={parts.get(item.id) || []} {...{ flow, set, focused, onFocus, onAddItem, onSize, onArrange, onAddPictures, onOpen, onTakeOut, onVersions, onPaletteOf }} onRemark={() => onTool('remark')} />}
        {item?.kind === 'part' && <PartFields item={item} momentIn={momentIn} isOnVideo={items.some((i) => i.id === item.on && i.kind === 'video')} isForAll={items.some((i) => i.id === item.on && i.kind === 'collage')} marks={items.filter((i) => i.of === item.id)} isFocused={focused === item.id} {...{ set, onFocus, onDrawFor }} />}
        {item?.kind === 'mark' && <MarkFields item={item} part={items.find((i) => i.id === item.of)} n={numbers.get(item.of)} {...{ set, onGo, onShape, onWords }} />}
        {item?.kind === 'palette' && <PaletteFields {...{ item, items, set }} isPicking={picker === item.id} onPick={onPickColors} onMainColors={onMainColors} />}
        {item?.kind === 'link' && <LinkFields key={`link ${item.id}`} {...{ item, set }} />}
        {item?.kind === 'remark' && <RemarkFields {...{ item, set, onGo }} image={items.find((i) => i.id === item.on)} />}
        {box && <><BoxPanel graph={{ ...flow, boxes: items.filter(isBox) }} box={box} path={[]} onRemove={() => onAct('trash')} onOpen={(path, id) => onGo(id)} editAt={(path, fn, group) => onEditBoxes(fn, group)} /><div className="concept-acts"><button className="button" onClick={() => onAct('copy')}><Icon name="copy" />Duplicate</button><button className="button" onClick={onSaveTemplate}><Icon name="template" />Save as template</button></div></>}
        {item?.kind === 'text' && <TextFields {...{ item, set }} />}
        {item && isSet(item) && <SetFields {...{ item, items, set, onSize, onArrange }} />}
        {item?.kind === 'request' && <RequestFields {...{ item, set, tasks, onChooseTask, onOpenTask, onTell }} />}
        {isWork && <ApprovalField {...place} what="concept" set={set} />}
        {item && isHub(item) && item.kind !== 'approval' && <HubFields {...{ item, flow, set, onGo, onMerge }} />}
        {item?.kind === 'approval' && (
          <>
            <Title item={item} set={set} placeholder="Approval" />
            <ApprovalFields graph={flow} id={item.id} set={set} onApprove={onApprove} onGo={(t) => onGo(t.id)} />
          </>
        )}
        {item?.kind === 'wire' && <WireFields {...{ item, items, flow, set, onTurn }} />}
        {!isMarking && (item?.kind === 'stroke' || (!item && colored.length > 0)) && <ColorField colors={COLORS} value={colored[0].color || ''} onChange={(color, isSliding) => set({ color }, isSliding && 'color')} />}
        {item && (['part', 'start', 'done'].includes(item.kind) || isNode(item)) && [true, false].filter((isBefore) => item.kind !== (isBefore ? 'start' : 'done') && !(isBefore && item.kind === 'merge') && !(isBefore && item.kind === 'part' && !items.some((i) => i.to === item.id))).map((isBefore) => <Connected key={isBefore} {...{ item, items, flow, outer, numbers, isBefore, onGo }} onRemove={onRemoveWire} onCombine={isBefore && !['combine', 'split', 'gather', 'spread', 'part', 'done'].includes(item.kind) ? onCombine : undefined} />)}
        {item && (item.kind === 'part' || item.kind === 'remark' || (isNode(item) && !isEnd(item))) && <Talk key={`talk ${item.id}`} node={item} onChange={(patch) => onComment(item.id, patch)} />}
        {!isMarking && !box && chosen.some((i) => !isEnd(i)) && (
          <div className="concept-acts">
            {chosen.some((i) => !['wire', 'part', 'mark', 'remark'].includes(i.kind)) && <><button className="button" onClick={() => onAct('front')}><Icon name="front" />To front</button><button className="button" onClick={() => onAct('back')}><Icon name="back" />To back</button></>}
            {images.length === 2 && <button className="button" onClick={() => onCompareNodes(images)}><Icon name="compare" />Compare</button>}
            {chosen.some((i) => !['wire', 'remark'].includes(i.kind)) && <button className="button" onClick={() => onAct('copy')}><Icon name="copy" />Duplicate</button>}
            {chosen.some((i) => isNode(i) && !isEnd(i)) && <button className="button" onClick={onSaveTemplate}><Icon name="template" />Save as template</button>}
            <button className="button is-quiet" onClick={() => onAct('trash')}><Icon name="trash" />Delete</button>
          </div>
        )}
      </div>
    </aside>
  );
}
