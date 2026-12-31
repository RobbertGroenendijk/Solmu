import { memo, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { useCanvas } from '../../lib/useCanvas.js';
import { LEAST, inOrder, isTouched, lineOf, moved, resized } from './items.js';
import { LINE, PADDING } from './pictures.js';
import { addressOf } from './store.js';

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
  const d = lineOf(item.points, item.x, item.y);
  return (
    <svg className="concept-stroke" style={{ left: item.x, top: item.y, width: Math.max(1, item.w), height: Math.max(1, item.h) }} aria-hidden="true">
      <path className="stroke-hit" data-item={item.id} d={d} strokeWidth={item.width * 1.4 + 10} />
      <path d={d} stroke={item.color} strokeWidth={item.width} />
    </svg>
  );
};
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
 * tool: 'select', 'draw', 'erase' or 'text'. pen: { color, width } on screen. typing: the text that is being typed, or null.
 */
export default function ConceptCanvas({ ref, items, tool, pen, settings, selected, typing, onSelect, onMove, onResize, onStroke, onErase, onText, onTyped, onEdit, onHeight, onFiles }) {
  const { box, view, setView, pointers, local, toWorld, fit, pinch } = useCanvas({ limits: ZOOM, scrolling: settings.wheel });
  const press = useRef(null);
  const [live, setLive] = useState(null); // { points } while drawing, { gone } while erasing, { dx, dy } or { id, w } while moving
  const mouse = useRef(null);
  const isSpace = useRef(false); // Holding the space bar moves the canvas with any tool.
  const hasPen = useRef(false); // With a stylus, fingers move the canvas instead of drawing.
  const [isOver, setOver] = useState(false); // Files are dragged over it.
  const now = useRef(null);
  now.current = { items, view, tool };

  const all = live?.gone ? items.filter((i) => !live.gone.has(i.id)) : live?.id ? resized(items, live.id, live.w) : live && 'dx' in live ? moved(items, selected, live.dx, live.dy) : items;
  const frame = (ids = null) => fit(now.current.items.filter((i) => !ids?.size || ids.has(i.id)));
  useLayoutEffect(() => { frame(); }, []);
  useImperativeHandle(ref, () => ({
    frame,
    /** Where new things go: the middle of what you see, or where the mouse is. */
    spot: (atMouse = false) => toWorld((atMouse && mouse.current) || { x: box.current.clientWidth / 2, y: box.current.clientHeight / 2 }),
    zoom: () => now.current.view.z,
    cancel: () => { press.current = null; setLive(null); },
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
    now.current.items.forEach((i) => { if (i.kind === 'stroke' && !pr.gone.has(i.id) && isTouched(i, pr.last, at, reach)) pr.gone.add(i.id); });
    pr.last = at;
    setLive({ gone: new Set(pr.gone) });
  };

  const onPointerDown = (e) => {
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size > 1) { press.current = { type: 'pinch' }; setLive(null); return; }
    if (e.button > 1) return;
    if (e.button === 1 || tool === 'draw' || tool === 'erase') e.preventDefault();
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
      setLive({ points: pr.points.slice() });
    }
    if (pr.type === 'erase') rub(pr, toWorld(p));
    if (pr.type === 'move') setLive({ dx, dy });
    if (pr.type === 'resize') {
      const { item } = pr;
      const least = LEAST / view.z;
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
    if (pr.type === 'draw') onStroke(pr.points, view.z);
    if (pr.type === 'erase' && pr.gone.size) onErase(pr.gone);
    if (pr.type === 'text' && !pr.isDrag) { const there = items.find((i) => i.id === pr.id && i.kind === 'text'); if (there) onEdit(there); else onText(at, view.z); }
    if (pr.type === 'pan' && !pr.isDrag && !pr.isForced && !e.shiftKey) onSelect(new Set());
    if (pr.type === 'move') {
      if (pr.isDrag) onMove((at.x - toWorld(pr.start).x), (at.y - toWorld(pr.start).y));
      else if (pr.isAdding) { const next = new Set(selected); if (pr.was) next.delete(pr.id); else next.add(pr.id); onSelect(next); } else onSelect(new Set([pr.id]));
    }
    if (pr.type === 'resize' && pr.isDrag && live?.id) onResize(live.id, live.w);
  };
  const onDoubleClick = (e) => {
    if (tool !== 'select') return;
    const there = items.find((i) => i.id === e.target.closest('[data-item]')?.dataset.item);
    if (there?.kind === 'text') onEdit(there);
    else if (!there) onText(toWorld(local(e)), view.z);
  };

  const chosen = all.filter((i) => selected.has(i.id));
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
        {live?.points && <svg className="concept-stroke" aria-hidden="true"><path d={lineOf(live.points)} stroke={pen.color} strokeWidth={pen.width / view.z} /></svg>}
        {typing && <TextField key={typing.id} item={typing} onDone={onTyped} />}
        {chosen.map((i) => i.id !== typing?.id && (
          <div key={i.id} className="concept-chosen" style={{ left: i.x, top: i.y, width: i.w, height: i.h, outlineWidth: 2 * thin }}>
            {canResize && <i data-handle={i.id} style={{ width: 14 * thin, height: 14 * thin, right: -8 * thin, bottom: -8 * thin, borderWidth: 2 * thin, '--reach': `${12 * thin}px` }} className={i.kind === 'text' ? 'is-wide' : ''} />}
          </div>
        ))}
      </div>
    </div>
  );
}
