import { BOX_COLORS, nodesIn, putIn, updateBox } from '../lib/boxes.js';
import { labelOf } from '../lib/graph.js';
import { Icon } from './Icons.jsx';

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
        <input id="box-title" placeholder={isGroup ? 'Group box' : 'Comment box'} value={box.title} onChange={(e) => set({ title: e.target.value }, 'title')} />
      </label>
      <label className="field"><span>Description</span>
        <textarea rows="4" value={box.text} onChange={(e) => set({ text: e.target.value }, 'text')} />
      </label>
      <div className="field"><span>Look</span>
        <div className="segments is-two" role="group" aria-label="Look">
          <button aria-pressed={box.isFilled} onClick={() => set({ isFilled: true })}>Filled</button>
          <button aria-pressed={!box.isFilled} onClick={() => set({ isFilled: false })}>Outline</button>
        </div>
      </div>
      <div className="field"><span>Colour</span>
        <div className="swatches" role="group" aria-label="Colour">
          {BOX_COLORS.map(([name, color]) => <button key={color} className="swatch" style={{ background: color }} title={name} aria-label={name} aria-pressed={box.color === color} onClick={() => set({ color })} />)}
        </div>
        <label className="own-color"><input type="color" value={box.color} onChange={(e) => set({ color: e.target.value }, 'color')} />Another colour</label>
      </div>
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
