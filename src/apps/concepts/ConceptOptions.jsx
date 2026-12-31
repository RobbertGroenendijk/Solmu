import { Icon } from '../../components/Icons.jsx';
import { COLORS, SHAPES, WIDTHS } from './items.js';

export const ShapeButtons = ({ value, onPick }) => (
  <div className="option-steps" role="group" aria-label="Shape">
    {SHAPES.map(([id, name]) => <button key={id} title={name} aria-label={name} aria-pressed={value === id} onClick={() => onPick(id)}><Icon name={{ free: 'lasso', ellipse: 'ellipse', rect: 'rect', line: 'pen' }[id]} /></button>)}
  </div>
);

/** While you mark parts of a picture: how the next one looks. Without a colour it gets a new one, and for an item that is
 * there already it has that of the item. */
export default function ConceptOptions({ pen, forItem, onPen, onStop }) {
  return (
    <div className="concept-options" role="toolbar" aria-label="Mark a part">
      <ShapeButtons value={pen.shape} onPick={(shape) => onPen({ shape })} />
      {!forItem && <div className="option-colors" role="group" aria-label="Colour">
        {COLORS.map(([name, color]) => <button key={color} style={{ '--color': color }} title={name} aria-label={name} aria-pressed={pen.color === color} onClick={() => onPen({ color: pen.color === color ? null : color })} />)}
      </div>}
      <div className="option-steps" role="group" aria-label="Line width">
        {WIDTHS.map(([name, width], i) => <button key={name} title={name} aria-label={`Line width: ${name}`} aria-pressed={pen.width === width} onClick={() => onPen({ width })}><i style={{ '--dot': `${[5, 9, 15][i]}px` }} /></button>)}
      </div>
      <button className="option-word" title="Stop marking (Escape)" onClick={onStop}>{forItem ? 'Done' : 'Cancel'}</button>
    </div>
  );
}
