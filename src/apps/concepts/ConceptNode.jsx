import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApprovalBody, Dot, countOf } from '../../components/Approval.jsx';
import CombinedList from '../../components/Combined.jsx';
import { DepartmentLabel } from '../../components/Department.jsx';
import { FlagMark, Icon } from '../../components/Icons.jsx';
import { MergedList, originOf } from '../../components/Merged.jsx';
import { RequestFacts } from '../../components/Requests.jsx';
import { TaskButton } from '../../components/TaskMenu.jsx';
import { flagName } from '../../config.js';
import { departmentOf } from '../../lib/departments.js';
import { mergedOf, nodeOf, partsOf, sourcesOf, statusOf } from '../../lib/graph.js';
import { cornerOf, hasList, isEnd, isHub, titleOf, widthOf } from './cards.js';
import { arrange } from './collage.js';
import { lettersOn, lineOf, pathOf } from './items.js';
import { addressOf } from './store.js';
import { SIDES, readPin } from './wires.js';

const Port = ({ id, side }) => <span className={`port port-${side || 'out'}`} data-port={`${id}|${side || ''}`} title="Pull a wire from here" />;

function Picture({ item }) {
  const [address, setAddress] = useState(undefined);
  useEffect(() => { let isGone = false; addressOf(item.src).then((a) => { if (!isGone) setAddress(a); }); return () => { isGone = true; }; }, [item.src]);
  if (address === null) return <div className="concept-missing">This picture is not in this browser</div>;
  return <img src={address} alt={titleOf(item)} draggable={false} />;
}
/** All pictures of a collage, where its arrangement puts them. In a stack, top is the id of the one on top. */
function Collage({ item, top }) {
  if (!item.pictures.length) return <div className="concept-missing">Add pictures, or drop them here</div>;
  const { rects } = arrange(item);
  return <div className="collage-pictures">{item.pictures.map((p, i) => <div key={p.id} className="collage-picture" style={{ left: rects[i].x, top: rects[i].y, width: rects[i].w, height: rects[i].h, ...(item.layout === 'pile' ? { zIndex: p.id === top ? rects.length : rects.length - 1 - i } : {}) }}><Picture item={{ ...p, kind: 'image' }} /></div>)}</div>;
}

