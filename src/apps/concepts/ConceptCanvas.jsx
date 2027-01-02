import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Box from '../../components/Box.jsx';
import { DepartmentMenu } from '../../components/Department.jsx';
import { FlagChoices } from '../../components/FlagPicker.jsx';
import { Icon } from '../../components/Icons.jsx';
import PopMenu from '../../components/PopMenu.jsx';
import { approvalState } from '../../lib/approval-tasks.js';
import { isInside, rectOf as reachOf, smallest } from '../../lib/boxes.js';
import { cutReason, departmentIdsOf, flagOf, locate, needs, nodeOf } from '../../lib/graph.js';
import { toGrid } from '../../lib/layout.js';
import { clamp, useCanvas } from '../../lib/useCanvas.js';
import ConceptNode from './ConceptNode.jsx';
import Overview from './Overview.jsx';
import { Mark } from './pieces.jsx';
import { partsFor, setsIn } from './sets.js';
import { connectedTo, cornerOf, hasList, hasPictures, isBox, isEnd, isHub, isNode, isWork, partsOf, widthOf } from './cards.js';
import { inOrder, looseIn, wireProblem } from './flow.js';
import { LEAST, moved, outlineOf, rectBetween, resized, withInside } from './items.js';
import { changeAt, keyOf, pathTo } from './nest.js';
import { curveOf, isSamePin, pinsOf, readPin, wiresOf } from './wires.js';

