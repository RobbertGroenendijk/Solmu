// What a task makes, and what comes to it from the tasks before it.
//
// payload = [{ id, name, kind, value, at, by, type, size, from }] on a task
//   kind   'text', 'link' or 'file'. `value` is the text, the address, or the id of a file, see payload-files.js
//   type   of a file, such as image/png, and `size` in bytes
//   from   { key, name } of the task it was taken over from, if it was
//
// Nothing is copied from one task to the next. A task asks for everything that is before it, however far, so it gets what
// those tasks have now, and no task can take away what another one made.
import { boardOf, flagOf, hasSubTasks, labelOf, locate, mergedOf, newId, nodeOf, once, passesOn, placeOf, sourcesOf, trailOf } from './graph.js';

export const MOST_ITEMS = 40;
/** Characters in one text. Everything has to fit in the browser. */
export const LONGEST = 20000;
const ID = /^[\w-]{1,60}$/;

export const isAddress = (text) => typeof text === 'string' && text.length <= 2000 && /^https?:\/\/[^\s<>"]+$/.test(text);
export const isPicture = (item) => item.kind === 'file' && /^image\/(png|jpeg|webp|gif|avif|svg\+xml)$/.test(item.type);
/** A short name for an address: its last part, or the site. */
export function nameOfLink(address) {
  const { hostname, pathname } = new URL(address);
  const last = pathname.split('/').filter(Boolean).at(-1);
  try { return last ? decodeURIComponent(last) : hostname; } catch { return last; }
}

export const makeItem = (kind, name, value, by, more = {}, now = new Date()) => ({ id: newId(), kind, name: name.trim().slice(0, 200), value: kind === 'text' ? value.slice(0, LONGEST) : value, at: now.toISOString(), by: { id: by.id, name: by.name }, ...more });
/** What to change on a task for a payload. */
export const withPayload = (items) => ({ payload: items.length ? items : undefined });
/** Puts items in with what a task has. What the same one made before under the same name gives way, as a newer version of it. */
export const putIn = (items = [], news) => [...items.filter((i) => !news.some((n) => n.name === i.name && n.by.id === i.by?.id)), ...news].slice(-MOST_ITEMS);

const plain = (v) => (typeof v === 'string' ? v : '');
const isTime = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
function readItem(raw) {
  if (!raw || !ID.test(raw.id ?? '') || !isTime(raw.at)) return null;
  const isGood = { text: typeof raw.value === 'string' && raw.value, link: isAddress(raw.value), file: ID.test(raw.value ?? '') }[raw.kind];
  if (!isGood) return null;
  return {
    id: raw.id, kind: raw.kind, name: plain(raw.name).slice(0, 200), value: raw.kind === 'text' ? raw.value.slice(0, LONGEST) : raw.value, at: new Date(raw.at).toISOString(),
    by: /^[\w-]{1,90}$/.test(raw.by?.id ?? '') ? { id: raw.by.id, name: plain(raw.by.name).slice(0, 100) } : null,
    ...(raw.kind === 'file' ? { type: /^[\w.+-]+\/[\w.+-]+$/.test(raw.type) ? raw.type : 'application/octet-stream', size: Number(raw.size) > 0 ? Number(raw.size) : 0 } : {}),
    ...(ID.test(raw.from?.key ?? '') ? { from: { key: raw.from.key, name: plain(raw.from.name).slice(0, 200) } } : {}),
  };
}
/** The payload of a task from a save or file. Links that an agent handed in were kept in another place at first. */
export function readPayload({ payload, run }) {
  const links = Array.isArray(run?.links) ? run.links.map((value, i) => ({ id: `link-${i}`, kind: 'link', name: isAddress(value) ? nameOfLink(value) : '', value, at: run.beat || run.at, by: run.by })) : [];
  const items = (Array.isArray(payload) ? payload : links).map(readItem).filter((item, i, all) => item && all.findIndex((o) => o?.id === item.id) === i).slice(0, MOST_ITEMS);
  return items.length ? { payload: items } : {};
}

/**
 * Every payload that comes to a node, the nearest first: [{ graph, id, key, name, trail, flag, steps, items }]. That is from all
 * tasks before it, also through other nodes, in front of the tasks around it, and from the sub-tasks of those tasks.
 */
export const incomingOf = (graph, id) => once(graph, `incoming ${id}`, () => {
  const found = [];
  const seen = new Set([placeOf(graph, id)]);
  let now = [];
  let next = [];
  const go = (g, key) => { const at = locate(g, key); next.push(at); };
  const before = (g, nodeId) => {
    for (let at = g, key = nodeId; ; key = at.context.id, at = at.context.outer) {
      sourcesOf(at, key).forEach((s) => go(s.graph, s.key));
      if (!at.context) return;
    }
  };
  const isBundle = (node) => node.kind === 'merge' || node.isPart;
  const own = nodeOf(graph, id);
  if (isBundle(own)) mergedOf(graph, id).filter((s) => !s.missing).forEach((s) => next.push(s)); else before(graph, id);
  for (let steps = 1; next.length; steps += 1) {
    [now, next] = [next, []];
    // What passes something on does not count as a step.
    for (const { graph: g, id: nodeId } of now) {
      const place = placeOf(g, nodeId);
      if (seen.has(place)) continue;
      seen.add(place);
      const node = nodeOf(g, nodeId);
      if (isBundle(node)) { mergedOf(g, nodeId).filter((s) => !s.missing).forEach((s) => now.push(s)); continue; }
      if (passesOn(node)) { const later = next; next = now; before(g, nodeId); next = later; continue; }
      if (node.kind !== 'work') continue;
      if (node.payload) found.push({ graph: g, id: nodeId, key: node.key, name: labelOf(g, nodeId), trail: trailOf(g), flag: flagOf(g, nodeId), steps, items: node.payload });
      if (hasSubTasks(node)) { const inside = boardOf(g, nodeId); inside.nodes.filter((n) => n.kind === 'work').forEach((n) => now.push({ graph: inside, id: n.id })); }
      before(g, nodeId);
    }
  }
  return found;
});

/** What the sub-tasks of a task made. It goes along with the payload of the task itself. */
export const fromInside = (graph, id) => once(graph, `payload inside ${id}`, () => {
  const collect = (g, taskId) => {
    if (!hasSubTasks(nodeOf(g, taskId))) return [];
    const inside = boardOf(g, taskId);
    return inside.nodes.filter((n) => n.kind === 'work').flatMap((n) => [
      ...(n.payload ? [{ graph: inside, id: n.id, key: n.key, name: labelOf(inside, n.id), trail: trailOf(inside), flag: flagOf(inside, n.id), items: n.payload }] : []), ...collect(inside, n.id)]);
  };
  return collect(graph, id);
});

/** Takes an item over in the payload of another task. The one it came from stays as it is. */
export const takeOver = (item, source, by) => ({ ...makeItem(item.kind, item.name, item.value, by, { ...(item.kind === 'file' ? { type: item.type, size: item.size } : {}) }), from: item.from || { key: source.key, name: source.name } });

/** Everything that came in as lines of text. Of a text longer than `most` only the start, and then `more` says how to get the rest. */
export function asLines(incoming, { most = Infinity, more = () => '' } = {}) {
  return incoming.flatMap((s) => [`\n### From “${s.name}”${s.flag === 'done' ? '' : ' (not done yet, so this can still change)'}\n`, ...s.items.map((i) => {
    const name = i.name || 'Without a name';
    if (i.kind === 'link') return `- ${name}: ${i.value}`;
    if (i.kind === 'file') return `- ${name}: a file (${i.type}). It is in the browser of the person who added it, so ask for it if you need it.`;
    const isLong = i.value.length > most;
    return `- ${name}:\n\n${(isLong ? `${i.value.slice(0, most)}…` : i.value).split('\n').map((l) => `  ${l}`).join('\n')}\n${isLong ? `\n  ${more(i)}\n` : ''}`;
  })]);
}
/** The ids of the files in the payloads of these nodes and everything inside them. */
export const filesIn = (nodes) => [...new Set(nodes.flatMap((n) => [...(n.payload || []).filter((i) => i.kind === 'file').map((i) => i.value), ...(n.inside ? filesIn(n.inside.nodes) : [])]))];
