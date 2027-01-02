// Payloads. Together they are a map that moves along the wires: every payload has a name, and holds keys with a value, like a
// struct. Each task on the way can add its part, and can get a payload by its name.
//
// payload = [{ id, name, keys: [{ id, key, type, value }] }] on a task: only what this task adds
// gets    = [name] on a task: the payloads that it opens, out of what comes in
//
// What comes in is never stored. It is put together from the tasks before, so it is always what those have now. Two tasks can
// give the same key a value. Then the one that is last on the way counts, and the others are still there behind it.
import { boardOf, flagOf, flowOf, hasSubTasks, labelOf, locate, mergedOf, newId, nodeOf, once, passesOn, placeOf, rootOf, boardsOf, sourcesOf, trailOf } from './graph.js';

/**
 * What a value can be. To add a type: give it a line here, a way to read it below, and a field and a view in Payload.jsx.
 * Files are from before there were keys, so they can be looked at but not added.
 */
export const TYPES = [
  { id: 'string', name: 'Text' },
  { id: 'file', name: 'File', isOld: true },
];
export const MOST_KEYS = 60; // On one task.
/** Characters in one value. Everything has to fit in the browser. */
export const LONGEST = 20000;
const ID = /^[\w-]{1,60}$/;
const NAME = 60;

