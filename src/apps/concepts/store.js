// Where concept canvases and their pictures are kept: in this browser, in IndexedDB, because pictures don't fit in the room that
// the task graph has. A canvas belongs to a project. When a team shares its projects, canvases still stay in this browser.
//   canvases   by the id of the project: { items, rev }
//   pictures   by their own id: { blob, w, h, at }
//   earlier    canvases as they were before collages had a board inside
// Version 2 has those, and 3 is from when there were palettes, links, videos, boxes and comments, 4 from when videos had lists. A tab that is still open with an older
// Solmu can't save any more then, so it can't take away what it doesn't know.
import { departmentsFor, learnDepartments } from '../../lib/departments.js';
import { newId } from '../../lib/graph.js';
import { everyOf } from './nest.js';
import { merged, picturesIn, readItems, withPictures } from './items.js';

const DAY = 24 * 60 * 60 * 1000;
let opened = null;
function open() {
  opened ||= new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(new Error('No storage')); return; }
    const ask = indexedDB.open('solmu-concepts', 4);
    ask.onupgradeneeded = ({ oldVersion }) => {
      if (!oldVersion) { ask.result.createObjectStore('canvases'); ask.result.createObjectStore('pictures'); }
      if (oldVersion >= 2) return;
      const earlier = ask.result.createObjectStore('earlier');
      if (oldVersion) ask.transaction.objectStore('canvases').openCursor().onsuccess = ({ target: { result: at } }) => { if (!at) return; earlier.put(at.value, at.key); at.continue(); };
    };
    ask.onsuccess = () => { ask.result.onversionchange = () => { ask.result.close(); opened = null; }; resolve(ask.result); };
    ask.onerror = () => reject(ask.error);
  }).catch((error) => { opened = null; throw error; });
  return opened;
}
/** Does something with one of the two stores. `fn` gets the store and can give a request to wait for. It is all done, or nothing. */
async function using(name, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const work = db.transaction(name, mode);
    let result;
    work.oncomplete = () => resolve(result);
    work.onabort = () => reject(work.error || new Error('Not stored'));
    work.onerror = () => reject(work.error);
    const keep = (request, then) => { request.onsuccess = () => { result = request.result; then?.(request.result); }; };
    fn(work.objectStore(name), keep, (value) => { result = value; });
  });
}

const news = globalThis.BroadcastChannel ? new BroadcastChannel('solmu-concepts') : null;
news?.unref?.(); // In the tests.
const listeners = new Set();
/** Calls back when this canvas was saved, here or in another tab. */
export function onSaved(project, callback) {
  const hear = (id) => { if (id === project) callback(); };
  listeners.add(hear);
  const stop = onOtherTab(project, callback);
  return () => { listeners.delete(hear); stop(); };
}
/** Calls back when another tab saved this canvas. */
export function onOtherTab(project, callback) {
  const hear = (e) => { if (e.data === project) callback(); };
  news?.addEventListener('message', hear);
  return () => news?.removeEventListener('message', hear);
}

export async function loadCanvas(project) {
  const kept = await using('canvases', 'readonly', (store, keep) => keep(store.get(project)));
  return { items: readItems(kept?.items), rev: kept?.rev || 0 };
}
/** Keeps a canvas. `base` is that of the load or save before. When another tab saved since, both are put together. Gives what is kept. */
export async function saveCanvas(project, items, base) {
  const kept = await using('canvases', 'readwrite', (store, keep, give) => {
    keep(store.get(project), (now) => {
      const next = { items: now && now.rev !== base.rev ? merged(base.items, items, readItems(now.items)) : items, rev: (now?.rev || 0) + 1 };
      store.put(next, project);
      give(next);
    });
  });
  news?.postMessage(project);
  listeners.forEach((hear) => hear(project));
  return kept;
}
export const forgetCanvas = (project) => using('canvases', 'readwrite', (store) => { store.delete(project); });
/** Gives another project the same canvas. They can use the same pictures, because those never change. */
export async function copyCanvas(from, to) {
  const { items } = await loadCanvas(from);
  if (items.length) await saveCanvas(to, items, { items: [], rev: 0 });
}

