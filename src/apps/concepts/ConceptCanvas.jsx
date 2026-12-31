import { memo, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useCanvas } from '../../lib/useCanvas.js';
import PopMenu from '../../components/PopMenu.jsx';
import { Icon } from '../../components/Icons.jsx';
import { LEAST, imageAt, inOrder, isTouched, lineOf, moved, outlineOf, patched, pathOf, rectBetween, resized } from './items.js';
import { LINE, PADDING } from './pictures.js';
import { addressOf } from './store.js';
import { curveOf, edgeNear, pinsOf, wireProblem, wiresOf } from './wires.js';

const ZOOM = [0.03, 8];
const DRAG_START = 4; // Pixels before a press becomes a drag.

function Picture({ item }) {
  const [address, setAddress] = useState(undefined);
  useEffect(() => { let isGone = false; addressOf(item.src).then((a) => { if (!isGone) setAddress(a); }); return () => { isGone = true; }; }, [item.src]);
  const style = { left: item.x, top: item.y, width: item.w, height: item.h };
  if (address === null) return <div className="concept-missing" data-item={item.id} style={style}>This picture is not in this browser</div>;
  return <img data-item={item.id} style={style} src={address} alt={item.name || 'Picture'} draggable={false} />;
}
const textStyle = (item) => ({ left: item.x, top: item.y, width: item.w, padding: item.size * PADDING, fontSize: item.size, lineHeight: LINE, color: item.color, background: item.fill || undefined });
function Text({ item, onHeight }) {
  const ref = useRef(null);
  const now = useRef(null);
  now.current = { item, onHeight };
  // How high it is follows from the letters. That is kept as well, to know what it covers.
  useLayoutEffect(() => {
    const look = () => { const h = ref.current?.offsetHeight; if (h && Math.abs(h - now.current.item.h) > 1) now.current.onHeight(now.current.item.id, h); };
    const watch = new ResizeObserver(look);
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return <div ref={ref} className="concept-text" data-item={item.id} style={textStyle(item)}>{item.text}{item.text.endsWith('\n') && ' '}</div>;
}
const Stroke = ({ item }) => {
  const d = pathOf(item, item.x, item.y);
  return (
    <svg className="concept-stroke" style={{ left: item.x, top: item.y, width: Math.max(1, item.w), height: Math.max(1, item.h) }} aria-hidden="true">
      <path className="stroke-hit" data-item={item.id} d={d} strokeWidth={item.width * 1.4 + 10} />
      <path d={d} stroke={item.color} strokeWidth={item.width} style={item.fill ? { fill: item.color, fillOpacity: item.fill / 100 } : undefined} />
    </svg>
  );
};
/** The lines from circled parts to the edge of their picture, and the wires from there. */
const Wires = memo(function Wires({ pins, wires, selected, thin }) {
  return (
    <svg className="concept-stroke concept-wires" aria-hidden="true">
      {[...pins].map(([id, pin]) => { const d = `M${pin.lead}L${pin.x} ${pin.y}`; return <g key={id} data-lead={id}><path className="stroke-hit" d={d} /><path className="pin-lead" d={d} stroke={pin.color} strokeWidth={pin.width} /></g>; })}
      {wires.map(({ id, d, color, end, size, width }) => (
        <g key={id} className={selected.has(id) ? 'is-chosen' : ''}>
          <path className="stroke-hit" data-item={id} d={d} />
          {selected.has(id) && <path className="wire-glow" d={d} strokeWidth={width + 5 * thin} />}
          <path className="concept-wire" data-item={id} d={d} stroke={color} strokeWidth={width} />
          <circle cx={end.x} cy={end.y} r={size} fill={color} />
        </g>
      ))}
    </svg>
  );
});

/** One thing on the canvas. It is only drawn again when it changes. */
const Item = memo(function Item({ item, onHeight }) {
  if (item.kind === 'image') return <Picture item={item} />;
  return item.kind === 'text' ? <Text item={item} onHeight={onHeight} /> : <Stroke item={item} />;
});

/** A text while you type it. It is done when you click somewhere else, or press Escape. */
function TextField({ item, onDone }) {
  const [text, setText] = useState(item.text);
  const ref = useRef(null);
  const fit = () => { ref.current.style.height = 'auto'; ref.current.style.height = `${ref.current.scrollHeight}px`; };
  useLayoutEffect(fit, [text, item.w, item.size]);
  useEffect(() => { ref.current.focus({ preventScroll: true }); ref.current.setSelectionRange(text.length, text.length); }, []);
  return (
    <textarea ref={ref} className="concept-text is-typing" aria-label="Text" placeholder="Type something" rows="1" style={textStyle(item)} value={text} onChange={(e) => setText(e.target.value)}
      onBlur={() => onDone(text, ref.current.offsetHeight)} onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) e.target.blur(); }} />
  );
}

