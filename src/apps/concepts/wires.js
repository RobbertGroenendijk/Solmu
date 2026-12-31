// Where circled parts, their pins and the wires between concepts are. Nothing of this is kept: it all follows from the items.
//
// A circled part has a line to the nearest edge of its picture, with a pin there. Wires go from that pin to the side of a picture or
// text that faces it, or to the pin of another circled part.
const SIDES = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
const GAP = 0.06; // Between two pins on one side, as a part of its length.
const round = (v) => Math.round(v * 10) / 10;

/** The pin of every circled part, by its id: { x, y, dir, size, lead, color }. `lead` is where the line to it starts, on the circle. */
export function pinsOf(items) {
  const images = new Map(items.filter((i) => i.kind === 'image').map((i) => [i.id, i]));
  const sides = new Map(); // The circled parts for each side of a picture.
  for (const part of items) {
    const image = part.kind === 'part' && images.get(part.on);
    if (!image) continue;
    const far = { left: part.x - image.x, right: image.x + image.w - part.x - part.w, top: part.y - image.y, bottom: image.y + image.h - part.y - part.h };
    const side = Object.keys(far).reduce((a, b) => (far[b] < far[a] ? b : a), 'right');
    const key = `${image.id} ${side}`;
    if (!sides.has(key)) sides.set(key, { image, side, parts: [] });
    sides.get(key).parts.push(part);
  }
  const pins = new Map();
  for (const { image, side, parts } of sides.values()) {
    const isUpright = side === 'left' || side === 'right';
    const [from, long] = isUpright ? [image.y, image.h] : [image.x, image.w];
    const size = Math.min(image.w, image.h) * 0.018;
    const gap = Math.min(long * GAP, long / (parts.length + 1));
    const list = parts.map((part) => ({ part, at: isUpright ? part.y + part.h / 2 : part.x + part.w / 2 })).sort((a, b) => a.at - b.at || (a.part.id < b.part.id ? -1 : 1));
    // Next to each other, and all of them on the picture.
    list.forEach((p, i) => { p.at = Math.max(p.at, i ? list[i - 1].at + gap : from + gap / 2); });
    for (let i = list.length - 1, most = from + long - gap / 2; i >= 0; i -= 1, most -= gap) list[i].at = Math.min(list[i].at, most);
    for (const { part, at } of list) {
      const spot = { left: [image.x, at], right: [image.x + image.w, at], top: [at, image.y], bottom: [at, image.y + image.h] }[side];
      let lead = spot;
      let least = Infinity;
      for (let i = 0; i < part.points.length; i += 2) {
        const d = Math.hypot(part.points[i] - spot[0], part.points[i + 1] - spot[1]);
        if (d < least) { least = d; lead = [part.points[i], part.points[i + 1]]; }
      }
      pins.set(part.id, { x: round(spot[0]), y: round(spot[1]), dir: SIDES[side], size, lead, color: part.color });
    }
  }
  return pins;
}

/** Where a wire from this spot ends on a picture or text: in the middle of the side that faces it. */
export function endOn({ x, y, w, h }, from) {
  const past = { left: x - from.x, right: from.x - x - w, top: y - from.y, bottom: from.y - y - h };
  const side = Object.keys(past).reduce((a, b) => (past[b] > past[a] ? b : a));
  const spot = { left: [x, y + h / 2], right: [x + w, y + h / 2], top: [x + w / 2, y], bottom: [x + w / 2, y + h] }[side];
  return { x: round(spot[0]), y: round(spot[1]), dir: SIDES[side] };
}
/** The line of a wire, as the text of an SVG path. It leaves both ends straight. An end without a direction is still being pulled. */
export function curveOf(a, b) {
  const pull = Math.max(Math.hypot(b.x - a.x, b.y - a.y) * 0.4, 1);
  const [dx, dy] = b.dir || [-a.dir[0], -a.dir[1]];
  return `M${a.x} ${a.y}C${round(a.x + a.dir[0] * pull)} ${round(a.y + a.dir[1] * pull)} ${round(b.x + dx * pull)} ${round(b.y + dy * pull)} ${b.x} ${b.y}`;
}
/** Every wire that can be drawn: [{ id, d, end, color, size }]. */
export function wiresOf(items, pins = pinsOf(items)) {
  const known = new Map(items.map((i) => [i.id, i]));
  return items.filter((i) => i.kind === 'wire').map((wire) => {
    const a = pins.get(wire.from);
    const to = known.get(wire.to);
    if (!a || !to) return null;
    const end = to.kind === 'part' ? pins.get(to.id) : endOn(to, a);
    return end ? { id: wire.id, d: curveOf(a, end), end, color: a.color, size: a.size } : null;
  }).filter(Boolean);
}

/** Why these two can't be connected, or null. */
export function wireProblem(items, from, to) {
  const [a, b] = [from, to].map((id) => items.find((i) => i.id === id));
  if (!a || !b) return 'There is nothing to connect.';
  if (b.id === a.on || (b.on && b.on === a.on)) return 'That is on the same picture. Connect it to something else.';
  if (items.some((i) => i.kind === 'wire' && ((i.from === from && i.to === to) || (i.from === to && i.to === from)))) return 'These are connected already.';
  return null;
}
