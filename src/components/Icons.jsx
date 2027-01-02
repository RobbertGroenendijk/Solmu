import { priorityName } from '../config.js';

const PATHS = {
  plus: 'M8 3v10M3 8h10',
  undo: 'M6 3 3 6l3 3M3 6h6.5a3.5 3.5 0 0 1 0 7H6',
  redo: 'm10 3 3 3-3 3M13 6H6.5a3.5 3.5 0 0 0 0 7H10',
  frame: 'M2.5 5.5v-3h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3',
  arrange: 'M2 6h3v4H2zM11 2.5h3v4h-3zM11 9.5h3v4h-3zM5 8h3M11 4.5H8v7h3',
  panel: 'M2.5 3h11v10h-11zM9.5 3v10',
  more: 'M3 8h.01M8 8h.01M13 8h.01',
  close: 'm4 4 8 8M12 4l-8 8',
  up: 'm4 10 4-4 4 4',
  down: 'm4 6 4 4 4-4',
  next: 'm6 4 4 4-4 4',
  send: 'M14 2 7 9M14 2 9.5 14 7 9 2 6.5z',
  open: 'M9 3h4v4M13 3 7.5 8.5M11 9.5V13H3V5h3.5',
  enter: 'M9 2.5h4.5v11H9M2 8h7.5M6.5 4.8 9.7 8l-3.2 3.2',
  merge: 'M2 3.5h2.5L9 8h5M2 12.5h2.5L9 8M11.5 5.5 14 8l-2.5 2.5',
  combine: 'M2 3h4.5M2 8h4.5M2 13h4.5M6.5 2v12M6.5 8H14',
  comment: 'M2.5 3h11v8H8l-3.5 3v-3h-2z',
  group: 'M2 5.5V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1zh12M4.5 8h3v3h-3zM9.5 8h2v3h-2z',
  note: 'M2.5 2.5h11v7l-4 4h-7zM13.5 9.5h-4v4M5 5.5h6M5 8h3',
  request: 'M2.5 9h3l1.2 2h2.6l1.2-2h3v4.5h-11zM2.5 9l2-3.5M13.5 9l-2-3.5M8 1.8v5M5.8 4.8 8 7l2.2-2.2',
  template: 'M2.5 2.5h8v8h-8zM13.5 5.5v8h-8',
  person: 'M8 8a2.7 2.7 0 1 0 0-5.4A2.7 2.7 0 0 0 8 8zM2.8 13.8c.4-2.6 2.4-4 5.2-4s4.8 1.4 5.2 4',
  split: 'M2 8h7.5M9.5 2v12M9.5 3H14M9.5 8H14M9.5 13H14',
  copy: 'M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3',
  project: 'M2 4.2h4.2l1.4 1.6H14v7H2z',
  check: 'm3 8.5 3.2 3.2L13 5',
  approval: 'M8 1.8l5 1.9v3.9c0 3.2-2 5.4-5 6.6-3-1.2-5-3.4-5-6.6V3.7zM5.6 7.9l1.8 1.8 3-3.3',
  milestone: 'M4 14V2.5M4 3h8.5l-2.3 3 2.3 3H4',
  timeline: 'M2 3.5h6M5 8h7M8 12.5h6',
  minus: 'M3 8h10',
  late: 'M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2zM8 5v3.2l2.2 1.6',
  task: 'M2.5 4h11v8h-11zM2.5 7h11',
  bell: 'M3.5 11.5h9c-1-1-1.2-2-1.2-4.2a3.3 3.3 0 0 0-6.6 0c0 2.2-.2 3.2-1.2 4.2zM6.8 13.6h2.4',
  notify: 'M3.5 11.5h9c-1-1-1.2-2-1.2-4.2a3.3 3.3 0 0 0-6.6 0c0 2.2-.2 3.2-1.2 4.2zM6.8 13.6h2.4',
  chart: 'M3 13V8.5h2.5V13M6.8 13V3h2.5v10M10.6 13V6h2.4v7M2 13.2h12',
  out: 'M8 13V4M4.5 7.5 8 4l3.5 3.5',
  top: 'M2 2.5h12M4 5h3v8.5H4zM9.5 5h3v5h-3z',
  center: 'M1.5 8H4M7 8h2.5M12.5 8h2M4 3h3v10H4zM9.5 5h3v6h-3z',
  bottom: 'M2 13.5h12M4 2.5h3V11H4zM9.5 6h3v5h-3z',
  frames: 'M1.5 2.5h13v11h-13zM1.5 5.5h13M4 8h3v3H4zM9 8h3v3H9zM7 9.5h2',
  grid: 'M2.5 2.5h11v11h-11zM6.2 2.5v11M9.8 2.5v11M2.5 6.2h11M2.5 9.8h11',
  snap: 'M3 2.5v5.5a5 5 0 0 0 10 0V2.5h-3V8a2 2 0 0 1-4 0V2.5zM3 5.5h3M10 5.5h3',
  settings: 'M2 4.5h7M13 4.5h1M9 2.8h2.6v3.4H9zM2 11.5h1M7 11.5h7M3.4 9.8H6v3.4H3.4z',
  board: 'M2.5 2.5h4.5v4.5H2.5zM9 2.5h4.5v4.5H9zM2.5 9h4.5v4.5H2.5zM9 9h4.5v4.5H9z',
  search: 'M7 2.8a4.2 4.2 0 1 0 0 8.4 4.2 4.2 0 0 0 0-8.4zM10.1 10.1l3.6 3.6',
  info: 'M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2zM8 7.3v3.6M8 5.05v.1',
  collage: 'M2 2.5h7v5.5H2zM11 2.5h3v5.5h-3zM2 10h3v3.5H2zM7 10h7v3.5H7z',
  gather: 'M2 2.5h4v4H2zM2 9.5h4v4H2zM6 4.5h2l2 3.5M6 11.5h2l2-3.5M10 5h4v6h-4z',
  spread: 'M2 5h4v6H2zM6 8l2-3.5h2M6 8l2 3.5h2M10 2.5h4v4h-4zM10 9.5h4v4h-4z',
  picture: 'M2.5 3h11v10h-11zM2.5 11l3.2-3.4 2.6 2.6 1.9-1.8 3.3 3M10.6 5.8h.01',
  pointer: 'M4 2.5 12.5 8 8.7 8.9 6.9 12.6z',
  circle: 'M6.8 3.2c2.8 0 4.7 2 4.7 4.8s-2 4.8-4.9 4.8S2 10.8 2 8s1.9-4.8 4.8-4.8zM11.5 8H14M14.5 8h.01',
  lasso: 'M8.5 2.8c3 .1 5.2 2 4.8 4.6-.5 3-3.7 5.4-6.7 5-2.7-.3-4-2.2-3.5-4.3.4-2 2-2.3 2.9-3.6.5-.8 1.3-1.7 2.5-1.7z',
  ellipse: 'M8 3.5c3.3 0 5.8 2 5.8 4.5S11.3 12.5 8 12.5 2.2 10.5 2.2 8 4.7 3.5 8 3.5z',
  rect: 'M2.5 4h11v8h-11z',
  pen: 'm3 13 .8-3.2L10.6 3 13 5.4 6.2 12.2zM9.2 4.4l2.4 2.4',
  eraser: 'M6.5 13 2.8 9.3l6-6 4.4 4.4L8 13zM5.6 6.5l4.4 4.4M8 13h5.5',
  palette: 'M8 2a6 6 0 1 0 0 12c1.3 0 1.5-1 1-1.8-.6-1 .1-2 1.2-2H12a2 2 0 0 0 2-2C14 4.7 11.3 2 8 2zM5 8.2h.01M6.4 5.3h.01M9.6 5.3h.01',
  link: 'M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.2-2.2A2.6 2.6 0 0 0 9 3.3L8 4.3M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.3 9A2.6 2.6 0 0 0 7 12.7l1-1',
  video: 'M2 3.5h12v9H2zM6.8 6v4L10 8z',
  arrow: 'M3 13 13 3M7.5 3H13v5.5',
  dropper: 'm3 13 .6-2.4 5-5 1.8 1.8-5 5zM8 5l3 3M9.6 4.6 11.2 3a1.3 1.3 0 0 1 1.8 1.8l-1.6 1.6',
  versions: 'M2.5 5h8.5v8.5H2.5zM5 5V2.5h8.5V11H11',
  compare: 'M2.5 3h11v10h-11zM8 1.5v13',
  agent: 'M8 2v2.5M3.5 4.5h9v8h-9zM1.5 7.5v2.5M14.5 7.5v2.5M6.3 7.3v1.4M9.7 7.3v1.4M6.3 10.6h3.4',
  payload: 'M8 1.8 13.5 4.6v6.8L8 14.2l-5.5-2.8V4.6zM2.5 4.6 8 7.4l5.5-2.8M8 7.4v6.8',
  file: 'M4 1.8h5l3 3v9.4H4zM9 1.8v3h3',
  download: 'M8 2v8M4.8 7 8 10.2 11.2 7M3 13.5h10',
  clock: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zM8 4.8V8l2.2 1.6',
  text: 'M3.5 4.5v-1.5h9v1.5M8 3v10M6.3 13h3.4',
  front: 'M3 2.8h10M8 13.5V6M4.8 9 8 5.8 11.2 9',
  back: 'M3 13.2h10M8 2.5V10M4.8 7 8 10.2 11.2 7',
  trash: 'M3 4.5h10M6.5 4V2.5h3V4M4.5 4.5l.5 9h6l.5-9',
};

