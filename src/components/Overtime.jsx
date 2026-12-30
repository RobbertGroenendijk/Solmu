import { useState } from 'react';
import { MOST_OVERTIME, readOvertime } from '../lib/schedule.js';

const USUAL = 8;

/** Whether to plan with overtime, and how many hours a week. What can't be read is left alone until it can. */
export default function Overtime({ overtime, onChange }) {
  const { isOn, hours } = overtime || { isOn: false, hours: USUAL };
  const [text, setText] = useState(null); // Only while typing.
  const type = (value) => {
    setText(value);
    const read = value.trim() && readOvertime({ isOn: true, hours: value.trim().replace(',', '.') });
    if (read) onChange(read);
  };
  return (
    <div className="overtime">
      <button className="switch" role="switch" aria-checked={isOn} onClick={() => onChange({ isOn: !isOn, hours })}>Overtime<i /></button>
      {isOn && (
        <label>
          <input inputMode="decimal" value={text ?? hours} aria-label="Hours of overtime a week" title={`From 0 to ${MOST_OVERTIME}`} autoComplete="off"
            onChange={(e) => type(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => setText(null)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); }} />
          hours a week
        </label>
      )}
    </div>
  );
}
