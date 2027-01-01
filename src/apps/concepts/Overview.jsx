import { useRef } from 'react';

const [W, H] = [168, 112];
/** All nodes of the board as small blocks, with a frame around what you see. rects are { id, x, y, w, h, color }. Press or drag in it to go there. */
export default function Overview({ rects, view, box, onGo }) {
  const held = useRef(null);
  const ref = useRef(null);
  const seen = { x: -view.x / view.z, y: -view.y / view.z, w: box.clientWidth / view.z, h: box.clientHeight / view.z };
  const [l, t] = [Math.min(...rects.map((r) => r.x)), Math.min(...rects.map((r) => r.y))];
  const [r, b] = [Math.max(...rects.map((i) => i.x + i.w)), Math.max(...rects.map((i) => i.y + i.h))];
  // Nothing to find when all of it is in view.
  const isAll = seen.x <= l && seen.y <= t && seen.x + seen.w >= r && seen.y + seen.h >= b;
  if (isAll && !held.current) return null;
  const f = held.current?.f || Math.min(W / (r - l), H / (b - t)) * 0.94;
  const [dx, dy] = [(W - (r - l) * f) / 2 - l * f, (H - (b - t) * f) / 2 - t * f];
  const go = (e) => { const at = ref.current.getBoundingClientRect(); onGo({ x: (e.clientX - at.left - dx) / f, y: (e.clientY - at.top - dy) / f }); };
  return (
    <svg ref={ref} className="overview" width={W} height={H} aria-hidden="true"
      onPointerDown={(e) => { e.stopPropagation(); held.current = { f }; e.currentTarget.setPointerCapture(e.pointerId); go(e); }} onPointerMove={(e) => { if (held.current) go(e); }} onPointerUp={() => { held.current = null; }} onPointerCancel={() => { held.current = null; }} onDoubleClick={(e) => e.stopPropagation()}>
      {rects.map((i) => <rect key={i.id} x={i.x * f + dx} y={i.y * f + dy} width={Math.max(2, i.w * f)} height={Math.max(2, i.h * f)} rx="1.5" style={i.isBox ? { fill: 'none', stroke: i.color } : { fill: i.color }} />)}
      <rect className="is-seen" x={seen.x * f + dx} y={seen.y * f + dy} width={seen.w * f} height={seen.h * f} />
    </svg>
  );
}
