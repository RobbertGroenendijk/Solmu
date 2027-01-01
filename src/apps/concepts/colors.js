// The colours in a picture.
import { loadPicture } from './store.js';

const hex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
/** How much two colours differ to the eye, about. */
const apart = ([r, g, b], [x, y, z]) => { const m = (r + x) / 2; return Math.sqrt((2 + m / 256) * (r - x) ** 2 + 4 * (g - y) ** 2 + (2 + (255 - m) / 256) * (b - z) ** 2); };
const LEAST = 48;

/** The main colours in pixels (r, g, b, a after each other), those that cover the most first. Colours that look like one they have already are left out. */
export function mainColorsOf(data, most = 6) {
  const boxes = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const box = boxes.get(key) || [0, 0, 0, 0];
    box[0] += data[i]; box[1] += data[i + 1]; box[2] += data[i + 2]; box[3] += 1;
    boxes.set(key, box);
  }
  const all = [...boxes.values()].map(([r, g, b, n]) => ({ rgb: [r / n, g / n, b / n], n }));
  const found = [];
  while (found.length < most) {
    // What covers a lot counts, and so does what stands out from the others.
    let best = null;
    for (const c of all) {
      const far = found.length ? Math.min(...found.map((f) => apart(f.rgb, c.rgb))) : 200;
      const worth = Math.sqrt(c.n) * Math.min(far, 200);
      if (far >= LEAST && (!best || worth > best.worth)) best = { ...c, worth };
    }
    if (!best) break;
    found.push(best);
  }
  return found.sort((a, b) => b.n - a.n).map((f) => hex(f.rgb));
}

async function drawn(src, w, h, fit = null) {
  const kept = await loadPicture(src);
  if (!kept) return null;
  const image = await createImageBitmap(kept.blob);
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (fit) c.drawImage(image, Math.min(image.width - 1, Math.floor(fit.x * image.width)), Math.min(image.height - 1, Math.floor(fit.y * image.height)), 1, 1, 0, 0, 1, 1); else c.drawImage(image, 0, 0, w, h);
  return c.getImageData(0, 0, w, h).data;
}
export async function mainColors(src, most) { const data = await drawn(src, 96, 96); return data ? mainColorsOf(data, most) : []; }
/** The colour at a spot, at shares of the width and height of a picture. */
export async function colorAt(src, spot) { const data = await drawn(src, 1, 1, spot); return data ? hex([...data.slice(0, 3)]) : null; }
