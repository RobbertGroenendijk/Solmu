// The shapes of wires and their arrows. Wires leave a pin to the right and enter one from the left.

const STUB = 24; // How far a wire with corners goes straight on when it has to turn back.
const ROUND = 16;
const PIN = 11; // An arrow at the end stops at the edge of the pin, not under it.

export const WIDTHS = { thin: 1.6, normal: 2.6, thick: 4, bold: 6 };
export const arrowSize = (width) => 8 + 2.2 * width;

const far = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);
const along = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
const at = (v) => Math.round(v * 100) / 100;

/** The two points that pull a curve to the right of its start and to the left of its end. */
function pulls(a, b) {
  const bend = Math.max(36, Math.min(160, Math.abs(b.x - a.x) * 0.5));
  return [{ x: a.x + bend, y: a.y }, { x: b.x - bend, y: b.y }];
}

/** The corners of a wire that is made of straight parts, with both ends. */
function corners(a, b, shape) {
  if (shape === 'straight') return [a, b];
  if (b.x - a.x < 2 * STUB) {
    // The end is not to the right, so go around instead of back through the cards.
    const y = (a.y + b.y) / 2;
    return [a, { x: a.x + STUB, y: a.y }, { x: a.x + STUB, y }, { x: b.x - STUB, y }, { x: b.x - STUB, y: b.y }, b];
  }
  if (a.y === b.y) return [a, b];
  if (shape === 'angled') {
    const stub = Math.min(36, (b.x - a.x) / 3); // Long enough for an arrow at the end.
    return [a, { x: a.x + stub, y: a.y }, { x: b.x - stub, y: b.y }, b];
  }
  const x = (a.x + b.x) / 2;
  return [a, { x, y: a.y }, { x, y: b.y }, b];
}

/** The line of a wire: 'curved', 'rounded', 'stepped', 'angled' or 'straight'. */
export function drawWire(a, b, shape) {
  if (shape === 'curved') {
    const [p, q] = pulls(a, b);
    return `M${a.x} ${a.y}C${p.x} ${p.y} ${q.x} ${q.y} ${b.x} ${b.y}`;
  }
  const points = corners(a, b, shape);
  return points.map((p, i) => {
    if (!i) return `M${at(p.x)} ${at(p.y)}`;
    if (shape !== 'rounded' || i === points.length - 1) return `L${at(p.x)} ${at(p.y)}`;
    const [before, after] = [points[i - 1], points[i + 1]];
    const cut = Math.min(ROUND, far(before, p) / 2, far(p, after) / 2);
    if (!cut) return `L${at(p.x)} ${at(p.y)}`;
    const from = along(p, before, cut / far(p, before));
    const to = along(p, after, cut / far(p, after));
    return `L${at(from.x)} ${at(from.y)}Q${at(p.x)} ${at(p.y)} ${at(to.x)} ${at(to.y)}`;
  }).join('');
}

/** The wire as short straight parts, to measure along. */
function pointsOf(a, b, shape) {
  if (shape !== 'curved') return corners(a, b, shape);
  const [p, q] = pulls(a, b);
  return Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    const u = 1 - t;
    const mix = (k) => u ** 3 * a[k] + 3 * u * u * t * p[k] + 3 * u * t * t * q[k] + t ** 3 * b[k];
    return { x: mix('x'), y: mix('y') };
  });
}

/** The point at a distance along the points, and which part it is on. */
function pointAt(points, distance) {
  let left = Math.max(0, distance);
  for (let i = 1; i < points.length; i += 1) {
    const length = far(points[i - 1], points[i]);
    if (left <= length && length) return { ...along(points[i - 1], points[i], left / length), part: i };
    left -= length;
  }
  return { ...points.at(-1), part: points.length - 1 };
}

/** An arrow head on a wire, 'middle' or 'end', that points the way it flows. Empty when there is no room for one. */
export function drawArrow(a, b, shape, where, size) {
  const points = pointsOf(a, b, shape);
  const lengths = points.slice(1).map((p, i) => far(points[i], p));
  const total = lengths.reduce((sum, l) => sum + l, 0);
  if (total < size + 2 * PIN) return '';
  let tip = where === 'end' ? total - PIN : total / 2 + size / 2;
  if (where === 'middle' && shape !== 'curved') {
    // Not on a corner: in the middle of the part that is halfway, or of the longest one when that is too short.
    let part = pointAt(points, total / 2).part - 1;
    if (lengths[part] < size * 1.6) part = lengths.indexOf(Math.max(...lengths));
    tip = lengths.slice(0, part).reduce((sum, l) => sum + l, 0) + lengths[part] / 2 + size / 2;
  }
  const front = pointAt(points, tip);
  const back = pointAt(points, tip - size);
  const length = far(back, front) || 1;
  const [dx, dy] = [(front.x - back.x) / length, (front.y - back.y) / length];
  const side = (s) => `${at(front.x - dx * size - dy * s)} ${at(front.y - dy * size + dx * s)}`;
  return `M${at(front.x)} ${at(front.y)}L${side(size * 0.48)}L${side(-size * 0.48)}Z`;
}