export const isAddress = (text) => typeof text === 'string' && text.length <= 2000 && /^https?:\/\/[^\s<>"]+$/.test(text);
export const isPicture = ({ type, value }) => type === 'file' && /^image\/(png|jpeg|webp|gif|avif|svg\+xml)$/.test(value.type);
/** A short name for an address: its last part, or the site. */
export function nameOfLink(address) {
  const { hostname, pathname } = new URL(address);
  const last = pathname.split('/').filter(Boolean).at(-1);
  try { return last ? decodeURIComponent(last) : hostname; } catch { return last; }
}

// ---- What a task adds ----

export const makeKey = (key = '', value = '', type = 'string') => ({ id: newId(), key, type, value });
export const makePayload = (name = '', keys = [makeKey()]) => ({ id: newId(), name, keys });
/** What to change on a task for its payloads, or for what it gets. */
export const withPayload = (payload) => ({ payload: payload.length ? payload : undefined });
export const withGets = (gets) => ({ gets: gets.length ? gets : undefined });
export const countKeys = (payload = []) => payload.reduce((n, p) => n + p.keys.length, 0);

/** Gives keys a value: [{ payload, key, value }]. One that this task has already, gets the new value. */
export const putIn = (payload = [], news) => news.reduce((all, { payload: name, key, value }) => {
  const there = all.find((p) => p.name.trim() === name);
  if (!there) return [...all, makePayload(name, [makeKey(key, value)])];
  const has = there.keys.some((k) => k.key.trim() === key);
  return all.map((p) => (p !== there ? p : { ...p, keys: has ? p.keys.map((k) => (k.key.trim() === key ? { ...k, type: 'string', value } : k)) : [...p.keys, makeKey(key, value)] }));
}, payload);

// ---- Reading ----

const plain = (v, most) => (typeof v === 'string' ? v.slice(0, most) : '');
const idOf = (v) => (ID.test(v ?? '') ? String(v) : newId());
function readValue(type, value) {
  if (type === 'file') return ID.test(value?.id ?? '') ? { type, value: { id: value.id, type: /^[\w.+-]+\/[\w.+-]+$/.test(value.type) ? value.type : 'application/octet-stream', size: Number(value.size) > 0 ? Number(value.size) : 0 } } : null;
  return typeof value === 'string' ? { type: 'string', value: value.slice(0, LONGEST) } : null; // Also of a type from a newer version, as long as it is text.
}
/** On its first day a payload was a list of things without keys: [{ id, kind, name, value }]. They go in one with the name of the task. */
const fromList = (list, name) => [{ id: 'first', name: plain(name, NAME) || 'Payload', keys: list.filter((i) => i && !/^example-/.test(i.value)).map((i) => ({ id: i.id, key: i.name, ...(i.kind === 'file' ? { type: 'file', value: { id: i.value, type: i.type, size: i.size } } : { type: 'string', value: i.value }) })) }];
/** The payloads of a task from a save or file, and what it gets. */
export function readPayload({ payload, gets, name }) {
  const list = Array.isArray(payload) ? payload.filter((p) => p && typeof p === 'object') : [];
  let room = MOST_KEYS;
  const read = (list.length && !list.some((p) => Array.isArray(p.keys)) ? fromList(list, name) : list).filter((p) => Array.isArray(p.keys)).map((p) => {
    const keys = p.keys.map((k) => { const value = k && readValue(k.type, k.value); return value && { id: idOf(k.id), key: plain(k.key, NAME), ...value }; }).filter(Boolean).slice(0, room);
    room -= keys.length;
    return { id: idOf(p.id), name: plain(p.name, NAME), keys };
  }).filter((p) => p.name || p.keys.length);
  const names = [...new Set((Array.isArray(gets) ? gets : []).map((n) => plain(n, NAME).trim()).filter(Boolean))].slice(0, 40);
  return { ...(read.length ? { payload: read } : {}), ...(names.length ? { gets: names } : {}) };
}

// ---- What comes in ----

/** How far every place is in the flow of the whole project: a place has a higher number than everything before it. */
const levels = (graph) => once(rootOf(graph), 'levels', () => {
  const { next } = flowOf(rootOf(graph));
  const waiting = new Map(); // How many places before it still have to get a number.
  for (const [from, places] of next) { if (!waiting.has(from)) waiting.set(from, 0); for (const to of places) waiting.set(to, (waiting.get(to) || 0) + 1); }
  const level = new Map();
  const ready = [...waiting].filter(([, n]) => !n).map(([place]) => place);
  ready.forEach((place) => level.set(place, 0));
  while (ready.length) {
    const here = ready.pop();
    for (const to of next.get(here) || []) {
      level.set(to, Math.max(level.get(to) || 0, level.get(here) + 1));
      waiting.set(to, waiting.get(to) - 1);
      if (!waiting.get(to)) ready.push(to);
    }
  }
  return level;
});
const workIn = (graph) => graph.nodes.filter((n) => n.kind === 'work');
const sourceFor = (graph, id) => { const node = nodeOf(graph, id); return { graph, id, key: node.key, name: labelOf(graph, id), trail: trailOf(graph), flag: flagOf(graph, id), payload: node.payload }; };

/**
 * Every task before a node that adds something, the last one on the way first: [{ graph, id, key, name, trail, flag, payload }]. That is
 * also through other nodes, in front of the tasks around it, and the sub-tasks of those tasks. For the end of a board it is
 * everything on that board too, because that is what leaves it.
 */
export const incomingOf = (graph, id) => once(graph, `incoming ${id}`, () => {
  const own = nodeOf(graph, id);
  if (own.kind === 'start') return graph.context ? incomingOf(graph.context.outer, graph.context.id) : [];
  const found = [];
  const seen = new Set([placeOf(graph, id)]);
  const next = [];
  const before = (g, nodeId) => {
    for (let at = g, key = nodeId; ; key = at.context.id, at = at.context.outer) {
      sourcesOf(at, key).forEach((s) => next.push(locate(s.graph, s.key)));
      if (!at.context) return;
    }
  };
  const isBundle = (node) => node.kind === 'merge' || node.isPart;
  if (isBundle(own)) next.push(...mergedOf(graph, id).filter((s) => !s.missing)); else before(graph, id);
  if (own.kind === 'done') next.push(...workIn(graph).map((n) => ({ graph, id: n.id })));
  while (next.length) {
    const { graph: g, id: nodeId } = next.pop();
    const place = placeOf(g, nodeId);
    if (seen.has(place)) continue;
    seen.add(place);
    const node = nodeOf(g, nodeId);
    if (isBundle(node)) { next.push(...mergedOf(g, nodeId).filter((s) => !s.missing)); continue; }
    if (node.kind !== 'work' && !passesOn(node)) continue;
    if (node.payload) found.push({ ...sourceFor(g, nodeId), place });
    if (node.kind === 'work' && hasSubTasks(node)) { const inside = boardOf(g, nodeId); next.push(...workIn(inside).map((n) => ({ graph: inside, id: n.id }))); }
    before(g, nodeId);
  }
  if (found.length < 2) return found;
  const level = levels(graph);
  const levelOf = (s) => level.get(`${s.place}:out`) || 0;
  return found.sort((a, b) => levelOf(b) - levelOf(a) || (a.place < b.place ? 1 : -1));
});

/**
 * Sources put together as a map, in the order in which it was filled: [{ name, keys: [{ key, type, value, source, others }] }].
 * others are the values that tasks before that gave the same key, the last one first.
 */
export function structOf(sources) {
  const payloads = new Map();
  for (const source of [...sources].reverse()) {
    for (const p of source.payload) {
      const name = p.name.trim();
      for (const k of name ? p.keys : []) {
        const key = k.key.trim();
        if (!key) continue; // Someone is still typing.
        if (!payloads.has(name)) payloads.set(name, new Map());
        const keys = payloads.get(name);
        const was = keys.get(key);
        keys.set(key, { key, type: k.type, value: k.value, source, others: was ? [{ type: was.type, value: was.value, source: was.source }, ...was.others] : [] });
      }
    }
  }
  return [...payloads].map(([name, keys]) => ({ name, keys: [...keys.values()] }));
}
/** The map that comes to a node. */
export const payloadAt = (graph, id) => once(graph, `payload at ${id}`, () => structOf(incomingOf(graph, id)));
/** What a task gets out of it: [{ name, keys }]. keys is null for a payload that does not come in any more. */
export const gotten = (graph, id) => (nodeOf(graph, id).gets || []).map((name) => payloadAt(graph, id).find((p) => p.name === name) || { name, keys: null });

// ---- Along the wires ----

/** Every place that a payload gets to, in one go for the whole project: 'PLACE:in' and 'PLACE:out', as in flowOf(). */
const carried = (graph) => once(rootOf(graph), 'carried', () => {
  const root = rootOf(graph);
  const seen = new Set();
  const stack = boardsOf(root).flatMap((g) => g.nodes.filter((n) => n.payload?.some((p) => p.name.trim() && p.keys.some((k) => k.key.trim()))).map((n) => `${placeOf(g, n.id)}:out`));
  if (!stack.length) return seen;
  const { next } = flowOf(root);
  while (stack.length) {
    const here = stack.pop();
    if (seen.has(here)) continue;
    seen.add(here);
    for (const to of next.get(here) || []) stack.push(to);
  }
  return seen;
});
/** Whether a payload comes in at a node, or leaves it. */
export function carries(graph, key, side) {
  const { graph: g, id } = locate(graph, key);
  const node = nodeOf(g, id);
  if (!node) return false;
  if (node.kind === 'start') return Boolean(g.context) && carries(g.context.outer, g.context.id, 'in');
  if (node.isPart) return mergedOf(g, id).some((s) => !s.missing && carries(s.graph, s.id, 'out'));
  if (node.kind === 'done') return payloadAt(g, id).length > 0;
  return carried(g).has(`${placeOf(g, id)}:${side}`);
}

// ---- As text ----

/** A map as lines of text. Of a value longer than `most` only the start, and then `more` says how to get the rest. */
export function asLines(struct, { most = Infinity, more = () => '' } = {}) {
  const say = ({ type, value }, where) => {
    if (type === 'file') return `a file (${value.type}). It is in the browser of the person who added it, so ask for it if you need it`;
    const text = value.length > most ? `${value.slice(0, most)}… ${more(where)}` : value;
    return text.includes('\n') ? `\n\n${text.split('\n').map((l) => `    ${l}`).join('\n')}\n` : text;
  };
  const from = (source) => `from “${source.name}”${source.flag === 'done' ? '' : ', not done yet'}`;
  return struct.flatMap((p) => [`\n### ${p.name}\n`, ...p.keys.flatMap((k) => [
    `- ${k.key} (${from(k.source)}): ${say(k, { payload: p.name, key: k.key })}`,
    ...k.others.map((o) => `  - Before that, ${from(o.source)}: ${say(o, { payload: p.name, key: k.key })}`),
  ])]);
}
/** The ids of the files in the payloads of these nodes and everything inside them. */
export const filesIn = (nodes) => [...new Set(nodes.flatMap((n) => [...(n.payload || []).flatMap((p) => p.keys).filter((k) => k.type === 'file').map((k) => k.value.id), ...(n.inside ? filesIn(n.inside.nodes) : [])]))];
