import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flagName } from '../config.js';
import { formatDate, today, weekday } from '../lib/dates.js';
import { hasSubTasks, labelOf } from '../lib/graph.js';
import { dayLength, dueOf, linksBetween, onCalendar, readyDay, rowsOf, withoutTime } from '../lib/schedule.js';
import { DAY, formatHours, hoursIn, timeOf, timeParts } from '../lib/time.js';
import { isLit } from '../lib/search.js';
import { FlagMark, Icon, PriorityMark } from './Icons.jsx';
import Overtime from './Overtime.jsx';
import PopMenu from './PopMenu.jsx';

const ZOOMS = [2, 4, 8, 14, 24, 40]; // The width of a day.
const HEAD = 46;
const LONGEST = 1500; // Days to draw. Work beyond that ends at the edge.

/** The first day of every month from one day to another. */
function monthsFrom(first, last) {
  const months = [];
  for (let day = first; day < last; day += 1) if (day === first || new Date(day * 864e5).getUTCDate() === 1) months.push(day);
  return months;
}

/** What you can do with a task or milestone: groups of [id, name]. What they do is in App. */
const optionsFor = ({ node, canOpen }) => (node.kind === 'milestone'
  ? [[['details', 'Parameters'], ['show', 'Show on the board']], [['after', 'Add a task after it']], [['delete', 'Delete milestone']]]
  : [[['details', 'Parameters'], ['open', canOpen ? 'Open its board' : 'Break up into sub-tasks'], ['show', 'Show on the board']], [['inside', 'Add a sub-task'], ['after', 'Add a task after it']], [['move', 'Move to…'], ['delete', 'Delete task']]]);

