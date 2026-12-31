import { Choice, ColorField, Slider } from '../../components/Fields.jsx';
import { Icon } from '../../components/Icons.jsx';
import Typed from '../../components/Typed.jsx';
import { COLORS, SHAPES } from './items.js';

const SIDES = [['auto', 'Automatic'], ['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom']];
const NAMES = { image: 'Picture', part: 'Highlight', stroke: 'Line', text: 'Text', wire: 'Wire' };
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** What something is called in a list. */
const labelOf = (item) => (item.kind === 'text' ? item.text.trim().split('\n')[0] : item.name) || NAMES[item.kind];

/** What a highlight, picture or text is wired to. */
function Connected({ item, items, onGo, onRemove }) {
  const wires = items.filter((i) => i.kind === 'wire' && (i.from === item.id || i.to === item.id));
  return (
    <div className="field"><span>Connected to</span>
      {wires.length === 0 ? <p className="hint">{item.kind === 'part' ? 'Nothing yet. Pull a wire from the dot on the edge of the picture.' : 'Nothing yet. Pull a wire to this from a highlight on another picture.'}</p> : (
        <ul className="box-nodes">
          {wires.map((w) => {
            const other = items.find((i) => i.id === (w.from === item.id ? w.to : w.from));
            return other && (
              <li key={w.id}>
                <button onClick={() => onGo(other.id)}>{labelOf(other)}</button>
                <button className="icon-button" title="Remove the wire" aria-label={`Remove the wire to ${labelOf(other)}`} onClick={() => onRemove(w.id)}><Icon name="close" /></button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PartFields({ item, pin, set, onShape, onPin }) {
  return (
    <>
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
export default function ConceptPanel({ tool, items, chosen, pins, wires, pen, letters, onPen, onLetters, set, onLook, onShape, onPin, onSize, onGo, onRemoveWire, onAct, onClose }) {
  const item = chosen.length === 1 ? chosen[0] : null;
  const title = item ? NAMES[item.kind] : chosen.length ? `${chosen.length} selected` : { select: 'Overview', circle: 'Highlight', draw: 'Pen', erase: 'Eraser', text: 'Text' }[tool];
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
            <label className="field"><span>Name</span><Typed key={item.id} value={item.name} placeholder="Picture" onType={(name) => set({ name }, 'name')} /></label>
            <Slider id={item.id} name="Width" unit=" px" min={40} max={2000} value={Math.round(item.w)} onChange={(w) => onSize(item.id, w)} />
          </>
        )}
        {item?.kind === 'part' && <PartFields item={item} pin={pins.get(item.id)} {...{ set, onShape, onPin }} />}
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
        {item && ['image', 'part', 'text'].includes(item.kind) && <Connected item={item} items={items} onGo={onGo} onRemove={onRemoveWire} />}
        {chosen.length > 0 && (
          <div className="concept-acts">
            {chosen.some((i) => i.kind !== 'wire') && <><button className="button" onClick={() => onAct('front')}><Icon name="front" />To front</button><button className="button" onClick={() => onAct('back')}><Icon name="back" />To back</button><button className="button" onClick={() => onAct('copy')}><Icon name="copy" />Duplicate</button></>}
            <button className="button is-quiet" onClick={() => onAct('trash')}><Icon name="trash" />Delete</button>
          </div>
        )}
      </div>
    </aside>
  );
}
