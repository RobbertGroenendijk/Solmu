import { ALIGNS, BOX_COLORS, RANGE, nodesIn, putIn, updateBox } from '../lib/boxes.js';
import Typed from './Typed.jsx';
import { labelOf } from '../lib/graph.js';
import { Icon } from './Icons.jsx';

function Slider({ name, unit, field, box, set }) {
  const [min, max] = RANGE[field];
  return (
    <label className="field"><span className="slider-name">{name}<b>{box[field]}{unit}</b></span>
      <Typed key={box.id} type="range" min={min} max={max} value={box[field]} onType={(v) => set({ [field]: Number(v) }, field)} />
    </label>
  );
}

/** The parameters of a group box or comment box. */
export default function BoxPanel({ graph, box, path, editAt, onRemove, onOpen }) {
  const set = (patch, field) => editAt(path, (x) => updateBox(x, box.id, patch), field && `${path.join('/')}/${box.id}:${field}`);
  const isGroup = box.kind === 'group';
  const inside = nodesIn(graph, box);
  const others = graph.nodes.filter((n) => !inside.includes(n));
  const put = (id, to) => editAt(path, (x) => putIn(x, [id], to));
  return (
    <>
      <label className="field"><span>Title</span>
        <Typed key={box.id} id="box-title" placeholder={isGroup ? 'Group box' : 'Comment box'} value={box.title} onType={(title) => set({ title }, 'title')} />
      </label>
      {isGroup ? (
        <div className="field"><span>Title position</span>
          <div className="segments is-pick" role="group" aria-label="Title position">
            {ALIGNS.map((align) => <button key={align} aria-pressed={box.align === align} onClick={() => set({ align })}>{align[0].toUpperCase() + align.slice(1)}</button>)}
          </div>
        </div>
      ) : (
        <label className="field"><span>Description</span>
          <Typed key={box.id} as="textarea" rows="4" value={box.text} onType={(text) => set({ text }, 'text')} />
        </label>
      )}
      <Slider name="Font size" unit=" px" field="size" box={box} set={set} />
      <div className="field"><span>Colour</span>
        <div className="swatches" role="group" aria-label="Colour">
          {BOX_COLORS.map(([name, color]) => <button key={color} className="swatch" style={{ background: color }} title={name} aria-label={name} aria-pressed={box.color === color} onClick={() => set({ color })} />)}
        </div>
        <label className="own-color"><Typed key={box.id} type="color" value={box.color} onType={(color) => set({ color }, 'color')} />Another colour</label>
      </div>
      <Slider name="Background opacity" unit="%" field="opacity" box={box} set={set} />
      <Slider name="Outline thickness" unit=" px" field="line" box={box} set={set} />
      {isGroup && (
        <div className="field"><span>In this box</span>
          <ul className="box-nodes">
            {inside.map((n) => (
              <li key={n.id}>
                <button onClick={() => onOpen(path, n.id)}>{labelOf(graph, n.id)}</button>
                <button className="icon-button" title="Take out of the box" aria-label={`Take ${labelOf(graph, n.id)} out of the box`} onClick={() => put(n.id, null)}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
          <select aria-label="Put a node in this box" value="" disabled={!others.length} onChange={(e) => put(e.target.value, box.id)}>
            <option value="" disabled>Add a node…</option>
            {others.map((n) => <option key={n.id} value={n.id}>{labelOf(graph, n.id)}</option>)}
          </select>
          <p className="hint">You can also drag a card into the box, or out of it.</p>
        </div>
      )}
      <div className="pane-actions"><button className="button is-quiet" onClick={() => onRemove(box.id)}>Delete {isGroup ? 'group' : 'comment'} box</button></div>
    </>
  );
}
