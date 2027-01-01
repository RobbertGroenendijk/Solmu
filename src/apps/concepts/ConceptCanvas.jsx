import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DepartmentMenu } from '../../components/Department.jsx';
import { FlagChoices } from '../../components/FlagPicker.jsx';
import { Icon } from '../../components/Icons.jsx';
import PopMenu from '../../components/PopMenu.jsx';
import { approvalState } from '../../lib/approval-tasks.js';
import { cutReason, departmentIdsOf, flagOf, locate, needs, nodeOf } from '../../lib/graph.js';
import { toGrid } from '../../lib/layout.js';
import { clamp, useCanvas } from '../../lib/useCanvas.js';
import ConceptNode from './ConceptNode.jsx';
import { Mark } from './pieces.jsx';
import { partsFor, setsIn } from './sets.js';
import { connectedTo, cornerOf, hasList, hasPictures, isEnd, isHub, isNode, partsOf } from './cards.js';
import { inOrder, looseIn, wireProblem } from './flow.js';
import { LEAST, moved, outlineOf, rectBetween, resized } from './items.js';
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
  { id: 'approval', icon: 'approval', name: 'Approval node', hint: 'Waits until the right people approve' },
  { id: 'request', icon: 'request', name: 'Task request node', hint: 'Asks for a task in the task graph' },
  { id: 'merge', icon: 'merge', name: 'Merge node', hint: 'Follows concepts elsewhere, without a wire', off: { after: 'Nothing can come before it' } },
  { id: 'combine', icon: 'combine', name: 'Combine node', hint: 'Turns many wires into one' },
  { id: 'split', icon: 'split', name: 'Split node', hint: 'Gives each item in a list its own wire', off: { before: 'Wire an image node into it first' } },
]; // off is why one can't go before or after what a wire is pulled from.
const NONE = [];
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
 * typing: the id of the text node that is being typed in, or null.
 */
