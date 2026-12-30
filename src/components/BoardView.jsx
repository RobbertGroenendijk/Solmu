import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { find, flagOf, linkAt, nodeOf, locate, pathOf, wireFor, statusOf, wireProblem } from '../lib/graph.js';
import { isInside, smallest } from '../lib/boxes.js';
import { toGrid } from '../lib/layout.js';
import { HEAD, buildScene } from '../lib/scene.js';
import { isLit } from '../lib/search.js';
import { WIDTHS, arrowSize, drawArrow, drawWire } from '../lib/wires.js';
import { CHARTS, TRIGGERS } from '../config.js';
import { departments } from '../lib/departments.js';
import AddMenu from './AddMenu.jsx';
import Box from './Box.jsx';
import { DepartmentMenu } from './Department.jsx';
import { FlagChoices } from './FlagPicker.jsx';
import { TriggerMenu } from './Notify.jsx';
import PopMenu from './PopMenu.jsx';
import { ChartMenu } from './Visualiser.jsx';
import TaskCard, { FrameBack, FrameHead } from './TaskCard.jsx';

const ZOOM = [0.15, 2];
const DRAG_START = 5; // Pixels a pointer travels before a press becomes a drag.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const isSameSize = (a, b) => {
  if (!a || a.w !== b.w || a.h !== b.h || a.more !== b.more) return false;
  const ports = Object.keys(b.ports);
  return ports.length === Object.keys(a.ports).length && ports.every((id) => a.ports[id]?.x === b.ports[id].x && a.ports[id].y === b.ports[id].y);
};

/** All wires. They only change with the scene and the selection, not while the canvas moves. */
const Wires = memo(function Wires({ scene, between, byStatus, chosen, chosenKey, frames }) {
  const isNear = (key) => chosenKey && (key === chosenKey || key.startsWith(`${chosenKey}/`) || (chosenKey.startsWith(`${key}/`) && !frames.has(key)));
  return (
    <svg className="wires" aria-hidden="true">
      {scene.loose.map((line) => {
        const { d, arrow } = between(line) || {};
        // The start of a board is not a task, so it has no status to show.
        const flag = byStatus && nodeOf(line.graph, line.source).kind !== 'start' ? ` wire-${flagOf(line.graph, line.source)}` : '';
        return d && <g key={line.id} className={`is-loose${flag}`}><path className="wire-line" d={d} />{arrow && <path className="wire-arrow" d={arrow} />}</g>;
      })}
      {scene.wires.map((line) => {
        const { d, arrow } = between(line) || {};
        if (!d) return null;
        const met = byStatus ? ` wire-${flagOf(line.graph, line.wire.from)}` : { done: ' is-met', cut: ' is-cut' }[statusOf(line.graph, line.wire.from)] || '';
        const near = isNear(line.from.key) || isNear(line.to.key) ? ' is-near' : '';
        return (
          <g key={line.id} className={`wire${met}${near}${chosen === line ? ' is-selected' : ''}`} data-wire={line.id}>
            <path className="wire-hit" d={d} />
            <path className="wire-line" d={d} />
            {arrow && <path className="wire-arrow" d={arrow} />}
          </g>
        );
      })}
    </svg>
  );
});

