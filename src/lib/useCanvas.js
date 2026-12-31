import { useEffect, useRef, useState } from 'react';

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Moving and zooming a canvas, for every app that has one. Give `box` to the element that shows it.
 * view = { x, y, z }: where the origin is on screen, and how much it is enlarged.
 * limits: the least and most zoom. scrolling: 'zoom' or 'move', from the settings.
 */
export function useCanvas({ limits, scrolling }) {
  const box = useRef(null);
  const [view, setView] = useState({ x: 0, y: 0, z: 1 });
  const pointers = useRef(new Map()); // Every finger or mouse button that is down, by its id.
  const now = useRef(null);
  now.current = { view, scrolling };

  /** Where a pointer is, from the corner of the canvas. */
  const local = (e) => { const r = box.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const toWorld = (p, v = now.current.view) => ({ x: (p.x - v.x) / v.z, y: (p.y - v.y) / v.z });
  const zoomAt = (p, factor) => setView((v) => {
    const z = clamp(v.z * factor, ...limits);
    return { z, x: p.x - ((p.x - v.x) * z) / v.z, y: p.y - ((p.y - v.y) * z) / v.z };
  });

  /** Fits rectangles { x, y, w, h } in view. When they don't fit, it starts at the left. */
  const fit = (rects, least = limits[0]) => {
    if (!rects.length) return;
    const left = Math.min(...rects.map((n) => n.x));
    const top = Math.min(...rects.map((n) => n.y));
    const width = Math.max(1, Math.max(...rects.map((n) => n.x + n.w)) - left);
    const height = Math.max(1, Math.max(...rects.map((n) => n.y + n.h)) - top);
    const { clientWidth: W, clientHeight: H } = box.current;
    const pad = W < 700 ? 24 : 56;
    const z = clamp(Math.min((W - pad * 2) / width, (H - pad * 2) / height), least, 1);
    const x = width * z > W - pad * 2 + 1 ? pad - left * z : (W - width * z) / 2 - left * z;
    setView({ z, x, y: (H - height * z) / 2 - top * z });
  };

  /** Two fingers move and zoom. Call it when one of them moved to p. */
  const pinch = (e, p) => {
    const before = pointers.current.get(e.pointerId);
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (!before || !other) return;
    const gap = (q) => Math.max(20, Math.hypot(q.x - other.x, q.y - other.y));
    setView((v) => ({ ...v, x: v.x + (p.x - before.x) / 2, y: v.y + (p.y - before.y) / 2 }));
    zoomAt({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 }, gap(p) / gap(before));
    pointers.current.set(e.pointerId, p);
  };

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

  return { box, view, setView, pointers, local, toWorld, zoomAt, fit, pinch };
}
