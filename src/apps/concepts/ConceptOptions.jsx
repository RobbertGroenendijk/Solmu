import { Icon } from '../../components/Icons.jsx';
import { SHAPES, WIDTHS } from './items.js';

/** While you draw on a picture for an item: how the next stroke looks. */
export default function ConceptOptions({ pen, onPen, onStop }) {
  return (
    <div className="concept-options" role="toolbar" aria-label="Draw on the picture">
      <div className="option-steps" role="group" aria-label="Shape">
        {SHAPES.map(([id, name]) => <button key={id} title={name} aria-label={name} aria-pressed={pen.shape === id} onClick={() => onPen({ shape: id })}><Icon name={{ free: 'lasso', ellipse: 'ellipse', rect: 'rect', line: 'pen', arrow: 'arrow', text: 'text' }[id]} /></button>)}
      </div>
      <div className="option-steps" role="group" aria-label="Line width">
        {WIDTHS.map(([name, width], i) => <button key={name} title={name} aria-label={`Line width: ${name}`} aria-pressed={pen.width === width} onClick={() => onPen({ width })}><i style={{ '--dot': `${[5, 9, 15][i]}px` }} /></button>)}
      </div>
      <button className="option-word" title="Stop drawing (Escape)" onClick={onStop}>Done</button>
    </div>
  );
}