const ZOOM = [0.1, 4];
const DRAG_START = 5; // Pixels before a press becomes a drag.
const NODES = [
  { id: 'image', icon: 'picture', name: 'Image node', hint: 'A picture, with a list of items that you can draw for' },
  { id: 'collage', icon: 'collage', name: 'Collage node', hint: 'A board with images inside, and all of them arranged on the node' },
  { id: 'gather', icon: 'gather', name: 'Collage combine node', hint: 'Shows all images you wire in as one collage' },
  { id: 'spread', icon: 'spread', name: 'Collage split node', hint: 'Shows each image of a collage by itself, with its own pin', off: { before: 'Wire a collage into it first' } },
  { id: 'text', icon: 'text', name: 'Text node', hint: 'A title and text' },
  { id: 'palette', icon: 'palette', name: 'Palette node', hint: 'Colours, also taken from a picture' },
  { id: 'link', icon: 'link', name: 'Link node', hint: 'A website, or a video on YouTube or Vimeo' },
  { id: 'video', icon: 'video', name: 'Video node', hint: 'A video file that plays here, with a list of items for moments in it' },
  { id: 'approval', icon: 'approval', name: 'Approval node', hint: 'Waits until the right people approve' },
  { id: 'request', icon: 'request', name: 'Task request node', hint: 'Asks for a task in the task graph' },
  { id: 'merge', icon: 'merge', name: 'Merge node', hint: 'Follows concepts elsewhere, without a wire', off: { after: 'Nothing can come before it' } },
  { id: 'combine', icon: 'combine', name: 'Combine node', hint: 'Turns many wires into one' },
  { id: 'split', icon: 'split', name: 'Split node', hint: 'Gives each item in a list its own wire', off: { before: 'Wire an image node into it first' } },
  { id: 'group', icon: 'group', name: 'Group box', hint: 'Keeps nodes together' },
  { id: 'note', icon: 'note', name: 'Comment box', hint: 'Text on the board itself' },
]; // off is why one can't go before or after what a wire is pulled from.
const NONE = [];
const Writer = ({ at, color, size, onDone }) => {
  const ref = useRef(null);
  const isLeft = useRef(false);
  useEffect(() => { ref.current.focus({ preventScroll: true }); }, []);
  const done = (text) => { if (isLeft.current) return; isLeft.current = true; onDone(text); };
  return <textarea ref={ref} className="concept-writer" rows="1" aria-label="Text on the picture" placeholder="Type, then press Enter" style={{ left: at.x, top: at.y, color, fontSize: size }} onPointerDown={(e) => e.stopPropagation()} onBlur={(e) => done(e.target.value)}
    onInput={(e) => { e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight}px`; }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') done(''); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(e.target.value); } }} />;
};
/** The size of words on a picture, from how thick the line is. */
export const letters = (width) => 10 + width * 4;
/** Everything on a board and inside its collages, with where it is in the graph: [{ item, key, path }]. */
const allOf = (items, path = []) => items.flatMap((item) => (path.length && isEnd(item) ? [] : [{ item, path, key: [...path, keyOf(item)].join('/') }, ...(item.inside ? allOf(item.inside, [...path, item.id]) : [])]));

/** All wires. They only change with the nodes, not while the canvas moves. */
const Wires = memo(function Wires({ wires, selected, lit }) {
  return (
    <svg className="wires" aria-hidden="true">
      {wires.map(({ id, isLoose, d, arrow, color, width }) => (isLoose ? <path key={id} className={lit ? 'is-dim' : ''} d={d} stroke={color} strokeWidth={width} /> : (
        <g key={id} className={`concept-wire${lit && !lit.has(id) ? ' is-dim' : ''}${selected.has(id) ? ' is-selected' : ''}`}>
          <path className="wire-hit" data-item={id} d={d} />
          {selected.has(id) && <path d={d} stroke="#fff" strokeWidth={width + 5} />}
          <path className="wire-line" d={d} style={{ stroke: color, strokeWidth: width }} />
          {arrow && <path className="concept-arrow" d={arrow} style={{ fill: color }} />}
        </g>
      )))}
    </svg>
  );
});
const isSameSize = (a, b) => a && a.w === b.w && a.h === b.h && a.head === b.head && Object.keys(a.rows).length === Object.keys(b.rows).length && Object.keys(b.rows).every((id) => a.rows[id] === b.rows[id]);

/**
 * The canvas: moving and zooming, moving nodes, pulling wires, and marking parts of a picture while isMarking.
 * items are with the start and done nodes, and flow is the graph that says how they stand.
 * pen: { color, width, shape } for that. markOn: the image that can be drawn on, which can be inside a collage. focused: the item that is lit together with what it is connected to, or null.
 * typing: the id of the text node that is being typed in, or null. tool: 'remark' or 'pick' while the next press on a picture is for a comment or a colour. found: what a search found, as { own, inside }, or null.
 */
export default function ConceptCanvas({ ref, items, flow, isMarking, markOn, tool, onTool, found, pen, settings, selected, focused, typing, onSelect, onFocus, onRename, onMove, onResize, onMark, onAddItem, onDrawFor, onDrawn, onConnect, onAdd, onTyped, onType, onFlag, onDepartment, onApprove, onGo, onAddPictures, onNext, onVersion, onMoment, onCopy, onOpen, onFiles, tasks, onChooseTask }) {
  const { box, view, setView, pointers, local, toWorld, fit, pinch } = useCanvas({ limits: ZOOM, scrolling: settings.wheel });
  const press = useRef(null);
  const isHandled = useRef(false); // Whether a tap opened something. The click that a phone sends after it would press what is there now.
  const [live, setLive] = useState(null); // { on, points } or { on, shape } while marking, { dx, dy } while moving, { id, w, h } while resizing
  const [wire, setWire] = useState(null); // { from, at, target, sticky } while a wire is pulled. from is a pin
  const [menu, setMenu] = useState(null); // { x, y, spot, wire }
  const [flagMenu, setFlagMenu] = useState(null); // { x, y, id }
  const [departmentMenu, setDepartmentMenu] = useState(null); // The same
  const [writing, setWriting] = useState(null); // { image, spot, x, y } while words on a picture are typed
  const [isOver, setOver] = useState(false); // Files are dragged over it.
  const mouse = useRef(null);
  const isSpace = useRef(false); // Holding the space bar moves the canvas.
  const step = settings.snap === 'on' ? Number(settings['grid-size']) : 0;

  // Every node says how large it is after it is drawn. They are put in together.
  const measured = useRef({ sizes: {}, news: new Map() });
  const [, redraw] = useState(0);
  if (measured.current.news.size) measured.current = { sizes: { ...measured.current.sizes, ...Object.fromEntries(measured.current.news) }, news: new Map() };
  const { sizes } = measured.current;
  const onMeasure = useCallback((id, size) => {
    const { sizes: known, news } = measured.current;
    const next = size.rows ? size : { ...size, rows: {} }; // The title of a group box has no rows.
    if (isSameSize(news.get(id) || known[id], next)) return;
    news.set(id, next);
    if (news.size === 1) redraw((n) => n + 1);
  }, []);

  const all = live?.id ? resized(live.x === undefined ? items : items.map((i) => (i.id === live.id ? { ...i, x: live.x, y: live.y } : i)), live.id, live.w, live.h) : live && 'dx' in live ? changeAt(items, pathTo(items, [...selected][0]) || [], (list) => moved(list, selected, live.dx, live.dy)) : items;
  /** What a group box reaches around. A node that is dragged out of one doesn't pull it along. */
  const going = live && 'dx' in live ? withInside(items, selected) : null;
  const boxes = all.filter(isBox).map((i) => {
    const own = (i.nodes || NONE).map((id) => all.find((o) => o.id === id)).filter(Boolean);
    const isHeld = going && !going.has(i.id) && own.some((o) => !going.has(o.id));
    const cards = own.filter((o) => !isHeld || !going.has(o.id)).map((o) => ({ ...cornerOf(o), w: sizes[o.id]?.w || widthOf(o), h: sizes[o.id]?.h || o.h }));
    const head = sizes[`box:${i.id}`]?.h;
    return { box: i, key: i.id, head, ...reachOf(i, cards, { head, step }) };
  });
  const mover = going && live.mover && all.find((i) => i.id === live.mover);
  const over = mover && isNode(mover) ? boxes.findLast((b) => b.box.kind === 'group' && !going.has(b.key) && isInside(b, { x: cornerOf(mover).x + (sizes[mover.id]?.w || mover.w) / 2, y: cornerOf(mover).y + (sizes[mover.id]?.h || mover.h) / 2 }))?.key : null;
  const { parts, numbers } = useMemo(() => partsOf(all), [all]);
  const marks = useMemo(() => { const on = new Map(); all.forEach((i) => { if (i.on) on.set(i.on, [...(on.get(i.on) || []), i]); }); return on; }, [all]);
  const known = useMemo(() => new Map(all.map((i) => [i.id, i])), [all]);
  const deep = useMemo(() => new Map(allOf(items).map((o) => [o.item.id, o])), [items]);
  const flags = useMemo(() => new Map([...deep.values()].filter(({ item: i }) => i.kind === 'part' || isNode(i)).map(({ item, key }) => [item.id, flagOf(flow, key)]).concat(items.filter((i) => i.fromPin && known.get(i.from)?.kind !== 'collage').map((i) => [`${i.from}/${i.fromPin}`, nodeOf(flow, `${i.from}/${i.fromPin}`) ? flagOf(flow, `${i.from}/${i.fromPin}`) : 'todo']))), [items, flow, deep]);
  const isFound = (i) => !found || [found.own, found.inside].some((f) => (f.has ? f.has(deep.get(i.id)?.key) : false));
  /** Whether a list item fades while you search: when something else in the list was found, and not the node as a whole. */
  const isMissed = (part, holder) => Boolean(found) && !found.own.has(holder) && !found.own.has(deep.get(part.id)?.key);
  const dotOf = (i) => { if (!i.forApproval && !i.approved) return null; const place = deep.has(i.id) && locate(flow, deep.get(i.id).key); const state = place && approvalState(place.graph, place.id); return state && (state.isApproved ? 'approved' : 'open'); };
  /** What collages and the combine and split nodes for them show: the pictures of image nodes, with what is marked on them there. */
  const views = useMemo(() => new Map([...setsIn(all)].map(([id, pictures]) => {
    const tiles = pictures.map((picture) => {
      const { owner, list } = picture;
      const rows = partsFor(picture).map((part, k) => ({ part, number: `${picture.n}.${k + 1}`, flag: flags.get(part.id) || 'todo', dot: flags.has(part.id) ? dotOf(part) : null, department: part.department && part.department !== owner.department ? part.department : null, isMissed: isMissed(part, id) && !found.own.has(deep.get(owner.id)?.key) }));
      return { picture, rows, flag: flags.get(owner.id) || 'todo', marks: list.filter((m) => m.kind === 'mark' && m.on === owner.id), remarks: list.filter((m) => m.kind === 'remark' && m.on === owner.id) };
    });
    return [id, { tiles, collage: { ...known.get(id), pictures } }];
  })), [all, known, flags, found]);
  const loose = useMemo(() => looseIn(flow).filter((l) => !(l.id.endsWith(' out') && all.some((w) => w.kind === 'wire' && w.from === l.from))), [flow, all]);
  const pinFlags = useMemo(() => new Map([...flags, ...[...views].flatMap(([id, { tiles }]) => tiles.flatMap((t) => [[`${id}/${t.picture.id}`, t.flag], ...t.rows.map((r) => [`${id}/${r.part.id}`, r.flag])]))]), [flags, views]);
  const wires = useMemo(() => wiresOf(all, sizes, { flags: pinFlags, loose }), [all, sizes, pinFlags, loose]);
  /** The node on this board that something is in, or nothing when it is on the board itself. */
  const holderOf = (id) => deep.get(id)?.path[0] || null;
  const lit = useMemo(() => (focused ? connectedTo(items, focused, holderOf(focused)) : null), [items, focused, deep]);
  const holds = (set, id) => Boolean(id) && views.get(set)?.tiles.some((t) => t.picture.id === id || t.rows.some((r) => r.part.id === id) || t.marks.some((m) => m.id === id) || t.remarks.some((m) => m.id === id));
  const showsLit = (id) => Boolean(focused) && Boolean(holds(id, focused));
  const now = useRef(null);
  now.current = { items, sizes, view, boxes };

  const rectOf = (i) => (isBox(i) ? now.current.boxes.find((b) => b.key === i.id) : isNode(i) ? { ...cornerOf(i), w: now.current.sizes[i.id]?.w || i.w, h: now.current.sizes[i.id]?.h || i.h } : i);
  /** Fits these in view, or everything. What is on a picture counts as its node. */
  const frame = (ids = null) => {
    const loose = now.current.items.filter((i) => isNode(i) || isBox(i) || (i.kind === 'stroke' && !i.on));
    const few = ids && loose.filter((i) => ids.has(i.id) || [...ids].some((id) => holderOf(id) === i.id) || now.current.items.some((o) => o.on === i.id && ids.has(o.id)));
    fit((few?.length ? few : loose).map(rectOf));
  };
  const isFramed = useRef(false);
  useLayoutEffect(() => {
    if (isFramed.current || items.some((i) => isNode(i) && !sizes[i.id])) return;
    isFramed.current = true;
    frame();
  });

  const openMenu = (p, pulled = null) => {
    const { clientWidth: W, clientHeight: H } = box.current;
    setMenu({ x: clamp(p.x, 8, Math.max(8, W - 218)), y: clamp(p.y, 8, Math.max(8, H - 400)), spot: toWorld(p), wire: pulled });
  };
  const openFlags = useCallback((id, rect) => {
    const from = box.current.getBoundingClientRect();
    setFlagMenu({ id, x: clamp(rect.right - from.left - 160, 8, Math.max(8, from.width - 168)), y: clamp(rect.bottom - from.top + 4, 8, Math.max(8, from.height - (window.innerWidth <= 760 ? 300 : 244))) });
  }, []);
  const openDepartments = useCallback((id, rect) => {
    const from = box.current.getBoundingClientRect();
    setDepartmentMenu({ id, x: clamp(rect.left - from.left, 8, Math.max(8, from.width - 218)), y: clamp(rect.bottom - from.top + 4, 8, Math.max(8, from.height - 260)) });
  }, []);
  const latest = useRef(null);
  latest.current = { onOpen, onChooseTask, onRename, onDrawFor, onApprove, onGo, onAddPictures, onNext, onVersion, onMoment, onCopy };
  const drawFor = useCallback((...said) => latest.current.onDrawFor(...said), []);
  const addPictures = useCallback((id) => latest.current.onAddPictures(id), []);
  const chooseTask = useCallback((...said) => latest.current.onChooseTask(...said), []);
  const renameIt = useCallback((id) => latest.current.onRename(id), []);
  const open = useCallback((id) => latest.current.onOpen(id), []);
  const next = useCallback((id) => latest.current.onNext(id), []);
  const moment = useCallback((id, time) => latest.current.onMoment(id, time), []);
  const version = useCallback((id) => latest.current.onVersion(id), []);
  const copy = useCallback((text) => latest.current.onCopy(text), []);
  const approve = useCallback((...said) => latest.current.onApprove(...said), []);
  const go = useCallback((place) => latest.current.onGo(place.id), []);
  /** Its own department first, or null, and then those of its list. */
  const departmentsOf = (i) => { const own = i.department || null; return [own, ...departmentIdsOf(flow, i.id).filter((d) => d !== own)]; };
  const isThere = (i) => flags.has(i.id);
  const isDrawn = ['free', 'line'].includes(pen.shape) && !tool; // By hand, point by point.
  const middle = () => ({ x: box.current.clientWidth / 2, y: box.current.clientHeight / 2 });
  useImperativeHandle(ref, () => ({
    frame,
    /** The middle of what you see, or where the mouse is. */
    spot: (atMouse = false) => toWorld((atMouse && mouse.current) || middle()),
    openMenu: () => openMenu(mouse.current || { x: middle().x - 105, y: middle().y - 60 }),
    isHovered: () => Boolean(mouse.current),
    /** How large the nodes are, and the titles of group boxes. */
    sizes: () => ({ sizes: { ...now.current.sizes, ...Object.fromEntries(now.current.boxes.map((b) => [b.key, { w: b.w, h: b.h }])) }, heads: Object.fromEntries(now.current.boxes.map((b) => [b.key, b.head])) }),
    rectOf: (id) => { const i = now.current.items.find((o) => o.id === id); return i && rectOf(i); },
    cancel: () => { press.current = null; setLive(null); setWire(null); setMenu(null); setFlagMenu(null); setDepartmentMenu(null); },
    /** Everything as it is on screen now, to make one picture of. */
    snapshot: () => ({ box: box.current, view: now.current.view, wires }),
  }));
  useEffect(() => {
    const onKey = (e) => {
      if (e.code !== 'Space' || e.target.closest?.('input, textarea, select, button, dialog')) return;
      e.preventDefault();
      isSpace.current = e.type === 'keydown';
      box.current?.classList.toggle('is-moving', isSpace.current);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); };
  }, []);

  // ---- Wires ----

  /** What a pulled wire would land on, as { id, side }: the closest pin, or else the node under the pointer. */
  const targetAt = (e, from) => {
    const p = toWorld(local(e));
    const own = known.get(from.id)?.on || from.id;
    let best = null;
    let least = settings.reach / view.z;
    for (const item of all) {
      if ((!isNode(item) && item.kind !== 'part') || (item.on || item.id) === own) continue;
      for (const pin of pinsOf(item, known, sizes)) { const d = Math.hypot(pin.x - p.x, pin.y - p.y); if (d < least) { least = d; best = pin; } }
    }
    if (best) return best;
    const id = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-node]')?.dataset.item;
    return id ? { id } : null;
  };
  const finishWire = (e, pulled) => {
    const target = targetAt(e, pulled.from);
    setWire(null);
    if (target) onConnect(pulled.from, target);
    else openMenu(local(e), pulled);
  };

  // ---- Pressing and dragging ----

  /** A pointer as a spot on a picture, in the same numbers as what is marked on it. */
  const onPicture = (e, { el, area }) => {
    const r = el.getBoundingClientRect();
    return { x: area.x + ((e.clientX - r.left) * area.w) / r.width, y: area.y + ((e.clientY - r.top) * area.h) / r.height };
  };
  const begin = (e, p) => {
    const at = (name) => e.target.closest(`[data-${name}]`)?.dataset[name];
    if (e.button === 1 || isSpace.current) return { type: 'pan', view, isForced: true };
    if (tool) {
      const el = e.target.closest('[data-picture]');
      const image = el && deep.get(el.dataset.picture)?.item;
      return { type: 'pan', view, isTool: true, image, spot: image && onPicture(e, { el, area: image }) };
    }
    if (isMarking) {
      const el = e.target.closest('[data-picture]');
      // A press next to the picture stops, but not one on another picture of the same collage.
      if (el?.dataset.picture !== markOn) return { type: 'pan', view, isAway: !(el && holds(e.target.closest('[data-node]').dataset.item, markOn)) };
      const image = deep.get(markOn).item;
      const on = { el, area: image };
      const spot = onPicture(e, on);
      return { type: 'mark', on, image, from: spot, points: [spot.x, spot.y] };
    }
    if (at('port')) {
      const pulled = readPin(at('port'));
      const from = pinsOf(known.get(pulled.id), known, sizes).find((pin) => isSamePin(pin, pulled));
      if (from) { setWire({ from, at: toWorld(p), target: null }); return { type: 'wire' }; }
    }
    const grab = at('grab');
    if (grab === 'resize') { const rect = boxes.find((b) => b.key === at('box')); return { type: 'resize', item: { ...rect.box, x: rect.x, y: rect.y, w: rect.w, h: rect.h } }; }
    if (at('handle')) return { type: 'resize', item: items.find((i) => i.id === at('handle')) };
    const row = !at('list') && e.target.closest('.flag, .row-pen, .picture-name') && at('row');
    if (row) { if (!selected.has(row)) onSelect(new Set([row])); return { type: 'flag', id: row, node: at('item') }; }
    const id = at('item') || (grab === 'move' && at('box'));
    if (!id) return { type: 'pan', view, boxId: at('box') };
    const number = at('number');
    const isAdd = Boolean(at('list')) && { on: at('list') };
    const tile = e.target.closest('[data-tile]'); // What is marked there can have another size than where it is from.
    const by = tile && ['mark', 'remark'].includes(deep.get(id)?.item.kind) ? (view.z * deep.get(at('picture')).item.w) / tile.getBoundingClientRect().width : 1;
    if (!selected.has(id) && !e.shiftKey && !number && !isAdd) onSelect(new Set([id]));
    return { type: 'move', id, number, isAdd, scale: by, isAdding: e.shiftKey, was: selected.has(id) };
  };

  const onPointerDown = (e) => {
    isHandled.current = false;
    if (e.target.closest('.menu, .scrim')) return;
    if (writing) { e.preventDefault(); document.activeElement?.blur?.(); return; }
    // A video has buttons of its own.
    if (!isMarking && !tool && e.button === 0 && !wire && !isSpace.current && e.target.closest('video, iframe')) { const id = e.target.closest('[data-item]').dataset.item; if (!selected.has(id)) onSelect(new Set([id])); return; }
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size > 1) { press.current = { type: 'pinch' }; setLive(null); if (!wire?.sticky) setWire(null); return; }
    if (e.button > 1) return;
    if (e.button === 1 || isMarking || e.target.closest('[data-port]')) e.preventDefault();
    if (typing) document.activeElement?.blur?.();
    // The second press of a wire that hangs on the pointer.
    press.current = wire?.sticky ? { type: 'pan', view, start: p } : { ...begin(e, p), start: p };
  };
  const onPointerMove = (e) => {
    const p = local(e);
    if (e.pointerType === 'mouse') mouse.current = p;
    const pr = press.current;
    if (wire && (!pr || pr.type === 'wire')) setWire({ ...wire, at: toWorld(p), target: targetAt(e, wire.from) });
    if (!pr || !pointers.current.has(e.pointerId)) return;
    if (pr.type === 'pinch') { pinch(e, p); return; }
    pointers.current.set(e.pointerId, p);
    if (!pr.isDrag && Math.hypot(p.x - pr.start.x, p.y - pr.start.y) > (pr.type === 'mark' ? 1 : DRAG_START)) { pr.isDrag = true; box.current.setPointerCapture(e.pointerId); }
    if (!pr.isDrag) return;
    if (pr.type === 'flag') {
      // The pin is on the edge of the status. From far away a finger can't tell them apart, so pulling here pulls the wire.
      const pins = pinsOf(known.get(pr.id) || known.get(pr.node), known, sizes);
      const from = known.has(pr.id) ? pins[0] : pins.find((pin) => pin.pin === pr.id);
      if (from) { pr.type = 'wire'; setWire({ from, at: toWorld(p), target: null }); }
    }
    const [dx, dy] = [(p.x - pr.start.x) / view.z, (p.y - pr.start.y) / view.z];
    if (pr.type === 'pan') setView({ ...pr.view, x: pr.view.x + p.x - pr.start.x, y: pr.view.y + p.y - pr.start.y });
    if (pr.type === 'mark') {
      if (isDrawn) {
        const steps = e.nativeEvent.getCoalescedEvents?.() || [];
        (steps.length ? steps : [e]).forEach((s) => { const at = onPicture(s, pr.on); pr.points.push(at.x, at.y); });
        setLive({ on: pr.image.id, points: pr.points.slice() });
      } else if (pen.shape === 'arrow') {
        const at = onPicture(e, pr.on);
        pr.points = [pr.from.x, pr.from.y, at.x, at.y];
        setLive({ on: pr.image.id, points: pr.points });
      } else if (pen.shape !== 'text') {
        pr.rect = rectBetween(pr.from, onPicture(e, pr.on), pr.image, e.shiftKey);
        setLive({ on: pr.image.id, shape: { kind: 'mark', shape: pen.shape, points: outlineOf(pen.shape, pr.rect) } });
      }
    }
    if (pr.type === 'move') {
      if ((pr.number || pr.isAdd) && !selected.has(pr.id)) onSelect(new Set([pr.id]));
      const item = deep.get(pr.id)?.item;
      if (!item || item.kind === 'wire') return;
      // The corner of the node goes to the grid. Alt moves freely.
      const land = step && !e.altKey && (isNode(item) || isBox(item)) ? (v, by) => toGrid(v + by, step) - v : (v, by) => by;
      const corner = cornerOf(item);
      pr.by = [land(corner.x, dx * pr.scale), land(corner.y, dy * pr.scale)];
      setLive({ dx: pr.by[0], dy: pr.by[1], mover: items.some((i) => i.id === pr.id) ? pr.id : null });
    }
    if (pr.type === 'resize') {
      const { item } = pr;
      const snap = (v) => (step && !e.altKey ? toGrid(v, step) : v);
      if (isBox(item)) { const least = smallest(item.kind); setLive({ id: item.id, x: item.x, y: item.y, w: Math.max(least.w, snap(item.x + item.w + dx) - item.x), h: Math.max(least.h, snap(item.y + item.h + dy) - item.y) }); } else if (item.kind === 'mark') setLive({ id: item.id, w: Math.max(LEAST, item.w + dx), h: Math.max(LEAST, item.h + dy) });
      else setLive({ id: item.id, w: Math.max(['collage', 'gather'].includes(item.kind) ? 200 : hasList(item) ? 120 : 140, ['image', 'video'].includes(item.kind) ? item.w * Math.max((item.w + dx) / item.w, (item.h + dy) / item.h) : item.w + dx) });
    }
  };
  const onPointerUp = (e) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const pr = press.current;
    if (pr?.type === 'pinch') { if (!pointers.current.size) press.current = null; return; }
    press.current = null;
    if (!pr) return;
    setLive(null);
    if (e.type === 'pointercancel') { setWire(null); return; }
    if (wire?.sticky) { isHandled.current = true; if (!pr.isDrag) finishWire(e, wire); return; }
    // A click on a pin, rather than a drag, leaves the wire hanging until the next click.
    if (pr.type === 'wire') { if (pr.isDrag) finishWire(e, wire); else setWire({ ...wire, sticky: true }); }
    if (pr.type === 'mark' && pen.shape === 'text') { isHandled.current = true; setWriting({ image: pr.image, spot: pr.from, ...pr.start }); } else if (pr.type === 'mark' && pr.isDrag) onDrawn(isDrawn || pen.shape === 'arrow' ? pr.points : null, pr.rect, pr.image);
    if (pr.isTool) { if (!pr.isDrag) { isHandled.current = true; onTool(pr.image || null, pr.spot); } return; }
    if (pr.type === 'pan' && !pr.isDrag && !pr.isForced) { if (pr.boxId && !e.shiftKey) onSelect(new Set([pr.boxId])); else if (pr.isAway) onMark(false); else if (!e.shiftKey) onSelect(new Set()); }
    if (pr.type === 'move') {
      if (pr.by) onMove(...pr.by, mover && isNode(mover) ? { into: over || null } : null);
      else if (pr.number) show(pr.number);
      else if (pr.isAdd) { isHandled.current = true; onAddItem(pr.isAdd.on); }
      else if (pr.isAdding) { const next = new Set(selected); if (pr.was) next.delete(pr.id); else next.add(pr.id); onSelect(next); } else onSelect(new Set([pr.id]));
    }
    if (pr.type === 'resize' && live?.id) onResize(live.id, live.w, live.h, live.x === undefined ? null : { x: live.x, y: live.y, around: pr.item.kind === 'group' ? items.filter((i) => isNode(i) && !boxes.some((b) => b.box.nodes?.includes(i.id))).filter((i) => { const r = rectOf(i); return isInside({ x: live.x, y: live.y, w: live.w, h: live.h }, { x: r.x + r.w / 2, y: r.y + r.h / 2 }); }).map((i) => i.id) : [] });
  };

  /** Lights up an item with what it is connected to, and brings all of that in view when some of it is not. */
  const show = (id) => {
    onFocus(id);
    if (id === focused) return;
    const lights = connectedTo(items, id, holderOf(id));
    const { clientWidth: W, clientHeight: H } = box.current;
    const isAway = ({ x, y, w, h }) => { const [a, b] = [(x + w / 2) * view.z + view.x, (y + h / 2) * view.z + view.y]; return a < 0 || b < 0 || a > W || b > H; };
    if (items.some((i) => lights.has(i.id) && isNode(i) && isAway(rectOf(i)))) frame(new Set(items.filter((i) => isNode(i) && lights.has(i.id)).map((i) => i.id)));
  };
  const onDoubleClick = (e) => {
    if (isMarking || tool || e.target.closest('video, iframe, .overview, .swatch-tile, .version-pill, .link-open, .time-strip, .row-time, [data-port], [data-list], .flag, .label, .row-pen, .open-inside, .picture-name, .task-choice, .merged, .menu, .scrim')) return;
    const at = (name) => e.target.closest(`[data-${name}]`)?.dataset[name];
    if (at('number')) { onRename(at('number')); return; }
    if (at('grab') && at('box')) { onRename(at('box')); return; }
    const there = deep.get(at('item'))?.item;
    if (!there) openMenu(local(e));
    else if (there.kind === 'collage' && !e.target.closest('[data-title]')) onOpen(there.id);
    else if (there.kind === 'text' && !there.on && !e.target.closest('[data-title]')) onType(there.id);
    else if (!isEnd(there)) onRename(there.of || there.id);
  };

  const landing = wire?.target && pinsOf(known.get(wire.target.id), known, sizes).find((pin) => isSamePin(pin, wire.target));
  const refused = wire?.target && wireProblem(items, ...inOrder(known, wire.from, wire.target));
  /** Whether a new node comes before or after the pin that a wire is pulled from. */
  const place = menu?.wire && (inOrder(known, menu.wire.from, { id: ' ' })[0].id === ' ' ? 'before' : 'after');
  /** The wires into a combine node, those from higher up first. */
  const pinsInto = (id) => { const from = (w) => known.get(w.from); const y = (w) => { const node = known.get(from(w)?.on) || from(w); return node ? cornerOf(node).y + (sizes[node.id]?.rows[w.fromPin || w.from] ?? sizes[node.id]?.rows[`pic ${w.fromPin}`] ?? 0) : 0; }; return all.filter((w) => w.kind === 'wire' && w.to === id).sort((a, b) => y(a) - y(b)).map((w) => w.id).join(' '); };
  const chosen = selected.size === 1 ? [...selected][0] : null;
  return (
    <div ref={box} className={`board concept grid-${settings.grid}${isMarking || tool ? ' is-marking' : ''}${found ? ' is-searching' : ''}${isOver ? ' is-over' : ''}${wire ? ' is-wiring' : ''}${live && 'dx' in live && step * view.z >= 5 ? ' is-snapping' : ''}`} role="application" aria-label="Concept graph" tabIndex={0}
      style={{ '--x': `${view.x}px`, '--y': `${view.y}px`, '--grid': `${120 * (view.z < 0.25 ? 5 : 1) * view.z}px`, '--step': `${step * view.z}px` }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onPointerLeave={() => { mouse.current = null; }} onDoubleClick={onDoubleClick} onTouchEnd={(e) => { if (isHandled.current && e.cancelable) e.preventDefault(); isHandled.current = false; }}
      onDragOver={(e) => { e.preventDefault(); if (!isOver) setOver(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); const node = e.target.closest('[data-node]')?.dataset.item; onFiles([...e.dataTransfer.files], toWorld(local(e)), null, known.get(node)?.kind === 'collage' ? node : null); }}>
      <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        {boxes.map((b) => <Box key={b.key} item={b} isSelected={selected.has(b.key)} isTarget={over === b.key} canResize={selected.size === 1 && selected.has(b.key)} onMeasure={onMeasure} />)}
        <Wires wires={wires} selected={selected} lit={lit} />
        {all.some((i) => i.kind === 'stroke' && !i.on) && <svg className="concept-marks is-loose" aria-hidden="true">{all.map((i) => i.kind === 'stroke' && !i.on && <Mark key={i.id} item={i} isDim={Boolean(lit)} />)}</svg>}
        {all.map((i) => isNode(i) && (
          <ConceptNode key={i.id} item={i} marks={marks.get(i.id) || NONE} parts={parts.get(i.id) || NONE} isSelected={selected.has(i.id)} isDim={(Boolean(lit) && !lit.has(i.id) && !showsLit(i.id)) || (!isEnd(i) && !isFound(i))} partMisses={(parts.get(i.id) || NONE).map((p) => isMissed(p, i.id))}
            isTarget={wire?.target?.id === i.id} isRefused={wire?.target?.id === i.id && Boolean(refused)}
            chosen={marks.get(i.id)?.some((m) => m.id === chosen) || (hasPictures(i) && holds(i.id, chosen)) ? chosen : null} focused={marks.get(i.id)?.some((m) => m.id === focused) || showsLit(i.id) ? focused : null}
            canResize={selected.size === 1 && !isMarking} live={live && (live.on === i.id || holds(i.id, live.on)) ? live : null} pen={live?.on && (live.on === i.id || hasPictures(i)) ? pen : null} view={views.get(i.id)} showsLit={showsLit(i.id)} drawingOn={isMarking && holds(i.id, markOn) ? markOn : null} partNumbers={(parts.get(i.id) || NONE).map((p) => numbers.get(p.id))} isTyping={typing === i.id}
            flag={flags.get(i.id) || 'todo'} partFlags={(parts.get(i.id) || NONE).map((p) => flags.get(p.id) || 'todo')} reason={isEnd(i) || !flags.has(i.id) ? null : cutReason(flow, i.id)} waiting={isEnd(i) || !flags.has(i.id) ? '' : needs(flow, i.id).join(', ')} dot={isThere(i) ? dotOf(i) : null} partDots={(parts.get(i.id) || NONE).map((p) => (isThere(p) ? dotOf(p) : null))} departments={isWork(i) && isThere(i) ? departmentsOf(i) : NONE} partDepartments={(parts.get(i.id) || NONE).map((p) => (p.department && p.department !== i.department ? p.department : null))}
            flow={isHub(i) ? flow : null} pins={i.kind === 'combine' ? pinsInto(i.id) : ''} task={i.task ? tasks?.get(i.task) : undefined} onOpen={open} onChooseTask={chooseTask} onRename={renameIt} onDepartment={openDepartments} onApprove={approve} onGo={go} onFlag={openFlags} onDraw={drawFor} onAddPictures={addPictures} onNext={next} onVersion={version} onMoment={moment} onCopy={copy} onTyped={onTyped} onMeasure={onMeasure} />
        ))}
        {all.map((i) => selected.has(i.id) && i.kind === 'stroke' && !i.on && <div key={i.id} className="concept-chosen" style={{ left: i.x, top: i.y, width: i.w, height: i.h }} />)}
        {wire && (
          <svg className="wires wires-front" aria-hidden="true">
            <path className={`wire-pull${refused ? ' is-refused' : ''}`} d={curveOf(wire.from, landing || wire.at)} />
            {landing && <circle className={`wire-snap${refused ? ' is-refused' : ''}`} cx={landing.x} cy={landing.y} r="11" />}
          </svg>
        )}
      </div>
      {writing && <Writer at={writing} color={pen.color} size={Math.max(14, letters(pen.width) * view.z)} onDone={(text) => { setWriting(null); if (text.trim()) onDrawn(null, null, writing.image, { text: text.trim(), spot: writing.spot }); }} />}
      {settings.map === 'on' && !isMarking && !tool && box.current && boxes.length + all.filter(isNode).length > 2 && <Overview view={view} box={box.current} rects={[...boxes.map((b) => ({ ...b, id: b.key, isBox: true, color: b.box.color })), ...all.filter((i) => isNode(i)).map((i) => ({ id: i.id, ...cornerOf(i), w: sizes[i.id]?.w || widthOf(i), h: sizes[i.id]?.h || i.h, color: isEnd(i) ? '#d8d8d8' : flags.has(i.id) && !isHub(i) ? `var(--${flags.get(i.id)})` : 'var(--todo)' }))]}
        onGo={(at) => setView({ ...view, x: box.current.clientWidth / 2 - at.x * view.z, y: box.current.clientHeight / 2 - at.y * view.z })} />}
      {departmentMenu && flags.has(departmentMenu.id) && (
        <DepartmentMenu x={departmentMenu.x} y={departmentMenu.y} graph={flow} id={departmentMenu.id} onClose={() => setDepartmentMenu(null)} onPick={(department) => { onDepartment(departmentMenu.id, department); setDepartmentMenu(null); }} />
      )}
      {flagMenu && flags.has(flagMenu.id) && (
        <PopMenu x={flagMenu.x} y={flagMenu.y} label="Mark concept as" className="flag-menu" onClose={() => setFlagMenu(null)}>
          <FlagChoices role="menuitemradio" parts="items" {...locate(flow, deep.get(flagMenu.id).key)} onPick={(flag) => { onFlag(flagMenu.id, flag); setFlagMenu(null); }} />
        </PopMenu>
      )}
      {menu && (
        <PopMenu x={menu.x} y={menu.y} label="Add a node" className="add-menu" onClose={() => setMenu(null)}>
          {NODES.filter((n) => !menu.wire || !isBox({ kind: n.id })).map(({ id, icon, name, hint, off }) => <button key={id} role="menuitem" disabled={Boolean(off?.[place])} onClick={() => { const { spot, wire: pulled } = menu; setMenu(null); onAdd(id, spot, pulled?.from); }}><Icon name={icon} /><span>{name}<small>{off?.[place] || hint}</small></span></button>)}
        </PopMenu>
      )}
    </div>
  );
}
