import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { GRID, arrange, locate, splitKey, statusOf, toGrid, wireProblem } from '../lib/graph.js';
import AddMenu from './AddMenu.jsx';
import { FlagMenu } from './FlagPicker.jsx';
import TaskCard from './TaskCard.jsx';

const ZOOM = [0.15, 2];
const DRAG_START = 5; // Pixels a pointer travels before a press becomes a drag.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function curve(a, b) {
  const bend = Math.max(36, Math.min(160, Math.abs(b.x - a.x) * 0.5));
  return `M${a.x} ${a.y}C${a.x + bend} ${a.y} ${b.x - bend} ${b.y} ${b.x} ${b.y}`;
}

/** The canvas: pan, zoom, move nodes and pull wires. */
export default function NetworkView({ ref, graph: source, snap, selected, onSelect, onMove, onConnect, onAdd, onRemoveWire, onFlag, onAddSubTask, onEnter, onMessage }) {
  const box = useRef(null);
  const [view, setView] = useState({ x: 0, y: 0, z: 1 });
  const [sizes, setSizes] = useState({});
  const graph = useMemo(() => (source.auto ? arrange(source, sizes, snap) : source), [source, sizes, snap]);
  const [moving, setMoving] = useState(null); // { id, x, y } while a node is dragged
  const [wire, setWire] = useState(null); // { key, side, at, sticky } while a wire is pulled
  const [menu, setMenu] = useState(null); // { x, y, world, wire }
  const [flagMenu, setFlagMenu] = useState(null); // { x, y, key }
  const pointers = useRef(new Map());
  const press = useRef(null);
  const swallowClick = useRef(false);
  const mouse = useRef(null);
  const framed = useRef(false);

  const now = useRef({});
  now.current = { view, sizes, graph, wire };

  const onMeasure = useCallback((id, size) => {
    setSizes((all) => (JSON.stringify(all[id]) === JSON.stringify(size) ? all : { ...all, [id]: size }));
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

  const frame = useCallback((ids, minZoom = ZOOM[0]) => {
    const { graph: g, sizes: s } = now.current;
    const nodes = g.nodes.filter((n) => (!ids || ids.includes(n.id)) && s[n.id]);
    if (!nodes.length) return;
    const left = Math.min(...nodes.map((n) => n.x));
    const top = Math.min(...nodes.map((n) => n.y));
    const width = Math.max(...nodes.map((n) => n.x + s[n.id].w)) - left;
    const height = Math.max(...nodes.map((n) => n.y + s[n.id].h)) - top;
    const { clientWidth: W, clientHeight: H } = box.current;
    const pad = W < 700 ? 24 : 56;
    const z = clamp(Math.min((W - pad * 2) / width, (H - pad * 2) / height), minZoom, 1);
    // When it does not fit, start at the left, where the request is.
    const x = width * z > W - pad * 2 + 1 ? pad - left * z : (W - width * z) / 2 - left * z;
    setView({ z, x, y: (H - height * z) / 2 - top * z });
  }, []);

  useLayoutEffect(() => {
    if (framed.current || graph.nodes.some((n) => !sizes[n.id])) return;
    framed.current = true;
    frame(null, box.current.clientWidth < 700 ? 0.6 : 0.4);
  }, [sizes, graph, frame]);

  // A node that auto layout puts out of sight is brought into view.
  const count = useRef(graph.nodes.length);
  useEffect(() => {
    const added = graph.nodes.length > count.current ? graph.nodes.at(-1) : null;
    count.current = graph.nodes.length;
    if (!added || !graph.auto) return;
    const { clientWidth: W, clientHeight: H } = box.current;
    setView((v) => {
      const left = v.x + added.x * v.z;
      const top = v.y + added.y * v.z;
      const x = clamp(left, 20, Math.max(20, W - 284 * v.z));
      const y = clamp(top, 20, Math.max(20, H - 110 * v.z));
      return x === left && y === top ? v : { ...v, x: v.x + x - left, y: v.y + y - top };
    });
  }, [graph]);

  const openMenu = (p, pending = null) => {
    const { clientWidth: W, clientHeight: H } = box.current;
    setMenu({ x: clamp(p.x, 8, Math.max(8, W - 218)), y: clamp(p.y, 8, Math.max(8, H - 400)), world: toWorld(p), wire: pending });
  };

  useImperativeHandle(ref, () => ({
    frame,
    /** The graph with its nodes where they are on screen now. */
    placed: () => now.current.graph,
    openMenu: () => {
      const { clientWidth: W, clientHeight: H } = box.current;
      openMenu(mouse.current || { x: W / 2 - 105, y: H / 2 - 190 });
    },
    isHovered: () => Boolean(mouse.current),
    cancel: () => { setWire(null); setMenu(null); setFlagMenu(null); },
  }));

  const openFlag = useCallback((key, rect) => {
    const r = box.current.getBoundingClientRect();
    setFlagMenu({
      key,
      x: clamp(rect.right - r.left - 160, 8, Math.max(8, r.width - 168)),
      // Below the flag, or above it when there is no room.
      y: rect.bottom - r.top + 262 > r.height ? Math.max(8, rect.top - r.top - 260) : rect.bottom - r.top + 4,
    });
  }, []);

  useEffect(() => {
    const el = box.current;
    const onWheel = (e) => {
      if (e.target.closest('.menu, .scrim')) return;
      e.preventDefault();
      const lines = e.deltaMode === 1 ? 18 : 1;
      zoomAt(local(e), Math.exp(-e.deltaY * lines * (e.ctrlKey ? 0.01 : 0.0014)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const place = (n) => (moving?.id === n.id ? moving : n);
  const portAt = (key, side) => {
    const node = graph.nodes.find((n) => n.id === splitKey(key).card);
    const size = node && sizes[node.id];
    const port = size && (size.ports[`${key}|${side}`] || (size.more && { x: side === 'in' ? 0 : size.w, y: size.more }));
    if (!port) return null;
    const { x, y } = place(node);
    return { x: x + port.x, y: y + port.y };
  };

  /** What a pulled wire would land on: the closest port, or else the task under the pointer. */
  const targetAt = (e, w) => {
    const side = w.side === 'out' ? 'in' : 'out';
    const p = toWorld(local(e));
    let best = null;
    let distance = 22 / view.z;
    for (const n of graph.nodes) {
      for (const id of Object.keys(sizes[n.id]?.ports || {})) {
        const [key, s] = id.split('|');
        if (s !== side || key === w.key) continue;
        const at = portAt(key, side);
        const d = Math.hypot(at.x - p.x, at.y - p.y);
        if (d < distance) { best = key; distance = d; }
      }
    }
    if (best) return best;
    const over = document.elementFromPoint(e.clientX, e.clientY);
    const key = over?.closest('[data-key]')?.dataset.key || over?.closest('[data-node]')?.dataset.node;
    return key && key !== w.key ? key : null;
  };

  const finishWire = (e, w) => {
    const target = targetAt(e, w);
    setWire(null);
    if (target) {
      const [from, to] = w.side === 'out' ? [w.key, target] : [target, w.key];
      const problem = wireProblem(graph, from, to);
      if (problem) onMessage(problem);
      else onConnect(from, to);
    } else if (!document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-node]')) {
      openMenu(local(e), w);
    }
  };

  const onPointerDown = (e) => {
    if (e.target.closest('.menu, .scrim, .wire-remove')) return;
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
      const [key, side] = port.dataset.port.split('|');
      e.preventDefault();
      setWire({ key, side, at: toWorld(p), target: null });
      press.current = { type: 'wire', start: p };
      return;
    }
    const nodeId = e.button === 0 && e.target.closest('[data-node]')?.dataset.node;
    const node = nodeId && graph.nodes.find((n) => n.id === nodeId);
    press.current = node
      ? { type: 'node', start: p, node, sub: splitKey(e.target.closest('[data-key]')?.dataset.key || '').sub }
      : { type: 'pan', start: p, view, wireId: e.button === 0 ? e.target.closest('[data-wire]')?.dataset.wire : null };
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
    } else if (pr?.dragging && pr.type === 'node') {
      const land = snap && !e.altKey ? toGrid : Math.round; // Alt moves freely.
      setMoving({
        id: pr.node.id,
        x: land(pr.node.x + (p.x - pr.start.x) / view.z),
        y: land(pr.node.y + (p.y - pr.start.y) / view.z),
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
    } else if (pr.type === 'node') {
      if (pr.dragging && moving) {
        onMove(moving.id, moving.x, moving.y);
        setMoving(null);
      }
      onSelect({ type: 'node', id: pr.node.id, sub: pr.sub });
    } else if (!pr.dragging) {
      onSelect(pr.wireId ? { type: 'wire', id: pr.wireId } : null);
    }
  };

  const onDoubleClick = (e) => {
    if (e.target.closest('.menu, .scrim, .flag, a, .task-inside, [data-port], .add-task, .fold')) return;
    const card = e.target.closest('.node');
    if (card) {
      if (card.classList.contains('node-work')) onEnter(e.target.closest('[data-key]')?.dataset.key || card.dataset.node);
    } else if (!e.target.closest('[data-wire], .wire-remove')) openMenu(local(e));
  };

  const pick = (department) => {
    onAdd(department, { x: Math.round(menu.world.x), y: Math.round(menu.world.y) }, menu.wire);
    setMenu(null);
  };

  const start = wire && portAt(wire.key, wire.side);
  const landing = wire?.target && portAt(wire.target, wire.side === 'out' ? 'in' : 'out');
  const end = landing || wire?.at;
  const refused = wire?.target
    && wireProblem(graph, ...(wire.side === 'out' ? [wire.key, wire.target] : [wire.target, wire.key]));
  // Tasks nobody wired up still start after the request and lead to the end. A faint line shows that.
  const loose = useMemo(() => {
    const [request, done] = ['request', 'done'].map((kind) => graph.nodes.find((n) => n.kind === kind).id);
    const linked = (end) => new Set(graph.wires.map((w) => splitKey(w[end]).card));
    const [starts, ends] = [linked('to'), linked('from')];
    return graph.nodes.filter((n) => n.kind === 'work').flatMap((n) => [
      ...(starts.has(n.id) ? [] : [{ id: `${n.id} in`, from: request, to: n.id }]),
      ...(ends.has(n.id) ? [] : [{ id: `${n.id} out`, from: n.id, to: done }]),
    ]);
  }, [graph]);
  const chosen = selected?.type === 'wire' && graph.wires.find((w) => w.id === selected.id);
  const middle = chosen && [portAt(chosen.from, 'out'), portAt(chosen.to, 'in')];

  return (
    <div ref={box} className={`network${wire ? ' is-wiring' : ''}${moving && snap ? ' is-snapping' : ''}`} role="application" aria-label="Tasks" tabIndex={0}
      style={{ '--x': `${view.x}px`, '--y': `${view.y}px`, '--grid': `${6 * GRID * view.z}px`, '--step': `${GRID * view.z}px` }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onPointerLeave={() => { mouse.current = null; }} onDoubleClick={onDoubleClick}
      onClickCapture={(e) => { if (swallowClick.current) { e.stopPropagation(); swallowClick.current = false; } }}>
      <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        <svg className="wires" aria-hidden="true">
          {loose.map(({ id, from, to }) => {
            const a = portAt(from, 'out');
            const b = portAt(to, 'in');
            return a && b && <path key={id} className="wire-loose" d={curve(a, b)} />;
          })}
          {graph.wires.map((w) => {
            const a = portAt(w.from, 'out');
            const b = portAt(w.to, 'in');
            if (!a || !b) return null;
            const d = curve(a, b);
            const near = selected?.type === 'node' && [w.from, w.to].some((k) => splitKey(k).card === selected.id);
            const state = `${{ done: ' is-met', cut: ' is-cut' }[statusOf(graph, w.from)] || ''}${near ? ' is-near' : ''}${chosen === w ? ' is-selected' : ''}`;
            return (
              <g key={w.id} className={`wire${state}`} data-wire={w.id}>
                <path className="wire-hit" d={d} />
                <path className="wire-line" d={d} />
              </g>
            );
          })}
        </svg>
        {graph.nodes.map((n) => (
          <TaskCard key={n.id} graph={graph} node={n} x={place(n).x} y={place(n).y} selected={selected}
            onMeasure={onMeasure} onOpenFlag={openFlag} onAddSubTask={onAddSubTask} onEnter={onEnter} />
        ))}
        {start && end && (
          <svg className="wires wires-front" aria-hidden="true">
            <path className={`wire-pull${refused ? ' is-refused' : ''}`} d={wire.side === 'out' ? curve(start, end) : curve(end, start)} />
            {landing && <circle className={`wire-snap${refused ? ' is-refused' : ''}`} cx={landing.x} cy={landing.y} r="11" />}
          </svg>
        )}
        {middle?.[0] && middle[1] && (
          <button className="wire-remove" onClick={() => onRemoveWire(chosen.id)}
            style={{ left: (middle[0].x + middle[1].x) / 2, top: (middle[0].y + middle[1].y) / 2, '--unzoom': 1 / view.z }}>
            Remove wire
          </button>
        )}
      </div>
      {flagMenu && (
        <FlagMenu x={flagMenu.x} y={flagMenu.y} {...locate(graph, flagMenu.key)} onClose={() => setFlagMenu(null)}
          onPick={(flag) => { onFlag(flagMenu.key, flag); setFlagMenu(null); }} />
      )}
      {menu && <AddMenu x={menu.x} y={menu.y} onPick={pick} onClose={() => setMenu(null)} />}
    </div>
  );
}
