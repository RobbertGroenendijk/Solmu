// How the pictures of a collage node are arranged. Nobody places them by hand: where each one is follows from the arrangement, the
// width of the node and the pictures themselves. Pictures are never cropped.
//
// The choices are those of PureRef: how large pictures are next to each other, how they are placed, and in which order.
//
// collage = { pictures: [{ id, src, w, h, name, n }], layout, size, shape, per, gap, align }
//   w, h, n  the size of the picture itself, and when it was added: 1 for the first one
//   size     what is made equal, see SIZES
//   shape    what an optimal collage looks like as a whole
//   per      how many go next to each other, or 0 to choose that by how many there are
//   align    'top', 'center' or 'bottom', where pictures next to each other are not equally high. Below each other that is left to right
export const LAYOUTS = [['optimal', 'Optimal'], ['side', 'Horizontal'], ['stack', 'Vertical'], ['pile', 'Stack'], ['rows', 'Rows'], ['columns', 'Columns'], ['grid', 'Grid'], ['first', 'Large first']];
export const HINTS = {
  optimal: 'Packs the pictures as close together as they go.',
  side: 'All in one row.',
  stack: 'All below each other.',
  pile: 'On top of each other. The first one is on top.',
  rows: 'Every row is filled, and its pictures are equally high.',
  columns: 'All pictures are equally wide, each in the shortest column.',
  grid: 'Every picture gets the same space.',
  first: 'The first picture is large, with the next ones beside it.',
};
export const SIZES = [['height', 'Height'], ['width', 'Width'], ['size', 'Longest side'], ['area', 'Area'], ['scale', 'As they are']];
export const SHAPES = [['wide', 'Wide'], ['square', 'Square'], ['tall', 'Tall']];
export const alignsFor = (layout) => [['top', layout === 'stack' ? 'Left' : 'Top'], ['center', 'Middle'], ['bottom', layout === 'stack' ? 'Right' : 'Bottom']];
export const hasPer = (layout) => ['rows', 'columns', 'grid'].includes(layout);
export const hasSize = (layout) => ['optimal', 'side', 'stack', 'pile'].includes(layout);
/** With equal heights in a row, or equal widths below each other, there is nothing to align. */
export const hasAlign = (layout, size) => ['columns', 'grid'].includes(layout) || (layout === 'side' && size !== 'height') || (layout === 'stack' && size !== 'width');
export const hasOrder = (layout) => layout !== 'optimal';
export const MOST = 8; // Next to each other.
export const LARGEST_GAP = 60;
const EMPTY = 160; // The height without pictures.
const RATIOS = { wide: 1.6, square: 1, tall: 0.65 };

