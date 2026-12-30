// Boards as rows. A database keeps every task, wire, comment and change as a row of its own, so two people can work on one
// board without undoing each other's work: only the fields that someone changed are sent.
//
// rows = Map of an id to its fields. The ids:
//   board:KEY           how a board is laid out. KEY is the key of the task it is inside, or 'board' for the main board
//   node:KEY:ID         a task or other node on that board, without what is inside it
//   wire:KEY:ID
//   box:KEY:ID       a group box or comment box on that board
//   comment:TASK:ID     TASK is the key of the task, so they stay with it when it moves
//   history:TASK:ID
//   approval:KEY:ID:PERSON       what someone approved there: { tKEY: when } for each task. Only their account can add to it
//   project:ID                   the name of a project and so on, next to its boards
//   department:ID, template:ID   what a team shares outside of the projects
//
// change = { id, set: { field: value }, unset: [field], gone }
//   gone: true removes the row, gone: false makes it new with only the fields in `set`. Without `gone` it changes a row that
//   is there. On a row that is not there it does nothing, so removing something wins from changing it.
import { emptyMain, readMain } from '../board.js';
import { MAIN, emptyGraph } from '../graph.js';

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Without what is undefined, as in JSON. */
const clean = (fields) => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));

/**
 * Where every item of a list comes, as numbers that go up. An item keeps the number it had as long as it can, so adding one
 * somewhere changes nothing about the others.
 */
export function ordersFor(had) {
  let last = 0;
  return had.map((own, i) => {
    if (own > last) { last = own; return own; }
    const next = had.slice(i + 1).find((o) => o > last);
    const between = next === undefined ? last + 1 : (last + next) / 2;
    last = between > last && between !== next ? between : last + 1;
    return last;
  });
}
const ordered = (list, idOf, known) => {
  const orders = ordersFor(list.map((item) => known?.get(idOf(item))?.order));
  return list.map((item, i) => [idOf(item), item, orders[i]]);
};

const talkOwner = (node, board) => (node.key && node.kind !== 'start' ? node.key : `${board}~${node.id}`);

// The start of a board has these from the task it is inside, so they are only kept with the task.
const FROM_TASK = ['key', 'name', 'description', 'owner', 'department'];

/** A main board as rows. `known` are the rows from before, to keep the order of what was there. */
export function toRows(main, known) {
  const rows = new Map();
  const visit = (graph, board) => {
    const { nodes, wires, boxes = [], context, ...rest } = graph;
    rows.set(`board:${board}`, clean(rest));
    for (const [id, node, order] of ordered(nodes, (n) => `node:${board}:${n.id}`, known)) {
      const { inside, comments, history, approvals, ...fields } = node;
      if (node.kind === 'start' && board !== MAIN) FROM_TASK.forEach((field) => delete fields[field]);
      rows.set(id, clean({ ...fields, order }));
      const owner = talkOwner(node, board);
      approvals?.forEach((a) => { const at = `approval:${board}:${node.id}:${a.id}`; rows.set(at, { ...rows.get(at), [`t${a.task}`]: a.at }); });
      comments?.forEach((c) => rows.set(`comment:${owner}:${c.id}`, clean(c)));
      history?.forEach((h) => rows.set(`history:${owner}:${h.id}`, clean(h)));
      if (inside) visit(inside, node.key);
    }
    for (const [id, wire, order] of ordered(wires, (w) => `wire:${board}:${w.id}`, known)) rows.set(id, clean({ ...wire, order }));
    for (const [id, box, order] of ordered(boxes, (b) => `box:${board}:${b.id}`, known)) rows.set(id, clean({ ...box, order }));
  };
  visit(main, MAIN);
  return rows;
}

const byOrder = (a, b) => a.order - b.order || (a.id < b.id ? -1 : 1);
const byTime = (a, b) => (a.at === b.at ? (a.id === b.id ? 0 : a.id < b.id ? -1 : 1) : a.at < b.at ? -1 : 1);

/** Two people can each have made a board for the same task. Then the first start and done count, for the wires too. */
function withOneOfEach(graph, title) {
  const renamed = new Map();
  let nodes = graph.nodes;
  for (const kind of ['start', 'done']) {
    const [first, ...others] = nodes.filter((n) => n.kind === kind);
    if (!first) nodes = [...nodes, emptyGraph(title, 'x').nodes.find((n) => n.kind === kind)];
    others.forEach((n) => renamed.set(n.id, first.id));
    nodes = nodes.filter((n) => !others.includes(n));
  }
  if (!renamed.size) return { ...graph, nodes };
  const seen = new Set();
  const wires = graph.wires.map((w) => ({ ...w, from: renamed.get(w.from) || w.from, to: renamed.get(w.to) || w.to }))
    .filter((w) => !seen.has(`${w.from} ${w.to}`) && seen.add(`${w.from} ${w.to}`));
  return { ...graph, nodes, wires };
}