// ---- Pictures ----

const shown = new Map(); // An address for every picture that was shown, by its id.
/** id is only given for pictures of the example, which are always the same. */
export async function addPicture({ blob, w, h }, id = newId() + newId()) {
  await using('pictures', 'readwrite', (store) => { store.put({ blob, w, h, at: Date.now() }, id); });
  shown.delete(id); // It could have been asked for when it wasn't there.
  return id;
}
export const loadPicture = (id) => using('pictures', 'readonly', (store, keep) => keep(store.get(id)));
/** An address to show a picture with, or null when it is not there. */
export function addressOf(id) {
  if (!shown.has(id)) shown.set(id, loadPicture(id).then((p) => (p ? URL.createObjectURL(p.blob) : null)).catch(() => { shown.delete(id); return null; }));
  return shown.get(id);
}

/** Deletes pictures that no canvas uses. New ones are left alone for a day, because undo may still bring them back. */
export async function tidyPictures(now = Date.now()) {
  const canvases = await using('canvases', 'readonly', (store, keep) => keep(store.getAll()));
  const used = new Set(canvases.flatMap((c) => picturesIn(readItems(c.items))));
  await using('pictures', 'readwrite', (store) => {
    store.openCursor().onsuccess = ({ target: { result: at } }) => {
      if (!at) return;
      if (!used.has(at.key) && now - at.value.at > DAY) at.delete();
      at.continue();
    };
  });
}

// ---- In a file, with the pictures as text ----

const asText = (blob) => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
const PICTURE = /^data:(image\/(png|jpeg|webp|gif|avif)|video\/(mp4|webm|quicktime|ogg|x-m4v));base64,/;
const ROOM = 200e6; // Bytes of videos in one file. A browser can't make one that is much larger.
export const roomForVideos = () => ({ left: ROOM, isLacking: false });

/** { items, pictures: { id: { data, w, h } }, departments }, or null when there is nothing on the canvas. Videos that there is no room for are left out, and room says so. */
export async function canvasFile(project, room = roomForVideos()) {
  const { items } = await loadCanvas(project);
  if (!items.length) return null;
  const pictures = {};
  for (const id of picturesIn(items)) {
    const p = await loadPicture(id); // eslint-disable-line no-await-in-loop
    const isVideo = p?.blob.type.startsWith('video/');
    if (isVideo && p.blob.size > room.left) { room.isLacking = true; continue; }
    if (isVideo) room.left -= p.blob.size;
    if (p) pictures[id] = { data: await asText(p.blob), w: p.w, h: p.h }; // eslint-disable-line no-await-in-loop
  }
  // With the departments in it, for a browser that doesn't have those.
  return { items, pictures, departments: departmentsFor({ nodes: everyOf(items).flatMap((i) => [i.department, ...(i.departments || [])]).filter(Boolean).map((department) => ({ department })) }) };
}
/** Puts such a canvas in a project, in place of what is there. With put, that says what becomes of the items and what is there. */
export async function putCanvas(project, file, put = (items) => items) {
  const items = readItems(file?.items);
  if (!items.length) return;
  learnDepartments(file.departments);
  const names = new Map();
  for (const id of picturesIn(items)) {
    const p = file.pictures?.[id];
    if (!PICTURE.test(p?.data)) continue;
    const [head, body] = p.data.split(',');
    let bytes;
    try { bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0)); } catch { continue; }
    const blob = new Blob([bytes], { type: head.slice(5, head.indexOf(';')) });
    names.set(id, await addPicture({ blob, w: Number(p.w) || 0, h: Number(p.h) || 0 })); // eslint-disable-line no-await-in-loop
  }
  const now = await loadCanvas(project);
  await saveCanvas(project, put(withPictures(items, names), now.items), now);
}
