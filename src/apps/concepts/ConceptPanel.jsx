import { Choice, ColorField, Slider } from '../../components/Fields.jsx';
import { Icon } from '../../components/Icons.jsx';
import Typed from '../../components/Typed.jsx';
import { titleOf } from './cards.js';
import { COLORS, SHAPES, lettersOn } from './items.js';

const SIDES = [['auto', 'Automatic'], ['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom']];
const NAMES = { image: 'Picture', part: 'Highlight', stroke: 'Line', text: 'Text', wire: 'Wire' };
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** What something is called in a list. */
const labelOf = (item) => (item.kind === 'text' && !item.name ? item.text.trim().split('\n')[0] : '') || titleOf(item);
const Badge = ({ n, color }) => <i className="number-badge" style={{ background: color, color: lettersOn(color) }}>{n}</i>;

/** What a highlight, picture or text is wired to. */
function Connected({ item, items, numbers, onGo, onRemove }) {
  // Of a picture, also what its highlights go to.
  const own = new Set([item.id, ...items.filter((i) => i.kind === 'part' && i.on === item.id).map((i) => i.id)]);
  const wires = items.filter((i) => i.kind === 'wire' && (own.has(i.from) || own.has(i.to)));
  return (
    <div className="field"><span>Connected to</span>
      {wires.length === 0 ? <p className="hint">{item.kind === 'part' ? 'Nothing yet. Pull a wire from the dot on the edge of the picture.' : 'Nothing yet. Pull a wire to this from a highlight on a picture.'}</p> : (
        <ul className="box-nodes">
          {wires.map((w) => {
            const other = items.find((i) => i.id === (own.has(w.from) ? w.to : w.from));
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

const Name = ({ item, set, placeholder }) => <label className="field"><span>{item.kind === 'part' ? 'Name' : 'Title'}</span><Typed key={item.id} id="concept-name" value={item.name || ''} placeholder={placeholder} onType={(name) => set({ name }, 'name')} /></label>;
/** The highlights of a picture, as in the list on its card. */
function Highlights({ item, items, numbers, focused, onFocus }) {
  const parts = items.filter((i) => i.kind === 'part' && i.on === item.id);
  return (
    <div className="field"><span>Highlights</span>
      {parts.length === 0 ? <p className="hint">None yet. Mark a part of the picture with the highlight tool (C).</p>
        : <ul className="box-nodes">{parts.map((p) => <li key={p.id}><button aria-pressed={focused === p.id} onClick={() => onFocus(p.id)}><Badge n={numbers.get(p.id)} color={p.color} />{titleOf(p)}</button></li>)}</ul>}
    </div>
  );
}

function PartFields({ item, pin, set, isFocused, onFocus, onShape, onPin }) {
  return (
    <>
      <Name item={item} set={set} placeholder="What this part is" />
      <button className="button show-connected" aria-pressed={isFocused} onClick={() => onFocus(item.id)}>{isFocused ? 'Show everything again' : 'Show what it is connected to'}</button>
      <Choice name="Shape" options={SHAPES.map(([id, name]) => [id, name, id === 'free' && Boolean(item.shape)])} value={item.shape || 'free'} onChange={onShape} />
      <ColorField id={item.id} colors={COLORS} value={item.color} onChange={(color, isSliding) => set({ color }, isSliding && 'color')} />
      <Slider id={item.id} name="Line width" unit=" px" min={1} max={60} value={item.width} onChange={(width) => set({ width }, 'width')} />
      <Slider id={item.id} name="Fill" unit="%" min={0} max={100} value={item.fill || 0} onChange={(fill) => set({ fill }, 'fill')} />
      <Choice name="Side of the dot" options={SIDES} columns={3} value={item.pin?.side || 'auto'} onChange={(side) => onPin(side === 'auto' ? null : { side, at: pin && (['left', 'right'].includes(side) === ['left', 'right'].includes(pin.side)) ? pin.at : 0.5 })} />
      {pin && <Slider id={item.id} name="Place along that side" unit="%" min={0} max={100} value={Math.round(pin.at * 100)} onChange={(at) => onPin({ side: pin.side, at: at / 100 }, 'pin')} />}
      <p className="hint">You can also move the dot by dragging the line to it.</p>
    </>
  );
}

function TextFields({ item, set, onLook }) {
  return (
    <>
      {!item.on && <Name item={item} set={set} placeholder="Note" />}
      <label className="field"><span>Text</span><Typed key={item.id} as="textarea" rows="4" value={item.text} onType={(text) => set({ text }, 'text')} /></label>
      <ColorField id={item.id} colors={COLORS} value={item.fill || item.color} onChange={(color, isSliding) => onLook({ color }, isSliding && 'color')} />
      <div className="field"><button className="switch" role="switch" aria-checked={Boolean(item.fill)} onClick={() => onLook({ hasFill: !item.fill })}><span>Colour behind the text</span><i aria-hidden="true" /></button></div>
      <Slider id={item.id} name="Font size" unit=" px" min={8} max={120} value={item.size} onChange={(size) => set({ size }, 'size')} />
    </>
  );
}

function WireFields({ item, wire, set }) {
  return (
    <>
      <ColorField id={item.id} colors={COLORS} value={wire.color} onChange={(color, isSliding) => set({ color }, isSliding && 'color')} />
      <Slider id={item.id} name="Line width" unit=" px" min={1} max={60} value={wire.width} onChange={(width) => set({ width }, 'width')} />
      <button className="button" disabled={!item.color && !item.width} onClick={() => set({ color: undefined, width: undefined })}>Same as the highlight</button>
    </>
  );
}

/** What the next one that you draw or type looks like. */
function ToolFields({ tool, pen, letters, onPen, onLetters }) {
  if (tool === 'erase') return <p className="hint">Drag over lines and highlights to remove them.</p>;
  if (tool === 'text') {
    return (
      <>
        <ColorField colors={COLORS} value={letters.color} onChange={(color) => onLetters({ color })} />
        <div className="field"><button className="switch" role="switch" aria-checked={letters.hasFill} onClick={() => onLetters({ hasFill: !letters.hasFill })}><span>Colour behind the text</span><i aria-hidden="true" /></button></div>
        <Slider name="Font size on screen" unit=" px" min={8} max={120} value={letters.size} onChange={(size) => onLetters({ size })} />
      </>
    );
  }
  return (
    <>
      {tool === 'circle' && <Choice name="Shape" options={SHAPES} value={pen.shape} onChange={(shape) => onPen({ shape })} />}
      <ColorField colors={COLORS} value={pen.color} onChange={(color) => onPen({ color })} />
      <Slider name="Line width on screen" unit=" px" min={1} max={60} value={pen.width} onChange={(width) => onPen({ width })} />
    </>
  );
}

/** The panel at the side: what is selected, or else the tool that you have. */
export default function ConceptPanel({ tool, items, chosen, pins, wires, numbers, focused, onFocus, pen, letters, onPen, onLetters, set, onLook, onShape, onPin, onSize, onGo, onRemoveWire, onAct, onClose }) {
  const item = chosen.length === 1 ? chosen[0] : null;
  const title = item ? `${NAMES[item.kind]}${item.kind === 'part' ? ` ${numbers.get(item.id)}` : ''}` : chosen.length ? `${chosen.length} selected` : { select: 'Overview', circle: 'Highlight', draw: 'Pen', erase: 'Eraser', text: 'Text' }[tool];
  const has = (kind) => chosen.some((i) => i.kind === kind);
  const colored = chosen.find((i) => i.color);
  const total = (kind) => items.filter((i) => i.kind === kind).length;
  return (
    <aside className="parameters" aria-label="Parameters">
      <div className="pane-head"><h2>{title}</h2><button className="icon-button" title="Close (P)" aria-label="Close parameters" onClick={onClose}><Icon name="close" /></button></div>
      <div className="pane-body">
        {!chosen.length && tool !== 'select' && <ToolFields {...{ tool, pen, letters, onPen, onLetters }} />}
        {!chosen.length && tool === 'select' && (
          <>
            <p>{[count(total('image'), 'picture'), count(total('part'), 'highlight'), count(total('text'), 'text'), count(total('wire'), 'wire')].join(', ')}.</p>
            <p className="hint">Click something to change how it looks, or choose a tool.</p>
          </>
        )}
        {item?.kind === 'image' && (
          <>
            <Name item={item} set={set} placeholder="Picture" />
            <Highlights {...{ item, items, numbers, focused, onFocus }} />
            <Slider id={item.id} name="Width" unit=" px" min={40} max={2000} value={Math.round(item.w)} onChange={(w) => onSize(item.id, w)} />
          </>
        )}
        {item?.kind === 'part' && <PartFields item={item} pin={pins.get(item.id)} isFocused={focused === item.id} {...{ set, onShape, onPin, onFocus }} />}
        {item?.kind === 'text' && <TextFields {...{ item, set, onLook }} />}
        {item?.kind === 'stroke' && (
          <>
            <ColorField id={item.id} colors={COLORS} value={item.color} onChange={(color, isSliding) => set({ color }, isSliding && 'color')} />
            <Slider id={item.id} name="Line width" unit=" px" min={1} max={60} value={item.width} onChange={(width) => set({ width }, 'width')} />
          </>
        )}
        {item?.kind === 'wire' && wires.some((w) => w.id === item.id) && <WireFields item={item} wire={wires.find((w) => w.id === item.id)} set={set} />}
        {!item && colored && <ColorField colors={COLORS} value={colored.fill && colored.kind === 'text' ? colored.fill : colored.color} onChange={(color, isSliding) => onLook({ color }, isSliding && 'color')} />}
        {!item && (has('stroke') || has('part')) && <Slider name="Line width" unit=" px" min={1} max={60} value={chosen.find((i) => i.points).width} onChange={(width) => set({ width }, 'width')} />}
        {item && ['image', 'part', 'text'].includes(item.kind) && <Connected item={item} items={items} numbers={numbers} onGo={onGo} onRemove={onRemoveWire} />}
        {chosen.length > 0 && (
          <div className="concept-acts">
            {chosen.some((i) => !['wire', 'part'].includes(i.kind)) && <><button className="button" onClick={() => onAct('front')}><Icon name="front" />To front</button><button className="button" onClick={() => onAct('back')}><Icon name="back" />To back</button></>}
            {chosen.some((i) => i.kind !== 'wire') && <><button className="button" onClick={() => onAct('copy')}><Icon name="copy" />Duplicate</button></>}
            <button className="button is-quiet" onClick={() => onAct('trash')}><Icon name="trash" />Delete</button>
          </div>
        )}
      </div>
    </aside>
  );
}