/** More pictures at the end of a list. They remember when they were added. */
export function withMore(pictures, more) {
  const last = Math.max(0, ...pictures.map((p) => p.n || 0));
  return [...pictures, ...more.map((p, i) => ({ ...p, n: last + 1 + i }))];
}
const ORDERS = { addition: (a, b) => a.n - b.n, name: (a, b) => (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' }) || a.n - b.n };
/** The pictures in another order: 'addition', 'name' or 'random'. When they are in that order already, it is turned around. */
export function inOrder(pictures, by) {
  if (by === 'random') { const left = [...pictures]; return pictures.map(() => left.splice(Math.floor(Math.random() * left.length), 1)[0]); }
  const sorted = [...pictures].sort(ORDERS[by]);
  return sorted.every((p, i) => p === pictures[i]) ? sorted.reverse() : sorted;
}

const round = (v) => Math.round(v * 10) / 10;
const shapeOf = (p) => p.w / p.h;
const sum = (list) => list.reduce((a, b) => a + b, 0);
/** Cuts pictures into rows that are about equally long, so that all of them become about equally high. */
function rowsOf(pictures, count) {
  const n = pictures.length;
  const ideal = sum(pictures.map(shapeOf)) / count;
  const upTo = [0];
  pictures.forEach((p) => upTo.push(upTo.at(-1) + shapeOf(p)));
  // best[r][i]: the least cost of the first i pictures in r rows, and where the last of those rows begins.
  let best = Array.from({ length: n + 1 }, (_, i) => (i ? { cost: Infinity } : { cost: 0 }));
  const starts = [];
  for (let r = 0; r < count; r += 1) {
    const next = Array.from({ length: n + 1 }, () => ({ cost: Infinity }));
    for (let i = r + 1; i <= n; i += 1) for (let j = r; j < i; j += 1) { const cost = best[j].cost + (upTo[i] - upTo[j] - ideal) ** 2; if (cost < next[i].cost) next[i] = { cost, from: j }; }
    starts.push(next.map((x) => x.from));
    best = next;
  }
  const rows = [];
  for (let r = count - 1, end = n; r >= 0; r -= 1) { const from = starts[r][end]; rows.unshift(pictures.slice(from, end)); end = from; }
  return rows;
}
/** How many go next to each other. For rows by itself, that is what comes closest to the shape of a screen. */
export function perOf({ pictures, per, layout }) {
  const n = pictures.length;
  if (per || layout !== 'rows' || n < 3) return Math.max(1, Math.min(n, per || Math.round(Math.sqrt(n))));
  let best = { cost: Infinity };
  for (let count = 1; count <= Math.min(n, 12); count += 1) {
    const shape = 1 / sum(rowsOf(pictures, count).map((row) => 1 / sum(row.map(shapeOf))));
    const cost = Math.abs(Math.log(shape / 1.4));
    if (cost < best.cost) best = { cost, count };
  }
  return Math.ceil(n / best.count);
}
/** Rows that fill the width: { rects, h }. */
function fillRows(rows, w, gap) {
  const rects = [];
  let y = 0;
  for (const row of rows) {
    const h = (w - gap * (row.length - 1)) / sum(row.map(shapeOf));
    let x = 0;
    for (const p of row) { rects.push({ id: p.id, x, y, w: h * shapeOf(p), h }); x += h * shapeOf(p) + gap; }
    y += h + gap;
  }
  return { rects, h: y - gap };
}
/** How large a picture is next to the others. */
const unitOf = (p, size) => {
  const shape = shapeOf(p);
  if (size === 'scale') return [p.w, p.h];
  if (size === 'height') return [shape, 1];
  if (size === 'width') return [1, 1 / shape];
  if (size === 'size') return shape > 1 ? [1, 1 / shape] : [shape, 1];
  return [Math.sqrt(shape), 1 / Math.sqrt(shape)];
};

/** Puts boxes [w, h] in a space of this width, each where it ends up highest: [x, y] of each. The top of what is there is a line of steps. */
function pack(boxes, wide) {
  let line = [{ x: 0, y: 0, w: wide }];
  return boxes.map(([w, h]) => {
    let best = null;
    for (let i = 0; i < line.length; i += 1) {
      const { x } = line[i];
      if (x + w > wide + 1e-6) break;
      let y = 0;
      for (let k = i; k < line.length && line[k].x < x + w - 1e-6; k += 1) y = Math.max(y, line[k].y);
      if (!best || y < best.y - 1e-6) best = { x, y };
    }
    const end = best.x + w;
    const next = [];
    for (const s of line) {
      if (s.x < best.x - 1e-6) next.push({ ...s, w: Math.min(s.w, best.x - s.x) });
      if (s.x + s.w > end + 1e-6) next.push({ x: Math.max(s.x, end), y: s.y, w: s.x + s.w - Math.max(s.x, end) });
    }
    line = [...next, { x: best.x, y: best.y + h, w }].sort((a, b) => a.x - b.x);
    return [best.x, best.y];
  });
}
/** Tries many widths and orders, and keeps what has the least empty space and comes closest to the shape. */
function packBest(units, ratio, gap) {
  const boxes = units.map(([w, h]) => [w + gap, h + gap]);
  const area = sum(boxes.map(([w, h]) => w * h));
  const widest = Math.max(...boxes.map(([w]) => w));
  const all = boxes.map((_, i) => i);
  const orders = [([, h]) => h, ([w, h]) => w * h, ([w, h]) => Math.max(w, h), ([w]) => w].map((by) => [...all].sort((a, b) => by(boxes[b]) - by(boxes[a]) || a - b));
  const steps = units.length > 60 ? 8 : 28;
  let best = { cost: Infinity };
  for (const order of orders) {
    for (let k = 0; k < steps; k += 1) {
      const wide = Math.max(widest, Math.sqrt(area * ratio) * (0.8 + (k / (steps - 1)) * 0.7));
      const spots = pack(order.map((i) => boxes[i]), wide);
      const w = Math.max(...spots.map(([x], i) => x + boxes[order[i]][0]));
      const h = Math.max(...spots.map(([, y], i) => y + boxes[order[i]][1]));
      const cost = 1 - area / (w * h) + Math.abs(Math.log(w / h / ratio)) * 0.3;
      if (cost < best.cost - 1e-9) best = { cost, w: w - gap, h: h - gap, spots: all.map((i) => spots[order.indexOf(i)]) };
    }
  }
  return best;
}

const SHARE = { top: 0, center: 0.5, bottom: 1 };

const known = new WeakMap(); // Collages are never changed in place, and everything on them asks where the pictures are.
/** Where every picture is, from the corner of the collage: { rects: [{ id, x, y, w, h }], h }. */
export function arrange(collage) {
  if (!known.has(collage)) known.set(collage, place(collage));
  return known.get(collage);
}
function place(collage) {
  const { pictures, layout, align, size, shape: whole, w } = collage;
  const n = pictures.length;
  if (!n) return { rects: [], h: EMPTY };
  const per = ['side', 'pile'].includes(layout) ? n : layout === 'stack' ? 1 : perOf(collage);
  const gap = Math.min(collage.gap, w / (per * 3)); // A narrow collage still has to show something.
  const share = SHARE[align] ?? 0.5;
  const units = pictures.map((p) => unitOf(p, size));
  /** Pictures as large as f times their units, at these spots. */
  const rectsAt = (f, spots) => pictures.map((p, i) => ({ id: p.id, x: spots[i][0], y: spots[i][1], w: units[i][0] * f, h: units[i][1] * f }));
  let made;
  if (layout === 'optimal') {
    // The space between them is in pixels, and how large the units get only shows after packing.
    let best = packBest(units, RATIOS[whole] || RATIOS.wide, 0);
    for (let i = 0; i < 2 && gap; i += 1) best = packBest(units, RATIOS[whole] || RATIOS.wide, (gap * best.w) / w);
    const f = w / best.w;
    made = { h: best.h * f, rects: rectsAt(f, best.spots.map(([x, y]) => [x * f, y * f])) };
  } else if (layout === 'side') {
    const f = (w - gap * (n - 1)) / sum(units.map(([a]) => a));
    const h = Math.max(...units.map(([, b]) => b)) * f;
    let x = -gap;
    made = { h, rects: rectsAt(f, units.map(([a, b], i) => { x += gap + (i ? units[i - 1][0] * f : 0); return [x, (h - b * f) * share]; })) };
  } else if (layout === 'stack') {
    const f = w / Math.max(...units.map(([a]) => a));
    let y = 0;
    const spots = units.map(([a, b]) => { const spot = [(w - a * f) * share, y]; y += b * f + gap; return spot; });
    made = { h: y - gap, rects: rectsAt(f, spots) };
  } else if (layout === 'pile') {
    // Those below stick out a bit, by the space between.
    const [a, b] = [0, 1].map((k) => Math.max(...units.map((u) => u[k])));
    const f = (w - gap * (n - 1)) / a;
    made = { h: b * f + gap * (n - 1), rects: rectsAt(f, units.map((u, i) => [(a - u[0]) * f / 2 + i * gap, ((b - u[1]) * f) / 2 + i * gap])) };
  } else if (layout === 'columns') {
    const wide = (w - gap * (per - 1)) / per;
    const highs = Array(per).fill(0);
    const placed = pictures.map((p) => {
      const k = highs.indexOf(Math.min(...highs));
      const rect = { id: p.id, k, x: k * (wide + gap), y: highs[k], w: wide, h: wide / shapeOf(p) };
      highs[k] += rect.h + gap;
      return rect;
    });
    const h = Math.max(...highs) - gap;
    made = { h, rects: placed.map(({ k, ...r }) => ({ ...r, y: r.y + (h + gap - highs[k]) * share })) };
  } else if (layout === 'grid') {
    const wide = (w - gap * (per - 1)) / per;
    const shape = Math.min(2, Math.max(0.6, sum(pictures.map(shapeOf)) / n));
    const high = wide / shape;
    made = {
      h: Math.ceil(n / per) * (high + gap) - gap,
      rects: pictures.map((p, i) => {
        const f = Math.min(wide / shapeOf(p), high);
        return { id: p.id, x: (i % per) * (wide + gap) + (wide - f * shapeOf(p)) / 2, y: Math.floor(i / per) * (high + gap) + (high - f) * share, w: f * shapeOf(p), h: f };
      }),
    };
  } else if (layout === 'first' && n > 1) {
    const [first, ...others] = pictures;
    const beside = others.slice(0, others.length === 4 ? 2 : 3); // One that is alone below would be larger than the first.
    // Those beside it are together as high as the first one.
    const [flat, gaps] = [sum(beside.map((p) => 1 / shapeOf(p))), gap * (beside.length - 1)];
    const wide = Math.max(w * 0.12, (w - gap - gaps * shapeOf(first)) / (1 + flat * shapeOf(first)));
    const high = wide * flat + gaps;
    const large = w - gap - wide;
    let y = 0;
    const side = beside.map((p) => { const rect = { id: p.id, x: large + gap, y, w: wide, h: wide / shapeOf(p) }; y += rect.h + gap; return rect; });
    const h = Math.max(high, large / shapeOf(first));
    const rest = others.slice(beside.length);
    const below = rest.length ? fillRows(rowsOf(rest, Math.ceil(rest.length / 4)), w, gap) : null;
    made = { h: below ? h + gap + below.h : h, rects: [{ id: first.id, x: 0, y: 0, w: large, h: large / shapeOf(first) }, ...side, ...(below ? below.rects.map((r) => ({ ...r, y: r.y + h + gap })) : [])] };
  } else made = fillRows(rowsOf(pictures, Math.ceil(n / per)), w, gap);
  return { h: Math.max(1, round(made.h)), rects: made.rects.map((r) => ({ id: r.id, x: round(r.x), y: round(r.y), w: Math.max(0.1, round(r.w)), h: Math.max(0.1, round(r.h)) })) };
}

/** The picture of a collage at a spot on the canvas or closest to it, as something to draw on: { id, pic, x, y, w, h }. An image is that as a whole. */
export function surfaceAt(item, spot) {
  if (item.kind !== 'collage') return item;
  const { rects } = arrange(item);
  const far = (r) => Math.hypot(Math.max(item.x + r.x - spot.x, 0, spot.x - item.x - r.x - r.w), Math.max(item.y + r.y - spot.y, 0, spot.y - item.y - r.y - r.h));
  const best = rects.reduce((a, r) => (!a || far(r) < far(a) ? r : a), null); // In a stack that is the first one, on top.
  return best && { id: item.id, pic: best.id, x: item.x + best.x, y: item.y + best.y, w: best.w, h: best.h };
}
/** The picture that a stroke is on. */
export function surfaceOf(item, mark) {
  if (item?.kind !== 'collage') return item;
  const r = arrange(item).rects.find((p) => p.id === mark.pic);
  return r ? { id: item.id, pic: r.id, x: item.x + r.x, y: item.y + r.y, w: r.w, h: r.h } : item;
}