/** The tasks of the open board on a calendar, from their estimates and wires. The rules are in lib/schedule.js. */
export default function Timeline({ graph, selected, lit, withTime, onSelect, onEnter, onFill, onAct, overtime, onOvertime, sideBySide, onSideBySide }) {
  const now = today();
  const length = dayLength(graph);
  const box = useRef(null);
  const [menu, setMenu] = useState(null); // { x, y, row } of the open menu
  const [opened, setOpened] = useState({}); // By key of the task, for those you opened or closed yourself.
  const many = graph.nodes.filter((n) => n.kind === 'work' && hasSubTasks(n)).length > 6;
  const { rows, done, cut } = useMemo(() => rowsOf(graph, (node, depth) => opened[node.key] ?? (depth === 0 && !many)), [graph, opened, many]);
  const links = useMemo(() => linksBetween(rows), [rows]);
  const shown = rows.map((row) => ({ ...row, due: dueOf(row.graph, row.node.id, now), name: labelOf(row.graph, row.node.id), time: withTime && row.node.kind === 'work' ? hoursIn(timeOf(row.graph, row.node.id).parts) : 0 }));

  const dues = shown.filter((r) => r.due).map((r) => r.due.day);
  const early = Math.max(Math.min(now, ...dues), now - 28); // A date from long ago would push today off the screen.
  const first = early - weekday(early);
  const last = Math.min(first + LONGEST, Math.max(now + 13, ...dues, ...shown.map((r) => readyDay(r.end, now, length))) + 5);
  const count = last - first + 1;

  const [zoom, setZoom] = useState(null);
  const [size, setSize] = useState({ width: 900, row: 34, names: 260 });
  useLayoutEffect(() => {
    const measure = () => {
      const { clientWidth: width } = box.current;
      setSize(width <= 700 ? { width, row: 42, names: Math.round(Math.min(230, width * 0.53)) } : { width, row: 34, names: 340 });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const { row: H, names } = size;
  // Starts with everything in view, as long as days stay wide enough to tell apart.
  const fitting = Math.max(2, ZOOMS.findLastIndex((w) => w * count <= size.width - names));
  const level = zoom ?? fitting;
  const W = ZOOMS[level];
  const at = (day) => Math.max(0, Math.min(count, day - first)) * W;

  // Shows the task that is selected somewhere else, such as in the overview.
  useEffect(() => {
    if (!selected) return;
    let level2 = graph;
    const around = {};
    for (const id of selected.split('/').slice(0, -1)) {
      const node = level2.nodes.find((n) => n.id === id);
      if (!node?.inside) break;
      around[node.key] = true;
      level2 = node.inside;
    }
    setOpened((all) => (Object.keys(around).every((k) => all[k]) ? all : { ...all, ...around }));
    setTimeout(() => box.current?.querySelector('.time-row.is-selected .time-name')?.scrollIntoView({ block: 'nearest' }), 0);
  }, [selected]);

  const bars = shown.map((r, i) => {
    const middle = HEAD + i * H + H / 2;
    if (r.node.kind === 'milestone') {
      const x = at((r.due ? r.due.day : readyDay(r.end, now, length)) + 1);
      return { left: x, right: x, middle };
    }
    const left = at(onCalendar(r.start, now, length).start);
    // Without an estimate there is no length to draw, only a place to start.
    const right = r.end > r.start ? at(onCalendar(r.end, now, length).end) : left + Math.max(10, W * 0.7);
    return { left, right: Math.max(right, left + 4), middle };
  });
  const chosen = shown.findIndex((r) => r.key === selected);
  const months = monthsFrom(first, last + 1);
  const ticks = Array.from({ length: count }, (_, i) => first + i).filter((day) => (W >= 24 ? true : W * 7 >= 28 && weekday(day) === 0));
  const missing = withoutTime(graph).length;
  const height = HEAD + rows.length * H;

  const openMenu = (row, rect) => {
    const around = box.current.parentElement.getBoundingClientRect();
    const options = optionsFor(row);
    const tall = options.flat().length * (window.innerWidth > 760 ? 32 : 40) + options.length * 11 + 12;
    const below = rect.bottom - around.top + 2;
    setMenu({ row, x: Math.max(8, Math.min(rect.left - around.left, around.width - 218)), y: Math.max(8, below + tall > around.height ? Math.min(around.height - tall - 8, below) : below) });
  };

  return (
    <>
    <section className="timeline" aria-label="Timeline" ref={box} style={{ '--names': `${names}px`, '--day': `${W}px`, '--row': `${H}px`, '--head': `${HEAD}px` }} onClick={(e) => { if (!e.target.closest('button')) onSelect(null); }}>
      {rows.length > 0 && (
        <div className="time-options">
          <Overtime overtime={overtime} onChange={onOvertime} />
          <div className="overtime"><button className="switch" role="switch" aria-checked={!sideBySide} title="Tasks with the same owner come after each other" onClick={() => onSideBySide(!sideBySide)}>One task at a time per person<i /></button></div>
          {missing > 0 && (
            <p>
              <span>{missing} {missing === 1 ? 'task has' : 'tasks have'} no time estimate.</span>
              <button className="button" onClick={onFill}>Fill in 1 day{missing > 1 ? ' for each' : ''}</button>
            </p>
          )}
        </div>
      )}
      {!rows.length ? (
        <p className="empty-timeline">{done + cut ? 'Everything on this board is finished.' : 'Add tasks with a time estimate to see them on a timeline.'}</p>
      ) : (
        <div className="time-sheet" style={{ width: names + count * W }}>
          <div className="time-days" style={{ left: names, width: count * W, height }} aria-hidden="true">
            <i className="time-today" style={{ left: at(now), width: Math.max(2, W) }} />
            {shown.map((r, i) => r.node.kind === 'milestone' && <i key={r.key} className={`time-line${r.due?.isLate ? ' is-late' : ''}`} style={{ left: bars[i].left }} />)}
          </div>
          <div className="time-head">
            <div className="time-corner">
              <button className="icon-button" title="Zoom out" aria-label="Zoom out" disabled={!level} onClick={() => setZoom(level - 1)}><Icon name="minus" /></button>
              <button className="icon-button" title="Zoom in" aria-label="Zoom in" disabled={level === ZOOMS.length - 1} onClick={() => setZoom(level + 1)}><Icon name="plus" /></button>
            </div>
            <div className="time-scale" style={{ width: count * W }}>
              {months.map((day, i) => {
                const width = ((months[i + 1] ?? last + 1) - day) * W;
                return <span key={day} className="time-month" style={{ left: at(day), width }}>{width > 50 ? formatDate(day, width > 120 ? 'month' : 'short').replace(/^\d+ /, '') : ''}</span>;
              })}
              {ticks.map((day) => <span key={day} className={`time-tick${day === now ? ' is-today' : ''}`} style={{ left: at(day), width: W >= 24 ? W : undefined }}>{new Date(day * 864e5).getUTCDate()}</span>)}
            </div>
          </div>
          <ol>
            {shown.map((r, i) => {
              const isMilestone = r.node.kind === 'milestone';
              const isGuess = !isMilestone && !(r.end > r.start);
              const when = isGuess ? 'no estimate yet' : isMilestone ? '' : `${formatDate(Math.floor(onCalendar(r.start, now, length).start), 'long')} to ${formatDate(readyDay(r.end, now, length), 'long')}${r.isGuess ? ' or later' : ''}`;
              const due = r.due ? `${isMilestone ? '' : ', due '}${formatDate(r.due.day, 'long')}${r.due.isLate ? `, ${r.due.late} ${r.due.late === 1 ? 'day' : 'days'} late` : ''}` : '';
              const time = r.time > 0 ? timeParts(r.time) : [];
              const said = `${r.name}${time.length ? `, ${time.join(' ')} of work` : ''}: ${when}${due}${isMilestone && !due ? 'no date yet' : ''}`;
              return (
                <li key={r.key} className={`time-row${r.key === selected || r.key === menu?.row.key ? ' is-selected' : ''}${lit && !isLit(lit, r.key) ? ' is-dim' : ''}`}>
                  <div className="time-name" style={{ paddingLeft: 6 + r.depth * 14 }}>
                    {r.canOpen
                      ? <button className="fold-toggle" aria-expanded={r.isOpen} aria-label={`${r.isOpen ? 'Hide' : 'Show'} the sub-tasks of ${r.name}`} onClick={() => setOpened({ ...opened, [r.node.key]: !r.isOpen })}><svg className="chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="m3 1.5 4 3.5-4 3.5" /></svg></button>
                      : <span className="fold-toggle">{isMilestone && <Icon name="milestone" />}</span>}
                    <button className="time-title" title={r.name} onClick={() => onSelect(r.key)} onDoubleClick={() => onEnter(r.key)}><span>{r.name}</span><PriorityMark id={r.node.priority} />{r.due?.isLate && <span className="due is-late"><Icon name="late" /></span>}{time.length > 0 && <small className="time-length" title={`Estimate: ${time.join(' ')}`}>{time.map((part) => <i key={part}>{part}</i>)}</small>}</button>
                    <button className="time-more" title="Options" aria-haspopup="menu" aria-label={`Options for ${r.name}`} onClick={(e) => openMenu(r, e.currentTarget.getBoundingClientRect())}><Icon name="more" /></button>
                  </div>
                  <button className={isMilestone ? `time-diamond flag-${r.flag}${r.due?.isLate ? ' is-late' : ''}` : `time-bar-row${isGuess ? ' is-guess' : ` flag-${r.flag}`}${r.isOpen ? ' is-open' : ''}${r.due?.isLate ? ' is-late' : ''}`}
                    style={isMilestone ? { left: names + bars[i].left } : { left: names + bars[i].left, width: bars[i].right - bars[i].left }}
                    title={said} aria-label={`${said}. ${flagName(r.flag)}`} onClick={() => onSelect(r.key)} onDoubleClick={() => onEnter(r.key)}>
                    {!isMilestone && !isGuess && !r.isOpen && bars[i].right - bars[i].left >= 24 && <FlagMark status={r.flag} />}
                  </button>
                  {!isMilestone && r.due && <i className={`time-due${r.due.isLate ? ' is-late' : ''}`} style={{ left: names + at(r.due.day + 1) }} title={`Due ${formatDate(r.due.day, 'long')}`} />}
                </li>
              );
            })}
          </ol>
          {chosen >= 0 && (
            <svg className="time-links" style={{ left: names }} width={count * W} height={height} aria-hidden="true">
              {links.filter((l) => l.includes(chosen)).map(([from, to]) => {
                const [a, b] = [bars[from], bars[to]];
                const x = Math.max(a.right, 0) + 7;
                const back = b.left - 7;
                const between = a.middle + (b.middle > a.middle ? H / 2 : -H / 2);
                return <path key={`${from} ${to}`} d={back >= x ? `M${a.right} ${a.middle}H${x}V${b.middle}H${b.left}` : `M${a.right} ${a.middle}H${x}V${between}H${back}V${b.middle}H${b.left}`} />;
              })}
            </svg>
          )}
        </div>
      )}
      {rows.length > 0 && (
        <p className="time-note">
          The earliest that is possible, from today, without weekends.{!sideBySide && ' Everyone does one task at a time.'}{length > DAY && ` With overtime, a day has ${formatHours(length)} of work.`}
          {done + cut > 0 && ` Not shown: ${[done && `${done} done`, cut && `${cut} cut`].filter(Boolean).join(' and ')}.`}
        </p>
      )}
    </section>
    {menu && (
      <PopMenu x={menu.x} y={menu.y} label={`Options for ${menu.row.name}`} className="time-menu" onClose={() => setMenu(null)}>
        {optionsFor(menu.row).map((group, i) => (
          <Fragment key={group[0][0]}>
            {i > 0 && <hr />}
            {group.map(([id, name]) => <button key={id} role="menuitem" onClick={() => { setMenu(null); onAct(id, menu.row.key); }}>{name}</button>)}
          </Fragment>
        ))}
      </PopMenu>
    )}
    </>
  );
}
