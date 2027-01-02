// What was said about a task and what changed on it. Both are lists that only grow, and every entry has an id, a time and
// an author, so the lists of two people can be put together later.
//
// comments = [{ id, at, by, text }]
// history  = [{ id, at, by, what, from, to }], where what is 'created', 'moved', 'needs' or one of WATCHED
// `at` is a time like 2027-01-14T09:30:00.000Z, and `by` is { id, name }, see me.js.
import { ruleOf } from './approval.js';
import { boardsOf, find, graphsAlong, labelOf, newId, nodeOf, titleOf } from './graph.js';

/** The fields of a task whose changes are kept. Of a description only that it changed. */
export const WATCHED = ['name', 'description', 'department', 'owner', 'status', 'priority', 'due', 'estimate', 'spent', 'jira', 'approvers', 'approvals', 'forApproval', 'approved', 'doneBy', 'payload'];
export const MOST = 40; // Older ones are dropped, because everything has to fit in the browser.
const SAME = 10 * 60 * 1000; // Changes to one thing within ten minutes are one change.

const isLogged = (node) => node.kind === 'work' || node.kind === 'milestone' || node.kind === 'approval';
const said = (what, value, node, nameOf) => {
  if (what === 'approvers') return node.kind === 'approval' && value.length ? ruleOf(node) : null;
  if (what === 'approvals') return node.kind === 'approval' && value ? value.map((a) => `“${nameOf(a.task)}” by ${node.approvers.find((p) => p.id === a.id)?.name}`).join(', ') : null;
  if (value === undefined || value === null || value === '') return null;
  if (what === 'owner') return value.name || value.slack;
  if (what === 'forApproval') return value ? 'yes' : null;
  if (what === 'payload') return value.map((p) => `${p.name || 'Without a name'} { ${p.keys.map((k) => k.key).filter(Boolean).join(', ')} }`).join(', ').slice(0, 300);
  if (what === 'approved') return value.name || 'someone';
  if (what === 'jira') return value.key || value.url || 'an issue';
  return value;
};

/** Adds an entry to a history, or to the last one when it is about the same thing. */
export function withEntry(history = [], entry) {
  const last = history.at(-1);
  const isRecent = last && last.by?.id === entry.by?.id && Date.parse(entry.at) - Date.parse(last.at) < SAME;
  // Filling in a new task is part of making it.
  if (isRecent && last.what === 'created' && ['name', 'description', 'department'].includes(entry.what)) return history;
  if (isRecent && last.what === entry.what && WATCHED.includes(entry.what)) {
    if (last.from === entry.to && entry.what !== 'description') return history.slice(0, -1);
    return [...history.slice(0, -1), { ...last, at: entry.at, to: entry.to }];
  }
  return [...history, entry].slice(-MOST);
}