/** The canvas: pan, zoom, move nodes and pull wires. */
export default function BoardView({ ref, graph, expanded, settings, step, selected, folds, lit, onFold, onSelect, onMove, onMoveBox, onResizeBox, onEditBox, onConnect, onAdd, onRemoveWire, onInsertChart, onChart, onFlag, onDepartment, onTrigger, onApprove, onSendNotice, onGo, onAddSubTask, onEnter, onMessage }) {
  const box = useRef(null);
  const [view, setView] = useState({ x: 0, y: 0, z: 1 });
  // Every card says how large it is after it is drawn. On a large board that is a thousand at once, so they are put in together.
  const measured = useRef({ sizes: {}, news: new Map() });
  const [, redraw] = useState(0);
  if (measured.current.news.size) measured.current = { sizes: { ...measured.current.sizes, ...Object.fromEntries(measured.current.news) }, news: new Map() };
  const { sizes } = measured.current;
  const scene = useMemo(() => buildScene(graph, { expanded, sizes, step, space: settings.space }), [graph, expanded, sizes, step, settings.space]);
  const chosenKey = selected?.type === 'node' ? selected.key : null;
  const [moving, setMoving] = useState(null); // { key, x, y } while a card is dragged, or { boxKey, x, y, dx, dy, nodes } or { boxKey, w, h } for a box
  const [wire, setWire] = useState(null); // { key, side, at, sticky } while a wire is pulled
  const [menu, setMenu] = useState(null); // { x, y, world, wire }
  const [flagMenu, setFlagMenu] = useState(null); // { x, y, key }
  const [departmentMenu, setDepartmentMenu] = useState(null); // The same.
  const [triggerMenu, setTriggerMenu] = useState(null); // The same.
  const [chartMenu, setChartMenu] = useState(null); // The same.
  const pointers = useRef(new Map());
  const press = useRef(null);
  const swallowClick = useRef(false);
  const mouse = useRef(null);
  const framed = useRef(false);

  const now = useRef({});
  now.current = { view, sizes, scene, wire, scrolling: settings.wheel };

  const onMeasure = useCallback((id, size) => {
    const { sizes: known, news } = measured.current;
    if (isSameSize(news.get(id) || known[id], size)) return;
    news.set(id, size);
    if (news.size === 1) redraw((n) => n + 1);
  }, []);

  const local = (e) => {
    const r = box.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toWorld = (p, v = now.current.view) => ({ x: (p.x - v.x) / v.z, y: (p.y - v.y) / v.z });

  const zoomAt = (p, factor) => setView((v) => {
    const z = clamp(v.z * factor, ...ZOOM);
    return { z, x: p.x - ((p.x - v.x) * z) / v.z, y: p.y - ((p.y - v.y) * z) / v.z };
  });

  /** Fits the cards and frames with these keys in view, or everything. A row counts as its card. */
  const frame = useCallback((keys, minZoom = ZOOM[0]) => {
    const { scene: { cards, frames }, sizes: s } = now.current;
    const boxes = [...cards.filter((c) => s[c.key]).map((c) => ({ ...c, w: s[c.key].w, h: s[c.key].h })), ...frames, ...now.current.scene.boxes.map((b) => ({ ...b, key: `box:${b.key}` }))]
      .filter((n) => !keys || keys.some((k) => k === n.key || (k.startsWith(`${n.key}/`) && !frames.includes(n))));
    if (!boxes.length) return;
    const left = Math.min(...boxes.map((n) => n.x));
    const top = Math.min(...boxes.map((n) => n.y));
    const width = Math.max(...boxes.map((n) => n.x + n.w)) - left;
    const height = Math.max(...boxes.map((n) => n.y + n.h)) - top;
    const { clientWidth: W, clientHeight: H } = box.current;
    const pad = W < 700 ? 24 : 56;
    const z = clamp(Math.min((W - pad * 2) / width, (H - pad * 2) / height), minZoom, 1);
    // When it does not fit, start at the left, where the board starts.
    const x = width * z > W - pad * 2 + 1 ? pad - left * z : (W - width * z) / 2 - left * z;
    setView({ z, x, y: (H - height * z) / 2 - top * z });
  }, []);

  const shownAs = useRef(expanded);
  useLayoutEffect(() => {
    if (shownAs.current !== expanded) framed.current = false;
    shownAs.current = expanded;
    if (framed.current || scene.cards.some((c) => !sizes[c.key])) return;
    framed.current = true;
    // With all boards shown the point is to see everything, so only a phone starts at a readable size.
    const isPhone = box.current.clientWidth < 700;
    frame(null, expanded ? (isPhone ? 0.45 : undefined) : isPhone ? 0.6 : 0.3);
  }, [sizes, scene, expanded, frame]);

  // A new card that ends up out of sight is brought into view.
  const known = useRef(null);
  useEffect(() => {
    const before = known.current;
    known.current = new Set(scene.cards.map((c) => c.key));
    const added = before && shownAs.current === expanded && scene.cards.filter((c) => !before.has(c.key));
    if (added?.length !== 1 || !(expanded || graph.auto)) return;
    const [card] = added;
    const { clientWidth: W, clientHeight: H } = box.current;
    setView((v) => {
      const left = v.x + card.x * v.z;
      const top = v.y + card.y * v.z;
      const x = clamp(left, 20, Math.max(20, W - 284 * v.z));
      const y = clamp(top, 20, Math.max(20, H - 110 * v.z));
      return x === left && y === top ? v : { ...v, x: v.x + x - left, y: v.y + y - top };
    });
  }, [scene, expanded, graph.auto]);

  const openMenu = (p, pending = null) => {
    const { clientWidth: W, clientHeight: H } = box.current;
    setMenu({ x: clamp(p.x, 8, Math.max(8, W - 218)), y: clamp(p.y, 8, Math.max(8, H - (window.innerWidth > 760 ? 215 : 260))), world: toWorld(p), wire: pending });
  };

  useImperativeHandle(ref, () => ({
    frame,
    /** The nodes of the open graph, where they are on screen now. */
    placed: () => now.current.scene.placed,
    /** The same for the boxes of the open graph: { id: { x, y, w, h } }. */
    boxes: () => Object.fromEntries(now.current.scene.boxes.filter((b) => b.graph === graph).map(({ box: { id }, x, y, w, h }) => [id, { x, y, w, h }])),
    /** The group box at a spot on the board. */
    groupAt: (at) => groupAt(at)?.box.id,
    /** The middle of the screen, or where the mouse is, as a spot on the board. */
    spot: () => toWorld(mouse.current || { x: box.current.clientWidth / 2, y: box.current.clientHeight / 2 }),
    openMenu: () => {
      const { clientWidth: W, clientHeight: H } = box.current;
      openMenu(mouse.current || { x: W / 2 - 105, y: H / 2 - 60 });
    },
    isHovered: () => Boolean(mouse.current),
    removeSelectedWire: () => {
      const line = scene.wires.find((w) => w.id === selected?.id);
      if (line) onRemoveWire(pathOf(line.graph), line.wire.id);
    },
    cancel: () => { setWire(null); setMenu(null); setFlagMenu(null); setDepartmentMenu(null); setTriggerMenu(null); setChartMenu(null); },
  }));

  // Collapsing a card makes auto layout place everything again. The card itself stays where it was on screen.
  const anchor = useRef(null);
  const fold = useCallback((key, isFolded) => {
    const { scene: { cards: all } } = now.current;
    const card = all.find((c) => c.key === key);
    if (!card) return;
    anchor.current = { key, x: card.x, y: card.y, until: Date.now() + 400 };
    onFold(card.node.key, isFolded);
  }, [onFold]);
  useLayoutEffect(() => {
    const was = anchor.current;
    const card = was && scene.cards.find((c) => c.key === was.key);
    if (!card || Date.now() > was.until || (card.x === was.x && card.y === was.y)) return;
    anchor.current = { ...was, x: card.x, y: card.y };
    setView((v) => ({ ...v, x: v.x + (was.x - card.x) * v.z, y: v.y + (was.y - card.y) * v.z }));
  }, [scene]);

  const openFlag = useCallback((key, rect) => {
    const r = box.current.getBoundingClientRect();
    setFlagMenu({
      key,
      x: clamp(rect.right - r.left - 160, 8, Math.max(8, r.width - 168)),
      // Below the flag, or above it when there is no room.
      y: rect.bottom - r.top + 262 > r.height ? Math.max(8, rect.top - r.top - 260) : rect.bottom - r.top + 4,
    });
  }, []);

  /** Below a label on a card, or higher when a menu of this height does not fit. */
  const under = (rect, height) => {
    const r = box.current.getBoundingClientRect();
    return { x: clamp(rect.left - r.left, 8, Math.max(8, r.width - 218)), y: clamp(rect.bottom - r.top + 4, 8, Math.max(8, r.height - height - 20)) };
  };
  const openDepartment = useCallback((key, rect) => setDepartmentMenu({ key, ...under(rect, (departments().length + 1) * (window.innerWidth > 760 ? 32 : 40)) }), []);
  const openTriggers = useCallback((key, rect) => setTriggerMenu({ key, ...under(rect, TRIGGERS.length * 46) }), []);
  const openCharts = useCallback((key, rect, view, at) => setChartMenu({ key, view, at, ...under(rect, CHARTS.length * 46) }), []);

  useEffect(() => {
    const el = box.current;
    const onWheel = (e) => {
      if (e.target.closest('.menu, .scrim')) return;
      e.preventDefault();
      const lines = e.deltaMode === 1 ? 18 : 1;
      // Pinching on a trackpad arrives as scrolling with Ctrl.
      if (now.current.scrolling === 'move' && !e.ctrlKey && !e.metaKey) {
        const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
        setView((v) => ({ ...v, x: v.x - dx * lines, y: v.y - dy * lines }));
        return;
      }
      zoomAt(local(e), Math.exp(-e.deltaY * lines * (e.ctrlKey ? 0.01 : 0.0014)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const cards = useMemo(() => new Map(scene.cards.map((c) => [c.key, c])), [scene]);
  const frames = useMemo(() => new Map(scene.frames.map((f) => [f.key, f])), [scene]);
  const place = useCallback((c) => (moving?.key === c.key ? moving : moving?.nodes?.has(c.key) ? { x: c.x + moving.dx, y: c.y + moving.dy } : c), [moving]);
  const placeBox = (b) => (moving?.boxKey === b.key ? { ...b, ...moving } : b);
  /** The group box at a spot, the last one on top. */
  const groupAt = (at) => scene.boxes.findLast((b) => b.box.kind === 'group' && b.graph === graph && isInside(b, at));
  const middleOf = (item, key) => ({ x: item.x + (sizes[key]?.w || 264) / 2, y: item.y + Math.min(sizes[key]?.h || 160, 120) / 2 });
  const over = moving?.key && !expanded ? groupAt(middleOf(moving, moving.key))?.key : null; // Where a dragged card would go in.
  /** Where a port is. Work that is folded away or inside a closed card shares the port of what holds it. */
  const portAt = useCallback((key, side, pin) => {
    const f = frames.get(key);
    if (f) return { x: side === 'in' ? f.x : f.x + f.w, y: f.y + HEAD / 2 };
    const ids = key.split('/');
    const card = ids.map((_, i) => cards.get(ids.slice(0, i + 1).join('/'))).find(Boolean);
    const size = card && sizes[card.key];
    if (!size) return null;
    const within = ids.slice(card.key.split('/').length);
    const port = size.ports[`${card.key}|${side}|${pin}`]
      || (pin && (card.node.kind === 'combine' || linkAt(card.graph, pin)) && size.more && { x: side === 'in' ? 0 : size.w, y: size.more })
      || size.ports[`${within.length ? `${card.key}/${within[0]}` : card.key}|${side}`]
      || (within.length && size.more && { x: side === 'in' ? 0 : size.w, y: size.more })
      || size.ports[`${card.key}|${side}`];
    const { x, y } = place(card);
    return port && { x: x + port.x, y: y + port.y };
  }, [cards, frames, sizes, place]);

  /** The task under the pointer. The frames a wire starts in are the background there. */
  const overAt = (e, w) => {
    const over = document.elementFromPoint(e.clientX, e.clientY);
    const key = over?.closest('[data-key]')?.dataset.key || over?.closest('[data-node]')?.dataset.node;
    return key && key !== w.key && !w.key.startsWith(`${key}/`) ? key : null;
  };

  /** What a pulled wire would land on, as { key, pin }: the closest port, or else the task under the pointer. */
  const targetAt = (e, w) => {
    const side = w.side === 'out' ? 'in' : 'out';
    const p = toWorld(local(e));
    let best = null;
    let distance = settings.reach / view.z;
    const ports = scene.cards.flatMap((c) => Object.keys(sizes[c.key]?.ports || {}));
    for (const id of [...ports, ...scene.frames.map((f) => `${f.key}|${side}`)]) {
      const [key, s, pin] = id.split('|');
      if (s !== side || key === w.key) continue;
      const at = portAt(key, side, pin);
      const d = Math.hypot(at.x - p.x, at.y - p.y);
      if (d < distance) { best = { key, pin: linkAt(graph, pin) && pin }; distance = d; }
    }
    const over = !best && overAt(e, w);
    return best || (over ? { key: over } : null);
  };

  /** The wire that a pulled one would make, and why it can't be made, if so. */
  const madeBy = (w, target) => {
    const made = wireFor(graph, ...(w.side === 'out' ? [w, target] : [target, w]));
    return { made, problem: made ? wireProblem(made.graph, made.from, made.to) : 'This can only be wired to a task on this board.' };
  };

  const finishWire = (e, w) => {
    const target = targetAt(e, w);
    setWire(null);
    if (target) {
      const { made, problem } = madeBy(w, target);
      if (problem) onMessage(problem);
      else onConnect(made);
    } else if (!document.elementFromPoint(e.clientX, e.clientY)?.closest('.node')) {
      openMenu(local(e), w);
    }
  };

  const onPointerDown = (e) => {
    if (e.target.closest('.menu, .scrim, .wire-actions')) return;
    swallowClick.current = false;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 2) {
      press.current = { type: 'pinch' };
      setMoving(null);
      setWire(null);
      return;
    }
    if (pointers.current.size > 2 || (e.button !== 0 && e.button !== 1)) return;
    const port = e.button === 0 && e.target.closest('[data-port]');
    if (port && !wire) {
      const [key, side, pin] = port.dataset.port.split('|');
      e.preventDefault();
      setWire({ key, side, pin, at: toWorld(p), target: null });
      press.current = { type: 'wire', start: p };
      return;
    }
    const on = e.button === 0 ? e.target : null;
    const key = on?.closest('[data-key]')?.dataset.key || on?.closest('[data-node]')?.dataset.node;
    const card = cards.get(on?.closest('[data-node]')?.dataset.node);
    const boxKey = on?.closest('[data-box]')?.dataset.box;
    const boxItem = scene.boxes.find((b) => b.key === boxKey && b.graph === graph);
    if (boxItem && !expanded && on.closest('[data-grab]')) {
      press.current = { type: on.closest('[data-grab]').dataset.grab, start: p, item: boxItem, boxId: boxItem.box.id };
      return;
    }
    // With boards shown in place everything has its spot, so dragging a card moves the view.
    press.current = card && !expanded
      ? { type: 'node', start: p, card, key }
      : { type: 'pan', start: p, view, key, boxId: boxItem?.box.id, wireId: on?.closest('[data-wire]')?.dataset.wire };
    if (e.button === 1) e.preventDefault();
  };

  const onPointerMove = (e) => {
    const p = local(e);
    if (e.pointerType === 'mouse') mouse.current = p;
    const before = pointers.current.get(e.pointerId);
    const pr = press.current;
    if (pr?.type === 'pinch' && before) {
      const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
      if (!other) return;
      const gap = (q) => Math.max(20, Math.hypot(q.x - other.x, q.y - other.y));
      const mid = { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 };
      setView((v) => ({ ...v, x: v.x + (p.x - before.x) / 2, y: v.y + (p.y - before.y) / 2 }));
      zoomAt(mid, gap(p) / gap(before));
      pointers.current.set(e.pointerId, p);
      return;
    }
    if (before) pointers.current.set(e.pointerId, p);
    if (pr && !pr.dragging && before && Math.hypot(p.x - pr.start.x, p.y - pr.start.y) > DRAG_START) {
      pr.dragging = true;
      swallowClick.current = true;
      box.current.setPointerCapture(e.pointerId);
    }
    if (wire && (!pr || pr.type === 'wire')) {
      setWire({ ...wire, at: toWorld(p), target: targetAt(e, wire) });
    } else if (pr?.dragging && pr.type === 'pan') {
      setView({ ...pr.view, x: pr.view.x + p.x - pr.start.x, y: pr.view.y + p.y - pr.start.y });
    } else if (pr?.dragging && ['node', 'move', 'resize'].includes(pr.type)) {
      const land = step && !e.altKey ? (v) => toGrid(v, step) : Math.round; // Alt moves freely.
      const [dx, dy] = [(p.x - pr.start.x) / view.z, (p.y - pr.start.y) / view.z];
      if (pr.type === 'move') {
        const [x, y] = [land(pr.item.x + dx), land(pr.item.y + dy)];
        setMoving({ boxKey: pr.item.key, x, y, dx: x - pr.item.x, dy: y - pr.item.y, nodes: new Set(pr.item.box.nodes) });
        return;
      }
      if (pr.type === 'resize') {
        const least = smallest(pr.item.box.kind);
        setMoving({ boxKey: pr.item.key, w: Math.max(least.w, land(pr.item.x + pr.item.w + dx) - pr.item.x), h: Math.max(least.h, land(pr.item.y + pr.item.h + dy) - pr.item.y) });
        return;
      }
      setMoving({
        key: pr.card.key,
        x: land(pr.card.x + (p.x - pr.start.x) / view.z),
        y: land(pr.card.y + (p.y - pr.start.y) / view.z),
      });
    }
  };

  const onPointerUp = (e) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const pr = press.current;
    if (pr?.type === 'pinch') {
      swallowClick.current = true;
      if (!pointers.current.size) press.current = null;
      return;
    }
    press.current = null;
    if (!pr) return;
    if (e.type === 'pointercancel') { setMoving(null); setWire(null); return; }

    if (pr.type === 'wire') {
      // A click on a port, rather than a drag, leaves the wire hanging until the next click.
      if (pr.dragging) finishWire(e, wire);
      else setWire({ ...wire, sticky: true });
    } else if (wire?.sticky && !pr.dragging) {
      swallowClick.current = true;
      finishWire(e, wire);
    } else if (pr.type === 'move' || pr.type === 'resize') {
      if (pr.dragging && moving) {
        if (pr.type === 'move') onMoveBox(pr.boxId, moving);
        else {
          // What the new size reaches around, goes in.
          const rect = { ...pr.item, ...moving };
          onResizeBox(pr.boxId, { x: rect.x, y: rect.y, w: rect.w, h: rect.h }, pr.item.box.kind === 'group' ? scene.cards.filter((c) => isInside(rect, middleOf(c, c.key))).map((c) => c.key) : []);
        }
        setMoving(null);
      }
      onSelect({ type: 'box', id: pr.boxId });
    } else if (pr.type === 'node') {
      if (pr.dragging && moving) {
        onMove(moving.key, moving.x, moving.y, groupAt(middleOf(moving, moving.key))?.box.id || null);
        setMoving(null);
      }
      onSelect({ type: 'node', key: pr.key });
    } else if (!pr.dragging) {
      if (pr.key) onSelect({ type: 'node', key: pr.key });
      else onSelect(pr.wireId ? { type: 'wire', id: pr.wireId } : pr.boxId ? { type: 'box', id: pr.boxId } : null);
    }
  };

  const onDoubleClick = (e) => {
    if (e.target.closest('.menu, .scrim, .flag, .label, .send-notice, .merged-source, a, .task-inside, [data-port], .add-task, .fold')) return;
    const grabbed = e.target.closest('[data-grab]') && e.target.closest('[data-box]');
    if (grabbed) { onEditBox(grabbed.dataset.box); return; }
    const card = e.target.closest('.node, .frame');
    if (card) {
      if (card.matches('.node-work, .node-merge, .frame')) onEnter(e.target.closest('[data-key]')?.dataset.key || card.dataset.node);
    } else if (!e.target.closest('[data-wire], .wire-actions')) openMenu(local(e));
  };

  const pick = (type) => {
    onAdd(type, { x: Math.round(menu.world.x), y: Math.round(menu.world.y) }, menu.wire);
    setMenu(null);
  };

  const start = wire && portAt(wire.key, wire.side, wire.pin);
  const landing = wire?.target && portAt(wire.target.key, wire.side === 'out' ? 'in' : 'out', wire.target.pin);
  const end = landing || wire?.at;
  const refused = wire?.target && madeBy(wire, wire.target).problem;
  const width = WIDTHS[settings['wire-width']];
  const between = useCallback((line) => {
    const a = portAt(line.from.key, line.from.side, line.from.pin);
    const b = portAt(line.to.key, line.to.side, line.to.pin);
    return a && b && { a, b, d: drawWire(a, b, settings.wires), arrow: settings.arrows !== 'off' && drawArrow(a, b, settings.wires, settings.arrows, arrowSize(width)) };
  }, [portAt, settings.wires, settings.arrows, width]);
  const chosen = selected?.type === 'wire' && scene.wires.find((w) => w.id === selected.id);
  const middle = chosen && between(chosen);

  return (
    <div ref={box} className={`board${wire ? ' is-wiring' : ''}${lit ? ' is-searching' : ''}${moving && step * view.z >= 5 ? ' is-snapping' : ''} grid-${settings.grid} descriptions-${settings.descriptions}${settings.time === 'off' ? ' no-time' : ''}${settings.needs === 'off' ? ' no-needs' : ''}`} role="application" aria-label="Tasks" tabIndex={0}
      style={{ '--x': `${view.x}px`, '--y': `${view.y}px`, '--grid': `${120 * view.z}px`, '--step': `${step * view.z}px` }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onPointerLeave={() => { mouse.current = null; }} onDoubleClick={onDoubleClick}
      onClickCapture={(e) => { if (swallowClick.current) { e.stopPropagation(); swallowClick.current = false; } }}>
      <div className="world" style={{ '--wire': `${width}px`, transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        {scene.boxes.map((b) => (
          <Box key={b.key} item={placeBox(b)} isSelected={b.graph === graph && selected?.type === 'box' && selected.id === b.box.id} isTarget={over === b.key} canResize={!expanded && !b.isFit} onMeasure={onMeasure} />
        ))}
        {scene.frames.map((f) => <FrameBack key={f.key} item={f} isDim={Boolean(lit) && !isLit(lit, f.key)} selected={chosenKey === f.key} onAddSubTask={onAddSubTask} />)}
        <Wires scene={scene} between={between} byStatus={settings['wire-color'] === 'status'} chosen={chosen} chosenKey={chosenKey} frames={frames} />
        {scene.frames.map((f) => <FrameHead key={f.key} item={f} isDim={Boolean(lit) && !isLit(lit, f.key)} onOpenFlag={openFlag} onOpenDepartment={openDepartment} onEnter={onEnter} />)}
        {scene.cards.map((c) => (
          <TaskCard key={c.key} graph={c.graph} node={c.node} id={c.key} x={place(c).x} y={place(c).y} pins={c.pins} lit={lit}
            isFolded={folds[c.node.key] ?? settings.cards === 'collapsed'} onFold={fold}
            selected={chosenKey === c.key || chosenKey?.startsWith(`${c.key}/`) ? chosenKey : null}
            onMeasure={onMeasure} onOpenFlag={openFlag} onOpenDepartment={openDepartment} onOpenTriggers={openTriggers} onOpenCharts={openCharts} onSendNotice={onSendNotice} onApprove={onApprove} onGo={onGo} onAddSubTask={onAddSubTask} onEnter={onEnter} />
        ))}
        {start && end && (
          <svg className="wires wires-front" aria-hidden="true">
            <path className={`wire-pull${refused ? ' is-refused' : ''}`} d={wire.side === 'out' ? drawWire(start, end, settings.wires) : drawWire(end, start, settings.wires)} />
            {landing && <circle className={`wire-snap${refused ? ' is-refused' : ''}`} cx={landing.x} cy={landing.y} r="11" />}
          </svg>
        )}
        {middle && (
          <div className="wire-actions" style={{ left: (middle.a.x + middle.b.x) / 2, top: (middle.a.y + middle.b.y) / 2, '--unzoom': 1 / view.z }}>
            {find(chosen.graph, chosen.wire.to).kind !== 'notify' && pathOf(chosen.graph).length >= pathOf(graph).length && (
              <button onClick={() => onInsertChart(pathOf(chosen.graph), chosen.wire.id, { x: (middle.a.x + middle.b.x) / 2 - 132, y: (middle.a.y + middle.b.y) / 2 - 26 })}>Insert visualiser</button>
            )}
            <button onClick={() => onRemoveWire(pathOf(chosen.graph), chosen.wire.id)}>Remove wire</button>
          </div>
        )}
      </div>
      {flagMenu && find(graph, flagMenu.key) && (
        <PopMenu x={flagMenu.x} y={flagMenu.y} label="Mark task as" className="flag-menu" onClose={() => setFlagMenu(null)}>
          <FlagChoices role="menuitemradio" {...locate(graph, flagMenu.key)} onPick={(flag) => { onFlag(flagMenu.key, flag); setFlagMenu(null); }} />
        </PopMenu>
      )}
      {departmentMenu && find(graph, departmentMenu.key) && (
        <DepartmentMenu x={departmentMenu.x} y={departmentMenu.y} {...locate(graph, departmentMenu.key)} onClose={() => setDepartmentMenu(null)}
          onPick={(department) => { onDepartment(departmentMenu.key, department); setDepartmentMenu(null); }} />
      )}
      {triggerMenu && find(graph, triggerMenu.key) && (
        <TriggerMenu x={triggerMenu.x} y={triggerMenu.y} when={find(graph, triggerMenu.key).when} onClose={() => setTriggerMenu(null)} onToggle={(id) => onTrigger(triggerMenu.key, id)} />
      )}
      {chartMenu && find(graph, chartMenu.key) && (
        <ChartMenu x={chartMenu.x} y={chartMenu.y} view={chartMenu.view} onClose={() => setChartMenu(null)} onPick={(view) => { onChart(chartMenu.key, view, chartMenu.at); setChartMenu(null); }} />
      )}
      {menu && <AddMenu side={menu.wire?.side} x={menu.x} y={menu.y} onPick={pick} onClose={() => setMenu(null)} />}
    </div>
  );
}
