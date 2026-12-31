// How the pictures of a collage node are arranged. Nobody places them by hand: where each one is follows from the arrangement, the
// width of the node and the pictures themselves. Pictures are never cropped.
//
// collage = { pictures: [{ id, src, w, h }], layout, per, gap, align }
//   w and h  the size of the picture itself, for its shape
//   per      how many go next to each other, or 0 to choose that by how many there are
//   align    'top', 'center' or 'bottom', where pictures next to each other are not equally high
export const LAYOUTS = [['rows', 'Rows'], ['columns', 'Columns'], ['grid', 'Grid'], ['first', 'Large first'], ['side', 'Side by side'], ['stack', 'Stacked']];
export const HINTS = {
  rows: 'Every row is filled, and its pictures are equally high.',
  columns: 'All pictures are equally wide, each in the shortest column.',
  grid: 'Every picture gets the same space.',
  first: 'The first picture is large, with the next ones beside it.',
  side: 'All in one row, equally high.',
  stack: 'All below each other, equally wide.',
};
export const ALIGNS = [['top', 'Top'], ['center', 'Middle'], ['bottom', 'Bottom']];
export const hasPer = (layout) => ['rows', 'columns', 'grid'].includes(layout);
export const hasAlign = (layout) => ['columns', 'grid'].includes(layout);
export const MOST = 8; // Next to each other.
export const LARGEST_GAP = 60;
const EMPTY = 160; // The height without pictures.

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
const SHARE = { top: 0, center: 0.5, bottom: 1 };

/** Where every picture is, from the corner of the collage: { rects: [{ id, x, y, w, h }], h }. */
export function arrange(collage, w = collage.w) {
  const { pictures, layout, align } = collage;
  const n = pictures.length;
  if (!n) return { rects: [], h: EMPTY };
  const per = layout === 'side' ? n : layout === 'stack' ? 1 : perOf(collage);
  const gap = Math.min(collage.gap, w / (per * 3)); // A narrow collage still has to show something.
  const share = SHARE[align] ?? 0.5;
  let made;
  if (layout === 'columns') {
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
  const best = rects.reduce((a, r) => (!a || far(r) < far(a) ? r : a), null);
  return best && { id: item.id, pic: best.id, x: item.x + best.x, y: item.y + best.y, w: best.w, h: best.h };
}
/** The picture that a stroke is on. */
export function surfaceOf(item, mark) {
  if (item?.kind !== 'collage') return item;
  const r = arrange(item).rects.find((p) => p.id === mark.pic);
  return r ? { id: item.id, pic: r.id, x: item.x + r.x, y: item.y + r.y, w: r.w, h: r.h } : item;
}
