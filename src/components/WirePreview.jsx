import { WIDTHS, arrowSize, drawArrow, drawWire } from '../lib/wires.js';

// From one card to two others, and one that is done.
const FROM = { x: 92, y: 60 };
const TO = [{ x: 248, y: 24, done: true }, { x: 248, y: 96 }];

/** What wires look like with the settings as they are. */
export default function WirePreview({ settings }) {
  const width = WIDTHS[settings['wire-width']];
  return (
    <svg className="wires wire-preview" viewBox="0 0 340 120" style={{ '--wire': `${width}px` }} aria-hidden="true">
      {[{ x: 12, y: 42 }, { x: 248, y: 6 }, { x: 248, y: 78 }].map((c) => <rect key={`${c.x} ${c.y}`} x={c.x} y={c.y} width="80" height="36" rx="4" />)}
      {TO.map((to) => (
        <g key={to.y} className={`wire${to.done ? ' is-met' : ''}`}>
          <path className="wire-line" d={drawWire(FROM, to, settings.wires)} />
          {settings.arrows !== 'off' && <path className="wire-arrow" d={drawArrow(FROM, to, settings.wires, settings.arrows, arrowSize(width))} />}
        </g>
      ))}
      {[FROM, ...TO].map((p) => <circle key={`${p.x} ${p.y}`} cx={p.x} cy={p.y} r="8" />)}
    </svg>
  );
}