/** What differs between two main boards: Map of a task's path to [{ what, from, to }]. This is also what would have to be sent to others. */
export function changesBetween(before, after) {
  const found = new Map();
  const created = [];
  const removed = new Map(); // By key.
  const note = (path, change) => { const at = path.join('/'); found.set(at, [...(found.get(at) || []), change]); };
  const wires = [];

  /** The name of a task, for approvals. */
  const nameOf = (key) => boardsOf(after).flatMap((x) => x.nodes).find((n) => n.key === key && n.kind === 'work')?.name || 'Untitled task';

  const visit = (old, next, path) => {
    if (old === next) return;
    const known = new Map(old.nodes.map((n) => [n.id, n]));
    for (const node of next.nodes) {
      const was = known.get(node.id);
      known.delete(node.id);
      const here = [...path, node.id];
      if (!was) { if (isLogged(node)) created.push({ path: here, node }); continue; }
      if (was === node) continue;
      if (isLogged(node)) {
        for (const what of WATCHED) {
          const [from, to] = [said(what, was[what], was, nameOf), said(what, node[what], node, nameOf)];
          if (from !== to) note(here, what === 'description' ? { what, from: null, to: null } : { what, from, to });
        }
      }
      if (node.inside) visit(was.inside || { nodes: node.inside.nodes.filter((n) => !isLogged(n)), wires: [] }, node.inside, here);
    }
    known.forEach((n) => { if (n.key) removed.set(n.key, n); });
    if (old.wires !== next.wires) wires.push({ path, old: old.wires, next: next.wires });
  };
  visit(before, after, []);

  for (const { path, node } of created) {
    const from = removed.has(node.key);
    note(path, from ? { what: 'moved', from: null, to: titleOf(graphsAlong(after, path.slice(0, -1)).at(-1)) } : { what: 'created', from: null, to: null });
  }
  const isNew = (path) => created.some((c) => c.path.every((id, i) => path[i] === id));
  for (const { path, old, next } of wires) {
    const pair = (w) => `${w.from} ${w.to}`;
    const [had, has] = [new Set(old.map(pair)), new Set(next.map(pair))];
    const tell = (list, others, board, side) => list.filter((w) => !others.has(pair(w))).forEach((w) => {
      const target = [...path, ...w.to.split('/')];
      const there = graphsAlong(after, target.slice(0, -1)).at(-1);
      const level = graphsAlong(board, path).at(-1);
      const node = nodeOf(there, target.at(-1));
      const source = find(level, w.from);
      if (!node || !isLogged(node) || isNew(target) || !source || source.kind === 'start') return;
      note(target, { what: 'needs', from: null, to: null, [side]: labelOf(level, w.from) });
    });
    tell(next, had, after, 'to');
    tell(old, has, before, 'from');
  }
  return found;
}

/** The new main board, with what changed added to the history of the tasks it is about. */
export function withHistory(before, after, by, now = new Date()) {
  const changes = changesBetween(before, after);
  if (!changes.size) return after;
  const at = now.toISOString();
  const apply = (graph, prefix) => {
    const nodes = graph.nodes.map((n) => {
      const here = prefix + n.id;
      const own = changes.get(here);
      const within = n.inside && [...changes.keys()].some((k) => k.startsWith(`${here}/`));
      if (!own && !within) return n;
      return {
        ...n,
        ...(own ? { history: own.reduce((list, change) => withEntry(list, { id: newId(), at, by, ...change }), n.history) } : {}),
        ...(within ? { inside: apply(n.inside, `${here}/`) } : {}),
      };
    });
    return { ...graph, nodes };
  };
  return apply(after, '');
}

export const withComment = (node, text, by, now = new Date()) => ({ comments: [...(node.comments || []), { id: newId(), at: now.toISOString(), by, text: text.trim() }] });
export const withoutComment = (node, id) => { const comments = node.comments.filter((c) => c.id !== id); return { comments: comments.length ? comments : null }; };

const readBy = (by) => (/^[\w-]+$/.test(by?.id ?? '') ? { id: by.id, name: typeof by.name === 'string' ? by.name : '' } : null);
const readList = (raw, read) => (Array.isArray(raw) ? raw : []).filter((e) => e && !Number.isNaN(Date.parse(e.at)))
  .map((e) => ({ id: /^[\w-]+$/.test(e.id ?? '') ? e.id : newId(), at: new Date(e.at).toISOString(), by: readBy(e.by), ...read(e) }));
const plain = (v) => (['string', 'number'].includes(typeof v) ? v : null);

/** The comments and history from a save or file. Without any, the task has no such lists. */
export function readTalk(raw) {
  const comments = readList(raw.comments, (c) => ({ text: typeof c.text === 'string' ? c.text : '' })).filter((c) => c.text);
  const history = readList(raw.history, (h) => ({ what: h.what, from: plain(h.from), to: plain(h.to) })).filter((h) => [...WATCHED, 'created', 'moved', 'needs'].includes(h.what)).slice(-MOST);
  return { ...(comments.length ? { comments } : {}), ...(history.length ? { history } : {}) };
}
