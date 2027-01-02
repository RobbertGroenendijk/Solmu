// Files in payloads. They are kept in this browser, in IndexedDB, because they don't fit where the tasks are. A file never
// changes and has an id of its own, so tasks and projects can use the same one.
import { newId } from './graph.js';
import { filesIn } from './payload.js';
import { isTeam } from './shared.js';

const DAY = 24 * 60 * 60 * 1000;
export const LARGEST = 25; // MB

/** Pictures of the example, which are always there. */
const svg = (inside) => new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300">${inside}</svg>`], { type: 'image/svg+xml' });
const EXAMPLES = {
  'example-camp': () => svg('<rect width="480" height="300" fill="#26324a"/><circle cx="380" cy="62" r="26" fill="#f4e6b8"/><path d="M0 210 110 120 200 190 320 100 480 200V300H0z" fill="#33456a"/><path d="M0 240h480v60H0z" fill="#1d2738"/><path d="M90 250 150 160l60 90z" fill="#c98b5b"/><path d="M150 160v90l-18 0z" fill="#8f5c39"/><path d="M270 250 320 180l50 70z" fill="#b97a8a"/><path d="M320 180v70l-15 0z" fill="#7d4b59"/><path d="M232 252q-10-22 8-40 20 20 10 40z" fill="#ffb347"/><path d="M236 252q-4-12 5-22 10 11 4 22z" fill="#fff0a8"/>'),
};

let opened = null;
function open() {
  opened ||= new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(new Error('No storage')); return; }
    const ask = indexedDB.open('solmu-files', 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore('files');
    ask.onsuccess = () => { ask.result.onversionchange = () => { ask.result.close(); opened = null; }; resolve(ask.result); };
    ask.onerror = () => reject(ask.error);
  }).catch((error) => { opened = null; throw error; });
  return opened;
}
async function using(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const work = db.transaction('files', mode);
    const request = fn(work.objectStore('files'));
    work.oncomplete = () => resolve(request?.result);
    work.onabort = () => reject(work.error || new Error('Not stored'));
  });
}

/** The file as a Blob, or null when it is not in this browser. */
export const loadFile = async (id) => EXAMPLES[id]?.() || (await using('readonly', (store) => store.get(id)).catch(() => null))?.blob || null;
/** Keeps a file, and gives its id. */
export async function keepFile(blob, id = newId() + newId()) {
  await using('readwrite', (store) => store.put({ blob, at: Date.now() }, id));
  shown.delete(id);
  return id;
}
const shown = new Map();
/** An address to show a picture with, or null when it is not there. */
export function addressOf(id) {
  if (!shown.has(id)) shown.set(id, loadFile(id).then((blob) => blob && URL.createObjectURL(blob)));
  return shown.get(id);
}

/** Deletes files that nothing in this browser uses. New ones stay for a day, because undo may still bring them back. */
export async function tidyFiles(now = Date.now()) {
  if (isTeam()) return; // What a team shares is not all here.
  const said = Object.keys(localStorage).filter((key) => key.startsWith('solmu')).map((key) => localStorage.getItem(key)).join('\n');
  await using('readwrite', (store) => {
    store.openCursor().onsuccess = ({ target: { result: at } }) => {
      if (!at) return;
      if (now - at.value.at > DAY && !said.includes(at.key)) at.delete();
      at.continue();
    };
  });
}

// ---- In a file, as text ----

const asText = (blob) => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
/** The files of these boards: { id: data }, or null without any. Those that there is no room for are left out, and room says so. */
export async function filesOf(nodes, room) {
  const files = {};
  for (const id of filesIn(nodes)) {
    const blob = EXAMPLES[id] ? null : await loadFile(id); // eslint-disable-line no-await-in-loop
    if (!blob) continue;
    if (blob.size > room.left) { room.isLacking = true; continue; }
    room.left -= blob.size;
    files[id] = await asText(blob); // eslint-disable-line no-await-in-loop
  }
  return Object.keys(files).length ? files : null;
}
/** Keeps the files that came along in a file. One that is here already stays as it is. */
export async function putFiles(files) {
  for (const [id, data] of Object.entries(files && typeof files === 'object' ? files : {})) {
    const [, type, body] = (typeof data === 'string' && /^[\w-]{1,60}$/.test(id) && data.match(/^data:([\w.+-]+\/[\w.+-]+)?[^,]*;base64,(.*)$/s)) || [];
    if (body === undefined || await loadFile(id)) continue; // eslint-disable-line no-await-in-loop
    try { await keepFile(new Blob([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], { type }), id); } catch { /* It is damaged, or there is no room. */ } // eslint-disable-line no-await-in-loop
  }
}