/** A stroke, with the colour and fill of the item it belongs to. In another colour behind it is what you can press. */
export const Mark = ({ item, part = item, isDim }) => (
  <g className={isDim ? 'is-dim' : ''}>
    <path className="stroke-hit" data-item={item.id} d={pathOf(item)} strokeWidth={item.width + 12} />
    <path d={pathOf(item)} stroke={part.color} strokeWidth={item.width} style={part.fill && item.shape !== 'line' ? { fill: part.color, fillOpacity: part.fill / 100 } : undefined} />
  </g>
);
/** What is being drawn now: { points, isLoop } or { shape }. */
const Live = ({ live, pen }) => (
  <>
    <path d={live.shape ? pathOf(live.shape) : lineOf(live.points)} stroke={pen.color} strokeWidth={pen.width} />
    {live.points?.length > 4 && pen.shape !== 'line' && <path className="loop-end" d={`M${live.points.slice(-2)}L${live.points.slice(0, 2)}`} stroke={pen.color} strokeWidth={pen.width / 2} strokeDasharray={`${pen.width * 1.5} ${pen.width * 2}`} />}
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

/** A row of the list in an image node: an item, with an output of its own. The pen draws on the picture for it. */
const Row = ({ part, n, flag, dot, department, isFocused, isSelected, isDim, onFlag, onDraw }) => (
  <li className={`task concept-row${flag === 'cut' ? ' is-cut' : ''}${isSelected ? ' is-selected' : ''}${isDim ? ' is-dim' : ''}`} data-row={part.id}>
    <div className="task-row">
      <button type="button" className="task-name" data-number={part.id} aria-pressed={isFocused} title="Show this item and what it is connected to">
        <b className="number-badge" data-draw="badge" style={{ background: part.color, color: lettersOn(part.color) }}>{n}</b>
        <span><span data-draw="text" className={part.name ? '' : 'is-unnamed'}>{titleOf(part)}</span>{part.about && <small data-draw="text">{part.about}</small>}</span>
        {dot && <Dot isApproved={dot === 'approved'} />}
        {department && <i className="department-dot" style={{ background: departmentOf(department).color }} title={departmentOf(department).name} />}
      </button>
      <button type="button" className="row-pen" title="Draw on the picture for this item" aria-label={`Draw on the picture for ${titleOf(part)}`} onClick={() => onDraw(part.id)}><Icon name="pen" /></button>
      <FlagButton item={part} flag={flag} onFlag={onFlag} />
      <Port id={part.id} />
    </div>
  </li>
);

/** Under the title of a node that lists others: how many there are, or how many of them are done. */
function sumOf(flow, { id, kind }) {
  if (kind === 'approval') return countOf(flow, id);
  const count = kind === 'merge' && nodeOf(flow, id).sources.length;
  if (kind === 'merge' && count < 2) return count ? originOf(flow, id) : 'Follows nothing yet';
  const statuses = kind !== 'combine' ? mergedOf(flow, id).map((s) => statusOf(s.graph, s.id)) : sourcesOf(flow, id).map((s) => statusOf(s.graph, s.key));
  if (statuses.length) return `${statuses.filter((s) => s === 'done').length} of ${statuses.length} done`;
  return kind === 'split' && sourcesOf(flow, id).length ? 'No list to split' : 'Nothing wired in yet';
}

/** A bit darker, for the title of a node with a colour. */
const darker = (color) => `#${[1, 3, 5].map((k) => Math.round(parseInt(color.slice(k, k + 2), 16) * 0.82).toString(16).padStart(2, '0')).join('')}`;
const isSame = (a, b) => Object.keys(b).every((k) => a[k] === b[k] || (Array.isArray(b[k]) && a[k]?.length === b[k].length && b[k].every((v, i) => v === a[k][i])));

/**
 * An image node or text node. marks is everything that belongs to the picture, and parts the items in its list. chosen is the item or
 * stroke that is selected, and focused the item that is lit. live is what is drawn on it now, with pen. flag is how it stands and partFlags how its parts do, reason why it
 * is blocked, and waiting  the names of what it needs first. dot says how its approval stands: 'open', 'approved' or nothing. departments starts with its own, or null. flow is
 * only for nodes that list others. task is the one that fulfils a request, when it is known. pins has the wires into a combine node in their order.
 */
export default memo(function ConceptNode({ item, marks, parts, isSelected, isDim, isTarget, isRefused, chosen, focused, canResize, live, pen, isTyping, flag, pins, partFlags, dot, partDots, departments, partDepartments, flow, reason, waiting, task, onChooseTask, onRename, onFlag, onDepartment, onApprove, onGo, onDraw, onAddPictures, onNext, onTyped, onMeasure }) {
  const ref = useRef(null);
  // The wires need to know where everything ended up.
  useLayoutEffect(() => {
    const el = ref.current;
    const look = () => {
      const middle = (of) => { let y = of.offsetHeight / 2; for (let e = of; e && e !== el; e = e.offsetParent) y += e.offsetTop; return y; };
      onMeasure(item.id, { w: el.offsetWidth, h: el.offsetHeight, head: middle(el.querySelector('.port-left')), rows: Object.fromEntries([
        ...[...el.querySelectorAll('[data-row]')].map((r) => [r.dataset.row, middle(r)]),
        ...[...el.querySelectorAll('.merged .port')].map((r) => { const { pin, isIn } = readPin(r.dataset.port); return [isIn ? `in ${pin}` : pin, middle(r)]; }),
        ...[...el.querySelectorAll('.merged .more-tasks')].map((r) => ['more', middle(r)]),
      ]) });
    };
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  });
  const isImage = hasList(item);
  const isText = item.kind === 'text';
  const isApproval = item.kind === 'approval';
  const isRequest = item.kind === 'request';
  const isMerge = item.kind === 'merge';
  const hub = isHub(item) ? nodeOf(flow, item.id) : null;
  const isUsed = hub && (isMerge ? hub.sources.length > 0 : isApproval || (item.kind === 'split' ? partsOf(flow, item.id) : sourcesOf(flow, item.id)).length > 0);
  const { x, y } = cornerOf(item);
  const lit = focused && parts.find((m) => m.id === focused);
  const isPile = item.kind === 'collage' && item.layout === 'pile';
  // In a stack you only see the strokes on the picture on top. An item that is lit brings up its own picture.
  const top = isPile ? marks.find((m) => lit && m.of === lit.id && m.pic)?.pic || item.pictures[0]?.id : null;
  const strokes = marks.filter((m) => (m.kind === 'mark' || m.kind === 'stroke') && (!isPile || m.pic === top));
  const partOf = (m) => parts.find((o) => o.id === m.of);
  const own = lit ? strokes.filter((m) => m.of === lit.id) : []; // Those of the item that is lit.
  const chosenPart = marks.find((m) => m.id === chosen)?.of || chosen;
  const filled = isText && item.fill;
  const onColor = filled ? { color: lettersOn(filled) } : undefined;
  return (
    <article ref={ref} className={`node concept-node${isEnd(item) || hub ? ` node-${item.kind}` : ''}${flag === 'cut' ? ' is-cut' : ''}${isSelected ? ' is-selected' : ''}${isDim ? ' is-dim' : ''}${isTarget ? ' is-target' : ''}${isRefused ? ' is-refused' : ''}`} data-item={item.id} data-node data-draw="card"
      style={{ left: x, top: y, width: widthOf(item), background: filled || undefined }}>
      <header className="node-head" data-title data-draw="box" style={filled ? { background: darker(filled), color: lettersOn(filled) } : undefined}>
        <div className="node-title"><strong data-draw="text" className={item.name || isEnd(item) || isMerge ? '' : 'is-unnamed'}>{hub?.name || titleOf(item)}{dot && <Dot isApproved={dot === 'approved'} />}</strong>
          {(isImage || isText) && (
            <div className="labels">
              {(departments[0] || departments.length < 2) && <DepartmentLabel id={departments[0]} task={titleOf(item)} onOpen={(rect) => onDepartment(item.id, rect)} />}
              {departments.slice(1).map((d) => <DepartmentLabel key={d} id={d} />)}
            </div>
          )}
          {isRequest && (
            <div className="labels is-row">
              {item.departments.map((d) => <DepartmentLabel key={d} id={d} />)}
              {!item.departments.length && <button className="label is-empty" onClick={() => onRename(item.id)}>Choose departments</button>}
            </div>
          )}
          {hub && <p><span>{sumOf(flow, item)}</span></p>}
        </div>
        {(isImage || isText) && <FlagButton item={item} flag={flag} onFlag={onFlag} />}
        {isRequest && <span className={`flag flag-${flag}`} data-draw="flag" role="img" title={item.task ? 'Fulfilled' : 'Open: it has no task yet'} aria-label={item.task ? 'Fulfilled' : 'Open'}><FlagMark status={flag} /></span>}
        {(item.kind === 'done' || isUsed) && <span className={`flag flag-${flag}`} data-draw="flag" role="img" title={isApproval && flag === 'ready' ? 'Awaiting approval' : isApproval && flag === 'done' ? 'Approved' : flagName(flag)} aria-label={flagName(flag)}><FlagMark status={flag} /></span>}
      </header>
      {SIDES.map((side) => <Port key={side} id={item.id} side={side} />)}
      {(isImage || isRequest) && item.about && <p className="node-text" data-draw="text" data-title>{item.about}</p>}
      {reason && <p className="node-text stopped" data-draw="text" style={onColor}>Blocked: {reason}</p>}
      {waiting && <p className="node-text waiting" data-draw="text" style={onColor}>Needs {waiting}</p>}
      {isRequest && (
        <>
          {item.doneWhen && <p className="node-text" data-draw="text">Done when: {item.doneWhen}</p>}
          <RequestFacts request={item} />
          {item.isLost && <p className="node-text stopped" data-draw="text">The task for this was deleted.</p>}
          <TaskButton task={task} isKnown={Boolean(item.task)} onOpen={(rect) => onChooseTask(item.id, rect)} />
        </>
      )}
      {isApproval && <ApprovalBody graph={flow} id={item.id} onApprove={onApprove} onGo={onGo} />}
      {(isMerge || item.kind === 'split') && isUsed && <MergedList graph={flow} id={item.id} cardKey={item.id} onGo={onGo} />}
      {item.kind === 'combine' && <CombinedList graph={flow} id={item.id} cardKey={item.id} pins={pins} one="concept" onGo={onGo} />}
      {isImage && (
        <div className="concept-body">
          <div className={`concept-picture${item.kind === 'collage' ? ' is-collage' : ''}`} data-picture={item.id} data-draw="picture" style={{ width: item.w, height: item.h }}>
            {item.kind === 'collage' ? <Collage item={item} top={top} /> : <Picture item={item} />}
            <svg className="concept-marks" viewBox={`${item.x} ${item.y} ${item.w} ${item.h}`} aria-hidden="true">
              {strokes.map((m) => !own.includes(m) && <Mark key={m.id} item={m} part={partOf(m)} isDim={Boolean(lit)} />)}
              {own.length > 0 && (
                <>
                  <mask id={`shade-${item.id}`} maskUnits="userSpaceOnUse" x={item.x} y={item.y} width={item.w} height={item.h}>
                    <rect x={item.x} y={item.y} width={item.w} height={item.h} fill="#fff" />
                    {own.map((m) => m.shape !== 'line' && <path key={m.id} d={pathOf(m)} style={{ fill: '#000' }} />)}
                  </mask>
                  <rect className="shade" x={item.x} y={item.y} width={item.w} height={item.h} mask={`url(#shade-${item.id})`} />
                </>
              )}
              {own.map((m) => <Mark key={m.id} item={m} part={lit} />)}
              {live && <Live live={live} pen={pen} />}
            </svg>
            {marks.map((m) => m.kind === 'text' && <div key={m.id} className={`concept-text on-picture${chosen === m.id ? ' is-chosen' : ''}`} data-item={m.id} style={{ left: m.x - item.x, top: m.y - item.y, width: m.w, fontSize: m.size, color: m.color, background: m.fill || undefined }}>{m.text}</div>)}
            {strokes.map((m) => { const o = partOf(m); return o && <b key={m.id} className={`part-number${lit && o !== lit ? ' is-dim' : ''}`} data-draw="badge" style={{ left: m.x - item.x, top: m.y - item.y, background: o.color, color: lettersOn(o.color) }}>{parts.indexOf(o) + 1}</b>; })}
            {strokes.map((m) => m.id === chosen && (
              <div key={m.id} className="concept-chosen" style={{ left: m.x - item.x, top: m.y - item.y, width: m.w, height: m.h }}>{m.kind === 'mark' && canResize && <i data-handle={m.id} />}</div>
            ))}
            {isSelected && canResize && <i className="concept-corner" data-handle={item.id} title="Resize" />}
          </div>
          <div className="concept-side">
            {parts.length > 0 && <ol className="concept-list">{parts.map((p, i) => <Row key={p.id} part={p} n={i + 1} flag={partFlags[i]} onFlag={onFlag} isFocused={focused === p.id} dot={partDots[i]} department={partDepartments[i]} onDraw={onDraw} isSelected={chosenPart === p.id} isDim={Boolean(lit) && p !== lit} />)}</ol>}
            <button type="button" className="add-task" data-list={item.id}>Add item</button>
            {item.kind === 'collage' && <button type="button" className="add-task" onClick={() => onAddPictures(item.id)}>Add pictures</button>}
            {isPile && item.pictures.length > 1 && <button type="button" className="add-task" onClick={() => onNext(item.id)}>Next picture</button>}
          </div>
        </div>
      )}
      {isText && (isTyping ? <TextField item={item} onDone={onTyped} />
        : <div className={`concept-text${item.text ? '' : ' is-unnamed'}`} data-draw="text" style={{ fontSize: item.size, color: item.color }}>{item.text || 'Double-click to type'}{item.text.endsWith('\n') && ' '}</div>)}
      {isText && isSelected && canResize && <i className="concept-corner is-wide" data-handle={item.id} title="Make it wider" />}
    </article>
  );
}, isSame);
