import { WIDTHS, arrowSize, drawArrow, drawWire } from '../lib/wires.js';

// A done task and one in progress, that both lead to a third.
const TO = { x: 248, y: 60 };
const FROM = [{ x: 92, y: 24, flag: 'done' }, { x: 92, y: 96, flag: 'progress' }];

/** What wires look like with the settings as they are. */
export default function WirePreview({ settings }) {
  const width = WIDTHS[settings['wire-width']];
  const byStatus = settings['wire-color'] === 'status';
  return (
    <svg className="wires wire-preview" viewBox="0 0 340 120" style={{ '--wire': `${width}px` }} aria-hidden="true">
      {[{ x: 12, y: 6, flag: 'done' }, { x: 12, y: 78, flag: 'progress' }, { x: 248, y: 42, flag: 'todo' }].map((c) => <g key={`${c.x} ${c.y}`}><rect x={c.x} y={c.y} width="80" height="36" rx="8" /><rect className={`wire-${c.flag}`} x={c.x + 58} y={c.y} width="22" height="36" rx="4" /></g>)}
      {FROM.map((from) => (
        <g key={from.y} className={`wire${byStatus ? ` wire-${from.flag}` : from.flag === 'done' ? ' is-met' : ''}`}>
          <path className="wire-line" d={drawWire(from, TO, settings.wires)} />
          {settings.arrows !== 'off' && <path className="wire-arrow" d={drawArrow(from, TO, settings.wires, settings.arrows, arrowSize(width))} />}
        </g>
      ))}
      {[...FROM, TO].map((p) => <circle key={`${p.x} ${p.y}`} cx={p.x} cy={p.y} r="8" />)}
    </svg>
  );
}
