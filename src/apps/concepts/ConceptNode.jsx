import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FlagMark } from '../../components/Icons.jsx';
import { flagName } from '../../config.js';
import { cornerOf, isEnd, titleOf, widthOf } from './cards.js';
import { lettersOn, lineOf, loopOf, pathOf } from './items.js';
import { addressOf } from './store.js';
import { SIDES } from './wires.js';

const Port = ({ id, side }) => <span className={`port port-${side || 'out'}`} data-port={`${id}|${side || ''}`} title="Pull a wire from here" />;

function Picture({ item }) {
  const [address, setAddress] = useState(undefined);
  useEffect(() => { let isGone = false; addressOf(item.src).then((a) => { if (!isGone) setAddress(a); }); return () => { isGone = true; }; }, [item.src]);
  if (address === null) return <div className="concept-missing">This picture is not in this browser</div>;
  return <img src={address} alt={titleOf(item)} draggable={false} />;
}

/** A line or marked part. In another colour behind it is what you can press. */
export const Mark = ({ item, isDim }) => (
  <g className={isDim ? 'is-dim' : ''}>
    <path className="stroke-hit" data-item={item.id} d={pathOf(item)} strokeWidth={item.width + 12} />
    <path d={pathOf(item)} stroke={item.color} strokeWidth={item.width} style={item.fill ? { fill: item.color, fillOpacity: item.fill / 100 } : undefined} />
  </g>
);
/** What is being drawn now: { points, isLoop } or { shape }. */
const Live = ({ live, pen }) => (
  <>
    <path d={live.shape ? pathOf(live.shape) : lineOf(live.points)} stroke={pen.color} strokeWidth={pen.width} />
    {live.points?.length > 4 && <path className="loop-end" d={`M${live.points.slice(-2)}L${live.points.slice(0, 2)}`} stroke={pen.color} strokeWidth={pen.width / 2} strokeDasharray={`${pen.width * 1.5} ${pen.width * 2}`} />}
  </>
);

/** The text of a node while you type it. It is done when you click somewhere else, or press Escape. */
function TextField({ item, onDone }) {
  const [text, setText] = useState(item.text);
  const ref = useRef(null);
  useLayoutEffect(() => { ref.current.style.height = 'auto'; ref.current.style.height = `${ref.current.scrollHeight}px`; }, [text, item.w, item.size]);
  useEffect(() => { ref.current.focus({ preventScroll: true }); ref.current.setSelectionRange(text.length, text.length); }, []);
  return (
    <textarea ref={ref} className="concept-text" aria-label="Text" placeholder="Type something" rows="1" style={{ fontSize: item.size, color: item.color }} value={text} onChange={(e) => setText(e.target.value)}
      onBlur={() => onDone(item.id, text)} onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) e.target.blur(); }} />
  );
}

const FlagButton = ({ item, flag, onFlag }) => (
  <button type="button" className={`flag flag-${flag}`} data-draw="flag" aria-haspopup="menu" title={`${flagName(flag)}. Click to change.`} aria-label={`${titleOf(item)}: ${flagName(flag)}. Change.`}
    onClick={(e) => onFlag(item.id, e.currentTarget.getBoundingClientRect())}><FlagMark status={flag} /></button>
);

/** A row of the list in an image node: a marked part, with an output of its own. */
const Row = ({ part, n, flag, isFocused, isSelected, isDim, onFlag }) => (
  <li className={`task concept-row${flag === 'cut' ? ' is-cut' : ''}${isSelected ? ' is-selected' : ''}${isDim ? ' is-dim' : ''}`} data-row={part.id}>
    <div className="task-row">
      <button type="button" className="task-name" data-number={part.id} aria-pressed={isFocused} title="Show this part and what it is connected to">
        <b className="number-badge" data-draw="badge" style={{ background: part.color, color: lettersOn(part.color) }}>{n}</b>
        <span><span data-draw="text" className={part.name ? '' : 'is-unnamed'}>{titleOf(part)}</span>{part.about && <small data-draw="text">{part.about}</small>}</span>
      </button>
      <FlagButton item={part} flag={flag} onFlag={onFlag} />
      <Port id={part.id} />
    </div>
  </li>
);

/** A bit darker, for the title of a node with a colour. */
const darker = (color) => `#${[1, 3, 5].map((k) => Math.round(parseInt(color.slice(k, k + 2), 16) * 0.82).toString(16).padStart(2, '0')).join('')}`;
const isSame = (a, b) => Object.keys(b).every((k) => a[k] === b[k] || (Array.isArray(b[k]) && a[k]?.length === b[k].length && b[k].every((v, i) => v === a[k][i])));

/**
 * An image node or text node. marks is everything on the picture, and parts those of it that are in the list. chosen is the part or
 * line that is selected, and focused the part that is lit. live is what is drawn on it now, with pen. flag is how it stands and partFlags how its parts do, reason why it
 * is blocked, and waiting the names of what it needs first.
 */