export default function ConceptCanvas({ ref, items, flow, isMarking, markOn, pen, settings, selected, focused, typing, onSelect, onFocus, onRename, onMove, onResize, onMark, onAddItem, onDrawFor, onDrawn, onConnect, onAdd, onTyped, onType, onFlag, onDepartment, onApprove, onGo, onAddPictures, onNext, onOpen, onFiles, tasks, onChooseTask }) {
  const { box, view, setView, pointers, local, toWorld, fit, pinch } = useCanvas({ limits: ZOOM, scrolling: settings.wheel });
  const press = useRef(null);
  const isHandled = useRef(false); // Whether a tap opened something. The click that a phone sends after it would press what is there now.
  const [live, setLive] = useState(null); // { on, points } or { on, shape } while marking, { dx, dy } while moving, { id, w, h } while resizing
  const [wire, setWire] = useState(null); // { from, at, target, sticky } while a wire is pulled. from is a pin
  const [menu, setMenu] = useState(null); // { x, y, spot, wire }
  const [flagMenu, setFlagMenu] = useState(null); // { x, y, id }
  const [departmentMenu, setDepartmentMenu] = useState(null); // The same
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
    if (isSameSize(news.get(id) || known[id], size)) return;
    news.set(id, size);
    if (news.size === 1) redraw((n) => n + 1);
  }, []);

  const all = live?.id ? resized(items, live.id, live.w, live.h) : live && 'dx' in live ? changeAt(items, pathTo(items, [...selected][0]) || [], (list) => moved(list, selected, live.dx, live.dy)) : items;
  const { parts, numbers } = useMemo(() => partsOf(all), [all]);
  const marks = useMemo(() => { const on = new Map(); all.forEach((i) => { if (i.on) on.set(i.on, [...(on.get(i.on) || []), i]); }); return on; }, [all]);
  const known = useMemo(() => new Map(all.map((i) => [i.id, i])), [all]);
  const deep = useMemo(() => new Map(allOf(items).map((o) => [o.item.id, o])), [items]);
  const flags = useMemo(() => new Map([...deep.values()].filter(({ item: i }) => i.kind === 'part' || isNode(i)).map(({ item, key }) => [item.id, flagOf(flow, key)]).concat(items.filter((i) => i.fromPin && known.get(i.from)?.kind !== 'collage').map((i) => [`${i.from}/${i.fromPin}`, nodeOf(flow, `${i.from}/${i.fromPin}`) ? flagOf(flow, `${i.from}/${i.fromPin}`) : 'todo']))), [items, flow, deep]);
  const dotOf = (i) => { if (!i.forApproval && !i.approved) return null; const place = deep.has(i.id) && locate(flow, deep.get(i.id).key); const state = place && approvalState(place.graph, place.id); return state && (state.isApproved ? 'approved' : 'open'); };
  /** What collages and the combine and split nodes for them show: the pictures of image nodes, with what is marked on them there. */
  const views = useMemo(() => new Map([...setsIn(all)].map(([id, pictures]) => {
    const tiles = pictures.map((picture) => {
      const { owner, list } = picture;
      const rows = partsFor(picture).map((part, k) => ({ part, number: `${picture.n}.${k + 1}`, flag: flags.get(part.id) || 'todo', dot: flags.has(part.id) ? dotOf(part) : null, department: part.department && part.department !== owner.department ? part.department : null }));
      return { picture, rows, flag: flags.get(owner.id) || 'todo', marks: list.filter((m) => m.kind === 'mark' && m.on === owner.id) };
    });
    return [id, { tiles, collage: { ...known.get(id), pictures } }];
  })), [all, known, flags]);
  const loose = useMemo(() => looseIn(flow).filter((l) => !(l.id.endsWith(' out') && all.some((w) => w.kind === 'wire' && w.from === l.from))), [flow, all]);
  const pinFlags = useMemo(() => new Map([...flags, ...[...views].flatMap(([id, { tiles }]) => tiles.flatMap((t) => [[`${id}/${t.picture.id}`, t.flag], ...t.rows.map((r) => [`${id}/${r.part.id}`, r.flag])]))]), [flags, views]);
  const wires = useMemo(() => wiresOf(all, sizes, { flags: pinFlags, loose }), [all, sizes, pinFlags, loose]);
  /** The node on this board that something is in, or nothing when it is on the board itself. */
  const holderOf = (id) => deep.get(id)?.path[0] || null;
  const lit = useMemo(() => (focused ? connectedTo(items, focused, holderOf(focused)) : null), [items, focused, deep]);
  const holds = (set, id) => Boolean(id) && views.get(set)?.tiles.some((t) => t.picture.id === id || t.rows.some((r) => r.part.id === id) || t.marks.some((m) => m.id === id));
  const showsLit = (id) => Boolean(focused) && Boolean(holds(id, focused));
  const now = useRef(null);
  now.current = { items, sizes, view };

  const rectOf = (i) => (isNode(i) ? { ...cornerOf(i), w: now.current.sizes[i.id]?.w || i.w, h: now.current.sizes[i.id]?.h || i.h } : i);
  /** Fits these in view, or everything. What is on a picture counts as its node. */
  const frame = (ids = null) => {
    const loose = now.current.items.filter((i) => isNode(i) || (i.kind === 'stroke' && !i.on));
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
  latest.current = { onOpen, onChooseTask, onRename, onDrawFor, onApprove, onGo, onAddPictures, onNext };
  const drawFor = useCallback((...said) => latest.current.onDrawFor(...said), []);
  const addPictures = useCallback((id) => latest.current.onAddPictures(id), []);
  const chooseTask = useCallback((...said) => latest.current.onChooseTask(...said), []);
  const renameIt = useCallback((id) => latest.current.onRename(id), []);
  const open = useCallback((id) => latest.current.onOpen(id), []);
  const next = useCallback((id) => latest.current.onNext(id), []);
  const approve = useCallback((...said) => latest.current.onApprove(...said), []);
  const go = useCallback((place) => latest.current.onGo(place.id), []);
  /** Its own department first, or null, and then those of its list. */
  const departmentsOf = (i) => { const own = i.department || null; return [own, ...departmentIdsOf(flow, i.id).filter((d) => d !== own)]; };
  const isThere = (i) => flags.has(i.id);
  const isDrawn = ['free', 'line'].includes(pen.shape); // By hand, point by point.
  const middle = () => ({ x: box.current.clientWidth / 2, y: box.current.clientHeight / 2 });
  useImperativeHandle(ref, () => ({
    frame,
    /** The middle of what you see, or where the mouse is. */
    spot: (atMouse = false) => toWorld((atMouse && mouse.current) || middle()),
    openMenu: () => openMenu(mouse.current || { x: middle().x - 105, y: middle().y - 60 }),
    isHovered: () => Boolean(mouse.current),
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
    if (at('handle')) return { type: 'resize', item: items.find((i) => i.id === at('handle')) };
    const row = !at('list') && e.target.closest('.flag, .row-pen, .picture-name') && at('row');
    if (row) { if (!selected.has(row)) onSelect(new Set([row])); return { type: 'flag', id: row, node: at('item') }; }
    const id = at('item');
    if (!id) return { type: 'pan', view };
    const number = at('number');
    const isAdd = Boolean(at('list')) && { on: at('list') };
    const tile = e.target.closest('[data-tile]'); // What is marked there can have another size than where it is from.
    const by = tile && deep.get(id)?.item.kind === 'mark' ? (view.z * deep.get(at('picture')).item.w) / tile.getBoundingClientRect().width : 1;
    if (!selected.has(id) && !e.shiftKey && !number && !isAdd) onSelect(new Set([id]));
    return { type: 'move', id, number, isAdd, scale: by, isAdding: e.shiftKey, was: selected.has(id) };
  };

  const onPointerDown = (e) => {
    isHandled.current = false;
    if (e.target.closest('.menu, .scrim')) return;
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
      } else {
        pr.rect = rectBetween(pr.from, onPicture(e, pr.on), pr.image, e.shiftKey);
        setLive({ on: pr.image.id, shape: { kind: 'mark', shape: pen.shape, points: outlineOf(pen.shape, pr.rect) } });
      }
    }
    if (pr.type === 'move') {
      if ((pr.number || pr.isAdd) && !selected.has(pr.id)) onSelect(new Set([pr.id]));
      const item = deep.get(pr.id)?.item;
      if (!item || item.kind === 'wire') return;
      // The corner of the node goes to the grid. Alt moves freely.
      const land = step && !e.altKey && isNode(item) ? (v, by) => toGrid(v + by, step) - v : (v, by) => by;
      const corner = cornerOf(item);
      pr.by = [land(corner.x, dx * pr.scale), land(corner.y, dy * pr.scale)];
      setLive({ dx: pr.by[0], dy: pr.by[1] });
    }
    if (pr.type === 'resize') {
      const { item } = pr;
      if (item.kind === 'mark') setLive({ id: item.id, w: Math.max(LEAST, item.w + dx), h: Math.max(LEAST, item.h + dy) });
      else setLive({ id: item.id, w: Math.max(['collage', 'gather'].includes(item.kind) ? 200 : hasList(item) ? 120 : 140, item.kind === 'image' ? item.w * Math.max((item.w + dx) / item.w, (item.h + dy) / item.h) : item.w + dx) });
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
    if (pr.type === 'mark' && pr.isDrag) onDrawn(isDrawn ? pr.points : null, pr.rect, pr.image);
    if (pr.type === 'pan' && !pr.isDrag && !pr.isForced) { if (pr.isAway) onMark(false); else if (!e.shiftKey) onSelect(new Set()); }
    if (pr.type === 'move') {
      if (pr.by) onMove(...pr.by);
      else if (pr.number) show(pr.number);
      else if (pr.isAdd) { isHandled.current = true; onAddItem(pr.isAdd.on); }
      else if (pr.isAdding) { const next = new Set(selected); if (pr.was) next.delete(pr.id); else next.add(pr.id); onSelect(next); } else onSelect(new Set([pr.id]));
    }
    if (pr.type === 'resize' && live?.id) onResize(live.id, live.w, live.h);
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
    if (isMarking || e.target.closest('[data-port], [data-list], .flag, .label, .row-pen, .open-inside, .picture-name, .task-choice, .merged, .menu, .scrim')) return;
    const at = (name) => e.target.closest(`[data-${name}]`)?.dataset[name];
    if (at('number')) { onRename(at('number')); return; }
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
    <div ref={box} className={`board concept grid-${settings.grid}${isMarking ? ' is-marking' : ''}${isOver ? ' is-over' : ''}${wire ? ' is-wiring' : ''}${live && 'dx' in live && step * view.z >= 5 ? ' is-snapping' : ''}`} role="application" aria-label="Concept graph" tabIndex={0}
      style={{ '--x': `${view.x}px`, '--y': `${view.y}px`, '--grid': `${120 * (view.z < 0.25 ? 5 : 1) * view.z}px`, '--step': `${step * view.z}px` }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onPointerLeave={() => { mouse.current = null; }} onDoubleClick={onDoubleClick} onTouchEnd={(e) => { if (isHandled.current && e.cancelable) e.preventDefault(); isHandled.current = false; }}
      onDragOver={(e) => { e.preventDefault(); if (!isOver) setOver(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); const node = e.target.closest('[data-node]')?.dataset.item; onFiles([...e.dataTransfer.files], toWorld(local(e)), null, known.get(node)?.kind === 'collage' ? node : null); }}>
      <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        <Wires wires={wires} selected={selected} lit={lit} />
        {all.some((i) => i.kind === 'stroke' && !i.on) && <svg className="concept-marks is-loose" aria-hidden="true">{all.map((i) => i.kind === 'stroke' && !i.on && <Mark key={i.id} item={i} isDim={Boolean(lit)} />)}</svg>}
        {all.map((i) => isNode(i) && (
          <ConceptNode key={i.id} item={i} marks={marks.get(i.id) || NONE} parts={parts.get(i.id) || NONE} isSelected={selected.has(i.id)} isDim={Boolean(lit) && !lit.has(i.id) && !showsLit(i.id)}
            isTarget={wire?.target?.id === i.id} isRefused={wire?.target?.id === i.id && Boolean(refused)}
            chosen={marks.get(i.id)?.some((m) => m.id === chosen) || (hasPictures(i) && holds(i.id, chosen)) ? chosen : null} focused={marks.get(i.id)?.some((m) => m.id === focused) || showsLit(i.id) ? focused : null}
            canResize={selected.size === 1 && !isMarking} live={live && (live.on === i.id || holds(i.id, live.on)) ? live : null} pen={live?.on && (live.on === i.id || hasPictures(i)) ? pen : null} view={views.get(i.id)} showsLit={showsLit(i.id)} drawingOn={isMarking && holds(i.id, markOn) ? markOn : null} partNumbers={(parts.get(i.id) || NONE).map((p) => numbers.get(p.id))} isTyping={typing === i.id}
            flag={flags.get(i.id) || 'todo'} partFlags={(parts.get(i.id) || NONE).map((p) => flags.get(p.id) || 'todo')} reason={isEnd(i) || !flags.has(i.id) ? null : cutReason(flow, i.id)} waiting={isEnd(i) || !flags.has(i.id) ? '' : needs(flow, i.id).join(', ')} dot={isThere(i) ? dotOf(i) : null} partDots={(parts.get(i.id) || NONE).map((p) => (isThere(p) ? dotOf(p) : null))} departments={(hasList(i) || i.kind === 'text') && isThere(i) ? departmentsOf(i) : NONE} partDepartments={(parts.get(i.id) || NONE).map((p) => (p.department && p.department !== i.department ? p.department : null))}
            flow={isHub(i) ? flow : null} pins={i.kind === 'combine' ? pinsInto(i.id) : ''} task={i.task ? tasks?.get(i.task) : undefined} onOpen={open} onChooseTask={chooseTask} onRename={renameIt} onDepartment={openDepartments} onApprove={approve} onGo={go} onFlag={openFlags} onDraw={drawFor} onAddPictures={addPictures} onNext={next} onTyped={onTyped} onMeasure={onMeasure} />
        ))}
        {all.map((i) => selected.has(i.id) && i.kind === 'stroke' && !i.on && <div key={i.id} className="concept-chosen" style={{ left: i.x, top: i.y, width: i.w, height: i.h }} />)}
        {wire && (
          <svg className="wires wires-front" aria-hidden="true">
            <path className={`wire-pull${refused ? ' is-refused' : ''}`} d={curveOf(wire.from, landing || wire.at)} />
            {landing && <circle className={`wire-snap${refused ? ' is-refused' : ''}`} cx={landing.x} cy={landing.y} r="11" />}
          </svg>
        )}
      </div>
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
          {NODES.map(({ id, icon, name, hint, off }) => <button key={id} role="menuitem" disabled={Boolean(off?.[place])} onClick={() => { const { spot, wire: pulled } = menu; setMenu(null); onAdd(id, spot, pulled?.from); }}><Icon name={icon} /><span>{name}<small>{off?.[place] || hint}</small></span></button>)}
        </PopMenu>
      )}
    </div>
  );
}
