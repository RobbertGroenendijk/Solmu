// Fields for the parameters of anything that you can see: a slider with its value, and a colour.
import Typed from './Typed.jsx';

/** `id` says what it belongs to, so that it doesn't show the value of the one before. */
export function Slider({ id, name, unit = '', min, max, value, onChange, disabled }) {
  return (
    <label className="field"><span className="slider-name">{name}<b>{Math.round(value * 10) / 10}{unit}</b></span>
      <Typed key={id} type="range" min={min} max={Math.max(max, Math.ceil(value))} value={value} disabled={disabled} onType={(v) => onChange(Number(v))} />
    </label>
  );
}

/** `colors` are [name, colour]. onChange also gets whether it is being slid, for undo. */
export function ColorField({ id, name = 'Colour', colors, value, onChange }) {
  return (
    <div className="field"><span>{name}</span>
      <div className="swatches" role="group" aria-label={name}>
        {colors.map(([label, color]) => <button key={color} type="button" className="swatch" style={{ background: color }} title={label} aria-label={label} aria-pressed={value === color} onClick={() => onChange(color, false)} />)}
      </div>
      <label className="own-color"><Typed key={id} type="color" value={value} onType={(color) => onChange(color, true)} />Another colour</label>
    </div>
  );
}

/** A few choices next to each other: options are [id, name]. */
export function Choice({ name, options, value, onChange, columns }) {
  return (
    <div className="field"><span>{name}</span>
      <div className="segments is-pick" role="group" aria-label={name} style={columns ? { gridTemplateColumns: `repeat(${columns}, 1fr)` } : undefined}>
        {options.map(([id, label, disabled]) => <button key={id} type="button" disabled={disabled} aria-pressed={value === id} onClick={() => onChange(id)}>{label}</button>)}
      </div>
    </div>
  );
}
