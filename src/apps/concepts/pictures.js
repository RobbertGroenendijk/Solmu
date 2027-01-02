// Pictures going in, from files, and the whole canvas going out as one.
import { titleOf } from './cards.js';
import { FONT, isClosed, pathOf } from './items.js';
import { CLIP, SCENES, pictureId, svgOf } from './scenes.js';
import { addPicture, addressOf, loadPicture } from './store.js';

const LARGEST = 2560; // Pixels on the longest side. Larger pictures are made smaller, so that a canvas stays quick.
const KEPT = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'];

export const LINE = 1.3; // The height of a line of text, times its size.

const asBlob = (canvas, type, quality) => new Promise((resolve, reject) => { canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Too large'))), type, quality); });
const loadImage = (src) => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('Not a picture')); i.src = src; });

/** Keeps a file as a picture: { src, w, h, name }. Throws when the browser can't show it. id is for one that has to have that. */
export async function takeIn(file, id = undefined) {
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
    return { src: await addPicture({ blob, w, h }, id), w, h, name: titleOf({ kind: 'image', name: file.name }) };
  } finally { URL.revokeObjectURL(address); }
}

export const LARGEST_VIDEO = 50; // MB. Everything also has to fit in a backup.
/** The same for a video. */
export async function takeVideo(file, id = undefined) {
  if (file.size > LARGEST_VIDEO * 1024 * 1024) throw Object.assign(new Error('Too large'), { isLarge: true });
  const address = URL.createObjectURL(file);
  try {
    const video = Object.assign(document.createElement('video'), { muted: true, preload: 'metadata' });
    await new Promise((resolve, reject) => { video.onloadedmetadata = resolve; video.onerror = () => reject(new Error('Not a video')); setTimeout(() => reject(new Error('Not a video')), 15000); video.src = address; });
    const [w, h] = [video.videoWidth, video.videoHeight];
    if (!w || !h) throw new Error('Nothing to see');
    const blob = new Blob([file], { type: VIDEO.test(file.type) ? file.type : 'video/mp4' });
    return { src: await addPicture({ blob, w, h }, id), w, h, name: titleOf({ kind: 'video', name: file.name }) };
  } finally { URL.revokeObjectURL(address); }
}
const VIDEO = /^video\/(mp4|webm|quicktime|ogg|x-m4v)$/;
export const isVideo = (file) => file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name);