/**
 * The canvas: moving and zooming, and what the tools do on it.
 * tool: 'select', 'circle', 'draw', 'erase' or 'text'. pen: { color, width, shape } on screen. typing: the text that is being typed, or null.
 */
export default function ConceptCanvas({ ref, items, tool, pen, settings, selected, typing, onSelect, onMove, onResize, onStroke, onCircle, onConnect, onSprout, onPin, onMessage, onErase, onText, onTyped, onEdit, onHeight, onFiles }) {
  const { box, view, setView, pointers, local, toWorld, fit, pinch } = useCanvas({ limits: ZOOM, scrolling: settings.wheel });
  const press = useRef(null);
  const [live, setLive] = useState(null); // { points } while drawing, { pull } while a wire is pulled, { gone } while erasing, { dx, dy } or { id, w } while moving
  const mouse = useRef(null);
  const isSpace = useRef(false); // Holding the space bar moves the canvas with any tool.
  const hasPen = useRef(false); // With a stylus, fingers move the canvas instead of drawing.
  const [isOver, setOver] = useState(false); // Files are dragged over it.
  const now = useRef(null);
  now.current = { items, view, tool };

  const all = live?.gone ? items.filter((i) => !live.gone.has(i.id)) : live?.id ? resized(items, live.id, live.w, live.h) : live?.slide ? patched(items, new Set([live.slide]), { pin: live.pin }) : live && 'dx' in live ? moved(items, selected, live.dx, live.dy) : items;
  const pins = useMemo(() => pinsOf(all), [all]);
  const wires = useMemo(() => wiresOf(all, pins), [all, pins]);
  const [sprout, setSprout] = useState(null); // The menu to add something to a circled part: { x, y, from, spot, dir }
  const things = (list) => list.filter((i) => i.kind !== 'wire');
  const frame = (ids = null) => { const some = things(now.current.items); const few = some.filter((i) => ids?.has(i.id)); fit(few.length ? few : some); };
  /** What a pulled wire would connect to: a pin, picture or text. A line on a picture counts as the picture. */
  const targetAt = (e, from) => {
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const id = under?.closest('[data-pin]')?.dataset.pin || under?.closest('[data-item]')?.dataset.item;
    const there = items.find((i) => i.id === id);
    if (!there || there.kind === 'wire' || there.id === from) return null;
    return there.kind === 'stroke' ? there.on || null : there.id;
  };
  const askSprout = (from, spot, p) => {
    const { clientWidth: W, clientHeight: H } = box.current;
    setSprout({ x: Math.max(8, Math.min(p.x, W - 218)), y: Math.max(8, Math.min(p.y, H - 130)), from, spot, dir: pins.get(from).dir });
  };
  useLayoutEffect(() => { frame(); }, []);
  useImperativeHandle(ref, () => ({
    frame,
    /** Where new things go: the middle of what you see, or where the mouse is. */
    spot: (atMouse = false) => toWorld((atMouse && mouse.current) || { x: box.current.clientWidth / 2, y: box.current.clientHeight / 2 }),
    zoom: () => now.current.view.z,
    cancel: () => { press.current = null; setLive(null); setSprout(null); },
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

  const begin = (e, p) => {
    if (e.pointerType === 'pen') hasPen.current = true;
    const isFinger = e.pointerType === 'touch' && hasPen.current;
    if (e.button === 1 || isSpace.current || (isFinger && tool !== 'select')) return { type: 'pan', view, isForced: true };
    const at = toWorld(p);
    const pin = tool !== 'draw' && tool !== 'erase' && e.target.closest('[data-pin]')?.dataset.pin;
    if (pin) return { type: 'pull', from: pin };
    const lead = tool === 'select' && e.target.closest('[data-lead]')?.dataset.lead;
    if (lead) return { type: 'slide', id: lead };
    if (tool === 'circle') {
      const image = imageAt(inOrder(items), at);
      if (!image) return { type: 'nothing' };
      if (pen.shape !== 'free') return { type: 'shape', from: at, image };
      setLive({ points: [at.x, at.y], isLoop: true });
      return { type: 'draw', points: [at.x, at.y], image };
    }
    if (tool === 'draw') { setLive({ points: [at.x, at.y] }); return { type: 'draw', points: [at.x, at.y] }; }
    if (tool === 'erase') { const go = { type: 'erase', last: at, gone: new Set() }; rub(go, at); return go; }
    const id = e.target.closest('[data-item]')?.dataset.item;
    if (tool === 'text') return { type: 'text', id };
    if (e.target.closest('[data-handle]')) return { type: 'resize', item: items.find((i) => i.id === e.target.closest('[data-handle]').dataset.handle) };
    if (!id) return { type: 'pan', view };
    if (!selected.has(id) && !e.shiftKey) onSelect(new Set([id]));
    return { type: 'move', id, isAdding: e.shiftKey, was: selected.has(id) };
  };
  const rub = (pr, at) => {
    const reach = 8 / now.current.view.z;
    now.current.items.forEach((i) => { if (i.points && !pr.gone.has(i.id) && isTouched(i, pr.last, at, reach)) pr.gone.add(i.id); });
    pr.last = at;
    setLive({ gone: new Set(pr.gone) });
  };

  const onPointerDown = (e) => {
    if (e.target.closest('.menu, .scrim')) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size > 1) { press.current = { type: 'pinch' }; setLive(null); return; }
    if (e.button > 1) return;
    if (e.button === 1 || ['draw', 'erase', 'circle'].includes(tool)) e.preventDefault();
    if (typing) document.activeElement?.blur?.();
    press.current = { ...begin(e, p), start: p };
    if (tool !== 'select') box.current.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    const p = local(e);
    if (e.pointerType === 'mouse') mouse.current = p;
    const pr = press.current;
    if (!pr || !pointers.current.has(e.pointerId)) return;
    if (pr.type === 'pinch') { pinch(e, p); return; }
    pointers.current.set(e.pointerId, p);
    if (!pr.isDrag && Math.hypot(p.x - pr.start.x, p.y - pr.start.y) > (pr.type === 'draw' ? 0 : DRAG_START)) { pr.isDrag = true; box.current.setPointerCapture(e.pointerId); }
    if (!pr.isDrag) return;
    const [dx, dy] = [(p.x - pr.start.x) / view.z, (p.y - pr.start.y) / view.z];
    if (pr.type === 'pan') setView({ ...pr.view, x: pr.view.x + p.x - pr.start.x, y: pr.view.y + p.y - pr.start.y });
    if (pr.type === 'draw') {
      const steps = e.nativeEvent.getCoalescedEvents?.() || [];
      (steps.length ? steps : [e]).forEach((s) => { const at = toWorld(local(s)); pr.points.push(at.x, at.y); });
      setLive({ points: pr.points.slice(), isLoop: Boolean(pr.image) });
    }
    if (pr.type === 'erase') rub(pr, toWorld(p));
    if (pr.type === 'shape') { pr.rect = rectBetween(pr.from, toWorld(p), pr.image, e.shiftKey); setLive({ shape: { kind: 'part', shape: pen.shape, points: outlineOf(pen.shape, pr.rect) } }); }
    if (pr.type === 'slide') { const part = items.find((i) => i.id === pr.id); const image = items.find((i) => i.id === part?.on); if (image) { pr.pin = edgeNear(image, toWorld(p)); setLive({ slide: pr.id, pin: pr.pin }); } }
    if (pr.type === 'pull') setLive({ pull: { from: pr.from, at: toWorld(p), to: targetAt(e, pr.from) } });
    if (pr.type === 'move') setLive({ dx, dy });
    if (pr.type === 'resize') {
      const { item } = pr;
      const least = LEAST / view.z;
      if (item.kind === 'part') { setLive({ id: item.id, w: Math.max(least, item.w + dx), h: Math.max(least, item.h + dy) }); return; }
      const w = item.kind === 'text' ? item.w + dx : item.w * Math.max((item.w + dx) / item.w, (item.h + dy) / item.h);
      setLive({ id: item.id, w: Math.max(least, w) });
    }
  };
  const onPointerUp = (e) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const pr = press.current;
    if (pr?.type === 'pinch') { if (!pointers.current.size) press.current = null; return; }
    press.current = null;
    if (!pr) return;
    setLive(null);
    if (e.type === 'pointercancel') return;
    const at = toWorld(local(e));
    if (pr.type === 'draw') { if (pr.image) onCircle(pr.points, null, pr.image, view.z); else onStroke(pr.points, view.z); }
    if (pr.type === 'shape' && pr.rect) onCircle(null, pr.rect, pr.image, view.z);
    if (pr.type === 'slide') { if (pr.pin) onPin(pr.id, pr.pin); onSelect(new Set([pr.id])); }
    if (pr.type === 'nothing') onMessage('Highlight something on a picture. For other lines, use the pen.');
    if (pr.type === 'pull') {
      const pin = pins.get(pr.from);
      const to = pr.isDrag && targetAt(e, pr.from);
      if (to) onConnect(pr.from, to);
      // Next to the pin when it was only pressed.
      else if (pin) { const spot = pr.isDrag ? at : { x: pin.x + (pin.dir[0] * 110) / view.z, y: pin.y + (pin.dir[1] * 110) / view.z }; askSprout(pr.from, spot, local(e)); }
    }
    if (pr.type === 'erase' && pr.gone.size) onErase(pr.gone);
    if (pr.type === 'text' && !pr.isDrag) { const there = items.find((i) => i.id === pr.id && i.kind === 'text'); if (there) onEdit(there); else onText(at, view.z); }
    if (pr.type === 'pan' && !pr.isDrag && !pr.isForced && !e.shiftKey) onSelect(new Set());
    if (pr.type === 'move') {
      if (pr.isDrag) onMove((at.x - toWorld(pr.start).x), (at.y - toWorld(pr.start).y));
      else if (pr.isAdding) { const next = new Set(selected); if (pr.was) next.delete(pr.id); else next.add(pr.id); onSelect(next); } else onSelect(new Set([pr.id]));
    }
    if (pr.type === 'resize' && pr.isDrag && live?.id) onResize(live.id, live.w, live.h);
  };
  const onDoubleClick = (e) => {
    if (tool !== 'select' || e.target.closest('[data-pin], .menu, .scrim')) return;
    const there = items.find((i) => i.id === e.target.closest('[data-item]')?.dataset.item);
    if (there?.kind === 'text') onEdit(there);
    else if (!there) onText(toWorld(local(e)), view.z);
  };

  const chosen = things(all).filter((i) => selected.has(i.id));
  const pull = live?.pull && pins.get(live.pull.from) && live.pull;
  const isRefused = Boolean(pull?.to && wireProblem(items, pull.from, pull.to));
  const target = pull?.to && all.find((i) => i.id === pull.to);
  const canResize = chosen.length === 1 && chosen[0].kind !== 'stroke' && tool === 'select' && !typing;
  const thin = 1 / view.z;
  return (
    <div ref={box} className={`board concept grid-${settings.grid} tool-${tool}${isOver ? ' is-over' : ''}`} role="application" aria-label="Concept canvas" tabIndex={0}
      style={{ '--x': `${view.x}px`, '--y': `${view.y}px`, '--grid': `${120 * 5 ** Math.max(0, Math.ceil(Math.log(0.3 / view.z) / Math.log(5))) * view.z}px` }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onPointerLeave={() => { mouse.current = null; }} onDoubleClick={onDoubleClick}
      onDragOver={(e) => { e.preventDefault(); if (!isOver) setOver(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files], toWorld(local(e))); }}>
      <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        {inOrder(all).map((i) => i.id !== typing?.id && <Item key={i.id} item={i} onHeight={onHeight} />)}
        {pins.size > 0 && <Wires pins={pins} wires={wires} selected={selected} thin={wires.some((w) => selected.has(w.id)) ? thin : 0} />}
        {pull && <svg className="concept-stroke concept-wires" aria-hidden="true"><path className="concept-wire is-pulled" strokeWidth={pins.get(pull.from).width * 0.6} strokeDasharray={`${7 * thin} ${6 * thin}`} d={curveOf(pins.get(pull.from), pull.at)} stroke={isRefused ? 'var(--refuse)' : pins.get(pull.from).color} /></svg>}
        {target && <div className={`concept-chosen${isRefused ? ' is-refused' : ''}`} style={{ left: target.x, top: target.y, width: target.w, height: target.h, outlineWidth: 3 * thin }} />}
        {[...pins].map(([id, pin]) => <button key={id} type="button" tabIndex={-1} className="concept-pin" data-pin={id} title="Pull a wire from here" aria-label="Pull a wire from this highlight" style={{ left: pin.x, top: pin.y, '--pin': `${Math.max(pin.size, 5 * thin)}px`, '--edge': `${1.5 * thin}px`, '--reach': `${12 * thin}px`, '--color': pin.color }} />)}
        {live?.shape && <svg className="concept-stroke" aria-hidden="true"><path d={pathOf(live.shape)} stroke={pen.color} strokeWidth={pen.width / view.z} /></svg>}
        {live?.points && <svg className="concept-stroke" aria-hidden="true"><path d={lineOf(live.points)} stroke={pen.color} strokeWidth={pen.width / view.z} />{live.isLoop && live.points.length > 4 && <path className="loop-end" d={`M${live.points.slice(-2)}L${live.points.slice(0, 2)}`} stroke={pen.color} strokeWidth={pen.width / view.z / 2} strokeDasharray={`${6 * thin} ${8 * thin}`} />}</svg>}
        {typing && <TextField key={typing.id} item={typing} onDone={onTyped} />}
        {chosen.map((i) => i.id !== typing?.id && (
          <div key={i.id} className="concept-chosen" style={{ left: i.x, top: i.y, width: i.w, height: i.h, outlineWidth: 2 * thin }}>
            {canResize && <i data-handle={i.id} style={{ width: 14 * thin, height: 14 * thin, right: -8 * thin, bottom: -8 * thin, borderWidth: 2 * thin, '--reach': `${12 * thin}px` }} className={i.kind === 'text' ? 'is-wide' : ''} />}
          </div>
        ))}
      </div>
      {sprout && (
        <PopMenu x={sprout.x} y={sprout.y} label="Connect to" className="add-menu" onClose={() => setSprout(null)}>
          {[['pictures', 'picture', 'Pictures', 'From your computer or phone'], ['text', 'text', 'Text', 'A note about this part']].map(([what, icon, name, hint]) => (
            <button key={what} role="menuitem" onClick={() => { const { from, spot, dir } = sprout; setSprout(null); onSprout(what, from, spot, dir, now.current.view.z); }}><Icon name={icon} /><span>{name}<small>{hint}</small></span></button>
          ))}
        </PopMenu>
      )}
    </div>
  );
}