/** The main board that rows make up. Rows that lead nowhere are left out. */
export function fromRows(rows) {
  const on = { node: new Map(), wire: new Map(), box: new Map(), comment: new Map(), history: new Map() };
  const isWhole = { node: (r) => r.kind && r.id, wire: (r) => r.from && r.to, box: (r) => r.kind && r.id, comment: (r) => r.at, history: (r) => r.at };
  const approved = new Map(); // By the board and id of a node.
  const homes = new Map(); // The key of a task to the board it is on.
  for (const [id, row] of rows) {
    const [type, owner, nodeId, person] = id.split(':');
    if (type === 'approval') approved.set(`${owner}:${nodeId}`, [...(approved.get(`${owner}:${nodeId}`) || []), ...Object.entries(row).map(([k, at]) => ({ id: person, task: k.slice(1), at }))]);
    if (!on[type] || !isWhole[type](row)) continue;
    if (!on[type].has(owner)) on[type].set(owner, []);
    on[type].get(owner).push(row);
    if (type === 'node' && row.kind === 'work' && !homes.has(row.key)) homes.set(row.key, owner);
  }
  // Two people can move two tasks into each other. Neither can be reached then, so one goes to the main board.
  const lost = [];
  for (const [key] of homes) {
    const trail = [];
    let at = key;
    while (homes.has(at) && !trail.includes(at)) { trail.push(at); at = homes.get(at); }
    if (at !== MAIN && trail.includes(at)) {
      const loop = trail.slice(trail.indexOf(at)).sort();
      if (key !== loop[0]) continue;
      lost.push(on.node.get(homes.get(key)).find((n) => n.key === key));
    }
  }

  const used = new Set(); // A task that two people moved to different places is only in one of them.
  const build = (board, task) => {
    const mine = [...(on.node.get(board) || []), ...(board === MAIN ? lost : [])].sort(byOrder);
    const nodes = mine.filter((n) => n.kind !== 'work' || (!used.has(n.key) && used.add(n.key))).map(({ order, ...node }) => {
      const owner = talkOwner(node, board);
      const [comments, history] = ['comment', 'history'].map((type) => on[type].get(owner)?.sort(byTime));
      const approvals = approved.get(`${board}:${node.id}`)?.sort((a, b) => byTime(a, b) || (a.task < b.task ? -1 : 1));
      return { ...node, ...(approvals ? { approvals } : {}), ...(comments ? { comments } : {}), ...(history ? { history } : {}), inside: null, ...(task && node.kind === 'start' ? Object.fromEntries(FROM_TASK.map((field) => [field, task[field]])) : {}) };
    });
    for (const n of nodes) if (n.kind === 'work' && rows.has(`board:${n.key}`)) n.inside = build(n.key, n);
    const wires = (on.wire.get(board) || []).sort(byOrder).map(({ order, ...wire }) => wire);
    const boxes = (on.box.get(board) || []).sort(byOrder).map(({ order, ...box }) => box);
    return withOneOfEach({ ...(rows.get(`board:${board}`) || {}), nodes, wires, ...(boxes.length ? { boxes } : {}) }, task ? task.name : 'Main board');
  };
  return rows.has(`board:${MAIN}`) ? build(MAIN, null) : emptyMain();
}

/** What has to change to get from one set of rows to another. */
export function diffRows(before, after) {
  const changes = [];
  for (const [id, fields] of after) {
    const was = before.get(id);
    if (!was) { changes.push({ id, set: fields, gone: false }); continue; }
    if (was === fields) continue;
    const set = Object.fromEntries(Object.entries(fields).filter(([k, v]) => !same(v, was[k])));
    const unset = Object.keys(was).filter((k) => !(k in fields));
    if (Object.keys(set).length || unset.length) changes.push({ id, ...(Object.keys(set).length ? { set } : {}), ...(unset.length ? { unset } : {}) });
  }
  for (const id of before.keys()) if (!after.has(id)) changes.push({ id, gone: true });
  return changes;
}

/** Carries out one change on rows, in place. */
export function applyChange(rows, { id, set = {}, unset = [], gone }) {
  if (gone) { rows.delete(id); return; }
  if (gone === undefined && !rows.has(id)) return;
  const fields = { ...(gone === false ? {} : rows.get(id)), ...set };
  unset.forEach((field) => delete fields[field]);
  rows.set(id, fields);
}

/** Two changes of one row as a single one. */
export function joinChanges(first, then) {
  if (then.gone !== undefined || !first) return then;
  if (first.gone) return first; // It is not there to change.
  const set = { ...first.set, ...then.set };
  (then.unset || []).forEach((field) => delete set[field]);
  const unset = first.gone === false ? [] : [...new Set([...(first.unset || []).filter((f) => !(f in (then.set || {}))), ...(then.unset || [])])];
  return { ...then, ...(first.gone === false ? { gone: false } : {}), set, unset };
}

/**
 * Does to `onto` what was done between two versions of a board. This puts the work of two people together, and undoes a
 * change of your own while others work along. For the same field of the same task, the change wins.
 */
export function carryOver(from, to, onto) {
  const start = toRows(from);
  const rows = toRows(onto, start);
  diffRows(start, toRows(to, start)).forEach((change) => applyChange(rows, change));
  return readMain(fromRows(rows)).board;
}