export default memo(function ConceptNode({ item, marks, parts, isSelected, isDim, isTarget, isRefused, chosen, focused, canResize, live, pen, isTyping, flag, partFlags, reason, waiting, onFlag, onTyped, onMeasure }) {
  const ref = useRef(null);
  // The wires need to know where everything ended up.
  useLayoutEffect(() => {
    const el = ref.current;
    const look = () => {
      const middle = (of) => { let y = of.offsetHeight / 2; for (let e = of; e && e !== el; e = e.offsetParent) y += e.offsetTop; return y; };
      onMeasure(item.id, { w: el.offsetWidth, h: el.offsetHeight, head: middle(el.querySelector('.node-head')), rows: Object.fromEntries([...el.querySelectorAll('[data-row]')].map((r) => [r.dataset.row, middle(r)])) });
    };
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  });
  const isImage = item.kind === 'image';
  const isText = item.kind === 'text';
  const { x, y } = cornerOf(item);
  const lit = focused && marks.find((m) => m.id === focused);
  const filled = isText && item.fill;
  const onColor = filled ? { color: lettersOn(filled) } : undefined;
  return (
    <article ref={ref} className={`node concept-node${isEnd(item) ? ` node-${item.kind}` : ''}${flag === 'cut' ? ' is-cut' : ''}${isSelected ? ' is-selected' : ''}${isDim ? ' is-dim' : ''}${isTarget ? ' is-target' : ''}${isRefused ? ' is-refused' : ''}`} data-item={item.id} data-node data-draw="card"
      style={{ left: x, top: y, width: widthOf(item), background: filled || undefined }}>
      <header className="node-head" data-title data-draw="box" style={filled ? { background: darker(filled), color: lettersOn(filled) } : undefined}>
        <div className="node-title"><strong data-draw="text" className={item.name || isEnd(item) ? '' : 'is-unnamed'}>{titleOf(item)}</strong></div>
        {(isImage || isText) && <FlagButton item={item} flag={flag} onFlag={onFlag} />}
        {item.kind === 'done' && <span className={`flag flag-${flag}`} data-draw="flag" role="img" title={flagName(flag)} aria-label={flagName(flag)}><FlagMark status={flag} /></span>}
      </header>
      {SIDES.map((side) => <Port key={side} id={item.id} side={side} />)}
      {isImage && item.about && <p className="node-text" data-draw="text" data-title>{item.about}</p>}
      {reason && <p className="node-text stopped" data-draw="text" style={onColor}>Blocked: {reason}</p>}
      {waiting && <p className="node-text waiting" data-draw="text" style={onColor}>Needs {waiting}</p>}
      {isImage && (
        <div className="concept-body">
          <div className="concept-picture" data-picture={item.id} data-draw="picture" style={{ width: item.w, height: item.h }}>
            <Picture item={item} />
            <svg className="concept-marks" viewBox={`${item.x} ${item.y} ${item.w} ${item.h}`} aria-hidden="true">
              {marks.map((m) => m.points && m !== lit && <Mark key={m.id} item={m} isDim={Boolean(lit)} />)}
              {lit && <path className="shade" fillRule="evenodd" d={`M${item.x} ${item.y}h${item.w}v${item.h}h${-item.w}Z${lit.shape === 'rect' ? pathOf(lit) : loopOf(lit.points)}`} />}
              {lit && <Mark item={lit} />}
              {live && <Live live={live} pen={pen} />}
            </svg>
            {marks.map((m) => m.kind === 'text' && <div key={m.id} className={`concept-text on-picture${chosen === m.id ? ' is-chosen' : ''}`} data-item={m.id} style={{ left: m.x - item.x, top: m.y - item.y, width: m.w, fontSize: m.size, color: m.color, background: m.fill || undefined }}>{m.text}</div>)}
            {parts.map((p, i) => <b key={p.id} className={`part-number${lit && p !== lit ? ' is-dim' : ''}`} data-draw="badge" style={{ left: p.x - item.x, top: p.y - item.y, background: p.color, color: lettersOn(p.color) }}>{i + 1}</b>)}
            {marks.map((m) => m.points && m.id === chosen && (
              <div key={m.id} className="concept-chosen" style={{ left: m.x - item.x, top: m.y - item.y, width: m.w, height: m.h }}>{m.kind === 'part' && canResize && <i data-handle={m.id} />}</div>
            ))}
            {isSelected && canResize && <i className="concept-corner" data-handle={item.id} title="Resize" />}
          </div>
          <div className="concept-side">
            {parts.length > 0 && <ol className="concept-list">{parts.map((p, i) => <Row key={p.id} part={p} n={i + 1} flag={partFlags[i]} onFlag={onFlag} isFocused={focused === p.id} isSelected={chosen === p.id} isDim={Boolean(lit) && p !== lit} />)}</ol>}
            <button type="button" className="add-task" data-add={item.id}>Mark a part</button>
          </div>
        </div>
      )}
      {isText && (isTyping ? <TextField item={item} onDone={onTyped} />
        : <div className={`concept-text${item.text ? '' : ' is-unnamed'}`} data-draw="text" style={{ fontSize: item.size, color: item.color }}>{item.text || 'Double-click to type'}{item.text.endsWith('\n') && ' '}</div>)}
      {isText && isSelected && canResize && <i className="concept-corner is-wide" data-handle={item.id} title="Make it wider" />}
    </article>
  );
}, isSame);
