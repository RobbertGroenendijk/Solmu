import { Icon } from '../../components/Icons.jsx';
import { COLORS, SHAPES, SIZES, WIDTHS } from './items.js';

/** Black or white letters, whichever can be read best on a colour. */
export const lettersOn = (fill) => { const [r, g, b] = [1, 3, 5].map((k) => parseInt(fill.slice(k, k + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? COLORS[1][1] : COLORS[0][1]; };

function Steps({ label, options, value, onPick }) {
  return <div className="option-steps" role="group" aria-label={label}>{options.map(([name, size], i) => <button key={name} title={name} aria-label={`${label}: ${name}`} aria-pressed={value === i} onClick={() => onPick(i)}><i style={{ '--dot': `${[5, 9, 15][i]}px` }} /></button>)}</div>;
}

/** What you can choose for the tool you have, or for what is selected. `look` is { color, step, hasFill }. */
export default function ConceptOptions({ tool, kinds, look, shape, hasImage, onLook, onShape, onAct, onMore }) {
  const isLine = tool === 'draw' || tool === 'circle' || kinds.has('stroke') || kinds.has('part');
  const isWire = kinds.size === 1 && kinds.has('wire');
  const isText = tool === 'text' || kinds.has('text');
  const canAct = tool === 'select' && kinds.size > 0;
  if (tool === 'erase') return <div className="concept-options"><p>Drag over lines and highlights to remove them.</p></div>;
  if (tool === 'circle' && !hasImage) return <div className="concept-options"><p>Add a picture first. Then you can highlight a part of it.</p></div>;
  if (!isLine && !isText && !canAct) return null;
  return (
    <div className="concept-options" role="toolbar" aria-label="Options">
      {tool === 'circle' && (
        <div className="option-steps" role="group" aria-label="Shape">
          {SHAPES.map(([id, name]) => <button key={id} title={name} aria-label={name} aria-pressed={shape === id} onClick={() => onShape(id)}><Icon name={{ free: 'lasso', ellipse: 'ellipse', rect: 'rect' }[id]} /></button>)}
        </div>
      )}
      {(isLine || isText) && (
        <div className="option-colors" role="group" aria-label="Colour">
          {COLORS.map(([name, color]) => <button key={color} style={{ '--color': color }} title={name} aria-label={name} aria-pressed={look.color === color} onClick={() => onLook({ color })} />)}
        </div>
      )}
      {(isLine || isText) && <Steps label={isText && !isLine ? 'Size' : 'Thickness'} options={isText && !isLine ? SIZES : WIDTHS} value={look.step} onPick={(step) => onLook({ step })} />}
      {isText && <button className="option-word" aria-pressed={look.hasFill} title="A colour behind the text" onClick={() => onLook({ hasFill: !look.hasFill })}>Fill</button>}
      {canAct && (
        <div className="option-acts">
          {[['front', 'Bring to front', ']'], ['back', 'Send to back', '['], ['copy', 'Duplicate', 'Ctrl+D'], ['trash', 'Delete', 'Delete']].filter(([icon]) => !isWire || icon === 'trash').map(([icon, name, key]) => (
            <button key={icon} className="icon-button" title={`${name} (${key})`} aria-label={name} onClick={() => onAct(icon)}><Icon name={icon} /></button>
          ))}
        </div>
      )}
      <button className="icon-button" title="All parameters (P)" aria-label="All parameters" onClick={onMore}><Icon name="settings" /></button>
    </div>
  );
}