export function Icon({ name }) {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d={PATHS[name]} strokeWidth={name === 'more' ? 2.4 : 1.5} />
    </svg>
  );
}

/** The mark inside a flag. The shape differs per status, so it does not rely on colour alone. */
export function FlagMark({ status }) {
  return (
    <svg className="flag-mark" viewBox="0 0 16 16" aria-hidden="true">
      {status === 'cut' ? <path d="M3.5 8h9" fill="none" stroke="currentColor" strokeWidth="2.6" />
        : status === 'blocked' ? <path d="m4.2 4.2 7.6 7.6m0-7.6-7.6 7.6" fill="none" stroke="currentColor" strokeWidth="2.4" />
        : status === 'done' ? <path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.4" />
        : status === 'ready' ? <path d="M5.5 3.5v9l7-4.5z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
        : status === 'review' ? <><path d="M1.8 8S4 3.9 8 3.9 14.2 8 14.2 8 12 12.1 8 12.1 1.8 8 1.8 8z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /><circle cx="8" cy="8" r="2.1" fill="currentColor" /></>
        : <circle cx="8" cy="8" r="4.6" fill="none" stroke="currentColor" strokeWidth="2" />}
      {status === 'progress' && <path d="M8 3.4a4.6 4.6 0 0 1 0 9.2z" fill="currentColor" />}
    </svg>
  );
}

const ARROWS = { urgent: 'm3.5 8 4.5-4.5L12.5 8M3.5 13 8 8.5l4.5 4.5', high: 'm3.5 10.3 4.5-4.6 4.5 4.6', low: 'm3.5 5.7 4.5 4.6 4.5-4.6' };
/** An arrow for a priority. Normal has none, so only what stands out shows. */
export const PriorityMark = ({ id }) => (id && id !== 'normal' ? (
  <svg className={`priority priority-${id}`} viewBox="0 0 16 16" role="img" aria-label={`${priorityName(id)} priority`}><title>{priorityName(id)} priority</title><path d={ARROWS[id]} /></svg>
) : null);

/** A tick box inside a button that is a checkbox itself. */
export const Check = ({ on }) => <span className="check" aria-hidden="true">{on && <svg viewBox="0 0 16 16"><path d="m3.5 8.5 3 3 6-7" /></svg>}</span>;
