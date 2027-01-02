// What the nodes with pictures are made of.
import { useEffect, useState } from 'react';
import { Dot } from '../../components/Approval.jsx';
import { FlagMark, Icon } from '../../components/Icons.jsx';
import { flagName } from '../../config.js';
import { departmentOf } from '../../lib/departments.js';
import { titleOf } from './cards.js';
import { isClosed, lettersOn, lineOf, pathOf, sayTime } from './items.js';
import { addressOf } from './store.js';

export const Port = ({ id, side }) => <span className={`port port-${side || 'out'}`} data-port={`${id}|${side || ''}`} title="Pull a wire from here" />;

export function Picture({ item }) {
  const [address, setAddress] = useState(undefined);
  useEffect(() => { let isGone = false; addressOf(item.src).then((a) => { if (!isGone) setAddress(a); }); return () => { isGone = true; }; }, [item.src]);
  if (address === null) return <div className="concept-missing">This picture is not in this browser</div>;
  return <img src={address} alt={titleOf(item)} draggable={false} />;
}
const Words = ({ item, color }) => (
  <text className="words" fill={color} fontSize={item.size} strokeWidth={item.size * 0.2}>
    {item.text.split('\n').map((line, k) => <tspan key={k} x={item.points[0]} y={item.points[1] + (k + 0.5) * item.size * 1.2} dominantBaseline="central">{line || ' '}</tspan>)}
  </text>
);
/** How many comments something has. */
export const Said = ({ n }) => <span className="talk-count" title={`${n} ${n === 1 ? 'comment' : 'comments'}`}><Icon name="comment" />{n}</span>;
/** A comment at a spot of a picture. */
export const Remark = ({ item, x, y, isChosen, isDim }) => (
  <b className={`remark${isChosen ? ' is-chosen' : ''}${isDim ? ' is-dim' : ''}${item.isResolved ? ' is-resolved' : ''}`} data-item={item.id} data-draw={item.isResolved ? undefined : 'badge'} style={{ left: x, top: y }} title={item.comments ? `${item.comments[0].by?.name || 'Someone'}: ${item.comments[0].text}` : 'Comment'}>{item.isResolved ? <Icon name="check" /> : item.comments?.length || '…'}</b>
);
/** A stroke, with the colour and fill of the item it belongs to. In another colour behind it is what you can press. */
export const Mark = ({ item, part = item, isDim }) => (
  <g className={isDim ? 'is-dim' : ''}>
    <path className={`stroke-hit${item.shape === 'text' ? ' is-words' : ''}`} data-item={item.id} d={pathOf(item)} strokeWidth={item.width + 12} />
    {item.shape === 'text' ? <Words item={item} color={part.color} /> : <path d={pathOf(item)} stroke={part.color} strokeWidth={item.width} style={part.fill && isClosed(item) ? { fill: part.color, fillOpacity: part.fill / 100 } : undefined} />}
  </g>
);
/** What is being drawn now: { points, isLoop } or { shape }. */
export const Live = ({ live, pen }) => (
  <>
    <path d={live.shape ? pathOf(live.shape) : pen.shape === 'arrow' ? pathOf({ shape: 'arrow', points: live.points, width: pen.width }) : lineOf(live.points)} stroke={pen.color} strokeWidth={pen.width} />
    {live.points?.length > 4 && isClosed(pen) && <path className="loop-end" d={`M${live.points.slice(-2)}L${live.points.slice(0, 2)}`} stroke={pen.color} strokeWidth={pen.width / 2} strokeDasharray={`${pen.width * 1.5} ${pen.width * 2}`} />}
  </>
);

export const FlagButton = ({ item, flag, onFlag }) => (
  <button type="button" className={`flag flag-${flag}`} data-draw="flag" aria-haspopup="menu" title={`${flagName(flag)}. Click to change.`} aria-label={`${titleOf(item)}: ${flagName(flag)}. Change.`}
    onClick={(e) => onFlag(item.id, e.currentTarget.getBoundingClientRect())}><FlagMark status={flag} /></button>
);

/** A row of the list in an image node: an item, with an output of its own. On a node that shows the
 * pictures of others it isWithin, and pin is the one it has there, if any. The pen draws on the picture for it, when there is one. In
 * the list of a video there is onTime instead, which goes to its moment, or links it to the one that shows. isNow is for the one that is playing. */
export const Row = ({ part, n, flag, dot, department, isFocused, isSelected, isDim, pin, isWithin, isNow, onFlag, onDraw, onTime }) => (
  <li className={`task concept-row${flag === 'cut' ? ' is-cut' : ''}${isSelected ? ' is-selected' : ''}${isDim ? ' is-dim' : ''}${isNow ? ' is-now' : ''}`} data-row={part.id} data-within={isWithin || undefined}>
    <div className="task-row">
      <button type="button" className="task-name" data-number={part.id} aria-pressed={isFocused} title="Show this item and what it is connected to">
        <b className="number-badge" data-draw="badge" style={{ background: part.color, color: lettersOn(part.color) }}>{n}</b>
        <span><span data-draw="text" className={part.name ? '' : 'is-unnamed'}>{titleOf(part)}</span>{part.about && <small data-draw="text">{part.about}</small>}{part.comments && <Said n={part.comments.length} />}</span>
        {dot && <Dot isApproved={dot === 'approved'} />}
        {department && <i className="department-dot" style={{ background: departmentOf(department).color }} title={departmentOf(department).name} />}
      </button>
      {onDraw && <button type="button" className="row-pen" title="Draw on the picture for this item" aria-label={`Draw on the picture for ${titleOf(part)}`} onClick={() => onDraw(part.id)}><Icon name="pen" /></button>}
      {onTime && (part.time === undefined ? <button type="button" className="row-pen" title="Link this item to the moment that the video is at" aria-label={`Link ${titleOf(part)} to this moment`} onClick={() => onTime(part)}><Icon name="clock" /></button>
        : <button type="button" className="row-time" data-draw="text" title="Go to this moment" aria-label={`Go to ${sayTime(part.time)}`} onClick={() => onTime(part)}>{sayTime(part.time)}</button>)}
      <FlagButton item={part} flag={flag} onFlag={onFlag} />
      {isWithin ? pin && <Port id={pin} /> : <Port id={part.id} />}
    </div>
  </li>
);

/** The number of a picture in a collage. Pressing it adds an item for that picture. */
export const PictureNumber = ({ on, n, name }) => <button type="button" className="picture-number" data-list={on} data-draw="badge" title={`Add an item for image ${n}${name ? `, ${name}` : ''}`} aria-label={`Add an item for image ${n}`}>{n}</button>;
/** Above the items of one picture in a list. It has a pin there when pin is given. */
export const PictureHead = ({ image, n, name, flag, pin, isSelected, isDim, onFlag }) => (
  <li className={`picture-head${isSelected ? ' is-selected' : ''}${isDim ? ' is-dim' : ''}`} data-row={image.id} data-within>
    <button type="button" className="picture-name" title="Show the parameters of this image"><b data-draw="badge">{n}</b><span data-draw="text">{name || `Image ${n}`}</span></button>
    <button type="button" className="row-pen" data-list={image.id} title="Add an item for this image" aria-label={`Add an item for image ${n}`}><Icon name="plus" /></button>
    <FlagButton item={image} flag={flag} onFlag={onFlag} />
    {pin && <Port id={pin} />}
  </li>
);
