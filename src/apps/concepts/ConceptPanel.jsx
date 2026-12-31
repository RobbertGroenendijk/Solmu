import { Choice, ColorField, Slider } from '../../components/Fields.jsx';
import { Icon } from '../../components/Icons.jsx';
import Typed from '../../components/Typed.jsx';
import { partsOf, titleOf } from './cards.js';
import { COLORS, SHAPES, lettersOn } from './items.js';
import { lookOf } from './wires.js';

const NAMES = { image: 'Image node', part: 'Part', stroke: 'Line', text: 'Text node', wire: 'Wire' };
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const Badge = ({ n, color }) => <i className="number-badge" style={{ background: color, color: lettersOn(color) }}>{n}</i>;

/** What a node or part is wired to. */
function Connected({ item, items, numbers, onGo, onRemove }) {
  const known = new Map(items.map((i) => [i.id, i]));
  // Of a picture, also what its parts go to.
  const isOwn = (id) => id === item.id || known.get(id)?.on === item.id;
  const wires = items.filter((i) => i.kind === 'wire' && (isOwn(i.from) || isOwn(i.to)));
  /** A text without a title goes by its first line, and a part by its picture as well. */
  const labelOf = (o) => (o.kind === 'text' && !o.name && o.text.trim().split('\n')[0]) || titleOf(o);
  return (
    <div className="field"><span>Connected to</span>
      {wires.length === 0 ? <p className="hint">Nothing yet. Pull a wire from {item.kind === 'part' ? 'the pin behind this part in the list' : 'one of the pins of this node'}.</p> : (
        <ul className="box-nodes">
          {wires.map((w) => {
            const other = known.get(isOwn(w.from) ? w.to : w.from);
            return other && (
              <li key={w.id}>
                <button onClick={() => onGo(other.id)}>{other.kind === 'part' && <Badge n={numbers.get(other.id)} color={other.color} />}{labelOf(other)}</button>
                <button className="icon-button" title="Remove the wire" aria-label={`Remove the wire to ${labelOf(other)}`} onClick={() => onRemove(w.id)}><Icon name="close" /></button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const Title = ({ item, set, placeholder }) => <label className="field"><span>Title</span><Typed key={item.id} id="concept-name" value={item.name || ''} placeholder={placeholder} onType={(name) => set({ name }, 'name')} /></label>;
const About = ({ item, set }) => <label className="field"><span>Description</span><Typed key={item.id} as="textarea" rows="3" value={item.about || ''} onType={(about) => set({ about }, 'about')} /></label>;

function ImageFields({ item, parts, set, focused, onFocus, onStartMark, onSize }) {
  return (
    <>
      <Title item={item} set={set} placeholder="Image" />
      <About item={item} set={set} />
      <div className="field"><span>Parts</span>
        {parts.length > 0 && <ul className="box-nodes">{parts.map((p, i) => <li key={p.id}><button aria-pressed={focused === p.id} onClick={() => onFocus(p.id)}><Badge n={i + 1} color={p.color} />{titleOf(p)}</button></li>)}</ul>}
        <button className="button" onClick={() => onStartMark(item.id)}><Icon name="lasso" />Mark a part</button>
      </div>
      <Slider id={item.id} name="Width of the picture" unit=" px" min={120} max={1200} value={Math.round(item.w)} onChange={(w) => onSize(item.id, w)} />
    </>
  );
}

function PartFields({ item, set, isFocused, onFocus, onShape }) {
  return (
    <>
      <Title item={item} set={set} placeholder="What this part is" />
      <About item={item} set={set} />
      <button className="button show-connected" aria-pressed={isFocused} onClick={() => onFocus(item.id)}>{isFocused ? 'Show everything again' : 'Show what it is connected to'}</button>
      <Choice name="Shape" options={SHAPES.map(([id, name]) => [id, name, id === 'free' && Boolean(item.shape)])} value={item.shape || 'free'} onChange={onShape} />
      <ColorField id={item.id} colors={COLORS} value={item.color} onChange={(color, isSliding) => set({ color }, isSliding && 'color')} />
      <Slider id={item.id} name="Line width" unit=" px" min={1} max={30} value={item.width} onChange={(width) => set({ width }, 'width')} />
      <Slider id={item.id} name="Fill" unit="%" min={0} max={100} value={item.fill || 0} onChange={(fill) => set({ fill }, 'fill')} />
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

function WireFields({ item, items, set }) {
  const { color, width } = lookOf(item, new Map(items.map((i) => [i.id, i])));
  return (
    <>
      <ColorField id={item.id} colors={COLORS} value={color} onChange={(c, isSliding) => set({ color: c }, isSliding && 'color')} />
      <Slider id={item.id} name="Line width" unit=" px" min={1} max={20} value={width} onChange={(w) => set({ width: w }, 'width')} />
      <button className="button" disabled={!item.color && !item.width} onClick={() => set({ color: undefined, width: undefined })}>As usual</button>
    </>
  );
}

/** The panel at the side: what is selected, or how to mark a part while you do that. */
export default function ConceptPanel({ items, chosen, isMarking, pen, onPen, focused, onFocus, onStartMark, set, onShape, onSize, onGo, onRemoveWire, onAct, onClose }) {
  const { parts, numbers } = partsOf(items);
  const item = !isMarking && chosen.length === 1 ? chosen[0] : null;
  const title = isMarking ? 'Mark a part' : item ? `${NAMES[item.kind]}${item.kind === 'part' ? ` ${numbers.get(item.id)}` : ''}` : chosen.length ? `${chosen.length} selected` : 'Overview';
  const total = (kind) => items.filter((i) => i.kind === kind).length;
  const colored = chosen.filter((i) => i.points || i.kind === 'wire');
  return (
    <aside className="parameters" aria-label="Parameters">
      <div className="pane-head"><h2>{title}</h2><button className="icon-button" title="Close (P)" aria-label="Close parameters" onClick={onClose}><Icon name="close" /></button></div>
      <div className="pane-body">
        {isMarking && (
          <>
            <p className="hint">{pen.shape === 'free' ? 'Draw around something on a picture. The line closes by itself.' : 'Drag over something on a picture. Hold Shift for a square or circle.'}</p>
            <Choice name="Shape" options={SHAPES} value={pen.shape} onChange={(shape) => onPen({ shape })} />
            <ColorField colors={COLORS} value={pen.color} onChange={(color) => onPen({ color })} />
            <Slider name="Line width" unit=" px" min={1} max={30} value={pen.width} onChange={(width) => onPen({ width })} />
          </>
        )}
        {!isMarking && !chosen.length && (
          <>
            <p>{[count(total('image'), 'image'), count(total('part'), 'marked part'), count(items.filter((i) => i.kind === 'text').length, 'text'), count(total('wire'), 'wire')].join(', ')}.</p>
            <p className="hint">Click a node, a part or a wire to change it. Pull wires from the pins to show how things relate.</p>
          </>
        )}
        {item?.kind === 'image' && <ImageFields item={item} parts={parts.get(item.id) || []} {...{ set, focused, onFocus, onStartMark, onSize }} />}
        {item?.kind === 'part' && <PartFields item={item} isFocused={focused === item.id} {...{ set, onFocus, onShape }} />}
        {item?.kind === 'text' && <TextFields {...{ item, set }} />}
        {item?.kind === 'wire' && <WireFields {...{ item, items, set }} />}
        {!isMarking && (item?.kind === 'stroke' || (!item && colored.length > 0)) && <ColorField colors={COLORS} value={colored[0].color || ''} onChange={(color, isSliding) => set({ color }, isSliding && 'color')} />}
        {item && ['image', 'part', 'text'].includes(item.kind) && !(item.kind === 'text' && item.on) && <Connected item={item} items={items} numbers={numbers} onGo={onGo} onRemove={onRemoveWire} />}
        {!isMarking && chosen.length > 0 && (
          <div className="concept-acts">
            {chosen.some((i) => !['wire', 'part'].includes(i.kind)) && <><button className="button" onClick={() => onAct('front')}><Icon name="front" />To front</button><button className="button" onClick={() => onAct('back')}><Icon name="back" />To back</button></>}
            {chosen.some((i) => i.kind !== 'wire') && <button className="button" onClick={() => onAct('copy')}><Icon name="copy" />Duplicate</button>}
            <button className="button is-quiet" onClick={() => onAct('trash')}><Icon name="trash" />Delete</button>
          </div>
        )}
      </div>
    </aside>
  );
}
