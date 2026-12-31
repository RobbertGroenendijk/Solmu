// Pictures going in, from files, and the whole canvas going out as one.
import { cardsOf, titleOf } from './cards.js';
import { inOrder, lettersOn, pathOf } from './items.js';
import { pinsOf, wiresOf } from './wires.js';
import { addPicture, addressOf } from './store.js';

const LARGEST = 2560; // Pixels on the longest side. Larger pictures are made smaller, so that a canvas stays quick.
const KEPT = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'];
export const FONT = "'Source Sans 3', 'Source Sans Pro', system-ui, sans-serif";
export const LINE = 1.3; // The height of a line of text, times its size.
export const PADDING = 0.45; // Around a text, times its size.

const asBlob = (canvas, type, quality) => new Promise((resolve, reject) => { canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Too large'))), type, quality); });
const loadImage = (src) => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('Not a picture')); i.src = src; });

/** Keeps a file as a picture: { src, w, h, name }. Throws when the browser can't show it. */
export async function takeIn(file) {
  const address = URL.createObjectURL(file);
  try {
    const image = await loadImage(address);
    // An SVG can be without a size of its own.
    const [w, h] = [image.naturalWidth || 800, image.naturalHeight || 800];
    const f = Math.min(1, LARGEST / Math.max(w, h));
    let blob = file;
    if (f < 1 && file.type !== 'image/gif' || !KEPT.includes(file.type)) {
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w * f)), height: Math.max(1, Math.round(h * f)) });
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      blob = await asBlob(canvas, 'image/webp', 0.9);
    }
    return { src: await addPicture({ blob, w, h }), w, h, name: titleOf({ kind: 'image', name: file.name }) };
  } finally { URL.revokeObjectURL(address); }
}

/** Where a text breaks into lines, as the browser does it. `measure` gives the width of a piece. */
export function linesOf(text, width, measure) {
  return text.split('\n').flatMap((part) => {
    const lines = [];
    let line = '';
    for (const word of part.match(/\S+\s*|\s+/g) || ['']) {
      if (line && measure((line + word).trimEnd()) > width) { lines.push(line); line = ''; }
      line += word;
      // A word that is too long by itself.
      while (measure(line.trimEnd()) > width && line.trimEnd().length > 1) {
        let n = line.trimEnd().length - 1;
        while (n > 1 && measure(line.slice(0, n)) > width) n -= 1;
        lines.push(line.slice(0, n));
        line = line.slice(n);
      }
    }
    return [...lines, line];
  });
}