/** Draws the pictures of the example, and keeps its video, when they are not there yet. */
export async function drawExample() {
  if (!await loadPicture(CLIP)) {
    const { default: clip } = await import('./clip.js');
    await addPicture({ blob: new Blob([Uint8Array.from(atob(clip.split(',')[1]), (c) => c.charCodeAt(0))], { type: 'video/mp4' }), w: 480, h: 300 }, CLIP);
  }
  for (const [scene, drawing] of Object.entries(SCENES)) {
    const id = pictureId(scene);
    if (!await loadPicture(id)) await takeIn(new File([svgOf(drawing)], `${drawing.name}.svg`, { type: 'image/svg+xml' }), id); // eslint-disable-line no-await-in-loop
  }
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

/** In a stack of pictures, what is on top is drawn last. */
function fromBelow(all) {
  const isIn = (el) => el.closest('.collage-pictures');
  const z = (el) => Number(el.closest('.concept-tile')?.style.zIndex) || 0;
  const inside = [...all].filter(isIn).sort((a, b) => z(a) - z(b));
  return [...all].map((el) => (isIn(el) ? inside.shift() : el));
}

/**
 * The whole graph as one PNG. It is drawn from what is on screen, so that it looks the same: everything with data-draw in a node says
 * what it is. snapshot is that of the canvas, and items are those of the boards inside it too.
 */
export async function asPicture({ box, view, wires }, items) {
  const from = box.getBoundingClientRect();
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: (r.left - from.left - view.x) / view.z, y: (r.top - from.top - view.y) / view.z, w: r.width / view.z, h: r.height / view.z }; };
  const nodes = [...box.querySelectorAll('[data-draw="card"]')];
  const loose = items.filter((i) => i.kind === 'stroke' && !i.on);
  const boxes = [...box.querySelectorAll('[data-box]')];
  const rects = [...nodes.map(rectOf), ...boxes.map(rectOf), ...loose];
  const [l, t] = [Math.min(...rects.map((i) => i.x)) - 60, Math.min(...rects.map((i) => i.y)) - 60];
  const [w, h] = [Math.max(...rects.map((i) => i.x + i.w)) + 60 - l, Math.max(...rects.map((i) => i.y + i.h)) + 60 - t];
  const f = Math.min(2, 6000 / Math.max(w, h));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(w * f), height: Math.ceil(h * f) });
  const c = canvas.getContext('2d');
  await document.fonts?.ready;
  c.fillStyle = '#2c2c2c';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.scale(f, f);
  c.translate(-l, -t);

  const line = (d, color, width) => { Object.assign(c, { strokeStyle: color, lineWidth: width, lineCap: 'round', lineJoin: 'round' }); c.stroke(new Path2D(d)); };
  const mark = (i) => {
    const { color, fill } = i.of ? items.find((o) => o.id === i.of) || {} : i;
    if (!color) return;
    if (i.shape === 'text') {
      Object.assign(c, { font: `600 ${i.size}px ${FONT}`, textBaseline: 'middle', textAlign: 'left', lineJoin: 'round', strokeStyle: '#000a', lineWidth: i.size * 0.2, fillStyle: color });
      i.text.split('\n').forEach((part, k) => { const at = [i.points[0], i.points[1] + (k + 0.5) * i.size * 1.2]; c.strokeText(part, ...at); c.fillText(part, ...at); });
      return;
    }
    if (fill && isClosed(i)) { Object.assign(c, { fillStyle: color, globalAlpha: fill / 100 }); c.fill(new Path2D(pathOf(i))); c.globalAlpha = 1; }
    line(pathOf(i), color, i.width);
  };
  const outline = (r, style) => {
    c.beginPath();
    c.roundRect(r.x, r.y, r.w, r.h, [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius].map((v) => parseFloat(v) || 0));
  };
  const block = (r, style) => {
    outline(r, style);
    c.fillStyle = style.backgroundColor;
    c.fill();
  };
  const text = (el, r, style, isMiddle, side = 'left') => {
    const [size, padX, padY] = [parseFloat(style.fontSize), parseFloat(style.paddingLeft) || 0, parseFloat(style.paddingTop) || 0];
    const high = parseFloat(style.lineHeight) || size * LINE;
    Object.assign(c, { font: `${style.fontWeight} ${size}px ${FONT}`, fillStyle: style.color, textBaseline: 'middle', textAlign: isMiddle ? 'center' : ['center', 'right'].includes(side) ? side : 'left' });
    const from = { center: r.x + r.w / 2, right: r.x + r.w - padX }[side] ?? r.x + padX;
    if (isMiddle) { c.fillText(el.textContent, r.x + r.w / 2, r.y + r.h / 2); return; }
    linesOf(el.textContent, r.w - padX * 2 + 0.5, (s) => c.measureText(s).width).forEach((part, k) => c.fillText(part, from, r.y + padY + (k + 0.5) * high));
  };

  for (const el of boxes) {
    const frame = el.querySelector('.box-frame');
    const [r, style] = [rectOf(frame), getComputedStyle(frame)];
    block(r, style);
    const width = parseFloat(style.borderTopWidth) || 0;
    if (width) { const half = width / 2; outline({ x: r.x + half, y: r.y + half, w: r.w - width, h: r.h - width }, style); Object.assign(c, { strokeStyle: style.borderTopColor, lineWidth: width }); c.stroke(); }
    for (const part of el.querySelectorAll('.box-title:not(.is-empty), .box-text')) { const own = getComputedStyle(part); text(part, rectOf(part), own, false, own.textAlign); }
  }
  wires.forEach((i) => { line(i.d, i.color, i.width); if (i.arrow) { c.fillStyle = i.color; c.fill(new Path2D(i.arrow)); } });
  loose.forEach(mark);
  for (const node of nodes) {
    Object.assign(c, { shadowColor: '#0006', shadowBlur: 10 * f, shadowOffsetY: 3 * f });
    block(rectOf(node), getComputedStyle(node));
    c.shadowColor = 'transparent';
    for (const el of fromBelow(node.querySelectorAll('[data-draw], .node-title p span, .label:not(.is-empty), .department-dot, .approval-dot, .merged-source > span, .merged-source .dot, .check, .task-choice, .task-choice .dot'))) {
      const [r, style] = [rectOf(el), getComputedStyle(el)];
      if (el.dataset.draw === 'tile') {
        const address = await addressOf(el.dataset.src); // eslint-disable-line no-await-in-loop
        const owner = items.find((i) => i.id === el.dataset.owner);
        c.save();
        outline(r, style);
        c.clip();
        if (address) c.drawImage(await loadImage(address), r.x, r.y, r.w, r.h); // eslint-disable-line no-await-in-loop
        c.translate(r.x, r.y);
        c.scale(r.w / owner.w, r.h / owner.h);
        c.translate(-owner.x, -owner.y);
        items.forEach((i) => { if (i.kind === 'mark' && i.on === owner.id) mark(i); });
        c.restore();
      } else if (el.dataset.draw === 'video') {
        const video = el.querySelector('video');
        c.save();
        outline(r, style);
        c.clip();
        c.fillStyle = '#1b1b1b';
        c.fillRect(r.x, r.y, r.w, r.h);
        if (video?.readyState > 1) c.drawImage(video, r.x, r.y, r.w, r.h);
        c.restore();
      } else if (el.dataset.draw === 'picture') {
        const image = items.find((i) => i.id === el.dataset.picture);
        const address = await addressOf(image.src); // eslint-disable-line no-await-in-loop
        c.save();
        outline(r, style);
        c.clip();
        if (address) c.drawImage(await loadImage(address), r.x, r.y, r.w, r.h); // eslint-disable-line no-await-in-loop
        c.restore();
        c.save();
        c.translate(r.x - image.x, r.y - image.y);
        items.forEach((i) => { if (i.on === image.id && i.points) mark(i); });
        c.restore();
      } else if (el.dataset.draw === 'flag' || el.matches('.dot')) {
        block(r, style);
        c.save();
        c.translate(r.x + r.w / 2 - 8.5, r.y + r.h / 2 - 8.5);
        c.scale(17 / 16, 17 / 16);
        for (const part of el.querySelectorAll('path, circle')) {
          const shape = part.tagName === 'path' ? new Path2D(part.getAttribute('d')) : new Path2D();
          if (part.tagName === 'circle') shape.arc(...['cx', 'cy', 'r'].map((a) => Number(part.getAttribute(a))), 0, Math.PI * 2);
          if (part.getAttribute('fill') !== 'none') { c.fillStyle = style.color; c.fill(shape); }
          if (part.getAttribute('stroke')) { Object.assign(c, { strokeStyle: style.color, lineWidth: Number(part.getAttribute('stroke-width')) || 1, lineCap: 'butt', lineJoin: 'miter' }); c.stroke(shape); }
        }
        c.restore();
      } else if (el.dataset.draw === 'text' || el.matches('.node-title p span')) text(el, r, style);
      else if (el.matches('.merged-source > span')) text(el.firstChild, r, style); // Without what is below the name.
      else { block(r, style); if (el.dataset.draw === 'badge' || el.matches('.label')) text(el, r, style, true); if (el.matches('.check') && el.firstChild) text({ textContent: '✓' }, r, style, true); }
    }
  }
  // The pins that have a wire.
  for (const { a, b } of wires) for (const p of [a, b]) { c.beginPath(); c.arc(p.x, p.y, 6.5, 0, Math.PI * 2); Object.assign(c, { fillStyle: '#d8d8d8', strokeStyle: '#1e1e1e', lineWidth: 2 }); c.fill(); c.stroke(); }
  return asBlob(canvas, 'image/png');
}