/** Everything on a canvas as one PNG. */
export async function asPicture(items) {
  const all = inOrder(items);
  const layout = cardsOf(items);
  const pins = pinsOf(items, layout);
  const wires = wiresOf(items, pins, layout);
  const rects = all.map((i) => layout.cards.get(i.id) || i);
  const [l, t] = [Math.min(...rects.map((i) => i.x)) - 40, Math.min(...rects.map((i) => i.y)) - 40];
  const [w, h] = [Math.max(...rects.map((i) => i.x + i.w)) + 40 - l, Math.max(...rects.map((i) => i.y + i.h)) + 40 - t];
  const f = Math.min(2, 6000 / Math.max(w, h));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(w * f), height: Math.ceil(h * f) });
  const c = canvas.getContext('2d');
  await document.fonts?.load(`26px ${FONT}`).catch(() => {});
  c.fillStyle = '#2c2c2c';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.scale(f, f);
  c.translate(-l, -t);
  const box = (x, y, bw, bh, r, color) => { c.beginPath(); c.roundRect(x, y, bw, bh, r); c.fillStyle = color; c.fill(); };
  /** The title of a card, and the numbers at its left. They go over what is on the picture. */
  const front = (i) => {
    const card = layout.cards.get(i.id);
    const { x, y, unit, head, badge, side } = card;
    const r = 5 * unit;
    const isFilled = i.kind === 'text' && i.fill;
    box(x, y, card.w, head, [r, r, 0, 0], isFilled ? i.fill : '#616161');
    if (isFilled) box(x, y, card.w, head, [r, r, 0, 0], '#0000002e');
    Object.assign(c, { font: `600 ${17 * unit}px ${FONT}`, fillStyle: isFilled ? lettersOn(i.fill) : '#ffffff', textBaseline: 'middle', textAlign: 'left' });
    let title = titleOf(i);
    const room = card.w - 24 * unit;
    while (title.length > 1 && c.measureText(title).width > room) title = `${title.replace(/…$/, '').slice(0, -1)}…`;
    c.fillText(title, x + 12 * unit, y + head / 2);
    if (card.parts.length) box(x, y + head, side, card.h - head, [0, 0, 0, r], '#484848');
    card.parts.forEach((part, k) => {
      const [bx, by] = [x + side / 2, i.y + badge * (0.7 + k * 1.25)];
      box(bx - badge / 2, by - badge / 2, badge, badge, badge * 0.2, part.color);
      Object.assign(c, { font: `700 ${badge * 0.6}px ${FONT}`, fillStyle: lettersOn(part.color), textAlign: 'center' });
      c.fillText(String(k + 1), bx, by);
    });
    c.textAlign = 'left';
  };
  const back = (i) => { const card = layout.cards.get(i.id); Object.assign(c, { shadowColor: '#0006', shadowBlur: 10 * card.unit * f, shadowOffsetY: 3 * card.unit * f }); box(card.x, card.y, card.w, card.h, 5 * card.unit, (i.kind === 'text' && i.fill) || '#484848'); c.shadowColor = 'transparent'; };
  for (const [k, i] of all.entries()) {
    if (i.kind === 'image') {
      back(i);
      const address = await addressOf(i.src); // eslint-disable-line no-await-in-loop
      if (address) c.drawImage(await loadImage(address), i.x, i.y, i.w, i.h); // eslint-disable-line no-await-in-loop
    } else if (i.kind === 'stroke' || i.kind === 'part') {
      Object.assign(c, { strokeStyle: i.color, lineWidth: i.width, lineCap: 'round', lineJoin: 'round' });
      if (i.fill) { Object.assign(c, { fillStyle: i.color, globalAlpha: i.fill / 100 }); c.fill(new Path2D(pathOf(i))); c.globalAlpha = 1; }
      const pin = pins.get(i.id);
      if (pin) c.stroke(new Path2D(`M${pin.lead}L${pin.x} ${pin.y}`));
      c.stroke(new Path2D(pathOf(i)));
    } else {
      const hasCard = layout.cards.has(i.id);
      if (hasCard) { back(i); front(i); }
      const pad = i.size * PADDING;
      if (i.fill && !hasCard) { c.fillStyle = i.fill; c.fillRect(i.x, i.y, i.w, i.h); }
      Object.assign(c, { font: `${i.size}px ${FONT}`, fillStyle: i.color, textBaseline: 'middle' });
      linesOf(i.text, i.w - pad * 2 + 0.5, (s) => c.measureText(s).width).forEach((line, k) => c.fillText(line, i.x + pad, i.y + pad + (k + 0.5) * i.size * LINE));
    }
    // After the last thing on a picture.
    const image = i.kind === 'image' ? i.id : i.on;
    if (image && layout.cards.has(image) && all[k + 1]?.on !== image) front(all.find((o) => o.id === image));
  }
  const dot = ({ x, y }, size, color) => { c.beginPath(); c.arc(x, y, size, 0, Math.PI * 2); c.fillStyle = color; c.fill(); };
  for (const { d, end, color, size, width } of wires) { Object.assign(c, { strokeStyle: color, lineWidth: width }); c.stroke(new Path2D(d)); dot(end, size, color); }
  for (const pin of pins.values()) { dot(pin, pin.size, pin.color); }
  return asBlob(canvas, 'image/png');
}
